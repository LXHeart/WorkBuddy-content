import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Controller, ReleaseManager } from '../lib/index.mjs';

const code = wanted => error => error.code === wanted;
const containment = { backend: 'strict-single-process-test', policyHash: 'frozen-test-policy' };
const provedContainment = { backend: 'darwin-seatbelt-single-process-v1', supervisor: 'python3-isolated-waitpid-v1',
  descendants: 'creation-denied', externalServices: 'mach-lookup-and-network-denied', policyHash: 'a'.repeat(64), supervisorHash: 'b'.repeat(64) };
const stoppedEvidence = [{ kind: 'direct-child-exit', code: 0 }];
const handoff = { actorStopped: true, resourcesReady: true, evidence: ['host-safe-handoff'] };
function fixture(t, overrides = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fused-check-leases-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^fused-check-leases-/);
    assert.equal(fs.realpathSync(root), root);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const releases = new ReleaseManager({ stateDir: path.join(root, '.state/evolution') });
  const release = releases.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'frozen test' }, actorId: 'installer' });
  const options = { workspaceRoot: root, stateDir: path.join(root, '.state/controller'), ...overrides };
  const controller = new Controller(options);
  const register = (id, write = ['src/shared.mjs'], resources = []) => controller.registerTask({
    id, objective: `Implement ${id} state`, deliverable: 'one state machine', ac: [`${id}-ac`], baseline: 'frozen',
    scope: { read: [], write, forbid: [] }, contracts: { input: 'request', output: 'state', frozen: true },
    selfTests: ['fixed-check'], integrationOwner: 'integrator', seams: ['state-page'], dependencies: [], resources,
  });
  const actor = id => ({ actorId: id, roleId: release.roleId, release, route: { provider: 'approved', model: 'quality' }, parentSessionId: 'parent', preset: 'engineering-v0001' });
  const create = (id, write, resources) => { register(id, write, resources); return controller.createAttempt(id, actor(`actor-${id}`)); };
  const begin = (attempt, extra = {}) => controller.beginCheck(attempt.id, { id: `check-${attempt.taskId}`, commandId: 'fixed-check', containment, ...extra });
  return { root, options, controller, register, actor, create, begin };
}

test('unknown check retains ordinary write lease through finish, resourcesSafe and cold recovery', t => {
  const f = fixture(t), attempt = f.create('writer');
  f.begin(attempt);
  f.controller.finishRun(attempt.id, { status: 'error', resourcesSafe: true });
  f.register('replacement');
  assert.equal(f.controller.getAttempt(attempt.id).resourcesHeld, true);
  assert.equal(f.controller.getAttempt(attempt.id).resourceStatus, 'quarantined');
  assert.throws(() => f.controller.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
  assert.throws(() => f.controller.createAttempt('replacement', f.actor('next')), code('WRITE_CONFLICT'));
  const restored = new Controller(f.options);
  restored.recover({ observations: [{ attemptId: attempt.id, stopped: true, status: 'error' }] });
  restored.finishRun(attempt.id, { status: 'error', resourcesSafe: true });
  assert.equal(restored.getAttempt(attempt.id).checkRuns['check-writer'].status, 'running');
  assert.equal(restored.getAttempt(attempt.id).resourceStatus, 'quarantined');
  assert.throws(() => restored.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
  assert.throws(() => restored.createAttempt('replacement', f.actor('next')), code('WRITE_CONFLICT'));
});

test('failed cleanup blocks check retry, actor writes, continuation and acceptance', t => {
  const f = fixture(t), attempt = f.create('failed');
  f.begin(attempt);
  f.controller.endCheck(attempt.id, 'check-failed', { stopped: false, evidence: ['exit-not-observed'] });
  assert.throws(() => f.controller.beginCheck(attempt.id, { id: 'retry', commandId: 'fixed-check', containment }), code('CHECK_ACTIVE'));
  assert.throws(() => f.controller.assertWrite(attempt.id, 'src/shared.mjs'), code('CHECK_CLEANUP_REQUIRED'));
  assert.throws(() => f.controller.continueAttempt(attempt.id, { messageId: 'next', startSeq: 0 }), code('CHECK_CLEANUP_REQUIRED'));
  f.controller.submitReport(attempt.id, { changedPaths: [], tests: [], evidence: ['report'], unfinished: [], deviations: [] });
  f.controller.finishRun(attempt.id, { status: 'completed', resourcesSafe: true });
  assert.throws(() => f.controller.setAcceptance(attempt.id, { actorId: 'qa', status: 'passed', assertions: { 'failed-ac': true }, evidence: ['qa'] }), code('CHECK_CLEANUP_REQUIRED'));
  const restored = new Controller(f.options);
  assert.equal(restored.getAttempt(attempt.id).checkRuns['check-failed'].status, 'cleanup_failed');
  assert.throws(() => restored.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
});

test('only Host check stop plus separate terminal handoff releases failed check lease', t => {
  const f = fixture(t), attempt = f.create('handoff');
  f.begin(attempt);
  f.controller.endCheck(attempt.id, 'check-handoff', { stopped: false, evidence: ['not-yet-stopped'] });
  f.controller.finishRun(attempt.id, { status: 'error' });
  f.controller.endCheck(attempt.id, 'check-handoff', { stopped: true, evidence: stoppedEvidence });
  f.controller.endCheck(attempt.id, 'check-handoff', { stopped: true, evidence: stoppedEvidence });
  assert.equal(f.controller.getAttempt(attempt.id).resourcesHeld, true, 'native exit alone cannot establish actor/resource handoff');
  assert.equal(f.controller.getAttempt(attempt.id).checkRuns['check-handoff'].evidence.length, 2, 'duplicate observations are deduplicated');
  assert.throws(() => f.controller.endCheck(attempt.id, 'check-handoff', { stopped: false, evidence: ['late-failure'] }), code('CHECK_TERMINAL'));
  f.controller.releaseResources(attempt.id, handoff);
  assert.equal(f.controller.getAttempt(attempt.id).resourcesHeld, false);
  f.register('replacement');
  assert.equal(f.controller.createAttempt('replacement', f.actor('replacement')).runStatus, 'registered');
});

test('successful check stop before actor finish preserves normal release behavior', t => {
  const f = fixture(t), attempt = f.create('success');
  f.begin(attempt);
  f.controller.endCheck(attempt.id, 'check-success', { stopped: true, evidence: stoppedEvidence });
  assert.ok(f.controller.assertWrite(attempt.id, 'src/shared.mjs'));
  f.controller.finishRun(attempt.id, { status: 'completed' });
  assert.equal(f.controller.getAttempt(attempt.id).resourceStatus, 'released');
  f.register('replacement');
  assert.ok(f.controller.createAttempt('replacement', f.actor('replacement')));
});

test('completed task releases source and check domains while named resources remain quarantined', t => {
  const f = fixture(t), attempt = f.create('device-writer', ['src/shared.mjs'], ['avd:pixel-api35']);
  f.begin(attempt, { writableRoots: ['build/'] });
  f.controller.endCheck(attempt.id, 'check-device-writer', { stopped: true, evidence: stoppedEvidence });
  f.controller.finishRun(attempt.id, { status: 'completed' });
  const ended = f.controller.getAttempt(attempt.id);
  assert.equal(ended.sourceWritesHeld, false);
  assert.equal(ended.checkWritesHeld, false);
  assert.equal(ended.namedResourcesHeld, true);
  assert.equal(ended.resourcesHeld, true);
  assert.deepEqual(ended.writeDomains, [path.join(f.root, 'src/shared.mjs')], 'historical domain is retained');
  assert.deepEqual(ended.checkWriteDomains, [path.join(f.root, 'build')]);
  const restored = new Controller(f.options);
  f.register('next-writer');
  assert.ok(restored.createAttempt('next-writer', f.actor('next-writer')));
  f.register('next-device', [], ['avd:pixel-api35']);
  assert.throws(() => restored.createAttempt('next-device', f.actor('next-device')), code('RESOURCE_CONFLICT'));
  restored.releaseResources(attempt.id, handoff);
  assert.ok(restored.createAttempt('next-device', f.actor('next-device')));
});

test('late check cleanup retains separate source and cache leases until trusted handoff', t => {
  const f = fixture(t), attempt = f.create('late-stop');
  f.begin(attempt, { writableRoots: ['build/'] });
  f.controller.finishRun(attempt.id, { status: 'error', resourcesSafe: true });
  f.controller.endCheck(attempt.id, 'check-late-stop', { stopped: true, evidence: stoppedEvidence });
  const ended = f.controller.getAttempt(attempt.id);
  assert.equal(ended.sourceWritesHeld, true);
  assert.equal(ended.checkWritesHeld, true);
  assert.equal(ended.handoffRequired, true);
  f.register('next-source'); f.register('next-cache', ['build/output.txt']);
  const restored = new Controller(f.options);
  for (const id of ['next-source', 'next-cache']) assert.throws(() => restored.createAttempt(id, f.actor(id)), code('WRITE_CONFLICT'));
  restored.releaseResources(attempt.id, handoff);
  assert.ok(restored.createAttempt('next-source', f.actor('next-source')));
  assert.ok(restored.createAttempt('next-cache', f.actor('next-cache')));
});

test('legacy held terminal domains require explicit handoff during lease migration', t => {
  const f = fixture(t), attempt = f.create('legacy-held', ['src/shared.mjs'], ['avd:pixel-api35']);
  f.controller.finishRun(attempt.id, { status: 'completed' });
  f.controller.store.transaction(state => {
    const saved = state.attempts[attempt.id];
    for (const field of ['sourceWritesHeld', 'checkWritesHeld', 'namedResourcesHeld', 'handoffRequired']) delete saved[field];
  });
  const restored = new Controller(f.options);
  const saved = restored.getAttempt(attempt.id);
  assert.equal(saved.sourceWritesHeld, true);
  assert.equal(saved.handoffRequired, true);
  f.register('next');
  assert.throws(() => restored.createAttempt('next', f.actor('next')), code('WRITE_CONFLICT'));
  restored.releaseResources(attempt.id, handoff);
  assert.ok(restored.createAttempt('next', f.actor('next')));
});

test('check registration validates identity and requires a live resource lease', t => {
  const f = fixture(t), attempt = f.create('identity');
  assert.throws(() => f.controller.beginCheck(attempt.id, { id: 'check', commandId: 'fixed-check' }), code('CHECK_CONTAINMENT_REQUIRED'));
  f.begin(attempt);
  assert.throws(() => f.begin(attempt), code('CHECK_EXISTS'));
  assert.throws(() => f.controller.endCheck(attempt.id, 'check-identity', { stopped: true, evidence: [] }), code('CHECK_STOP_EVIDENCE_REQUIRED'));
  assert.throws(() => f.controller.endCheck(attempt.id, 'check-identity', { evidence: stoppedEvidence }), code('CHECK_STOP_EVIDENCE_REQUIRED'));
  f.controller.endCheck(attempt.id, 'check-identity', { stopped: true, evidence: stoppedEvidence });
  f.controller.finishRun(attempt.id, { status: 'error' });
  assert.throws(() => f.controller.beginCheck(attempt.id, { id: 'late', commandId: 'fixed-check', containment }), code('WRITE_LEASE_MISSING'));
});

test('check writable cache domains conflict in both directions without granting actor writes', t => {
  const f = fixture(t, { maxActive: 3 }), first = f.create('first', ['src/first.mjs']), second = f.create('second', ['src/second.mjs']);
  f.begin(first, { writableRoots: ['build/'] });
  assert.deepEqual(f.controller.getAttempt(first.id).checkWriteDomains, [path.join(f.root, 'build')]);
  assert.throws(() => f.begin(second, { writableRoots: ['build/nested/'] }), code('WRITE_CONFLICT'));
  f.register('cache-writer', ['build/output.txt']);
  assert.throws(() => f.controller.createAttempt('cache-writer', f.actor('cache-writer')), code('WRITE_CONFLICT'));
  f.controller.endCheck(first.id, 'check-first', { stopped: true, evidence: stoppedEvidence });
  assert.throws(() => f.controller.assertWrite(first.id, 'build/output.txt'), code('WRITE_SCOPE'));
  assert.throws(() => f.begin(second, { writableRoots: ['build/nested/'] }), code('WRITE_CONFLICT'), 'cache domain lasts until actor handoff');
  f.controller.finishRun(first.id, { status: 'completed' });
  assert.equal(f.begin(second, { writableRoots: ['build/nested/'] }).status, 'running');
});

test('a source write owner also blocks a checker cache root and unknown cache leases survive restart', t => {
  const f = fixture(t), writer = f.create('writer', ['build/result.mjs']), checker = f.create('checker', ['src/checker.mjs']);
  assert.throws(() => f.begin(checker, { writableRoots: ['build/'] }), code('WRITE_CONFLICT'));
  f.controller.finishRun(writer.id, { status: 'completed' });
  f.begin(checker, { writableRoots: ['build/'] });
  f.controller.finishRun(checker.id, { status: 'error', resourcesSafe: true });
  const restored = new Controller(f.options);
  f.register('next', ['build/']);
  assert.throws(() => restored.createAttempt('next', f.actor('next')), code('WRITE_CONFLICT'));
  assert.throws(() => restored.releaseResources(checker.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
  restored.endCheck(checker.id, 'check-checker', { stopped: true, evidence: stoppedEvidence });
  restored.releaseResources(checker.id, handoff);
  assert.ok(restored.createAttempt('next', f.actor('next')));
});

test('checker roots cannot include controller state, escape workspace or enlarge source permissions', t => {
  const f = fixture(t), attempt = f.create('protected');
  assert.throws(() => f.begin(attempt, { writableRoots: ['.state/'] }), code('PROTECTED_PATH'));
  assert.throws(() => f.begin(attempt, { writableRoots: ['../outside'] }), code('UNSAFE_PATH'));
  assert.equal(f.controller.getAttempt(attempt.id).checkRuns, undefined);
  assert.ok(f.controller.assertWrite(attempt.id, 'src/shared.mjs'));
});

test('old explicit cleanup failure protects shared check writes even after a historical release', t => {
  const f = fixture(t), attempt = f.create('legacy', ['tests/']);
  const checker = f.create('checker', ['src/checker.mjs']);
  f.register('replacement', ['build/output.txt']);
  const value = { kind: 'check', id: 'fixed-check', descendantsStopped: false, passed: false };
  // Reproduce an old-version persisted record, bypassing the new migration hook.
  f.controller.store.transaction(state => {
    const a = state.attempts[attempt.id];
    a.runStatus = 'error'; a.resourcesHeld = false; a.resourceStatus = 'released';
    a.evidence.push({ revision: 1, hash: 'e'.repeat(64), value, at: 123 });
  });
  let restored = new Controller(f.options);
  const migrated = restored.getAttempt(attempt.id), checkId = `legacy-check-${'e'.repeat(64)}`;
  assert.equal(migrated.resourcesHeld, true);
  assert.equal(migrated.checkRuns[checkId].status, 'cleanup_failed');
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  assert.throws(() => restored.beginCheck(checker.id, { id: 'shared-build', commandId: 'fixed-check', containment, writableRoots: ['build/'] }), code('WRITE_CONFLICT'));
  assert.deepEqual(migrated.checkRuns[checkId].writableRoots, [f.root], 'unknown historical roots protect the workspace');
  assert.deepEqual(migrated.checkWriteDomains, [f.root]);
  assert.throws(() => restored.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
  restored.recover();
  restored = new Controller(f.options);
  assert.deepEqual(restored.getAttempt(attempt.id).checkRuns, migrated.checkRuns, 'legacy migration is stable across recovery and restart');
  assert.deepEqual(restored.getAttempt(attempt.id).checkWriteDomains, [f.root], 'workspace quarantine is not duplicated');
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  restored.endCheck(attempt.id, checkId, { stopped: true, evidence: ['trusted-historical-process-stop'] });
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'), 'check stop still requires separate actor/resource handoff');
  restored.releaseResources(attempt.id, handoff);
  restored = new Controller(f.options);
  assert.equal(restored.getAttempt(attempt.id).resourceStatus, 'released');
  assert.ok(restored.createAttempt('replacement', f.actor('replacement')));
});

for (const scenario of [
  { name: 'empty migrated roots', writableRoots: [], expected: ['.'] },
  { name: 'missing migrated roots', expected: ['.'] },
  { name: 'saved roots', writableRoots: ['build/'], expected: ['build'] },
  { name: 'evidence roots', writableRoots: [], evidenceRoots: ['build/', '.gradle/'], expected: ['build', '.gradle'] },
  { name: 'unsafe roots', writableRoots: ['build/', '../outside'], expected: ['.'] },
  { name: 'non-list roots', writableRoots: 'build/', expected: ['.'] },
  { name: 'invalid root entry', writableRoots: [null], expected: ['.'] },
]) test(`already migrated legacy lease restores shared domains from ${scenario.name}`, t => {
  const f = fixture(t), attempt = f.create('legacy', ['tests/']);
  f.register('replacement', ['build/output.txt']);
  f.controller.store.transaction(state => {
    const a = state.attempts[attempt.id];
    a.runStatus = 'error'; a.resourcesHeld = false; a.resourceStatus = 'released';
    a.checkRuns = { migrated: { id: 'migrated', commandId: 'fixed-check', containment: { backend: 'legacy-unconfirmed' },
      ...(scenario.writableRoots ? { writableRoots: scenario.writableRoots } : {}),
      status: 'cleanup_failed', stopped: false, evidence: [{ kind: 'check', descendantsStopped: false,
        ...(scenario.evidenceRoots ? { writableRoots: scenario.evidenceRoots } : {}) }], startedAt: 123, endedAt: 123 } };
    a.checkWriteDomains = [path.join(f.root, 'scratch')];
  });
  let restored = new Controller(f.options);
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  const migrated = restored.getAttempt(attempt.id);
  const domains = scenario.expected.map(root => path.resolve(f.root, root));
  assert.deepEqual(migrated.checkRuns.migrated.writableRoots, domains);
  assert.deepEqual(migrated.checkWriteDomains, [path.join(f.root, 'scratch'), ...domains], 'unrelated held domains are retained');
  assert.equal(migrated.resourcesHeld, true);
  assert.equal(migrated.resourceStatus, 'quarantined');
  restored.recover();
  restored = new Controller(f.options);
  assert.deepEqual(restored.getAttempt(attempt.id).checkRuns, migrated.checkRuns);
  assert.deepEqual(restored.getAttempt(attempt.id).checkWriteDomains, migrated.checkWriteDomains);
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  restored.endCheck(attempt.id, 'migrated', { stopped: true, evidence: stoppedEvidence });
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  restored.releaseResources(attempt.id, handoff);
  restored = new Controller(f.options);
  assert.equal(restored.getAttempt(attempt.id).resourceStatus, 'released');
  assert.ok(restored.createAttempt('replacement', f.actor('replacement')));
});

for (const scenario of [
  { name: 'old PGID success', result: { descendantsStopped: true } },
  { name: 'old PGID stop claim', result: { descendantsStopped: true, stopProof: 'process-group-empty', containment: { backend: 'process-group' } } },
  { name: 'missing stopped observation', result: {} },
  { name: 'waitpid without containment', result: { descendantsStopped: true, stopProof: 'supervisor-waitpid' } },
  { name: 'incomplete containment', result: { descendantsStopped: true, stopProof: 'supervisor-waitpid', containment: { backend: provedContainment.backend } } },
  { name: 'invalid policy hash', result: { descendantsStopped: true, stopProof: 'supervisor-waitpid', containment: { ...provedContainment, policyHash: 'invalid' } } },
  { name: 'non-string supervisor hash', result: { descendantsStopped: true, stopProof: 'supervisor-waitpid', containment: { ...provedContainment, supervisorHash: [provedContainment.supervisorHash] } } },
  { name: 'unverified stop receipt', result: { descendantsStopped: true, stopProof: 'unverified', containment: provedContainment } },
]) test(`${scenario.name} remains unknown despite a historical completed and released attempt`, t => {
  const f = fixture(t), attempt = f.create('legacy', ['tests/']);
  f.register('replacement', ['build/output.txt']);
  const value = { kind: 'check', id: 'fixed-check', passed: true, ...scenario.result };
  f.controller.store.transaction(state => {
    const a = state.attempts[attempt.id];
    a.runStatus = 'completed'; a.resourcesHeld = false; a.resourceStatus = 'released';
    a.evidence.push({ revision: 1, hash: 'f'.repeat(64), value, at: 123 });
  });
  let restored = new Controller(f.options);
  const migrated = restored.getAttempt(attempt.id), checkId = `legacy-check-${'f'.repeat(64)}`;
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  assert.equal(migrated.checkRuns[checkId].status, 'unknown');
  assert.deepEqual(migrated.checkRuns[checkId].evidence, [value], 'historical stop claims are retained without rewriting true to false');
  assert.deepEqual(migrated.evidence[0].value, value);
  assert.deepEqual(migrated.checkWriteDomains, [f.root]);
  assert.throws(() => restored.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
  restored.recover();
  restored = new Controller(f.options);
  assert.deepEqual(restored.getAttempt(attempt.id).checkRuns, migrated.checkRuns, 'unknown migration is restart-idempotent');
  restored.endCheck(attempt.id, checkId, { stopped: true, evidence: ['trusted-historical-process-stop'] });
  assert.throws(() => restored.createAttempt('replacement', f.actor('replacement')), code('WRITE_CONFLICT'));
  restored.releaseResources(attempt.id, handoff);
  restored = new Controller(f.options);
  assert.equal(restored.getAttempt(attempt.id).resourcesHeld, false);
  assert.ok(restored.createAttempt('replacement', f.actor('replacement')));
});

for (const scenario of [
  { name: 'supervised waitpid', stopProof: 'supervisor-waitpid', containment: provedContainment },
  { name: 'pre-cancelled not-started', stopProof: 'not-started', containment: { backend: 'not-started' } },
  { name: 'controlled not-started', stopProof: 'not-started', containment: provedContainment },
]) test(`${scenario.name} proof does not invent a legacy lease`, t => {
  const f = fixture(t), attempt = f.create('proved', ['tests/']);
  f.controller.appendEvidence(attempt.id, { kind: 'check', id: 'fixed-check', descendantsStopped: true, ...scenario });
  f.controller.finishRun(attempt.id, { status: 'completed' });
  const restored = new Controller(f.options);
  assert.equal(restored.getAttempt(attempt.id).checkRuns, undefined);
  assert.equal(restored.getAttempt(attempt.id).resourcesHeld, false);
  f.register('replacement', ['build/output.txt']);
  assert.ok(restored.createAttempt('replacement', f.actor('replacement')));
});

test('checkId binds successful evidence to its confirmed lease even without duplicated runner proof', t => {
  const f = fixture(t), attempt = f.create('proved', ['tests/']);
  f.begin(attempt);
  f.controller.endCheck(attempt.id, 'check-proved', { stopped: true, evidence: stoppedEvidence });
  f.controller.appendEvidence(attempt.id, { kind: 'check', id: 'fixed-check', checkId: 'check-proved', descendantsStopped: true });
  f.controller.finishRun(attempt.id, { status: 'completed' });
  const restored = new Controller(f.options);
  assert.deepEqual(Object.keys(restored.getAttempt(attempt.id).checkRuns), ['check-proved']);
  assert.equal(restored.getAttempt(attempt.id).resourcesHeld, false);
});

test('checkId binds failed evidence to the actual lease without inventing a second legacy lease', t => {
  const f = fixture(t), attempt = f.create('bound');
  f.begin(attempt);
  f.controller.appendEvidence(attempt.id, { kind: 'check', id: 'fixed-check', checkId: 'check-bound', descendantsStopped: false });
  f.controller.endCheck(attempt.id, 'check-bound', { stopped: false, evidence: ['exit-not-observed'] });
  assert.deepEqual(Object.keys(f.controller.getAttempt(attempt.id).checkRuns), ['check-bound']);
  f.controller.endCheck(attempt.id, 'check-bound', { stopped: true, evidence: stoppedEvidence });
  f.controller.finishRun(attempt.id, { status: 'error' });
  assert.equal(new Controller(f.options).getAttempt(attempt.id).resourcesHeld, false);
});

test('confirmed DSH stopped recovery does not confirm its running native check', t => {
  const f = fixture(t), attempt = f.create('crashed');
  f.begin(attempt, { writableRoots: ['build/'] });
  const restored = new Controller(f.options);
  restored.recover({ observations: [{ attemptId: attempt.id, stopped: true, status: 'interrupted' }] });
  const recovered = restored.getAttempt(attempt.id);
  assert.equal(recovered.runStatus, 'interrupted');
  assert.equal(recovered.resourceStatus, 'quarantined');
  assert.equal(recovered.checkRuns['check-crashed'].stopped, false);
  assert.throws(() => restored.releaseResources(attempt.id, handoff), code('CHECK_CLEANUP_REQUIRED'));
});
