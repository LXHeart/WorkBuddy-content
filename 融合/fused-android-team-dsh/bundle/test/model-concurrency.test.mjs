import test from 'node:test';
import assert from 'node:assert/strict';
import { ModelRequestLimiter, normalizeLimits, concurrencyDomain } from '../runtime/model-concurrency.mjs';
import { memoryConcurrency } from './concurrency-fixture.mjs';

const pm = { provider: 'channel-a', model: 'model/x' };
const deferred = () => Promise.withResolvers();
const turn = () => new Promise(resolve => setImmediate(resolve));
const collect = async stream => { const out = []; for await (const item of stream) out.push(item); return out; };
const limit = (n = 1) => { const l = new ModelRequestLimiter(); l.configure([{ ...pm, limit: n }]); return l; };

test('same channel/model FIFO includes lead, members and evaluator; other combinations proceed independently', async () => {
  const l = limit(), release = deferred(), started = [];
  const request = (id, identity = pm, gate) => collect(l.stream({ ...identity, sessionId: id }, async function* () { started.push(id); if (gate) await gate.promise; yield id; }));
  const first = request('lead', pm, release);
  await turn();
  const second = request('member'), third = request('evaluator');
  const otherChannel = request('same-name-other-channel', { ...pm, provider: 'channel-b' });
  const otherModel = request('other-model', { ...pm, model: 'model/y' });
  await Promise.all([otherChannel, otherModel]);
  assert.deepEqual(started, ['lead', 'same-name-other-channel', 'other-model']);
  assert.equal(l.snapshot()[0].waiting, 2);
  release.resolve(); await Promise.all([first, second, third]);
  assert.deepEqual(started.slice(-2), ['member', 'evaluator']); assert.deepEqual(l.snapshot(), []);
});

test('stream deltas and terminal finish do not release before iterator closure', async () => {
  const l = limit(), gate = deferred();
  const first = l.stream(pm, async function* () { try { yield 'delta'; yield 'finish'; } finally { await gate.promise; } });
  await first.next(); await first.next();
  let entered = false;
  const second = collect(l.stream(pm, async function* () { entered = true; yield 'second'; }));
  const closing = first.return(); await turn(); assert.equal(entered, false);
  gate.resolve(); await closing; await second; assert.equal(entered, true); assert.deepEqual(l.snapshot(), []);
});

test('queued abort never starts provider; active abort waits for actual stream cleanup', async () => {
  const l = limit(), ac = new AbortController(), queued = new AbortController(), cleanup = deferred();
  const stream = l.stream({ ...pm, signal: ac.signal }, async function* () {
    try { yield 'delta'; } finally { await cleanup.promise; }
  });
  await stream.next();
  let invoked = false;
  const cancelled = collect(l.stream({ ...pm, signal: queued.signal }, async function* () { invoked = true; }));
  const rejection = assert.rejects(cancelled, /cancelled/);
  queued.abort(new Error('cancelled')); await rejection;
  assert.equal(invoked, false); assert.equal(l.snapshot()[0].waiting, 0);
  ac.abort(); assert.equal(l.snapshot()[0].active, 1);
  const closing = stream.return(); await turn(); assert.equal(l.snapshot()[0].active, 1);
  cleanup.resolve(); await closing; assert.deepEqual(l.snapshot(), []);
});

test('already aborted and reserve-to-dispatch cancellation never invoke next', async () => {
  const l = limit(), ac = new AbortController();
  ac.abort(); await assert.rejects(collect(l.stream({ ...pm, signal: ac.signal }, () => { throw new Error('must not start'); })), { name: 'AbortError' });
  const bc = new AbortController();
  const call = collect(l.stream({ ...pm, signal: bc.signal }, () => { throw new Error('must not start'); }));
  bc.abort(); await assert.rejects(call, { name: 'AbortError' }); assert.deepEqual(l.snapshot(), []);
});

test('provider failures, consumer early return and retries release only their own slot', async () => {
  const l = limit();
  await assert.rejects(collect(l.stream(pm, () => { throw new Error('construction'); })), /construction/);
  await assert.rejects(collect(l.stream(pm, async function* () { throw new Error('provider'); })), /provider/);
  for await (const _ of l.stream(pm, async function* () { yield 'first'; yield 'unused'; })) break;
  assert.deepEqual(await collect(l.stream(pm, async function* () { yield 'retry'; })), ['retry']);
  assert.deepEqual(l.snapshot(), []);
});

test('failed or incomplete cleanup retains an uncertain slot', async () => {
  for (const close of [async () => { throw new Error('cleanup'); }, async () => ({ done: false })]) {
    const l = limit();
    const stream = l.stream(pm, () => ({ [Symbol.asyncIterator]: () => ({ next: async () => ({ done: false, value: 'delta' }), return: close }) }));
    await stream.next(); await assert.rejects(stream.return());
    assert.equal(l.snapshot()[0].uncertain, 1); assert.equal(l.snapshot()[0].active, 1);
    const ac = new AbortController(), pending = l.acquire(pm, ac.signal), rejected = assert.rejects(pending);
    ac.abort(); await rejected;
  }
});

test('lowering cap drains active requests, raising or clearing wakes waiters; uncapped calls are already counted', async () => {
  const l = new ModelRequestLimiter(), a = await l.acquire(pm), b = await l.acquire(pm);
  l.configure([{ ...pm, limit: 1 }]);
  let granted = false;
  const c = l.acquire(pm).then(ticket => { granted = true; return ticket; });
  a.release(); await turn(); assert.equal(granted, false);
  b.release(); const cTicket = await c; assert.equal(granted, true);
  const d = l.acquire(pm); l.configure([{ ...pm, limit: 2 }]); const dTicket = await d;
  const e = l.acquire(pm); l.configure([]); const eTicket = await e;
  cTicket.release(); dTicket.release(); eTicket.release(); eTicket.release(); assert.deepEqual(l.snapshot(), []);
});

test('suspend cancels waiters, retains active counts and blocks dispatch until remount', async () => {
  const l = limit(), active = await l.acquire(pm), pending = l.acquire(pm), rejected = assert.rejects(pending, { code: 'MODEL_CONCURRENCY_CLOSED' });
  l.suspend(); await rejected; await assert.rejects(l.acquire(pm), { code: 'MODEL_CONCURRENCY_CLOSED' });
  l.open = true; let next = false;
  const job = l.acquire(pm).then(ticket => { next = true; return ticket; });
  await turn(); assert.equal(next, false); active.release(); (await job).release(); assert.deepEqual(l.snapshot(), []);
});

test('limit validation rejects ambiguous keys, invalid caps and corrupt persisted settings', () => {
  for (const value of [null, {}, [{ ...pm, limit: 0 }], [{ ...pm, limit: 1.5 }], [{ ...pm, limit: 1001 }], [{ ...pm, limit: '1' }], [{ ...pm, limit: 1, roles: ['lead'] }], [{ ...pm, limit: 1 }, { ...pm, limit: 2 }]]) assert.throws(() => normalizeLimits(value), { code: 'MODEL_CONCURRENCY_INVALID' });
  assert.equal(normalizeLimits([{ provider: 'a/b', model: 'c', limit: 1 }, { provider: 'a', model: 'b/c', limit: 2 }]).length, 2);
  for (const value of [null, { revision: -1, limits: [] }, { revision: 0, limits: [], unknown: true }]) assert.throws(() => concurrencyDomain.global.schema.parse(value));
});

test('durable settings CAS serializes writers and failed writes retain previous enforcement', async () => {
  const s = memoryConcurrency(), initial = s.snapshot();
  const one = s.save({ limits: [{ ...pm, limit: 1 }], expectedToken: initial.token });
  const stale = assert.rejects(s.save({ limits: [{ ...pm, limit: 2 }], expectedToken: initial.token }), { code: 'MODEL_CONCURRENCY_CAS' });
  const view = await one; await stale; assert.equal(view.revision, 1);
  s.domain.global.set = async () => { throw new Error('disk failure'); };
  await assert.rejects(s.save({ limits: [], expectedToken: view.token }), /disk failure/);
  assert.deepEqual(s.snapshot().limits, [{ ...pm, limit: 1 }]);
  assert.equal(s.limiter.limits.values().next().value, 1);
  const ac = new AbortController(); ac.abort();
  await assert.rejects(s.save({ limits: [], expectedToken: view.token }, ac.signal), { name: 'AbortError' });
});

test('storage quarantine or unload between queueing and dispatch prevents provider invocation', async () => {
  const l = limit(), active = await l.acquire(pm);
  let readable = true, invoked = false;
  const request = collect(l.stream(pm, async function* () { invoked = true; }, () => { if (!readable) throw new Error('storage quarantined'); }));
  const rejected = assert.rejects(request, /quarantined/);
  readable = false; active.release(); await rejected;
  assert.equal(invoked, false); assert.deepEqual(l.snapshot(), []);
});
