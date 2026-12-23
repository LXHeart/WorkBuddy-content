// Cordis property access throws for services not declared in inject. A missing
// optional service must never fall through from get() to property access.
export const optionalService = (ctx, name) => typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name];

export function presetService(ctx, agent, name) {
  return optionalService(ctx, 'agentPresets')?.serviceFor(agent, name) ?? optionalService(ctx, name);
}
