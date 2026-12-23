import crypto from 'node:crypto';
import { JSONStore, clone, digest, event, getOwn, identifier, requireThat, text } from './store.mjs';
import { redactData, redactText } from './redaction.mjs';

export function enqueueEvaluation(state, input, { policyVersion = 'v1', now = Date.now() } = {}) {
  if (input.meta === true) return null;
  identifier(input.taskId, 'taskId'); identifier(input.attemptId, 'attemptId');
  const evidenceRevision = input.evidenceRevision ?? 0;
  requireThat(Number.isSafeInteger(evidenceRevision) && evidenceRevision >= 0, 'INVALID_REVISION', 'evidenceRevision must be a nonnegative integer');
  const policy = input.policyVersion ?? policyVersion;
  text(policy, 'policyVersion');
  const key = digest([input.taskId, input.attemptId, policy, evidenceRevision]);
  if (Object.hasOwn(state.queue, key)) return state.queue[key];
  state.queue[key] = { key, taskId: input.taskId, attemptId: input.attemptId, policyVersion: policy, evidenceRevision, input: clone(input), status: 'pending', attempts: 0, fence: 0, createdAt: now, availableAt: now, failures: [] };
  event(state, 'evaluation.enqueued', { key }, now);
  return state.queue[key];
}

export class PersistentQueue {
  constructor({ stateDir, root, store, policyVersion = 'v1', maxAttempts = 3, retryDelayMs = 1000, clock = Date.now } = {}) {
    this.store = store ?? new JSONStore({ stateDir: stateDir ?? root });
    this.policyVersion = policyVersion;
    this.maxAttempts = maxAttempts;
    this.retryDelayMs = retryDelayMs;
    this.clock = clock;
    requireThat(Number.isSafeInteger(maxAttempts) && maxAttempts > 0, 'INVALID_POLICY', 'maxAttempts must be positive');
  }
  enqueue(input) { return this.store.transaction(state => enqueueEvaluation(state, input, { policyVersion: this.policyVersion, now: this.clock() })); }
  _recover(state, now) {
    for (const item of Object.values(state.queue)) {
      if (item.status !== 'leased' || item.lease.expiresAt > now) continue;
      if (Object.hasOwn(state.evaluations, item.key)) {
        item.status = 'recorded'; item.completedAt = now;
      } else {
        item.failures.push({ type: 'lease_expired', at: now, fence: item.fence });
        item.status = item.attempts >= this.maxAttempts ? 'needs_attention' : 'retry_wait';
        item.availableAt = now;
      }
      delete item.lease;
      event(state, 'evaluation.recovered', { key: item.key, status: item.status }, now);
    }
  }
  recover() { return this.store.transaction(state => { this._recover(state, this.clock()); return Object.values(state.queue); }); }
  lease(workerId, { ttlMs = 60000, parentSessionId, key } = {}) {
    identifier(workerId, 'workerId');
    requireThat(Number.isSafeInteger(ttlMs) && ttlMs > 0, 'INVALID_LEASE', 'ttlMs must be positive');
    return this.store.transaction(state => {
      const now = this.clock(); this._recover(state, now);
      // Exactly one logical evaluator consumes this queue at a time, across all
      // Controller instances and processes, irrespective of worker identity.
      if (Object.values(state.queue).some(item => item.status === 'leased')) return null;
      const item = Object.values(state.queue).find(item => (key === undefined || item.key === key) && ['pending', 'retry_wait'].includes(item.status) && item.availableAt <= now && (parentSessionId === undefined || (item.parentSessionId ?? item.input?.parentSessionId) === parentSessionId));
      if (!item) return null;
      item.attempts += 1; item.fence += 1; item.status = 'leased';
      item.lease = { key: item.key, token: crypto.randomUUID(), fence: item.fence, workerId, expiresAt: now + ttlMs };
      event(state, 'evaluation.leased', { key: item.key, fence: item.fence, workerId }, now);
      return { ...item.lease, item: clone(item) };
    });
  }
  _assertLease(state, lease) {
    const item = getOwn(state.queue, lease?.key, 'queue item');
    requireThat(item.status === 'leased' && item.lease?.token === lease.token && item.fence === lease.fence && item.lease.workerId === lease.workerId && item.lease.expiresAt > this.clock(), 'STALE_LEASE', 'The worker no longer owns this evaluation lease');
    return item;
  }
  renew(lease, { ttlMs = 60000 } = {}) {
    requireThat(Number.isSafeInteger(ttlMs) && ttlMs > 0, 'INVALID_LEASE', 'ttlMs must be positive');
    return this.store.transaction(state => {
      const item = this._assertLease(state, lease);
      item.lease.expiresAt = this.clock() + ttlMs;
      return { ...item.lease, item: clone(item) };
    });
  }
  record(lease, result) {
    result = redactData(result);
    return this.store.transaction(state => {
      const item = this._assertLease(state, lease);
      requireThat(result && ['skill_gap', 'dispatch_gap', 'model_mismatch', 'tool_gap', 'environment_failure', 'flaky_or_unknown', 'no_change', 'multi_model_review'].includes(result.category), 'INVALID_EVALUATION', 'A supported evaluation category is required');
      requireThat(['child', 'lead', 'project_input', 'host_environment', 'uncertain'].includes(result.attribution), 'INVALID_EVALUATION', 'Explicit attribution or uncertain is required');
      requireThat(Array.isArray(result.evidence), 'INVALID_EVALUATION', 'An evidence list is required, including explicit gaps');
      const resultHash = digest(result);
      if (Object.hasOwn(state.evaluations, item.key)) {
        requireThat(state.evaluations[item.key].resultHash === resultHash, 'EVALUATION_IMMUTABLE', 'An evaluation revision is append-only');
        return state.evaluations[item.key];
      }
      state.evaluations[item.key] = { key: item.key, taskId: item.taskId, attemptId: item.attemptId, parentSessionId:item.input.parentSessionId, inputHash:item.input.snapshotHash ?? null, evidenceRevision: item.evidenceRevision, policyVersion: item.policyVersion, workerId: lease.workerId, fence: lease.fence, resultHash, result: clone(result), recordedAt: this.clock() };
      if(item.input.parentSessionId){
        state.evaluationNotices ??= {};
        state.evaluationNotices[item.key] = { id:crypto.randomUUID(), key:item.key, parentSessionId:item.input.parentSessionId, status:'pending' };
      }
      event(state, 'evaluation.result_recorded', { key: item.key, resultHash }, this.clock());
      return state.evaluations[item.key];
    });
  }
  ack(lease) {
    return this.store.transaction(state => {
      const item = this._assertLease(state, lease);
      requireThat(Object.hasOwn(state.evaluations, item.key), 'RESULT_MISSING', 'Persist the evaluation before acknowledging its queue item');
      item.status = 'recorded'; item.completedAt = this.clock(); delete item.lease;
      event(state, 'evaluation.acknowledged', { key: item.key }, this.clock());
      return item;
    });
  }
  fail(lease, error) {
    return this.store.transaction(state => {
      const item = this._assertLease(state, lease);
      requireThat(!Object.hasOwn(state.evaluations, item.key), 'RESULT_EXISTS', 'A recorded result must be acknowledged, not retried');
      item.failures.push({ type: 'worker_error', message: redactText(String(error?.message ?? error)), at: this.clock(), fence: item.fence });
      item.status = item.attempts >= this.maxAttempts ? 'needs_attention' : 'retry_wait';
      item.availableAt = this.clock() + this.retryDelayMs;
      delete item.lease;
      event(state, 'evaluation.failed', { key: item.key, status: item.status }, this.clock());
      return item;
    });
  }
  list() { return this.store.read(state => Object.values(state.queue)); }
  getResult(key) { return this.store.read(state => state.evaluations[key] ?? null); }
}
