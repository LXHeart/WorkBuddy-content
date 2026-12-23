import { clone, digest, getOwn, requireThat } from './store.mjs';

export function freezeEvaluationInput(attempt, task) {
  const { release, evidence, ...fields } = attempt;
  const snapshot = { format:1, attempt:clone(fields), task:clone(task), releaseHash:release.hash,
    evidenceRefs:evidence.map(({ hash, revision }) => ({ hash, revision })) };
  return { snapshot, snapshotHash:digest(snapshot) };
}

export function readEvaluationInput(state, key) {
  const item = getOwn(state.queue, key, 'queue item');
  const current = getOwn(state.attempts, item.attemptId, 'attempt');
  const { snapshot, snapshotHash } = item.input;
  if (!snapshot) {
    // Old queue records did not freeze reports/acceptance/session cutoffs. Never
    // substitute today's state for a historical revision, even if it is latest.
    const task = getOwn(state.tasks, item.taskId, 'task').contract;
    const attempt = { id:item.attemptId, taskId:item.taskId, parentSessionId:item.input.parentSessionId,
      evidenceRevision:item.evidenceRevision, runStatus:item.input.runStatus, reportStatus:item.input.reportStatus,
      acceptanceStatus:item.input.acceptanceStatus, report:null, acceptance:null, endSeq:null,
      evidence:current.evidence.filter(e => e.revision <= item.evidenceRevision) };
    for (const e of attempt.evidence) requireThat(digest(e.value) === e.hash, 'EVALUATION_INPUT_TAMPERED', 'Historical evidence changed');
    const input = { attempt, task, gaps:['legacy queue has no frozen report, acceptance, error or session cutoff; only archived summary and revision-bounded evidence are available'] };
    return { ...clone(input), inputHash:digest(input), snapshotFormat:'legacy-summary' };
  }
  requireThat(snapshot.format === 1 && digest(snapshot) === snapshotHash, 'EVALUATION_INPUT_TAMPERED', 'Frozen evaluation snapshot changed');
  requireThat(snapshot.attempt.id === item.attemptId && snapshot.attempt.taskId === item.taskId &&
    snapshot.attempt.evidenceRevision === item.evidenceRevision && snapshot.attempt.parentSessionId === item.input.parentSessionId,
  'EVALUATION_INPUT_TAMPERED', 'Evaluation revision or owner binding changed');
  const release = current.release;
  requireThat(release.hash === snapshot.releaseHash && digest({ roleId:release.roleId, version:release.version, parentHash:release.parentHash, files:release.files }) === release.hash,
    'EVALUATION_INPUT_TAMPERED', 'Pinned evaluation release changed');
  const evidence = snapshot.evidenceRefs.map(ref => {
    const entry = current.evidence.find(e => e.hash === ref.hash && e.revision === ref.revision);
    requireThat(entry && entry.revision <= item.evidenceRevision && digest(entry.value) === ref.hash, 'EVALUATION_INPUT_TAMPERED', 'Frozen evaluation evidence changed or disappeared');
    return entry;
  });
  return clone({ attempt:{ ...snapshot.attempt, release, evidence }, task:snapshot.task, gaps:[], inputHash:snapshotHash, snapshotFormat:1 });
}
