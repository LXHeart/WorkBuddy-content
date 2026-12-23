import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../panel.mjs';
import { JSONStore } from '../lib/store.mjs';
import { AndroidRuntime } from '../runtime/adapter.mjs';
import { openSetup } from '../runtime/setup.mjs';
import { readModelPool, saveModelPool } from '../runtime/model-pool-settings.mjs';
import { normalizeRouting, routeAvailability, selectRoute, assertFixedRoute } from '../runtime/routing.mjs';

const engineer = { id: 'engineer', provider: 'p', model: 'engineer', status: 'enabled', roles: ['android-state'], qualityRank: 20 };
const qa = { id: 'qa', provider: 'p', model: 'qa', status: 'enabled', roles: ['qa-android'], qualityRank: 10 };
const routing = (routes = [engineer, qa]) => ({ routes: structuredClone(routes), allowCurrentSessionFallback: false });
function fixture(t, pool = routing()) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-pool-review-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const config = { schemaVersion: 1, commands: [], validationPolicy: { version: 'v1', cases: [] }, routing: pool };
  const file = path.join(root, '.android-team.json');
  fs.writeFileSync(file, JSON.stringify(config));
  const agent = { id: 'lead', session: {
    header: { id: 'lead', cwd: root },
    snapshotEvents: () => [{ type: 'subagent/model-selection-policy', data: { allowedModels: [engineer, qa] } }],
    requestHeader: () => ({ config: { provider: engineer.provider, model: engineer.model } }),
  } };
  return { root, config, file, agent };
}

test('panel applies future model preferences without touching active-work leases', async t => {
  const { root, config, file, agent } = fixture(t);
  const store = new JSONStore({ stateDir: path.join(root, '.dsh/android-team/controller') });
  openSetup(root, config, { store, roleIds: ['android-state', 'qa-android'] });
  store.transaction(state => { state.attempts = { live: { id: 'live', runStatus: 'running', resourcesHeld: true, checkRuns: {} } }; });
  const view = readModelPool(root, agent), before = fs.readFileSync(file);
  let command;
  apply({
    agents: { currentInitiator: () => null },
    agentPresets: { presetForSession: () => 'fused-android-lead-v0001' },
    workingDirectory: { get: () => root },
    commands: { register(definition) { command = definition; return () => {}; } },
    effect(callback) { t.after(callback()); },
  });
  const response = await command.handler({ agent, rawInput: 'save ' + JSON.stringify({
    routing: routing([{ ...engineer, qualityRank: 30 }, qa]), expectedToken: view.token,
  }), signal: new AbortController().signal });
  assert.equal(response.kind, 'success');
  const result = JSON.parse(response.text);
  assert.equal(result.appliesTo, 'next-dispatch');
  assert.equal(store.read(state => state.attempts.live.resourcesHeld), true);
  assert.equal(store.read(state => state.attempts.live.runStatus), 'running');
  assert.deepEqual(fs.readFileSync(file), before);
});

test('human save rejects an enabled empty role selection without broadening it to all roles', t => {
  const { root, file, agent } = fixture(t, routing([engineer]));
  const view = readModelPool(root, agent), before = fs.readFileSync(file);
  assert.throws(() => saveModelPool(root, agent, {
    routing: routing([{ ...engineer, roles: [] }]), expectedToken: view.token,
  }), error => error.code === 'MODEL_POOL_ROLE');
  assert.deepEqual(fs.readFileSync(file), before);
  assert.equal(readModelPool(root, agent).token, view.token);

  const saved = saveModelPool(root, agent, {
    routing: routing([{ ...engineer, roles: ['*'] }]), expectedToken: view.token,
  });
  assert.equal(saved.saved, true);
  assert.equal(selectRoute(readModelPool(root, agent).routing, agent, 'evaluator').routeId, 'engineer');
});

test('disabled empty roles remain valid while legacy execution configuration stays compatible', t => {
  const { root, agent } = fixture(t, routing([engineer]));
  const view = readModelPool(root, agent);
  assert.equal(saveModelPool(root, agent, {
    routing: routing([{ ...engineer, status: 'disabled', roles: [] }]), expectedToken: view.token,
  }).saved, true);
  assert.throws(() => selectRoute(readModelPool(root, agent).routing, agent, 'android-state'), /No authorized/);

  const legacy = normalizeRouting(routing([{ ...engineer, roles: [] }]));
  assert.equal(selectRoute(legacy, agent, 'evaluator').routeId, 'engineer');
});

test('all-role availability summarizes scoped routes without weakening concrete dispatch or frozen routes', t => {
  const { agent } = fixture(t), pool = normalizeRouting(routing());
  assert.equal(routeAvailability(pool, agent, '*').configured.filter(row => row.eligible).length, 2);
  const concrete = routeAvailability(pool, agent, 'android-state').configured;
  assert.equal(concrete.find(row => row.id === 'engineer').eligible, true);
  assert.equal(concrete.find(row => row.id === 'qa').reason, 'role-excluded');
  assert.equal(selectRoute(pool, agent, 'android-state').routeId, 'engineer');
  assert.equal(selectRoute(pool, agent, 'qa-android').routeId, 'qa');
  assert.throws(() => selectRoute(pool, agent, 'android-state', 'qa'), /No authorized/);
  assert.throws(() => selectRoute(pool, agent, '*'), /No authorized/);
  assert.throws(() => assertFixedRoute(pool, agent, 'android-state', {
    provider: qa.provider, model: qa.model, routeId: qa.id,
  }), /not authorized for this role/);
});

test('runtime status reports multiple role-scoped models without changing durable state', async t => {
  const { root, agent } = fixture(t);
  const runtime = new AndroidRuntime({ logger: { warn() {} } }, root);
  t.after(() => runtime.close());
  const before = fs.readFileSync(runtime.controller.store.file);
  const status = runtime.status(agent);
  assert.equal(status.boundaries.multiModel, true);
  assert.equal(status.routing.configured.filter(row => row.eligible).length, 2);
  assert.deepEqual(fs.readFileSync(runtime.controller.store.file), before);
});
