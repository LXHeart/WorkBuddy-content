import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { installModelConcurrency } from '../runtime/model-concurrency.mjs';
let host;
if (process.env.DSH_PACKAGE_ROOT) {
  const require = createRequire(path.join(process.env.DSH_PACKAGE_ROOT, 'package.json'));
  host = Object.assign({}, ...await Promise.all(['cordis', 'dsh-llm', 'dsh-storage-domain', 'dsh-storage-json', 'dsh-scope'].map(name => import(require.resolve('@deepseek-ai/' + name)))));
}
const options = { skip: !host && 'Set DSH_PACKAGE_ROOT for native LLM and storage integration' };
const pm = { provider: 'test-channel', model: 'channel-prefix/exact-model' };
const tick = () => new Promise(resolve => setImmediate(resolve));
const collect = async stream => { const out = []; for await (const item of stream) out.push(item); return out; };
async function fixture(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-quota-host-')));
  const ctx = new host.Context(), backend = new host.JsonStorageBackend(dir);
  ctx.provide('storage', { backend: { get: () => backend } });
  const facility = new host.DomainFacility(ctx, { backend: 'json' }); ctx.provide('storageDomain', facility);
  new host.LlmRuntime(ctx);
  const entered = [], gates = new Map();
  class Adapter extends host.LlmAdapter {
    async *stream(request) {
      entered.push(request.sessionId);
      if (request.sessionId === 'throws') throw new Error('synthetic provider error');
      yield { type: 'finish', reason: { kind: 'completed' } };
      if (gates.has(request.sessionId)) await gates.get(request.sessionId).promise;
    }
  }
  ctx.llm.registerAdapter(['test-channel', 'other-channel'], new Adapter());
  const scopes = [];
  const mount = async () => {
    const scope = host.createScope(ctx, {}); scopes.push(scope);
    return { scope, settings: await installModelConcurrency(scope.ctx) };
  };
  const request = (sessionId, identity = pm, signal) => ctx.llm.stream(Object.freeze({ ...identity, sessionId, signal, messages: Object.freeze([]) }));
  t.after(async () => { for (const scope of scopes.reverse()) await scope.dispose(); await facility.closeAll(); await ctx.fiber.dispose(); await backend.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { ctx, backend, facility, dir, entered, gates, mount, request };
}

test('official LLM waterfall and durable JSON domain enforce shared exact identity across sessions', options, async t => {
  const f = await fixture(t), { settings } = await f.mount();
  assert.deepEqual(fs.readdirSync(f.dir), [], 'read does not materialize preferences');
  const before = settings.snapshot();
  await settings.save({ expectedToken: before.token, limits: [{ ...pm, limit: 1 }] });
  assert.equal(fs.readdirSync(f.dir).length, 1);
  const first = f.request('lead'); await first.next();
  const member = collect(f.request('member')), evaluator = collect(f.request('evaluator'));
  await collect(f.request('other', { ...pm, provider: 'other-channel' }));
  assert.deepEqual(f.entered, ['lead', 'other']);
  assert.equal(settings.snapshot().usage.find(row => row.provider === pm.provider).waiting, 2);
  await first.return(); await Promise.all([member, evaluator]);
  assert.deepEqual(f.entered.slice(-2), ['member', 'evaluator']); assert.deepEqual(settings.snapshot().usage, []);
  assert.equal((await collect(f.request('throws')))[0].reason.kind, 'error');
  await collect(f.request('retry')); assert.deepEqual(settings.snapshot().usage, []);
});

test('actual Host stream cancellation and remount preserve active request accounting and persisted limits', options, async t => {
  const f = await fixture(t), firstMount = await f.mount();
  await firstMount.settings.save({ expectedToken: firstMount.settings.snapshot().token, limits: [{ ...pm, limit: 1 }] });
  const first = f.request('lead'); await first.next();
  const ac = new AbortController();
  const cancelled = collect(f.request('cancelled', pm, ac.signal)), rejected = assert.rejects(cancelled, { name: 'AbortError' });
  ac.abort(); await rejected; assert.deepEqual(f.entered, ['lead']);
  await firstMount.scope.dispose();
  const nextMount = await f.mount();
  assert.deepEqual(nextMount.settings.snapshot().limits, [{ ...pm, limit: 1 }]);
  const queued = collect(f.request('after-remount')); await tick(); assert.deepEqual(f.entered, ['lead']);
  await first.return(); await queued; assert.deepEqual(f.entered, ['lead', 'after-remount']);
});

test('Host rejects corrupted durable caps instead of silently removing enforcement', options, async t => {
  const f = await fixture(t), { scope, settings } = await f.mount();
  await settings.save({ expectedToken: settings.snapshot().token, limits: [{ ...pm, limit: 1 }] });
  await scope.dispose();
  const file = path.join(f.dir, fs.readdirSync(f.dir)[0]), data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const corrupt = value => { if (value && typeof value === 'object') { if (Array.isArray(value.limits)) value.limits[0].limit = 0; for (const item of Object.values(value)) corrupt(item); } };
  corrupt(data); fs.writeFileSync(file, JSON.stringify(data));
  await assert.rejects(f.mount(), /schema validation|schema/);
});

test('prepared agent-loop calls and auxiliary calls share the same queue without mutating frozen requests', options, async t => {
  const f = await fixture(t), { settings } = await f.mount();
  await settings.save({ expectedToken: settings.snapshot().token, limits: [{ ...pm, limit: 1 }] });
  const prepared = await f.ctx.llm.prepareCall(pm);
  const request = Object.freeze({ ...prepared.config, messages: Object.freeze([]), sessionId: 'prepared-lead' });
  host.markAgentLoopRequest(request);
  const stream = prepared.stream(request); await stream.next();
  const auxiliary = collect(f.ctx.llm.stream({ ...pm, purpose: 'summary', messages: [], sessionId: 'auxiliary' }));
  await tick(); assert.deepEqual(f.entered, ['prepared-lead']);
  await stream.return(); await auxiliary;
  assert.deepEqual(f.entered, ['prepared-lead', 'auxiliary']); assert.deepEqual(settings.snapshot().usage, []);
});
