import { requireThat } from '../lib/store.mjs';
import { authorizedRoutes, currentSessionModel } from './routing.mjs';
import { modelConsentToken } from './model-config.mjs';

export function confirmationSnapshot(runtime, agent) {
  requireThat(typeof agent?.id === 'string' && typeof agent.session?.requestHeader === 'function' && typeof agent.session?.snapshotEvents === 'function',
    'MODEL_POOL_CONFIRMATION_REQUIRED', '无法核验 root Session 的模型授权与当前模型。');
  runtime.refreshModels?.();
  const current = currentSessionModel(agent);
  const snapshot = {
    workspace: runtime.workspace,
    sessionId: agent.id,
    setupHash: runtime.setupRecord.hash,
    routing: runtime.pool,
    authorized: authorizedRoutes(agent),
    current: current ? { provider: current.provider, model: current.model, ...(current.reasoningEffort ? { reasoningEffort: current.reasoningEffort } : {}) } : null,
  };
  return { snapshot, token: modelConsentToken(runtime.pool, agent, runtime.workspace) };
}

export function modelPoolConfirmation(runtime, agent) {
  const { token } = confirmationSnapshot(runtime, agent);
  // Compatibility projection only. Routing still checks live Session authority;
  // a second human acknowledgement of that same configuration is unnecessary.
  return { required: false, confirmed: true, mode: 'session-authorized', token };
}

export function requireModelPoolConfirmation(runtime, agent) {
  confirmationSnapshot(runtime, agent);
}

export async function confirmModelPool(runtime, agent, signal) {
  runtime.assertLead(agent);
  runtime.signal(signal).throwIfAborted();
  return modelPoolConfirmation(runtime, agent);
}
