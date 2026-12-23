import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AndroidRuntime, runtimes } from '../runtime/adapter.mjs';
import { confirmModelPool, modelPoolConfirmation, requireModelPoolConfirmation } from '../runtime/model-pool-confirmation.mjs';
import { apply } from '../scope.mjs';

const model = { provider: 'authorized-provider', model: 'authorized-model' };
function fixture(t) {
  const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-pool-confirm-')));
  let runtime;
  t.after(() => {
    runtimes.delete(workspace);
    runtime?._stopEvaluationHeartbeat();
    const target = fs.realpathSync(workspace);
    assert.ok(target.startsWith(path.join(fs.realpathSync(os.tmpdir()), 'android-pool-confirm-')));
    fs.rmSync(target, { recursive: true, force: true });
  });
  const calls = [], starts = [], definitions = new Map();
  const session = { header: { id: 'root', cwd: workspace }, snapshotEvents: () => [], requestHeader: () => ({ config: model }) };
  const agent = { id: 'root', session };
  const ctx = {
    workingDirectory: { get: () => workspace, ensure: async () => workspace },
    llm: { resolveCallConfig: async value => value },
    sessionQuery: {}, subagents: { resolveMaxDepth: n => n, startActivation: async spec => { starts.push(spec); throw new Error('unexpected launch'); } },
    tools: { getAll: () => [], register: tool => { definitions.set(tool.name, tool); return () => {}; }, guard: () => () => {} },
    systemPrompt: { section: () => () => {} }, on() {}, effect: callback => callback(),
    userQuestions: { ask: async request => { calls.push(request); return { answers: [{ id: request.questions[0].id, selected: [request.questions[0].options[0].label] }] }; } },
  };
  const setup = { routing: { routes: [{ ...model, id: 'preferred', status: 'enabled', qualityRank: 9, roles: ['android-state'] }], allowCurrentSessionFallback: false } };
  fs.writeFileSync(path.join(workspace, '.android-team.json'), JSON.stringify(setup));
  runtime = new AndroidRuntime(ctx, workspace, setup);
  runtimes.set(workspace, runtime);
  return { runtime, ctx, agent, calls, starts, definitions, workspace };
}

test('initialization uses session-authorized models without questions or confirmation ledger writes', async t => {
  const f = fixture(t); apply(f.ctx, { group: 'lead' });
  const execute = () => f.definitions.get('android_init').execute({}, { agent:f.agent, signal:new AbortController().signal });
  const first = await execute();
  assert.equal(first.modelConfirmation.required, false);
  assert.equal(first.context.compactionAvailable, false);
  assert.ok(first.leadRelease.method);
  delete f.ctx.userQuestions;
  await execute();
  assert.equal(f.calls.length, 0);
  assert.equal(f.runtime.controller.getState().modelPoolConfirmations, undefined);
  assert.equal(modelPoolConfirmation(f.runtime, f.agent).mode, 'session-authorized');
  assert.doesNotThrow(() => requireModelPoolConfirmation(f.runtime, f.agent));
  assert.equal(f.starts.length, 0);
});

test('initialization cancellation still aborts and invalid session identity still fails', async t => {
  const f = fixture(t), cancellation = new AbortController(); cancellation.abort();
  await assert.rejects(confirmModelPool(f.runtime, f.agent, cancellation.signal), { name:'AbortError' });
  assert.throws(() => modelPoolConfirmation(f.runtime, {id:'invalid'}));
  assert.equal(f.calls.length, 0);
});

test('authorization revoked while route resolution waits blocks dispatch before attempt or activation', async t => {
  const f = fixture(t);
  await confirmModelPool(f.runtime, f.agent);
  let resolveConfig;
  f.ctx.llm.resolveCallConfig = () => new Promise(resolve => { resolveConfig = resolve; });
  const pending = f.runtime.dispatch(f.agent, {
    roleId: 'android-state', routeId: 'preferred', task: {
      id: 'authorization-race', objective: 'Implement one state transition', deliverable: 'state reducer', ac: ['AC-one'], dependencies: [],
      baseline: 'fixed-input', scope: { read: ['src/'], write: ['src/state.mjs'], forbid: [] }, contracts: { input: 'frozen-login-v1', output: 'state-v1', frozen: true },
      selfTests: ['state-case'], integrationOwner: 'integrator', seams: ['state-to-page'], resources: [],
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  f.agent.session.snapshotEvents = () => [{ type: 'subagent/model-selection-policy', data: { allowedModels: [] } }];
  resolveConfig({ provider: model.provider, model: model.model });
  await assert.rejects(pending, /authorized|route/i);
  assert.equal(f.starts.length, 0);
  assert.equal(f.runtime.slots.list().length, 0);
  assert.deepEqual(f.runtime.controller.getState().attempts, {});
});

test('a child cannot initialize the root', async t => {
  const f = fixture(t);
  const child = { ...f.agent, session: { ...f.agent.session, header: { ...f.agent.session.header, parentSession: 'parent' } } };
  await assert.rejects(confirmModelPool(f.runtime, child), /Only the root lead/);
  assert.equal(f.calls.length, 0);
});

test('refreshing the pool cannot authorize a route selected before authorization changed', async t => {
  const f = fixture(t);
  await confirmModelPool(f.runtime, f.agent);
  let resolveConfig;
  f.ctx.llm.resolveCallConfig = () => new Promise(resolve => { resolveConfig = resolve; });
  const task = {
    id: 'route-race', objective: 'Implement one state transition', deliverable: 'state reducer', ac: ['AC-one'],
    dependencies: [], baseline: 'fixed-input', scope: { read: ['src/'], write: ['src/state.mjs'], forbid: [] },
    contracts: { input: 'frozen-login-v1', output: 'state-v1', frozen: true }, selfTests: ['state-case'],
    integrationOwner: 'integrator', seams: ['state-to-page'], resources: [],
  };
  const pending = f.runtime.dispatch(f.agent, { roleId: 'android-state', routeId: 'preferred', task });
  await new Promise(resolve => setImmediate(resolve));
  const nextModel = { provider: 'authorized-provider', model: 'new-authorized-model' };
  f.runtime.pool = { routes: [{ ...nextModel, id: 'next', status: 'enabled', qualityRank: 10, roles: ['android-state'] }], allowCurrentSessionFallback: false };
  f.agent.session.snapshotEvents = () => [{ type: 'subagent/model-selection-policy', data: { allowedModels: [nextModel] } }];
  await confirmModelPool(f.runtime, f.agent);
  resolveConfig({ provider: model.provider, model: model.model });
  await assert.rejects(pending, /Fixed comparison route|authorized|route/i);
  assert.equal(f.starts.length, 0);
  assert.deepEqual(f.runtime.controller.getState().attempts, {});
});
