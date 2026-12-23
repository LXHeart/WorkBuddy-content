import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JSONStore } from '../lib/store.mjs';
import { openSetup, recoverSetupUpgrade, assertRuntimeSetup, planRoutingOnlyUpgrade } from '../runtime/setup.mjs';
import { readModelPool, saveModelPool } from '../runtime/model-pool-settings.mjs';
import { confirmationSnapshot } from '../runtime/model-pool-confirmation.mjs';

const route = (overrides = {}) => ({ id: 'preferred', provider: 'p', model: 'm', status: 'enabled', roles: ['android-state'], qualityRank: 10, ...overrides });
const allowed = (routes = [{ provider: 'p', model: 'm' }]) => ({
  id: 'lead-session', session: {
    snapshotEvents: () => [{ type: 'subagent/model-selection-policy', data: { allowedModels: routes } }],
    requestHeader: () => ({ config: routes[0] }),
    header: { id: 'lead-session' },
  },
});
function fixture(t, config, { createStore = true } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-model-pool-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  if (config !== undefined) fs.writeFileSync(path.join(root, '.android-team.json'), JSON.stringify(config));
  const store = createStore ? new JSONStore({ stateDir: path.join(root, '.dsh/android-team/controller') }) : null;
  return { root, store };
}
const sourceConfig = (routing = { routes: [route()], allowCurrentSessionFallback: false }) => ({
  schemaVersion: 1,
  commands: [{ id: 'build-check', argv: ['/bin/echo', 'ok'], roles: ['android-state'], timeoutMs: 5000 }],
  validationPolicy: { version: 'v1', cases: [] },
  qaWriteRoots: ['test/'],
  routing,
});
function initializedFixture(t, config = sourceConfig()) {
  const f = fixture(t, config);
  const opened = openSetup(f.root, config, { store: f.store, roleIds: ['android-state'] });
  return { ...f, opened };
}

const url = fileURLToPath(new URL('../runtime/setup.mjs', import.meta.url));

test('readModelPool is read-only and exposes authorized routes and catalog roles', t => {
  const { root } = fixture(t, undefined, { createStore: false });
  const before = fs.readdirSync(root);
  const view = readModelPool(root, allowed());
  assert.deepEqual(fs.readdirSync(root), before);
  assert.equal(fs.existsSync(path.join(root, '.dsh')), false);
  assert.equal(view.initialized, false);
  assert.equal(view.authorized[0].provider, 'p');
  assert.ok(view.roles.some(item => item.id === 'android-state' && item.title));
  assert.equal(typeof view.token, 'string');
  assert.deepEqual(view.blockers, []);
});

test('uninitialized save uses independent CAS and preserves engineering source and reasoning fields', t => {
  const initial = sourceConfig({ routes: [route({ reasoningEfforts: ['low', 'medium'], defaultReasoningEffort: 'low' })], allowCurrentSessionFallback: false });
  const { root } = fixture(t, initial), agent = allowed(), view = readModelPool(root, agent);
  const next = { routes: [route({ qualityRank: 20 })], allowCurrentSessionFallback: false };
  const saved = saveModelPool(root, agent, { routing: next, expectedToken: view.token });
  const persisted = JSON.parse(fs.readFileSync(path.join(root, '.android-team.json'), 'utf8'));
  assert.equal(saved.saved, true);
  assert.equal(persisted.commands[0].id, initial.commands[0].id);
  assert.deepEqual(persisted.validationPolicy, initial.validationPolicy);
  assert.deepEqual(persisted.qaWriteRoots, initial.qaWriteRoots);
  assert.deepEqual(persisted, initial);
  const models = JSON.parse(fs.readFileSync(path.join(root, '.android-models.json'), 'utf8'));
  assert.deepEqual(models.routing.routes[0].reasoningEfforts, ['low', 'medium']);
  assert.equal(models.routing.routes[0].defaultReasoningEffort, 'low');
  assert.equal(models.routing.routes[0].qualityRank, 20);
  assert.equal(fs.existsSync(path.join(root, '.android-team.model-pool.lock')), false);
  assert.throws(() => saveModelPool(root, agent, { routing: next, expectedToken: view.token }), error => error.code === 'MODEL_POOL_CAS');
});

test('new unauthorized route and unknown role are rejected', t => {
  const { root } = fixture(t, sourceConfig({ routes: [], allowCurrentSessionFallback: false }));
  const agent = allowed();
  let view = readModelPool(root, agent);
  assert.throws(() => saveModelPool(root, agent, { routing: { routes: [route({ provider: 'other', model: 'private' })], allowCurrentSessionFallback: false }, expectedToken: view.token }), error => error.code === 'MODEL_POOL_UNAUTHORIZED');
  view = readModelPool(root, agent);
  assert.throws(() => saveModelPool(root, agent, { routing: { routes: [route({ roles: ['not-a-catalog-role'] })], allowCurrentSessionFallback: false }, expectedToken: view.token }), error => error.code === 'MODEL_POOL_ROLE');
});

test('unchanged unauthorized disabled route can be retained, but re-enabling requires authorization', t => {
  const disabled = route({ provider: 'other', model: 'unavailable', status: 'disabled' });
  const { root } = fixture(t, sourceConfig({ routes: [disabled], allowCurrentSessionFallback: false }));
  const agent = allowed();
  let view = readModelPool(root, agent);
  assert.equal(saveModelPool(root, agent, { routing: { routes: [disabled], allowCurrentSessionFallback: false }, expectedToken: view.token }).saved, true);
  view = readModelPool(root, agent);
  assert.throws(() => saveModelPool(root, agent, { routing: { routes: [route({ provider: 'other', model: 'unavailable', status: 'enabled' })], allowCurrentSessionFallback: false }, expectedToken: view.token }), error => error.code === 'MODEL_POOL_UNAUTHORIZED');
});

test('initialized model save preserves engineering setup, runtime record and all ledger bytes', t => {
  const { root, store, opened } = initializedFixture(t), agent = allowed();
  const evolution = new JSONStore({ stateDir: path.join(root, '.dsh/android-team/evolution') });
  const validation = new JSONStore({ stateDir: path.join(root, '.dsh/android-team/validation') });
  evolution.transaction(() => undefined);
  validation.transaction(() => undefined);
  const evolutionBytes = fs.readFileSync(evolution.file), validationBytes = fs.readFileSync(validation.file);
  const view = readModelPool(root, agent);
  const next = { routes: [route({ qualityRank: 35 })], allowCurrentSessionFallback: false };
  const saved = saveModelPool(root, agent, { routing: next, expectedToken: view.token });
  const source = JSON.parse(fs.readFileSync(path.join(root, '.android-team.json'), 'utf8'));
  const frozen = JSON.parse(fs.readFileSync(path.join(root, '.dsh/android-team/setup.json'), 'utf8'));
  assert.equal(saved.saved, true);
  assert.deepEqual(source, frozen);
  assert.equal(source.commands[0].id, 'build-check');
  assert.equal(store.read(state => state.projectSetup.revision), opened.revision);
  assert.deepEqual(fs.readFileSync(evolution.file), evolutionBytes);
  assert.deepEqual(fs.readFileSync(validation.file), validationBytes);
  assert.equal(fs.existsSync(path.join(root, '.dsh/android-team/setup-history')), false);
  assert.doesNotThrow(() => assertRuntimeSetup(opened));
  assert.equal(readModelPool(root, agent).routing.routes[0].qualityRank, 35);
});

test('model preferences never claim that engineering checks are configured', t => {
  const { root, store } = fixture(t);
  openSetup(root, undefined, { store });
  assert.equal(store.read(state => state.projectSetup.configured), false);
  const agent = allowed(), view = readModelPool(root, agent);
  saveModelPool(root, agent, { routing: { routes: [route()], allowCurrentSessionFallback: false }, expectedToken: view.token });
  assert.equal(store.read(state => state.projectSetup.configured), false);
  const reopened = openSetup(root, undefined, { store });
  assert.equal(reopened.configured, false);
});

test('business ledger changes and active work do not block a future model preference save', t => {
  const { root, store } = initializedFixture(t), agent = allowed(), view = readModelPool(root, agent);
  store.transaction(state => {
    state.events.push({ seq: state.events.length + 1, type: 'unrelated.concurrent-write' });
    state.attempts = { live: { id: 'live', runStatus: 'running', resourcesHeld: true, checkRuns: {} } };
  });
  const ledger = fs.readFileSync(store.file);
  const next = { routes: [route({ qualityRank: 12 })], allowCurrentSessionFallback: false };
  assert.equal(saveModelPool(root, agent, { routing: next, expectedToken: view.token }).saved, true);
  assert.deepEqual(fs.readFileSync(store.file), ledger);
  assert.throws(() => saveModelPool(root, agent, { routing: next, expectedToken: view.token }), { code: 'MODEL_POOL_CAS' });
});

test('an existing unauthorized route may only be preserved, disabled, or removed', t => {
  const existing = route({ provider: 'other', model: 'unlisted', status: 'enabled' });
  const { root } = fixture(t, sourceConfig({ routes: [existing], allowCurrentSessionFallback: false }));
  const agent = allowed();
  let view = readModelPool(root, agent);
  assert.throws(() => saveModelPool(root, agent, { routing: { routes: [route({ ...existing, qualityRank: 99 })], allowCurrentSessionFallback: false }, expectedToken: view.token }), error => error.code === 'MODEL_POOL_UNAUTHORIZED');
  view = readModelPool(root, agent);
  assert.equal(saveModelPool(root, agent, { routing: { routes: [route({ ...existing, status: 'disabled' })], allowCurrentSessionFallback: false }, expectedToken: view.token }).saved, true);
});

test('completed comparisons and candidates remain immutable and do not block model saves', t => {
  const { root } = initializedFixture(t);
  const validationDir = path.join(root, '.dsh/android-team/validation');
  const validation = new JSONStore({ stateDir: validationDir });
  validation.transaction(state => { state.validationBridge = { comparisons: { fixed: { id: 'fixed' } }, observations: {} }; });
  const view = readModelPool(root, allowed());
  const evolution = new JSONStore({ stateDir: path.join(root, '.dsh/android-team/evolution') });
  evolution.transaction(state => { state.candidates = { historical: { status: 'published' } }; });
  const validationBytes = fs.readFileSync(validation.file), evolutionBytes = fs.readFileSync(evolution.file);
  assert.deepEqual(view.blockers, []);
  assert.equal(saveModelPool(root, allowed(), { routing: { ...view.routing, defaultRouteId: 'preferred' }, expectedToken: view.token }).saved, true);
  assert.deepEqual(fs.readFileSync(validation.file), validationBytes);
  assert.deepEqual(fs.readFileSync(evolution.file), evolutionBytes);
});

test('source-sync journal recovers a crash between source and frozen renames', t => {
  const { root, store } = initializedFixture(t), agent = allowed(), view = readModelPool(root, agent);
  const next = { routes: [route({ qualityRank: 44 })], allowCurrentSessionFallback: false };
  const plan = planRoutingOnlyUpgrade(root, next, { roleIds: ['android-state'] });
  const script = `import fs from 'node:fs';
    import { applyRoutingOnlyUpgrade } from ${JSON.stringify(url)};
    const [root, token, hash, revision, routing] = process.argv.slice(1);
    const original = fs.renameSync;
    fs.renameSync = function (from, to) { const result = original.call(this, from, to); if (to === root + '/.android-team.json') process.exit(71); return result; };
    applyRoutingOnlyUpgrade(root, JSON.parse(routing), { expectedToken: token, expectedHash: hash, expectedRevision: Number(revision), roleIds: ['android-state'] });`;
  const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', script, root, plan.token, plan.expectedHash, String(plan.expectedRevision), JSON.stringify(next)], { encoding: 'utf8' });
  assert.equal(crashed.status, 71, crashed.stderr);
  assert.ok(store.read(state => state.setupMigration?.sourceSync));
  assert.notDeepEqual(JSON.parse(fs.readFileSync(path.join(root, '.android-team.json'), 'utf8')),
    JSON.parse(fs.readFileSync(path.join(root, '.dsh/android-team/setup.json'), 'utf8')));
  recoverSetupUpgrade(root, { store });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, '.android-team.json'), 'utf8')),
    JSON.parse(fs.readFileSync(path.join(root, '.dsh/android-team/setup.json'), 'utf8')));
  assert.equal(store.read(state => state.setupMigration), undefined);
  assert.equal(fs.readdirSync(path.join(root, '.dsh/android-team/setup-history')).length, 1);
});

test('workspace source symlink is refused without following it', t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-model-pool-path-')));
  const outside = path.join(os.tmpdir(), `android-model-pool-outside-${process.pid}.json`);
  t.after(() => { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(outside, { force: true }); });
  fs.writeFileSync(outside, JSON.stringify(sourceConfig()));
  fs.symlinkSync(outside, path.join(root, '.android-team.json'));
  assert.throws(() => readModelPool(root, allowed()), error => error.code === 'SYMLINK_PATH');
});

test('new projects have no machine-specific default models and only save independent preferences',t=>{
 const {root}=fixture(t,undefined,{createStore:false}),agent=allowed(),view=readModelPool(root,agent);
 assert.deepEqual(view.routing,{routes:[],allowCurrentSessionFallback:true});
 assert.equal(view.preview.find(row=>row.roleId==='android-state').selected.model,'m');
 saveModelPool(root,agent,{routing:view.routing,expectedToken:view.token});
 assert.deepEqual(fs.readdirSync(root),['.android-models.json']);
});

test('model file symlinks and corrupt hash fail closed; a failed atomic replacement preserves old configuration',t=>{
 const {root}=fixture(t,undefined,{createStore:false}),agent=allowed(),view=readModelPool(root,agent);
 const first=saveModelPool(root,agent,{routing:view.routing,expectedToken:view.token});
 const file=path.join(root,'.android-models.json'),bytes=fs.readFileSync(file),rename=fs.renameSync;
 try{
  fs.renameSync=(from,to)=>{if(to===file)throw new Error('simulated commit failure');return rename(from,to);};
  assert.throws(()=>saveModelPool(root,agent,{routing:{...first.routing,allowCurrentSessionFallback:false},expectedToken:first.token}),/simulated/);
 }finally{fs.renameSync=rename;}
 assert.deepEqual(fs.readFileSync(file),bytes);
 const invalid=JSON.parse(bytes);invalid.routing.allowCurrentSessionFallback=false;fs.writeFileSync(file,JSON.stringify(invalid));
 assert.throws(()=>readModelPool(root,agent),{code:'MODEL_CONFIG_INVALID'});
 fs.unlinkSync(file);const outside=path.join(root,'outside.json');fs.writeFileSync(outside,bytes);fs.symlinkSync(outside,file);
 assert.throws(()=>readModelPool(root,agent),{code:'SYMLINK_PATH'});
});

test('registered reasoning effort can be changed or cleared without accepting arbitrary capability claims',t=>{
 const initial=sourceConfig({routes:[route({reasoningEfforts:['low','high'],defaultReasoningEffort:'low'})],allowCurrentSessionFallback:false});
 const {root}=fixture(t,initial),agent=allowed();
 let view=readModelPool(root,agent);
 const save=effort=>saveModelPool(root,agent,{routing:{...view.routing,routes:[{...view.routing.routes[0],defaultReasoningEffort:effort}]},expectedToken:view.token});
 assert.throws(()=>save('invented'),{code:'MODEL_POOL_INVALID'});
 view=save('high');assert.equal(view.routing.routes[0].defaultReasoningEffort,'high');
 view=save(null);assert.equal(view.routing.routes[0].defaultReasoningEffort,undefined);
});

test('legacy reasoning defaults without a declared capability list are retained but cannot be arbitrarily changed',t=>{
 const {root}=fixture(t,sourceConfig({routes:[route({defaultReasoningEffort:'high'})],allowCurrentSessionFallback:false})),agent=allowed();
 let view=readModelPool(root,agent);
 view=saveModelPool(root,agent,{routing:{...view.routing,defaultRouteId:'preferred'},expectedToken:view.token});
 assert.equal(view.routing.routes[0].defaultReasoningEffort,'high');
 assert.throws(()=>saveModelPool(root,agent,{routing:{...view.routing,routes:[{...view.routing.routes[0],defaultReasoningEffort:'max'}]},expectedToken:view.token}),{code:'MODEL_POOL_INVALID'});
});

test('blank-session consent follows Host selected model and fences changes before first request',t=>{
 const {root}=fixture(t,undefined,{createStore:false});
 let current={provider:'p',model:'m',reasoningEffort:'high'};
 const agent={id:'blank',model:{current:()=>current},session:{header:{id:'blank'},snapshotEvents:()=>[],requestHeader:()=>undefined}};
 const view=readModelPool(root,agent);
 assert.equal(view.authorizationSource,'parent-model');
 assert.deepEqual(view.current,current);
 assert.deepEqual(confirmationSnapshot({workspace:root,setupRecord:{hash:'test'},pool:view.routing},agent).snapshot.current,current);
 assert.ok(view.preview.every(row=>row.selected?.model==='m'));
 const saved=saveModelPool(root,agent,{routing:view.routing,expectedToken:view.token});
 const file=path.join(root,'.android-models.json'),before=fs.readFileSync(file);
 current={provider:'p',model:'other'};
 assert.throws(()=>saveModelPool(root,agent,{routing:saved.routing,expectedToken:saved.token}),{code:'MODEL_POOL_CAS'});
 assert.deepEqual(fs.readFileSync(file),before);
});
