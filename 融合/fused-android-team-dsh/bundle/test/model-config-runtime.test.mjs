import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { AndroidRuntime,runtimeFor,runtimes } from '../runtime/adapter.mjs';
import { readModelPool,saveModelPool,previewModelPool } from '../runtime/model-pool-settings.mjs';
import { modelPoolConfirmation,confirmModelPool } from '../runtime/model-pool-confirmation.mjs';
import { selectRoute } from '../runtime/routing.mjs';
const routes=['a','b','c'].map((id,i)=>({id,provider:'p',model:id,status:'enabled',roles:['*'],qualityRank:30-i*10}));
const task=id=>({id,objective:'Implement one state transition',deliverable:'one reducer',ac:['one'],dependencies:[],baseline:'fixed',scope:{read:['src/'],write:[`src/${id}.js`],forbid:[]},contracts:{input:'v1',output:'v1',frozen:true},selfTests:['one'],integrationOwner:'integrator',seams:['state-page'],resources:[]});
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-model-runtime-')));fs.mkdirSync(path.join(root,'src'));
 const agent={id:'root',session:{header:{id:'root',cwd:root},seq:1,snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:routes}}],requestHeader:()=>({config:routes[0]})}};
 const starts=[],finishes=[],snapshots=new Map();
 const ctx={logger:{warn(){}},workingDirectory:{get:()=>root},userQuestions:{ask:async()=>{throw new Error('Unexpected confirmation');}},llm:{resolveCallConfig:async c=>c},sessionQuery:{readSession:async id=>snapshots.get(id)},subagents:{resolveMaxDepth:n=>n,startActivation:async spec=>{
  starts.push(spec);snapshots.set(spec.childId,{session:{id:spec.childId,cwd:root,parentSession:spec.parent.id},events:[{seq:0,type:'turn/end',data:{reason:{kind:'completed'}}}]});
  return {childId:spec.childId,name:spec.name,messageId:'msg',result:new Promise(resolve=>finishes.push(resolve))};
 },sendMessage:async()=>{throw new Error('Expected a fresh model session');}}};
 let runtime;
 t.after(async()=>{finishes.forEach(done=>done({stopReason:'completed',output:[]}));if(runtime){runtime._retryEvaluation=()=>{};await runtime.close();}runtimes.delete(root);fs.rmSync(root,{recursive:true,force:true});});
 const save=patch=>{const view=readModelPool(root,agent);return saveModelPool(root,agent,{routing:{...view.routing,...patch},expectedToken:view.token});};
 save({routes,defaultRouteId:'a',backupRouteIds:['b'],allowCurrentSessionFallback:false});
 runtime=runtimeFor(ctx,agent,{initialize:true});runtime._retryEvaluation=()=>{};
 return {root,agent,ctx,runtime,starts,save,finishes,snapshots};
}

test('saving during a running attempt changes only future tasks; same and new sessions initialize without restart',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};
 assert.equal((await confirmModelPool(r,f.agent)).confirmed,true);
 const first=await r.dispatch(f.agent,{roleId:'android-state',task:task('first')});
 const before=JSON.stringify(r.controller.getAttempt(first.attemptId)),setup=fs.readFileSync(r.setupPath);
 f.save({defaultRouteId:'b'});
 assert.equal(runtimeFor(f.ctx,f.agent,{initialize:true}),r);
 assert.equal(runtimeFor(f.ctx,{...f.agent,id:'new-root'},{initialize:true}),r);
 assert.equal(modelPoolConfirmation(r,{...f.agent,id:'new-root'}).required,false);
 const second=await r.dispatch(f.agent,{roleId:'android-state',task:task('second')});
 assert.equal(first.route.model,'a');assert.equal(second.route.model,'b');
 assert.equal(JSON.stringify(r.controller.getAttempt(first.attemptId)),before);
 assert.deepEqual(fs.readFileSync(r.setupPath),setup);
 assert.equal(second.routeDecision.configRevision,2);
 assert.equal(r.controller.getAttempt(second.attemptId).routeDecision.selectedRoute.model,'b');
 assert.throws(()=>r.assertFile({id:first.childId},'.android-models.json',true),/Protected/);
});

test('editing priority and synchronizing candidate display never persists an unselected fallback as disabled',t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-model-draft-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const current={provider:'p',model:'current'},engineer={...routes[0],roles:['android-state']};
 const agent={id:'root',session:{header:{},requestHeader:()=>({config:current}),snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[current,engineer]}}]}};
 fs.writeFileSync(path.join(root,'.android-team.json'),JSON.stringify({routing:{routes:[engineer],allowCurrentSessionFallback:true}}));
 const source=fs.readFileSync(new URL('../../model-pool-panel/client.js',import.meta.url),'utf8');
 const extract=name=>source.match(new RegExp('    function '+name+'\\([^]*?\\n    }'))[0];
 const context=vm.createContext({clone:value=>JSON.parse(JSON.stringify(value)),same:(a,b)=>a.provider===b.provider&&a.model===b.model});
 vm.runInContext(extract('draftOf')+'\n'+extract('rowsOf')+'\n'+extract('changeModel'),context);
 const view=readModelPool(root,agent),draft=JSON.parse(JSON.stringify(context.draftOf(view)));
 assert.equal(context.rowsOf(view,draft,{models:[{provider:'other',model:'hidden'}]}).length,3);
 assert.equal(draft.routes.length,1);draft.routes[0].qualityRank=99;
 const saved=saveModelPool(root,agent,{routing:draft,expectedToken:view.token});
 assert.equal(selectRoute(saved.routing,agent,'qa-android').routeId,'current-session');
 const disabled=JSON.parse(JSON.stringify(context.changeModel(saved.routing,current,'disabled')));
 const forbidden=saveModelPool(root,agent,{routing:disabled,expectedToken:saved.token});
 assert.throws(()=>selectRoute(forbidden.routing,agent,'qa-android'),/No authorized/);
 const cleared=JSON.parse(JSON.stringify(context.changeModel(forbidden.routing,current,'unselected')));
 assert.equal(selectRoute(cleared,agent,'qa-android').routeId,'current-session');
});

test('configuration edit during provider resolution fences launch with no task side effects',async t=>{
 const f=fixture(t);let resume;
 f.ctx.llm.resolveCallConfig=()=>new Promise(resolve=>{resume=resolve;});
 const pending=f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('race')});
 await new Promise(resolve=>setImmediate(resolve));
 f.save({defaultRouteId:'b'});resume({});
 await assert.rejects(pending,{code:'MODEL_CONFIG_CHANGED'});
 assert.equal(f.starts.length,0);assert.equal(f.runtime.slots.list().length,0);assert.deepEqual(f.runtime.controller.getState().attempts,{});
});

test('preflight fallback is recorded, but an ambiguous activation failure never starts a backup actor',async t=>{
 const f=fixture(t);f.runtime.pumpEvaluation=async()=>{};
 f.ctx.llm.resolveCallConfig=async config=>{if(config.model==='a')throw new Error('provider unavailable');return config;};
 const result=await f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('backup')});
 assert.equal(result.route.model,'b');assert.equal(result.routeDecision.plannedRoute.model,'a');assert.equal(result.routeDecision.failures.length,1);assert.equal(f.starts.length,1);
 f.ctx.llm.resolveCallConfig=async config=>config;let launches=0;
 f.ctx.subagents.startActivation=async()=>{launches++;throw new Error('unknown activation state');};
 await assert.rejects(f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('ambiguous')}),/unknown activation/);
 assert.equal(launches,1);assert.ok(f.runtime.slots.list().some(slot=>slot.status==='unknown'));
});

test('authorization changes update the route snapshot without requiring another confirmation',async t=>{
 const f=fixture(t),r=f.runtime;
 assert.equal(modelPoolConfirmation(r,f.agent).confirmed,true);
 f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[...routes].reverse()}}];
 assert.equal(modelPoolConfirmation(r,f.agent).confirmed,true);
 f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:routes.slice(0,2)}}];
 assert.equal(modelPoolConfirmation(r,f.agent).required,false);
 assert.throws(()=>selectRoute(r.pool,f.agent,'android-state','c'),/authorized/);
 let calls=0;f.ctx.userQuestions.ask=async request=>{calls++;return {answers:[{id:request.questions[0].id,selected:[request.questions[0].options[0].label]}]};};
 await confirmModelPool(r,f.agent);assert.equal(calls,0);
});

test('idle evaluator is replaced when its configured role model changes',async t=>{
 const f=fixture(t),r=f.runtime,release=r.releases.resolve('evaluator');
 r._selectEvaluator(f.agent,'old',release.hash,{provider:'p',model:'a',routeId:'a'});
 r._saveEvaluator(f.agent.id,{parentId:f.agent.id,sessionId:'old',releaseHash:release.hash,route:{provider:'p',model:'a',routeId:'a'}});
 f.snapshots.set('old',{session:{id:'old',cwd:f.root,parentSession:f.agent.id},events:[]});
 f.save({roleRoutes:{evaluator:'b'}});r.refreshModels();
 assert.equal(await r._loadEvaluator(f.agent,release,selectRoute(r.pool,f.agent,'evaluator')),false);
 assert.equal(r.evaluatorSession,null);
});

test('role preview excludes lead and uses exactly dispatch selection; invalid references and unauthorized saves fail',t=>{
 const f=fixture(t),view=readModelPool(f.root,f.agent),routing={...view.routing,roleRoutes:{'qa-android':'c'}};
 const preview=previewModelPool(f.root,f.agent,routing).preview;
 assert.equal(preview.some(row=>row.roleId==='lead'),false);
 assert.equal(preview.find(row=>row.roleId==='qa-android').selected.model,'c');
 assert.throws(()=>previewModelPool(f.root,f.agent,{...routing,roleRoutes:{lead:'a'}}),{code:'MODEL_POOL_ROLE'});
 assert.throws(()=>previewModelPool(f.root,f.agent,{...routing,defaultRouteId:'missing'}),/Unknown/);
 f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}];
 assert.throws(()=>saveModelPool(f.root,f.agent,{routing,expectedToken:view.token}),{code:'MODEL_POOL_CAS'});
});

test('copying model settings does not transfer live session authorization',async t=>{
 const f=fixture(t),other=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-model-consent-copy-')));
 t.after(()=>fs.rmSync(other,{recursive:true,force:true}));
 fs.copyFileSync(path.join(f.root,'.android-models.json'),path.join(other,'.android-models.json'));
 const copied=new AndroidRuntime(f.ctx,other);t.after(()=>copied.close());
 assert.equal(modelPoolConfirmation(copied,f.agent).required,false);
 assert.notEqual(modelPoolConfirmation(copied,f.agent).token,modelPoolConfirmation(f.runtime,f.agent).token);
 const denied={...f.agent,session:{...f.agent.session,snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}]}};
 assert.throws(()=>selectRoute(copied.pool,denied,'android-state'),/authorized/);
 assert.equal(modelPoolConfirmation(f.runtime,f.agent).confirmed,true);
});

async function providerEnd(f,index,error,{tools=false}={}){
 const spec=f.starts[index];
 const events=[...(tools?[{seq:0,type:'tool/call',data:{name:'read'}}]:[]),{seq:1,type:'turn/end',data:{reason:{kind:'error',error}}}];
 f.snapshots.set(spec.childId,{session:{id:spec.childId,cwd:f.root,parentSession:f.agent.id},events});
 const attempt=Object.values(f.runtime.controller.getState().attempts).find(a=>a.actorId===spec.childId);
 await f.runtime.settle(attempt.id,{stopReason:'error',output:[]},f.agent);
 return attempt;
}

test('real terminal AUTH evidence quarantines the exact model and zero-tool retry retains task/release across reload',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};f.save({backupRouteIds:[]});
 const first=await r.dispatch(f.agent,{roleId:'qa-android',task:{...task('auth'),scope:{read:['src/'],write:[],forbid:[]}}});
 await providerEnd(f,0,{code:'AUTH',message:'HTTP 401 Invalid Authorization header or token'});
 assert.equal(r.controller.getAttempt(first.attemptId).modelFailure.kind,'authentication');
 assert.match(r.controller.getAttempt(first.attemptId).error,/401/);
 const view=await r.models(f.agent,{roleId:'qa-android'});assert.equal(view.preferred.model,'b');assert.equal(view.routes.find(x=>x.model==='a').eligible,false);
 await assert.rejects(r.retryModel(f.agent,{attemptId:first.attemptId,routeId:'a'}),{code:'MODEL_QUARANTINED'});
 const second=await r.retryModel(f.agent,{attemptId:first.attemptId});
 assert.equal(second.route.model,'b');assert.equal(second.releaseHash,first.releaseHash);
 assert.equal(r.controller.getAttempt(second.attemptId).taskId,'auth');assert.equal(second.routeDecision.retryOf,first.attemptId);
 const {ModelHealth}=await import('../runtime/model-health.mjs');assert.equal(new ModelHealth(r.controller.store).get('root',first.route).blocked,true);
 assert.equal(new ModelHealth(r.controller.store).get('other-root',first.route),null);
 await providerEnd(f,1,{code:'TIMEOUT',message:'request timed out'});
 const third=await r.retryModel(f.agent,{attemptId:second.attemptId});assert.equal(third.route.model,'c');
 await providerEnd(f,2,{code:'QUOTA',message:'insufficient credits'});
 await assert.rejects(r.retryModel(f.agent,{attemptId:third.attemptId}),/MODEL_RETRY_LIMIT/);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:task('exhausted')}),/MODEL_POOL_EXHAUSTED/);
 assert.equal(f.starts.length,3);assert.equal(r.slots.list().length,0);
});

test('partial tool execution cannot replay through model retry; next scoped work uses another model',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};
 const first=await r.dispatch(f.agent,{roleId:'android-state',task:task('partial')});
 await providerEnd(f,0,{code:'TRANSPORT',message:'connection lost'},{tools:true});
 await assert.rejects(r.retryModel(f.agent,{attemptId:first.attemptId}),/MODEL_RETRY_PARTIAL_WORK/);
 const next=await r.dispatch(f.agent,{roleId:'android-state',task:task('remaining')});assert.equal(next.route.model,'b');
 await assert.rejects(r.retryModel({...f.agent,id:'other'},{attemptId:first.attemptId}),/another lead/);
});

test('reload imports old provider errors without changing attempts or releasing unknown resources',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};
 const first=await r.dispatch(f.agent,{roleId:'android-state',task:task('historical')});
 await providerEnd(f,0,{code:'INVALID_REQUEST',message:'Модель a сейчас недоступна. Открой список моделей и выбери другую.'});
 r.controller.store.transaction(s=>{delete s.modelHealth;delete s.attempts[first.attemptId].modelFailure;s.attempts[first.attemptId].resourcesHeld=true;s.attempts[first.attemptId].handoffRequired=true;});
 const imported=await r.recoverModelHealth(f.agent);assert.equal(imported.blocked,1);
 assert.equal(r.controller.getAttempt(first.attemptId).resourcesHeld,true);
 await assert.rejects(r.retryModel(f.agent,{attemptId:first.attemptId}),/MODEL_RETRY_UNSAFE/);
 assert.equal((await r.models(f.agent,{roleId:'android-state'})).preferred.model,'b');
});

test('business and malformed tool failures do not quarantine a model or enable retry',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};
 const first=await r.dispatch(f.agent,{roleId:'android-state',task:task('bad-json')});
 await providerEnd(f,0,{code:'INVALID_REQUEST',message:'Tool call "android_report": invalid JSON. Received arguments: model unavailable'});
 assert.equal(r.modelHealth.get(f.agent.id,first.route),null);
 await assert.rejects(r.retryModel(f.agent,{attemptId:first.attemptId}),/MODEL_RETRY_NOT_PROVIDER/);
});

test('concurrent retry calls cannot race the latest-attempt fence or leave an extra actor',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>{};
 const first=await r.dispatch(f.agent,{roleId:'android-state',task:task('retry-race')});
 await providerEnd(f,0,{code:'AUTH',message:'401'});
 const resolvers=[];f.ctx.llm.resolveCallConfig=()=>new Promise(resolve=>resolvers.push(resolve));
 const one=r.retryModel(f.agent,{attemptId:first.attemptId}),two=r.retryModel(f.agent,{attemptId:first.attemptId});
 const rejected=assert.rejects(two,/MODEL_RETRY_LIMIT/);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(resolvers.length,2);
 resolvers[0]({});await one;resolvers[1]({});await rejected;
 assert.equal(f.starts.length,2);assert.equal(r.controller.getTask('retry-race').attemptIds.length,2);assert.equal(r.slots.list().length,1);
});
