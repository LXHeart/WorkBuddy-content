// Read-only review of package source. All mutable ledgers are synthetic temporary projects.
// These probes assert observed defects, not desired behavior; they should change after fixes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { AndroidRuntime } from '../../../bundle/runtime/adapter.mjs';
import { projectEvents } from '../../../bundle/runtime/evidence.mjs';
import { confirmationSnapshot } from '../../../bundle/runtime/model-pool-confirmation.mjs';
import { apply as applyScope } from '../../../bundle/scope.mjs';

const results = {};
function fixture() {
  const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-overall-review-')));
  fs.mkdirSync(path.join(workspace, 'src'));
  fs.writeFileSync(path.join(workspace, 'src/example.kt'), '// synthetic\n');
  const session = { header: { id: 'root', cwd: workspace }, seq: 20, snapshotEvents: () => [], requestHeader: () => ({ config: { provider: 'review-provider', model: 'review-model' } }) };
  const agent = { id: 'root', session }, snapshots = new Map(), starts = [];
  const ctx = {
    logger: { warn() {} }, workingDirectory: { get: () => workspace },
    llm: { resolveCallConfig: async config => config },
    sessionQuery: { readSession: async id => { if (!snapshots.has(id)) throw new Error('synthetic child session does not exist'); return snapshots.get(id); } },
    subagents: { resolveMaxDepth: n => n, sendMessage: async () => 'next', startActivation: async spec => {
      starts.push(spec);
      return { childId: spec.childId, name: spec.name, messageId: 'message', result: new Promise(() => {}) };
    } },
  };
  const runtime = new AndroidRuntime(ctx, workspace, { routing: { routes: [], allowCurrentSessionFallback: true } });
  runtime.controller.store.transaction(state => { state.modelPoolConfirmations = { [agent.id]: { token: confirmationSnapshot(runtime, agent).token } }; });
  const cleanup = async () => {
    await runtime.close({ timeoutMs: 1 });
    assert.equal(path.dirname(workspace), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(workspace), /^android-overall-review-/);
    fs.rmSync(workspace, { recursive: true, force: true });
  };
  return { workspace, agent, runtime, ctx, snapshots, starts, cleanup };
}
const task = id => ({ id, objective: 'Inspect one synthetic state transition', deliverable: 'one observation', ac: ['AC-one'], dependencies: [], baseline: 'fixed', contracts: { frozen: true, input: 'input-v1', output: 'output-v1' }, scope: { read: ['src/'], write: [], forbid: [] }, selfTests: ['inspect'], integrationOwner: 'integrator', seams: ['state-to-view'], resources: [] });
function completed(f, id = 'business') {
  const r = f.runtime, release = r.releases.resolve('android-state');
  r.controller.registerTask(task(id));
  const a = r.controller.createAttempt(id, { actorId: `child-${id}`, roleId: 'android-state', parentSessionId: f.agent.id, release, route: { provider: 'review-provider', model: 'review-model', routeId: 'current-session' } });
  r.controller.bindRun(a.id, { childSessionId: a.actorId, startSeq: 0 });
  f.snapshots.set(a.actorId, { session: { id: a.actorId, cwd: f.workspace, parentSession: f.agent.id }, events: [{ seq: 0, type: 'turn/end', data: { reason: { kind: 'completed' } } }] });
  r.controller.finishRun(a.id, { status: 'completed', endSeq: 0 });
  return a;
}

// R1: JSON field names are followed by quotes, which the plain-text regex does not allow.
{
  const values = { password: 'SYNTHETIC_PASSWORD', api_key: 'SYNTHETIC_API_KEY', access_token: 'SYNTHETIC_ACCESS_TOKEN', secret: 'SYNTHETIC_SECRET' };
  const projection = projectEvents({ session: { id: 'synthetic' }, events: [{ seq: 0, type: 'tool/call', data: { name: 'synthetic', callId: 'call', arguments: JSON.stringify(values) } }] });
  const serialized = JSON.stringify(projection);
  const leakedFields = Object.entries(values).filter(([, value]) => serialized.includes(value)).map(([key]) => key);
  assert.equal(leakedFields.length, 4);
  results.jsonSecretRedaction = { reproduced: true, leakedFields, syntheticDataOnly: true };
}

// R2: a failed spawn is queued, but evidence() requires a child Session before the evaluator can run.
{
  const f = fixture();
  try {
    f.ctx.subagents.startActivation = async () => { throw new Error('synthetic provider startup failed'); };
    await assert.rejects(f.runtime.dispatch(f.agent, { roleId: 'android-state', task: task('startup-failure') }));
    f.runtime.controller.queue.retryDelayMs = 0;
    const errors = [];
    for (let i = 0; i < 3; i++) try { await f.runtime.pumpEvaluation(f.agent); } catch (error) { errors.push(error.message); }
    const row = f.runtime.controller.queue.list()[0];
    assert.equal(row.status, 'needs_attention');
    assert.equal(row.attempts, 3);
    assert.equal(f.starts.length, 0);
    results.startupFailureEvaluation = { reproduced: true, status: row.status, attempts: row.attempts, evaluatorStarts: f.starts.length, errors };
  } finally { await f.cleanup(); }
}

// R3: an old queue revision is labeled r0 but receives the latest r1 attempt.
{
  const f = fixture();
  try {
    const a = completed(f);
    const initial = f.runtime.controller.queue.list()[0];
    f.runtime.controller.appendEvidence(a.id, { kind: 'later-qa', marker: 'LATER_REVISION_MARKER' });
    await f.runtime.pumpEvaluation(f.agent);
    const prompt = f.starts[0].prompt[0].text;
    const packet = JSON.parse(prompt.slice(prompt.lastIndexOf('\n{') + 1));
    assert.equal(packet.evaluationBinding.evidenceRevision, initial.evidenceRevision);
    assert.ok(packet.attempt.evidenceRevision > initial.evidenceRevision);
    assert.ok(JSON.stringify(packet.attempt.evidence).includes('LATER_REVISION_MARKER'));
    results.evaluationRevision = { reproduced: true, queueRevision: packet.evaluationBinding.evidenceRevision, actualAttemptRevision: packet.attempt.evidenceRevision, includesLaterEvidence: true };

    // R4: record a real proposal/result through current trusted primitives, inspect model-visible state.
    const parent = f.runtime.releases.resolve('android-state');
    const candidate = f.runtime.releases.propose({ roleId: parent.roleId, version: 'review-probe-v1', parentHash: parent.hash, files: { ...parent.files, 'SKILL.md': parent.files['SKILL.md'] + '\nSynthetic review example.\n' }, authorId: f.runtime.evaluatorSession, sourceAttemptId: a.id, reason: 'synthetic evidence' });
    f.runtime.evaluationReport({ id: f.runtime.evaluatorSession }, { evaluationBinding: packet.evaluationBinding, category: 'skill_gap', attribution: 'child', evidence: ['synthetic-evidence'], candidateId: candidate.id, summary: 'EVALUATION_RESULT_MARKER' });
    const status = f.runtime.status(f.agent), text = JSON.stringify(status);
    assert.equal(text.includes(candidate.id), false);
    assert.equal(text.includes('EVALUATION_RESULT_MARKER'), false);
    const tools = [];
    applyScope({ effect: fn => fn(), on() {}, tools: { definitions: () => [], register: definition => tools.push(definition), guard() {}, restrict() {} }, systemPrompt: { section() {} } }, { group: 'lead' });
    results.evaluationResultVisibility = { reproduced: true, delivery: f.starts[0].delivery, candidateInStatus: false, resultInStatus: false, leadTools: tools.map(item => item.name), evidence: 'No tool exposes evaluation result or undispatched candidate listing; current host caller delivery does not notify parent.' };
  } finally { await f.cleanup(); }
}

// R5: aggregate and BUG fields are advertised but dispatch replaces kind and drops fix binding.
{
  const f = fixture();
  try {
    const spec = { ...task('aggregate-request'), kind: 'aggregate', coverage: { 'AC-one': [{ taskId: 'future-child', assertionId: 'AC-child' }] }, bugId: 'nonexistent-bug', fixAttemptId: 'nonexistent-fix' };
    const receipt = await f.runtime.dispatch(f.agent, { roleId: 'android-state', task: spec });
    const registered = f.runtime.controller.getTask(spec.id), attempt = f.runtime.controller.getAttempt(receipt.attemptId);
    assert.equal(registered.kind, 'leaf');
    assert.equal(attempt.bugId, undefined);
    assert.equal(attempt.fixAttemptId, undefined);
    results.advertisedTaskFields = { reproduced: true, requestedKind: 'aggregate', actualKind: registered.kind, taskBugId: registered.bugId, attemptBugId: attempt.bugId ?? null, attemptFixId: attempt.fixAttemptId ?? null, spawned: f.starts.length };
  } finally { await f.cleanup(); }
}

console.log(JSON.stringify({ date: '2026-11-29', sourceVersion: '0.1.2', runtime: process.version, boundary: 'Real package modules; synthetic host sessions and temporary ledgers; no real model, device or profile changes.', results }, null, 2));
