import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { JSONStore, clone, digest, event, getOwn, identifier, inside, requireThat, safePath, text } from './store.mjs';
import { PersistentQueue, enqueueEvaluation } from './queue.mjs';
import { freezeEvaluationInput, readEvaluationInput } from './evaluation-input.mjs';
import { redactText, redactReport, redactData, redactObservation } from './redaction.mjs';

const terminal = new Set(['completed', 'failed', 'cancelled', 'aborted', 'error', 'max-tokens', 'refusal', 'interrupted', 'start_failed']);
const ids = (values, name) => {
  requireThat(Array.isArray(values) && new Set(values).size === values.length, 'INVALID_CONTRACT', `${name} must be a distinct list`);
  return values.map(value => identifier(typeof value === 'string' ? value : value.id, name));
};
const overlaps = (a, b) => a === b || inside(a, b) || inside(b, a);
const assertionMap = assertions => Array.isArray(assertions) ? Object.fromEntries(assertions.map(item => typeof item === 'string' ? [item, true] : [item.id, item.passed])) : assertions;
const sha256 = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const fastTrackRoles = new Set(['android-page', 'android-state']);
const testCheckId = value => typeof value === 'string' && value.split(/[-_]/).some(part => /^tests?$/i.test(part));
const fastTrackRisk = /(?:auth(?:entication|orization)?|identity|permission|payment|billing|purchase|subscription|persist(?:ence|ent)?|migration|database|storage|encrypt(?:ion)?|cryptograph|security|privacy|secret|credential|delete|wipe|destructive|schema|endpoint|\bapi\b|cross[- ]module|身份|认证|鉴权|权限|支付|付款|订阅|持久化|迁移|数据库|存储|加密|安全|隐私|凭据|密钥|删除|清空|破坏性|跨模块|接口契约)/i;

export class Controller {
  constructor({ workspaceRoot, workspace, stateDir, root, policyVersion = 'v1', maxActive = 2, allowedRoutes, clock = Date.now, store, validationWorkspace = false, validationAuthorizer } = {}) {
    this.workspace = fs.realpathSync(text(workspaceRoot ?? workspace, 'workspaceRoot'));
    const location = stateDir ?? root ?? path.join(this.workspace, '.dsh', 'android-team', 'controller');
    this.stateDir = safePath(this.workspace, location, { allowRoot: false });
    this.store = store ?? new JSONStore({ stateDir: this.stateDir });
    this.policyVersion = policyVersion;
    this.maxActive = maxActive;
    this.allowedRoutes = allowedRoutes;
    this.validationWorkspace = validationWorkspace;
    this.validationAuthorizer = validationAuthorizer;
    this.clock = clock;
    requireThat(Number.isSafeInteger(maxActive) && maxActive > 0, 'INVALID_POLICY', 'maxActive must be a positive integer');
    this.queue = new PersistentQueue({ store: this.store, policyVersion, clock });
    this.store.transaction(state => {
      if (state.workspace) requireThat(state.workspace === this.workspace, 'WORKSPACE_MISMATCH', 'State belongs to another workspace');
      else state.workspace = this.workspace;
      // A Host reload cannot turn an unconfirmed native check into a safe lease.
      // Import old cleanup failures and unverified stop claims before dispatch.
      for (const attempt of Object.values(state.attempts)) this._synchronizeChecks(attempt);
    });
  }
  safePath(input) { return safePath(this.workspace, input); }
  _scope(values, name, { writable = false } = {}) {
    requireThat(Array.isArray(values), 'GRANULARITY_GATE', `${name} must be an explicit path list`);
    return [...new Set(values.map(input => {
      const absolute = safePath(this.workspace, input, { allowRoot: !writable });
      requireThat(!inside(this.stateDir, absolute) && !inside(absolute, this.stateDir), 'PROTECTED_PATH', 'Task scope cannot include controller state');
      const relative = path.relative(this.workspace, absolute) || '.';
      requireThat(relative !== '.git' && !relative.startsWith('.git/'), 'PROTECTED_PATH', 'Git internal files are not task assets');
      const directory = input.endsWith('/') || (fs.existsSync(absolute) && fs.statSync(absolute).isDirectory());
      return relative + (directory && relative !== '.' ? '/' : '');
    }))];
  }
  _matches(input, scopes) {
    const absolute = safePath(this.workspace, input);
    return scopes.some(scope => {
      const root = safePath(this.workspace, scope);
      return absolute === root || (scope.endsWith('/') && inside(root, absolute));
    });
  }
  _snapshotWriteDomain(task) {
    const snapshot = {};
    const relative = absolute => path.relative(this.workspace, absolute).split(path.sep).join('/');
    const visit = (absolute, key) => {
      let stat;
      try { stat = fs.lstatSync(absolute); } catch (error) {
        if (error.code === 'ENOENT') return;
        throw error;
      }
      requireThat(!stat.isSymbolicLink(), 'SYMLINK_PATH', 'Symlink paths are forbidden', { path: absolute });
      if (stat.isDirectory()) {
        for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) visit(path.join(absolute, entry.name), key ? `${key}/${entry.name}` : entry.name);
        return;
      }
      requireThat(stat.isFile(), 'WRITE_SCOPE', 'Write domains must contain regular files', { path: absolute });
      snapshot[key] = digest(fs.readFileSync(absolute));
    };
    for (const scope of task.scope.write) {
      const absolute = safePath(this.workspace, scope, { allowRoot: false });
      if (!fs.existsSync(absolute)) continue;
      visit(absolute, relative(absolute));
    }
    return snapshot;
  }
  _reportedChange(task, attempt, change) {
    requireThat(change && typeof change.path === 'string', 'INVALID_REPORT', 'Changed paths require a literal path');
    const absolute = safePath(this.workspace, change.path, { allowRoot: false });
    requireThat(this._matches(change.path, task.scope.write) && !this._matches(change.path, task.scope.forbid), 'WRITE_SCOPE', 'Report declares an unauthorized modification');
    const key = path.relative(this.workspace, absolute).split(path.sep).join('/');
    const before = attempt.writeSnapshot?.[key] ?? null;
    let after = null;
    if (fs.existsSync(absolute)) {
      requireThat(fs.statSync(absolute).isFile(), 'ARTIFACT_MISMATCH', 'A changed path must name a regular file');
      after = digest(fs.readFileSync(absolute));
    }
    if (change.operation === undefined) {
      requireThat(sha256(change.hash), 'INVALID_REPORT', 'Legacy changed paths require a content SHA-256 hash');
      requireThat(after === change.hash, 'ARTIFACT_MISMATCH', 'Reported content hash no longer matches the current file');
    } else {
      requireThat(['add', 'modify', 'delete'].includes(change.operation), 'INVALID_REPORT', 'Changed path operation must be add, modify or delete');
      requireThat((change.beforeHash === null || sha256(change.beforeHash)) && (change.afterHash === null || sha256(change.afterHash)), 'INVALID_REPORT', 'Changes require explicit beforeHash and afterHash, using null for absence');
      const validShape = change.operation === 'add' ? change.beforeHash === null && sha256(change.afterHash)
        : change.operation === 'delete' ? sha256(change.beforeHash) && change.afterHash === null
          : sha256(change.beforeHash) && sha256(change.afterHash);
      requireThat(validShape, 'INVALID_REPORT', 'Change operation and before/after hashes disagree');
      requireThat(change.beforeHash === before && change.afterHash === after, 'ARTIFACT_MISMATCH', 'Reported change does not match the frozen baseline and current artifact');
      if (change.hash !== undefined) requireThat(change.hash === change.afterHash, 'INVALID_REPORT', 'Legacy hash must agree with afterHash');
    }
    return { key, after };
  }
  _assertFreshArtifacts(task, attempt) {
    const report = attempt.report;
    requireThat(report && attempt.writeSnapshot, 'ARTIFACT_BASELINE_MISSING', 'A complete write-domain baseline is required before acceptance');
    const declared = new Map();
    for (const change of report.changedPaths ?? report.changes) {
      const { key, after } = this._reportedChange(task, attempt, change);
      requireThat(!declared.has(key), 'INVALID_REPORT', 'Changed paths must be distinct');
      declared.set(key, after);
    }
    const current = this._snapshotWriteDomain(task);
    const keys = new Set([...Object.keys(attempt.writeSnapshot), ...Object.keys(current)]);
    for (const key of keys) {
      if (attempt.writeSnapshot[key] !== current[key]) {
        requireThat(declared.has(key), 'ARTIFACT_MISMATCH', 'A write-domain change is missing from changedPaths', { path: key });
        requireThat(declared.get(key) === (current[key] ?? null), 'ARTIFACT_MISMATCH', 'A declared write-domain hash is stale', { path: key });
      }
    }
  }
  prepareTask(spec) {
    identifier(spec?.id, 'task.id');
    const kind = spec.meta === true ? 'meta' : spec.kind ?? 'leaf';
    requireThat(['leaf', 'aggregate', 'meta'].includes(kind), 'INVALID_TASK', 'Unsupported task kind');
    const task = { ...clone(spec), kind, meta: kind === 'meta', objective: text(spec.objective, 'objective'), ac: ids(spec.ac, 'ac'), dependencies: ids(spec.dependencies ?? [], 'dependencies'), riskLevel: spec.riskLevel ?? 'normal', deliveryMode: spec.deliveryMode ?? 'strict', dependencyMode: spec.dependencyMode ?? 'accepted' };
    requireThat(['low', 'normal', 'high'].includes(task.riskLevel), 'TASK_RISK', 'riskLevel must be low, normal or high');
    requireThat(['strict', 'fast'].includes(task.deliveryMode), 'TASK_DELIVERY_MODE', 'deliveryMode must be strict or fast');
    requireThat(['accepted', 'integration'].includes(task.dependencyMode), 'TASK_DEPENDENCY_MODE', 'dependencyMode must be accepted or integration');
    if (task.deliveryMode === 'fast' || task.dependencyMode === 'integration') requireThat(spec.riskLevel === 'low' && spec.deliveryMode === 'fast' && task.riskLevel === 'low' && task.deliveryMode === 'fast', 'FAST_TRACK_POLICY', 'Fast delivery and integration dependencies require explicit riskLevel=low and deliveryMode=fast');
    if (task.dependencyMode === 'integration') requireThat(spec.dependencyMode === 'integration', 'FAST_TRACK_POLICY', 'Integration dependencies must be explicitly selected');
    if (spec.dispatchRoleId !== undefined) identifier(spec.dispatchRoleId, 'dispatchRoleId');
    if (spec.ac.some(item => typeof item === 'object')) task.acDescriptions = Object.fromEntries(spec.ac.filter(item => typeof item === 'object').map(item => [item.id,text(item.text,'ac.text')]));
    requireThat(task.ac.length > 0, 'GRANULARITY_GATE', 'At least one frozen AC assertion is required');
    if (kind !== 'aggregate') {
      text(spec.deliverable, 'deliverable');
      requireThat(spec.contracts?.frozen === true, 'GRANULARITY_GATE', 'Input and output contracts must be frozen');
      text(spec.contracts?.input, 'contracts.input'); text(spec.contracts?.output, 'contracts.output');
      requireThat(Array.isArray(spec.selfTests) && spec.selfTests.length > 0 && spec.selfTests.every(value => typeof value === 'string' && value.trim()), 'GRANULARITY_GATE', 'Necessary author self-tests must be named');
      text(spec.integrationOwner, 'integrationOwner');
      requireThat(Array.isArray(spec.seams) && spec.seams.length > 0, 'GRANULARITY_GATE', 'Explicit seam assertions or an explained no-seam entry are required');
      requireThat(!/^(?:完成|开发|实现|测试)?\s*(?:整个|全部|所有|全量|entire|all\s+(?:client|tests|modules))/i.test(task.objective.trim()), 'GRANULARITY_GATE', 'Broad objectives must be decomposed before dispatch');
    }
    requireThat(spec.scope && typeof spec.scope === 'object', 'GRANULARITY_GATE', 'Explicit read/write/forbidden scope is required');
    task.scope = { read: this._scope(spec.scope.read ?? [], 'scope.read'), write: this._scope(spec.scope.write ?? [], 'scope.write', { writable: true }), forbid: this._scope(spec.scope.forbid ?? [], 'scope.forbid') };
    task.resources = ids(spec.resources ?? [], 'resources');
    text(spec.baseline, 'baseline');
    if (spec.parentId) identifier(spec.parentId, 'parentId');
    requireThat(!task.dependencies.includes(task.id) && task.parentId !== task.id, 'DEPENDENCY_CYCLE', 'Task cannot depend on itself');
    if (kind === 'aggregate') {
      text(spec.integrationOwner, 'integrationOwner');
      requireThat(spec.coverage && task.ac.every(ac => Array.isArray(spec.coverage[ac]) && spec.coverage[ac].length > 0), 'AC_COVERAGE', 'Parent ACs need explicit child assertion coverage');
      requireThat(Array.isArray(spec.seams) && spec.seams.length > 0, 'AC_COVERAGE', 'Parent needs seam assertion IDs');
    }
    return task;
  }
  registerTask(spec) {
    const task = this.prepareTask(spec);
    return this.store.transaction(state => {
      if (Object.hasOwn(state.tasks, task.id)) {
        requireThat(digest(state.tasks[task.id].contract) === digest(task), 'TASK_IMMUTABLE', 'Registered task contracts cannot change; create a replacement task');
        return state.tasks[task.id];
      }
      for (const dependency of task.dependencies) getOwn(state.tasks, dependency, 'dependency');
      if (task.parentId) requireThat(getOwn(state.tasks, task.parentId, 'parent task').kind === 'aggregate', 'INVALID_PARENT', 'Parent must be an aggregate task');
      const record = { ...task, contract: clone(task), status: 'pending', createdAt: this.clock(), attemptIds: [] };
      state.tasks[task.id] = record;
      event(state, 'task.registered', { taskId: task.id, kind:task.kind }, this.clock());
      return record;
    });
  }
  _pin(release, roleId, { validationOnly = false } = {}) {
    requireThat(release && release.roleId === roleId && (release.verified === true || validationOnly) && release.disabled !== true && /^[a-f0-9]{64}$/.test(release.hash), 'RELEASE_REQUIRED', 'An enabled verified immutable role release must be pinned');
    const data = { roleId: release.roleId, version: release.version, parentHash: release.parentHash, files: release.files };
    requireThat(digest(data) === release.hash, 'PACKAGE_TAMPERED', 'Pinned release hash does not match its content');
    return clone(release);
  }
  _fastTrackAllowed(task, roleId) {
    if (task.deliveryMode !== 'fast' || task.riskLevel !== 'low' || !fastTrackRoles.has(roleId) || task.resources.length) return false;
    const material = [task.objective, task.deliverable, task.contracts?.input, task.contracts?.output,
      ...(task.acDescriptions ? Object.values(task.acDescriptions) : []), ...(task.selfTests ?? []), ...(task.seams ?? []),
      ...(task.scope?.read ?? []), ...(task.scope?.write ?? [])].join('\n');
    const exactSmallWriteSet = task.scope.write.length > 0 && task.scope.write.length <= 4 && task.scope.write.every(scope => {
      if (scope.endsWith('/')) return false;
      const absolute = safePath(this.workspace, scope, { allowRoot: false });
      return !fs.existsSync(absolute) || fs.statSync(absolute).isFile();
    });
    return exactSmallWriteSet && !fastTrackRisk.test(material);
  }
  _fastTrackEvidence(state, task, attempt) {
    if (attempt.acceptanceStatus !== 'pending' || (attempt.acceptanceHistory?.length ?? 0) > 0) return false;
    if (!this._fastTrackAllowed(task, attempt.roleId) || attempt.runStatus !== 'completed' || attempt.actorStopped !== true || attempt.resourcesHeld || attempt.handoffRequired) return false;
    if (attempt.reportStatus !== 'received' || !attempt.report || attempt.report.tests.length === 0 || attempt.report.unfinished.length || attempt.report.deviations.length) return false;
    if (this._pendingChecks(attempt).length) return false;
    const runs = Object.values(state.projectTestRuns ?? {}).filter(run => run.attemptId === attempt.id);
    if (!runs.length || !runs.some(run => testCheckId(run.checkId) && run.status === 'exited' && run.code === 0 && run.passed === true && !run.termination?.aborted && !run.termination?.timedOut && !run.termination?.signal)) return false;
    if (runs.some(run => run.status !== 'exited' || run.passed !== true)) return false;
    try { this._assertFreshArtifacts(task, attempt); } catch { return false; }
    return true;
  }
  _fastTrackWaitingForTest(state, task, attempt) {
    if (attempt.acceptanceStatus !== 'pending' || (attempt.acceptanceHistory?.length ?? 0) > 0) return false;
    if (!this._fastTrackAllowed(task, attempt.roleId) || attempt.runStatus !== 'completed' || attempt.actorStopped !== true || attempt.resourcesHeld || attempt.handoffRequired) return false;
    if (attempt.reportStatus !== 'received' || !attempt.report || attempt.report.tests.length === 0 || attempt.report.unfinished.length || attempt.report.deviations.length) return false;
    return Object.values(state.projectTestRuns ?? {}).some(run => run.attemptId === attempt.id && run.status === 'running');
  }
  _promoteFastTrack(state, task, attempt) {
    if (!this._fastTrackEvidence(state, task, attempt)) {
      attempt.integrationReady = false;
      delete attempt.fastTrackRevision;
      delete attempt.fastTrackEvidenceIds;
      return false;
    }
    task.status = 'integration_ready';
    attempt.integrationReady = true;
    attempt.fastTrackRevision = attempt.evidenceRevision;
    attempt.fastTrackEvidenceIds = Object.values(state.projectTestRuns ?? {}).filter(run => run.attemptId === attempt.id && testCheckId(run.checkId) && run.status === 'exited' && run.code === 0 && run.passed === true).map(run => run.id);
    for (const item of Object.values(state.queue ?? {})) if (item.attemptId === attempt.id && ['pending', 'retry_wait'].includes(item.status)) {
      item.status = 'skipped'; item.skippedReason = 'host-verified-fast-integration'; item.completedAt = this.clock();
    }
    event(state, 'attempt.integration_ready', { taskId: task.id, attemptId: attempt.id, evidenceIds: attempt.fastTrackEvidenceIds }, this.clock());
    return true;
  }
  _skipPendingEvaluations(state, attempt, reason) {
    for (const item of Object.values(state.queue ?? {})) if (item.attemptId === attempt.id && ['pending', 'retry_wait'].includes(item.status)) {
      item.status = 'skipped'; item.skippedReason = reason; item.completedAt = this.clock();
    }
  }
  _pendingChecks(attempt) { return Object.values(attempt.checkRuns ?? {}).filter(check => check.status !== 'stopped' || check.stopped !== true); }
  _refreshLeases(attempt) {
    attempt.resourcesHeld = !terminal.has(attempt.runStatus) || attempt.sourceWritesHeld || attempt.checkWritesHeld || attempt.namedResourcesHeld;
    attempt.resourceStatus = !attempt.resourcesHeld ? 'released' : terminal.has(attempt.runStatus) || this._pendingChecks(attempt).length ? 'quarantined' : 'held';
  }
  _heldWriteDomains(attempt) {
    return [...(attempt.sourceWritesHeld ? attempt.writeDomains : []), ...(attempt.checkWritesHeld ? attempt.checkWriteDomains ?? [] : [])];
  }
  _synchronizeChecks(attempt) {
    // Legacy records cannot explain why a terminal lease was retained. Keep
    // their domains until an explicit trusted handoff instead of guessing.
    if (attempt.sourceWritesHeld === undefined) {
      attempt.sourceWritesHeld = attempt.resourcesHeld === true;
      attempt.checkWritesHeld = attempt.resourcesHeld === true && (attempt.checkWriteDomains?.length ?? 0) > 0;
      attempt.namedResourcesHeld = attempt.resourcesHeld === true && attempt.resources.length > 0;
      attempt.handoffRequired = terminal.has(attempt.runStatus) && attempt.resourcesHeld === true;
    }
    // Old PGID checks could claim a stopped tree without controlled proof. Keep
    // their original evidence, but treat that stop as unknown even after release.
    for (const item of attempt.evidence ?? []) {
      const value = item.value;
      if (value?.kind !== 'check' || (value.checkId && Object.hasOwn(attempt.checkRuns ?? {}, value.checkId))) continue;
      const identity = value.containment;
      const controlled = identity?.backend === 'darwin-seatbelt-single-process-v1' &&
        identity.supervisor === 'python3-isolated-waitpid-v1' && identity.descendants === 'creation-denied' &&
        identity.externalServices === 'mach-lookup-and-network-denied' &&
        typeof identity.policyHash === 'string' && /^[a-f0-9]{64}$/.test(identity.policyHash) &&
        typeof identity.supervisorHash === 'string' && /^[a-f0-9]{64}$/.test(identity.supervisorHash);
      const proved = value.descendantsStopped === true &&
        ((value.stopProof === 'not-started' && (identity?.backend === 'not-started' || controlled)) ||
         (value.stopProof === 'supervisor-waitpid' && controlled));
      if (proved) continue;
      const id = `legacy-check-${item.hash ?? digest(value)}`;
      attempt.checkRuns ??= {};
      attempt.checkRuns[id] ??= { id, commandId: value.id ?? 'legacy-check', containment: { backend: 'legacy-unconfirmed' }, writableRoots: [], status: value.descendantsStopped === false ? 'cleanup_failed' : 'unknown', stopped: false, evidence: [clone(value)], startedAt: item.at ?? this.clock(), endedAt: item.at ?? this.clock() };
    }
    // Repair both newly imported and previously migrated legacy leases. Their
    // source write scope does not describe shared build/cache writes. Retain
    // recoverable check roots, otherwise quarantine the entire workspace.
    for (const check of Object.values(attempt.checkRuns ?? {})) {
      if (check.containment?.backend !== 'legacy-unconfirmed') continue;
      const roots = check.writableRoots?.length ? check.writableRoots : (check.evidence ?? []).flatMap(item => item.writableRoots ?? []);
      let domains = [this.workspace];
      if (Array.isArray(roots) && roots.length) {
        try { domains = [...new Set(roots.map(root => safePath(this.workspace, root)))]; }
        catch { /* Unrecoverable historical roots must never erase protection. */ }
      }
      check.writableRoots = domains;
      attempt.checkWriteDomains = [...new Set([...(attempt.checkWriteDomains ?? []), ...domains])];
    }
    if (this._pendingChecks(attempt).length) {
      attempt.sourceWritesHeld = true;
      attempt.checkWritesHeld = true;
      attempt.namedResourcesHeld = attempt.resources.length > 0;
      if (terminal.has(attempt.runStatus)) attempt.handoffRequired = true;
      this._refreshLeases(attempt);
    }
  }
  _active(state) { return Object.values(state.attempts).filter(item => item.resourcesHeld); }
  beginCheck(attemptId, { id, commandId, containment, writableRoots = [] } = {}) {
    identifier(id, 'check.id'); identifier(commandId, 'check.commandId');
    requireThat(containment && typeof containment === 'object' && !Array.isArray(containment), 'CHECK_CONTAINMENT_REQUIRED', 'Host check containment identity is required');
    requireThat(Array.isArray(writableRoots), 'CHECK_WRITE_ROOTS', 'Check writable roots must be an explicit list');
    const domains = [...new Set(writableRoots.map(root => {
      const absolute = safePath(this.workspace, root, { allowRoot: false });
      requireThat(!overlaps(absolute, this.stateDir), 'PROTECTED_PATH', 'Check writes cannot include controller state');
      return absolute;
    }))];
    return this.store.transaction(state => {
      requireThat(!state.setupMigration, 'SETUP_UPGRADE_PENDING', 'Project configuration upgrade must finish before starting a check');
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      this._synchronizeChecks(attempt);
      requireThat(['registered', 'running'].includes(attempt.runStatus) && attempt.resourcesHeld === true, 'WRITE_LEASE_MISSING', 'Host checks require the live attempt resource lease');
      requireThat(!Object.hasOwn(attempt.checkRuns ?? {}, id), 'CHECK_EXISTS', 'A check identity cannot be launched twice');
      requireThat(this._pendingChecks(attempt).length === 0, 'CHECK_ACTIVE', 'An earlier check still requires confirmed cleanup');
      for (const owner of this._active(state)) {
        if (owner.id === attemptId) continue;
        const held = this._heldWriteDomains(owner);
        requireThat(!domains.some(domain => held.some(other => overlaps(domain, other))), 'WRITE_CONFLICT', 'Another attempt holds an overlapping check write domain', { owner: owner.id });
      }
      const check = { id, commandId, containment: clone(containment), writableRoots: domains, status: 'running', stopped: false, evidence: [], startedAt: this.clock(), endedAt: null };
      attempt.checkRuns ??= {}; attempt.checkRuns[id] = check;
      attempt.checkWriteDomains = [...new Set([...(attempt.checkWriteDomains ?? []), ...domains])];
      attempt.checkWritesHeld = true;
      this._synchronizeChecks(attempt);
      event(state, 'attempt.check_started', { attemptId, checkId: id, commandId }, this.clock());
      return check;
    });
  }
  endCheck(attemptId, checkId, { stopped, evidence } = {}) {
    requireThat(typeof stopped === 'boolean' && Array.isArray(evidence) && evidence.length > 0, 'CHECK_STOP_EVIDENCE_REQUIRED', 'Host check completion needs an explicit stopped observation and nonempty evidence');
    evidence = evidence.map(redactObservation);
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      this._synchronizeChecks(attempt);
      const check = getOwn(attempt.checkRuns ?? {}, checkId, 'check');
      requireThat(check.status !== 'stopped' || stopped === true, 'CHECK_TERMINAL', 'Confirmed check cleanup cannot be rewritten as running');
      for (const observation of evidence) if (!check.evidence.some(prior => digest(prior) === digest(observation))) check.evidence.push(clone(observation));
      check.status = stopped ? 'stopped' : 'cleanup_failed'; check.stopped = stopped; check.endedAt = this.clock();
      this._synchronizeChecks(attempt);
      if (!this._pendingChecks(attempt).length && !terminal.has(attempt.runStatus)) attempt.resourceStatus = 'held';
      // Ending a native check never releases a terminal attempt. The Host must
      // separately establish actor stop and resource readiness for handoff.
      event(state, 'attempt.check_ended', { attemptId, checkId, stopped }, this.clock());
      return check;
    });
  }
  createAttempt(taskId, spec) { return this._createAttempt(taskId, spec, false); }
  createValidationAttempt(taskId, spec) { return this._createAttempt(taskId, { ...spec, release: spec.candidate ?? spec.release }, true); }
  _createAttempt(taskId, spec, validationOnly) {
    identifier(taskId, 'taskId'); identifier(spec.actorId, 'actorId'); identifier(spec.roleId, 'roleId');
    text(spec.parentSessionId, 'parentSessionId');
    const pin = this._pin(spec.release, spec.roleId, { validationOnly });
    if (validationOnly) {
      const binding = spec.validationBinding;
      requireThat(this.validationWorkspace === true && /\/\.dsh\/android-team\/comparisons\/[^/]+\/candidate$/.test(this.workspace), 'VALIDATION_ISOLATION', 'Validation needs an explicitly configured dedicated comparison workspace');
      requireThat(binding && binding.isolatedWorkspace === this.workspace && binding.candidateHash === pin.hash && binding.parentHash === pin.parentHash, 'VALIDATION_BINDING', 'Validation workspace and exact package/parent hashes must match');
      for (const key of ['policyHash', 'inputHash', 'assertionsHash']) requireThat(/^[a-f0-9]{64}$/.test(binding[key]), 'VALIDATION_BINDING', `Validation ${key} must be a SHA-256 hash`);
      identifier(binding.caseId, 'validation.caseId');
      requireThat(typeof this.validationAuthorizer === 'function' && this.validationAuthorizer({ release: clone(pin), binding: clone(binding), actorId: spec.actorId, workspace: this.workspace, taskId }) === true, 'VALIDATION_AUTHORIZATION', 'Trusted comparison preparation must authenticate the workspace, actor and frozen manifest');
    }
    requireThat(spec.route && typeof spec.route.provider === 'string' && typeof spec.route.model === 'string', 'ROUTE_REQUIRED', 'Actual authorized provider/model route must be frozen');
    if (this.allowedRoutes) requireThat(this.allowedRoutes.some(route => route.provider === spec.route.provider && route.model === spec.route.model), 'ROUTE_UNAUTHORIZED', 'Route is not in the authorized set');
    return this.store.transaction(state => {
      requireThat(!state.setupMigration, 'SETUP_UPGRADE_PENDING', 'Project configuration upgrade must finish before starting an attempt');
      const task = getOwn(state.tasks, taskId, 'task');
      if (task.dispatchRoleId) requireThat(task.dispatchRoleId === spec.roleId, 'TASK_ROLE_MISMATCH', 'Attempt role must match the role frozen into the registered task');
      requireThat(task.kind !== 'aggregate', 'AGGREGATE_EXECUTION', 'Aggregate tasks summarize evidence and are not executable attempts');
      requireThat(!validationOnly || task.meta === true, 'VALIDATION_META_REQUIRED', 'Unverified candidate execution is permitted only for explicit meta tasks');
      requireThat(task.status !== 'passed', 'TASK_ACCEPTED', 'Task is already accepted');
      requireThat(task.status !== 'awaiting_self_test', 'TASK_SELF_TEST_PENDING', 'The Host project test must finish before this task can be retried');
      for (const dep of task.dependencies) {
        const dependency = getOwn(state.tasks, dep, 'dependency');
        const accepted = dependency.status === 'passed';
        const priorAttempt = dependency.attemptIds.length ? state.attempts[dependency.attemptIds.at(-1)] : null;
        const readyForIntegration = task.dependencyMode === 'integration' && task.deliveryMode === 'fast' && task.riskLevel === 'low' && dependency.status === 'integration_ready' && priorAttempt?.integrationReady === true && this._fastTrackEvidence(state, dependency, priorAttempt);
        requireThat(accepted || readyForIntegration, 'DEPENDENCY_PENDING', 'A dependency has not independently passed or been explicitly released for fast integration', { dependency: dep });
      }
      if (task.status === 'integration_ready') requireThat(false, 'TASK_INTEGRATION_READY', 'This task is awaiting independent acceptance; do not rerun it as a new attempt');
      if (task.deliveryMode === 'fast') requireThat(task.dispatchRoleId === spec.roleId && this._fastTrackAllowed(task, spec.roleId), 'FAST_TRACK_POLICY', 'This role or task content is not eligible for low-risk fast delivery; use strict mode');
      if (task.parentId) requireThat(state.tasks[task.parentId].status !== 'passed', 'TASK_ACCEPTED', 'Parent is already accepted');
      const active = this._active(state);
      requireThat(!Object.values(state.attempts).some(item => item.taskId === taskId && !terminal.has(item.runStatus)), 'TASK_BUSY', 'A task can have only one active execution attempt');
      requireThat(active.filter(item => !terminal.has(item.runStatus)).length < this.maxActive, 'CONCURRENCY_LIMIT', 'Active attempt limit reached');
      requireThat(!active.some(item => item.actorId === spec.actorId && !terminal.has(item.runStatus)), 'ACTOR_BUSY', 'An actor can execute only one work package at a time');
      const domains = task.scope.write.map(scope => safePath(this.workspace, scope, { allowRoot: false }));
      for (const owner of active) {
        requireThat(!domains.some(domain => this._heldWriteDomains(owner).some(held => overlaps(domain, held))), 'WRITE_CONFLICT', 'Another attempt holds an overlapping write domain', { owner: owner.id });
        requireThat(!owner.namedResourcesHeld || !task.resources.some(resource => owner.resources.includes(resource)), 'RESOURCE_CONFLICT', 'Another attempt holds a required resource', { owner: owner.id });
      }
      const id = spec.id ?? spec.attemptId ?? crypto.randomUUID(); identifier(id, 'attemptId');
      requireThat(!Object.hasOwn(state.attempts, id), 'ATTEMPT_EXISTS', 'Attempt IDs are immutable');
      if (spec.bugId) {
        const bug = getOwn(state.bugs, spec.bugId, 'bug');
        requireThat(spec.fixAttemptId && bug.fixes.some(fix => fix.id === spec.fixAttemptId && ['in_progress', 'awaiting_validation'].includes(fix.status)), 'BUG_FIX_REQUIRED', 'A task slice must link to the persistent active fix attempt');
      }
      const attempt = { ...clone(spec), id, attemptId: id, taskId, roleId: spec.roleId, actorId: spec.actorId, parentSessionId: spec.parentSessionId, riskLevel: task.riskLevel, deliveryMode: task.deliveryMode, dependencyMode: task.dependencyMode, integrationReady: false, release: pin, route: clone(spec.route), meta: task.meta || spec.meta === true, validationOnly, validationStatus: validationOnly ? 'unverified' : 'verified', runStatus: 'registered', reportStatus: 'missing', acceptanceStatus: 'pending', acceptance: null, report: null, evidence: [], evidenceRevision: 0, resources: clone(task.resources), writeDomains: domains, writeSnapshot: this._snapshotWriteDomain(task), resourcesHeld: true, resourceStatus: 'held', createdAt: this.clock(), messageBoundaries: [] };
      Object.assign(attempt, { sourceWritesHeld: true, checkWritesHeld: false, namedResourcesHeld: task.resources.length > 0, handoffRequired: false, verificationTargets: {} });
      for (const targetId of ids(task.evidenceAttempts ?? [], 'evidenceAttempts')) {
        const target = getOwn(state.attempts, targetId, 'verification target');
        requireThat(target.parentSessionId === attempt.parentSessionId, 'VERIFIER_BINDING', 'Verification targets must belong to the same lead');
        attempt.verificationTargets[targetId] = this._verificationTarget(state, target);
      }
      state.attempts[id] = attempt; task.attemptIds.push(id); task.status = 'running';
      event(state, 'attempt.registered', { taskId, attemptId: id, releaseHash: pin.hash }, this.clock());
      return attempt;
    });
  }
  registerAttempt(spec) {
    const taskId = spec.task ? this.registerTask(spec.task).id : spec.taskId;
    return this.createAttempt(taskId, spec);
  }
  bindRun(attemptId, binding) {
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      requireThat(['registered', 'running'].includes(attempt.runStatus), 'ATTEMPT_TERMINAL', 'Cannot bind a terminal attempt');
      identifier(binding.childSessionId, 'childSessionId');
      requireThat(!attempt.childSessionId || attempt.childSessionId === binding.childSessionId, 'CHILD_IMMUTABLE', 'Attempt child identity is immutable');
      requireThat(!Object.values(state.attempts).some(other => other.id !== attemptId && other.childSessionId === binding.childSessionId && !terminal.has(other.runStatus)), 'CHILD_BUSY', 'Child session is already executing another attempt');
      requireThat(Number.isSafeInteger(binding.startSeq ?? 0) && (binding.startSeq ?? 0) >= 0, 'EVENT_BOUNDARY', 'startSeq must be a nonnegative integer');
      requireThat(!attempt.childSessionId || binding.startSeq === undefined || attempt.startSeq === binding.startSeq, 'EVENT_BOUNDARY', 'Initial event boundary is frozen');
      Object.assign(attempt, clone(binding));
      attempt.startSeq ??= 0;
      attempt.runStatus = 'running';
      if (binding.messageId) attempt.messageBoundaries.push({ messageId: binding.messageId, startSeq: binding.startSeq ?? attempt.startSeq, at: this.clock() });
      event(state, 'attempt.bound', { attemptId, childSessionId: attempt.childSessionId }, this.clock());
      return attempt;
    });
  }
  bindChild(attemptId, binding) { return this.bindRun(attemptId, binding); }
  continueAttempt(attemptId, { messageId, startSeq }) {
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      requireThat(!terminal.has(attempt.runStatus), 'ATTEMPT_TERMINAL', 'A terminal execution needs a new attempt, retaining its BUG fix ID');
      requireThat(this._pendingChecks(attempt).length === 0, 'CHECK_CLEANUP_REQUIRED', 'Execution continuation waits for confirmed check cleanup');
      text(messageId, 'messageId');
      requireThat(Number.isSafeInteger(startSeq) && startSeq >= (attempt.startSeq ?? 0), 'EVENT_BOUNDARY', 'Continuation boundary is invalid');
      attempt.messageBoundaries.push({ messageId, startSeq, at: this.clock() });
      return attempt;
    });
  }
  assertWrite(attemptId, input) {
    return this.store.read(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      const task = state.tasks[attempt.taskId];
      const absolute = safePath(this.workspace, input, { allowRoot: false });
      requireThat(attempt.resourcesHeld && attempt.sourceWritesHeld && ['registered', 'running'].includes(attempt.runStatus), 'WRITE_LEASE_MISSING', 'Attempt no longer has a live write lease');
      requireThat(this._pendingChecks(attempt).length === 0, 'CHECK_CLEANUP_REQUIRED', 'Workspace writes wait for confirmed native check cleanup');
      requireThat(!inside(this.stateDir, absolute) && !inside(absolute, this.stateDir), 'PROTECTED_PATH', 'Controller state is protected');
      requireThat(this._matches(input, task.scope.write) && !this._matches(input, task.scope.forbid), 'WRITE_SCOPE', 'Path is outside the exact write domain or explicitly forbidden');
      return absolute;
    });
  }
  assertRead(attemptId, input) {
    return this.store.read(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      const task = state.tasks[attempt.taskId];
      requireThat(this._matches(input, [...task.scope.read, ...task.scope.write]) && !this._matches(input, task.scope.forbid), 'READ_SCOPE', 'Path is outside the read domain');
      return safePath(this.workspace, input);
    });
  }
  _enqueue(state, attempt) {
    if (attempt.meta || !terminal.has(attempt.runStatus)) return null;
    const task = state.tasks[attempt.taskId];
    if (attempt.integrationReady === true && attempt.acceptanceStatus === 'passed') return null;
    if (task.status === 'awaiting_self_test' && this._fastTrackWaitingForTest(state, task, attempt)) return null;
    if (attempt.integrationReady === true && !(attempt.acceptanceHistory?.length) && this._fastTrackEvidence(state, task, attempt)) return null;
    if (attempt.fastTrackRevision === attempt.evidenceRevision && this._fastTrackEvidence(state, state.tasks[attempt.taskId], attempt)) return null;
    const key = digest([attempt.taskId, attempt.id, this.policyVersion, attempt.evidenceRevision]);
    if (Object.hasOwn(state.queue,key)) return state.queue[key];
    return enqueueEvaluation(state, { taskId: attempt.taskId, attemptId: attempt.id, parentSessionId: attempt.parentSessionId, evidenceRevision: attempt.evidenceRevision, runStatus: attempt.runStatus, reportStatus: attempt.reportStatus, acceptanceStatus: attempt.acceptanceStatus,
      ...freezeEvaluationInput(attempt, state.tasks[attempt.taskId]) }, { policyVersion: this.policyVersion, now: this.clock() });
  }
  evaluationInput(key) { return this.store.read(state => readEvaluationInput(state, key)); }
  finishRun(attemptId, { status = 'completed', endSeq, error, resourcesSafe = false, actorStopped = true } = {}) {
    requireThat(terminal.has(status), 'RUN_STATUS', 'A terminal run status is required');
    requireThat(typeof actorStopped === 'boolean', 'STOP_CONFIRMATION_REQUIRED', 'Host actor stop observation must be explicit boolean');
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      this._synchronizeChecks(attempt);
      const retainUnconfirmedActor = () => {
        attempt.actorStopped = false;
        attempt.sourceWritesHeld = true;
        attempt.checkWritesHeld = attempt.checkWritesHeld || (attempt.checkWriteDomains?.length ?? 0) > 0 || this._pendingChecks(attempt).length > 0;
        attempt.namedResourcesHeld = attempt.resources.length > 0;
        attempt.handoffRequired = true;
        this._refreshLeases(attempt);
      };
      if (terminal.has(attempt.runStatus)) {
        requireThat(attempt.runStatus === status && (endSeq === undefined || attempt.endSeq === endSeq), 'TERMINAL_IMMUTABLE', 'Duplicate completion cannot rewrite the prior execution outcome');
        // A late unknown-stop result may tighten protection, but duplicate
        // completion never replaces the separately evidenced trusted handoff.
        if (!actorStopped) retainUnconfirmedActor();
        this._enqueue(state, attempt); return attempt;
      }
      if (endSeq !== undefined) requireThat(Number.isSafeInteger(endSeq) && endSeq >= (attempt.startSeq ?? 0), 'EVENT_BOUNDARY', 'endSeq must include the registered start boundary');
      attempt.runStatus = status; attempt.endSeq = endSeq ?? null; attempt.endedAt = this.clock(); attempt.error = error ? redactText(String(error)) : null;
      attempt.actorStopped = actorStopped;
      attempt.reportStatus = attempt.report ? 'received' : 'missing';
      // A DSH turn ending is not proof its native check stopped. Unconfirmed
      // checks retain all file/cache/resource domains, including empty-resource
      // tasks, and resourcesSafe cannot override that independent stop barrier.
      if (this._pendingChecks(attempt).length) attempt.handoffRequired = true;
      if (!actorStopped) retainUnconfirmedActor();
      if (!attempt.handoffRequired) {
        attempt.sourceWritesHeld = false;
        attempt.checkWritesHeld = false;
        attempt.namedResourcesHeld = attempt.resources.length > 0 && !resourcesSafe;
      }
      this._refreshLeases(attempt);
      const task = state.tasks[attempt.taskId];
      if (!['passed', 'failed'].includes(task.status) && !this._promoteFastTrack(state, task, attempt)) {
        task.status = this._fastTrackWaitingForTest(state, task, attempt) ? 'awaiting_self_test' : 'awaiting_acceptance';
        if (task.status === 'awaiting_self_test') this._skipPendingEvaluations(state, attempt, 'awaiting-host-project-test');
      }
      if (task.status !== 'awaiting_self_test') this._enqueue(state, attempt);
      event(state, 'attempt.finished', { attemptId, status, reportStatus: attempt.reportStatus }, this.clock());
      return attempt;
    });
  }
  complete(attemptId, result = {}) {
    if (result.report) this.submitReport(attemptId, result.report);
    return this.finishRun(attemptId, result);
  }
  submitReport(attemptId, report) {
    requireThat(report && typeof report === 'object' && !Array.isArray(report), 'INVALID_REPORT', 'A structured work report is required');
    requireThat(Array.isArray(report.changedPaths ?? report.changes) && Array.isArray(report.tests) && Array.isArray(report.evidence) && Array.isArray(report.unfinished) && Array.isArray(report.deviations), 'INVALID_REPORT', 'Report requires changedPaths, tests, evidence, unfinished and deviations lists');
    report = redactReport(report);
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      const task = state.tasks[attempt.taskId];
      if (attempt.report) {
        requireThat(digest(attempt.report) === digest(report), 'REPORT_IMMUTABLE', 'Append new evidence instead of rewriting the work report'); return attempt;
      }
      const changed = new Set();
      for (const change of report.changedPaths ?? report.changes) {
        const { key } = this._reportedChange(task, attempt, change);
        requireThat(!changed.has(key), 'INVALID_REPORT', 'Changed paths must be distinct');
        changed.add(key);
      }
      attempt.report = clone(report); attempt.reportStatus = 'received'; attempt.evidenceRevision += 1;
      if (terminal.has(attempt.runStatus) && !['passed', 'failed'].includes(task.status) && !this._promoteFastTrack(state, task, attempt)) {
        task.status = this._fastTrackWaitingForTest(state, task, attempt) ? 'awaiting_self_test' : 'awaiting_acceptance';
        if (task.status === 'awaiting_self_test') this._skipPendingEvaluations(state, attempt, 'awaiting-host-project-test');
      }
      if (task.status !== 'awaiting_self_test') this._enqueue(state, attempt);
      event(state, 'attempt.reported', { attemptId, evidenceRevision: attempt.evidenceRevision }, this.clock());
      return attempt;
    });
  }
  appendEvidence(attemptId, evidence) {
    requireThat(evidence && typeof evidence === 'object', 'INVALID_EVIDENCE', 'Structured evidence is required');
    evidence = redactObservation(evidence);
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      const hash = digest(evidence);
      if (attempt.evidence.some(item => item.hash === hash)) return attempt;
      attempt.evidence.push({ revision: ++attempt.evidenceRevision, hash, value: clone(evidence), at: this.clock() });
      this._synchronizeChecks(attempt);
      const task = state.tasks[attempt.taskId];
      if (task.status === 'awaiting_self_test') {
        task.status = this._promoteFastTrack(state, task, attempt) ? 'integration_ready' : this._fastTrackWaitingForTest(state, task, attempt) ? 'awaiting_self_test' : 'awaiting_acceptance';
        if (task.status === 'awaiting_self_test') this._skipPendingEvaluations(state, attempt, 'awaiting-host-project-test');
      }
      else if (task.status === 'integration_ready') { attempt.integrationReady = false; delete attempt.fastTrackRevision; delete attempt.fastTrackEvidenceIds; task.status = 'awaiting_acceptance'; }
      if (task.status !== 'awaiting_self_test') this._enqueue(state, attempt);
      event(state, 'attempt.evidence_added', { attemptId, evidenceRevision: attempt.evidenceRevision }, this.clock());
      return attempt;
    });
  }
  _verificationTarget(state, attempt) {
    return { inputHash: digest({ attemptId: attempt.id, runStatus: attempt.runStatus, endSeq: attempt.endSeq ?? null,
      releaseHash: attempt.release.hash, report: attempt.report, evidence: attempt.evidence.map(item => item.hash) }),
    artifactHash: digest(this._snapshotWriteDomain(state.tasks[attempt.taskId])), acceptanceHash: attempt.acceptance?.decisionHash ?? null };
  }
  acceptFromVerifier(attemptId, { verifierAttemptId, parentSessionId, allowedVerifierRoleIds } = {}) {
    identifier(verifierAttemptId, 'verifierAttemptId');
    text(parentSessionId, 'parentSessionId');
    requireThat(Array.isArray(allowedVerifierRoleIds) && allowedVerifierRoleIds.length > 0, 'VERIFIER_ROLE', 'Host must provide its trusted verification role allowlist');
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      const verifier = getOwn(state.attempts, verifierAttemptId, 'verification attempt');
      const task = state.tasks[verifier.taskId];
      requireThat(attempt.parentSessionId === parentSessionId && verifier.parentSessionId === parentSessionId, 'VERIFIER_BINDING', 'Target and verification must belong to this lead');
      requireThat(allowedVerifierRoleIds.includes(verifier.roleId), 'VERIFIER_ROLE', 'Only a trusted independent verification role may accept work');
      const authors = [attempt.actorId, attempt.childSessionId].filter(Boolean);
      requireThat(verifier.id !== attempt.id && ![verifier.actorId, verifier.childSessionId].filter(Boolean).some(id => authors.includes(id)), 'SELF_ACCEPTANCE', 'The target author cannot verify its own work');
      requireThat(task.attemptIds.at(-1) === verifier.id, 'STALE_VERIFIER', 'Only the latest verification attempt can accept work');
      requireThat((task.evidenceAttempts ?? []).includes(attemptId) && Object.hasOwn(verifier.verificationTargets ?? {}, attemptId), 'VERIFIER_BINDING', 'A frozen verification target is required');
      const binding = verifier.verificationTargets[attemptId], current = this._verificationTarget(state, attempt);
      requireThat(binding.inputHash === current.inputHash && binding.artifactHash === current.artifactHash, 'VERIFIER_STALE', 'Target evidence or artifacts changed after verification was dispatched');
      this._synchronizeChecks(verifier);
      requireThat(verifier.runStatus === 'completed' && verifier.reportStatus === 'received' && verifier.report, 'VERIFIER_INCOMPLETE', 'Independent verification must complete and submit its report');
      requireThat(verifier.actorStopped !== false, 'STOP_CONFIRMATION_REQUIRED', 'Independent verifier actor stop must be confirmed');
      requireThat(this._pendingChecks(verifier).length === 0, 'CHECK_CLEANUP_REQUIRED', 'Independent verifier checks must have confirmed cleanup');
      for (const field of ['tests', 'evidence', 'unfinished', 'deviations']) requireThat(Array.isArray(verifier.report[field]), 'VERIFIER_INCOMPLETE', 'Independent verification report is incomplete');
      requireThat(verifier.report.unfinished.length === 0 && verifier.report.evidence.length > 0, 'VERIFIER_INCOMPLETE', 'Independent verification needs complete work and observed evidence');
      this._assertFreshArtifacts(task, verifier);
      const decision = verifier.report.acceptance;
      requireThat(decision && typeof decision === 'object' && !Array.isArray(decision), 'VERIFIER_INCOMPLETE', 'Independent verification report needs an acceptance decision');
      return this._setAcceptance(state, attemptId, { status: decision.status, assertions: decision.assertions ?? {},
        actorId: verifier.actorId, evidence: verifier.report.evidence,
        verifierAttemptId, verifierReportHash: digest(verifier.report), verifierEvidenceHash: digest(verifier.evidence.map(item => item.hash)),
        targetBinding: clone(binding), expectedAcceptanceHash: binding.acceptanceHash });
    });
  }
  setAcceptance(attemptId, record) {
    return this.store.transaction(state => this._setAcceptance(state, attemptId, record));
  }
  _setAcceptance(state, attemptId, record) {
    identifier(record.actorId, 'acceptance.actorId');
    requireThat(['passed', 'failed', 'pending', 'blocked'].includes(record.status), 'ACCEPTANCE_STATUS', 'Acceptance status is invalid');
    requireThat(Array.isArray(record.evidence) && (record.status === 'pending' || record.evidence.length > 0), 'EVIDENCE_MISSING', 'Acceptance requires independent evidence');
    record = { ...record, evidence:redactData(record.evidence) };
    const attempt = getOwn(state.attempts, attemptId, 'attempt');
    const task = state.tasks[attempt.taskId];
    requireThat(![attempt.actorId, attempt.childSessionId].includes(record.actorId), 'SELF_ACCEPTANCE', 'An execution actor cannot independently accept its own work');
    requireThat(terminal.has(attempt.runStatus), 'RUN_ACTIVE', 'Acceptance waits for the execution to stop');
    requireThat(task.attemptIds.at(-1) === attempt.id, 'STALE_ATTEMPT', 'Only the latest execution attempt can change task acceptance');
    const assertions = assertionMap(record.assertions ?? {});
    if (record.status === 'passed') {
      requireThat(attempt.actorStopped !== false, 'STOP_CONFIRMATION_REQUIRED', 'Acceptance waits for confirmed actor stop');
      requireThat(this._pendingChecks(attempt).length === 0, 'CHECK_CLEANUP_REQUIRED', 'Acceptance waits for confirmed native check cleanup');
      requireThat(attempt.runStatus === 'completed' && attempt.reportStatus === 'received', 'RESULT_INCOMPLETE', 'A successful run and complete report are required before acceptance');
      requireThat(task.ac.every(ac => assertions?.[ac] === true), 'AC_COVERAGE', 'All frozen AC assertions must independently pass');
      requireThat(attempt.report.unfinished.length === 0, 'RESULT_INCOMPLETE', 'Unfinished work cannot pass acceptance');
      this._assertFreshArtifacts(task, attempt);
    }
    const { expectedEvidenceRevision, expectedAcceptanceHash, at: suppliedAt, decisionHash: suppliedHash, ...decision } = record;
    const accepted = { ...clone(decision), assertions: clone(assertions) };
    const decisionHash = digest({ attemptId, decision: accepted });
    if ((attempt.acceptanceHistory ?? []).some(item => item.decisionHash === decisionHash)) return attempt;
    if (expectedEvidenceRevision !== undefined) requireThat(Number.isSafeInteger(expectedEvidenceRevision) && expectedEvidenceRevision === attempt.evidenceRevision, 'ACCEPTANCE_CAS', 'Target evidence revision changed before acceptance');
    if (expectedAcceptanceHash !== undefined) requireThat(expectedAcceptanceHash === (attempt.acceptance?.decisionHash ?? null), 'ACCEPTANCE_CAS', 'Target acceptance changed after verification was dispatched');
    Object.assign(accepted, { decisionHash, at: this.clock() });
    attempt.acceptanceHistory ??= []; attempt.acceptanceHistory.push(accepted); attempt.acceptance = accepted; attempt.acceptanceStatus = record.status;
    attempt.evidenceRevision += 1;
    task.status = record.status === 'passed' ? 'passed' : record.status === 'failed' ? 'failed' : 'awaiting_acceptance';
    this._enqueue(state, attempt);
    event(state, 'attempt.accepted', { attemptId, status: record.status, actorId: record.actorId }, this.clock());
    return attempt;
  }
  aggregateTask(taskId, integration) {
    return this.store.transaction(state => {
      const task = getOwn(state.tasks, taskId, 'task');
      requireThat(task.kind === 'aggregate', 'NOT_AGGREGATE', 'Only aggregate tasks summarize parent ACs');
      if (integration) {
        identifier(integration.actorId, 'integration.actorId');
        requireThat(Array.isArray(integration.evidence) && integration.evidence.length > 0, 'EVIDENCE_MISSING', 'Seam and integration evidence is required');
        const childActors = Object.values(state.tasks).filter(child => child.parentId === taskId).flatMap(child => child.attemptIds.flatMap(id => [state.attempts[id].actorId, state.attempts[id].childSessionId].filter(Boolean)));
        requireThat(!childActors.includes(integration.actorId), 'SELF_ACCEPTANCE', 'Parent integration acceptance must be independent of its child authors');
        task.integration = clone(integration);
      }
      const coverage = {};
      for (const ac of task.ac) {
        coverage[ac] = task.coverage[ac].every(entry => {
          const child = getOwn(state.tasks, entry.taskId, 'covered child');
          requireThat(child.parentId === taskId, 'AC_COVERAGE', 'Parent coverage must reference its own child task');
          return child.status === 'passed' && child.attemptIds.some(id => state.attempts[id].acceptanceStatus === 'passed' && state.attempts[id].acceptance?.assertions?.[entry.assertionId] === true);
        });
      }
      const seams = assertionMap(task.integration?.assertions ?? {});
      const deps = task.dependencies.every(id => state.tasks[id].status === 'passed');
      task.status = Object.values(coverage).every(Boolean) && task.seams.every(id => seams[id] === true) && deps ? 'passed' : 'pending';
      task.coverageResult = coverage;
      event(state, 'task.aggregated', { taskId, status: task.status, coverage }, this.clock());
      return task;
    });
  }
  releaseResources(attemptId, { actorStopped, resourcesReady, evidence } = {}) {
    requireThat(actorStopped === true && resourcesReady === true && Array.isArray(evidence) && evidence.length > 0, 'SAFE_HANDOFF_REQUIRED', 'Confirm the prior actor stopped and resources are usable, with evidence');
    return this.store.transaction(state => {
      const attempt = getOwn(state.attempts, attemptId, 'attempt');
      this._synchronizeChecks(attempt);
      requireThat(terminal.has(attempt.runStatus), 'RUN_ACTIVE', 'Active execution resources cannot be reassigned');
      requireThat(this._pendingChecks(attempt).length === 0, 'CHECK_CLEANUP_REQUIRED', 'Native check stop must be confirmed separately from actor/resource readiness');
      attempt.sourceWritesHeld = false; attempt.checkWritesHeld = false; attempt.namedResourcesHeld = false; attempt.handoffRequired = false;
      attempt.actorStopped = true;
      this._refreshLeases(attempt); attempt.handoffEvidence = clone(evidence);
      event(state, 'attempt.resources_released', { attemptId }, this.clock());
      return attempt;
    });
  }
  recover({ observations = [] } = {}) {
    this.queue.recover();
    return this.store.transaction(state => {
      for (const item of Object.values(state.queue)) {
        const attempt = state.attempts[item.attemptId];
        if (!attempt) continue;
        requireThat(item.parentSessionId === undefined || item.parentSessionId === attempt.parentSessionId, 'QUEUE_OWNER_MISMATCH', 'Evaluation queue ownership must match its attempt');
        item.parentSessionId = attempt.parentSessionId;
        item.input ??= {};
        item.input.parentSessionId = attempt.parentSessionId;
      }
      for (const observation of observations) {
        const attempt = getOwn(state.attempts, observation.attemptId, 'attempt');
        requireThat(observation.stopped === true && terminal.has(observation.status), 'STOP_CONFIRMATION_REQUIRED', 'Recovery cannot infer stopped execution from elapsed time');
        if (!terminal.has(attempt.runStatus)) {
          attempt.runStatus = observation.status; attempt.endedAt = this.clock(); attempt.endSeq = observation.endSeq ?? null;
          attempt.error = observation.error ?? 'Recovered from confirmed stopped execution';
          attempt.sourceWritesHeld = true; attempt.checkWritesHeld = true; attempt.namedResourcesHeld = attempt.resources.length > 0; attempt.handoffRequired = true;
          this._refreshLeases(attempt);
          state.tasks[attempt.taskId].status = 'awaiting_acceptance';
          event(state, 'attempt.recovered_stopped', { attemptId: attempt.id }, this.clock());
        }
      }
      for (const attempt of Object.values(state.attempts)) {
        this._synchronizeChecks(attempt);
        const task = state.tasks[attempt.taskId];
        if (task?.status === 'awaiting_self_test') {
          if (!this._promoteFastTrack(state, task, attempt) && !this._fastTrackWaitingForTest(state, task, attempt)) task.status = 'awaiting_acceptance';
        }
        this._enqueue(state, attempt);
      }
      return { attempts: Object.values(state.attempts), queue: Object.values(state.queue) };
    });
  }
  verifyResume(attemptId, { verifyRelease, verifyPreset } = {}) {
    const attempt = this.getAttempt(attemptId);
    this._pin(attempt.release, attempt.roleId);
    requireThat(typeof verifyRelease === 'function' && verifyRelease(clone(attempt.release)) === true, 'RESUME_RELEASE_MISSING', 'Cold resume must authenticate the saved immutable package');
    requireThat(typeof verifyPreset === 'function' && verifyPreset(attempt.preset, clone(attempt)) === true, 'RESUME_PRESET_MISSING', 'Cold resume must authenticate the saved versioned preset');
    return attempt;
  }
  registerBug({ id, rootCause, evidence }) {
    identifier(id, 'bugId'); text(rootCause, 'rootCause');
    requireThat(Array.isArray(evidence) && evidence.length > 0, 'EVIDENCE_MISSING', 'Bug needs evidence');
    return this.store.transaction(state => {
      if (Object.hasOwn(state.bugs, id)) {
        requireThat(state.bugs[id].rootCause === rootCause, 'BUG_IDENTITY', 'BUG-ID cannot be reused for a different root cause'); return state.bugs[id];
      }
      state.bugs[id] = { id, rootCause, evidence: clone(evidence), fixes: [], status: 'open', createdAt: this.clock() };
      event(state, 'bug.registered', { bugId: id }, this.clock());
      return state.bugs[id];
    });
  }
  beginFix(bugId, { id = crypto.randomUUID(), kind = 'regular' } = {}) {
    identifier(id, 'fixAttemptId');
    requireThat(['regular', 'architecture'].includes(kind), 'FIX_KIND', 'Environment retries do not create code-fix rounds');
    return this.store.transaction(state => {
      const bug = getOwn(state.bugs, bugId, 'bug');
      const existing = bug.fixes.find(fix => fix.id === id); if (existing) return existing;
      requireThat(!bug.fixes.some(fix => ['in_progress', 'awaiting_validation'].includes(fix.status)), 'FIX_PENDING_VALIDATION', 'Resume the same unfinished or unvalidated fix attempt');
      requireThat(bug.status !== 'resolved', 'BUG_RESOLVED', 'Bug is already resolved');
      const regular = bug.fixes.filter(fix => fix.kind === 'regular' && fix.status === 'failed').length;
      const architecture = bug.fixes.filter(fix => fix.kind === 'architecture' && fix.status === 'failed').length;
      requireThat(kind === 'regular' ? regular < 2 && architecture === 0 : regular === 2 && architecture < 1, 'FIX_LIMIT', 'Maximum two regular fixes, then one architectural intervention, then user escalation');
      const fix = { id, kind, status: 'in_progress', createdAt: this.clock(), submissions: [], validations: [] };
      bug.fixes.push(fix); event(state, 'bug.fix_started', { bugId, fixAttemptId: id, kind }, this.clock());
      return fix;
    });
  }
  submitFix(bugId, fixAttemptId, { actorId, evidence }) {
    identifier(actorId, 'actorId');
    requireThat(Array.isArray(evidence) && evidence.length > 0, 'EVIDENCE_MISSING', 'Actual fix submission evidence is required');
    return this.store.transaction(state => {
      const bug = getOwn(state.bugs, bugId, 'bug'); const fix = bug.fixes.find(item => item.id === fixAttemptId);
      requireThat(fix && ['in_progress', 'awaiting_validation'].includes(fix.status), 'FIX_STATE', 'Fix cannot be submitted in its current state');
      fix.submissions.push({ actorId, evidence: clone(evidence), at: this.clock() }); fix.status = 'awaiting_validation';
      event(state, 'bug.fix_submitted', { bugId, fixAttemptId }, this.clock()); return fix;
    });
  }
  validateFix(bugId, fixAttemptId, { actorId, passed, evidence }) {
    identifier(actorId, 'actorId');
    requireThat(typeof passed === 'boolean' && Array.isArray(evidence) && evidence.length > 0, 'EVIDENCE_MISSING', 'Targeted review or regression evidence is required');
    return this.store.transaction(state => {
      const bug = getOwn(state.bugs, bugId, 'bug'); const fix = bug.fixes.find(item => item.id === fixAttemptId);
      requireThat(fix?.status === 'awaiting_validation' && fix.submissions.length > 0, 'FIX_STATE', 'A round is charged only after actual submission and targeted validation');
      requireThat(!fix.submissions.some(item => item.actorId === actorId), 'SELF_ACCEPTANCE', 'Fix author cannot independently validate the same round');
      fix.validations.push({ actorId, passed, evidence: clone(evidence), at: this.clock() }); fix.status = passed ? 'passed' : 'failed';
      bug.status = passed ? 'resolved' : fix.kind === 'architecture' ? 'needs_user' : 'open';
      event(state, 'bug.fix_validated', { bugId, fixAttemptId, passed }, this.clock()); return fix;
    });
  }
  getBug(id) { return this.store.read(state => getOwn(state.bugs, id, 'bug')); }
  getState() { return this.store.snapshot(); }
  getTask(id) { return this.store.read(state => getOwn(state.tasks, id, 'task')); }
  getAttempt(id) { return this.store.read(state => getOwn(state.attempts, id, 'attempt')); }
  leaseEvaluation(workerId, options) { return this.queue.lease(workerId, options); }
  recordEvaluation(lease, result) { return this.queue.record(lease, result); }
  ackEvaluation(lease) { return this.queue.ack(lease); }
}
