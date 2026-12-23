import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeRouting,selectRoute,authorizedRoutes,assertFixedRoute,routeAvailability} from '../runtime/routing.mjs';
const agent=(current={provider:'local',model:'current'},allowed=[current])=>({session:{requestHeader:()=>({config:current}),snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:allowed}}]}});
const route={id:'preferred',provider:'remote',model:'quality',status:'enabled',roles:['android-state'],qualityRank:10};
test('portable fallback uses only the current authorized session and records its identity',()=>{
 const pool=normalizeRouting({routes:[route]});
 assert.deepEqual(selectRoute(pool,agent(),'android-state'),{provider:'local',model:'current',routeId:'current-session'});
 assert.throws(()=>selectRoute(pool,agent(),'android-state','preferred'),/explicit route/);
 assert.throws(()=>selectRoute(pool,agent(),'android-state','current-session'),/explicit route/);
 assert.throws(()=>selectRoute(pool,agent(undefined,[route]),'android-state','missing'),/explicit route/);
 assert.throws(()=>selectRoute(normalizeRouting({routes:[],allowCurrentSessionFallback:false}),agent(),'android-state'),/authorized/);
 assert.throws(()=>selectRoute(normalizeRouting({routes:[]}),agent(undefined,[route]),'android-state'),/authorized/);
 assert.equal(routeAvailability(pool,agent(),'android-state').currentFallback.routeId,'current-session');
});
test('fallback never bypasses disabled models or role restrictions; explicit routes are exact',()=>{
 for(const record of [{...route,status:'disabled'},{...route,roles:['qa']}])assert.throws(()=>selectRoute(normalizeRouting({routes:[record]}),agent(route),'android-state'),/authorized/);
 const pool=normalizeRouting({routes:[route]});
 assert.equal(selectRoute(pool,agent(undefined,[route]),'android-state','preferred').model,'quality');
 assert.throws(()=>assertFixedRoute(pool,agent(route),'qa',{provider:route.provider,model:route.model}),/not authorized/);
 assert.throws(()=>assertFixedRoute(pool,agent(route),'android-state',{provider:route.provider,model:route.model,routeId:'wrong'}),/does not match/);
 assert.deepEqual(assertFixedRoute(pool,agent(),'android-state',{provider:'local',model:'current'}),{provider:'local',model:'current'});
});
test('first authorization event matches the Host projection and malformed configuration fails closed',()=>{
 const a=agent();a.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[route]}},{type:'subagent/model-selection-policy',data:{allowedModels:[{provider:'unexpected',model:'injected'}]}}];
 assert.deepEqual(authorizedRoutes(a),[{provider:route.provider,model:route.model}]);
 a.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:null}}];
 assert.deepEqual(authorizedRoutes(a),[]);
 assert.throws(()=>normalizeRouting({routes:[route,route]}),/Duplicate/);
 assert.throws(()=>normalizeRouting({routes:[{...route,qualityRank:NaN}]}),/finite/);
 assert.throws(()=>normalizeRouting({allowCurrentSessionFallback:'true'}),/boolean/);
 assert.throws(()=>normalizeRouting({routes:[{...route,reasoningEfforts:['low'],defaultReasoningEffort:'max'}]}),/reasoning/);
});

test('project default and role overrides supersede legacy priority; ordered backups stay explicit', async () => {
 const {routeCandidates,routingPreview,resolveRoute}=await import('../runtime/routing.mjs');
 const routes=['high','default','qa','backup'].map((id,i)=>({id,provider:'p',model:id,status:'enabled',roles:['*'],qualityRank:100-i}));
 const a=agent({provider:'p',model:'default'},routes);
 const pool=normalizeRouting({routes,defaultRouteId:'default',roleRoutes:{'qa-android':'qa'},backupRouteIds:['backup','high'],allowCurrentSessionFallback:false});
 assert.equal(selectRoute(pool,a,'android-state').routeId,'default');
 assert.equal(selectRoute(pool,a,'qa-android').routeId,'qa');
 assert.deepEqual(routeCandidates(pool,a,'qa-android').map(r=>r.routeId),['qa','backup','high']);
 const preview=routingPreview(pool,a,[{id:'lead',group:'lead'},{id:'qa-android',group:'qa'}]);
 assert.equal(preview.length,1);assert.equal(preview[0].selected.routeId,'qa');
 const calls=[];
 const selected=await resolveRoute(pool,a,'qa-android',undefined,async route=>{calls.push(route.routeId);if(route.routeId==='qa')throw new Error('preflight unavailable');});
 assert.deepEqual(calls,['qa','backup']);assert.equal(selected.route.routeId,'backup');assert.equal(selected.decision.failures.length,1);
 await assert.rejects(resolveRoute(pool,a,'qa-android','qa',async()=>{throw new Error('explicit failure');}),/explicit failure/);
 assert.equal(selectRoute(pool,a,'qa-android','high').routeId,'high');
});

test('backup eligibility never bypasses authorization, explicit disable or role restrictions', async () => {
 const {routeCandidates,routingPreview}=await import('../runtime/routing.mjs');
 const routes=['primary','unauthorized','disabled','other-role','usable'].map(id=>({id,provider:'p',model:id,status:id==='disabled'?'disabled':'enabled',roles:id==='other-role'?['qa-android']:['*']}));
 const a=agent({provider:'p',model:'primary'},routes.filter(r=>!['primary','unauthorized'].includes(r.id)));
 const pool=normalizeRouting({routes,defaultRouteId:'primary',backupRouteIds:['unauthorized','disabled','other-role','usable'],allowCurrentSessionFallback:false});
 assert.deepEqual(routeCandidates(pool,a,'android-state').map(r=>r.routeId),['usable']);
 assert.equal(routingPreview(pool,a,[{id:'android-state'}])[0].reason,'preferred-unavailable');
 assert.throws(()=>normalizeRouting({...pool,backupRouteIds:['missing']}),/Unknown/);
 assert.throws(()=>normalizeRouting({...pool,backupRouteIds:['usable','usable']}),/distinct/);
});

test('cancellation or authorization revocation during preflight never tries another model', async () => {
 const {resolveRoute}=await import('../runtime/routing.mjs');
 const routes=['one','two'].map(id=>({id,provider:'p',model:id,status:'enabled',roles:['*']}));
 const pool=normalizeRouting({routes,defaultRouteId:'one',backupRouteIds:['two'],allowCurrentSessionFallback:false});
 const a=agent(routes[0],routes),ac=new AbortController();let calls=0;
 await assert.rejects(resolveRoute(pool,a,'android-state',undefined,async()=>{calls++;ac.abort(new Error('stop'));throw new Error('failure');},ac.signal),/stop/);
 assert.equal(calls,1);calls=0;
 await assert.rejects(resolveRoute(pool,a,'android-state',undefined,async()=>{calls++;a.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}];}),/not authorized/);
 assert.equal(calls,1);
});

test('blank session uses Host model selection before the first request without granting catalog access',async()=>{
 const {currentSessionModel}=await import('../runtime/routing.mjs');
 const current={provider:'p',model:'selected',reasoningEffort:'high'};
 const a={model:{current:()=>current},options:{provider:'p',model:'created'},session:{snapshotEvents:()=>[],requestHeader:()=>undefined}};
 const pool=normalizeRouting({routes:[]});
 assert.deepEqual(authorizedRoutes(a),[{provider:'p',model:'selected'}]);
 assert.deepEqual(selectRoute(pool,a,'qa-android'),{...current,routeId:'current-session'});
 delete a.model;
 assert.equal(currentSessionModel(a).model,'created');
 a.session.requestHeader=()=>({config:{provider:'p',model:'requested'}});
 a.model={current:()=>current};
 assert.equal(selectRoute(pool,a,'qa-android').model,'requested');
 a.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[{provider:'p',model:'other'}]}}];
 assert.throws(()=>selectRoute(pool,a,'qa-android'),/No authorized/);
 a.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}];
 assert.deepEqual(authorizedRoutes(a),[]);
});
