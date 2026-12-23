import { JSONStore, clone, digest, event, getOwn, identifier, requireThat, text } from './store.mjs';
import { redactText } from './redaction.mjs';

function fileMap(files) {
  requireThat(files && typeof files === 'object' && !Array.isArray(files) && Object.keys(files).length > 0, 'INVALID_PACKAGE', 'A nonempty UTF-8 file map is required');
  const result = {};
  for (const name of Object.keys(files).sort()) {
    requireThat(!name.startsWith('/') && !name.includes('\\') && !/[\0?*\[\]{}]/.test(name) && name.split('/').every(part => part && part !== '.' && part !== '..'), 'UNSAFE_PATH', 'Package paths must be literal relative paths');
    requireThat(typeof files[name] === 'string', 'INVALID_PACKAGE', 'File contents must be UTF-8 strings');
    requireThat(!['__proto__', 'constructor', 'prototype'].includes(name), 'UNSAFE_PATH', 'Reserved package path');
    result[name] = files[name];
  }
  return result;
}
function packageData(input, parentHash) {
  return { roleId: identifier(input.roleId, 'roleId'), version: identifier(input.version, 'version'), parentHash, files: fileMap(input.files) };
}
function normalizePolicy(policy) {
  const result = clone(policy ?? { version: 'unconfigured', cases: [] });
  text(result.version, 'validationPolicy.version');
  requireThat(Array.isArray(result.cases), 'INVALID_POLICY', 'validationPolicy.cases must be an array');
  const ids = new Set();
  for (const item of result.cases) {
    identifier(item.id, 'case.id');
    requireThat(!ids.has(item.id), 'INVALID_POLICY', 'Duplicate fixed case'); ids.add(item.id);
    requireThat(/^[a-f0-9]{64}$/.test(item.inputHash) && /^[a-f0-9]{64}$/.test(item.assertionsHash), 'INVALID_POLICY', 'Cases require SHA-256 input and assertion hashes');
    requireThat(Array.isArray(item.assertions) && item.assertions.length > 0 && new Set(item.assertions).size === item.assertions.length, 'INVALID_POLICY', 'Cases require distinct frozen assertion IDs');
    item.assertions.forEach(id => identifier(id, 'assertion.id'));
    requireThat(['mechanism', 'android'].includes(item.kind), 'INVALID_POLICY', 'Case kind must distinguish mechanism and Android validation');
    item.repetitions ??= 1;
    requireThat(Number.isSafeInteger(item.repetitions) && item.repetitions > 0, 'INVALID_POLICY', 'Case repetitions must be positive');
  }
  return result;
}

export function baselineUpgradeBlockers(controller, evolution, validation = {}) {
  const terminal = new Set(['completed', 'failed', 'cancelled', 'aborted', 'error', 'max-tokens', 'refusal', 'interrupted', 'start_failed']);
  const blockers = [];
  if (controller.setupMigration) blockers.push('setup-upgrade-pending');
  if (Object.keys(controller.executionSlots ?? {}).length) blockers.push('child-execution-slots-held');
  for (const [id, evaluator] of Object.entries(controller.evaluators ?? {})) if (evaluator.active === true || evaluator.turnActive === true || evaluator.inFlight === true || evaluator.lease || ['running', 'unknown'].includes(evaluator.status)) blockers.push(`active-evaluator:${id}`);
  for (const attempt of Object.values(controller.attempts ?? {})) {
    if (!terminal.has(attempt.runStatus)) blockers.push(`active-attempt:${attempt.id}`);
    if (attempt.resourcesHeld || attempt.sourceWritesHeld || attempt.checkWritesHeld || attempt.namedResourcesHeld || attempt.handoffRequired) blockers.push(`held-lease:${attempt.id}`);
    if (Object.values(attempt.checkRuns ?? {}).some(check => check.status !== 'stopped' || check.stopped !== true)) blockers.push(`unconfirmed-check:${attempt.id}`);
    if (attempt.runStatus === 'completed' && attempt.reportStatus !== 'received') blockers.push(`missing-report:${attempt.id}`);
  }
  for (const item of Object.values(controller.queue ?? {})) if (!['recorded', 'skipped'].includes(item.status)) blockers.push(`evaluation-${item.status}:${item.key}`);
  for (const candidate of Object.values(evolution.candidates ?? {})) if (!['published', 'rejected'].includes(candidate.status)) blockers.push(`pending-candidate:${candidate.id}`);
  for (const comparison of Object.values(validation.validationBridge?.comparisons ?? {})) if (!['baseline', 'candidate', 'judge'].every(variant => comparison.observationIds?.[variant])) blockers.push(`unfinished-comparison:${comparison.id}`);
  return blockers;
}

/** Host-independent immutable release registry. evidenceVerifier is TRUSTED code,
 * never a model-controlled boolean or report field. Without it no candidate can
 * become verified. It must authenticate recorded tool observations, including
 * the frozen baseline, assertion outcomes, and applicable Android UI evidence.
 */
export class ReleaseManager {
  constructor({ stateDir, root, store, validationPolicy, evidenceVerifier, clock = Date.now } = {}) {
    this.store = store ?? new JSONStore({ stateDir: stateDir ?? root });
    this.policy = normalizePolicy(validationPolicy);
    this.policyHash = digest(this.policy);
    this.evidenceVerifier = evidenceVerifier;
    this.clock = clock;
    this.store.transaction(state => {
      if (state.validationPolicy) requireThat(state.validationPolicy.hash === this.policyHash, 'POLICY_MISMATCH', 'Validation policy is fixed for this registry; use an explicit engineering migration');
      else state.validationPolicy = { hash: this.policyHash, policy: this.policy };
    });
  }
  _checkVersion(state, data) {
    const old = Object.values(state.releases).find(item => item.roleId === data.roleId && item.version === data.version);
    requireThat(!old || old.hash === digest(data), 'VERSION_IMMUTABLE', 'A released role/version cannot be overwritten');
    const candidate = Object.values(state.candidates).find(item => item.roleId === data.roleId && item.version === data.version);
    requireThat(!candidate || candidate.hash === digest(data), 'VERSION_IMMUTABLE', 'A proposed role/version cannot be overwritten');
  }
  bootstrap(input) {
    text(input.actorId, 'actorId');
    const data = packageData(input, null); const hash = digest(data);
    return this.store.transaction(state => {
      this._checkVersion(state, data);
      if (Object.hasOwn(state.releases, hash)) return state.releases[hash];
      requireThat(!Object.hasOwn(state.active, data.roleId), 'ALREADY_BOOTSTRAPPED', 'Role already has an active release');
      state.releases[hash] = { ...data, id: hash, hash, verified: true, disabled: false, bootstrap: true, validationLevel: 'baseline_only', seededBy: input.actorId, publishedAt: this.clock(), policyHash: this.policyHash };
      state.active[data.roleId] = hash;
      event(state, 'release.bootstrapped', { roleId: data.roleId, hash }, this.clock());
      return state.releases[hash];
    });
  }
  // Trusted engineering entry point. Never register this method as a model
  // tool. The controller -> evolution -> validation lock order matches setup.
  upgradeBaseline(input, { controllerStore, validationStore } = {}) {
    text(input.actorId, 'actorId');
    requireThat(controllerStore instanceof JSONStore && controllerStore.dir !== this.store.dir, 'UPGRADE_CHECKPOINT', 'A separate project controller store is required');
    requireThat(!validationStore || (validationStore instanceof JSONStore && ![this.store.dir, controllerStore.dir].includes(validationStore.dir)), 'UPGRADE_CHECKPOINT', 'Validation store must be separate');
    requireThat(/^[a-f0-9]{64}$/.test(input.manifestHash), 'BASELINE_MANIFEST', 'Verified baseline manifest hash required');
    requireThat(Array.isArray(input.packages) && input.packages.length > 0 && new Set(input.packages.map(pack => pack.roleId)).size === input.packages.length, 'BASELINE_MANIFEST', 'Distinct complete baseline packages required');
    const baselineVersion = identifier(input.baselineVersion, 'baselineVersion');
    return controllerStore.transaction(controller => this.store.transaction(state => {
      const apply = validation => {
        const blockers = baselineUpgradeBlockers(controller, state, validation);
        requireThat(!blockers.length, 'BASELINE_UPGRADE_BLOCKED', 'Project is not at a safe method-upgrade checkpoint', { blockers });
        requireThat(state.validationPolicy?.hash === this.policyHash && state.validationPolicy.hash === input.expectedPolicyHash && digest(controller.projectSetup ?? null) === input.expectedSetupHash, 'UPGRADE_SETUP_CAS', 'Project setup or validation policy changed since preview');
        requireThat(digest(state.active) === digest(input.expectedActive), 'ACTIVE_CAS', 'Active releases changed since the upgrade preview');
        requireThat(input.packages.map(pack => pack.roleId).sort().join('\0') === Object.keys(state.active).sort().join('\0'), 'BASELINE_MANIFEST', 'Upgrade must cover every active role exactly once');
        const changes = [];
        for (const pack of input.packages) {
          requireThat(pack.version === baselineVersion, 'BASELINE_MANIFEST', 'Mixed baseline versions are forbidden');
          const parent = getOwn(state.releases, state.active[pack.roleId], 'active release');
          requireThat(!parent.disabled && digest(packageData(parent, parent.parentHash)) === parent.hash, 'PACKAGE_TAMPERED', 'Active baseline is disabled or changed');
          if (parent.version === pack.version && digest(parent.files) === digest(pack.files)) continue;
          const data = packageData(pack, parent.hash), hash = digest(data);
          this._checkVersion(state, data);
          const existing = state.releases[hash];
          requireThat(!existing?.disabled, 'RELEASE_DISABLED', 'Engineering upgrade cannot reactivate a disabled release');
          state.releases[hash] ??= { ...data, id: hash, hash, verified: true, disabled: false, bootstrap: true, validationLevel: 'baseline_only', seededBy: input.actorId, publishedAt: this.clock(), policyHash: this.policyHash, baselineManifestHash: input.manifestHash, engineeringUpgrade: true };
          state.active[pack.roleId] = hash;
          changes.push({ roleId: pack.roleId, previousHash: parent.hash, hash });
        }
        event(state, 'baseline.upgraded', { actorId: input.actorId, version: baselineVersion, manifestHash: input.manifestHash, changes }, this.clock());
        return { version: baselineVersion, manifestHash: input.manifestHash, changes, active: clone(state.active), validationLevel: 'baseline_only' };
      };
      return validationStore ? validationStore.transaction(apply) : apply({});
    }));
  }
  propose(input) {
    identifier(input.authorId, 'authorId');
    const data = packageData(input, text(input.parentHash, 'parentHash')); const hash = digest(data);
    return this.store.transaction(state => {
      const parent = getOwn(state.releases, data.parentHash, 'parent release');
      requireThat(parent.roleId === data.roleId && !parent.disabled, 'INVALID_PARENT', 'Parent must be an enabled release of this role');
      requireThat(state.active[data.roleId] === data.parentHash, 'PARENT_CAS', 'Candidate must be based on the current active version');
      requireThat(data.version !== parent.version, 'VERSION_IMMUTABLE', 'Candidate needs a new version ID');
      requireThat(Object.keys(data.files).sort().join('\0') === Object.keys(parent.files).sort().join('\0'), 'PACKAGE_SURFACE', 'Ordinary candidates may update only the frozen parent file set; adding or removing resources requires an engineering migration');
      requireThat(!['evaluator', 'candidate-verifier'].includes(data.roleId) && Object.keys(data.files).every(name => name === 'SKILL.md' || data.files[name] === parent.files[name]), 'CANDIDATE_SCOPE', 'Ordinary candidates may change only role SKILL.md; fixed evaluator, verifier and shared resources require engineering migration');
      this._checkVersion(state, data);
      if (Object.hasOwn(state.candidates, hash)) {
        requireThat(state.candidates[hash].sourceAttemptId === (input.sourceAttemptId ?? null), 'CANDIDATE_OWNER', 'Identical candidate bytes already belong to a different source attempt');
        return state.candidates[hash];
      }
      // File maps contain only role method content. Control-plane policy is
      // external to this registry and cannot be supplied as a candidate field.
      state.candidates[hash] = { ...data, id: hash, hash, authorId: input.authorId, sourceAttemptId: input.sourceAttemptId ?? null, ...(input.sourceEvaluationKey?{sourceEvaluationKey:input.sourceEvaluationKey,sourceSynthesisHash:input.sourceSynthesisHash}:{}), reason: redactText(text(input.reason, 'reason')), status: 'proposed', policyHash: this.policyHash, createdAt: this.clock(), validations: [] };
      event(state, 'candidate.proposed', { hash, parentHash: data.parentHash }, this.clock());
      return state.candidates[hash];
    });
  }
  // Authentication is synchronous and has no registry writes. Both validation
  // and publication call it outside the state lock so trusted verifiers can read
  // the actual execution ledgers without nesting this registry's transaction.
  #verifyReport(candidate, report) {
    requireThat(typeof this.evidenceVerifier === 'function', 'TRUSTED_VERIFIER_REQUIRED', 'Candidate validation requires a trusted tool-evidence verifier');
    requireThat(this.policy.cases.length > 0, 'CASES_MISSING', 'At least one fixed case must be configured before validation');
    requireThat(report?.candidateHash === candidate.hash && report?.parentHash === candidate.parentHash && report.policyHash === this.policyHash, 'VALIDATION_BINDING', 'Validation must bind exact candidate, parent, and frozen policy hashes');
    requireThat(digest(packageData(candidate, candidate.parentHash)) === candidate.hash, 'PACKAGE_TAMPERED', 'Candidate package hash changed');
    const independent = report.format === 'independent-judges-v1';
    requireThat(independent || report.format === undefined, 'VALIDATION_FORMAT', 'Unsupported validation report format');
    if (independent) {
      requireThat(!Object.hasOwn(report, 'actorId') && Array.isArray(report.judgeActorIds) && report.judgeActorIds.length > 0, 'JUDGE_IDENTITY', 'Independent reports require actual judge identities and no synthetic report actor');
      report.judgeActorIds.forEach(actor => identifier(actor, 'judge actorId'));
    } else {
      identifier(report.actorId, 'validator actorId');
      requireThat(report.actorId !== candidate.authorId, 'SELF_VALIDATION', 'Candidate author cannot validate its own candidate');
    }
    requireThat(Array.isArray(report.cases) && report.cases.length === this.policy.cases.length, 'CASE_COVERAGE', 'All and only fixed cases must be reported');
    const seen = new Set(), usedEvidence = new Set(), usedComparisons = new Set(), judgeActors = new Set(), executionActors = new Set();
    for (const fixedCase of this.policy.cases) {
      const item = report.cases.find(item => item?.id === fixedCase.id);
      requireThat(item && !seen.has(item.id) && item.inputHash === fixedCase.inputHash && item.assertionsHash === fixedCase.assertionsHash, 'CASE_BINDING', 'Fixed case input and assertion hashes must match'); seen.add(item.id);
      requireThat(Array.isArray(item.runs) && item.runs.length === fixedCase.repetitions, 'CASE_REPETITIONS', 'Use the repetitions frozen before observing results');
      for (const [repetition, run] of item.runs.entries()) {
        const { baseline, candidate: candidateRun, judge } = run ?? {};
        requireThat(baseline && candidateRun && judge, 'COMPARISON_MISSING', 'Fresh baseline/candidate execution and independent judgement are required');
        if ([baseline, candidateRun, judge].some(observation => observation.comparisonId !== undefined)) {
          requireThat(typeof baseline.comparisonId === 'string' && baseline.comparisonId === candidateRun.comparisonId && baseline.comparisonId === judge.comparisonId && !usedComparisons.has(baseline.comparisonId), 'COMPARISON_REPLAY', 'Each case and repetition must bind a distinct prepared comparison');
          usedComparisons.add(baseline.comparisonId);
        }
        const actors = [baseline.actorId, candidateRun.actorId, judge.actorId]; actors.forEach(actor => identifier(actor, 'case actorId'));
        requireThat(new Set(actors).size === 3 && !actors.includes(candidate.authorId) && (independent || judge.actorId === report.actorId), 'SELF_VALIDATION', 'Baseline, candidate, judge and author must have separate actor identities; legacy reports require one judge');
        executionActors.add(baseline.actorId); executionActors.add(candidateRun.actorId); judgeActors.add(judge.actorId);
        requireThat(baseline.releaseHash === candidate.parentHash && candidateRun.releaseHash === candidate.hash && judge.candidateHash === candidate.hash, 'VALIDATION_BINDING', 'Observations must identify the compared immutable versions');
        requireThat(typeof baseline.route === 'string' && baseline.route.length > 0 && baseline.route === candidateRun.route && baseline.toolsHash === candidateRun.toolsHash && /^[a-f0-9]{64}$/.test(baseline.toolsHash) && baseline.environmentHash === candidateRun.environmentHash && /^[a-f0-9]{64}$/.test(baseline.environmentHash), 'COMPARISON_CONDITIONS', 'Compared runs must use the same frozen route, tool configuration and equivalent environment');
        const acceptance = judge.acceptance;
        requireThat(acceptance && acceptance.status === 'passed' && acceptance.assertions && fixedCase.assertions.every(id => Object.hasOwn(acceptance.assertions, id) && acceptance.assertions[id] === true) && Array.isArray(acceptance.evidence) && acceptance.evidence.length > 0 && acceptance.evidence.every(item => typeof item === 'string' && item.trim().length > 0) && (acceptance.actorId === undefined || acceptance.actorId === judge.actorId), 'JUDGE_ACCEPTANCE', 'The real independent judge must explicitly pass all fixed assertions with evidence');
        for (const [variant, observation] of Object.entries({ baseline, candidate: candidateRun, judge })) {
          requireThat(observation.inputHash === fixedCase.inputHash && observation.assertionsHash === fixedCase.assertionsHash, 'CASE_BINDING', 'Every observation must bind the frozen case');
          requireThat(Array.isArray(observation.evidence) && observation.evidence.length > 0 && observation.evidence.every(item => item && typeof item.ref === 'string' && /^[a-f0-9]{64}$/.test(item.hash)), 'TOOL_EVIDENCE_MISSING', 'Traceable tool observation references and content hashes are required');
          requireThat(observation.assertions && fixedCase.assertions.every(id => Object.hasOwn(observation.assertions, id) && typeof observation.assertions[id] === 'boolean'), 'ASSERTION_COVERAGE', 'Every fixed assertion needs an explicit observed result');
          if (variant !== 'baseline') requireThat(fixedCase.assertions.every(id => observation.assertions[id] === true), 'REGRESSION_FAILED', 'A candidate or independent assertion failed');
          const evidenceKey = digest([variant, observation.evidence]);
          requireThat(!usedEvidence.has(evidenceKey), 'COMPARISON_REPLAY', 'An authenticated tool observation cannot satisfy multiple cases or repetitions');
          usedEvidence.add(evidenceKey);
          const verified = this.evidenceVerifier(clone(observation), { candidate: clone(candidate), case: clone(fixedCase), variant, repetition });
          requireThat(verified === true, 'UNTRUSTED_EVIDENCE', 'Trusted verifier did not authenticate the recorded tool results');
        }
      }
    }
    requireThat([...judgeActors].every(actor => !executionActors.has(actor)), 'SELF_VALIDATION', 'No judge may execute any baseline or candidate in the report');
    if (independent) requireThat(digest(report.judgeActorIds) === digest([...judgeActors].sort()), 'JUDGE_IDENTITY', 'Judge identities must be the exact deduplicated sorted list of observed judges');
    return digest(report);
  }
  validate(candidateId, report) {
    const candidate = this.getCandidate(candidateId), snapshotHash = digest(candidate);
    requireThat(['proposed', 'needs_evidence', 'verified'].includes(candidate.status), 'CANDIDATE_STATE', 'Candidate is not eligible for validation');
    report = clone(report);
    const reportHash = this.#verifyReport(candidate, report);
    return this.store.transaction(state => {
      const current = getOwn(state.candidates, candidateId, 'candidate');
      requireThat(digest(current) === snapshotHash, 'CANDIDATE_STATE', 'Candidate changed during validation');
      if (!current.validations.some(item => item.hash === reportHash)) current.validations.push({ hash: reportHash, report, at: this.clock() });
      current.status = 'verified';
      current.validationLevel = this.policy.cases.some(item => item.kind === 'android') ? 'includes_android' : 'mechanism_only';
      event(state, 'candidate.verified', { candidateId, reportHash }, this.clock());
      return current;
    });
  }
  #published(state, candidate) {
    requireThat(state.active[candidate.roleId] === candidate.hash && !state.releases[candidate.hash]?.disabled, 'RELEASE_NOT_ACTIVE', 'This published candidate is no longer active');
    return getOwn(state.releases, candidate.hash, 'release');
  }
  publish(candidateId) {
    const snapshot = this.getCandidate(candidateId), snapshotHash = digest(snapshot);
    if (snapshot.status === 'published') return this.store.transaction(state => this.#published(state, getOwn(state.candidates, candidateId, 'candidate')));
    requireThat(snapshot.status === 'verified' && snapshot.validations.length > 0 && snapshot.policyHash === this.policyHash, 'UNVERIFIED_CANDIDATE', 'Candidate must pass fixed-case validation before publication');
    const validation = snapshot.validations.at(-1);
    requireThat(validation?.report && digest(validation.report) === validation.hash, 'VALIDATION_TAMPERED', 'The latest complete validation report must match its recorded content hash');
    const reportHash = this.#verifyReport(snapshot, validation.report);
    requireThat(reportHash === validation.hash, 'VALIDATION_TAMPERED', 'Validation report changed during authentication');
    return this.store.transaction(state => {
      const candidate = getOwn(state.candidates, candidateId, 'candidate');
      if (candidate.status === 'published') return this.#published(state, candidate);
      requireThat(digest(candidate) === snapshotHash && candidate.validations.at(-1)?.hash === reportHash, 'CANDIDATE_STATE', 'Candidate or its latest validation changed during publication authentication');
      requireThat(state.active[candidate.roleId] === candidate.parentHash, 'PARENT_CAS', 'Active parent changed; rebuild and revalidate against its successor');
      const data = packageData(candidate, candidate.parentHash);
      requireThat(digest(data) === candidate.hash, 'PACKAGE_TAMPERED', 'Candidate package hash changed');
      this._checkVersion(state, data);
      const release = { ...data, id: candidate.hash, hash: candidate.hash, verified: true, disabled: false, bootstrap: false, policyHash: this.policyHash, validationLevel: this.policy.cases.some(item => item.kind === 'android') ? 'includes_android' : 'mechanism_only', validationHashes: candidate.validations.map(item => item.hash), publishedAt: this.clock() };
      // Immutable package insertion and pointer CAS are ONE JSON transaction.
      requireThat(!Object.hasOwn(state.releases, release.hash), 'VERSION_IMMUTABLE', 'Release package already exists');
      state.releases[release.hash] = release;
      state.active[release.roleId] = release.hash;
      candidate.status = 'published'; candidate.publishedAt = this.clock();
      event(state, 'release.published', { hash: release.hash, parentHash: release.parentHash }, this.clock());
      return release;
    });
  }
  rollback(roleId, { expectedHash, targetHash, actorId, reason } = {}) {
    identifier(roleId, 'roleId'); identifier(actorId, 'actorId'); text(reason, 'reason');
    return this.store.transaction(state => {
      requireThat(state.active[roleId] === expectedHash, 'PARENT_CAS', 'Active release changed before rollback');
      const current = getOwn(state.releases, expectedHash, 'active release');
      const target = getOwn(state.releases, targetHash ?? current.parentHash, 'rollback release');
      requireThat(target.roleId === roleId && target.verified && !target.disabled && target.hash !== current.hash, 'INVALID_ROLLBACK', 'Rollback needs a different enabled verified release');
      let ancestor = current.parentHash;
      while (ancestor && ancestor !== target.hash) ancestor = getOwn(state.releases, ancestor, 'ancestor release').parentHash;
      requireThat(ancestor === target.hash, 'INVALID_ROLLBACK', 'Rollback target must be a verified ancestor');
      current.disabled = true;
      state.active[roleId] = target.hash;
      if (state.candidates[current.hash]) state.candidates[current.hash].status = 'rolled_back';
      event(state, 'release.rolled_back', { roleId, from: current.hash, to: target.hash, actorId, reason }, this.clock());
      return target;
    });
  }
  resolve(roleId) { return this.store.read(state => Object.hasOwn(state.active, roleId) ? getOwn(state.releases, state.active[roleId], 'release') : null); }
  getCandidate(id) { return this.store.read(state => getOwn(state.candidates, id, 'candidate')); }
  verify(hash) {
    return this.store.read(state => {
      const release = getOwn(state.releases, hash, 'release');
      requireThat(digest(packageData(release, release.parentHash)) === hash, 'PACKAGE_TAMPERED', 'Immutable release hash does not match contents');
      return release;
    });
  }
}
export { ReleaseManager as ReleaseStore };
