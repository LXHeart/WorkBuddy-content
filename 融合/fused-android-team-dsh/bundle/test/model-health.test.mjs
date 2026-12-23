import test from 'node:test';
import assert from 'node:assert/strict';
import {ModelHealth,modelFailure,availableCandidates,resolveAvailableRoute} from '../runtime/model-health.mjs';
import {normalizeRouting} from '../runtime/routing.mjs';

function fixture(){
 const state={},store={read:fn=>structuredClone(fn(state)),transaction:fn=>structuredClone(fn(state))};
 const routes=['default','backup','quality','disabled','other-role','unauthorized'].map((id,i)=>({id,provider:'p',model:id,status:id==='disabled'?'disabled':'enabled',qualityRank:20-i,roles:id==='other-role'?['qa-android']:['*']}));
 const pool=normalizeRouting({routes,defaultRouteId:'default',backupRouteIds:['backup'],allowCurrentSessionFallback:false});
 const agent={id:'root',session:{requestHeader:()=>({config:routes[0]}),snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:routes.filter(r=>r.id!=='unauthorized')}}]}};
 const runtime={pool,modelHealth:new ModelHealth(store),refreshModels(){},assertModelSnapshot(){},ctx:{llm:{resolveCallConfig:async()=>{}}}};
 return {runtime,agent,pool};
}

test('only provider availability errors trip health; malformed tool JSON and context overflow do not',()=>{
 for(const error of [{code:'AUTH',message:'401'},{code:'QUOTA',message:'credit exhausted'},{code:'TIMEOUT',message:'slow'},{code:'SERVER',message:'524'},
  {code:'INVALID_REQUEST',message:'Модель glm-5.3 сейчас недоступна.'},{code:'INVALID_REQUEST',message:'model xyz is not available'}])assert.ok(modelFailure(error));
 for(const error of [{code:'INVALID_REQUEST',message:'unsupported temperature parameter'},{code:'INVALID_REQUEST',message:'maximum context length exceeded'},
  {code:'SERVER',message:'Tool call "android_evaluation_report": malformed JSON. Received arguments: model not found'},
  {code:'ABORTED',message:'model unavailable'},new Error('Test assertion failed'),new Error('scope forbidden')])assert.equal(modelFailure(error),null);
});

test('healthy alternatives retain pool ordering and cannot bypass role, enabled state, authorization or exact-model quarantine',()=>{
 const {runtime:r,agent,pool}=fixture();
 r.modelHealth.record(agent.id,pool.routes[0],{code:'AUTH'},'attempt-a');
 r.modelHealth.record(agent.id,pool.routes[0],{code:'AUTH'},'attempt-a');
 assert.equal(r.modelHealth.get(agent.id,pool.routes[0]).failures,1);
 assert.deepEqual(availableCandidates(r,agent,'android-state').map(x=>x.routeId),['backup','quality']);
 r.pool=normalizeRouting({...pool,routes:pool.routes.map(x=>x.id==='default'?{...x,id:'renamed'}:x),defaultRouteId:'renamed'});
 assert.deepEqual(availableCandidates(r,agent,'android-state').map(x=>x.routeId),['backup','quality'],'renaming a route must not reset its health');
 assert.equal(r.modelHealth.get(agent.id,{provider:'another',model:'default'}),null);
 assert.equal(r.modelHealth.get('another-root',pool.routes[0]),null);
});

test('preflight tries at most three distinct models and explicit routes never silently switch',async()=>{
 const {runtime:r,agent,pool}=fixture(),calls=[];
 r.ctx.llm.resolveCallConfig=async c=>{calls.push(c.model);throw Object.assign(new Error('HTTP 503 unavailable'),{code:'SERVER'});};
 await assert.rejects(resolveAvailableRoute(r,agent,'android-state',undefined,{pool},new AbortController().signal),/503/);
 assert.deepEqual(calls,['default','backup','quality']);
 await assert.rejects(resolveAvailableRoute(r,agent,'android-state','default',{pool}),{code:'MODEL_QUARANTINED'});
 assert.equal(calls.length,3);
});

test('cancelled or revoked preflight never quarantines a model or starts an alternative',async()=>{
 const {runtime:r,agent,pool}=fixture(),abort=new AbortController();let calls=0;
 r.ctx.llm.resolveCallConfig=async()=>{calls++;abort.abort(new Error('user stopped'));throw Object.assign(new Error('connection lost'),{code:'TRANSPORT'});};
 await assert.rejects(resolveAvailableRoute(r,agent,'android-state',undefined,{pool},abort.signal),/user stopped/);
 assert.equal(calls,1);assert.equal(r.modelHealth.get(agent.id,pool.routes[0]),null);
 r.ctx.llm.resolveCallConfig=async()=>{calls++;agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}];};
 await assert.rejects(resolveAvailableRoute(r,agent,'android-state',undefined,{pool}),/not authorized/);
 assert.equal(calls,2);
});
