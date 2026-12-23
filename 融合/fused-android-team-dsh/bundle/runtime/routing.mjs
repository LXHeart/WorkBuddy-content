// A blank session has no request header yet. Use the Host-owned model selection
// (or creation options on older hosts) until the first request pins delegation.
export function currentSessionModel(agent) {
 const config=agent.session.requestHeader()?.config??agent.model?.current?.()??agent.options;
 return typeof config?.provider==='string'&&config.provider.trim()&&typeof config?.model==='string'&&config.model.trim()
  ? {provider:config.provider,model:config.model,...config.reasoningEffort?{reasoningEffort:config.reasoningEffort}:{}} : null;
}
// DSH's durable policy projection records the first policy. Later log entries
// cannot widen that decision. No policy permits only the effective parent model.
export function modelAuthorizationSource(agent) {
 return agent.session.snapshotEvents().some(e=>e.type==='subagent/model-selection-policy')?'session-policy':currentSessionModel(agent)?'parent-model':'missing-current-model';
}
// Session authorization is checked at every execution, including fixed comparisons.
export function authorizedRoutes(agent) {
 const event=agent.session.snapshotEvents().find(e=>e.type==='subagent/model-selection-policy');
 const config=currentSessionModel(agent);
 const routes=event?event.data?.allowedModels:config?[config]:[];
 return Array.isArray(routes)?routes.filter(r=>typeof r?.provider==='string'&&r.provider.trim()&&typeof r.model==='string'&&r.model.trim()).map(({provider,model})=>({provider,model})):[];
}
const same=(a,b)=>a?.provider===b?.provider&&a?.model===b?.model;
const permits=(r,role)=>!r.roles?.length||r.roles.includes('*')||r.roles.includes(role);
export function normalizeRouting(input={},defaults={routes:[]}) {
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['routes','allowCurrentSessionFallback','defaultRouteId','roleRoutes','backupRouteIds','evaluatorRouteIds'].includes(k)))throw new Error('Invalid routing configuration');
 if(input.allowCurrentSessionFallback!==undefined&&typeof input.allowCurrentSessionFallback!=='boolean')throw new Error('routing.allowCurrentSessionFallback must be boolean');
 const routes=structuredClone(input.routes??defaults.routes),ids=new Set(),models=new Set();
 if(!Array.isArray(routes))throw new Error('routing.routes must be an array');
 for(const r of routes){
  if(!r||typeof r!=='object'||Array.isArray(r)||!['enabled','disabled'].includes(r.status)||['id','provider','model'].some(k=>typeof r[k]!=='string'||!r[k].trim())||r.id==='current-session')throw new Error('Invalid configured model route');
  if(ids.has(r.id)||models.has(JSON.stringify([r.provider,r.model])))throw new Error('Duplicate model route identity');
  ids.add(r.id);models.add(JSON.stringify([r.provider,r.model]));
  if(r.qualityRank!==undefined&&!Number.isFinite(r.qualityRank))throw new Error('Route qualityRank must be finite');
  if(r.roles!==undefined&&(!Array.isArray(r.roles)||r.roles.some(x=>typeof x!=='string'||!x.trim())))throw new Error('Route roles must be strings');
  if(r.reasoningEfforts!==undefined&&(!Array.isArray(r.reasoningEfforts)||r.reasoningEfforts.some(x=>typeof x!=='string'||!x.trim())))throw new Error('Route reasoningEfforts must be strings');
  if(r.defaultReasoningEffort!==undefined&&(typeof r.defaultReasoningEffort!=='string'||!r.defaultReasoningEffort.trim()||(r.reasoningEfforts&&!r.reasoningEfforts.includes(r.defaultReasoningEffort))))throw new Error('Unsupported default reasoning effort');
 }
 const output={routes,allowCurrentSessionFallback:input.allowCurrentSessionFallback??true};
 const reference=id=>{if(typeof id!=='string'||!ids.has(id))throw new Error('Unknown model route reference: '+String(id));return id;};
 if(input.defaultRouteId!==undefined)output.defaultRouteId=reference(input.defaultRouteId);
 if(input.roleRoutes!==undefined){
  if(!input.roleRoutes||typeof input.roleRoutes!=='object'||Array.isArray(input.roleRoutes)||Object.keys(input.roleRoutes).some(id=>!id.trim()||['__proto__','constructor','prototype'].includes(id)))throw new Error('Invalid role route overrides');
  output.roleRoutes=Object.fromEntries(Object.entries(input.roleRoutes).map(([role,id])=>[role,reference(id)]));
 }
 if(input.backupRouteIds!==undefined){
  if(!Array.isArray(input.backupRouteIds)||input.backupRouteIds.length>10||new Set(input.backupRouteIds).size!==input.backupRouteIds.length)throw new Error('Backups must be at most ten distinct model routes');
  output.backupRouteIds=input.backupRouteIds.map(reference);
 }
 if(input.evaluatorRouteIds!==undefined){
  if(!Array.isArray(input.evaluatorRouteIds)||input.evaluatorRouteIds.length>100||new Set(input.evaluatorRouteIds).size!==input.evaluatorRouteIds.length)throw new Error('Evaluator models must be distinct route IDs (at most 100)');
  output.evaluatorRouteIds=input.evaluatorRouteIds.map(reference);
  if(output.evaluatorRouteIds.length&&output.roleRoutes?.evaluator)throw new Error('Use evaluatorRouteIds instead of a single evaluator override');
 }
 return output;
}
export function routeAvailability(pool,agent,roleId){
 const authorized=authorizedRoutes(agent),current=currentSessionModel(agent);
 // The status view asks for '*' to summarize every role. Dispatch and fixed
 // execution still use permits() directly with one concrete role identity.
 const permitsView=r=>roleId==='*'||permits(r,roleId);
 const configured=pool.routes.map(r=>({id:r.id,provider:r.provider,model:r.model,eligible:r.status==='enabled'&&permitsView(r)&&authorized.some(a=>same(a,r)),reason:r.status!=='enabled'?'disabled':!permitsView(r)?'role-excluded':!authorized.some(a=>same(a,r))?'unauthorized':'configured-preference'}));
 const currentFallback=pool.allowCurrentSessionFallback===true&&current&&authorized.some(a=>same(a,current))&&!pool.routes.some(r=>same(r,current));
 return {authorized,configured,currentFallback:currentFallback?{provider:current.provider,model:current.model,routeId:'current-session',...(current.reasoningEffort?{reasoningEffort:current.reasoningEffort}:{}),reason:'current authorized session; role capability has not been benchmarked'}:null};
}
const routeValue=route=>({provider:route.provider,model:route.model,...route.defaultReasoningEffort?{reasoningEffort:route.defaultReasoningEffort}:{},routeId:route.id});
/** Ordered launch candidates. Explicit task routes and fixed comparisons never switch models. */
export function routeCandidates(pool,agent,roleId,requested){
 if(requested!==undefined&&(typeof requested!=='string'||!requested.trim()))throw new Error('Explicit route ID must be nonempty');
 const allowed=authorizedRoutes(agent);
 const eligible=pool.routes.filter(r=>r.status==='enabled'&&permits(r,roleId)&&allowed.some(a=>same(a,r))).sort((a,b)=>(b.qualityRank??0)-(a.qualityRank??0));
 if(requested)return eligible.filter(r=>r.id===requested).map(routeValue);
 const preferred=pool.roleRoutes?.[roleId]??pool.defaultRouteId;
 const ids=preferred?[preferred]:eligible.slice(0,1).map(r=>r.id);
 ids.push(...(pool.backupRouteIds??[]));
 const routes=[...new Set(ids)].flatMap(id=>{const r=eligible.find(r=>r.id===id);return r?[routeValue(r)]:[];});
 const fallback=routeAvailability(pool,agent,roleId).currentFallback;
 if(fallback)routes.push({provider:fallback.provider,model:fallback.model,routeId:fallback.routeId,...fallback.reasoningEffort?{reasoningEffort:fallback.reasoningEffort}:{}});
 return routes;
}
export function selectRoute(pool,agent,roleId,requested){
 const route=routeCandidates(pool,agent,roleId,requested)[0];
 if(route)return route;
 throw new Error('No authorized, enabled route meets this role'+(requested?` and explicit route ${requested}`:''));
}
export function routingPreview(pool,agent,roles){
 return roles.filter(role=>role.group!=='lead').map(role=>{
  if(role.id==='evaluator'&&pool.evaluatorRouteIds?.length){
   const members=pool.evaluatorRouteIds.map(routeId=>({routeId,selected:routeCandidates(pool,agent,'evaluator',routeId)[0]??null}));
   return {roleId:role.id,group:role.group,mode:'parallel',members,preferredId:null,selected:members[0]?.selected??null,backups:[],reason:members.every(m=>m.selected)?'parallel-evaluators':'evaluator-unavailable'};
  }
  const routes=routeCandidates(pool,agent,role.id);
  const preferredId=pool.roleRoutes?.[role.id]??pool.defaultRouteId??null;
  return {roleId:role.id,group:role.group,preferredId,selected:routes[0]??null,backups:routes.slice(1),
   reason:!routes.length?'no-authorized-route':preferredId&&routes[0].routeId!==preferredId?'preferred-unavailable':pool.roleRoutes?.[role.id]?'role-override':pool.defaultRouteId?'project-default':routes[0].routeId==='current-session'?'session-default':'legacy-priority'};
 });
}
/** Only preflight failures can move to an approved backup: no actor has been started yet. */
export async function resolveRoute(pool,agent,roleId,requested,resolve,signal,validate=()=>{}){
 validate();
 const candidates=routeCandidates(pool,agent,roleId,requested);
 if(!candidates.length)selectRoute(pool,agent,roleId,requested);
 const failures=[];
 for(const route of candidates){
  signal?.throwIfAborted();validate();
  assertFixedRoute(pool,agent,roleId,route);
  try{await resolve(route,signal);}
  catch(error){
   signal?.throwIfAborted();validate();
   failures.push({routeId:route.routeId,reason:'provider-preflight-failed'});
   if(requested||failures.length===candidates.length)throw error;
   continue;
  }
  signal?.throwIfAborted();validate();assertFixedRoute(pool,agent,roleId,route);
  return {route,decision:{plannedRoute:candidates[0],selectedRoute:route,failures}};
 }
}
export function assertFixedRoute(pool,agent,roleId,route){
 if(!route||Object.keys(route).some(key=>!['provider','model','reasoningEffort','routeId'].includes(key)))throw new Error('Unsupported fixed route control');
 const allowed=authorizedRoutes(agent),known=pool.routes.find(r=>same(r,route));
 const fallback=routeAvailability(pool,agent,roleId).currentFallback;
 if(!allowed.some(r=>same(r,route))||(known?known.status!=='enabled'||!permits(known,roleId):!fallback||!same(fallback,route)))throw new Error('Fixed comparison route is not authorized for this role');
 if(route.routeId&&route.routeId!==(known?.id??'current-session'))throw new Error('Fixed comparison route ID does not match its frozen model');
 if(route.reasoningEffort!==undefined&&(typeof route.reasoningEffort!=='string'||(known?.reasoningEfforts&&!known.reasoningEfforts.includes(route.reasoningEffort))))throw new Error('Unsupported fixed reasoning effort');
 return route;
}
