import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply, inject } from '../panel.mjs';
import { memoryConcurrency } from './concurrency-fixture.mjs';

function fixture(t, { initiator, child = false, preset = 'fused-android-lead-v0001', presetFailure = false, missingHeader = false } = {}) {
  const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-panel-command-')));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  let command, disposed = false;
  let currentPreset = preset;
  let lookupFails = presetFailure;
  const session = { header: { ...(child ? { parentSession: 'parent' } : {}) } };
  if (missingHeader) delete session.header;
  const presetSessions = [];
  const ctx = {
    androidModelConcurrency: memoryConcurrency(),
    agents: { currentInitiator: () => initiator },
    agentPresets: { presetForSession(value) { presetSessions.push(value); if (lookupFails) throw new Error('preset lookup unavailable'); return currentPreset; } },
    workingDirectory: { get: () => workspace },
    modelController: { catalog: async () => ({
      groups: [{ id: 'test-provider', models: ['test-model', 'second', 'third', 'fourth', 'fifth'].map(id => ({ id })) }, { id: 'other-provider', models: [{ id: 'sixth' }] }],
      failures: [],
    }) },
    commands: { register(definition) { command = definition; return () => { disposed = true; }; } },
    effect(callback) { const cleanup = callback(); t.after(cleanup); },
  };
  session.snapshotEvents = () => [{ type: 'subagent/model-selection-policy', data: { allowedModels: [{ provider: 'test-provider', model: 'test-model' }] } }];
  session.requestHeader = () => ({ config: { provider: 'test-provider', model: 'test-model' } });
  const agent = { id: 'panel-session', session };
  apply(ctx);
  return { workspace, command, agent, presetSessions, disposed: () => disposed,
    setPreset: value => { currentPreset = value; },
    setPresetFailure: value => { lookupFails = value; },
    invoke: (rawInput, signal = new AbortController().signal) => command.handler({ agent, rawInput, signal }) };
}

test('panel exposes only a human command, with owned disposal and no tools dependency', t => {
  const f = fixture(t);
  assert.equal(f.command.name, 'android-model-pool');
  assert.equal(f.command.recordInput, false);
  assert.ok(inject.includes('agentPresets'));
  assert.ok(inject.includes('modelController'));
  assert.ok(!inject.includes('tools'));
  assert.equal(f.disposed(), false);
});

test('mode query is true only for the exact Android lead root preset and fails closed', async t => {
  for (const [options, expected, retryable = false] of [
    [{}, true],
    [{ preset: 'another-preset' }, false],
    [{ preset: 'fused-android-lead-v0001-extra' }, false],
    [{ child: true }, false],
    [{ preset: null }, false],
    [{ presetFailure: true }, false, true],
    [{ missingHeader: true }, false],
  ]) {
    const f = fixture(t, options);
    const reply = await f.invoke('mode');
    assert.equal(reply.kind, 'success');
    assert.deepEqual(JSON.parse(reply.text), { visible: expected, retryable });
    if (!options.child && !options.missingHeader) assert.strictEqual(f.presetSessions[0], f.agent.session);
  }
});

test('mode re-query follows same-session preset changes and recovers from Host lookup errors', async t => {
  const f = fixture(t, { preset: 'another-preset' });
  const query = async (expected, retryable = false) => {
    const reply = await f.invoke('mode');
    assert.equal(reply.kind, 'success');
    assert.deepEqual(JSON.parse(reply.text), { visible: expected, retryable });
  };
  await query(false);
  f.setPreset('fused-android-lead-v0001');
  await query(true);
  f.setPreset('another-preset');
  for (const input of ['read', 'sync', 'save {}', 'concurrency-save {}']) {
    const reply = await f.invoke(input);
    assert.equal(reply.kind, 'error');
    assert.match(JSON.parse(reply.text).message, /Android lead root session/);
  }
  f.setPreset('fused-android-lead-v0001');
  f.setPresetFailure(true);
  await query(false, true);
  f.setPresetFailure(false);
  await query(true);
  assert.ok(f.presetSessions.every(session => session === f.agent.session));
});

test('read and save fail closed outside the exact Android lead root preset', async t => {
  for (const options of [{ preset: 'another-preset' }, { child: true }, { presetFailure: true }, { missingHeader: true }]) {
    const f = fixture(t, options);
    for (const input of ['read', 'sync', 'save {}', 'concurrency-save {}']) {
      const reply = await f.invoke(input);
      assert.equal(reply.kind, 'error');
      assert.match(JSON.parse(reply.text).message, /Android lead root session/);
      assert.deepEqual(fs.readdirSync(f.workspace), []);
    }
  }
});

test('human read and save return the same model-pool snapshot contract', async t => {
  const f = fixture(t);
  const reply = await f.invoke('read');
  assert.equal(reply.kind, 'success');
  const view = JSON.parse(reply.text);
  assert.equal(view.workspace, f.workspace);
  assert.equal(view.initialized, false);
  assert.deepEqual(fs.readdirSync(f.workspace), []);
  const routing = { routes: [{ id: 'preferred', provider: 'test-provider', model: 'test-model', status: 'enabled', roles: ['*'], qualityRank: 100 }], allowCurrentSessionFallback: true };
  const saved = await f.invoke('save ' + JSON.stringify({ routing, expectedToken: view.token }));
  assert.equal(saved.kind, 'success');
  assert.equal(JSON.parse(saved.text).saved, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.workspace, '.android-models.json'), 'utf8')).routing, routing);
});

test('sync discovers the full DSH catalog beyond three project routes without changing authorization or files', async t => {
  const f = fixture(t);
  const routing = { routes: ['test-model', 'second', 'third'].map((model, i) => ({ id: `existing-${i}`, provider: 'test-provider', model, status: 'enabled', qualityRank: 30 - 10 * i, roles: ['*'] })), allowCurrentSessionFallback: false };
  const file = path.join(f.workspace, '.android-team.json');
  const before = JSON.stringify({ routing });
  fs.writeFileSync(file, before);
  const events = JSON.stringify(f.agent.session.snapshotEvents());
  const reply = await f.invoke('sync');
  assert.equal(reply.kind, 'success');
  const result = JSON.parse(reply.text);
  assert.equal(result.catalog.models.length, 6);
  assert.ok(result.catalog.models.some(row => row.provider === 'other-provider' && row.model === 'sixth'));
  assert.equal(result.authorized.length, 1);
  assert.deepEqual(result.routing, routing);
  assert.equal(JSON.stringify(f.agent.session.snapshotEvents()), events);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  assert.deepEqual(fs.readdirSync(f.workspace), ['.android-team.json']);
  const unauthorized = await f.invoke('save ' + JSON.stringify({ expectedToken: result.token, routing: { ...routing, routes: [...routing.routes, { id: 'catalog-only', provider: 'other-provider', model: 'sixth', status: 'enabled' }] } }));
  assert.equal(unauthorized.kind, 'error');
  assert.equal(JSON.parse(unauthorized.text).code, 'MODEL_POOL_UNAUTHORIZED');
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('agent-initiated and child-session commands cannot mutate routing', async t => {
  for (const options of [{ initiator: { id: 'model-caller' } }, { child: true }]) {
    const f = fixture(t, options);
    for (const input of ['sync', 'save {}', 'concurrency-save {}']) {
      const result = await f.invoke(input);
      assert.equal(result.kind, 'error');
      assert.match(JSON.parse(result.text).message, /user-only|root session/);
      assert.deepEqual(fs.readdirSync(f.workspace), []);
    }
  }
});

test('invalid, oversized and aborted requests return explicit errors without writes', async t => {
  const f = fixture(t);
  for (const input of ['unknown', 'save {', 'save {"routing":{},"extra":true}', 'save ' + ' '.repeat(131073)]) {
    const reply = await f.invoke(input);
    assert.equal(reply.kind, 'error');
    assert.equal(typeof JSON.parse(reply.text).message, 'string');
  }
  const ac = new AbortController(); ac.abort(new Error('cancelled by user'));
  const result = await f.invoke('read', ac.signal);
  assert.equal(result.kind, 'error');
  assert.match(JSON.parse(result.text).message, /cancelled/);
  assert.deepEqual(fs.readdirSync(f.workspace), []);
});

test('stale save reports a CAS error and preserves the committed configuration', async t => {
  const f = fixture(t);
  const view = JSON.parse((await f.invoke('read')).text);
  const routing = { routes: [], allowCurrentSessionFallback: true };
  assert.equal((await f.invoke('save ' + JSON.stringify({ routing, expectedToken: view.token }))).kind, 'success');
  const before = fs.readFileSync(path.join(f.workspace, '.android-models.json'), 'utf8');
  const rejected = await f.invoke('save ' + JSON.stringify({ routing: { ...routing, allowCurrentSessionFallback: false }, expectedToken: view.token }));
  assert.equal(rejected.kind, 'error');
  assert.match(JSON.parse(rejected.text).code, /CAS/);
  assert.equal(fs.readFileSync(path.join(f.workspace, '.android-models.json'), 'utf8'), before);
});


test('shared concurrency commands persist independently of routing or model authorization with CAS', async t => {
  const f = fixture(t), view = JSON.parse((await f.invoke('read')).text), events = JSON.stringify(f.agent.session.snapshotEvents());
  const limits = [{ provider: 'other-channel', model: 'not-authorized', limit: 1 }];
  const input = 'concurrency-save ' + JSON.stringify({ limits, expectedToken: view.concurrency.token });
  const saved = await f.invoke(input); assert.equal(saved.kind, 'success');
  assert.deepEqual(JSON.parse(saved.text).concurrency.limits, limits);
  assert.deepEqual(fs.readdirSync(f.workspace), []);
  assert.equal(JSON.stringify(f.agent.session.snapshotEvents()), events);
  const reread = JSON.parse((await f.invoke('read')).text);
  assert.deepEqual(reread.routing, view.routing); assert.deepEqual(reread.authorized, view.authorized);
  assert.equal(JSON.parse((await f.invoke(input)).text).code, 'MODEL_CONCURRENCY_CAS');
  for (const request of [{ limits: [{ ...limits[0], limit: 0 }], expectedToken: reread.concurrency.token }, { limits: [], expectedToken: reread.concurrency.token, extra: true }]) {
    assert.equal((await f.invoke('concurrency-save ' + JSON.stringify(request))).kind, 'error');
  }
});
