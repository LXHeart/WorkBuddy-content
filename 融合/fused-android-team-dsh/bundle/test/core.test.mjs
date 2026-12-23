import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Controller, PersistentQueue, ReleaseManager, JSONStore, digest } from '../lib/index.mjs';

const lib = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../lib');
const url = name => pathToFileURL(path.join(lib, name)).href;
function fixture(t, overrides = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fused-dsh-core-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^fused-dsh-core-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const evolution = path.join(root, '.state', 'evolution');
  const releases = new ReleaseManager({ stateDir: evolution });
  const release = releases.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'frozen initial role' }, actorId: 'installer' });
  const options = { workspaceRoot: root, stateDir: path.join(root, '.state', 'controller'), ...overrides };
  return { root, releases, release, options, controller: new Controller(options) };
}
const spec = (id, write = [`${id}.mjs`], extra = {}) => ({ id, objective: `Implement the ${id} state transition`, deliverable: 'One isolated state machine', ac: [`${id}-ac`], baseline: 'frozen-commit', scope: { read: [], write, forbid: [] }, contracts: { input: 'request-v1', output: 'state-v1', frozen: true }, selfTests: ['node --test isolated.test.mjs'], integrationOwner: 'integrator', seams: ['state-page'], dependencies: [], resources: [], ...extra });
const actor = (release, actorId, extra = {}) => ({ actorId, roleId: release.roleId, release, route: { provider: 'approved', model: 'quality-model' }, parentSessionId: 'parent-session', preset: 'engineering-v0001', ...extra });
const report = { changedPaths: [], tests: [{ command: 'node --test', exitCode: 0 }], evidence: ['engineering-log'], unfinished: [], deviations: [] };
const evaluation = { category: 'no_change', attribution: 'uncertain', evidence: ['registered-window'] };
const code = wanted => error => error.code === wanted;
function runChild(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject); child.on('close', exitCode => exitCode === 0 ? resolve(stdout) : reject(new Error(`Child ${exitCode}: ${stderr}`)));
  });
}
function crashAfterReady(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '', errors = '', killed = false;
    child.stdout.on('data', data => { output += data; if (!killed && output.includes('READY')) { killed = true; child.kill('SIGKILL'); } });
    child.stderr.on('data', data => { errors += data; }); child.on('error', reject);
    child.on('close', (exitCode, signal) => signal === 'SIGKILL' ? resolve(output) : reject(new Error(`Expected injected crash, got ${exitCode}: ${errors}`)));
  });
}

test('granularity gate rejects incomplete or broad work; immutable task registration', t => {
  const { controller } = fixture(t);
  assert.throws(() => controller.registerTask(spec('bad', ['x.mjs'], { contracts: { frozen: false } })), code('GRANULARITY_GATE'));
  assert.throws(() => controller.registerTask(spec('broad', ['x.mjs'], { objective: '开发整个客户端' })), code('GRANULARITY_GATE'));
  assert.throws(() => controller.registerTask(spec('wide', ['./'])), code('PATH_ESCAPE'));
  controller.registerTask(spec('small'));
  assert.equal(controller.registerTask(spec('small')).id, 'small');
  assert.throws(() => controller.registerTask(spec('small', ['small.mjs'], { objective: 'A different objective' })), code('TASK_IMMUTABLE'));
});

test('disjoint writes run concurrently; exact file, parent directory and device conflicts block', t => {
  const { controller, release } = fixture(t, { maxActive: 8 });
  for (const task of [spec('a', ['src/a.mjs']), spec('b', ['src/b.mjs']), spec('same', ['src/a.mjs']), spec('directory', ['src/'])]) controller.registerTask(task);
  const a = controller.createAttempt('a', actor(release, 'actor-a'));
  const b = controller.createAttempt('b', actor(release, 'actor-b'));
  assert.equal(controller.assertWrite(a.id, 'src/a.mjs').endsWith('/src/a.mjs'), true);
  assert.throws(() => controller.assertWrite(a.id, 'src/b.mjs'), code('WRITE_SCOPE'));
  assert.throws(() => controller.createAttempt('same', actor(release, 'actor-same')), code('WRITE_CONFLICT'));
  assert.throws(() => controller.createAttempt('directory', actor(release, 'actor-dir')), code('WRITE_CONFLICT'));
  assert.notEqual(a.id, b.id);
  controller.registerTask(spec('qa-a', [], { resources: ['avd:pixel-api35'] }));
  controller.registerTask(spec('qa-b', [], { resources: ['avd:pixel-api35'] }));
  const qa = controller.createAttempt('qa-a', actor(release, 'qa-a'));
  controller.finishRun(qa.id, { status: 'error' });
  assert.throws(() => controller.createAttempt('qa-b', actor(release, 'qa-b')), code('RESOURCE_CONFLICT'));
  assert.throws(() => controller.releaseResources(qa.id, { actorStopped: true, resourcesReady: false, evidence: ['stop'] }), code('SAFE_HANDOFF_REQUIRED'));
  controller.releaseResources(qa.id, { actorStopped: true, resourcesReady: true, evidence: ['host-confirmed-stopped-and-device-ready'] });
  assert.equal(controller.createAttempt('qa-b', actor(release, 'qa-b')).resourceStatus, 'held');
});

test('public controller defaults to two simultaneous child attempts', t => {
  const { controller, release } = fixture(t);
  for (const id of ['one', 'two', 'three']) controller.registerTask(spec(id));
  controller.createAttempt('one', actor(release, 'one'));
  controller.createAttempt('two', actor(release, 'two'));
  assert.throws(() => controller.createAttempt('three', actor(release, 'three')), code('CONCURRENCY_LIMIT'));
});

test('unconfirmed actor stop retains source and device domains through duplicate completion and cold recovery', t => {
  const f = fixture(t);
  f.controller.registerTask(spec('unknown-actor', ['src/shared.mjs'], { resources: ['avd:pixel'] }));
  const attempt = f.controller.createAttempt('unknown-actor', actor(f.release, 'unknown-actor'));
  f.controller.submitReport(attempt.id, report);
  f.controller.finishRun(attempt.id, { status: 'completed', actorStopped: false, resourcesSafe: true });
  f.controller.finishRun(attempt.id, { status: 'completed', actorStopped: true, resourcesSafe: true });
  const recovered = new Controller(f.options), held = recovered.getAttempt(attempt.id);
  assert.equal(held.actorStopped, false);
  assert.equal(held.sourceWritesHeld, true);
  assert.equal(held.namedResourcesHeld, true);
  assert.equal(held.handoffRequired, true);
  recovered.registerTask(spec('same-source', ['src/shared.mjs']));
  recovered.registerTask(spec('same-device', [], { resources: ['avd:pixel'] }));
  assert.throws(() => recovered.createAttempt('same-source', actor(f.release, 'new-source')), code('WRITE_CONFLICT'));
  assert.throws(() => recovered.createAttempt('same-device', actor(f.release, 'new-device')), code('RESOURCE_CONFLICT'));
  assert.throws(() => recovered.setAcceptance(attempt.id, { actorId: 'independent', status: 'passed', assertions: { 'unknown-actor-ac': true }, evidence: ['inspection'] }), code('STOP_CONFIRMATION_REQUIRED'));
  recovered.releaseResources(attempt.id, { actorStopped: true, resourcesReady: true, evidence: ['host-confirmed-stop'] });
  assert.equal(recovered.getAttempt(attempt.id).actorStopped, true);
  assert.equal(recovered.createAttempt('same-source', actor(f.release, 'new-source')).sourceWritesHeld, true);
});

test('late unknown actor result tightens a terminal lease and keeps stopped check roots until handoff', t => {
  const f = fixture(t);
  f.controller.registerTask(spec('late-unknown', ['src/old.mjs']));
  const attempt = f.controller.createAttempt('late-unknown', actor(f.release, 'late-unknown'));
  f.controller.beginCheck(attempt.id, { id: 'build', commandId: 'test', containment: { backend: 'unit-test' }, writableRoots: ['build/'] });
  f.controller.endCheck(attempt.id, 'build', { stopped: true, evidence: ['exit'] });
  f.controller.finishRun(attempt.id, { status: 'error', actorStopped: true });
  assert.equal(f.controller.getAttempt(attempt.id).resourcesHeld, false);
  f.controller.finishRun(attempt.id, { status: 'error', actorStopped: false });
  f.controller.finishRun(attempt.id, { status: 'error', actorStopped: true });
  f.controller.registerTask(spec('new-build', ['build/next.bin']));
  assert.equal(f.controller.getAttempt(attempt.id).checkWritesHeld, true);
  assert.throws(() => f.controller.createAttempt('new-build', actor(f.release, 'new-build')), code('WRITE_CONFLICT'));
});

test('normal stop, missing report and independent acceptance remain separate; revisions and meta exclusion', t => {
  const { controller, release } = fixture(t);
  controller.registerTask(spec('work'));
  const a = controller.createAttempt('work', actor(release, 'actor-work'));
  controller.bindChild(a.id, { childSessionId: 'actor-work', messageId: 'message-1', startSeq: 1 });
  controller.appendEvidence(a.id, { kind: 'output', text: '处理中' });
  controller.finishRun(a.id, { status: 'completed', endSeq: 9 });
  controller.finishRun(a.id, { status: 'completed', endSeq: 9 });
  assert.equal(controller.queue.list().length, 1);
  assert.equal(controller.getAttempt(a.id).reportStatus, 'missing');
  assert.equal(controller.getAttempt(a.id).acceptanceStatus, 'pending');
  assert.throws(() => controller.setAcceptance(a.id, { actorId: 'independent-qa', status: 'passed', assertions: { 'work-ac': true }, evidence: ['qa'] }), code('RESULT_INCOMPLETE'));
  controller.submitReport(a.id, report);
  assert.throws(() => controller.setAcceptance(a.id, { actorId: 'actor-work', status: 'passed', assertions: { 'work-ac': true }, evidence: ['self'] }), code('SELF_ACCEPTANCE'));
  controller.setAcceptance(a.id, { actorId: 'independent-qa', status: 'passed', assertions: { 'work-ac': true }, evidence: ['independent-qa-command'] });
  assert.equal(controller.getTask('work').status, 'passed');
  assert.equal(controller.queue.list().length, 3);
  controller.appendEvidence(a.id, { kind: 'qa', finding: 'supplemental result' });
  assert.equal(controller.queue.list().length, 4);
  controller.registerTask(spec('meta', [], { meta: true }));
  const meta = controller.createAttempt('meta', actor(release, 'meta-actor'));
  controller.finishRun(meta.id, { status: 'cancelled' });
  assert.equal(controller.queue.list().length, 4);
});

test('stale completed attempts cannot pass during or after a retry, and empty changedPaths never skips write-domain validation', t => {
  const { root, controller, release } = fixture(t);
  controller.registerTask(spec('retryable', ['retry.mjs']));
  controller.registerTask(spec('downstream', ['downstream.mjs'], { dependencies: ['retryable'] }));

  const first = controller.createAttempt('retryable', actor(release, 'worker-v1'), { id: 'attempt-v1' });
  controller.complete(first.id, { report });
  fs.writeFileSync(path.join(root, 'retry.mjs'), 'version-2');
  const second = controller.createAttempt('retryable', actor(release, 'worker-v2'), { id: 'attempt-v2' });
  assert.equal(controller.getTask('retryable').status, 'running');
  assert.throws(() => controller.setAcceptance(first.id, { actorId: 'qa', status: 'passed', assertions: { 'retryable-ac': true }, evidence: ['qa-v1'] }), code('STALE_ATTEMPT'));
  assert.equal(controller.getTask('retryable').status, 'running');
  assert.throws(() => controller.createAttempt('downstream', actor(release, 'downstream-worker')), code('DEPENDENCY_PENDING'));

  controller.complete(second.id, { report: { ...report, changedPaths: [{ path: 'retry.mjs', hash: digest('version-2') }] } });
  controller.setAcceptance(second.id, { actorId: 'qa', status: 'passed', assertions: { 'retryable-ac': true }, evidence: ['qa-v2'] });
  assert.equal(controller.getTask('retryable').status, 'passed');
  assert.throws(() => controller.setAcceptance(first.id, { actorId: 'qa-2', status: 'passed', assertions: { 'retryable-ac': true }, evidence: ['qa-v1-late'] }), code('STALE_ATTEMPT'));
  assert.equal(controller.createAttempt('downstream', actor(release, 'downstream-worker')).runStatus, 'registered');

  controller.registerTask(spec('undeclared-change', ['undeclared.mjs']));
  const undeclared = controller.createAttempt('undeclared-change', actor(release, 'undeclared-worker'));
  fs.writeFileSync(path.join(root, 'undeclared.mjs'), 'not declared');
  controller.complete(undeclared.id, { report });
  assert.throws(() => controller.setAcceptance(undeclared.id, { actorId: 'qa-3', status: 'passed', assertions: { 'undeclared-change-ac': true }, evidence: ['qa-undeclared'] }), code('ARTIFACT_MISMATCH'));
  assert.equal(controller.getTask('undeclared-change').status, 'awaiting_acceptance');
});

test('launch failure, cancellation and reuse of one child session retain distinct attempts', t => {
  const { controller, release, options } = fixture(t);
  controller.registerTask(spec('first')); controller.registerTask(spec('second'));
  const failed = controller.createAttempt('first', actor(release, 'child-reused'));
  controller.finishRun(failed.id, { status: 'start_failed', error: 'spawn rejected' });
  assert.equal(controller.getAttempt(failed.id).childSessionId, undefined);
  const second = controller.createAttempt('second', actor(release, 'child-reused'));
  controller.bindRun(second.id, { childSessionId: 'child-reused', startSeq: 20, messageId: 'second-dispatch' });
  controller.finishRun(second.id, { status: 'cancelled', endSeq: 24 });
  const restored = new Controller(options); restored.recover();
  assert.equal(restored.queue.list().length, 2);
  assert.equal(restored.getAttempt(failed.id).runStatus, 'start_failed');
  assert.equal(restored.getAttempt(second.id).startSeq, 20);
});

test('parent AC needs mapped child assertions, dependency acceptance and independent seam evidence', t => {
  const { controller, release } = fixture(t);
  const parent = spec('parent', [], { kind: 'aggregate', ac: ['parent-ac'], coverage: { 'parent-ac': [{ taskId: 'child', assertionId: 'child-ac' }] }, seams: ['login-seam'] });
  controller.registerTask(parent);
  controller.registerTask(spec('child', ['child.mjs'], { parentId: 'parent' }));
  controller.registerTask(spec('downstream', ['next.mjs'], { dependencies: ['child'] }));
  assert.throws(() => controller.createAttempt('downstream', actor(release, 'next-actor')), code('DEPENDENCY_PENDING'));
  const child = controller.createAttempt('child', actor(release, 'child-actor'));
  controller.complete(child.id, { report });
  controller.setAcceptance(child.id, { actorId: 'qa', status: 'passed', assertions: { 'child-ac': true }, evidence: ['qa-child'] });
  assert.equal(controller.aggregateTask('parent').status, 'pending');
  assert.throws(() => controller.aggregateTask('parent', { actorId: 'child-actor', assertions: { 'login-seam': true }, evidence: ['self'] }), code('SELF_ACCEPTANCE'));
  assert.equal(controller.aggregateTask('parent', { actorId: 'seam-qa', assertions: { 'login-seam': true }, evidence: ['real-integration'] }).status, 'passed');
  assert.equal(controller.createAttempt('downstream', actor(release, 'next-actor')).runStatus, 'registered');
});

test('report hashes verify dirty and untracked file content; out-of-domain reports are rejected', t => {
  const { root, controller, release } = fixture(t);
  fs.writeFileSync(path.join(root, 'dirty.mjs'), 'already dirty before work');
  controller.registerTask(spec('hashes', ['dirty.mjs', 'untracked.mjs']));
  const a = controller.createAttempt('hashes', actor(release, 'hash-actor'));
  fs.writeFileSync(path.join(root, 'dirty.mjs'), 'second modification');
  fs.writeFileSync(path.join(root, 'untracked.mjs'), 'new untracked file');
  assert.throws(() => controller.submitReport(a.id, { ...report, changedPaths: [{ path: 'dirty.mjs', hash: digest('already dirty before work') }] }), code('ARTIFACT_MISMATCH'));
  assert.throws(() => controller.submitReport(a.id, { ...report, changedPaths: [{ path: 'foreign.mjs', hash: digest('x') }] }), code('WRITE_SCOPE'));
  controller.submitReport(a.id, { ...report, changedPaths: [{ path: 'dirty.mjs', hash: digest('second modification') }, { path: 'untracked.mjs', hash: digest('new untracked file') }] });
  assert.equal(controller.getAttempt(a.id).reportStatus, 'received');
});

test('explicit add, modify and delete changes preserve baseline hashes and acceptance freshness', t => {
  const { root, controller, release } = fixture(t);
  fs.writeFileSync(path.join(root, 'modified.txt'), 'before');
  fs.writeFileSync(path.join(root, 'removed.txt'), 'removed-before');
  controller.registerTask(spec('file-operations', ['added.txt', 'modified.txt', 'removed.txt']));
  const a = controller.createAttempt('file-operations', actor(release, 'file-worker'));
  fs.writeFileSync(path.join(root, 'added.txt'), 'new');
  fs.writeFileSync(path.join(root, 'modified.txt'), 'after');
  fs.unlinkSync(path.join(root, 'removed.txt'));
  const changes = [
    { path: 'added.txt', operation: 'add', beforeHash: null, afterHash: digest('new') },
    { path: 'modified.txt', operation: 'modify', beforeHash: digest('before'), afterHash: digest('after') },
    { path: 'removed.txt', operation: 'delete', beforeHash: digest('removed-before'), afterHash: null },
  ];
  assert.throws(() => controller.submitReport(a.id, { ...report, changedPaths: [{ ...changes[2], beforeHash: digest('wrong') }] }), code('ARTIFACT_MISMATCH'));
  assert.throws(() => controller.submitReport(a.id, { ...report, changedPaths: [{ ...changes[2], beforeHash: null }] }), code('INVALID_REPORT'));
  assert.throws(() => controller.submitReport(a.id, { ...report, changedPaths: [changes[0], changes[0]] }), code('INVALID_REPORT'));
  controller.complete(a.id, { report: { ...report, changedPaths: changes } });
  const decision = { actorId: 'file-verifier', status: 'passed', assertions: { 'file-operations-ac': true }, evidence: ['full-diff'] };
  fs.writeFileSync(path.join(root, 'removed.txt'), 'reappeared');
  assert.throws(() => controller.setAcceptance(a.id, decision), code('ARTIFACT_MISMATCH'));
  fs.unlinkSync(path.join(root, 'removed.txt'));
  assert.equal(controller.setAcceptance(a.id, decision).acceptanceStatus, 'passed');
});

test('all stale acceptance states are fenced and identical decisions do not requeue', t => {
  const { controller, release } = fixture(t);
  controller.registerTask(spec('acceptance-fence', []));
  const first = controller.createAttempt('acceptance-fence', actor(release, 'first'));
  controller.complete(first.id, { report });
  const second = controller.createAttempt('acceptance-fence', actor(release, 'second'));
  controller.complete(second.id, { report });
  const decision = { actorId: 'qa', status: 'passed', assertions: { 'acceptance-fence-ac': true }, evidence: ['current'], expectedEvidenceRevision: second.evidenceRevision + 1 };
  const accepted = controller.setAcceptance(second.id, decision);
  const queued = controller.queue.list().length;
  const replay = controller.setAcceptance(second.id, decision);
  assert.equal(replay.evidenceRevision, accepted.evidenceRevision);
  assert.equal(replay.acceptanceHistory.length, 1);
  assert.equal(controller.queue.list().length, queued);
  for (const status of ['passed', 'failed', 'blocked', 'pending']) {
    assert.throws(() => controller.setAcceptance(first.id, { ...decision, status }), code('STALE_ATTEMPT'));
    assert.equal(controller.getTask('acceptance-fence').status, 'passed');
  }
  assert.throws(() => controller.setAcceptance(second.id, { ...decision, status: 'failed' }), code('ACCEPTANCE_CAS'));
  const failed = controller.setAcceptance(second.id, { ...decision, status: 'failed', evidence: ['later-rejection'], expectedEvidenceRevision: accepted.evidenceRevision });
  const afterFailureQueue = controller.queue.list().length;
  assert.equal(controller.setAcceptance(second.id, decision).acceptanceStatus, 'failed', 'replaying an older decision does not reverse the current one');
  assert.equal(controller.getAttempt(second.id).evidenceRevision, failed.evidenceRevision);
  assert.equal(controller.queue.list().length, afterFailureQueue);
});

function fastTask(id, extra = {}) {
  return spec(id, [`src/${id}.kt`], {
    dispatchRoleId: 'android-page', riskLevel: 'low', deliveryMode: 'fast',
    objective: `Render the ${id} screen state`, deliverable: 'One isolated Android screen',
    contracts: { frozen: true, input: 'screen model', output: 'rendered screen' },
    ...extra,
  });
}
function finishFastAttempt(controller, attempt, { run = { status: 'exited', code: 0, passed: true, checkId: 'unit-test' }, reportValue = report } = {}) {
  controller.submitReport(attempt.id, reportValue);
  controller.store.transaction(state => {
    state.projectTestRuns ??= {};
    state.projectTestRuns[`host-${attempt.id}`] = { id: `host-${attempt.id}`, attemptId: attempt.id, checkId: 'unit-test', ...run };
  });
  controller.finishRun(attempt.id, { status: 'completed', actorStopped: true });
  return controller.getTask(attempt.taskId);
}

test('low-risk fast integration needs Host test evidence, blocks strict dependencies, and remains unaccepted', t => {
  const { controller, releases } = fixture(t);
  const release = releases.bootstrap({ roleId: 'android-page', version: 'v0001', files: { 'SKILL.md': 'page' }, actorId: 'installer' });
  controller.registerTask({ id: 'aggregate-fast', kind: 'aggregate', objective: 'Summarize child acceptance', ac: ['parent-ac'], baseline: 'frozen-commit', dependencies: [], scope: { read: [], write: [], forbid: [] }, integrationOwner: 'integrator', seams: ['parent-seam'], coverage: { 'parent-ac': [{ taskId: 'fast-page', assertionId: 'fast-page-ac' }] } });
  controller.registerTask(fastTask('fast-page', { parentId: 'aggregate-fast' }));
  const attempt = controller.createAttempt('fast-page', actor(release, 'page-author'));
  assert.equal(finishFastAttempt(controller, attempt).status, 'integration_ready');
  assert.equal(controller.getAttempt(attempt.id).acceptanceStatus, 'pending');
  assert.equal(controller.queue.list().length, 0, 'eligible implementation skips per-attempt evaluator work');

  controller.registerTask(spec('strict-consumer', ['src/consumer.kt'], { dependencies: ['fast-page'] }));
  assert.throws(() => controller.createAttempt('strict-consumer', actor(release, 'strict-consumer')), code('DEPENDENCY_PENDING'));
  controller.registerTask(spec('fast-consumer', ['src/consumer-fast.kt'], {
    dependencies: ['fast-page'], dispatchRoleId: 'android-page', riskLevel: 'low', deliveryMode: 'fast', dependencyMode: 'integration',
    objective: 'Render a follow-up screen state', deliverable: 'One isolated Android screen',
    contracts: { frozen: true, input: 'screen model', output: 'rendered screen' },
  }));
  assert.equal(controller.createAttempt('fast-consumer', actor(release, 'fast-consumer')).runStatus, 'registered');

  assert.equal(controller.aggregateTask('aggregate-fast', { actorId: 'independent', evidence: ['seam-observed'], assertions: { 'parent-seam': true } }).status, 'pending', 'integration_ready cannot satisfy aggregate acceptance');
});

test('fast delivery rejects self-reported tests, unsafe roles, resources, and sensitive task content', t => {
  const { controller, releases } = fixture(t);
  const release = releases.bootstrap({ roleId: 'android-page', version: 'v0099', files: { 'SKILL.md': 'page' }, actorId: 'installer' });
  controller.registerTask(fastTask('self-reported'));
  const self = controller.createAttempt('self-reported', actor(release, 'self-reported-author'));
  assert.equal(finishFastAttempt(controller, self, { run: null }).status, 'awaiting_acceptance');
  assert.ok(controller.queue.list().some(item => item.attemptId === self.id));

  controller.registerTask(fastTask('wrong-role', { dispatchRoleId: 'android-network' }));
  const networkRelease = releases.bootstrap({ roleId: 'android-network', version: 'v0099', files: { 'SKILL.md': 'network' }, actorId: 'installer' });
  assert.throws(() => controller.createAttempt('wrong-role', actor(networkRelease, 'wrong-role-author')), code('FAST_TRACK_POLICY'));

  controller.registerTask(fastTask('resource-fast', { resources: ['device:pixel'] }));
  assert.throws(() => controller.createAttempt('resource-fast', actor(release, 'resource-author')), code('FAST_TRACK_POLICY'));

  controller.registerTask(fastTask('permission-screen', { objective: 'Render permission configuration screen' }));
  assert.throws(() => controller.createAttempt('permission-screen', actor(release, 'permission-author')), code('FAST_TRACK_POLICY'));
});

test('fast delivery does not mistake unrelated check names containing the letters test for test evidence', t => {
  const { controller, releases } = fixture(t);
  const release = releases.bootstrap({ roleId: 'android-page', version: 'v0099', files: { 'SKILL.md': 'page' }, actorId: 'installer' });
  controller.registerTask(fastTask('false-test-name'));
  const attempt = controller.createAttempt('false-test-name', actor(release, 'false-test-author'));
  assert.equal(finishFastAttempt(controller, attempt, { run: { status: 'exited', code: 0, passed: true, checkId: 'latest' } }).status, 'awaiting_acceptance');
  assert.ok(controller.queue.list().some(item => item.attemptId === attempt.id));
});

test('Host test wait holds retry and evaluator until success; test failure falls back to evaluation', t => {
  const { controller, releases, options } = fixture(t);
  const release = releases.bootstrap({ roleId: 'android-page', version: 'v0099', files: { 'SKILL.md': 'page' }, actorId: 'installer' });
  controller.registerTask(fastTask('wait-for-host-test'));
  const attempt = controller.createAttempt('wait-for-host-test', actor(release, 'wait-author'));
  controller.submitReport(attempt.id, report);
  controller.store.transaction(state => { state.projectTestRuns = { running: { id: 'running', attemptId: attempt.id, checkId: 'unit-test', status: 'running' } }; });
  controller.finishRun(attempt.id, { status: 'completed', actorStopped: true });
  assert.equal(controller.getTask('wait-for-host-test').status, 'awaiting_self_test');
  assert.equal(controller.queue.list().length, 0);
  assert.throws(() => controller.createAttempt('wait-for-host-test', actor(release, 'retry-author')), code('TASK_SELF_TEST_PENDING'));

  const recovered = new Controller(options);
  assert.equal(recovered.getTask('wait-for-host-test').status, 'awaiting_self_test');
  recovered.store.transaction(state => { state.projectTestRuns.running.status = 'exited'; state.projectTestRuns.running.code = 1; state.projectTestRuns.running.passed = false; });
  recovered.appendEvidence(attempt.id, { kind: 'project-test', id: 'running', status: 'exited', code: 1, passed: false });
  assert.equal(recovered.getTask('wait-for-host-test').status, 'awaiting_acceptance');
  assert.ok(recovered.queue.list().some(item => item.attemptId === attempt.id));
});

test('failed independent acceptance cannot later be promoted by successful Host test evidence', t => {
  const { controller, releases } = fixture(t);
  const release = releases.bootstrap({ roleId: 'android-page', version: 'v0099', files: { 'SKILL.md': 'page' }, actorId: 'installer' });
  controller.registerTask(fastTask('failed-acceptance'));
  const attempt = controller.createAttempt('failed-acceptance', actor(release, 'failed-author'));
  controller.submitReport(attempt.id, report);
  controller.finishRun(attempt.id, { status: 'completed', actorStopped: true });
  controller.setAcceptance(attempt.id, { actorId: 'independent-qa', status: 'failed', assertions: { 'failed-acceptance-ac': false }, evidence: ['rejected'] });
  controller.store.transaction(state => { state.projectTestRuns = { late: { id: 'late', attemptId: attempt.id, checkId: 'unit-test', status: 'exited', code: 0, passed: true } }; });
  controller.appendEvidence(attempt.id, { kind: 'late-host-test', result: 'passed' });
  assert.equal(controller.getTask('failed-acceptance').status, 'failed');
  assert.equal(controller.getAttempt(attempt.id).integrationReady, false);
});

function verifierFixture(t, { unfinished = [], pendingCheck = false, childSessionId } = {}) {
  const f = fixture(t);
  f.controller.registerTask(spec('verified-target', ['target.txt']));
  const target = f.controller.createAttempt('verified-target', actor(f.release, 'target-author'));
  f.controller.complete(target.id, { report });
  const qaRelease = f.releases.bootstrap({ roleId: 'qa-android', version: 'v0001', files: { 'SKILL.md': 'qa' }, actorId: 'installer' });
  f.controller.registerTask(spec('independent-verifier', [], { evidenceAttempts: [target.id] }));
  const verifier = f.controller.createAttempt('independent-verifier', actor(qaRelease, 'independent-verifier'));
  if (childSessionId) f.controller.bindRun(verifier.id, { childSessionId, startSeq: 0 });
  if (pendingCheck) f.controller.beginCheck(verifier.id, { id: 'verifier-check', commandId: 'unit', containment: { backend: 'test' } });
  f.controller.complete(verifier.id, { report: { ...report, unfinished, acceptance: { status: 'passed', assertions: { 'verified-target-ac': true } } } });
  const binding = { verifierAttemptId: verifier.id, parentSessionId: 'parent-session', allowedVerifierRoleIds: ['qa-android'] };
  return { ...f, target, verifier, binding, qaRelease };
}

test('verifier acceptance rejects unfinished work and native checks that have not stopped', t => {
  const unfinished = verifierFixture(t, { unfinished: ['GUI was not observed'] });
  assert.throws(() => unfinished.controller.acceptFromVerifier(unfinished.target.id, unfinished.binding), code('VERIFIER_INCOMPLETE'));
  assert.equal(unfinished.controller.getTask('verified-target').status, 'awaiting_acceptance');
  const pending = verifierFixture(t, { pendingCheck: true });
  assert.throws(() => pending.controller.acceptFromVerifier(pending.target.id, pending.binding), code('CHECK_CLEANUP_REQUIRED'));
  assert.equal(pending.controller.getTask('verified-target').status, 'awaiting_acceptance');
  const reusedAuthor = verifierFixture(t, { childSessionId: 'target-author' });
  assert.throws(() => reusedAuthor.controller.acceptFromVerifier(reusedAuthor.target.id, reusedAuthor.binding), code('SELF_ACCEPTANCE'));
});

test('verifier target evidence and artifact bindings are frozen at dispatch', t => {
  const evidence = verifierFixture(t);
  evidence.controller.appendEvidence(evidence.target.id, { kind: 'new-finding', text: 'changed after verification started' });
  assert.throws(() => evidence.controller.acceptFromVerifier(evidence.target.id, evidence.binding), code('VERIFIER_STALE'));
  const artifact = verifierFixture(t);
  fs.writeFileSync(path.join(artifact.root, 'target.txt'), 'changed later');
  assert.throws(() => artifact.controller.acceptFromVerifier(artifact.target.id, artifact.binding), code('VERIFIER_STALE'));
});

test('verified acceptance is atomic, idempotent, role-bound and rejects stale competing decisions', t => {
  const f = verifierFixture(t);
  assert.throws(() => f.controller.acceptFromVerifier(f.target.id, { ...f.binding, parentSessionId: 'foreign' }), code('VERIFIER_BINDING'));
  assert.throws(() => f.controller.acceptFromVerifier(f.target.id, { ...f.binding, allowedVerifierRoleIds: ['review-security'] }), code('VERIFIER_ROLE'));
  f.controller.registerTask(spec('second-verifier', [], { evidenceAttempts: [f.target.id] }));
  const other = f.controller.createAttempt('second-verifier', actor(f.qaRelease, 'other-qa'));
  f.controller.complete(other.id, { report: { ...report, acceptance: { status: 'failed', assertions: { 'verified-target-ac': false } } } });
  const accepted = f.controller.acceptFromVerifier(f.target.id, f.binding);
  const queued = f.controller.queue.list().length;
  const replay = f.controller.acceptFromVerifier(f.target.id, f.binding);
  assert.equal(accepted.acceptanceStatus, 'passed');
  assert.equal(replay.evidenceRevision, accepted.evidenceRevision);
  assert.equal(replay.acceptanceHistory.length, 1);
  assert.equal(f.controller.queue.list().length, queued);
  assert.throws(() => f.controller.acceptFromVerifier(f.target.id, { ...f.binding, verifierAttemptId: other.id }), code('ACCEPTANCE_CAS'));
  assert.equal(f.controller.getTask('verified-target').status, 'passed');
});

test('traversal and symlink alias/escape paths cannot bypass read/write locks', t => {
  const { root, controller, release } = fixture(t);
  fs.mkdirSync(path.join(root, 'safe'));
  fs.symlinkSync(os.tmpdir(), path.join(root, 'escape'), 'dir');
  fs.symlinkSync(path.join(root, 'safe'), path.join(root, 'alias'), 'dir');
  assert.throws(() => controller.registerTask(spec('escape', ['escape/data.mjs'])), code('SYMLINK_PATH'));
  assert.throws(() => controller.registerTask(spec('alias', ['alias/data.mjs'])), code('SYMLINK_PATH'));
  assert.throws(() => controller.safePath('../foreign'), code('UNSAFE_PATH'));
  controller.registerTask(spec('live', ['safe/new.mjs']));
  const a = controller.createAttempt('live', actor(release, 'live-actor'));
  fs.symlinkSync(path.join(os.tmpdir(), 'fused-escape-target'), path.join(root, 'safe', 'new.mjs'));
  assert.throws(() => controller.assertWrite(a.id, 'safe/new.mjs'), code('SYMLINK_PATH'));
});

test('BUG fixes retain two regular plus one architecture budget across new instances and slices', t => {
  const { controller, options } = fixture(t);
  controller.registerBug({ id: 'BUG-1', rootCause: 'state duplicated request', evidence: ['failure-log'] });
  let current = controller;
  for (let i = 1; i <= 3; i++) {
    const fix = current.beginFix('BUG-1', { id: `fix-${i}`, kind: i < 3 ? 'regular' : 'architecture' });
    current.submitFix('BUG-1', fix.id, { actorId: 'engineer', evidence: [`diff-${i}`] });
    current = new Controller(options);
    assert.throws(() => current.beginFix('BUG-1', { id: `extra-${i}` }), code('FIX_PENDING_VALIDATION'));
    assert.equal(current.beginFix('BUG-1', { id: fix.id }).id, fix.id);
    current.validateFix('BUG-1', fix.id, { actorId: 'qa', passed: false, evidence: [`targeted-regression-${i}`] });
  }
  assert.equal(current.getBug('BUG-1').status, 'needs_user');
  assert.throws(() => current.beginFix('BUG-1', { kind: 'regular' }), code('FIX_LIMIT'));
  assert.throws(() => current.beginFix('BUG-1', { kind: 'architecture' }), code('FIX_LIMIT'));
  assert.throws(() => current.beginFix('BUG-1', { kind: 'environment' }), code('FIX_KIND'));
});

test('queue is idempotent, single-consumer, fenced and recoverable after result-before-ack', t => {
  const { root } = fixture(t); let now = 1000;
  const options = { stateDir: path.join(root, '.queue'), clock: () => now, retryDelayMs: 0, maxAttempts: 2 };
  const q = new PersistentQueue(options), q2 = new PersistentQueue(options);
  const input = { taskId: 'task', attemptId: 'attempt', evidenceRevision: 1 };
  assert.equal(q.enqueue(input).key, q2.enqueue(input).key);
  assert.equal(q.list().length, 1);
  const old = q.lease('worker-old', { ttlMs: 10 });
  assert.equal(q2.lease('worker-new'), null);
  assert.throws(() => q.ack(old), code('RESULT_MISSING'));
  now += 11;
  const fresh = q2.lease('worker-new', { ttlMs: 100 });
  assert.ok(fresh.fence > old.fence);
  assert.throws(() => q.record(old, evaluation), code('STALE_LEASE'));
  q2.record(fresh, evaluation);
  assert.equal(q2.record(fresh, evaluation).resultHash, digest(evaluation));
  assert.throws(() => q2.record(fresh, { ...evaluation, category: 'skill_gap' }), code('EVALUATION_IMMUTABLE'));
  now += 101;
  q.recover();
  assert.equal(q.list()[0].status, 'recorded');
  assert.equal(q.lease('another'), null);
  assert.equal(q.getResult(fresh.key).result.category, 'no_change');
});

test('evaluation leases can select one parent session without consuming another root', t => {
  const { root } = fixture(t);
  const q = new PersistentQueue({ stateDir: path.join(root, '.root-queue'), retryDelayMs: 0 });
  q.enqueue({ taskId: 'task-a', attemptId: 'attempt-a', parentSessionId: 'root-a', evidenceRevision: 0 });
  q.enqueue({ taskId: 'task-b', attemptId: 'attempt-b', parentSessionId: 'root-b', evidenceRevision: 0 });
  const first = q.lease('worker-a', { parentSessionId: 'root-a' });
  assert.equal(first.item.input.parentSessionId, 'root-a');
  assert.equal(q.lease('worker-b', { parentSessionId: 'root-b' }), null);
  q.record(first, evaluation); q.ack(first);
  const second = q.lease('worker-b', { parentSessionId: 'root-b' });
  assert.equal(second.item.input.parentSessionId, 'root-b');
});

test('bounded queue failures retain needs_attention rather than forging no_change', t => {
  const { root } = fixture(t);
  const q = new PersistentQueue({ stateDir: path.join(root, '.queue'), retryDelayMs: 0, maxAttempts: 2 });
  q.enqueue({ taskId: 'task', attemptId: 'attempt', evidenceRevision: 0 });
  q.fail(q.lease('worker'), 'temporary evaluator failure');
  q.fail(q.lease('worker'), 'persistent evaluator failure');
  assert.equal(q.list()[0].status, 'needs_attention');
  assert.equal(q.getResult(q.list()[0].key), null);
});

test('multiple actual Node processes serialize JSON updates without losing increments', async t => {
  const { root } = fixture(t); const stateDir = path.join(root, '.multiprocess');
  const script = `import {JSONStore} from ${JSON.stringify(url('store.mjs'))}; const s=new JSONStore({stateDir:process.argv[1]}); for(let i=0;i<20;i++)s.transaction(x=>{x.counter=(x.counter??0)+1;});`;
  await Promise.all(Array.from({ length: 6 }, () => runChild(script, [stateDir])));
  assert.equal(new JSONStore({ stateDir }).snapshot().counter, 120);
});

test('SIGKILL inside a transaction recovers dead process lock and retains last atomic commit', async t => {
  const { root } = fixture(t); const stateDir = path.join(root, '.crash');
  const s = new JSONStore({ stateDir }); s.transaction(state => { state.counter = 7; });
  const script = `import {JSONStore} from ${JSON.stringify(url('store.mjs'))}; const s=new JSONStore({stateDir:process.argv[1]}); s.transaction(x=>{x.counter=999;process.stdout.write('READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,60000);});`;
  await crashAfterReady(script, [stateDir]);
  assert.equal(new JSONStore({ stateDir }).snapshot().counter, 7);
  assert.equal(new JSONStore({ stateDir }).transaction(state => ++state.counter), 8);
});

test('SIGKILL after durable queue result but before ack never replays evaluation', async t => {
  const { root } = fixture(t); const stateDir = path.join(root, '.queue-crash');
  const script = `import {PersistentQueue} from ${JSON.stringify(url('queue.mjs'))}; const q=new PersistentQueue({stateDir:process.argv[1]});q.enqueue({taskId:'t',attemptId:'a',evidenceRevision:0});const l=q.lease('evaluator',{ttlMs:1000});q.record(l,${JSON.stringify(evaluation)});process.stdout.write('READY\\n');Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,60000);`;
  await crashAfterReady(script, [stateDir]);
  const q = new PersistentQueue({ stateDir, clock: () => Date.now() + 60000 });
  q.recover(); assert.equal(q.list()[0].status, 'recorded'); assert.equal(q.lease('replacement'), null);
});

function validatedRegistry(root) {
  const fixed = { id: 'fixed-case', kind: 'mechanism', repetitions: 1, inputHash: digest('frozen input'), assertionsHash: digest('frozen assertion'), assertions: ['invariant'] };
  const ledger = new Map(), ledgerFile = path.join(root, '.validation-tool-ledger.json');
  const manager = new ReleaseManager({ stateDir: path.join(root, '.validated-releases'), validationPolicy: { version: 'v1', cases: [fixed] }, evidenceVerifier: observation => {
    const payload = { ...observation }; delete payload.evidence;
    return observation.evidence.every(item => ledger.get(item.ref)?.hash === item.hash && ledger.get(item.ref)?.payloadHash === digest(payload));
  } });
  const baseline = manager.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'old method' }, actorId: 'installer' });
  function validation(candidate, { regress = false } = {}) {
    function observed(variant, props) {
      const payload = { ...props, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, assertions: { invariant: !(regress && variant === 'candidate') }, ...(variant === 'judge' ? { acceptance: { status: 'passed', assertions: { invariant: true }, evidence: ['independent fixed case review'] } } : {}) };
      // Actual tool execution produces an immutable log; the trusted test ledger
      // binds its bytes to every observation field, not merely a model boolean.
      const result = spawnSync(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', JSON.stringify(payload)], { encoding: 'utf8' });
      assert.equal(result.status, 0);
      const ref = `${candidate.hash}:${variant}:${ledger.size}`; const hash = digest(result.stdout);
      ledger.set(ref, { hash, payloadHash: digest(JSON.parse(result.stdout)) });
      fs.writeFileSync(ledgerFile, JSON.stringify([...ledger]));
      return { ...payload, evidence: [{ ref, hash }] };
    }
    const common = { route: 'approved/quality-model', toolsHash: digest('frozen tools'), environmentHash: digest('equivalent clean environment') };
    return { candidateHash: candidate.hash, parentHash: candidate.parentHash, policyHash: manager.policyHash, actorId: 'judge', cases: [{ id: fixed.id, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, runs: [{ baseline: observed('baseline', { ...common, actorId: 'baseline-worker', releaseHash: candidate.parentHash }), candidate: observed('candidate', { ...common, actorId: 'candidate-worker', releaseHash: candidate.hash }), judge: observed('judge', { actorId: 'judge', candidateHash: candidate.hash }) }] }] };
  }
  return { manager, baseline, fixed, validation, ledger, ledgerFile };
}

test('candidate gates reject boolean PASS, self-approval, changed cases, forged logs and regressions', t => {
  const { root } = fixture(t); const { manager, baseline, validation } = validatedRegistry(root);
  const candidate = manager.propose({ roleId: baseline.roleId, version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'better method' }, authorId: 'evaluator', reason: 'observed repeated gap' });
  assert.throws(() => manager.publish(candidate.id), code('UNVERIFIED_CANDIDATE'));
  assert.throws(() => manager.validate(candidate.id, { pass: true }), code('VALIDATION_BINDING'));
  const self = validation(candidate); self.actorId = 'evaluator';
  assert.throws(() => manager.validate(candidate.id, self), code('SELF_VALIDATION'));
  const changed = validation(candidate); changed.cases[0].inputHash = digest('different input');
  assert.throws(() => manager.validate(candidate.id, changed), code('CASE_BINDING'));
  const forged = validation(candidate); forged.cases[0].runs[0].candidate.evidence[0].hash = digest('invented log');
  assert.throws(() => manager.validate(candidate.id, forged), code('UNTRUSTED_EVIDENCE'));
  assert.throws(() => manager.validate(candidate.id, validation(candidate, { regress: true })), code('REGRESSION_FAILED'));
  assert.equal(manager.getCandidate(candidate.id).status, 'proposed');
  manager.validate(candidate.id, validation(candidate));
  assert.equal(manager.publish(candidate.id).validationLevel, 'mechanism_only');
});

test('one authenticated tool observation cannot be replayed to satisfy fixed repetitions', t => {
  const { root } = fixture(t);
  const fixed = { id: 'repeat-case', kind: 'mechanism', repetitions: 2, inputHash: digest('input'), assertionsHash: digest('assertions'), assertions: ['invariant'] };
  const contexts = [];
  const manager = new ReleaseManager({ stateDir: path.join(root, '.repeat-releases'), validationPolicy: { version: 'v1', cases: [fixed] }, evidenceVerifier: (_observation, context) => { contexts.push(context); return true; } });
  const v1 = manager.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'method' }, actorId: 'installer' });
  const candidate = manager.propose({ roleId: v1.roleId, version: 'v0002', parentHash: v1.hash, files: { 'SKILL.md': 'improved' }, authorId: 'author', reason: 'observed gap' });
  const common = { inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, assertions: { invariant: true } };
  const conditions = { route: 'approved/model', toolsHash: digest('tools'), environmentHash: digest('environment') };
  const run = { baseline: { ...common, ...conditions, actorId: 'baseline', releaseHash: v1.hash, evidence: [{ ref: 'baseline-log', hash: digest('baseline') }] }, candidate: { ...common, ...conditions, actorId: 'candidate', releaseHash: candidate.hash, evidence: [{ ref: 'candidate-log', hash: digest('candidate') }] }, judge: { ...common, actorId: 'judge', candidateHash: candidate.hash, acceptance: { status: 'passed', assertions: { invariant: true }, evidence: ['independent review'] }, evidence: [{ ref: 'judge-log', hash: digest('judge') }] } };
  const validation = { candidateHash: candidate.hash, parentHash: v1.hash, policyHash: manager.policyHash, actorId: 'judge', cases: [{ id: fixed.id, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, runs: [run, structuredClone(run)] }] };
  assert.throws(() => manager.validate(candidate.id, validation), code('COMPARISON_REPLAY'));
  assert.equal(contexts[0].repetition, 0);
  assert.equal(manager.getCandidate(candidate.id).status, 'proposed');
});

test('release CAS competition, immutable bytes, durable publication and rollback retain in-flight pins', t => {
  const { root, controller } = fixture(t); const { manager, baseline, validation } = validatedRegistry(root);
  controller.registerTask(spec('pinned-a')); controller.registerTask(spec('pinned-b'));
  const a = controller.createAttempt('pinned-a', actor(baseline, 'a'));
  const b = controller.createAttempt('pinned-b', actor(baseline, 'b'));
  const make = (version, content) => manager.propose({ roleId: baseline.roleId, version, parentHash: baseline.hash, files: { 'SKILL.md': content }, authorId: 'evaluator', reason: 'traceable skill gap' });
  const first = make('v0002', 'method A'), second = make('v0003', 'method B');
  manager.validate(first.id, validation(first)); manager.validate(second.id, validation(second));
  const v2 = manager.publish(first.id); assert.equal(manager.publish(first.id).hash, v2.hash);
  assert.throws(() => manager.publish(second.id), code('PARENT_CAS'));
  assert.throws(() => manager.bootstrap({ roleId: baseline.roleId, version: 'v0001', files: { 'SKILL.md': 'overwrite' }, actorId: 'installer' }), code('VERSION_IMMUTABLE'));
  controller.finishRun(b.id, { status: 'completed' });
  controller.registerTask(spec('new-c')); const c = controller.createAttempt('new-c', actor(v2, 'c'));
  assert.equal(controller.getAttempt(a.id).release.hash, baseline.hash);
  assert.equal(controller.getAttempt(b.id).release.hash, baseline.hash);
  assert.equal(c.release.hash, v2.hash);
  manager.rollback(baseline.roleId, { expectedHash: v2.hash, actorId: 'release-operator', reason: 'new evidence disproved improvement' });
  assert.equal(manager.resolve(baseline.roleId).hash, baseline.hash);
  assert.equal(manager.verify(v2.hash).disabled, true);
  assert.equal(controller.getAttempt(c.id).release.hash, v2.hash);
  assert.throws(() => manager.rollback(baseline.roleId, { expectedHash: v2.hash, actorId: 'operator', reason: 'stale' }), code('PARENT_CAS'));
  assert.throws(() => controller.verifyResume(a.id, { verifyRelease: () => false, verifyPreset: () => true }), code('RESUME_RELEASE_MISSING'));
  assert.throws(() => controller.verifyResume(a.id, { verifyRelease: () => true, verifyPreset: () => false }), code('RESUME_PRESET_MISSING'));
  assert.equal(controller.verifyResume(a.id, { verifyRelease: pin => manager.verify(pin.hash).hash === pin.hash, verifyPreset: preset => preset === 'engineering-v0001' }).id, a.id);
});

test('real competing publisher processes permit one parent-CAS winner', async t => {
  const { root } = fixture(t); const { manager, baseline, validation, ledgerFile } = validatedRegistry(root);
  const candidates = ['v0002', 'v0003'].map(version => manager.propose({ roleId: baseline.roleId, version, parentHash: baseline.hash, files: { 'SKILL.md': version }, authorId: 'evaluator', reason: 'verified gap' }));
  for (const candidate of candidates) manager.validate(candidate.id, validation(candidate));
  const policy = { version: 'v1', cases: [{ id: 'fixed-case', kind: 'mechanism', repetitions: 1, inputHash: digest('frozen input'), assertionsHash: digest('frozen assertion'), assertions: ['invariant'] }] };
  const script = `import fs from 'node:fs';import {ReleaseManager} from ${JSON.stringify(url('release.mjs'))};import {digest} from ${JSON.stringify(url('store.mjs'))};const ledger=new Map(JSON.parse(fs.readFileSync(process.argv[4],'utf8')));const r=new ReleaseManager({stateDir:process.argv[1],validationPolicy:JSON.parse(process.argv[3]),evidenceVerifier:observation=>{const payload={...observation};delete payload.evidence;return observation.evidence.every(item=>ledger.get(item.ref)?.hash===item.hash&&ledger.get(item.ref)?.payloadHash===digest(payload));}});try{r.publish(process.argv[2]);process.stdout.write('published')}catch(e){if(e.code!=='PARENT_CAS')throw e;process.stdout.write('parent-cas')}`;
  const results = await Promise.all(candidates.map(candidate => runChild(script, [path.join(root, '.validated-releases'), candidate.id, JSON.stringify(policy), ledgerFile])));
  assert.deepEqual(results.sort(), ['parent-cas', 'published']);
});

test('publication authenticates the last complete report rather than an earlier valid report or verified cache', t => {
  const { root } = fixture(t); const { manager, baseline, validation, ledger } = validatedRegistry(root);
  const candidate = manager.propose({ roleId: baseline.roleId, version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'improved method' }, authorId: 'evaluator', reason: 'reproduced gap' });
  const earlier = validation(candidate), latest = validation(candidate);
  manager.validate(candidate.id, earlier); manager.validate(candidate.id, latest);
  ledger.delete(latest.cases[0].runs[0].judge.evidence[0].ref);
  assert.throws(() => manager.publish(candidate.id), code('UNTRUSTED_EVIDENCE'));
  assert.equal(manager.getCandidate(candidate.id).status, 'verified');
  assert.equal(manager.resolve(baseline.roleId).hash, baseline.hash);
  const verifier = manager.evidenceVerifier;
  manager.evidenceVerifier = undefined;
  assert.throws(() => manager.publish(candidate.id), code('TRUSTED_VERIFIER_REQUIRED'));
  manager.evidenceVerifier = verifier;
  // A valid earlier report cannot silently replace the failed latest report.
  assert.equal(manager.getCandidate(candidate.id).validations.at(-1).hash, digest(latest));
});

for (const tampering of ['report content', 'report hash', 'missing report', 'rehashed incomplete report', 'candidate package']) test(`publication rejects persisted ${tampering} tampering`, t => {
  const { root } = fixture(t); const { manager, baseline, validation } = validatedRegistry(root);
  const candidate = manager.propose({ roleId: baseline.roleId, version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'improved method' }, authorId: 'evaluator', reason: 'reproduced gap' });
  manager.validate(candidate.id, validation(candidate));
  manager.store.transaction(state => {
    const current = state.candidates[candidate.id], latest = current.validations.at(-1);
    if (tampering === 'report content') latest.report.cases[0].runs[0].judge.acceptance.status = 'failed';
    if (tampering === 'report hash') latest.hash = digest('forged cached validation');
    if (tampering === 'missing report') delete latest.report;
    if (tampering === 'rehashed incomplete report') { latest.report.cases = []; latest.hash = digest(latest.report); }
    if (tampering === 'candidate package') current.files['SKILL.md'] = 'tampered candidate';
  });
  const expected = tampering === 'rehashed incomplete report' ? 'CASE_COVERAGE' : tampering === 'candidate package' ? 'PACKAGE_TAMPERED' : 'VALIDATION_TAMPERED';
  assert.throws(() => manager.publish(candidate.id), code(expected));
  assert.equal(manager.resolve(baseline.roleId).hash, baseline.hash);
});

test('publication verifies outside the lock and CAS rejects a changed latest report before commit', t => {
  const { root } = fixture(t); const { manager, baseline, validation } = validatedRegistry(root);
  const candidate = manager.propose({ roleId: baseline.roleId, version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'improved method' }, authorId: 'evaluator', reason: 'reproduced gap' });
  manager.validate(candidate.id, validation(candidate));
  const replacement = validation(candidate), authenticate = manager.evidenceVerifier;
  let replaced = false;
  manager.evidenceVerifier = (observation, context) => {
    if (!replaced) {
      replaced = true;
      manager.store.transaction(state => { state.candidates[candidate.id].validations.push({ hash: digest(replacement), report: replacement, at: 1 }); });
    }
    return authenticate(observation, context);
  };
  assert.throws(() => manager.publish(candidate.id), code('CANDIDATE_STATE'));
  assert.equal(replaced, true);
  assert.equal(manager.resolve(baseline.roleId).hash, baseline.hash);
  manager.evidenceVerifier = authenticate;
  assert.equal(manager.publish(candidate.id).hash, candidate.hash);
});

test('authenticated evidence cannot be replayed across different fixed cases with identical input hashes', t => {
  const { root } = fixture(t);
  const fixed = { id: 'case-a', kind: 'mechanism', repetitions: 1, inputHash: digest('same input'), assertionsHash: digest('same assertions'), assertions: ['invariant'] };
  const other = { ...fixed, id: 'case-b' };
  const manager = new ReleaseManager({ stateDir: path.join(root, '.cross-case-replay'), validationPolicy: { version: 'v1', cases: [fixed, other] }, evidenceVerifier: () => true });
  const baseline = manager.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'method' }, actorId: 'installer' });
  const candidate = manager.propose({ roleId: baseline.roleId, version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'improved' }, authorId: 'author', reason: 'reproduced gap' });
  const common = { inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, assertions: { invariant: true } };
  const conditions = { route: 'approved/model', toolsHash: digest('tools'), environmentHash: digest('environment') };
  const run = { baseline: { ...common, ...conditions, actorId: 'baseline', releaseHash: baseline.hash, evidence: [{ ref: 'baseline-log', hash: digest('baseline') }] }, candidate: { ...common, ...conditions, actorId: 'candidate', releaseHash: candidate.hash, evidence: [{ ref: 'candidate-log', hash: digest('candidate') }] }, judge: { ...common, actorId: 'judge', candidateHash: candidate.hash, acceptance: { status: 'passed', assertions: { invariant: true }, evidence: ['independent review'] }, evidence: [{ ref: 'judge-log', hash: digest('judge') }] } };
  const report = { candidateHash: candidate.hash, parentHash: candidate.parentHash, policyHash: manager.policyHash, format: 'independent-judges-v1', judgeActorIds: ['judge'], cases: [fixed, other].map(item => ({ id: item.id, inputHash: item.inputHash, assertionsHash: item.assertionsHash, runs: [structuredClone(run)] })) };
  assert.throws(() => manager.validate(candidate.id, report), code('COMPARISON_REPLAY'));
});

test('candidate execution requires a trusted isolated meta path and never spoofs a verified release', t => {
  const { root, releases, release, controller } = fixture(t);
  const candidate = releases.propose({ roleId: release.roleId, version: 'v0002', parentHash: release.hash, files: { 'SKILL.md': 'unverified method' }, authorId: 'evaluator', reason: 'reproducible gap' });
  controller.registerTask(spec('ordinary'));
  assert.throws(() => controller.createAttempt('ordinary', actor(candidate, 'candidate-actor', { validationOnly: true })), code('RELEASE_REQUIRED'));
  assert.throws(() => controller.createValidationAttempt('ordinary', { ...actor(candidate, 'candidate-actor'), candidate }), code('VALIDATION_ISOLATION'));
  const workspace = path.join(root, '.dsh', 'android-team', 'comparisons', 'comparison-1', 'candidate');
  fs.mkdirSync(workspace, { recursive: true });
  const binding = { candidateHash: candidate.hash, parentHash: candidate.parentHash, policyHash: digest('policy'), caseId: 'fixed-case', inputHash: digest('input'), assertionsHash: digest('assertions'), isolatedWorkspace: workspace };
  const isolated = new Controller({ workspaceRoot: workspace, stateDir: path.join(workspace, '.state'), validationWorkspace: true, validationAuthorizer: context => context.release.hash === candidate.hash && context.actorId === 'candidate-actor' && digest(context.binding) === digest(binding) });
  isolated.registerTask(spec('candidate-case', [], { meta: true }));
  isolated.registerTask(spec('business-case', []));
  assert.throws(() => isolated.createValidationAttempt('candidate-case', { ...actor(candidate, 'candidate-actor'), candidate, validationBinding: { ...binding, inputHash: digest('tampered') } }), code('VALIDATION_AUTHORIZATION'));
  assert.throws(() => isolated.createValidationAttempt('business-case', { ...actor(candidate, 'candidate-actor'), candidate, validationBinding: binding }), code('VALIDATION_META_REQUIRED'));
  const attempt = isolated.createValidationAttempt('candidate-case', { ...actor(candidate, 'candidate-actor'), candidate, validationBinding: binding });
  assert.equal(attempt.validationOnly, true);
  assert.equal(attempt.validationStatus, 'unverified');
  assert.equal(attempt.release.verified, undefined);
  isolated.finishRun(attempt.id, { status: 'completed' });
  assert.equal(isolated.queue.list().length, 0);
});

test('recovery requires externally confirmed stop and never steals live-attempt resources', t => {
  const { controller, options, release } = fixture(t);
  controller.registerTask(spec('live', ['same.mjs'], { resources: ['avd:one'] }));
  controller.registerTask(spec('next', ['same.mjs'], { resources: ['avd:one'] }));
  const a = controller.createAttempt('live', actor(release, 'live-actor'));
  const recovered = new Controller(options); recovered.recover();
  assert.equal(recovered.getAttempt(a.id).runStatus, 'registered');
  assert.throws(() => recovered.createAttempt('next', actor(release, 'next-actor')), code('WRITE_CONFLICT'));
  assert.throws(() => recovered.recover({ observations: [{ attemptId: a.id, stopped: false, status: 'interrupted' }] }), code('STOP_CONFIRMATION_REQUIRED'));
  recovered.recover({ observations: [{ attemptId: a.id, stopped: true, status: 'interrupted' }] });
  assert.equal(recovered.queue.list().length, 1);
  assert.equal(recovered.getAttempt(a.id).resourceStatus, 'quarantined');
  recovered.releaseResources(a.id, { actorStopped: true, resourcesReady: true, evidence: ['confirmed-clean-handoff'] });
  assert.equal(recovered.createAttempt('next', actor(release, 'next-actor')).runStatus, 'registered');
});
