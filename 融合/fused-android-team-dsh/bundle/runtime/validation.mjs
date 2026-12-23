import fs from 'node:fs';
import { redactCheck } from '../lib/redaction.mjs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { JSONStore, clone, digest, canonical, identifier, inside, requireThat, safePath } from '../lib/store.mjs';

const VARIANTS = ['baseline', 'candidate', 'judge'];
const HEX = /^[a-f0-9]{64}$/;
const same = (a, b, code, message) => requireThat(isDeepStrictEqual(a, b), code, message);
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const packageHash = release => digest({ roleId: release.roleId, version: release.version, parentHash: release.parentHash, files: release.files });

function literalFile(name) {
  requireThat(typeof name === 'string' && name.length > 0 && !path.isAbsolute(name) && !/[\\\0?*\[\]{}]/.test(name) && name.split('/').every(part => part && part !== '.' && part !== '..' && !['.git', '.dsh', 'node_modules'].includes(part)), 'VALIDATION_PATH', 'Fixtures and release assets require safe literal relative files');
  return name;
}
function fileTree(root, { limit = 1000, bytes = 4 * 1024 * 1024 } = {}) {
  const files = {}; let total = 0;
  function walk(relative) {
    const full = safePath(root, relative || '.');
    const stat = fs.lstatSync(full);
    requireThat(!stat.isSymbolicLink(), 'VALIDATION_PATH', 'Isolated artifacts cannot contain symlinks');
    if (stat.isDirectory()) for (const name of fs.readdirSync(full).sort()) { if (name !== '.dsh') walk(relative ? `${relative}/${name}` : name); }
    else {
      requireThat(stat.isFile(), 'VALIDATION_PATH', 'Only regular isolated artifacts are supported');
      requireThat(Object.keys(files).length < limit && (total += stat.size) <= bytes, 'VALIDATION_LIMIT', 'Isolated artifact manifest exceeds its frozen safety bound');
      files[relative] = digest(fs.readFileSync(full));
    }
  }
  if (fs.existsSync(root)) walk('');
  return files;
}
function writeFiles(root, files) {
  requireThat(plain(files) && Object.keys(files).length > 0 && Object.keys(files).length <= 1000, 'CASE_INPUT', 'A bounded nonempty input.files map is required');
  let bytes = 0;
  for (const [name, value] of Object.entries(files)) {
    literalFile(name);
    requireThat(typeof value === 'string' && (bytes += Buffer.byteLength(value)) <= 4 * 1024 * 1024, 'CASE_INPUT', 'Fixture contents must be bounded UTF-8 strings');
    const target = safePath(root, name, { allowRoot: false });
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, value, { flag: 'wx', mode: 0o600 });
  }
}
function copyArtifact(source, target, manifest) {
  requireThat(Object.keys(fileTree(target)).length === 0, 'JUDGE_ARTIFACT', 'Judge environment must be fresh');
  for (const [name, hash] of Object.entries(manifest)) {
    literalFile(name);
    const bytes = fs.readFileSync(safePath(source, name, { allowRoot: false }));
    requireThat(digest(bytes) === hash, 'ARTIFACT_CHANGED', 'Candidate artifact changed before independent observation');
    const dest = safePath(target, name, { allowRoot: false });
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.writeFileSync(dest, bytes, { flag: 'wx', mode: 0o600 });
  }
}
function selectedCommands(commands, checkIds) {
  return checkIds.map(id => {
    const command = commands.find(value => value.id === id);
    requireThat(command && command.validation === true && Array.isArray(command.argv) && command.argv.length > 0 && command.argv.every(value => typeof value === 'string') && Array.isArray(command.roles), 'VALIDATION_COMMAND', 'Validation requires explicit frozen validation commands');
    return clone(command);
  });
}
export function validationToolsHash(commands, checkIds, toolConfig = {}) {
  return digest({ commands: selectedCommands(commands, checkIds), toolConfig });
}
function deriveAssertions(fixed, checks) {
  const assertions = {};
  for (const spec of fixed.assertionSpec) {
    const check = checks.find(item => item.commandId === spec.checkId);
    requireThat(check, 'ASSERTION_LOG', 'Assertion has no actual fixed-command observation');
    const result = check.result;
    if (spec.operator === 'exit-code') assertions[spec.id] = result.code === spec.expected;
    else if (spec.operator === 'json-equals') {
      // A redacted observation cannot prove equality, including to the marker.
      if (result.outputRedacted) { assertions[spec.id] = false; continue; }
      let value;
      try { value = JSON.parse(result.stdout ?? result.output); } catch { assertions[spec.id] = false; continue; }
      for (const key of spec.path) {
        if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) { value = undefined; break; }
        value = value[key];
      }
      assertions[spec.id] = isDeepStrictEqual(value, spec.expected);
    } else requireThat(false, 'ASSERTION_OPERATOR', 'Unsupported fixed assertion operator');
  }
  return assertions;
}

/**
 * Trusted Host bridge, not a model-facing arbitrary evidence writer.
 *
 * Frozen case extensions (ReleaseManager keeps these in its policy):
 * input:{files:{relativePath:utf8},...}, inputHash=digest(input),
 * assertionSpec:[{id,checkId,operator:'exit-code',expected:0} |
 *   {id,checkId,operator:'json-equals',path:['key'],expected:true}],
 * assertionsHash=digest(assertionSpec), checkIds:[...],
 * route:{provider,model,...}, environment:{...}, environmentHash=digest(environment),
 * toolConfig:{...}, toolsHash=validationToolsHash(commands,checkIds,toolConfig).
 * Commands must opt in with validation:true and permit the role and candidate-verifier.
 *
 * startIsolated(spec, signal) is trusted Host code. It registers a real meta task,
 * pins the exact execution package in an isolated cwd, binds the real session and
 * waits for completion; it returns {attemptId,sessionId}. No DSH API is guessed here.
 * runCheck({comparisonId,variant,attempt,command,workDir,environment,signal}) is a
 * trusted confined runner. It returns actual {id,argvHash,commandHash,cwd,
 * environmentHash,code,termination,output,truncated,sourceChanged,...}.
 * For kind:android it must additionally produce authenticated GUI artifacts; CLI
 * alone is deliberately insufficient. Do not expose recordTrustedObservation to tools.
 */
export class ValidationBridge {
  #receipts = new WeakMap();
  constructor({ workspace, stateDir, releases, controller, controllerFor, commands = [], runCheck, startIsolated, verifyGuiEvidence } = {}) {
    this.workspace = fs.realpathSync(workspace);
    this.stateDir = safePath(this.workspace, stateDir ?? '.dsh/android-team/validation', { allowRoot: false });
    requireThat(inside(path.join(this.workspace, '.dsh', 'android-team'), this.stateDir), 'VALIDATION_STATE', 'Validation ledger must be in protected Android team state');
    this.isolationRoot = safePath(this.workspace, '.dsh/android-team/comparisons', { allowRoot: false });
    fs.mkdirSync(this.isolationRoot, { recursive: true, mode: 0o700 });
    requireThat(releases && (controller || typeof controllerFor === 'function') && typeof runCheck === 'function', 'VALIDATION_SETUP', 'Release registry, isolated-controller registry and trusted runner are required');
    this.releases = releases; this.controller = controller; this.controllerFor = controllerFor;
    this.commands = clone(commands); this.runCheck = runCheck; this.startIsolated = startIsolated; this.verifyGuiEvidence = verifyGuiEvidence;
    this.store = new JSONStore({ stateDir: this.stateDir });
    const setup = { workspace: this.workspace, policyHash: releases.policyHash, commandsHash: digest(this.commands) };
    this.store.transaction(state => {
      if (state.validationBridge) same(state.validationBridge.setup, setup, 'VALIDATION_SETUP', 'Frozen bridge configuration changed');
      else state.validationBridge = { setup, comparisons: {}, observations: {} };
    });
  }
  // Atomic JSONStore replacement permits a side-effect-free read in verifier callbacks.
  #state() {
    safePath(this.workspace, this.store.file, { allowRoot: false });
    return readJSON(this.store.file).validationBridge;
  }
  #case(id) {
    const fixed = this.releases.policy.cases.find(item => item.id === id);
    requireThat(fixed, 'CASE_NOT_CONFIGURED', 'Unknown fixed validation case');
    requireThat(plain(fixed.input) && plain(fixed.input.files) && digest(fixed.input) === fixed.inputHash, 'CASE_INPUT', 'Actual fixed input and its hash are required');
    requireThat(Array.isArray(fixed.assertionSpec) && digest(fixed.assertionSpec) === fixed.assertionsHash, 'CASE_ASSERTIONS', 'Actual fixed assertion spec and its hash are required');
    same(fixed.assertionSpec.map(item => item.id).sort(), [...fixed.assertions].sort(), 'CASE_ASSERTIONS', 'Fixed assertion IDs must match executable assertion specs');
    requireThat(Array.isArray(fixed.checkIds) && fixed.checkIds.length > 0 && new Set(fixed.checkIds).size === fixed.checkIds.length, 'VALIDATION_COMMAND', 'Distinct fixed check IDs required');
    for (const spec of fixed.assertionSpec) {
      requireThat(fixed.checkIds.includes(spec.checkId) && ['exit-code', 'json-equals'].includes(spec.operator), 'CASE_ASSERTIONS', 'Assertion must reference an approved operator and check');
      if (spec.operator === 'json-equals') requireThat(Array.isArray(spec.path) && spec.path.every(key => typeof key === 'string' && !['__proto__', 'constructor', 'prototype'].includes(key)), 'CASE_ASSERTIONS', 'JSON assertions require safe explicit property paths');
      if (spec.operator === 'exit-code') requireThat(Number.isSafeInteger(spec.expected), 'CASE_ASSERTIONS', 'Exit-code expectation must be an integer');
    }
    requireThat(plain(fixed.route) && typeof fixed.route.provider === 'string' && typeof fixed.route.model === 'string', 'CASE_ROUTE', 'Actual provider/model route must be frozen');
    requireThat(plain(fixed.environment) && HEX.test(fixed.environmentHash) && digest(fixed.environment) === fixed.environmentHash, 'CASE_ENVIRONMENT', 'Actual equivalent-environment descriptor must be frozen');
    requireThat(HEX.test(fixed.toolsHash) && validationToolsHash(this.commands, fixed.checkIds, fixed.toolConfig ?? {}) === fixed.toolsHash, 'CASE_TOOLS', 'Case tools must match the frozen command configuration');
    return clone(fixed);
  }
  #comparison(id) {
    const comparison = this.#state().comparisons[id];
    requireThat(comparison && comparison.manifestHash === digest(comparison.manifest), 'COMPARISON_MISSING', 'Missing or changed frozen comparison manifest');
    return comparison;
  }
  #variant(comparison, variant) {
    requireThat(VARIANTS.includes(variant), 'VALIDATION_VARIANT', 'Unknown comparison variant');
    const spec = comparison.manifest.variants[variant];
    safePath(this.workspace, spec.workDir, { allowRoot: false });
    requireThat(inside(this.isolationRoot, spec.workDir), 'VALIDATION_PATH', 'Executions must remain in isolated validation directories');
    return spec;
  }
  #package(spec) {
    requireThat(packageHash(spec.release) === spec.release.hash, 'VALIDATION_RELEASE', 'Execution package bytes do not match the frozen hash');
    for (const [name, value] of Object.entries(spec.release.files)) {
      const file = safePath(spec.releaseDir, literalFile(name), { allowRoot: false });
      requireThat(fs.existsSync(file) && fs.readFileSync(file, 'utf8') === value, 'VALIDATION_RELEASE', 'Frozen isolated release files changed');
    }
  }
  prepareComparison(candidateId, caseId, { repetition = 0 } = {}) {
    const candidate = this.releases.getCandidate(candidateId), fixed = this.#case(caseId);
    requireThat(['proposed', 'needs_evidence', 'verified'].includes(candidate.status) && packageHash(candidate) === candidate.hash, 'VALIDATION_RELEASE', 'Candidate must identify an intact eligible immutable package');
    requireThat(Number.isSafeInteger(repetition) && repetition >= 0 && repetition < fixed.repetitions, 'CASE_REPETITIONS', 'Repetition must be within the frozen case budget');
    const parent = this.releases.verify(candidate.parentHash);
    const judge = this.releases.resolve('candidate-verifier');
    requireThat(judge && judge.verified && !judge.disabled, 'JUDGE_RELEASE', 'Independent candidate-verifier release required');
    const id = `comparison-${digest({ candidateId, caseId, repetition, policyHash: this.releases.policyHash }).slice(0, 40)}`;
    if (this.#state().comparisons[id]) return this.getComparison(id);
    const base = safePath(this.workspace, path.join(this.isolationRoot, id), { allowRoot: false });
    requireThat(!fs.existsSync(base), 'ISOLATION_EXISTS', 'Unregistered isolated directory exists; reconcile it rather than reuse unknown contents');
    const variants = {};
    for (const variant of VARIANTS) {
      const workDir = path.join(base, variant), releaseDir = path.join(base, '.releases', variant);
      fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
      fs.mkdirSync(releaseDir, { recursive: true, mode: 0o700 });
      const release = variant === 'baseline' ? parent : variant === 'candidate' ? candidate : judge;
      writeFiles(releaseDir, release.files);
      if (variant !== 'judge') writeFiles(workDir, fixed.input.files);
      variants[variant] = { variant, roleId: variant === 'judge' ? 'candidate-verifier' : candidate.roleId, workDir, releaseDir, release: clone(release) };
    }
    const manifest = { id, candidateId, candidateHash: candidate.hash, parentHash: parent.hash, roleId: candidate.roleId, authorId: candidate.authorId, caseId, repetition, policyHash: this.releases.policyHash, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, route: fixed.route, toolsHash: fixed.toolsHash, environment: fixed.environment, environmentHash: fixed.environmentHash, checkIds: fixed.checkIds, variants };
    const comparison = { id, manifest, manifestHash: digest(manifest), bindings: {}, observationIds: {}, createdAt: new Date().toISOString() };
    this.store.transaction(state => { state.validationBridge.comparisons[id] = comparison; });
    return clone(comparison);
  }
  getComparison(id) { return clone(this.#comparison(id)); }
  executionSpec(id, variant) {
    const comparison = this.#comparison(id), spec = this.#variant(comparison, variant), fixed = this.#case(comparison.manifest.caseId);
    this.#package(spec);
    if (variant === 'judge' && !comparison.bindings.judge) {
      const candidateObservation = this.#observed(comparison, 'candidate');
      const actual = fileTree(comparison.manifest.variants.candidate.workDir);
      same(actual, candidateObservation.artifactManifest, 'ARTIFACT_CHANGED', 'Candidate artifact drifted after its check');
      if (Object.keys(fileTree(spec.workDir)).length === 0) copyArtifact(comparison.manifest.variants.candidate.workDir, spec.workDir, actual);
      same(fileTree(spec.workDir), actual, 'JUDGE_ARTIFACT', 'Judge must inspect an exact isolated copy of candidate artifacts');
    }
    return { comparisonId: id, manifestHash: comparison.manifestHash, caseId: comparison.manifest.caseId, repetition: comparison.manifest.repetition, variant, cwd: spec.workDir, workDir: spec.workDir, roleId: spec.roleId, release: clone(spec.release), route: clone(comparison.manifest.route), input: clone(fixed.input), scope: { read: variant === 'judge' ? Object.keys(fileTree(spec.workDir)) : [...new Set([...Object.keys(fixed.input.files), ...(fixed.input.readPaths ?? [])])], write: variant === 'judge' ? [] : clone(fixed.input.writePaths ?? Object.keys(fixed.input.files)), forbid: [] }, validationBinding: { comparisonId: id, variant, manifestHash: comparison.manifestHash, candidateHash: comparison.manifest.candidateHash, parentHash: comparison.manifest.parentHash, policyHash: comparison.manifest.policyHash, caseId: fixed.id, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, isolatedWorkspace: spec.workDir } };
  }
  async startExecution(id, variant, signal) {
    requireThat(typeof this.startIsolated === 'function', 'ISOLATED_START_REQUIRED', 'Host isolated-execution callback is not configured');
    const spec = this.executionSpec(id, variant);
    const binding = await this.startIsolated(clone(spec), signal);
    return this.bindExecution(id, variant, binding);
  }
  #bound(comparison, variant, binding, { completed = false } = {}) {
    const spec = this.#variant(comparison, variant);
    requireThat(binding && typeof binding.attemptId === 'string' && typeof binding.sessionId === 'string', 'VALIDATION_BINDING', 'Actual attempt and child session are required');
    const controller = this.controllerFor ? this.controllerFor(spec.workDir) : this.controller;
    requireThat(controller && fs.realpathSync(controller.workspace) === spec.workDir, 'VALIDATION_CONTROLLER', 'Execution must use its own isolated workspace controller');
    const attempt = controller.getAttempt(binding.attemptId), task = controller.getTask(attempt.taskId);
    const context = { comparisonId: comparison.id, variant, manifestHash: comparison.manifestHash, candidateHash: comparison.manifest.candidateHash, parentHash: comparison.manifest.parentHash, policyHash: comparison.manifest.policyHash, caseId: comparison.manifest.caseId, inputHash: comparison.manifest.inputHash, assertionsHash: comparison.manifest.assertionsHash, isolatedWorkspace: spec.workDir };
    requireThat(task.meta === true && attempt.meta === true, 'VALIDATION_META', 'Candidate executions must be registered meta tasks');
    same(attempt.validationBinding, context, 'VALIDATION_BINDING', 'Attempt is not registered to this exact comparison variant');
    if (variant === 'candidate') requireThat(attempt.validationOnly === true && attempt.validationStatus === 'unverified' && attempt.release.verified !== true, 'VALIDATION_CANDIDATE', 'Proposed candidate execution must remain explicitly unverified');
    requireThat(attempt.actorId === binding.sessionId && attempt.childSessionId === binding.sessionId, 'VALIDATION_SESSION', 'Observation must bind the registered real child session');
    requireThat(attempt.roleId === spec.roleId && attempt.release.hash === spec.release.hash && packageHash(attempt.release) === spec.release.hash, 'VALIDATION_RELEASE', 'Actual role and immutable execution release differ');
    requireThat(attempt.actorId !== comparison.manifest.authorId, 'SELF_VALIDATION', 'Candidate author cannot execute or judge its own comparison');
    same(attempt.route, comparison.manifest.route, 'COMPARISON_CONDITIONS', 'Actual model route differs from frozen comparison');
    requireThat(!attempt.cwd || safePath(this.workspace, attempt.cwd) === spec.workDir, 'COMPARISON_CONDITIONS', 'Actual execution cwd must be the isolated work directory');
    for (const entry of [...task.scope.read, ...task.scope.write]) requireThat(inside(spec.workDir, safePath(spec.workDir, entry)), 'VALIDATION_SCOPE', 'Validation actor has rights outside its isolated project');
    if (variant === 'judge') requireThat(task.scope.write.length === 0, 'VALIDATION_SCOPE', 'Independent judge cannot edit the observed artifact');
    if (completed) requireThat(attempt.runStatus === 'completed' && attempt.reportStatus === 'received' && attempt.report?.unfinished?.length === 0, 'ATTEMPT_INCOMPLETE', 'Observation requires a completed real execution and complete report');
    this.#package(spec);
    return attempt;
  }
  authorizeExecution(candidate, binding) {
    try {
      const comparison = this.#comparison(binding.comparisonId), spec = this.#variant(comparison, 'candidate');
      const expected = { comparisonId: comparison.id, variant: 'candidate', manifestHash: comparison.manifestHash, candidateHash: comparison.manifest.candidateHash, parentHash: comparison.manifest.parentHash, policyHash: comparison.manifest.policyHash, caseId: comparison.manifest.caseId, inputHash: comparison.manifest.inputHash, assertionsHash: comparison.manifest.assertionsHash, isolatedWorkspace: spec.workDir };
      return isDeepStrictEqual(binding, expected) && candidate.hash === expected.candidateHash && candidate.parentHash === expected.parentHash && packageHash(candidate) === expected.candidateHash && candidate.verified !== true && candidate.authorId === comparison.manifest.authorId;
    } catch { return false; }
  }
  bindExecution(id, variant, binding) {
    const comparison = this.#comparison(id);
    this.#bound(comparison, variant, binding);
    for (const [other, registered] of Object.entries(comparison.bindings)) if (other !== variant) requireThat(registered.attemptId !== binding.attemptId && registered.sessionId !== binding.sessionId, 'SELF_VALIDATION', 'Baseline, candidate and judge need distinct attempts and sessions');
    if (comparison.bindings[variant]) same(comparison.bindings[variant], binding, 'VALIDATION_BINDING', 'An execution binding is immutable');
    this.store.transaction(state => { state.validationBridge.comparisons[id].bindings[variant] = clone(binding); });
    return clone(binding);
  }
  #observed(comparison, variant) {
    const id = comparison.observationIds[variant], row = this.#state().observations[id];
    requireThat(row && digest(row.observation) === row.observationHash && digest(row.checks) === row.checksHash, 'OBSERVATION_MISSING', 'No intact trusted check observation for this variant');
    return row;
  }
  #verifyGui(result, attempt, comparisonId, variant) {
    // Authenticate live collector events and screenshot bytes again whenever an
    // observation is consumed, including the final publication recheck.
    requireThat(result.gui?.channel === 'mobile-mcp' && Array.isArray(result.gui.screenshots) && result.gui.screenshots.length > 0 && Array.isArray(result.gui.imageReadEvents) && result.gui.imageReadEvents.length > 0 && typeof result.gui.deviceLeaseId === 'string', 'ANDROID_GUI_EVIDENCE', 'Android cases require authenticated GUI screenshots/read-image events and a device lease');
    requireThat(typeof this.verifyGuiEvidence === 'function' && this.verifyGuiEvidence(clone(result.gui), { attempt: clone(attempt), comparisonId, variant }) === true, 'ANDROID_GUI_EVIDENCE', 'A trusted Host event verifier must authenticate the GUI collector records');
    for (const image of result.gui.screenshots) {
      const imagePath = safePath(this.workspace, image.path, { allowRoot: false });
      requireThat(inside(this.stateDir, imagePath) && HEX.test(image.hash) && digest(fs.readFileSync(imagePath)) === image.hash, 'ANDROID_GUI_EVIDENCE', 'GUI screenshots must be immutable Host evidence artifacts');
    }
  }
  async runChecks(id, variant, signal) {
    const comparison = this.#comparison(id), spec = this.#variant(comparison, variant), fixed = this.#case(comparison.manifest.caseId);
    requireThat(!comparison.observationIds[variant], 'OBSERVATION_IMMUTABLE', 'Trusted observations are not replaced; start a new frozen comparison revision');
    const attempt = this.#bound(comparison, variant, comparison.bindings[variant], { completed: true });
    if (variant === 'judge') {
      const candidate = this.#observed(comparison, 'candidate');
      same(fileTree(spec.workDir), candidate.artifactManifest, 'JUDGE_ARTIFACT', 'Judge input must match the candidate artifact');
    }
    const artifactManifest = fileTree(spec.workDir), checks = [];
    for (const command of selectedCommands(this.commands, fixed.checkIds)) {
      requireThat(command.roles.includes(spec.roleId), 'VALIDATION_COMMAND', 'Frozen check does not permit this execution role');
      const rawResult = await this.runCheck({ comparisonId: id, variant, attempt: clone(attempt), command: clone(command), workDir: spec.workDir, environment: clone(fixed.environment), signal });
      const result = rawResult && redactCheck(rawResult);
      requireThat(result && result.id === command.id && result.argvHash === digest(command.argv) && result.commandHash === digest(command), 'CHECK_BINDING', 'Actual check must bind the exact frozen command');
      requireThat(result.cwd && safePath(this.workspace, result.cwd) === spec.workDir && result.environmentHash === fixed.environmentHash, 'COMPARISON_CONDITIONS', 'Actual check cwd/environment differs');
      requireThat(Number.isSafeInteger(result.code) && !result.termination && typeof result.output === 'string' && result.truncated === false && result.sourceChanged === false, 'CHECK_INCOMPLETE', 'Checks need complete logs and must not mutate source');
      same(fileTree(spec.workDir), artifactManifest, 'CHECK_SOURCE_CHANGED', 'Fixed checker changed the isolated artifact');
      if (variant !== 'baseline') requireThat(result.code === 0, 'CHECK_FAILED', 'Candidate and independent judge checks must actually exit successfully');
      if (fixed.kind === 'android') this.#verifyGui(result, attempt, id, variant);
      const ledgerEvidence = { kind: 'validation-check', comparisonId: id, variant, commandId: command.id, commandHash: digest(command), result: clone(result) };
      const isolatedController = this.controllerFor ? this.controllerFor(spec.workDir) : this.controller;
      isolatedController.appendEvidence(attempt.id, ledgerEvidence);
      checks.push({ commandId: command.id, commandHash: digest(command), result: clone(result), controllerEvidenceHash: digest(ledgerEvidence) });
    }
    const receipt = Object.freeze({});
    this.#receipts.set(receipt, { comparison, variant, attempt, checks, artifactManifest });
    return this.recordTrustedObservation(receipt);
  }
  recordTrustedObservation(receipt) {
    requireThat(receipt && this.#receipts.has(receipt), 'TRUSTED_CALLBACK_REQUIRED', 'Only the Host runner completion callback can record observations');
    const payload = this.#receipts.get(receipt); this.#receipts.delete(receipt);
    const { comparison, variant, checks, artifactManifest } = payload;
    const current = this.#comparison(comparison.id), attempt = this.#bound(current, variant, current.bindings[variant], { completed: true });
    const fixed = this.#case(comparison.manifest.caseId), spec = this.#variant(current, variant);
    same(fileTree(spec.workDir), artifactManifest, 'ARTIFACT_CHANGED', 'Artifact changed before durable observation');
    const id = `observation-${randomUUID()}`, logHash = digest(checks);
    const observation = { observationId: id, comparisonId: current.id, manifestHash: current.manifestHash, caseId: fixed.id, repetition: current.manifest.repetition, variant, attemptId: attempt.id, sessionId: attempt.childSessionId, actorId: attempt.actorId, roleId: attempt.roleId, releaseHash: spec.release.hash, candidateHash: current.manifest.candidateHash, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, route: canonical(attempt.route), routeConfig: clone(attempt.route), toolsHash: fixed.toolsHash, environmentHash: fixed.environmentHash, artifactHash: digest(artifactManifest), assertions: deriveAssertions(fixed, checks), evidence: [{ ref: id, hash: logHash }] };
    if (variant === 'judge' && Object.hasOwn(attempt.report, 'acceptance')) observation.acceptance = clone(attempt.report.acceptance);
    const record = { observation, observationHash: digest(observation), checks, checksHash: logHash, artifactManifest, recordedAt: new Date().toISOString() };
    this.store.transaction(state => {
      const target = state.validationBridge.comparisons[current.id];
      requireThat(!target.observationIds[variant], 'OBSERVATION_IMMUTABLE', 'Concurrent observation already committed');
      state.validationBridge.observations[id] = record; target.observationIds[variant] = id;
    });
    return clone(observation);
  }
  verifyObservation(observation, context) {
    try {
      requireThat(observation && context && VARIANTS.includes(context.variant), 'UNTRUSTED_EVIDENCE', 'Observation context missing');
      const comparison = this.#comparison(observation.comparisonId), fixed = this.#case(comparison.manifest.caseId);
      const row = this.#observed(comparison, context.variant);
      // Compare every field, including unknown extras, to the trusted durable row;
      // matching one evidence hash or a model-authored passed flag is insufficient.
      same(observation, row.observation, 'UNTRUSTED_EVIDENCE', 'Observation fields do not match trusted ledger');
      same(context.case, fixed, 'CASE_BINDING', 'Verifier fixed case differs from frozen policy');
      if (context.repetition !== undefined) requireThat(observation.repetition === context.repetition && comparison.manifest.repetition === context.repetition, 'REPETITION_BINDING', 'One trusted run cannot be replayed as another frozen repetition');
      requireThat(context.candidate.hash === comparison.manifest.candidateHash && context.candidate.parentHash === comparison.manifest.parentHash && packageHash(context.candidate) === context.candidate.hash && context.variant === observation.variant, 'VALIDATION_BINDING', 'Candidate/context identity differs from trusted comparison');
      const attempt = this.#bound(comparison, context.variant, comparison.bindings[context.variant], { completed: true });
      requireThat(observation.attemptId === attempt.id && observation.sessionId === attempt.childSessionId && observation.actorId === attempt.actorId && observation.roleId === attempt.roleId, 'VALIDATION_BINDING', 'Attempt/session/actor changed');
      if (context.variant === 'judge') {
        same(observation.acceptance, attempt.report.acceptance, 'JUDGE_ACCEPTANCE', 'Judge acceptance no longer matches its actual completed report');
        const acceptance = attempt.report.acceptance;
        requireThat(plain(acceptance) && acceptance.status === 'passed' && plain(acceptance.assertions) && fixed.assertions.every(id => Object.hasOwn(acceptance.assertions, id) && acceptance.assertions[id] === true) && Array.isArray(acceptance.evidence) && acceptance.evidence.length > 0 && acceptance.evidence.every(item => typeof item === 'string' && item.trim().length > 0) && (acceptance.actorId === undefined || acceptance.actorId === attempt.actorId), 'JUDGE_ACCEPTANCE', 'Independent judge must explicitly pass every fixed assertion with evidence');
      }
      same(observation.assertions, deriveAssertions(fixed, row.checks), 'ASSERTION_LOG', 'Assertion results do not follow real command logs');
      requireThat(row.checks.length === fixed.checkIds.length, 'ASSERTION_LOG', 'Fixed check coverage incomplete');
      row.checks.forEach((check, index) => {
        const command = selectedCommands(this.commands, fixed.checkIds)[index];
        const logged = { kind: 'validation-check', comparisonId: comparison.id, variant: context.variant, commandId: command.id, commandHash: digest(command), result: clone(check.result) };
        requireThat(check.controllerEvidenceHash === digest(logged) && attempt.evidence.some(item => item.hash === check.controllerEvidenceHash && isDeepStrictEqual(item.value, logged)), 'CHECK_BINDING', 'Actual attempt lacks the authenticated check ledger record');
        requireThat(check.commandId === command.id && check.commandHash === digest(command) && check.result.id === command.id && check.result.argvHash === digest(command.argv) && check.result.commandHash === digest(command) && check.result.environmentHash === fixed.environmentHash && check.result.cwd === comparison.manifest.variants[context.variant].workDir && check.result.truncated === false && check.result.sourceChanged === false && !check.result.termination && Number.isSafeInteger(check.result.code), 'CHECK_BINDING', 'Trusted check fields changed');
        if (fixed.kind === 'android') this.#verifyGui(check.result, attempt, comparison.id, context.variant);
      });
      if (context.variant !== 'baseline') requireThat(row.checks.every(check => check.result.code === 0), 'CHECK_FAILED', 'Candidate and judge checks must exit successfully');
      const spec = this.#variant(comparison, context.variant);
      same(fileTree(spec.workDir), row.artifactManifest, 'ARTIFACT_CHANGED', 'Observed artifact changed');
      if (context.variant === 'judge') same(row.artifactManifest, this.#observed(comparison, 'candidate').artifactManifest, 'JUDGE_ARTIFACT', 'Independent judge observed another artifact');
      return true;
    } catch { return false; }
  }
  buildReport(candidateId, judgeActorId) {
    const legacy = judgeActorId !== undefined;
    if (legacy) identifier(judgeActorId, 'judgeActorId');
    const candidate = this.releases.getCandidate(candidateId), state = this.#state(), judgeActors = new Set();
    const cases = this.releases.policy.cases.map(fixed => ({ id: fixed.id, inputHash: fixed.inputHash, assertionsHash: fixed.assertionsHash, runs: Array.from({ length: fixed.repetitions }, (_, repetition) => {
      const comparison = Object.values(state.comparisons).find(item => item.manifest.candidateId === candidateId && item.manifest.caseId === fixed.id && item.manifest.repetition === repetition);
      requireThat(comparison, 'CASE_COVERAGE', 'A frozen case/repetition comparison is missing');
      const run = Object.fromEntries(VARIANTS.map(variant => [variant, clone(this.#observed(comparison, variant).observation)]));
      if (legacy) requireThat(run.judge.actorId === judgeActorId, 'JUDGE_IDENTITY', 'One independent final verifier must own a legacy validation report');
      judgeActors.add(run.judge.actorId);
      return run;
    }) }));
    return { candidateHash: candidate.hash, parentHash: candidate.parentHash, policyHash: this.releases.policyHash, ...(legacy ? { actorId: judgeActorId } : { format: 'independent-judges-v1', judgeActorIds: [...judgeActors].sort() }), cases };
  }
  validate(report) {
    requireThat(report && typeof report.candidateHash === 'string', 'VALIDATION_BINDING', 'Exact candidate validation report required');
    // Authenticate here as well, so use remains safe even if a caller forgot to
    // connect this verifier to ReleaseManager. The registry performs its own gates.
    const candidate = this.releases.getCandidate(report.candidateHash);
    for (const item of report.cases ?? []) {
      const fixed = this.#case(item.id);
      for (const [repetition, run] of (item.runs ?? []).entries()) {
        const ids = VARIANTS.map(variant => run[variant]?.comparisonId);
        requireThat(new Set(ids).size === 1 && typeof ids[0] === 'string', 'COMPARISON_BINDING', 'Every comparison run must use the same frozen baseline/candidate/judge manifest');
        for (const variant of VARIANTS) requireThat(this.verifyObservation(run[variant], { candidate, case: fixed, variant, repetition }), 'UNTRUSTED_EVIDENCE', 'Report does not match durable trusted observations or repetition');
      }
    }
    return this.releases.validate(candidate.id, report);
  }
}
