import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBaseline, executionText, presetForRelease } from '../roles/baseline.mjs';
import { materialize, defaultBundleRoot } from '../roles/materialize.mjs';
import { validateBaselines } from '../roles/validate.mjs';
import { JSONStore, digest } from '../lib/store.mjs';
import { ReleaseManager } from '../lib/release.mjs';
import { planBaselineUpgrade, applyBaselineUpgrade } from '../tooling/upgrade-baseline.mjs';
import { apply as applyScope } from '../scope.mjs';

function temporary(t) { const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-baseline-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; }
function setup(t) {
  const root = temporary(t), dir = path.join(root, '.dsh/android-team');
  const controller = new JSONStore({ stateDir: path.join(dir, 'controller') }); controller.transaction(state => { state.leadPins = { oldRoot: 'old-pinned-hash' }; });
  const releases = new ReleaseManager({ stateDir: path.join(dir, 'evolution'), validationPolicy: { version: 'v1', cases: [] } });
  const baseline = loadBaseline('v0001');
  for (const pack of Object.values(baseline.rolePackages)) releases.bootstrap({ ...pack, actorId: 'test-bootstrap' });
  return { root, controller, releases };
}

test('all immutable baselines validate and generator preserves frozen v1/v2 byte for byte', t => {
  const root = temporary(t); fs.cpSync(defaultBundleRoot, root, { recursive: true });
  const oldManifests = ['v0001', 'v0002'].map(version => JSON.parse(fs.readFileSync(path.join(root, `roles/baseline-${version}.manifest.json`), 'utf8')));
  const before = oldManifests.map(manifest => manifest.assets.map(asset => [asset.path, digest(fs.readFileSync(path.join(root, asset.path)))]));
  materialize({ bundleRoot: root }); materialize({ bundleRoot: root });
  assert.equal(validateBaselines(root).skillCount, 117);
  for (const [index, manifest] of oldManifests.entries()) assert.deepEqual(manifest.assets.map(asset => [asset.path, digest(fs.readFileSync(path.join(root, asset.path)))]), before[index]);
  assert.equal(loadBaseline(undefined, { bundleRoot: root }).version, 'v0003');
});

test('frozen assets and candidate policy resources fail closed on changes', t => {
  const root = temporary(t); fs.cpSync(defaultBundleRoot, root, { recursive: true });
  const asset = path.join(root, 'policy/tool-capabilities-v0002.json'); fs.appendFileSync(asset, '\n');
  assert.throws(() => loadBaseline('v0002', { bundleRoot: root }), { code: 'BASELINE_TAMPERED' });
  assert.throws(() => materialize({ bundleRoot: root }), /Refusing to overwrite immutable content/);
  const release = loadBaseline().rolePackages.evaluator;
  assert.match(executionText(release), /android_evaluation_report/);
  assert.equal(presetForRelease('evaluator', release), 'fused-android-evaluator-v0001');
  const missing = structuredClone(release); delete missing.files['execution-v0003.md'];
  assert.throws(() => executionText(missing), { code: 'BASELINE_POLICY' });
});

test('frozen capability index plus explicit runtime query extensions match Android registrations', () => {
  const index = JSON.parse(loadBaseline().rolePackages.lead.files['tool-capabilities-v0003.json']);
  for (const [group, expected] of Object.entries(index.groups)) {
    const names = [];
    const ctx = { on() {}, effect(fn) { fn(); }, tools: { getAll() { return []; }, register(tool) { names.push(tool.name); return () => {}; }, guard() { return () => {}; } }, systemPrompt: { section() { return () => {}; } } };
    applyScope(ctx, { group });
    // This unit test only observes our registrations. Real host visibility and
    // ask_user_question execution are covered by preset-lifecycle.test.mjs.
    const additions = group === 'lead' ? ['android_evaluations','android_candidates','android_evaluation_synthesize','android_propose_synthesized','android_wait','android_git','android_models','android_retry'] : [];
    if(group!=='evaluator')additions.push('android_task','android_search');
    if(['lead','engineering','qa'].includes(group))additions.push('android_tests','android_test','android_test_control','android_device','android_mobile');
    if(['lead','engineering','qa','review'].includes(group))additions.push('android_test_result','android_device_result');
    assert.deepEqual(names.sort(), [...expected.filter(name => name.startsWith('android_')), ...additions].sort());
    assert.ok(expected.includes('glob') && expected.includes('grep'), 'historical index includes optional inherited search tools');
  }
  assert.ok(index.groups.lead.includes('ask_user'), 'preserve the immutable legacy question name');
  assert.ok(!index.groups.design.includes('android_check'));
  assert.ok(index.groups.evaluator.includes('android_evaluation_report'));
  assert.ok(!index.groups.evaluator.includes('android_report'));
  assert.match(index.limitations.memberContinuation, /not_exposed/);
});

test('baseline preview has no state side effects; loading v3 never changes existing active', t => {
  const { root, releases, controller } = setup(t);
  const before = fs.readFileSync(releases.store.file, 'utf8'), controllerBefore = fs.readFileSync(controller.file, 'utf8');
  loadBaseline(); const plan = planBaselineUpgrade(root);
  assert.equal(plan.roleCount, 39); assert.deepEqual(plan.blockers, []);
  assert.equal(fs.readFileSync(releases.store.file, 'utf8'), before); assert.equal(fs.readFileSync(controller.file, 'utf8'), controllerBefore);
  assert.equal(releases.resolve('lead').version, 'v0001');
});

test('explicit upgrade atomically moves future choices while preserving old releases and all pins', t => {
  const { root, releases, controller } = setup(t), old = releases.resolve('lead');
  controller.transaction(state => { state.attempts.historic = { id: 'historic', runStatus: 'completed', reportStatus: 'received', release: { hash: old.hash }, resourcesHeld: false }; state.leadPins.oldRoot = old.hash; });
  const before = controller.read(); const plan = planBaselineUpgrade(root);
  const result = applyBaselineUpgrade(plan, 'engineering-review');
  assert.equal(result.changes.length, 39); assert.equal(result.validationLevel, 'baseline_only');
  assert.equal(releases.resolve('lead').version, 'v0003'); assert.deepEqual(releases.verify(old.hash), old);
  assert.deepEqual(controller.read().leadPins, before.leadPins); assert.deepEqual(controller.read().attempts, before.attempts);
  assert.equal(releases.resolve('lead').parentHash, old.hash);
  assert.throws(() => applyBaselineUpgrade(plan, 'engineering-review'), { code: 'ACTIVE_CAS' });
});

test('upgrade refuses active work, unknown checks, queued evaluations, setup migrations and unfinished comparisons', t => {
  const { root, releases, controller } = setup(t);
  const scenarios = [
    state => { state.executionSlots = { live: { kind: 'evaluator' } }; },
    state => { state.evaluators = { legacy: { active: true } }; },
    state => { state.attempts.live = { id: 'live', runStatus: 'running' }; },
    state => { state.attempts.live = { id: 'live', runStatus: 'error', resourcesHeld: true }; },
    state => { state.attempts.live = { id: 'live', runStatus: 'error', checkRuns: { check: { status: 'unknown', stopped: false } } }; },
    state => { state.queue.item = { key: 'item', status: 'retry_wait' }; },
    state => { state.setupMigration = { id: 'pending-config' }; }
  ];
  for (const mutate of scenarios) {
    controller.transaction(state => { state.attempts = {}; state.queue = {}; delete state.executionSlots; delete state.evaluators; delete state.setupMigration; mutate(state); });
    const plan = planBaselineUpgrade(root); assert.ok(plan.blockers.length); assert.throws(() => applyBaselineUpgrade(plan, 'engineering-review'), { code: 'BASELINE_UPGRADE_BLOCKED' });
  }
  assert.equal(releases.resolve('lead').version, 'v0001');
});

test('failed version conflict cannot partially upgrade earlier roles', t => {
  const { root, releases } = setup(t);
  const original = releases.store.read().active, last = loadBaseline().catalog.roles.filter(role => !['evaluator', 'candidate-verifier'].includes(role.id)).at(-1).id;
  releases.propose({ roleId: last, version: 'v0003', files: { ...releases.resolve(last).files, 'SKILL.md': 'conflicting proposed version' }, authorId: 'author', parentHash: original[last], reason: 'test immutable collision' });
  releases.store.transaction(state => { for (const c of Object.values(state.candidates)) c.status = 'rejected'; });
  const plan = planBaselineUpgrade(root);
  assert.throws(() => applyBaselineUpgrade(plan, 'engineering-review'), { code: 'VERSION_IMMUTABLE' });
  assert.deepEqual(releases.store.read().active, original);
});

test('upgrade blocks unfinished comparison ledgers and configuration drift after preview', t => {
  const { root, controller } = setup(t), plan = planBaselineUpgrade(root);
  controller.transaction(state => { state.projectSetup = { hash: 'changed', revision: 2 }; });
  assert.throws(() => applyBaselineUpgrade(plan, 'engineering-review'), { code: 'UPGRADE_SETUP_CAS' });
  const validation = new JSONStore({ stateDir: path.join(root, '.dsh/android-team/validation') });
  validation.transaction(state => { state.validationBridge = { comparisons: { incomplete: { id: 'incomplete', observationIds: { baseline: 'observed' } } } }; });
  const blocked = planBaselineUpgrade(root);
  assert.ok(blocked.blockers.includes('unfinished-comparison:incomplete'));
  assert.throws(() => applyBaselineUpgrade(blocked, 'engineering-review'), { code: 'BASELINE_UPGRADE_BLOCKED' });
});

test('registry rejects ordinary candidates changing shared policy resources or fixed evaluator roles', t => {
  const { releases } = setup(t), parent = releases.resolve('android-state');
  const candidate = { roleId: parent.roleId, version: 'v0003', parentHash: parent.hash, authorId: 'author', reason: 'bounded method improvement' };
  assert.throws(() => releases.propose({ ...candidate, files: { ...parent.files, 'execution-v0001.md': 'raise limits' } }), { code: 'CANDIDATE_SCOPE' });
  const evaluator = releases.resolve('evaluator');
  assert.throws(() => releases.propose({ ...candidate, roleId: evaluator.roleId, parentHash: evaluator.hash, files: { ...evaluator.files, 'SKILL.md': 'self-improved evaluator' } }), { code: 'CANDIDATE_SCOPE' });
  assert.equal(releases.propose({ ...candidate, files: { ...parent.files, 'SKILL.md': parent.files['SKILL.md'] + '\nRefined method.\n' } }).status, 'proposed');
});
