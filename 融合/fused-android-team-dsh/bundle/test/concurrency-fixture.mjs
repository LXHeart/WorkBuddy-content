import { ModelConcurrencySettings, ModelRequestLimiter } from '../runtime/model-concurrency.mjs';

export function memoryConcurrency() {
  let state = { revision: 0, limits: [] };
  const domain = { global: { get: () => state, set: async value => { state = structuredClone(value); } }, close: async () => {} };
  return new ModelConcurrencySettings(domain, new ModelRequestLimiter());
}
export function memoryDomainFacility() {
  return { open: async () => memoryConcurrency().domain };
}
