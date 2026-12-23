// Catalog discovery is metadata, never Session authorization or project routing preferences.
const validId = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 512;

/** Read the same shared catalog used by DSH's model picker and subagent settings:
 *  ModelController.catalog() since DSH 0.3 (SessionController.modelCatalog() before). */
export async function readModelCatalog(modelController, signal, { timeoutMs = 15000 } = {}) {
  signal?.throwIfAborted();
  if (typeof modelController?.catalog !== 'function') {
    throw Object.assign(new Error('DSH model catalog is unavailable'), { code: 'MODEL_CATALOG_UNAVAILABLE' });
  }
  let timer;
  let abort;
  let catalog;
  try {
    const unavailable = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('DSH model catalog timed out; try syncing again'), { code: 'MODEL_CATALOG_TIMEOUT' })), timeoutMs);
      if (signal) {
        abort = () => reject(signal.reason ?? new Error('Model catalog cancelled'));
        signal.addEventListener('abort', abort, { once: true });
      }
    });
    catalog = await Promise.race([Promise.resolve().then(() => modelController.catalog()), unavailable]);
    signal?.throwIfAborted();
  } finally {
    clearTimeout(timer);
    if (abort) signal.removeEventListener('abort', abort);
  }
  if (!Array.isArray(catalog?.groups) || !Array.isArray(catalog.failures)) {
    throw Object.assign(new Error('Invalid DSH model catalog'), { code: 'MODEL_CATALOG_INVALID' });
  }
  const seen = new Set();
  const models = [];
  for (const group of catalog.groups) {
    if (!validId(group?.id) || !Array.isArray(group.models)) continue;
    for (const row of group.models) {
      if (!validId(row?.id)) continue;
      const key = JSON.stringify([group.id, row.id]);
      if (seen.has(key)) continue;
      seen.add(key);
      models.push({ provider: group.id, model: row.id });
    }
  }
  // Provider error messages may contain endpoint details. Return public route names only.
  const failedProviders = [...new Set(catalog.failures.filter(row => validId(row?.id)).map(row => row.id))];
  if (models.length === 0 && failedProviders.length > 0) {
    throw Object.assign(new Error('Could not read DSH provider model catalogs'), { code: 'MODEL_CATALOG_FAILED', details: { failedProviders } });
  }
  return { models, providerCount: catalog.groups.length, failedProviders };
}
