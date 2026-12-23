import { redactData, redactText } from '../lib/redaction.mjs';

function page(items, { offset = 0, limit = 25 } = {}) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new Error('Results require offset >= 0 and limit 1..100');
  return { items:items.slice(offset, offset + limit), pagination:{ offset, limit, total:items.length, nextOffset:offset + limit < items.length ? offset + limit : null } };
}
function owned(runtime, agent) {
  const state = runtime.controller.getState();
  const ids = new Set(Object.values(state.attempts).filter(a => a.parentSessionId === agent.id).map(a => a.id));
  return { state, ids };
}
export function evaluationResults(runtime, agent, { key, ...options } = {}) {
  runtime.assertLead(agent);
  const { state, ids } = owned(runtime, agent);
  const rows = Object.values(state.evaluations).filter(e => ids.has(e.attemptId)).sort((a,b) => b.recordedAt - a.recordedAt || a.key.localeCompare(b.key));
  if (key !== undefined) {
    const row = rows.find(e => e.key === key);
    if (!row) throw new Error('Evaluation not found for this lead');
    return { evaluation:{ ...row, result:redactData(row.result) }, synthesis:redactData(state.evaluationSyntheses?.[key]??null), queueStatus:state.queue[key]?.status, redactedProjection:true };
  }
  return page(rows.map(({ key, attemptId, evidenceRevision, inputHash, resultHash, result, recordedAt }) =>
    ({ key, attemptId, evidenceRevision, inputHash, resultHash, category:result.category, attribution:result.attribution, recordedAt, queueStatus:state.queue[key]?.status,...result.requiresSynthesis?{synthesisStatus:state.evaluationSyntheses?.[key]?'recorded':'pending',modelCount:result.members.length,complete:result.complete}:{} })), options);
}
export function candidateResults(runtime, agent, { id, ...options } = {}) {
  runtime.assertLead(agent);
  const { ids } = owned(runtime, agent);
  const rows = runtime.releases.store.read(state => Object.values(state.candidates))
    .filter(c => ids.has(c.sourceAttemptId)).sort((a,b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  if (id !== undefined) {
    const row = rows.find(c => c.id === id);
    if (!row) throw new Error('Candidate not found for this lead');
    return { candidate:{ ...row, reason:redactText(row.reason), files:Object.fromEntries(Object.entries(row.files).map(([name,text]) => [name,redactText(text)])), validations:redactData(row.validations) }, redactedProjection:true };
  }
  return page(rows.map(({ id, roleId, version, parentHash, sourceAttemptId, status, createdAt }) =>
    ({ id, roleId, version, parentHash, sourceAttemptId, status, createdAt })), options);
}

// DSH Agent.inject(UserMessage) is a non-waking model-context delivery. The
// durable outbox and queries remain the source of truth if the host is closing.
// "injected" means accepted by that API, never read/acted-on by the model.
export function injectResultNotices(runtime, agent) {
  runtime.assertLead(agent);
  if (typeof agent.inject !== 'function') return { injected:0, available:false };
  const { state, ids } = owned(runtime, agent);
  const seen = new Set((agent.session.snapshotEvents?.() ?? []).filter(e => e.type === 'user/message').map(e => e.data.id));
  for (const message of [...(agent.inbox?.nextStep ?? []), ...(agent.inbox?.nextTurn ?? [])]) seen.add(message.id);
  const notices = Object.values(state.evaluationNotices ?? {}).filter(n => n.parentSessionId === agent.id && n.status === 'pending' && ids.has(state.evaluations[n.key]?.attemptId)).slice(0,25);
  let injected = 0;
  for (const note of notices) {
    const result = state.evaluations[note.key];
    const summary = result.result.requiresSynthesis ? 'All Android model evaluations ended; lead synthesis is required.' : 'Android evaluation recorded; query results and candidates.';
    try {
      if (!seen.has(note.id)) agent.inject(Object.freeze({ id:note.id, role:'user', source:Object.freeze({kind:'fused-android-evaluation',form:'notice',summary}),
        content:Object.freeze([Object.freeze({type:'text',text:JSON.stringify({queueKey:note.key,attemptId:result.attemptId,evidenceRevision:result.evidenceRevision,
          next:result.result.requiresSynthesis?'Read android_evaluations with this key. Analyze ALL model reports, including conflicts and failures; submit android_evaluation_synthesize with resultHash, summary, agreements, disagreements, actions and evidence. Only then use android_propose_synthesized if an update is justified. Do not treat a majority vote as evidence.':'Read android_evaluations with this key and android_candidates for proposed methods. This notice does not authorize acceptance or publication.'})})]) }));
      runtime.controller.store.transaction(s => { const saved=s.evaluationNotices?.[note.key];if(saved?.id===note.id){saved.status='injected';saved.injectedAt=Date.now();delete saved.lastError;} });
      injected++;
    } catch (error) {
      runtime.controller.store.transaction(s => { const saved=s.evaluationNotices?.[note.key];if(saved?.id===note.id)saved.lastError=redactText(String(error)); });
      break;
    }
  }
  return { injected, available:true };
}
