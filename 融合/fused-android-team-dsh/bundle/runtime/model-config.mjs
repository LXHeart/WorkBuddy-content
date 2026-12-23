import fs from 'node:fs';
import { digest, requireThat, safePath } from '../lib/store.mjs';
import { normalizeRouting, authorizedRoutes, currentSessionModel } from './routing.mjs';

export const modelConfigFile = '.android-models.json';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
/** Routing has its own revision. Engineering setup, attempts and historical ledgers are never rewritten. */
export function readProjectModels(workspace) {
  workspace = fs.realpathSync(workspace);
  const file = safePath(workspace, modelConfigFile, { allowRoot: false });
  const frozen = safePath(workspace, '.dsh/android-team/setup.json', { allowRoot: false });
  const initialized = fs.existsSync(frozen);
  let routing, revision = 0, source, record;
  if (fs.existsSync(file)) {
    record = read(file);
    requireThat(record && record.schemaVersion === 1 && Number.isSafeInteger(record.revision) && record.revision > 0 && record.routing,
      'MODEL_CONFIG_INVALID', 'Invalid Android model configuration');
    routing = normalizeRouting(record.routing);
    requireThat(record.hash === digest(routing), 'MODEL_CONFIG_INVALID', 'Android model configuration hash mismatch');
    revision = record.revision;
    source = modelConfigFile;
  } else {
    // An existing frozen routing remains authoritative until the first human save.
    const legacy = initialized ? frozen : safePath(workspace, '.android-team.json', { allowRoot: false });
    const config = fs.existsSync(legacy) ? read(legacy) : {};
    routing = normalizeRouting(config.routing ?? { routes: [], allowCurrentSessionFallback: true });
    source = config.routing ? (initialized ? 'legacy-frozen' : 'legacy-project') : 'session-default';
  }
  const hash = digest(routing);
  return { workspace, file, routing, revision, hash, source, initialized,
    approvalToken: record?.approvalToken, token: digest({ source, revision, hash, ...(record ? { record } : {}) }) };
}

export function modelConsentToken(routing, agent, workspace) {
  const config = currentSessionModel(agent);
  const authorized = [...new Map(authorizedRoutes(agent).map(route=>[JSON.stringify(route),route])).values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const current = routing.allowCurrentSessionFallback && config ? {provider:config.provider,model:config.model,...config.reasoningEffort?{reasoningEffort:config.reasoningEffort}:{}} : null;
  return digest({workspace,sessionId:agent.id ?? agent.session.header?.id ?? null,routing,authorized,current});
}
