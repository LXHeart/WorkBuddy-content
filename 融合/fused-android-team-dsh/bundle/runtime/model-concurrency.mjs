import { clone, digest, requireThat } from '../lib/store.mjs';

// Provider IDs select an adapter route; model IDs are opaque, including any
// aggregator channel prefix. Never group by a display name or split on '/'.
export const modelKey = ({ provider, model }) => JSON.stringify([provider, model]);
const error = (code, message) => Object.assign(new Error(message), { code });
const aborted = signal => signal?.reason ?? error('ABORTED', 'Model request cancelled');
const closed = () => error('MODEL_CONCURRENCY_CLOSED', 'Model request scheduler is unloading');
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function normalizeLimits(input) {
  requireThat(Array.isArray(input) && input.length <= 500, 'MODEL_CONCURRENCY_INVALID', 'At most 500 model limits are supported');
  const keys = new Set();
  return input.map(row => {
    requireThat(plain(row) && Object.keys(row).every(key => ['provider', 'model', 'limit'].includes(key)), 'MODEL_CONCURRENCY_INVALID', 'Invalid model limit');
    for (const field of ['provider', 'model']) requireThat(typeof row[field] === 'string' && row[field].trim().length > 0 && row[field].length <= 512,
      'MODEL_CONCURRENCY_INVALID', 'An exact provider and model identity is required');
    requireThat(Number.isSafeInteger(row.limit) && row.limit >= 1 && row.limit <= 1000, 'MODEL_CONCURRENCY_INVALID', 'Concurrency must be an integer from 1 to 1000; remove the entry for no limit');
    const key = modelKey(row);
    requireThat(!keys.has(key), 'MODEL_CONCURRENCY_INVALID', 'Duplicate provider/model limit');
    keys.add(key);
    return { provider: row.provider, model: row.model, limit: row.limit };
  }).sort((a, b) => modelKey(a).localeCompare(modelKey(b)));
}

function parseState(value) {
  requireThat(plain(value) && Object.keys(value).every(key => ['revision', 'limits'].includes(key)) && Number.isSafeInteger(value.revision) && value.revision >= 0,
    'MODEL_CONCURRENCY_INVALID', 'Invalid saved model concurrency settings');
  return { revision: value.revision, limits: normalizeLimits(value.limits) };
}

// Plain JS schema adapter: DomainFacility consumes schema.parse at its durable
// read boundary. Keep validation here identical to the human save boundary.
export const concurrencyDomain = {
  name: 'fused_android_model_concurrency', version: 1, tables: {},
  global: { initial: { revision: 0, limits: [] }, schema: { parse: parseState } },
};

export class ModelRequestLimiter {
  constructor() { this.buckets = new Map(); this.limits = new Map(); this.open = true; }
  configure(limits) {
    this.limits = new Map(normalizeLimits(limits).map(row => [modelKey(row), row.limit]));
    for (const [key, bucket] of this.buckets) this.drain(key, bucket);
  }
  acquire(identity, signal) {
    if (!this.open) return Promise.reject(closed());
    if (signal?.aborted) return Promise.reject(aborted(signal));
    const key = modelKey(identity);
    let bucket = this.buckets.get(key);
    if (!bucket) { bucket = { provider: identity.provider, model: identity.model, active: 0, uncertain: 0, queue: [] }; this.buckets.set(key, bucket); }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, signal };
      waiter.cancel = () => {
        const index = bucket.queue.indexOf(waiter);
        if (index < 0) return;
        bucket.queue.splice(index, 1); signal?.removeEventListener('abort', waiter.cancel);
        reject(aborted(signal)); this.drain(key, bucket);
      };
      bucket.queue.push(waiter); signal?.addEventListener('abort', waiter.cancel, { once: true });
      this.drain(key, bucket);
    });
  }
  drain(key, bucket) {
    while (this.open && bucket.queue.length && bucket.active < (this.limits.get(key) ?? Infinity)) {
      const waiter = bucket.queue.shift();
      waiter.signal?.removeEventListener('abort', waiter.cancel);
      if (waiter.signal?.aborted) { waiter.reject(aborted(waiter.signal)); continue; }
      bucket.active++;
      let finished = false;
      waiter.resolve({
        release: () => { if (finished) return; finished = true; bucket.active--; this.drain(key, bucket); },
        quarantine: () => { if (finished) return; finished = true; bucket.uncertain++; },
      });
    }
    if (!bucket.active && !bucket.queue.length) this.buckets.delete(key);
  }
  snapshot() {
    return [...this.buckets.values()].map(({ provider, model, active, uncertain, queue }) => ({ provider, model, active, uncertain, waiting: queue.length }));
  }
  suspend() {
    this.open = false;
    for (const [key, bucket] of this.buckets) {
      for (const waiter of bucket.queue.splice(0)) { waiter.signal?.removeEventListener('abort', waiter.cancel); waiter.reject(closed()); }
      this.drain(key, bucket);
    }
  }
  async *stream(options, next, assertReady = () => {}) {
    assertReady();
    const ticket = await this.acquire(options, options.signal);
    let iterator, completed = false, cleanupFailed = false;
    try {
      options.signal?.throwIfAborted();
      assertReady();
      iterator = next()[Symbol.asyncIterator]();
      while (true) {
        const item = await iterator.next();
        if (item.done) { completed = true; return; }
        yield item.value;
      }
    } finally {
      try {
        if (iterator && !completed) {
          const result = await iterator.return?.();
          requireThat(result?.done === true, 'MODEL_CONCURRENCY_CLEANUP', 'Model stream cleanup could not be confirmed; its slot remains occupied');
        }
      } catch (cause) { cleanupFailed = true; ticket.quarantine(); throw cause; }
      finally { if (!cleanupFailed) ticket.release(); }
    }
  }
}

export class ModelConcurrencySettings {
  constructor(domain, limiter) { this.domain = domain; this.limiter = limiter; this.tail = Promise.resolve(); this.closing = false; }
  snapshot() {
    const state = parseState(this.domain.global.get());
    return { ...clone(state), token: digest(state), scope: 'host-process', usage: this.limiter.snapshot() };
  }
  save(request, signal) {
    // Copy before awaiting: callers cannot change a queued save.
    requireThat(plain(request) && Object.keys(request).every(key => ['limits', 'expectedToken'].includes(key)) && typeof request.expectedToken === 'string',
      'MODEL_CONCURRENCY_INVALID', 'Invalid concurrency save request');
    const limits = normalizeLimits(request.limits), expectedToken = request.expectedToken;
    const job = this.tail.then(async () => {
      requireThat(!this.closing, 'MODEL_CONCURRENCY_CLOSED', 'Model concurrency settings are closing');
      signal?.throwIfAborted();
      const current = this.snapshot();
      requireThat(current.token === expectedToken, 'MODEL_CONCURRENCY_CAS', 'Shared model limits changed; reload before saving');
      requireThat(current.revision < Number.MAX_SAFE_INTEGER, 'MODEL_CONCURRENCY_INVALID', 'Concurrency revision exhausted');
      // Apply only after durable success. In-flight requests remain counted;
      // lowering a cap drains them naturally, raising it wakes FIFO waiters.
      await this.domain.global.set({ revision: current.revision + 1, limits });
      this.limiter.configure(limits);
      return { ...this.snapshot(), saved: true };
    });
    this.tail = job.catch(() => {});
    return job;
  }
  async close() { this.closing = true; await this.tail; await this.domain.close(); }
}

// Keep in-flight counts through a plugin remount in the same Host. A fresh
// domain handle is opened on remount, but no active request is forgotten.
const registryKey = Symbol.for('@local/fused-android-team-dsh/model-concurrency');
const registry = globalThis[registryKey] ??= new WeakMap();
export async function installModelConcurrency(ctx) {
  const facility = ctx.storageDomain;
  requireThat(facility?.open, 'MODEL_CONCURRENCY_UNAVAILABLE', 'DSH storageDomain is required for model concurrency settings');
  const domain = await facility.open(concurrencyDomain);
  const limiter = registry.get(facility) ?? new ModelRequestLimiter();
  registry.set(facility, limiter);
  const settings = new ModelConcurrencySettings(domain, limiter);
  try {
    limiter.open = true;
    limiter.configure(settings.snapshot().limits);
    ctx.effect(() => () => { limiter.suspend(); return settings.close(); }, 'Android model concurrency');
    ctx.provide('androidModelConcurrency', settings);
    // A quarantined/closed storage domain must also stop queued dispatches.
    ctx.on('llm/stream', (options, next) => limiter.stream(options, next, () => {
      if (settings.closing) throw closed();
      domain.global.get();
    }));
    return settings;
  } catch (cause) {
    limiter.suspend(); await settings.close(); throw cause;
  }
}
