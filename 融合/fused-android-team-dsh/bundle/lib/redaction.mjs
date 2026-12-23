// Redact untrusted observations, not controller identities or immutable package
// bytes. Callers choose the data boundary before hashes are committed.
export const REDACTED = '[REDACTED]';
const secretName = /^(?:password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|authorization|proxy[_-]?authorization|cookie|set[_-]?cookie)$/i;
const keyPattern = '(?:password|passwd|api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|authorization|proxy[_-]?authorization|cookie|set[_-]?cookie)';
const assignment = new RegExp(`(\\b${keyPattern}["']?\\s*[=:]\\s*)("(?:\\\\.|[^"\\\\])*(?:"|$)|'(?:\\\\.|[^'\\\\])*(?:'|$)|\\[REDACTED\\]|[^\\s"',}\\]]+)`, 'gi');

export function redactText(value, depth = 0) {
  if (typeof value !== 'string') return value;
  if (depth > 12) return REDACTED;
  // Structured parsing covers nested arrays, escaped quotes and unicode keys.
  try {
    const parsed = JSON.parse(value);
    const safe = redactData(parsed, depth + 1);
    if (JSON.stringify(parsed) !== JSON.stringify(safe)) return JSON.stringify(safe);
  } catch { /* Mixed logs still need text-level redaction. */ }
  return value.replace(/"(?:\\.|[^"\\])*"/g, literal => {
    try {
      const decoded = JSON.parse(literal), safe = redactText(decoded, depth + 1);
      return safe === decoded ? literal : JSON.stringify(safe);
    } catch { return literal; }
  }).replace(/\b(Bearer|Basic)\s+(?:\[REDACTED\]|[^\s"',}\]]+)/gi, `$1 ${REDACTED}`)
  .replace(/\b((?:proxy[-_])?authorization|cookie|set-cookie)\s*:\s*[^\r\n]+/gi, `$1: ${REDACTED}`)
  .replace(assignment, (_match, prefix, secret) => {
    const quote = /^["']/.test(secret) ? secret[0] : '';
    return `${prefix}${quote}${REDACTED}${quote}`;
  });
}

export function redactData(value, depth = 0) {
  if (typeof value === 'string') return redactText(value, depth);
  if (Array.isArray(value)) return value.map(item => redactData(item, depth));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [key, secretName.test(key) ? REDACTED : redactData(item, depth)]));
}

export function redactReport(report) {
  if (!report) return report;
  const safe = Object.fromEntries(Object.entries(report).map(([key,value]) => [key,
    ['changedPaths','changes','acceptance'].includes(key) ? structuredClone(value) : redactData(value)]));
  if (safe.acceptance) {
    safe.acceptance = redactData(safe.acceptance);
    if (Object.hasOwn(report.acceptance,'assertions')) safe.acceptance.assertions = structuredClone(report.acceptance.assertions);
  }
  return safe;
}

export function redactCheck(result) {
  const safe = { ...result };
  if (result.runnerRecord) safe.runnerRecord = redactCheck(result.runnerRecord);
  for (const key of ['output', 'stdout', 'stderr', 'cleanupError', 'diagnostic']) {
    if (typeof result[key] !== 'string') continue;
    safe[key] = redactText(result[key]);
    if (['output', 'stdout', 'stderr'].includes(key) && safe[key] !== result[key]) safe.outputRedacted = true;
  }
  if (safe.runnerRecord?.outputRedacted) safe.outputRedacted = true;
  return safe;
}

export function redactObservation(value) {
  if (['check', 'native-check-stop'].includes(value?.kind)) return redactCheck(value);
  if (value?.kind === 'validation-check') return { ...value, result:redactCheck(value.result) };
  if (value?.kind === 'artifact-diff') return structuredClone(value);
  return redactData(value);
}

// Read projections also cover old ledgers, without changing their stored hashes.
// Hashes identify original records; the projection is explicitly labelled.
export function evaluationView(input) {
  const safe = structuredClone(input), a = safe.attempt;
  a.error = redactText(a.error);
  a.report = redactReport(a.report);
  for (const decision of [a.acceptance, ...(a.acceptanceHistory ?? [])]) if (decision?.evidence) decision.evidence = redactData(decision.evidence);
  a.evidence = (a.evidence ?? []).map(item => ({ ...item, value: redactObservation(item.value) }));
  if (a.checkRuns) for (const check of Object.values(a.checkRuns)) check.evidence = check.evidence?.map(redactObservation);
  // Do not send a second full copy of the release and its shared resources.
  if (a.release) a.release = { roleId:a.release.roleId, version:a.release.version, hash:a.release.hash,
    method:redactText(a.release.files?.['SKILL.md']) };
  // The task contract is data. Scope paths/AC IDs remain exact; only prose is redacted.
  for (const task of [safe.task, safe.task?.contract]) if (task) {
    for (const key of ['objective', 'deliverable', 'baseline', 'integrationOwner']) task[key] = redactText(task[key]);
    if (task.contracts) for (const key of ['input', 'output']) task.contracts[key] = redactText(task.contracts[key]);
    for (const key of ['selfTests', 'seams']) if (task[key]) task[key] = task[key].map(redactTextSafe);
  }
  return { ...safe, redactedProjection:true };
}
const redactTextSafe = value => redactText(value);

// Prompt-sized projection. The immutable input and its hashes stay in the
// ledger; observation bodies are fetched only when needed, from that revision.
export function evaluationPacket(input) {
  const safe = evaluationView(input), a = safe.attempt;
  if (safe.task) delete safe.task.contract;
  const evidence = a.evidence ?? [];
  a.evidence = evidence.map(({value,...meta},index) => ({...meta,index,kind:value?.kind,
    read:'android_evidence with observationIndex and optional offset'}));
  for (const key of ['baselineManifest','writeSnapshot','checkRuns']) if (a[key]) {
    a[key] = {entries:Object.keys(a[key]).length,omittedFromPrompt:true};
  }
  // Bound untrusted report prose without pretending an excerpt is complete.
  if (a.report && JSON.stringify(a.report).length > 10000) {
    a.report = {excerpt:JSON.stringify(a.report).slice(0,8000),truncated:true,
      read:'android_evidence with view=report and offset'};
  }
  return JSON.parse(JSON.stringify(safe));
}
