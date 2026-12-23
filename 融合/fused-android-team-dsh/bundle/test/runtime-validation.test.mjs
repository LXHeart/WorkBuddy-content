import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { AndroidRuntime, runtimes, runtimeFor, validationEnvironment } from '../runtime/adapter.mjs';
import { ValidationBridge, validationToolsHash } from '../runtime/validation.mjs';
import { digest } from '../lib/store.mjs';
import { apply } from '../scope.mjs';
import { readModelPool, saveModelPool } from '../runtime/model-pool-settings.mjs';
import { confirmationSnapshot } from '../runtime/model-pool-confirmation.mjs';

const report = { changedPaths: [], tests: [], evidence: [], unfinished: [], deviations: [] };
const route = { provider: 'magpie-responses', model: 'xingchiapi/gpt-6.1-sol', reasoningEffort: 'xhigh' };

function fixture(t, options = {}) {
  const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-runtime-validation-')));
  t.after(() => {
    for (const key of runtimes.keys()) if (key === workspace || key.startsWith(workspace + path.sep)) runtimes.delete(key);
    const intended = fs.realpathSync(workspace);
    assert.ok(intended.startsWith(path.join(fs.realpathSync(os.tmpdir()), 'android-runtime-validation-')));
    fs.rmSync(intended, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(workspace, 'business.mjs'), 'untouched\n');
  const checkCode = ["import value from './app.mjs';", options.stderrDiagnostic ? `process.stderr.write(${JSON.stringify(options.stderrDiagnostic)});` : '', 'process.stdout.write(JSON.stringify({value:value()}));'].filter(Boolean).join(' ');
  const command = { id: 'fixed-value', validation: true, argv: [process.execPath, '--input-type=module', '-e', checkCode], roles: ['android-state', 'candidate-verifier'], writableRoots: [] };
  const commands = [command];
  const input = { files: { 'app.mjs': 'export default () => 1;\n' }, prompt: 'Implement exactly the frozen value behavior.' };
  const assertionSpec = [{ id: 'value-is-two', checkId: command.id, operator: 'json-equals', path: ['value'], expected: 2 }];
  const fixed = { id: 'fixed-value-case', kind: options.kind ?? 'mechanism', repetitions: options.repetitions ?? 1, input, inputHash: digest(input), assertionSpec, assertionsHash: digest(assertionSpec), assertions: ['value-is-two'], checkIds: [command.id], route, toolConfig: { confinement: 'full' }, environment: options.environment ?? validationEnvironment() };
  fixed.environmentHash = digest(fixed.environment);
  fixed.toolsHash = validationToolsHash(commands, fixed.checkIds, fixed.toolConfig);
  const cases = Array.from({ length: options.caseCount ?? 1 }, (_, index) => {
    if (index === 0) return fixed;
    const item = structuredClone(fixed);
    item.id = `${fixed.id}-${index + 1}`;
    item.input.files['case.txt'] = `Frozen mechanism scenario ${index + 1}\n`;
    item.inputHash = digest(item.input);
    return item;
  });
  const setup = { commands, validationPolicy: { version: 'runtime-fixed-v1', cases } };
  const session = { header: { id: 'lead-root', cwd: workspace }, seq: 10, snapshotEvents: () => [], requestHeader: () => ({ config: route }) };
  const agent = { id: 'lead-root', session }, starts = [], checks = [], snapshots = new Map();
  const ctx = {
    logger: { warn() {} },
    workingDirectory: { get: session => session.header.cwd, ensure: async agent => agent.session.header.cwd },
    llm: { resolveCallConfig: async config => config },
    sessionQuery: { readSession: async id => snapshots.get(id) },
    sandbox: { confine: async (argv, policy) => {
      checks.push({ argv, policy });
      const roots = [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])];
      const profile = '(version 1) (allow default) (deny file-write*) (allow file-write* (literal "/dev/null") ' +
        roots.map(root => `(subpath ${JSON.stringify(root)})`).join(' ') + ')';
      return { argv: ['sandbox-exec', '-p', profile, '--', ...argv], enforcement: options.enforcement ?? 'full' };
    } },
    subagents: {
      resolveMaxDepth: value => value,
      startActivation: async spec => {
        starts.push(spec);
        if (options.startError) throw new Error('actual provider start failure');
        const variant = path.basename(spec.cwd);
        const child = { id: spec.childId, session: { header: { id: spec.childId, cwd: spec.cwd, parentSession: agent.id } } };
        const isolated = runtimeFor(ctx, child);
        assert.notEqual(isolated.controller, runtime.controller);
        assert.equal(isolated.workspace, spec.cwd);
        assert.equal(isolated.validationParent, runtime);
        if (variant === 'candidate' && !options.regression) {
          assert.equal(isolated.assertFile(child, 'app.mjs', true), 'app.mjs');
          fs.writeFileSync(path.join(spec.cwd, 'app.mjs'), 'export default () => 2;\n');
        }
        if (variant === 'judge') assert.throws(() => isolated.assertFile(child, 'app.mjs', true));
        assert.throws(() => isolated.assertFile(child, path.join(workspace, 'business.mjs')));
        snapshots.set(spec.childId, {
          session: { id: spec.childId, cwd: options.wrongCwd ? workspace : spec.cwd, parentSession: agent.id },
          events: [
            { seq: 0, type: 'user/message', data: { id: 'actual-message', content: spec.prompt } },
            { seq: 1, type: 'assistant/message', data: { message: { source: { provider: spec.agentOptions.provider, model: options.wrongModel ? 'wrong-model' : spec.agentOptions.model }, content: [{ type: 'text', text: 'Observed the frozen behavior.' }] } } },
            { seq: 2, type: 'turn/end', data: { reason: { kind: 'completed' } } },
          ],
        });
        const changedPaths = variant === 'candidate' && !options.regression ? [{ path: 'app.mjs', hash: digest(fs.readFileSync(path.join(spec.cwd, 'app.mjs'))) }] : [];
        const acceptance = variant === 'judge' && !options.missingJudgeDecision
          ? { status: options.judgeStatus ?? 'passed', assertions: { 'value-is-two': true }, evidence: ['app.mjs: independently inspected frozen value behavior'] }
          : undefined;
        const actualReport = { ...report, changedPaths, ...(acceptance ? { acceptance } : {}) };
        return { childId: spec.childId, name: spec.name, messageId: 'actual-message', result: Promise.resolve({ stopReason: 'completed', output: options.missingReport ? [{ type: 'text', text: 'No report' }] : [{ type: 'text', text: JSON.stringify(actualReport) }] }) };
      },
    },
  };
  const runtime = new AndroidRuntime(ctx, workspace, setup);
  // Comparison lifecycle fixtures start after the human confirmation checkpoint.
  runtime.controller.store.transaction(state => { state.modelPoolConfirmations = { [agent.id]: { token: confirmationSnapshot(runtime, agent).token } }; });
  runtimes.set(workspace, runtime);
  const parent = runtime.releases.resolve('android-state');
  const candidate = runtime.releases.propose({ roleId: parent.roleId, version: 'v0004', parentHash: parent.hash, files: { ...parent.files, 'SKILL.md': parent.files['SKILL.md'] + '\nUse the fixed value method.\n' }, authorId: 'evaluator-author', reason: 'Observed fixed-case method gap' });
  return { workspace, runtime, ctx, agent, setup, fixed, cases, candidate, parent, starts, checks };
}

function scope(ctx, group) {
  const definitions = new Map(), guards = [];
  apply({ ...ctx, on: () => () => {}, effect: callback => callback(), systemPrompt: { section: () => () => {} }, tools: { getAll: () => [], restrict: () => () => {}, guard: guard => { guards.push(guard); return () => {}; }, register: definition => { definitions.set(definition.name, definition); return () => {}; } } }, { group });
  return { definitions, guards, call: (name, args, agent) => definitions.get(name).execute(args, { agent, signal: new AbortController().signal }) };
}

test('lead tools reach trusted isolated comparison, real checker logs, validation and publication', async t => {
  const f = fixture(t), lead = scope(f.ctx, 'lead');
  assert.ok(f.runtime.validationBridge instanceof ValidationBridge);
  const comparison = await lead.call('android_prepare_comparison', { candidateId: f.candidate.id, caseId: f.fixed.id }, f.agent);
  const completed = await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
  assert.equal(Object.keys(completed.observationIds).length, 3);
  assert.equal(f.starts.length, 3);
  assert.equal(new Set(f.starts.map(item => item.cwd)).size, 3);
  assert.equal(new Set(f.starts.map(item => item.childId)).size, 3);
  assert.deepEqual(f.starts.map(item => item.agentPreset), ['fused-android-engineering-v0001', 'fused-android-engineering-v0001', 'fused-android-qa-v0001']);
  assert.ok(f.starts[1].prompt[0].text.includes(f.candidate.files['SKILL.md']));
  assert.ok(f.starts.every(item => item.delivery === 'caller' && item.maxDepth === 1));
  assert.equal(f.checks.length, 3);
  assert.ok(f.checks.every(item => item.policy.mode === 'workspace-write' && item.policy.workspaceRoot.startsWith(f.workspace + '/.dsh/android-team/comparisons/') && item.policy.additionalWritableRoots.length === 0));
  const candidateController = f.runtime.controllerFor(comparison.manifest.variants.candidate.workDir);
  const candidateAttempt = candidateController.getAttempt(completed.bindings.candidate.attemptId);
  assert.equal(candidateAttempt.validationOnly, true);
  assert.equal(candidateAttempt.validationStatus, 'unverified');
  assert.notEqual(candidateAttempt.release.verified, true);
  assert.equal(candidateAttempt.meta, true);
  assert.equal(candidateController.queue.list().length, 0);
  assert.equal(f.runtime.controller.queue.list().length, 0);
  assert.equal(Object.values(f.runtime.controller.getState().attempts).length, 0);
  const check = candidateAttempt.evidence.find(item => item.value.kind === 'validation-check').value.result;
  assert.equal(check.runnerRecord.stdout, '{"value":2}');
  assert.equal(check.stdout, check.runnerRecord.stdout);
  assert.equal(typeof check.stderr, 'string');
  assert.ok(check.output.includes(check.stdout));
  assert.equal(check.commandHash, digest(f.setup.commands[0]));
  assert.equal(check.environmentHash, f.fixed.environmentHash);
  assert.ok(check.runnerRecord.descendantsStopped);
  assert.equal(check.sourceChanged, false);
  assert.ok(check.hostCheckAttemptId);
  assert.throws(() => f.runtime.releases.publish(f.candidate.id), /fixed-case validation/);
  assert.equal((await lead.call('android_validate', { candidateId: f.candidate.id }, f.agent)).status, 'verified');
  assert.equal((await lead.call('android_publish', { candidateId: f.candidate.id }, f.agent)).validationLevel, 'mechanism_only');
  assert.equal(fs.readFileSync(path.join(f.workspace, 'business.mjs'), 'utf8'), 'untouched\n');
  await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
  assert.equal(f.starts.length, 3);
  assert.equal(f.checks.length, 3);
});

test('JSON validation reads stdout and preserves stderr diagnostics through publication', async t => {
  const diagnostic = 'SecCodeCheckValidity: simulated signature warning\n';
  const f = fixture(t, { stderrDiagnostic: diagnostic }), lead = scope(f.ctx, 'lead');
  const comparison = await lead.call('android_prepare_comparison', { candidateId: f.candidate.id, caseId: f.fixed.id }, f.agent);
  const completed = await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
  const raw = f.runtime.validationBridge.buildReport(f.candidate.id), run = raw.cases[0].runs[0];
  assert.equal(run.baseline.assertions['value-is-two'], false);
  assert.equal(run.candidate.assertions['value-is-two'], true, 'stderr diagnostics must not invalidate the JSON stdout assertion');
  assert.equal(run.judge.assertions['value-is-two'], true);
  for (const variant of ['baseline', 'candidate', 'judge']) {
    const controller = f.runtime.controllerFor(comparison.manifest.variants[variant].workDir);
    const attempt = controller.getAttempt(completed.bindings[variant].attemptId);
    const result = attempt.evidence.find(item => item.value.kind === 'validation-check').value.result;
    assert.equal(result.stdout, variant === 'baseline' ? '{"value":1}' : '{"value":2}');
    assert.ok(result.stderr.includes(diagnostic), 'the original diagnostic remains in the recorded stderr');
    assert.ok(result.output.includes(diagnostic), 'combined logs retain diagnostics for review');
    assert.ok(result.output.includes(result.stdout));
    assert.equal(result.runnerRecord.stdout, result.stdout);
    assert.equal(result.runnerRecord.stderr, result.stderr);
  }
  assert.equal((await lead.call('android_validate', { candidateId: f.candidate.id }, f.agent)).status, 'verified');
  assert.equal((await lead.call('android_publish', { candidateId: f.candidate.id }, f.agent)).validationLevel, 'mechanism_only');
});

test('frozen runtime policy and checker configuration survive restart and reject drift or raw forged evidence', async t => {
  const f = fixture(t), comparison = f.runtime.prepareComparison(f.agent, f.candidate.id, f.fixed.id);
  await f.runtime.runComparison(f.agent, comparison.id, new AbortController().signal);
  assert.throws(() => { f.runtime.commands[0].argv[0] = '/bin/false'; }, TypeError);
  assert.throws(() => { f.runtime.releases.policy.cases[0].input.files['app.mjs'] = 'changed'; }, TypeError);
  const restored = new AndroidRuntime(f.ctx, f.workspace);
  assert.equal(restored.releases.policyHash, f.runtime.releases.policyHash);
  assert.equal(restored.validateCandidate(f.agent, f.candidate.id).status, 'verified');
  const changed = structuredClone(f.setup); changed.validationPolicy.cases[0].assertionsHash = digest('changed assertions');
  assert.throws(() => new AndroidRuntime(f.ctx, f.workspace, changed), error => error.code === 'SETUP_HASH_MISMATCH');
  changed.validationPolicy.cases[0].assertionsHash = f.fixed.assertionsHash; changed.validationPolicy.version = 'changed-policy';
  assert.throws(() => new AndroidRuntime(f.ctx, f.workspace, changed), error => error.code === 'SETUP_DRIFT');
  assert.throws(() => new AndroidRuntime(f.ctx, f.workspace, { commands: [] }), /checks already frozen/);
  assert.equal(restored.releases.evidenceVerifier({ evidenceId: 'forged', passed: true, sha256: digest('invented') }, {}), false);
  assert.throws(() => restored.validationBridge.recordTrustedObservation({ passed: true }), /Host runner/);
  assert.throws(() => restored.controllerFor(f.workspace), /Unknown isolated/);
  assert.throws(() => restored.comparisonFor({ ...f.agent, id: 'other-lead' }, comparison.id), /another lead/);
  assert.throws(() => restored.prepareComparison({ ...f.agent, session: { ...f.agent.session, header: { parentSession: 'parent' } } }, f.candidate.id, f.fixed.id), /root lead/);
});

for (const [name, options, expected] of [
  ['missing structured execution report', { missingReport: true }, /complete report/],
  ['wrong real session cwd', { wrongCwd: true }, /workspace\/lineage/],
  ['wrong observed model route', { wrongModel: true }, /Observed session model/],
  ['partial sandbox enforcement', { enforcement: 'partial' }, /Full command confinement/],
  ['wrong actual environment', { environment: { ...validationEnvironment(), runtime: 'invented' } }, /environment differs/],
  ['provider startup failure', { startError: true }, /provider start failure/],
  ['CLI-only Android evidence', { kind: 'android' }, /authenticated GUI/],
]) test(`runtime refuses ${name} without certifying or publishing`, async t => {
  const f = fixture(t, options), comparison = f.runtime.prepareComparison(f.agent, f.candidate.id, f.fixed.id);
  await assert.rejects(f.runtime.runComparison(f.agent, comparison.id, new AbortController().signal), expected);
  assert.equal(f.runtime.releases.getCandidate(f.candidate.id).status, 'proposed');
  assert.throws(() => f.runtime.releases.publish(f.candidate.id), /fixed-case validation/);
  assert.equal(f.runtime.controller.queue.list().length, 0);
});

test('validation probe without stop proof keeps its Host check quarantined across cold recovery', { skip: process.platform !== 'darwin' }, async t => {
  const f = fixture(t), comparison = f.runtime.prepareComparison(f.agent, f.candidate.id, f.fixed.id);
  let launches = 0;
  const mock = t.mock.method(childProcess, 'spawn', () => {
    launches++;
    const child = new EventEmitter();
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.stdio = [child.stdin, child.stdout, child.stderr, new PassThrough()];
    child.unref = () => {};
    process.nextTick(() => {
      child.stdio[3].write(JSON.stringify({ event: 'result', code: null, termination: 'supervisor-error',
        descendantsStopped: false, stopProof: 'unverified', cleanupError: 'simulated validation probe stop failure' }) + '\n');
      child.emit('close', 0);
    });
    return child;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(f.runtime.runComparison(f.agent, comparison.id, new AbortController().signal), error => {
      assert.equal(error.code, 'CHECK_CLEANUP_FAILED');
      assert.equal(error.check.descendantsStopped, false);
      assert.equal(error.check.stopProof, 'unverified');
      assert.equal(error.check.passed, false);
      return true;
    });
  } finally { mock.mock.restore(); syncBuiltinESMExports(); }
  assert.equal(launches, 1, 'an unconfirmed capability probe must never launch the frozen target');
  const workDir = comparison.manifest.variants.baseline.workDir;
  const controller = f.runtime.controllerFor(workDir);
  const checks = Object.values(controller.getState().attempts).filter(attempt => attempt.hostCheck === true);
  assert.equal(checks.length, 1);
  const attempt = checks[0], leases = Object.values(attempt.checkRuns);
  assert.equal(attempt.runStatus, 'error');
  assert.equal(attempt.resourcesHeld, true);
  assert.equal(attempt.resourceStatus, 'quarantined');
  assert.equal(leases.length, 1);
  assert.equal(leases[0].status, 'cleanup_failed');
  assert.equal(leases[0].stopped, false);
  assert.match(leases[0].evidence[0].cleanupError, /simulated validation probe stop failure/);
  const restored = new AndroidRuntime(f.ctx, f.workspace), cold = restored.controllerFor(workDir);
  cold.recover({ observations: [{ attemptId: attempt.id, stopped: true, status: 'error' }] });
  cold.finishRun(attempt.id, { status: 'error', resourcesSafe: true });
  const recovered = cold.getAttempt(attempt.id);
  assert.equal(recovered.checkRuns[leases[0].id].status, 'cleanup_failed');
  assert.equal(recovered.resourcesHeld, true);
  assert.equal(recovered.resourceStatus, 'quarantined');
  assert.throws(() => cold.releaseResources(attempt.id, {
    actorStopped: true, resourcesReady: true, evidence: ['DSH actor stopped; resource readiness alone is not a native stop proof'],
  }), error => error.code === 'CHECK_CLEANUP_REQUIRED');
});

test('lead tools aggregate two cases and two repetitions with fresh independent judges across restart', async t => {
  const f = fixture(t, { caseCount: 2, repetitions: 2 }), lead = scope(f.ctx, 'lead');
  const comparisons = [];
  for (const fixed of f.cases) for (let repetition = 0; repetition < fixed.repetitions; repetition++) {
    const comparison = await lead.call('android_prepare_comparison', { candidateId: f.candidate.id, caseId: fixed.id, repetition }, f.agent);
    await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
    comparisons.push(comparison);
  }
  assert.equal(f.starts.length, 12);
  assert.equal(new Set(f.starts.map(item => item.childId)).size, 12);
  assert.equal(new Set(f.starts.map(item => item.cwd)).size, 12);
  assert.equal(f.checks.length, 12);
  assert.ok(f.starts.filter(item => path.basename(item.cwd) === 'judge').every(item => item.prompt[0].text.includes('acceptance:')));
  const restored = new AndroidRuntime(f.ctx, f.workspace);
  const validated = restored.validateCandidate(f.agent, f.candidate.id);
  assert.equal(validated.status, 'verified');
  const aggregate = validated.validations.at(-1).report;
  assert.equal(aggregate.format, 'independent-judges-v1');
  assert.equal(aggregate.actorId, undefined);
  assert.equal(aggregate.judgeActorIds.length, 4);
  assert.throws(() => restored.validateCandidate({ ...f.agent, id: 'foreign-root' }, f.candidate.id), /independently owned/);
  assert.equal(restored.releases.publish(f.candidate.id).validationLevel, 'mechanism_only');
  assert.equal(fs.readFileSync(path.join(f.workspace, 'business.mjs'), 'utf8'), 'untouched\n');
});

for (const options of [{ judgeStatus: 'failed' }, { missingJudgeDecision: true }]) {
  test(`lead validation honors an independent judge ${options.judgeStatus ?? 'missing decision'} despite passing checks`, async t => {
    const f = fixture(t, options), lead = scope(f.ctx, 'lead');
    const comparison = await lead.call('android_prepare_comparison', { candidateId: f.candidate.id, caseId: f.fixed.id }, f.agent);
    await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
    const raw = f.runtime.validationBridge.buildReport(f.candidate.id);
    assert.ok(raw.cases[0].runs[0].candidate.assertions['value-is-two']);
    assert.ok(raw.cases[0].runs[0].judge.assertions['value-is-two']);
    await assert.rejects(lead.call('android_validate', { candidateId: f.candidate.id }, f.agent));
    assert.throws(() => f.runtime.releases.publish(f.candidate.id), /fixed-case validation/);
  });
}

test('lead publication reauthenticates observed artifacts after validation', async t => {
  const f = fixture(t), lead = scope(f.ctx, 'lead');
  const comparison = await lead.call('android_prepare_comparison', { candidateId: f.candidate.id, caseId: f.fixed.id }, f.agent);
  await lead.call('android_run_comparison', { comparisonId: comparison.id }, f.agent);
  await lead.call('android_validate', { candidateId: f.candidate.id }, f.agent);
  fs.writeFileSync(path.join(comparison.manifest.variants.candidate.workDir, 'app.mjs'), 'export default () => 99;\n');
  await assert.rejects(lead.call('android_publish', { candidateId: f.candidate.id }, f.agent), /authenticate|artifact|trusted/i);
  assert.equal(f.runtime.releases.resolve('android-state').hash, f.parent.hash);
});

test('only lead scope has preparation, execution, validation and publication controls', () => {
  const ctx = {};
  for (const group of ['lead', 'design', 'engineering', 'qa', 'review', 'evaluator']) {
    const tools = scope(ctx, group).definitions;
    for (const name of ['android_prepare_comparison', 'android_run_comparison', 'android_validate', 'android_publish']) assert.equal(tools.has(name), group === 'lead', `${group}: ${name}`);
    assert.equal(tools.has('recordTrustedObservation'), false);
    for (const name of ['android_prepare_comparison', 'android_run_comparison', 'android_validate']) if (tools.has(name)) {
      assert.equal(tools.get(name).parameters.additionalProperties, false);
      assert.equal(Object.hasOwn(tools.get(name).parameters.properties, 'report'), false);
    }
  }
});


test('comparison cannot launch when business and evaluator reservations fill the shared quota',async t=>{
 const f=fixture(t),r=f.runtime,c=r.prepareComparison(f.agent,f.candidate.id,f.fixed.id);
 const business=r.slots.reserve('business',f.agent.id),evaluator=r.slots.reserve('evaluator',f.agent.id);
 await assert.rejects(r.runComparison(f.agent,c.id),/CONCURRENCY_LIMIT/);assert.equal(f.starts.length,0);
 r.slots.release(evaluator.id);await r.runComparison(f.agent,c.id);assert.equal(f.starts.length,3);
 assert.equal(r.slots.list().length,1);assert.equal(r.slots.list()[0].id,business.id);
});


test('model configuration saved during a fixed comparison leaves all arms pinned and history valid',async t=>{
 const f=fixture(t),original=f.ctx.subagents.startActivation;
 let saved=false;
 f.ctx.subagents.startActivation=async spec=>{
  if(!saved){
   saved=true;const view=readModelPool(f.workspace,f.agent);
   saveModelPool(f.workspace,f.agent,{routing:{routes:[{id:'disabled-current',provider:route.provider,model:route.model,status:'disabled',roles:['*']}],allowCurrentSessionFallback:false},expectedToken:view.token});
  }
  return original(spec);
 };
 const comparison=f.runtime.prepareComparison(f.agent,f.candidate.id,f.fixed.id);
 const completed=await f.runtime.runComparison(f.agent,comparison.id);
 assert.equal(Object.keys(completed.observationIds).length,3);
 assert.equal(f.starts.length,3);
 assert(f.starts.every(spec=>spec.agentOptions.model===route.model));
 assert.equal(f.runtime.validateCandidate(f.agent,f.candidate.id).status,'verified');
 assert.equal(readModelPool(f.workspace,f.agent).routing.routes[0].status,'disabled');
});

test('invalidated model configuration before comparison reservation cannot leak a shared slot',async t=>{
 const f=fixture(t),comparison=f.runtime.prepareComparison(f.agent,f.candidate.id,f.fixed.id);
 f.runtime.modelSnapshot=()=>{throw new Error('model configuration unavailable');};
 await assert.rejects(f.runtime.runComparison(f.agent,comparison.id),/configuration unavailable/);
 assert.equal(f.runtime.slots.list().length,0);assert.equal(f.starts.length,0);
});
