import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JSONStore, digest } from '../lib/store.mjs';
import { Controller } from '../lib/controller.mjs';
import { ReleaseManager } from '../lib/release.mjs';
import { exportHostEnvironment, freezeCases, isQaWritePath, normalizeSetup, openSetup, planSetupUpgrade, applySetupUpgrade, inspectSetup, setupReadiness, assertRuntimeSetup } from '../runtime/setup.mjs';
import { ValidationBridge, validationToolsHash } from '../runtime/validation.mjs';

const env = { runner: 'dsh-test-runner', containment: { backend: 'test' }, runtime: 'electron-v1', libuv: '1.0.0', platform: 'darwin', arch: 'arm64', JAVA_HOME: null, ANDROID_HOME: null, ANDROID_SDK_ROOT: null };
const command = { id: 'fixed-check', validation: true, argv: ['/usr/bin/printf', 'ok'], roles: ['android-state', 'candidate-verifier'], writableRoots: [] };
const input = { files: { 'app/src/main.kt': 'fun main() = Unit\n' }, prompt: 'Inspect one fixed artifact.' };
const assertionSpec = [{ id: 'exit-ok', checkId: 'fixed-check', operator: 'exit-code', expected: 0 }];
function setup({ cases = [], commands = [], qaWriteRoots, routing, baselineVersion } = {}) {
  const value = { schemaVersion: 1, commands, validationPolicy: { version: 'v1', cases }, qaWriteRoots, routing, baselineVersion };
  return JSON.parse(JSON.stringify(value, (_, v) => v === undefined ? undefined : v));
}
function fixedCase(overrides = {}) {
  const item = { id: 'mechanism-one', kind: 'mechanism', repetitions: 1, input, inputHash: digest(input), assertionSpec, assertionsHash: digest(assertionSpec), assertions: ['exit-ok'], checkIds: ['fixed-check'], route: { provider: 'provider', model: 'model' }, environment: env, environmentHash: digest(env), toolConfig: {}, toolsHash: validationToolsHash([command], ['fixed-check'], {}), ...overrides };
  return item;
}
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-setup-')));
  fs.mkdirSync(path.join(root, '.dsh', 'android-team'), { recursive: true });
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new JSONStore({ stateDir: path.join(root, '.dsh', 'android-team', 'controller') });
  return { root, store };
}

test('strict setup schema distinguishes empty, dispatch-ready, checks-ready and candidate-ready', () => {
  const empty = normalizeSetup({});
  assert.equal(setupReadiness(empty).configuration, 'configured');
  assert.equal(setupReadiness(empty).checks, 'unconfigured');
  const dispatch = normalizeSetup(setup());
  assert.equal(setupReadiness(dispatch).dispatch, 'available');
  const checks = normalizeSetup(setup({ commands: [command], cases: [fixedCase()] }));
  assert.equal(setupReadiness(checks, { environment: env }).candidate, 'configured-requires-independent-execution');
  assert.throws(() => normalizeSetup({ unknown: true }), /unknown fields/i);
  assert.throws(() => normalizeSetup(setup({ commands: [{ ...command, roles: ['unknown'] }] }), { roleIds: ['android-state'] }), /unknown role/i);
  assert.throws(() => normalizeSetup(setup({ commands: [command], cases: [fixedCase({ inputHash: 'bad' })] })), /hash/i);
});

test('freezeCases requires a runtime environment export and computes all hashes', () => {
  const inputSetup = setup({ commands: [command], cases: [{ ...fixedCase(), inputHash: undefined, assertions: undefined, assertionsHash: undefined, environment: undefined, environmentHash: undefined, toolsHash: undefined }] });
  const exported = exportHostEnvironment(env, { host: 'dsh-test' });
  const frozen = freezeCases(inputSetup, exported);
  const item = frozen.validationPolicy.cases[0];
  assert.equal(item.inputHash, digest(input));
  assert.equal(item.assertionsHash, digest(assertionSpec));
  assert.equal(item.environmentHash, exported.environmentHash);
  assert.equal(item.toolsHash, validationToolsHash([command], item.checkIds, {}));
  assert.throws(() => freezeCases(inputSetup, { ...exported, source: 'node-cli' }), /actual DSH/i);
});

test('QA write roots accept registered Android test and fixture trees while rejecting business sources', t => {
  const f = fixture(t);
  const config = normalizeSetup(setup({ qaWriteRoots: ['app/src/androidTest/', 'app/src/testFixtures/'] }), { workspace: f.root });
  fs.mkdirSync(path.join(f.root, 'app/src/androidTest'), { recursive: true });
  fs.mkdirSync(path.join(f.root, 'app/src/main'), { recursive: true });
  assert.equal(isQaWritePath(f.root, 'app/src/androidTest/Case.kt', config), true);
  assert.equal(isQaWritePath(f.root, 'app/src/testFixtures/Fixture.kt', config), true);
  assert.equal(isQaWritePath(f.root, 'app/src/main/MainActivity.kt', config), false);
  assert.throws(() => normalizeSetup(setup({ qaWriteRoots: ['app/src/main/'] })), /business source/i);
});

test('openSetup freezes first config and diagnoses warm/cold drift without erasing history', t => {
  const f = fixture(t), first = setup();
  fs.writeFileSync(path.join(f.root, '.android-team.json'), JSON.stringify(first));
  const opened = openSetup(f.root, first, { store: f.store });
  assert.equal(opened.configured, true);
  assert.equal(opened.hash, digest(opened.config));
  assertRuntimeSetup(opened);
  assert.throws(() => openSetup(f.root, setup({ commands: [{ ...command, id: 'other' }] }), { store: f.store }), /setup changed|DRIFT/i);
  const doctor = inspectSetup(f.root, first, { store: f.store });
  assert.deepEqual(doctor.diagnostics, []);
  const cold = openSetup(f.root, undefined, { store: new JSONStore({ stateDir: path.join(f.root, '.dsh', 'android-team', 'controller') }) });
  assert.equal(cold.hash, opened.hash);
});

test('empty setup upgrade requires a safe checkpoint, uses CAS and preserves journal history', t => {
  const f = fixture(t), empty = setup();
  fs.writeFileSync(path.join(f.root, '.android-team.json'), JSON.stringify(empty));
  const opened = openSetup(f.root, empty, { store: f.store });
  const next = setup({ commands: [command], cases: [fixedCase()] });
  const plan = planSetupUpgrade(f.root, next, { store: f.store });
  assert.equal(plan.blockers.length, 0);
  const result = applySetupUpgrade(f.root, next, { store: f.store, expectedHash: plan.expectedHash, expectedRevision: plan.expectedRevision, actorId: 'trusted-host' });
  assert.equal(result.hash, digest(normalizeSetup(next)));
  assert.equal(fs.existsSync(result.historyPath), true);
  fs.writeFileSync(path.join(f.root, '.android-team.json'), JSON.stringify(next));
  const upgraded = openSetup(f.root, undefined, { store: f.store });
  assert.equal(upgraded.config.validationPolicy.cases.length, 1);
  assert.throws(() => applySetupUpgrade(f.root, empty, { store: f.store, expectedHash: plan.expectedHash, expectedRevision: plan.expectedRevision, actorId: 'stale-host' }), /CAS|checkpoint|changed/i);
});

test('upgrade doctor lists active leases and pending evaluation blockers', t => {
  const f = fixture(t), empty = setup(); fs.writeFileSync(path.join(f.root, '.android-team.json'), JSON.stringify(empty));
  const opened = openSetup(f.root, empty, { store: f.store });
  f.store.transaction(state => { state.attempts.a = { id: 'a', runStatus: 'running', resourcesHeld: true, checkRuns: {} }; state.queue.q = { key: 'q', status: 'pending' }; });
  const next = setup({ commands: [command] });
  const plan = planSetupUpgrade(f.root, next, { store: f.store });
  assert.ok(plan.blockers.includes('active-attempt:a'));
  assert.ok(plan.blockers.includes('held-lease:a'));
  assert.ok(plan.blockers.some(item => item.startsWith('evaluation-pending:')));
});

test('unconfigured first use can be upgraded explicitly; stale warm runtime cannot keep using old checks', t => {
  const f = fixture(t), first = openSetup(f.root, undefined, { store: f.store });
  assert.equal(first.status.configuration, 'unconfigured');
  const next = setup({ commands: [command], cases: [fixedCase()] }), plan = planSetupUpgrade(f.root, next, { store: f.store });
  applySetupUpgrade(f.root, next, { store: f.store, ...plan, actorId: 'trusted-host' });
  assert.throws(() => assertRuntimeSetup(first), error => error.code === 'SETUP_RUNTIME_STALE');
  const reopened = openSetup(f.root, undefined, { store: f.store });
  assert.equal(reopened.status.configuration, 'configured');
  assert.equal(reopened.status.checks, 'configured-requires-runtime-probe');
  assert.equal(reopened.status.gui, 'not-implemented');
});

test('warm and cold initialization reject changed source configuration with the same drift reason', t => {
  const f = fixture(t), source = path.join(f.root, '.android-team.json');
  fs.writeFileSync(source, JSON.stringify(setup()));
  const opened = openSetup(f.root, undefined, { store: f.store });
  fs.writeFileSync(source, JSON.stringify(setup({ commands: [command] })));
  assert.throws(() => assertRuntimeSetup(opened), error => error.code === 'SETUP_DRIFT');
  assert.throws(() => openSetup(f.root, undefined, { store: f.store }), error => error.code === 'SETUP_DRIFT');
  assert.deepEqual(inspectSetup(f.root).diagnostics, ['SETUP_DRIFT']);
});

test('configuration rejects duplicate commands, unsafe roots, tampered environment and reports mismatched runtime', t => {
  fixture(t);
  assert.throws(() => normalizeSetup(setup({ commands: [command, command] })), /distinct/i);
  assert.throws(() => normalizeSetup(setup({ commands: [{ ...command, writableRoots: ['../build/'] }] })), /relative/i);
  assert.throws(() => normalizeSetup(setup({ qaWriteRoots: ['app/src/main/tests/'] })), /business/i);
  const exported = exportHostEnvironment(env);
  assert.throws(() => freezeCases(setup({ commands: [command], cases: [fixedCase()] }), { ...exported, environment: { ...env, runtime: 'different' } }), /hash mismatch/i);
  const frozen = normalizeSetup(setup({ commands: [command], cases: [fixedCase()] }));
  assert.equal(setupReadiness(frozen, { environment: { ...env, runtime: 'another-runtime' } }).candidate, 'environment-mismatch');
  assert.equal(frozen.validationPolicy.cases[0].environment.runtime, 'electron-v1');
  assert.equal(isQaWritePath(fixture(t).root, 'src/androidTest/Case.kt', normalizeSetup({})), true);
});

test('any persistent execution slot or active evaluator blocks setup upgrade, including unknown stop', t => {
  const f = fixture(t); openSetup(f.root, undefined, { store: f.store });
  f.store.transaction(state => {
    state.executionSlots = { unknown: { status: 'unknown' }, reserved: { status: 'reserved' } };
    state.evaluators = { parent: { sessionId: 'idle-but-recorded' }, active: { inFlight: true } };
  });
  const plan = planSetupUpgrade(f.root, setup({ commands: [command] }), { store: f.store });
  assert.ok(plan.blockers.includes('execution-slot-unknown:unknown'));
  assert.ok(plan.blockers.includes('execution-slot-reserved:reserved'));
  assert.ok(plan.blockers.includes('active-evaluator:active'));
  assert.ok(!plan.blockers.includes('active-evaluator:parent'));
  assert.throws(() => applySetupUpgrade(f.root, setup({ commands: [command] }), { store: f.store, ...plan, actorId: 'host' }), error => error.code === 'SETUP_UPGRADE_BLOCKED');
});

function initializeLedgers(f) {
  const opened = openSetup(f.root, undefined, { store: f.store });
  const releases = new ReleaseManager({ stateDir: path.join(f.root, '.dsh/android-team/evolution'), validationPolicy: opened.config.validationPolicy });
  const release = releases.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'preserved baseline' }, actorId: 'installer' });
  const controller = new Controller({ workspaceRoot: f.root, store: f.store });
  const bridge = new ValidationBridge({ workspace: f.root, releases, controller, commands: [], runCheck: () => { throw new Error('not part of setup upgrade'); } });
  f.store.transaction(state => {
    state.attempts.archived = { id: 'archived', runStatus: 'completed', resourcesHeld: false, evidence: [{ value: 'preserve this evidence' }], checkRuns: {} };
    state.queue.recorded = { key: 'recorded', status: 'recorded', result: 'preserved' };
  });
  return { opened, releases, release, controller, bridge };
}

test('interrupted upgrade recovers all three ledgers without erasing release and attempt history', t => {
  const f = fixture(t), initialized = initializeLedgers(f), next = setup({ commands: [command], cases: [fixedCase()] });
  const plan = planSetupUpgrade(f.root, next, { store: f.store });
  const configPath = path.join(f.root, 'next.json'); fs.writeFileSync(configPath, JSON.stringify(next));
  const script = `import fs from 'node:fs';
    import { applySetupUpgrade } from ${JSON.stringify(new URL('../runtime/setup.mjs', import.meta.url).href)};
    const [root, configPath, expectedHash, revision] = process.argv.slice(1), original = fs.renameSync;
    fs.renameSync = function (from, to) {
      const result = original.call(this, from, to);
      if (to === root + '/.dsh/android-team/validation/state.json') {
        const state = JSON.parse(fs.readFileSync(to));
        if (state.validationBridge.setup.commandsHash !== ${JSON.stringify(digest([]))}) process.exit(71);
      }
      return result;
    };
    applySetupUpgrade(root, JSON.parse(fs.readFileSync(configPath)), { expectedHash, expectedRevision: Number(revision), actorId: 'trusted-host' });`;
  const crashed = spawnSync(process.execPath, ['--input-type=module', '-e', script, f.root, configPath, plan.expectedHash, String(plan.expectedRevision)], { encoding: 'utf8' });
  assert.equal(crashed.status, 71, crashed.stderr);
  assert.ok(f.store.read(state => state.setupMigration));
  assert.equal(initialized.releases.store.read(state => state.validationPolicy.hash), digest(initialized.opened.config.validationPolicy));
  assert.equal(initialized.bridge.store.read(state => state.validationBridge.setup.commandsHash), digest(next.commands));
  const recovered = openSetup(f.root, undefined, { store: f.store });
  assert.equal(recovered.revision, 2);
  assert.equal(f.store.read(state => state.setupMigration), undefined);
  assert.deepEqual(f.store.read(state => state.attempts.archived.evidence), [{ value: 'preserve this evidence' }]);
  assert.equal(f.store.read(state => state.queue.recorded.result), 'preserved');
  const evolution = initialized.releases.store.read();
  assert.equal(evolution.releases[initialized.release.hash].files['SKILL.md'], 'preserved baseline');
  assert.equal(evolution.active['android-state'], initialized.release.hash);
  assert.equal(evolution.validationPolicyHistory.length, 1);
  assert.equal(evolution.validationPolicy.hash, digest(next.validationPolicy));
  assert.equal(fs.readdirSync(path.join(f.root, '.dsh/android-team/setup-history')).length, 1);
});

test('setup migration marker blocks Controller launches and native checks', t => {
  const f = fixture(t), initialized = initializeLedgers(f), controller = initialized.controller;
  const task = { id: 'blocked', objective: 'Inspect one file', deliverable: 'one finding', ac: ['one-finding'], baseline: 'frozen', scope: { read: [], write: [], forbid: [] }, contracts: { frozen: true, input: 'one file', output: 'one finding' }, selfTests: ['fixed-check'], integrationOwner: 'integrator', seams: ['handoff'] };
  controller.registerTask(task);
  const actor = { actorId: 'worker', roleId: 'android-state', release: initialized.release, route: { provider: 'test', model: 'test' }, parentSessionId: 'parent' };
  const attempt = controller.createAttempt(task.id, actor);
  f.store.transaction(state => { state.setupMigration = { pending: true }; });
  assert.throws(() => controller.beginCheck(attempt.id, { id: 'check', commandId: 'fixed-check', containment: { backend: 'test' } }), error => error.code === 'SETUP_UPGRADE_PENDING');
  assert.throws(() => controller.createAttempt(task.id, actor), error => error.code === 'SETUP_UPGRADE_PENDING');
});

test('doctor and freeze-cases CLIs use exported runtime identity and refuse overwriting output', t => {
  const f = fixture(t), tooling = fileURLToPath(new URL('../tooling/', import.meta.url));
  const draft = path.join(f.root, 'draft.json'), environment = path.join(f.root, 'environment.json'), output = path.join(f.root, 'frozen.json');
  fs.writeFileSync(draft, JSON.stringify(setup({ commands: [command], cases: [fixedCase()] })));
  fs.writeFileSync(environment, JSON.stringify(exportHostEnvironment(env)));
  const run = (name, argv) => spawnSync(process.execPath, [path.join(tooling, name), ...argv], { encoding: 'utf8' });
  const freeze = run('freeze-cases.mjs', ['--input', draft, '--environment', environment, '--output', output]);
  assert.equal(freeze.status, 0, freeze.stderr);
  assert.equal(JSON.parse(fs.readFileSync(output)).validationPolicy.cases[0].environment.runtime, env.runtime);
  assert.equal(run('freeze-cases.mjs', ['--input', draft, '--environment', environment, '--output', output]).status, 1);
  const doctor = run('doctor.mjs', ['--workspace', f.root, '--config', output, '--environment', environment]);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.equal(JSON.parse(doctor.stdout).candidate, 'configured-requires-independent-execution');
  assert.equal(fs.existsSync(path.join(f.root, '.dsh/android-team/controller/state.json')), false);
});

test('nested Flutter test roots are QA assets but application source stays protected',t=>{
 const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'android-qa-flutter-'));
 t.after(()=>fs.rmSync(workspace,{recursive:true,force:true}));
 fs.mkdirSync(path.join(workspace,'cc_helper_app'),{recursive:true});fs.writeFileSync(path.join(workspace,'cc_helper_app/pubspec.yaml'),'name: fixture\n');
 assert.equal(isQaWritePath(workspace,'cc_helper_app/test/state_test.dart',{}),true);
 assert.equal(isQaWritePath(workspace,'cc_helper_app/integration_test/flow_test.dart',{}),true);
 assert.equal(isQaWritePath(workspace,'cc_helper_app/lib/state.dart',{}),false);
 assert.equal(isQaWritePath(workspace,'arbitrary/test/file.dart',{}),false);
});

test('QA report assets are allowed only within the testing report area',t=>{
 const f=fixture(t);
 assert.equal(isQaWritePath(f.root,'docs/testing/cycles/cycle1/QA-REVIEW.md',{}),true);
 assert.equal(isQaWritePath(f.root,'docs/testing/reports/result.json',{}),true);
 assert.equal(isQaWritePath(f.root,'docs/testing/cycles/cycle1/business.dart',{}),false);
 assert.equal(isQaWritePath(f.root,'docs/product/requirements.md',{}),false);
});
