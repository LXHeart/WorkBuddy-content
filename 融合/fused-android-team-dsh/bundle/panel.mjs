import { readModelPool, saveModelPool, previewModelPool } from './runtime/model-pool-settings.mjs';
import { readModelCatalog } from './runtime/model-pool-catalog.mjs';

export const name = 'android-model-pool-panel';
// The catalog moved from sessionController to modelController in DSH 0.3.
export const inject = ['commands', 'workingDirectory', 'agents', 'agentPresets', 'modelController', 'androidModelConcurrency'];

const VISIBLE_PRESET = 'fused-android-lead-v0001';

function panelModeInSession(ctx, session) {
  if (!session?.header || session.header.parentSession) return { visible: false, retryable: false };
  try {
    return { visible: ctx.agentPresets?.presetForSession?.(session) === VISIBLE_PRESET, retryable: false };
  } catch {
    return { visible: false, retryable: true };
  }
}

// These commands are a human UI entry point, deliberately absent from tools.
// Changing routing preferences must never become an agent self-authorization path.
export function apply(ctx) {
  ctx.effect(() => ctx.commands.register({
    name: 'android-model-pool',
    description: '查看或保存 Android 主控会话的项目子智能体模型池。',
    recordInput: false,
    input: { hint: 'mode | read | sync | preview <JSON> | save <JSON> | concurrency-save <JSON>' },
    async handler({ agent, rawInput, signal }) {
      try {
        signal?.throwIfAborted();
        if (ctx.agents.currentInitiator()) throw new Error('Model pool settings are user-only');
        const session = agent?.session;
        const mode = panelModeInSession(ctx, session);
        const input = rawInput.trim();
        if (input === 'mode') return { kind: 'success', text: JSON.stringify(mode) };
        if (!mode.visible) throw new Error('Model pool settings are available only in the Android lead root session');
        const workspace = ctx.workingDirectory.get(session);
        let result;
        if (!input || input === 'read') result = await readModelPool(workspace, agent);
        else if (input === 'sync') {
          const catalog = await readModelCatalog(ctx.modelController, signal);
          // Authorization is sampled separately and stays owned by DSH, even when discovery finds more models.
          result = { ...readModelPool(workspace, agent), catalog };
        } else if (input.startsWith('preview ')) {
          if (input.length > 131072) throw new Error('Model request is too large');
          result = previewModelPool(workspace, agent, JSON.parse(input.slice(8)));
        } else if (input.startsWith('concurrency-save ')) {
          if (input.length > 131072) throw new Error('Concurrency request is too large');
          if (!ctx.androidModelConcurrency) throw new Error('Model concurrency runtime is unavailable; reload DSH');
          result = { concurrency: await ctx.androidModelConcurrency.save(JSON.parse(input.slice(17)), signal) };
        } else if (input.startsWith('save ')) {
          if (input.length > 131072) throw new Error('Model pool request is too large');
          const request = JSON.parse(input.slice(5));
          if (!request || Array.isArray(request) || Object.keys(request).some(key => !['routing', 'expectedToken'].includes(key))) throw new Error('Invalid model pool save request');
          result = await saveModelPool(workspace, agent, request);
        } else throw new Error('Use read, sync or save with a model pool request');
        if (input === 'read' || !input || input === 'sync' || input.startsWith('save ')) {
          result.concurrency = ctx.androidModelConcurrency?.snapshot() ?? null;
        }
        return { kind: 'success', text: JSON.stringify(result) };
      } catch (error) {
        const details = error.details ?? error.detail;
        return { kind: 'error', text: JSON.stringify({ code: error.code ?? 'MODEL_POOL_ERROR', message: error.message, ...(details !== undefined ? { details } : {}) }) };
      }
    },
  }), 'Android model pool user command');
}
