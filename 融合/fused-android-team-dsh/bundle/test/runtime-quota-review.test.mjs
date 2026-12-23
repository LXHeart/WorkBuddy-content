import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSONStore } from '../lib/store.mjs';
import { ExecutionSlots } from '../runtime/scheduler.mjs';
import { AndroidRuntime } from '../runtime/adapter.mjs';
import { ModelHealth } from '../runtime/model-health.mjs';
import { confirmationSnapshot } from '../runtime/model-pool-confirmation.mjs';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-quota-review-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return new JSONStore({ stateDir: root });
}

test('shared child scheduler enforces two slots and keeps unknown reservations after restart', t => {
  const store = fixture(t), slots = new ExecutionSlots(store);
  const a = slots.reserve('business', 'lead-a', { actorId: 'a' }), b = slots.reserve('comparison', 'lead-b', { actorId: 'b' });
  assert.throws(() => slots.reserve('evaluator', 'lead-a'), { code: 'CONCURRENCY_LIMIT' });
  assert.equal(slots.summary().totalLimit, 3);
  slots.update(a.id, { status: 'unknown' });
  assert.equal(slots.list().length, 2);
  const restored = new ExecutionSlots(store); assert.equal(restored.list().length, 2);
  slots.release(a.id); assert.equal(restored.list().length, 1);
  slots.release(b.id); assert.equal(restored.list().length, 0);
});

test('configuration migration blocks new evaluator/comparison reservations until recovery', t => {
  const store = fixture(t), slots = new ExecutionSlots(store);
  store.transaction(state => { state.setupMigration = { id: 'setup-1' }; });
  assert.throws(() => slots.reserve('evaluator', 'lead-a'), { code: 'SETUP_UPGRADE_PENDING' });
  assert.throws(() => slots.reserve('comparison', 'lead-a'), { code: 'SETUP_UPGRADE_PENDING' });
  store.transaction(state => { delete state.setupMigration; });
  assert.equal(slots.reserve('evaluator', 'lead-a').kind, 'evaluator');
});

test('unknown slots are never expired by elapsed time', t => {
  const store = fixture(t), slots = new ExecutionSlots(store);
  const first = slots.reserve('evaluator', 'lead-a', { actorId: 'evaluator-a' });
  slots.update(first.id, { status: 'unknown', createdAt: '1970-01-01T00:00:00.000Z' });
  slots.reserve('business', 'lead-a', { actorId: 'worker-a' });
  assert.throws(() => slots.reserve('comparison', 'lead-a'), { code: 'CONCURRENCY_LIMIT' });
  assert.equal(slots.list()[0].status, 'unknown');
});

test('failed evaluator activation keeps its unknown slot and cannot spawn a replacement', async t => {
  const store = fixture(t), slots = new ExecutionSlots(store), agent = { id: 'lead-a', session: { requestHeader: () => ({ config: { provider: 'p', model: 'm' } }), snapshotEvents: () => [] } };
  const slot = slots.reserve('evaluator', agent.id, { actorId: 'unknown-evaluator' });
  store.transaction(state => { state.evaluators = { [agent.id]: { sessionId: 'unknown-evaluator' } }; });
  const runtime = Object.assign(Object.create(AndroidRuntime.prototype), { notifyResults() {}, slots, workspace: store.dir, closing: false, setupRecord: { hash: 'setup-hash' }, pool: { routes: [], allowCurrentSessionFallback: false }, controller: { store, getState: () => store.read() }, evaluatorSession: 'unknown-evaluator', evaluatorTurnActive: true, evaluatorParent: agent, evaluatorSlot: slot.id, evaluationLease: null, _retryEvaluation() {} });
  store.transaction(state => { state.modelPoolConfirmations = { [agent.id]: { token: confirmationSnapshot(runtime, agent).token } }; });
  await runtime.evaluatorActivationFailed('unknown-evaluator', new Error('Host outcome unknown'));
  assert.equal(runtime.evaluatorSession, null); assert.equal(slots.list()[0].status, 'unknown');
  assert.equal((await runtime.pumpEvaluation(agent)).status, 'reconcile-required');
  assert.equal(slots.list().length, 1, 'No replacement evaluator reservation was created');
});

test('existing root reuses its pinned evaluator release after future active baseline changes', async t => {
  const store = fixture(t), slots = new ExecutionSlots(store), agent = { id: 'lead-a', session: { requestHeader: () => ({ config: { provider: 'p', model: 'm' } }), snapshotEvents: () => [] } };
  const lease = { key: 'queue-one', token: 'lease-one', fence: 1, item: { attemptId: 'attempt-one', evidenceRevision: 0 } }, used = [], sent = [];
  store.transaction(state => { state.evaluators = { [agent.id]: { releaseHash: 'old-v1-hash', sessionId: 'old-evaluator' } }; });
  const runtime = Object.assign(Object.create(AndroidRuntime.prototype), {
    slots, modelHealth:new ModelHealth(store), closing: false, workspace: store.dir, setupRecord: { hash: 'setup-hash' }, pool: { routes: [], allowCurrentSessionFallback: false }, controller: { store, getState: () => store.read(), recover() {}, queue: { lease: () => lease }, getAttempt: () => ({ id: 'attempt-one', taskId: 'task-one', parentSessionId: agent.id }), getTask: () => ({ id: 'task-one' }) },
    releases: { verify(hash) { used.push(hash); return { hash, version: 'v0001' }; }, resolve() { throw new Error('Must not select current v2 evaluator for an existing root'); } },
    ctx: { llm: { resolveCallConfig: async config => config }, sessionQuery: { readSession: async () => ({ events: [{ seq: 7 }] }) }, subagents: { sendMessage: async (_agent, target) => sent.push(target) } },
    evidence: async () => ({}), _startEvaluationHeartbeat() {}, assertOpen() {}, signal() {}, notifyResults() {},
    _loadEvaluator: async function (_agent, release) { assert.equal(release.hash, 'old-v1-hash'); this.evaluatorSession = 'old-evaluator'; return true; }
  });
  runtime.controller.evaluationInput=()=>({attempt:{id:'attempt-one',taskId:'task-one',parentSessionId:agent.id,evidence:[]},task:{id:'task-one'},inputHash:'frozen-test-input',gaps:[]});
  store.transaction(state => { state.modelPoolConfirmations = { [agent.id]: { token: confirmationSnapshot(runtime, agent).token } }; });
  assert.equal((await runtime.pumpEvaluation(agent)).status, 'submitted');
  assert.deepEqual(used, ['old-v1-hash']); assert.deepEqual(sent, ['old-evaluator']);
  assert.equal(slots.list().length, 1);
});

test('active comparison keeps one reservation across arms; recovered checks require real stop', async t => {
  const store = fixture(t), slots = new ExecutionSlots(store), agent = { id: 'lead-a', session: { requestHeader: () => ({ config: { provider: 'p', model: 'm' } }), snapshotEvents: () => [] } };
  const slot = slots.reserve('comparison', agent.id, { comparisonId: 'comparison-a', actorId: 'arm-a', attemptId: 'attempt-a', workspace: store.dir });
  const attempt = { id: 'attempt-a', runStatus: 'completed', checkRuns: { check: { stopped: false } } };
  let reads = 0;
  const runtime = Object.assign(Object.create(AndroidRuntime.prototype), {
    slots, workspace: store.dir, validationRuns: new Map([['comparison-a', true]]),
    controller: { getAttempt: () => attempt, getState: () => ({ attempts: { a: attempt } }) },
    ctx: { sessionQuery: { readSession: async () => { reads++; return { session: { id: 'arm-a', parentSession: agent.id, cwd: store.dir }, events: [{ seq: 5, type: 'turn/end', data: { reason: { kind: 'completed' } } }] }; } } }
  });
  const children = [{ id: 'arm-a', activity: 'idle' }];
  await runtime.reconcileSlots(agent, children); assert.equal(reads, 0); assert.equal(slots.list()[0].id, slot.id);
  runtime.validationRuns.clear();
  await runtime.reconcileSlots(agent, children); assert.equal(slots.list().length, 1, 'Unconfirmed native check retains slot');
  attempt.checkRuns.check.stopped = true;
  await runtime.reconcileSlots(agent, children); assert.equal(slots.list().length, 0);
});
