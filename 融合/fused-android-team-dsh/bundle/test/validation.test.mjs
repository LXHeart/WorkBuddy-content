import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Controller } from '../lib/controller.mjs';
import { ReleaseManager } from '../lib/release.mjs';
import { digest } from '../lib/store.mjs';
import { ValidationBridge, validationToolsHash } from '../runtime/validation.mjs';
import { REDACTED } from '../lib/redaction.mjs';

const code = expected => error => error.code === expected;
const report = { changedPaths: [], tests: [], evidence: [], unfinished: [], deviations: [] };
const route = { provider: 'magpie-responses', model: 'xingchiapi/gpt-6.1-sol', reasoningEffort: 'xhigh' };

function fixture(t, options = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-validation-')));
  t.after(() => {
    const intended = fs.realpathSync(root);
    assert.ok(intended.startsWith(path.join(fs.realpathSync(os.tmpdir()), 'android-validation-')));
    fs.rmSync(intended, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'product-source.mjs'), 'export const untouched = true;');
  const command = { id: 'fixed-behavior', validation: true, argv: [process.execPath, '--input-type=module', '-e', "import value from './app.mjs'; process.stdout.write(JSON.stringify({value:value()}));"], roles: ['android-state', 'candidate-verifier'], writableRoots: [] };
  const commands = [command];
  const input = { files: { 'app.mjs': 'export default () => 1;\n' }, prompt: 'Implement the one frozen value behavior.' };
  const assertionSpec = [{ id: 'value-is-two', checkId: command.id, operator: 'json-equals', path: options.assertionPath ?? ['value'], expected: options.assertionExpected ?? 2 }];
  const fixed = { id: 'fixed-value', kind: options.kind ?? 'mechanism', repetitions: options.repetitions ?? 1, input, inputHash: digest(input), assertionSpec, assertionsHash: digest(assertionSpec), assertions: ['value-is-two'], checkIds: [command.id], route, toolConfig: { confinement: 'full', gui: false }, environment: { runtime: process.version, platform: process.platform, scenario: 'isolated-node-mechanism-only' } };
  fixed.environmentHash = digest(fixed.environment);
  fixed.toolsHash = validationToolsHash(commands, fixed.checkIds, fixed.toolConfig);
  const cases = Array.from({ length: options.caseCount ?? 1 }, (_, index) => {
    if (index === 0) return fixed;
    const otherInput = { ...input, prompt: `${input.prompt} Case ${index + 1}.` };
    return { ...fixed, id: `fixed-value-${index + 1}`, input: otherInput, inputHash: digest(otherInput) };
  });
  const policy = { version: 'fixed-v1', cases };
  let bridge;
  const releases = new ReleaseManager({ stateDir: path.join(root, '.dsh/android-team/evolution'), validationPolicy: policy, evidenceVerifier: (observation, context) => bridge.verifyObservation(observation, context) });
  const baseline = releases.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'old state method' }, actorId: 'installer' });
  releases.bootstrap({ roleId: 'candidate-verifier', version: 'v0001', files: { 'SKILL.md': 'independent fixed verifier method' }, actorId: 'installer' });
  const candidate = releases.propose({ roleId: 'android-state', version: 'v0002', parentHash: baseline.hash, files: { 'SKILL.md': 'new state method' }, authorId: 'evaluator-author', reason: 'fixed value method gap' });
  const controllers = new Map(), calls = [];
  function controllerFor(workDir) {
    let controller = controllers.get(workDir);
    if (!controller) {
      controller = new Controller({ workspaceRoot: workDir, validationWorkspace: true, validationAuthorizer: ({ release, binding }) => bridge.authorizeExecution(release, binding) });
      controllers.set(workDir, controller);
    }
    return controller;
  }
  const runCheck = async request => {
    calls.push({ variant: request.variant, cwd: request.workDir, commandId: request.command.id });
    const result = spawnSync(request.command.argv[0], request.command.argv.slice(1), { cwd: request.workDir, encoding: 'utf8', timeout: 3000 });
    if (result.error) throw result.error;
    let record = { id: request.command.id, argvHash: digest(request.command.argv), commandHash: digest(request.command), cwd: request.workDir, environmentHash: digest(request.environment), code: result.status, termination: result.signal, output: result.stdout + result.stderr, truncated: false, sourceChanged: false };
    if (options.runnerHook) record = options.runnerHook(record, request);
    return record;
  };
  const startIsolated = async spec => {
    const controller = controllerFor(spec.workDir), fixedCase = cases.find(item => item.id === spec.caseId);
    const taskId = `task-${spec.variant}`;
    controller.registerTask({ id: taskId, kind: 'meta', meta: true, objective: `Verify one ${spec.variant} value behavior`, ac: fixedCase.assertions, deliverable: 'one isolated behavior artifact', dependencies: [], contracts: { frozen: true, input: fixedCase.inputHash, output: fixedCase.assertionsHash }, selfTests: ['fixed-behavior'], integrationOwner: 'validation-host', seams: ['isolated-check-to-artifact'], scope: spec.scope, baseline: spec.release.hash, resources: [] });
    const actorId = options.actorFor?.(spec.variant, spec) ?? (options.freshSessions ? `actor-${spec.caseId}-${spec.repetition}-${spec.variant}` : `actor-${spec.variant}`);
    const attemptSpec = { actorId, roleId: spec.roleId, release: spec.release, route: options.routeFor?.(spec.variant) ?? spec.route, parentSessionId: 'lead-root', cwd: spec.workDir, validationBinding: spec.validationBinding };
    const attempt = spec.variant === 'candidate' ? controller.createValidationAttempt(taskId, { ...attemptSpec, candidate: spec.release }) : controller.createAttempt(taskId, attemptSpec);
    controller.bindRun(attempt.id, { childSessionId: actorId, messageId: `message-${spec.variant}`, startSeq: 0 });
    if (spec.variant === 'candidate' && options.regression !== true) fs.writeFileSync(path.join(spec.workDir, 'app.mjs'), 'export default () => 2;\n');
    if (options.startHook) options.startHook({ spec, controller, attempt });
    const workReport = structuredClone(report);
    if (spec.variant === 'judge') {
      const acceptance = Object.hasOwn(options, 'judgeAcceptance') ? (typeof options.judgeAcceptance === 'function' ? options.judgeAcceptance(fixedCase, spec) : options.judgeAcceptance) : { status: 'passed', assertions: Object.fromEntries(fixedCase.assertions.map(id => [id, true])), evidence: ['independent fixed artifact review'] };
      if (acceptance !== undefined) workReport.acceptance = acceptance;
    }
    controller.submitReport(attempt.id, workReport);
    controller.finishRun(attempt.id, { status: 'completed', endSeq: 4 });
    return { attemptId: attempt.id, sessionId: actorId };
  };
  const config = { workspace: root, releases, controllerFor, commands, runCheck, startIsolated, verifyGuiEvidence: options.verifyGuiEvidence };
  bridge = new ValidationBridge(config);
  function reload() { bridge = new ValidationBridge(config); return bridge; }
  async function observed(variant, comparison) {
    await bridge.startExecution(comparison.id, variant);
    return bridge.runChecks(comparison.id, variant);
  }
  async function completedComparison() {
    const comparison = bridge.prepareComparison(candidate.id, fixed.id);
    const old = await observed('baseline', comparison);
    const next = await observed('candidate', comparison);
    const judge = await observed('judge', comparison);
    return { comparison, old, next, judge, validation: bridge.buildReport(candidate.id, judge.actorId) };
  }
  async function completedReport() {
    for (const item of cases) for (let repetition = 0; repetition < item.repetitions; repetition++) {
      const comparison = bridge.prepareComparison(candidate.id, item.id, { repetition });
      for (const variant of ['baseline', 'candidate', 'judge']) await observed(variant, comparison);
    }
    return bridge.buildReport(candidate.id);
  }
  return { root, releases, baseline, candidate, fixed, cases, commands, command, controllerFor, controllers, calls, get bridge() { return bridge; }, observed, completedComparison, completedReport, reload, config };
}

test('preparation freezes actual case input and creates independent exact-version directories', t => {
  const f = fixture(t), comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  assert.equal(comparison.manifest.candidateHash, f.candidate.hash);
  assert.equal(comparison.manifest.variants.baseline.release.hash, f.baseline.hash);
  assert.equal(comparison.manifest.variants.candidate.release.verified, undefined);
  assert.equal(f.bridge.prepareComparison(f.candidate.id, f.fixed.id).manifestHash, comparison.manifestHash);
  const specs = ['baseline', 'candidate'].map(variant => f.bridge.executionSpec(comparison.id, variant));
  assert.notEqual(specs[0].workDir, specs[1].workDir);
  for (const spec of specs) {
    assert.ok(spec.workDir.includes('/.dsh/android-team/comparisons/'));
    assert.equal(fs.readFileSync(path.join(spec.workDir, 'app.mjs'), 'utf8'), f.fixed.input.files['app.mjs']);
    assert.equal(f.bridge.authorizeExecution(f.candidate, { ...spec.validationBinding, variant: 'candidate' }), spec.variant === 'candidate');
  }
  assert.equal(fs.readFileSync(path.join(f.root, 'product-source.mjs'), 'utf8'), 'export const untouched = true;');
  assert.throws(() => f.bridge.executionSpec(comparison.id, 'judge'), code('OBSERVATION_MISSING'));
});

test('only trusted runner receipts can create observations; raw passed and hash uploads fail', t => {
  const f = fixture(t);
  assert.throws(() => f.bridge.recordTrustedObservation({ passed: true, sha256: digest('invented') }), code('TRUSTED_CALLBACK_REQUIRED'));
  assert.equal(f.bridge.verifyObservation({ passed: true }, {}), false);
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNVERIFIED_CANDIDATE'));
});

test('real fixed command logs bind attempts, sessions and versions, persist, then permit publication', async t => {
  const f = fixture(t), result = await f.completedComparison();
  assert.equal(result.old.assertions['value-is-two'], false);
  assert.equal(result.next.assertions['value-is-two'], true);
  assert.equal(result.judge.assertions['value-is-two'], true);
  assert.equal(f.calls.length, 3);
  assert.equal(new Set(f.calls.map(call => call.cwd)).size, 3);
  const candidateController = f.controllerFor(result.comparison.manifest.variants.candidate.workDir);
  const attempt = candidateController.getAttempt(result.next.attemptId);
  assert.equal(attempt.validationOnly, true);
  assert.equal(attempt.validationStatus, 'unverified');
  assert.equal(attempt.release.verified, undefined);
  assert.ok(attempt.evidence.some(item => item.value.kind === 'validation-check'));
  f.reload();
  assert.equal(f.bridge.verifyObservation(result.next, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'candidate' }), true);
  assert.equal(f.bridge.validate(result.validation).status, 'verified');
  assert.equal(f.releases.publish(f.candidate.id).validationLevel, 'mechanism_only');
  assert.equal(f.releases.resolve('android-state').hash, f.candidate.hash);
  assert.equal(fs.readFileSync(path.join(f.root, 'product-source.mjs'), 'utf8'), 'export const untouched = true;');
});

for (const spec of [{assertionPath:['value'],assertionExpected:2},{assertionPath:['password'],assertionExpected:REDACTED}])
test(`redacted checker output never proves json-equals for ${spec.assertionPath}`, async t => {
  const f=fixture(t,{...spec,runnerHook:record=>({...record,output:JSON.stringify({value:2,password:'synthetic-validation-secret'})})});
  const comparison=f.bridge.prepareComparison(f.candidate.id,f.fixed.id);
  const observed=await f.observed('candidate',comparison);
  assert.equal(observed.assertions['value-is-two'],false);
  const controller=f.controllerFor(comparison.manifest.variants.candidate.workDir);
  assert(!JSON.stringify(controller.getState()).includes('synthetic-validation-secret'));
  const evidence=controller.getAttempt(observed.attemptId).evidence.find(e=>e.value.kind==='validation-check');
  assert.equal(evidence.hash,digest(evidence.value));assert.equal(evidence.value.result.outputRedacted,true);
  assert(JSON.parse(evidence.value.result.output).password===REDACTED);
});

test('matching evidence hash cannot authorize changed actor, role, session, conditions, assertions or extra fields', async t => {
  const f = fixture(t), result = await f.completedComparison();
  for (const [key, value] of Object.entries({ actorId: 'other-actor', sessionId: 'other-session', roleId: 'review-security', attemptId: 'invented-attempt', releaseHash: digest('wrong release'), inputHash: digest('wrong input'), assertionsHash: digest('wrong assertions'), toolsHash: digest('other tools'), environmentHash: digest('other environment'), route: 'other-route', candidateHash: digest('other candidate'), artifactHash: digest('other artifact'), manifestHash: digest('other manifest'), extra: true, assertions: { 'value-is-two': false } })) {
    const forged = structuredClone(result.validation);
    forged.cases[0].runs[0].candidate[key] = value;
    assert.throws(() => f.bridge.validate(forged), code('UNTRUSTED_EVIDENCE'), `forged ${key}`);
    assert.equal(f.bridge.verifyObservation(forged.cases[0].runs[0].candidate, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'candidate' }), false);
  }
  assert.equal(f.releases.getCandidate(f.candidate.id).status, 'proposed');
});

test('self-validation report, forged log refs and wrong frozen case are rejected', async t => {
  const f = fixture(t), result = await f.completedComparison();
  const self = structuredClone(result.validation); self.actorId = f.candidate.authorId;
  assert.throws(() => f.bridge.validate(self), code('SELF_VALIDATION'));
  const forged = structuredClone(result.validation); forged.cases[0].runs[0].judge.evidence[0].hash = digest('forged log');
  assert.throws(() => f.bridge.validate(forged), code('UNTRUSTED_EVIDENCE'));
  const wrong = structuredClone(result.validation); wrong.cases[0].inputHash = digest('different fixed input');
  assert.throws(() => f.bridge.validate(wrong), code('CASE_BINDING'));
});

for (const variant of ['baseline', 'candidate', 'judge']) test(`candidate author cannot be the actual ${variant} actor`, async t => {
  const f = fixture(t, { actorFor: current => current === variant ? 'evaluator-author' : `actor-${current}` });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  if (variant === 'judge') await f.observed('candidate', comparison);
  await assert.rejects(f.bridge.startExecution(comparison.id, variant), code('SELF_VALIDATION'));
});

for (const variant of ['candidate', 'judge']) test(`actual ${variant} session cannot also execute the baseline comparison`, async t => {
  const f = fixture(t, { actorFor: current => current === variant || current === 'baseline' ? 'shared-actor' : `actor-${current}` });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.observed('baseline', comparison);
  if (variant === 'judge') await f.observed('candidate', comparison);
  await assert.rejects(f.bridge.startExecution(comparison.id, variant), code('SELF_VALIDATION'));
});

test('actual execution route mismatch is rejected before observations', async t => {
  const f = fixture(t, { routeFor: () => ({ ...route, reasoningEffort: 'low' }) });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await assert.rejects(f.bridge.startExecution(comparison.id, 'baseline'), code('COMPARISON_CONDITIONS'));
});

for (const [field, value, expected] of [
  ['commandHash', digest('different command'), 'CHECK_BINDING'],
  ['environmentHash', digest('different conditions'), 'COMPARISON_CONDITIONS'],
  ['cwd', os.tmpdir(), 'PATH_ESCAPE'],
  ['truncated', true, 'CHECK_INCOMPLETE'],
  ['sourceChanged', true, 'CHECK_INCOMPLETE']
]) test(`real command callback with wrong ${field} is not trusted`, async t => {
  const f = fixture(t, { runnerHook: record => ({ ...record, [field]: value }) });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.bridge.startExecution(comparison.id, 'baseline');
  await assert.rejects(f.bridge.runChecks(comparison.id, 'baseline'), code(expected));
});

test('checker source mutation is detected even if callback claims sourceChanged false', async t => {
  const f = fixture(t, { runnerHook: (record, request) => { fs.writeFileSync(path.join(request.workDir, 'app.mjs'), 'export default () => 99;'); return record; } });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.bridge.startExecution(comparison.id, 'baseline');
  await assert.rejects(f.bridge.runChecks(comparison.id, 'baseline'), code('CHECK_SOURCE_CHANGED'));
});

test('candidate regressions cannot publish even with authentic complete command logs', async t => {
  const f = fixture(t, { regression: true }), result = await f.completedComparison();
  assert.equal(result.next.assertions['value-is-two'], false);
  assert.equal(f.bridge.verifyObservation(result.next, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'candidate' }), true);
  assert.throws(() => f.bridge.validate(result.validation), code('REGRESSION_FAILED'));
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNVERIFIED_CANDIDATE'));
});

test('tampered isolated artifact and release bytes invalidate trusted observations', async t => {
  const f = fixture(t), result = await f.completedComparison();
  const candidateSpec = result.comparison.manifest.variants.candidate;
  fs.writeFileSync(path.join(candidateSpec.workDir, 'app.mjs'), 'export default () => 3;');
  assert.throws(() => f.bridge.validate(result.validation), code('UNTRUSTED_EVIDENCE'));
  fs.writeFileSync(path.join(candidateSpec.workDir, 'app.mjs'), 'export default () => 2;\n');
  fs.writeFileSync(path.join(candidateSpec.releaseDir, 'SKILL.md'), 'mutated online package');
  assert.throws(() => f.bridge.validate(result.validation), code('UNTRUSTED_EVIDENCE'));
});

test('missing attempts and absent or wrong session bindings cannot become observations', async t => {
  const f = fixture(t), comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  assert.throws(() => f.bridge.bindExecution(comparison.id, 'baseline', { attemptId: 'missing', sessionId: 'made-up' }), code('NOT_FOUND'));
  await f.bridge.startExecution(comparison.id, 'baseline');
  const current = f.bridge.getComparison(comparison.id);
  assert.throws(() => f.bridge.bindExecution(comparison.id, 'baseline', { ...current.bindings.baseline, sessionId: 'wrong' }), code('VALIDATION_SESSION'));
});

test('CLI logs cannot be labeled Android GUI acceptance', async t => {
  const f = fixture(t, { kind: 'android' }), comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.bridge.startExecution(comparison.id, 'baseline');
  await assert.rejects(f.bridge.runChecks(comparison.id, 'baseline'), code('ANDROID_GUI_EVIDENCE'));
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNVERIFIED_CANDIDATE'));
});

test('authentic observations cannot be replayed as another repetition or mixed across comparison manifests', async t => {
  const f = fixture(t, { repetitions: 2 });
  const first = f.bridge.prepareComparison(f.candidate.id, f.fixed.id, { repetition: 0 });
  const baseline = await f.observed('baseline', first);
  const candidate = await f.observed('candidate', first);
  const judge = await f.observed('judge', first);
  const run = { baseline, candidate, judge };
  const validation = { candidateHash: f.candidate.hash, parentHash: f.candidate.parentHash, policyHash: f.releases.policyHash, actorId: judge.actorId, cases: [{ id: f.fixed.id, inputHash: f.fixed.inputHash, assertionsHash: f.fixed.assertionsHash, runs: [run, structuredClone(run)] }] };
  const context = { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'candidate' };
  assert.equal(f.bridge.verifyObservation(candidate, { ...context, repetition: 0 }), true);
  assert.equal(f.bridge.verifyObservation(candidate, { ...context, repetition: 1 }), false);
  assert.throws(() => f.bridge.validate(validation), code('UNTRUSTED_EVIDENCE'));
  assert.throws(() => f.releases.validate(f.candidate.id, validation), code('COMPARISON_REPLAY'));
  const second = f.bridge.prepareComparison(f.candidate.id, f.fixed.id, { repetition: 1 });
  const otherBaseline = await f.observed('baseline', second);
  const mixed = structuredClone(validation);
  mixed.cases[0].runs[0].baseline = otherBaseline;
  assert.throws(() => f.bridge.validate(mixed), code('COMPARISON_BINDING'));
});

test('frozen case payloads, commands and bridge setup reject drift across restart', t => {
  const f = fixture(t);
  assert.throws(() => new ValidationBridge({ ...f.config, commands: [{ ...f.command, argv: [process.execPath, '-e', '0'] }] }), code('VALIDATION_SETUP'));
  f.releases.policy.cases[0].input.files['app.mjs'] = 'unexpected input';
  assert.throws(() => f.bridge.prepareComparison(f.candidate.id, f.fixed.id), code('CASE_INPUT'));
});

test('passing JSON plus a nonzero process exit cannot certify a candidate', async t => {
  const f = fixture(t, { runnerHook: record => ({ ...record, code: 1 }) });
  const comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.bridge.startExecution(comparison.id, 'candidate');
  await assert.rejects(f.bridge.runChecks(comparison.id, 'candidate'), code('CHECK_FAILED'));
});

test('missing attempt report or missing actual check journal keeps validation unverified', async t => {
  const f = fixture(t), result = await f.completedComparison();
  const controller = f.controllerFor(result.comparison.manifest.variants.candidate.workDir);
  controller.store.transaction(state => { state.attempts[result.next.attemptId].evidence = []; });
  assert.throws(() => f.bridge.validate(result.validation), code('UNTRUSTED_EVIDENCE'));
  controller.store.transaction(state => { state.attempts[result.next.attemptId].reportStatus = 'missing'; });
  assert.equal(f.bridge.verifyObservation(result.next, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'candidate' }), false);
});

test('trusted observations are immutable and duplicate checks are not silently rerun', async t => {
  const f = fixture(t), comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.observed('baseline', comparison);
  await assert.rejects(f.bridge.runChecks(comparison.id, 'baseline'), code('OBSERVATION_IMMUTABLE'));
  assert.equal(f.calls.length, 1);
});

test('a symlink in isolated artifacts is refused instead of copied to judge', async t => {
  const f = fixture(t), comparison = f.bridge.prepareComparison(f.candidate.id, f.fixed.id);
  await f.bridge.startExecution(comparison.id, 'candidate');
  fs.symlinkSync(path.join(f.root, 'product-source.mjs'), path.join(comparison.manifest.variants.candidate.workDir, 'escape.mjs'));
  await assert.rejects(f.bridge.runChecks(comparison.id, 'candidate'), code('SYMLINK_PATH'));
});

test('two cases and two repetitions with twelve fresh sessions authenticate independent judges and publish', async t => {
  const f = fixture(t, { caseCount: 2, repetitions: 2, freshSessions: true });
  const validation = await f.completedReport();
  const runs = validation.cases.flatMap(item => item.runs), observations = runs.flatMap(run => Object.values(run));
  assert.equal(validation.format, 'independent-judges-v1');
  assert.equal(Object.hasOwn(validation, 'actorId'), false);
  assert.deepEqual(validation.judgeActorIds, [...new Set(runs.map(run => run.judge.actorId))].sort());
  assert.equal(validation.judgeActorIds.length, 4);
  assert.equal(new Set(observations.map(observation => observation.sessionId)).size, 12);
  assert.equal(new Set(observations.map(observation => observation.attemptId)).size, 12);
  assert.equal(new Set(f.calls.map(call => call.cwd)).size, 12);
  assert.throws(() => f.bridge.buildReport(f.candidate.id, runs[0].judge.actorId), code('JUDGE_IDENTITY'));
  for (const judgeActorIds of [validation.judgeActorIds.slice(1), [...validation.judgeActorIds, 'invented-judge'].sort(), [...validation.judgeActorIds, validation.judgeActorIds[0]].sort(), [...validation.judgeActorIds].reverse()]) {
    assert.throws(() => f.releases.validate(f.candidate.id, { ...validation, judgeActorIds }), code('JUDGE_IDENTITY'));
  }
  assert.throws(() => f.releases.validate(f.candidate.id, { ...validation, actorId: 'synthetic-judge' }), code('JUDGE_IDENTITY'));
  assert.throws(() => f.releases.validate(f.candidate.id, { ...validation, format: 'future-unrecognized-format' }), code('VALIDATION_FORMAT'));
  f.reload();
  assert.equal(f.bridge.validate(validation).status, 'verified');
  const published = f.releases.publish(f.candidate.id);
  assert.equal(published.hash, f.candidate.hash);
  assert.equal(f.releases.resolve('android-state').hash, f.candidate.hash);
  // An already committed publication remains idempotent, including after the
  // verifier becomes unavailable; no new release is being authorized here.
  f.releases.evidenceVerifier = undefined;
  assert.equal(f.releases.publish(f.candidate.id).hash, published.hash);
});

test('shared genuine judge deduplicates in new format and explicit legacy builder remains strict', async t => {
  const f = fixture(t, { caseCount: 2, repetitions: 2 });
  const independent = await f.completedReport();
  assert.deepEqual(independent.judgeActorIds, ['actor-judge']);
  assert.equal(f.bridge.validate(independent).status, 'verified');
  const legacy = f.bridge.buildReport(f.candidate.id, 'actor-judge');
  assert.equal(legacy.actorId, 'actor-judge');
  assert.equal(Object.hasOwn(legacy, 'format'), false);
  assert.equal(Object.hasOwn(legacy, 'judgeActorIds'), false);
  assert.equal(f.bridge.validate(legacy).status, 'verified');
  assert.throws(() => f.bridge.buildReport(f.candidate.id, 'different-judge'), code('JUDGE_IDENTITY'));
  assert.equal(f.releases.publish(f.candidate.id).hash, f.candidate.hash);
});

test('independent reports require every frozen case and repetition and reject replay', async t => {
  const f = fixture(t, { caseCount: 2, repetitions: 2, freshSessions: true });
  assert.throws(() => f.bridge.buildReport(f.candidate.id), code('CASE_COVERAGE'));
  const validation = await f.completedReport();
  const missingCase = structuredClone(validation); missingCase.cases.pop();
  assert.throws(() => f.bridge.validate(missingCase), code('CASE_COVERAGE'));
  const duplicateCase = structuredClone(validation); duplicateCase.cases[1] = structuredClone(duplicateCase.cases[0]);
  assert.throws(() => f.bridge.validate(duplicateCase), code('CASE_BINDING'));
  const missingRun = structuredClone(validation); missingRun.cases[0].runs.pop();
  assert.throws(() => f.bridge.validate(missingRun), code('CASE_REPETITIONS'));
  const replayed = structuredClone(validation); replayed.cases[0].runs[1] = structuredClone(replayed.cases[0].runs[0]);
  assert.throws(() => f.bridge.validate(replayed), code('UNTRUSTED_EVIDENCE'));
  assert.throws(() => f.releases.validate(f.candidate.id, replayed), code('COMPARISON_REPLAY'));
  const legacy = structuredClone(validation); delete legacy.format; delete legacy.judgeActorIds; legacy.actorId = legacy.cases[0].runs[0].judge.actorId;
  assert.throws(() => f.releases.validate(f.candidate.id, legacy), code('SELF_VALIDATION'));
  assert.equal(f.releases.getCandidate(f.candidate.id).status, 'proposed');
});

test('a genuine judge in one case cannot execute another case in the same report', async t => {
  const f = fixture(t, { caseCount: 2, actorFor: (variant, spec) => variant === 'judge' && spec.caseId === 'fixed-value-2' ? 'actor-fixed-value-baseline' : `actor-${spec.caseId}-${variant}` });
  const validation = await f.completedReport();
  assert.equal(validation.cases[1].runs[0].judge.actorId, validation.cases[0].runs[0].baseline.actorId);
  assert.throws(() => f.bridge.validate(validation), code('SELF_VALIDATION'));
  assert.equal(f.releases.getCandidate(f.candidate.id).status, 'proposed');
});

for (const [name, judgeAcceptance] of [
  ['missing', undefined],
  ['veto', { status: 'failed', assertions: { 'value-is-two': true }, evidence: ['independent veto'] }],
  ['blocked', { status: 'blocked', assertions: { 'value-is-two': true }, evidence: ['missing requirement'] }],
  ['missing assertions', { status: 'passed', assertions: {}, evidence: ['review'] }],
  ['failed assertion', { status: 'passed', assertions: { 'value-is-two': false }, evidence: ['review'] }],
  ['no evidence', { status: 'passed', assertions: { 'value-is-two': true }, evidence: [] }],
  ['empty evidence', { status: 'passed', assertions: { 'value-is-two': true }, evidence: [''] }],
  ['false actor', { status: 'passed', actorId: 'invented-judge', assertions: { 'value-is-two': true }, evidence: ['review'] }]
]) test(`authentic passing command logs cannot override judge acceptance: ${name}`, async t => {
  const f = fixture(t, { judgeAcceptance }), result = await f.completedComparison();
  assert.equal(result.judge.assertions['value-is-two'], true);
  assert.deepEqual(result.judge.acceptance, judgeAcceptance);
  assert.equal(f.bridge.verifyObservation(result.judge, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'judge' }), false);
  assert.throws(() => f.bridge.validate(result.validation), code('UNTRUSTED_EVIDENCE'));
  assert.throws(() => f.releases.validate(f.candidate.id, result.validation), code('JUDGE_ACCEPTANCE'));
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNVERIFIED_CANDIDATE'));
});

test('judge acceptance is authenticated against the actual immutable report, not an uploaded decision', async t => {
  const f = fixture(t), result = await f.completedComparison();
  const forged = structuredClone(result.validation); forged.cases[0].runs[0].judge.acceptance.evidence = ['uploaded unrecorded verdict'];
  assert.throws(() => f.bridge.validate(forged), code('UNTRUSTED_EVIDENCE'));
  f.bridge.validate(result.validation);
  const controller = f.controllerFor(result.comparison.manifest.variants.judge.workDir);
  controller.store.transaction(state => { state.attempts[result.judge.attemptId].report.acceptance.status = 'failed'; });
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNTRUSTED_EVIDENCE'));
});

for (const invalidation of ['artifact', 'isolated release', 'actual logs', 'trusted verifier']) test(`publish reauthenticates after validate when ${invalidation} becomes invalid`, async t => {
  const f = fixture(t), result = await f.completedComparison();
  f.bridge.validate(result.validation);
  if (invalidation === 'artifact') fs.writeFileSync(path.join(result.comparison.manifest.variants.candidate.workDir, 'app.mjs'), 'export default () => 99;');
  if (invalidation === 'isolated release') fs.writeFileSync(path.join(result.comparison.manifest.variants.judge.releaseDir, 'SKILL.md'), 'changed verifier release');
  if (invalidation === 'actual logs') f.controllerFor(result.comparison.manifest.variants.candidate.workDir).store.transaction(state => { state.attempts[result.next.attemptId].evidence = []; });
  if (invalidation === 'trusted verifier') f.releases.evidenceVerifier = () => false;
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNTRUSTED_EVIDENCE'));
  assert.equal(f.releases.getCandidate(f.candidate.id).status, 'verified');
  assert.equal(f.releases.resolve('android-state').hash, f.baseline.hash);
});

for (const invalidation of ['screenshot changed', 'screenshot missing', 'event verifier revoked']) test(`Android GUI observations reauthenticate ${invalidation} before validation and publication`, async t => {
  let f, eventsValid = true, authentications = 0;
  f = fixture(t, { kind: 'android', verifyGuiEvidence: () => { authentications++; return eventsValid; }, runnerHook: (record, request) => {
    const imagePath = path.join(f.bridge.stateDir, `${request.comparisonId}-${request.variant}.png`);
    const bytes = Buffer.from(`offline authenticated screenshot fixture for ${request.variant}`);
    fs.writeFileSync(imagePath, bytes);
    return { ...record, gui: { channel: 'mobile-mcp', screenshots: [{ path: imagePath, hash: digest(bytes) }], imageReadEvents: [`read-image:${request.variant}`], deviceLeaseId: 'exclusive-test-lease' } };
  } });
  const result = await f.completedComparison();
  assert.equal(authentications, 3);
  f.bridge.validate(result.validation);
  assert.ok(authentications >= 9);
  const ledger = JSON.parse(fs.readFileSync(f.bridge.store.file, 'utf8')).validationBridge;
  const observation = ledger.observations[result.judge.observationId];
  const imagePath = observation.checks[0].result.gui.screenshots[0].path;
  assert.ok(imagePath.startsWith(`${f.bridge.stateDir}${path.sep}`));
  if (invalidation === 'screenshot changed') fs.writeFileSync(imagePath, 'altered screenshot');
  if (invalidation === 'screenshot missing') fs.unlinkSync(imagePath);
  if (invalidation === 'event verifier revoked') eventsValid = false;
  assert.equal(f.bridge.verifyObservation(result.judge, { candidate: f.candidate, case: f.releases.policy.cases[0], variant: 'judge' }), false);
  assert.throws(() => f.bridge.validate(result.validation), code('UNTRUSTED_EVIDENCE'));
  assert.throws(() => f.releases.publish(f.candidate.id), code('UNTRUSTED_EVIDENCE'));
  assert.equal(f.releases.resolve('android-state').hash, f.baseline.hash);
});
