import { digest } from '../lib/store.mjs';
import { routeCandidates, routeAvailability, assertFixedRoute } from './routing.mjs';

export const modelKey = route => JSON.stringify([route.provider, route.model]);
// Only Host/provider failures are availability evidence. Business assertions,
// malformed tool JSON, permission errors and user cancellation are not outages.
export function modelFailure(error) {
  if (!error) return null;
  const code = String(error.code ?? '').toUpperCase();
  const message = String(error.message ?? error);
  if (['TOOL_ARGUMENTS', 'TOOL_EXECUTION', 'ABORTED', 'CANCELLED'].includes(code) || /Tool call ["']|Received arguments:|context.{0,20}(?:length|limit|window)|maximum context/i.test(message)) return null;
  if (['AUTH', 'UNAUTHORIZED', 'AUTHENTICATION_ERROR', 'PERMISSION_DENIED'].includes(code) || /(?:HTTP|API error)\s*\(?40[13]\b|invalid.{0,20}(?:authorization|api.key|token)/i.test(message)) return {kind:'authentication', code:code || 'AUTH'};
  if (['QUOTA', 'INSUFFICIENT_QUOTA'].includes(code) || /insufficient.{0,20}(?:credits|quota|balance)/i.test(message)) return {kind:'quota', code:code || 'QUOTA'};
  if (/model.{0,120}(?:not found|unavailable|not available|does not exist|not supported)|(?:unknown|unsupported) model|模型.{0,60}(?:不可用|不存在|不支持)|Модель.{0,120}недоступна/i.test(message)) return {kind:'model-unavailable', code:code || 'MODEL_UNAVAILABLE'};
  if (['SERVER','TIMEOUT','TRANSPORT','RATE_LIMIT','EMPTY_RESPONSE'].includes(code) || /HTTP\s*\(?5\d\d\b|(?:connection|socket).{0,30}(?:lost|reset|refused)|ECONNRESET|ETIMEDOUT|upstream.{0,90}(?:interrupted|unavailable)|provider unavailable/i.test(message)) return {kind:'transport', code:code || 'TRANSPORT'};
  return null;
}

// Quarantine is scoped to the lead session and exact provider/model, durable
// across compaction/reload. No timed probe storm, no edits to the user's pool.
export class ModelHealth {
  constructor(store) { this.store = store; }
  get(parentId, route) { return this.store.read(s => s.modelHealth?.[digest([parentId, modelKey(route)])] ?? null); }
  record(parentId, route, error, source) {
    const failure = modelFailure(error);
    if (!failure || !route) return null;
    return this.store.transaction(s => {
      s.modelHealth ??= {};
      const key = digest([parentId, modelKey(route)]), old = s.modelHealth[key];
      if (old?.sources.includes(source)) return old;
      return s.modelHealth[key] = {parentId, provider:route.provider, model:route.model, ...failure,
        blocked:true, sources:[...(old?.sources ?? []), source].slice(-32), failures:(old?.failures ?? 0)+1};
    });
  }
  assert(parentId, route) {
    const health = this.get(parentId, route);
    if (health?.blocked) throw Object.assign(new Error(`MODEL_QUARANTINED: ${route.routeId ?? route.model} (${health.kind}); use android_models for an eligible alternative, not the same failed model`), {code:'MODEL_QUARANTINED', health});
  }
}

export function availableCandidates(runtime, agent, roleId, {exclude=[]}={}) {
  runtime.refreshModels();
  const pool=runtime.pool, preferred=routeCandidates(pool,agent,roleId);
  const rest=pool.routes.filter(r=>r.status==='enabled').sort((a,b)=>(b.qualityRank??0)-(a.qualityRank??0))
    .flatMap(r=>routeCandidates(pool,agent,roleId,r.id));
  const seen=new Set(exclude.map(modelKey));
  return [...preferred,...rest].filter(r=>{
    const key=modelKey(r);if(seen.has(key))return false;seen.add(key);
    return !runtime.modelHealth.get(agent.id,r)?.blocked;
  });
}

export function modelChoices(runtime, agent, {roleId,offset=0,limit=20}={}) {
  runtime.assertLead(agent);runtime.role(roleId);runtime.refreshModels();
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw new Error('Use offset >= 0 and limit 1..50');
  const candidates=availableCandidates(runtime,agent,roleId), view=routeAvailability(runtime.pool,agent,roleId);
  const rows=[...view.configured,...view.currentFallback?[{...view.currentFallback,id:'current-session',eligible:true}]:[]].map(r=>{
    const health=runtime.modelHealth.get(agent.id,r);
    return {routeId:r.id,provider:r.provider,model:r.model,eligible:r.eligible&&!health?.blocked,reason:health?.blocked?health.kind:r.reason,failures:health?.failures??0};
  });
  return {roleId,preferred:candidates[0]??null,candidates:candidates.slice(offset,offset+limit),routes:rows.slice(offset,offset+limit),total:rows.length,
    nextOffset:offset+limit<Math.max(rows.length,candidates.length)?offset+limit:null,
    next:candidates.length?'Choose an eligible routeId for android_dispatch or android_retry; no user confirmation is needed.':'No eligible model remains for this role. Stop model retries and report the blocker.'};
}

export async function resolveAvailableRoute(runtime, agent, roleId, requested, snapshot, signal) {
  runtime.assertModelSnapshot(snapshot,agent);
  const fallback=routeAvailability(snapshot.pool,agent,roleId).currentFallback;
  const initial=requested==='current-session'&&fallback?[{provider:fallback.provider,model:fallback.model,routeId:'current-session',...fallback.reasoningEffort?{reasoningEffort:fallback.reasoningEffort}:{}}]:routeCandidates(snapshot.pool,agent,roleId,requested);
  if(requested&&!initial.length)throw new Error('No authorized, enabled route meets this role and explicit route');
  if(requested)runtime.modelHealth.assert(agent.id,initial[0]);
  const candidates=requested?initial:availableCandidates(runtime,agent,roleId);
  if(!candidates.length)throw new Error('MODEL_POOL_EXHAUSTED: no eligible model; use android_models, stop retrying unavailable routes');
  const failures=[];
  for(const route of candidates.slice(0,3)) {
    signal?.throwIfAborted();runtime.assertModelSnapshot(snapshot,agent);assertFixedRoute(snapshot.pool,agent,roleId,route);
    try {
      runtime.modelHealth.assert(agent.id,route);
      await runtime.ctx.llm.resolveCallConfig({provider:route.provider,model:route.model,...route.reasoningEffort?{reasoningEffort:route.reasoningEffort}:{}},signal);
    } catch(error) {
      signal?.throwIfAborted();runtime.assertModelSnapshot(snapshot,agent);assertFixedRoute(snapshot.pool,agent,roleId,route);
      if(error.code!=='MODEL_QUARANTINED')runtime.modelHealth.record(agent.id,route,error,`preflight:${snapshot.hash}:${modelKey(route)}`);
      failures.push({routeId:route.routeId,reason:error.code==='MODEL_QUARANTINED'?'quarantined':'provider-preflight-failed'});
      if(requested||failures.length===Math.min(candidates.length,3))throw error;
      continue;
    }
    signal?.throwIfAborted();runtime.assertModelSnapshot(snapshot,agent);assertFixedRoute(snapshot.pool,agent,roleId,route);runtime.modelHealth.assert(agent.id,route);
    return {route,decision:{plannedRoute:initial[0]??candidates[0],selectedRoute:route,failures,avoidedUnavailableModel:(initial[0]&&modelKey(initial[0])!==modelKey(route))||false}};
  }
}
