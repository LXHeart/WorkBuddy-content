import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AndroidRuntime, runtimes } from '../runtime/adapter.mjs';
import { readModelPool,saveModelPool,previewModelPool } from '../runtime/model-pool-settings.mjs';
import { apply as applyScope } from '../scope.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const routes=['a','b','c'].map(id=>({id,provider:'p',model:id,status:'enabled',roles:['*']}));
function fixture(t){
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-parallel-eval-')));fs.mkdirSync(path.join(root,'src'));
 const notices=[],starts=[],snapshots=new Map(),completions=new Map(),warnings=[];
 const agent={id:'root',inject:msg=>notices.push(msg),session:{header:{id:'root',cwd:root},snapshotEvents:()=>[{type:'subagent/model-selection-policy',data:{allowedModels:routes}}],requestHeader:()=>({config:routes[0]})}};
 const ctx={logger:{warn:message=>warnings.push(message)},workingDirectory:{get:()=>root},llm:{resolveCallConfig:async x=>x},sessionQuery:{readSession:async id=>snapshots.get(id)},subagents:{resolveMaxDepth:n=>n,listDescendants:async()=>[],startActivation:async spec=>{
  starts.push(spec);snapshots.set(spec.childId,{session:{id:spec.childId,cwd:root,parentSession:agent.id},events:[{type:'user/message',seq:0,data:{}}]});
  return {childId:spec.childId,messageId:'message',result:new Promise((resolve,reject)=>completions.set(spec.childId,{resolve,reject}))};
 }}};
 const save=patch=>{const v=readModelPool(root,agent);return saveModelPool(root,agent,{routing:{...v.routing,...patch},expectedToken:v.token});};
 save({routes,defaultRouteId:'a',evaluatorRouteIds:['a','b','c'],allowCurrentSessionFallback:false});
 let runtime=new AndroidRuntime(ctx,root);runtime._retryEvaluation=()=>{};runtimes.set(root,runtime);
 const queue=(id='source')=>{
  runtime.controller.registerTask({id,objective:'Verify one reducer transition',deliverable:'one reducer',ac:['one'],dependencies:[],baseline:'fixed',scope:{read:['src/'],write:[`src/${id}.js`],forbid:[]},contracts:{input:'v1',output:'v1',frozen:true},selfTests:['one'],integrationOwner:'integrator',seams:['state-page'],resources:[]});
  const a=runtime.controller.createAttempt(id,{actorId:`actor-${id}`,roleId:'android-state',release:runtime.releases.resolve('android-state'),route:routes[0],parentSessionId:agent.id});
  runtime.controller.finishRun(a.id,{status:'error',actorStopped:true,error:'source failure'});return a;
 };
 const report=(index,patch={})=>({category:index===1?'dispatch_gap':'skill_gap',attribution:index===1?'lead':'child',evidence:['source-evidence'],finding:`finding-${index}`,evaluationBinding:JSON.parse(starts[index].prompt[0].text.split('\n').at(-1)).evaluationBinding,...patch});
 const end=async(index,{status='completed',data=report(index),model}={})=>{
  const spec=starts[index],snapshot=snapshots.get(spec.childId);snapshot.events.push({seq:1,type:'assistant/message',data:{message:{source:{provider:'p',model:model??spec.agentOptions.model},content:[{type:'text',text:JSON.stringify(data)}]}}},{seq:2,type:'turn/end',data:{reason:{kind:status}}});
  completions.get(spec.childId).resolve({stopReason:status,output:[]});await tick();await tick();
 };
 const toolsFor=group=>{const tools={};applyScope({workingDirectory:ctx.workingDirectory,systemPrompt:{section:()=>()=>{}},tools:{register:def=>{tools[def.name]=def;return()=>{};},guard:()=>()=>{},getAll:()=>[],restrict:()=>()=>{},events:{on:()=>()=>{}}},effect:fn=>fn(),on:()=>()=>{}},{group});return tools;};
 t.after(async()=>{await runtime.close({timeoutMs:1});runtimes.delete(root);fs.rmSync(root,{recursive:true,force:true});});
 return {root,agent,ctx,notices,starts,snapshots,completions,warnings,save,queue,report,end,toolsFor,get runtime(){return runtime;},restart:async()=>{await runtime.close({timeoutMs:1});runtime.controller.store.transaction(s=>{for(const q of Object.values(s.queue))if(q.lease)q.lease.expiresAt=0;});runtime=new AndroidRuntime(ctx,root);runtime._retryEvaluation=()=>{};runtimes.set(root,runtime);return runtime;}};
}
const synthesis=(r,key)=>({key,resultHash:r.controller.queue.getResult(key).resultHash,summary:'Integrate member-method and lead-dispatch findings',agreements:['Shared evidence'],disagreements:['Attribution differs; retain both issues'],actions:['Update method only after independent validation'],evidence:['source-evidence']});

test('one selected model per independent concurrent actor; identical frozen input and no early synthesis',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();
 r.slots.reserve('business','other');r.slots.reserve('business','other');
 const launched=await r.pumpEvaluation(f.agent);assert.equal(launched.agents.length,3);assert.equal(f.starts.length,3);
 assert.deepEqual(f.starts.map(s=>s.agentOptions.model),['a','b','c']);assert.equal(new Set(f.starts.map(s=>s.childId)).size,3);
 const packets=f.starts.map(s=>JSON.parse(s.prompt[0].text.split('\n').at(-1)));
 assert.equal(new Set(packets.map(p=>p.inputHash)).size,1);assert.equal(new Set(packets.map(p=>p.evaluationBinding.token)).size,3);
 assert.equal(r.slots.summary().parallelEvaluators,3);assert.throws(()=>r.slots.reserve('business','root'),{code:'CONCURRENCY_LIMIT'});
 await f.end(1);await f.end(0);assert.equal(r.controller.queue.getResult(launched.key),null);assert.equal(f.notices.length,0);
 assert.throws(()=>r.parallelEvaluation.synthesize(f.agent,{key:launched.key,resultHash:'fake',summary:'early'}));
 await f.end(2);const row=r.evaluations(f.agent,{key:launched.key});
 assert.equal(row.evaluation.result.complete,true);assert.equal(row.evaluation.result.members.length,3);assert.equal(f.notices.length,1);
 assert.deepEqual(row.evaluation.result.members.map(m=>m.report.finding),['finding-0','finding-1','finding-2']);
 assert.throws(()=>r.parallelEvaluation.synthesisFor(f.agent,launched.key));
 const integrated=r.parallelEvaluation.synthesize(f.agent,synthesis(r,launched.key));assert.equal(integrated.actorId,'root');
 assert.equal(r.parallelEvaluation.synthesisFor(f.agent,launched.key).synthesis.hash,integrated.hash);
 assert.equal(r.slots.summary().parallelEvaluators,0);assert.equal(r.controller.queue.list().length,1,'meta evaluations never recursively enqueue');
});

test('cross-model reports, overwrite, wrong root and stale synthesis hashes are rejected',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 assert.throws(()=>r.evaluationReport({id:f.starts[0].childId},f.report(1)),{code:'EVALUATOR_BINDING'});
 r.evaluationReport({id:f.starts[0].childId},f.report(0));
 assert.throws(()=>r.evaluationReport({id:f.starts[0].childId},f.report(0,{finding:'changed'})),{code:'EVALUATION_IMMUTABLE'});
 for(let i=0;i<3;i++)await f.end(i);
 assert.throws(()=>r.parallelEvaluation.synthesize({...f.agent,id:'other'},synthesis(r,key)),{code:'EVALUATOR_SYNTHESIS'});
 assert.throws(()=>r.parallelEvaluation.synthesize(f.agent,{...synthesis(r,key),resultHash:'bad'}),{code:'EVALUATOR_SYNTHESIS_CAS'});
 assert.throws(()=>r.evaluations({...f.agent,id:'other'},{key}),/not found/);
});

test('configuration changes affect next batches; current batch keeps all selected identities',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const first=await r.pumpEvaluation(f.agent);
 f.save({evaluatorRouteIds:['b']});for(let i=0;i<3;i++)await f.end(i);
 assert.deepEqual(r.evaluations(f.agent,{key:first.key}).evaluation.result.members.map(m=>m.route.model),['a','b','c']);
 f.queue('second');await r.pumpEvaluation(f.agent);assert.equal(f.starts.length,4);assert.equal(f.starts[3].agentOptions.model,'b');await f.end(3);
});

test('selected model preflight failure is retained, never substituted, and blocks candidate promotion',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();f.ctx.llm.resolveCallConfig=async c=>{if(c.model==='b')throw new Error('synthetic outage');return c;};
 const {key}=await r.pumpEvaluation(f.agent);assert.deepEqual(f.starts.map(s=>s.agentOptions.model),['a','c']);
 await f.end(0);await f.end(1);const row=r.evaluations(f.agent,{key}).evaluation.result;
 assert.equal(row.complete,false);assert.equal(row.members[1].status,'failed');assert.match(row.members[1].error,/outage/);
 r.parallelEvaluation.synthesize(f.agent,synthesis(r,key));assert.throws(()=>r.parallelEvaluation.synthesisFor(f.agent,key));
});

test('cold recovery keeps finished reports, reconciles running actors and does not duplicate models',async t=>{
 const f=fixture(t);f.queue();const {key}=await f.runtime.pumpEvaluation(f.agent);await f.end(0);
 const first=f.runtime.parallelEvaluation.get(key).members[0].reportHash;
 const r=await f.restart();await r.pumpEvaluation(f.agent);assert.equal(f.starts.length,3);
 await f.end(1);await f.end(2);await r.parallelEvaluation.reconcile(f.agent);
 assert.equal(f.starts.length,3);assert.equal(r.parallelEvaluation.get(key).members[0].reportHash,first);
 assert.equal(r.evaluations(f.agent,{key}).evaluation.result.complete,true);
});

test('missing termination retains the actor reservation for reconciliation',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 await f.end(1);await f.end(2);await r.parallelEvaluation.reconcile(f.agent);
 assert.equal(r.parallelEvaluation.get(key).members[0].status,'running');assert.equal(r.controller.queue.getResult(key),null);
 assert.equal(r.slots.summary().parallelEvaluators,1);assert.equal((await r.pumpEvaluation(f.agent)).status,'busy');
});

test('completed members survive a crash before aggregation, including a leftover released slot',async t=>{
 const f=fixture(t);f.queue();const {key}=await f.runtime.pumpEvaluation(f.agent);
 f.runtime.parallelEvaluation.finish=async()=>{};
 for(let i=0;i<3;i++)await f.end(i);
 const old=f.runtime.parallelEvaluation.get(key);assert.ok(old.members.every(m=>m.stopped));
 f.runtime.controller.store.transaction(s=>{const m=old.members[0];s.executionSlots[m.slotId]={id:m.slotId,kind:'evaluation-member',actorId:m.actorId,parentId:'root',batchKey:key,memberId:m.id};});
 const r=await f.restart();await r.pumpEvaluation(f.agent);
 assert.equal(f.starts.length,3);assert.equal(r.evaluations(f.agent,{key}).evaluation.result.complete,true);
 assert.equal(r.slots.summary().parallelEvaluators,0);
});

test('record-before-ack crash recovers without replay and exposes pending synthesis',async t=>{
 const f=fixture(t);f.queue();const {key}=await f.runtime.pumpEvaluation(f.agent);
 f.runtime.controller.queue.ack=()=>{throw new Error('synthetic ack interruption');};
 for(let i=0;i<3;i++)await f.end(i);
 const hash=f.runtime.controller.queue.getResult(key).resultHash;
 const r=await f.restart();await r.pumpEvaluation(f.agent);
 assert.equal(f.starts.length,3);assert.equal(r.controller.queue.getResult(key).resultHash,hash);
 assert.equal(r.parallelEvaluation.get(key).status,'awaiting_synthesis');
 assert.equal((await r.parallelEvaluation.wait(f.agent,key,{waitMs:0})).status,'ready');
});

test('expired active lease reconciles the same actors and wakes a root waiting for results',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 const packetHash=r.parallelEvaluation.get(key).packetHash;
 r.controller.store.transaction(s=>{s.queue[key].lease.expiresAt=0;});
 await r.parallelEvaluation.reconcile(f.agent);
 assert.equal(f.starts.length,3);assert.equal(r.parallelEvaluation.get(key).packetHash,packetHash);
 let returned=false;const waiting=r.parallelEvaluation.wait(f.agent,key,{waitMs:5000}).then(value=>{returned=true;return value;});
 await f.end(0);await f.end(1);assert.equal(returned,false);await f.end(2);
 const result=await waiting;assert.equal(result.status,'ready');assert.equal(result.complete,true);
 assert.equal(result.resultHash,r.evaluations(f.agent,{key}).evaluation.resultHash);
});

test('ambiguous activation failure never respawns an existing actor and awaits its real stop',async t=>{
 const f=fixture(t),r=f.runtime,original=f.ctx.subagents.startActivation;f.queue();
 f.ctx.subagents.startActivation=async spec=>{const activation=await original(spec);if(spec.agentOptions.model==='b')throw new Error('synthetic connection lost after spawn');return activation;};
 const {key}=await r.pumpEvaluation(f.agent);assert.equal(r.parallelEvaluation.get(key).members[1].status,'unknown');
 await f.end(0);await f.end(2);assert.equal(r.controller.queue.getResult(key),null);
 await r.parallelEvaluation.reconcile(f.agent);assert.equal(f.starts.length,3);
 await f.end(1);await r.parallelEvaluation.reconcile(f.agent);
 assert.equal(r.evaluations(f.agent,{key}).evaluation.result.complete,true);assert.equal(f.starts.length,3);
});

test('wrong-model or missing report fails evaluation but a real terminal boundary releases the slot',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 await f.end(0,{model:'wrong-model'});await f.end(1,{data:{}});await f.end(2);
 const result=r.evaluations(f.agent,{key}).evaluation.result;
 assert.equal(result.complete,false);assert.deepEqual(result.members.map(m=>m.status),['failed','failed','completed']);
 assert.equal(r.slots.summary().parallelEvaluators,0);
});

test('multi-model settings preview, duplicate selection, disabled and unauthorized routes',t=>{
 const f=fixture(t),view=readModelPool(f.root,f.agent);
 const p=previewModelPool(f.root,f.agent,view.routing).preview.find(row=>row.roleId==='evaluator');assert.equal(p.mode,'parallel');assert.deepEqual(p.members.map(m=>m.selected.model),['a','b','c']);
 assert.throws(()=>f.save({evaluatorRouteIds:['a','a']}),/distinct/);
 assert.throws(()=>f.save({routes:routes.map(r=>r.id==='b'?{...r,status:'disabled'}:r)}),{code:'MODEL_POOL_EVALUATOR'});
 assert.throws(()=>f.save({roleRoutes:{evaluator:'a'}}),/instead/);
 f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:routes.slice(0,1)}}];
 assert.throws(()=>f.save({evaluatorRouteIds:['b']}),{code:'MODEL_POOL_EVALUATOR'});
});

test('only root can synthesize and propose, evaluator cannot bypass consolidation or publication',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();
 const evalTools=f.toolsFor('evaluator'),leadTools=f.toolsFor('lead');
 const invoke=(name,args)=>leadTools[name].execute(args,{agent:f.agent,signal:new AbortController().signal});
 const queued=await invoke('android_evaluate',{waitMs:0}),{key}=queued;
 assert.equal(queued.status,'pending');assert.equal(f.starts.length,3);
 assert.equal(evalTools.android_evaluation_synthesize,undefined);assert.equal(evalTools.android_propose_synthesized,undefined);assert.equal(evalTools.android_publish,undefined);
 const parent=r.releases.resolve('android-state'),candidate={roleId:'android-state',version:'v0004',parentHash:parent.hash,files:{'SKILL.md':parent.files['SKILL.md']+'\nAdditional method.'},reason:'consolidated evidence'};
 await assert.rejects(evalTools.android_propose.execute({candidate},{agent:{id:f.starts[0].childId},signal:new AbortController().signal}),/registered evaluator/);
 await assert.rejects(invoke('android_propose_synthesized',{key,candidate}),/Complete model reports/);
 for(let i=0;i<3;i++)await f.end(i);
 assert.equal((await invoke('android_evaluate',{waitMs:0})).status,'ready');assert.equal(f.starts.length,3);
 await invoke('android_evaluation_synthesize',synthesis(r,key));const proposed=await invoke('android_propose_synthesized',{key,candidate});
 assert.equal(proposed.authorId,'root');assert.equal(proposed.sourceEvaluationKey,key);assert.ok(proposed.sourceSynthesisHash);
 await assert.rejects(invoke('android_publish',{candidateId:proposed.id}),{code:'UNVERIFIED_CANDIDATE'});
});

test('session review: omitted optional event fields and large observations create bounded digestible packets',async t=>{
 const f=fixture(t),r=f.runtime,a=f.queue();
 f.snapshots.set(a.actorId,{session:{id:a.actorId,cwd:f.root,parentSession:'root'},events:[{seq:0,type:'tool/result',data:{message:{content:[{type:'text',text:'real event without time/error'}]}}}]});
 r.controller.store.transaction(s=>{s.attempts[a.id].endSeq=0;});
 r.controller.appendEvidence(a.id,{kind:'huge',text:'large-observation'.repeat(20000)});
 // Test the latest frozen revision, retaining older records as audit history.
 const latest=r.controller.queue.list().at(-1);r.controller.queue.lease=((original)=> (worker,opts)=>original.call(r.controller.queue,worker,{...opts,key:latest.key}))(r.controller.queue.lease);
 const launch=await r.pumpEvaluation(f.agent),batch=r.parallelEvaluation.get(launch.key);
 assert.ok(batch.packetHash);assert.ok(JSON.stringify(batch.packet).length<50000);
 assert.ok(batch.packet.attempt.evidence.some(x=>x.kind==='huge'));
 const e=await r.evidence({id:f.starts[0].childId},a.id,{observationIndex:0});assert.ok(e.nextOffset);assert.match(e.content,/large-observation/);
 assert.equal(f.starts.length,3);assert.equal(r.controller.queue.list().at(-1).failures.length,0);
});

test('session review: prelaunch failures leave no ghost slots; old ghost reservations recover without releasing unknown actors',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const original=r.evidence;
 r.evidence=async()=>{throw new Error('synthetic packet failure');};
 await assert.rejects(r.pumpEvaluation(f.agent),/packet failure/);
 assert.equal(r.slots.summary().parallelEvaluators,0);assert.equal(f.starts.length,0);
 const batch=r.controller.store.read(s=>Object.values(s.evaluationBatches)[0]);
 r.controller.store.transaction(s=>{const b=s.evaluationBatches[batch.key];for(const [i,m] of b.members.entries()){
  m.status=i===2?'unknown':'pending';m.slotId='ghost-'+i;s.executionSlots[m.slotId]={id:m.slotId,kind:'evaluation-member',parentId:'root',batchKey:b.key,memberId:m.id,actorId:m.actorId,status:i===2?'unknown':'reserved'};
 }s.queue[b.key].status='needs_attention';});
 r.evidence=original;const before=r.controller.queue.list().map(q=>q.attempts);
 const result=await r.pumpEvaluation(f.agent);assert.equal(result.status,'blocked');
 assert.equal(r.slots.list().filter(s=>s.kind==='evaluation-member').length,1);
 assert.equal(r.slots.list().find(s=>s.kind==='evaluation-member').status,'unknown');
 assert.deepEqual(r.controller.queue.list().map(q=>q.attempts),before);
});

test('session review: retry waits keep their own batch and never consume another item retry budget',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 r.parallelEvaluation.close();r.parallelEvaluation.active=null;
 r.controller.store.transaction(s=>{s.queue[key].status='retry_wait';delete s.queue[key].lease;s.queue[key].availableAt=Date.now()+60000;});
 f.queue('unrelated');const other=r.controller.queue.list().find(q=>q.key!==key);
 assert.equal((await r.pumpEvaluation(f.agent)).status,'empty');
 assert.equal(r.controller.queue.list().find(q=>q.key===other.key).attempts,0);
 assert.equal(f.starts.length,3);
});

test('round two: old-root unstarted slots recover globally, while live leases and unknown actors stay reserved',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();r.evidence=async()=>{throw new Error('packet preparation failed');};
 await assert.rejects(r.pumpEvaluation(f.agent),/packet preparation/);
 const batch=Object.values(r.controller.getState().evaluationBatches)[0];
 r.controller.store.transaction(s=>{
  const b=s.evaluationBatches[batch.key];b.parentId='old-root';s.queue[b.key].status='needs_attention';
  b.members.forEach((m,i)=>{m.status=i===2?'unknown':'pending';m.slotId=`old-${i}`;
   s.executionSlots[m.slotId]={id:m.slotId,kind:'evaluation-member',parentId:'old-root',batchKey:b.key,memberId:m.id,actorId:m.actorId,status:i===2?'unknown':'reserved'};
  });
 });
 r.parallelEvaluation.repairUnstarted();
 assert.deepEqual(r.slots.list().map(s=>s.id),['old-2']);
 assert.equal(r.controller.queue.list()[0].status,'needs_attention','old failure history is retained');
 r.controller.store.transaction(s=>{
  const b=s.evaluationBatches[batch.key],m=b.members[0];m.slotId='live';
  s.queue[b.key].status='leased';s.queue[b.key].lease={expiresAt:Date.now()+60000};
  s.executionSlots.live={id:'live',kind:'evaluation-member',parentId:'old-root',batchKey:b.key,memberId:m.id,actorId:m.actorId,status:'reserved'};
 });
 r.parallelEvaluation.repairUnstarted();assert.ok(r.slots.list().some(s=>s.id==='live'));
});

async function providerOutage(f,index,error){
 const spec=f.starts[index],snapshot=f.snapshots.get(spec.childId);
 snapshot.events.push({seq:1,type:'turn/end',data:{reason:{kind:'error',error}}});
 await f.runtime.parallelEvaluation.onEvent({id:spec.childId},snapshot.events.at(-1));
}

test('terminal evaluator outages use distinct authorized replacement and retain original error and binding history',async t=>{
 const f=fixture(t),r=f.runtime;f.save({evaluatorRouteIds:['a','b']});f.queue();const {key}=await r.pumpEvaluation(f.agent);
 await f.end(1);
 await providerOutage(f,0,{code:'SERVER',message:'HTTP 524 origin timed out'});
 assert.deepEqual(f.starts.map(s=>s.agentOptions.model),['a','b','c']);
 const member=r.parallelEvaluation.get(key).members[0];assert.equal(member.route.model,'c');assert.equal(member.history[0].route.model,'a');assert.match(member.history[0].error,/524/);
 assert.equal(member.requestedRoute.model,'a');assert.notEqual(member.actorId,f.starts[0].childId);
 f.completions.get(f.starts[0].childId).reject(new Error('late original activation rejection'));await tick();await tick();
 assert.equal(r.parallelEvaluation.get(key).members[0].status,'running');
 assert.throws(()=>r.evaluationReport({id:f.starts[0].childId},f.report(0)),/No active evaluator/);
 await f.end(2);
 const result=r.evaluations(f.agent,{key}).evaluation.result;assert.equal(result.complete,true);assert.equal(result.members[0].history[0].modelFailure.kind,'transport');
 f.queue('second-healthy');await r.pumpEvaluation(f.agent);
 assert.equal(f.starts.filter(s=>s.agentOptions.model==='a').length,1,'next batch must not call quarantined model again');
 assert.deepEqual(f.starts.slice(3).map(s=>s.agentOptions.model).sort(),['b','c']);
});

test('exhausted evaluator pool keeps partial results and never duplicates a selected model',async t=>{
 const f=fixture(t),r=f.runtime;f.queue();const {key}=await r.pumpEvaluation(f.agent);
 await providerOutage(f,0,{code:'AUTH',message:'HTTP 401 invalid token'});await f.end(1);await f.end(2);
 assert.equal(f.starts.length,3);
 const result=r.evaluations(f.agent,{key}).evaluation.result;assert.equal(result.complete,false);assert.equal(result.members[0].modelFailure.kind,'authentication');assert.match(result.members[0].error,/401/);
 f.queue('exhausted-next');await r.pumpEvaluation(f.agent);
 assert.equal(f.starts.filter(s=>s.agentOptions.model==='a').length,1);
});

test('evaluator replacement is bounded to three total executions even with a larger healthy pool',async t=>{
 const f=fixture(t),r=f.runtime,expanded=[...routes,{id:'d',provider:'p',model:'d',status:'enabled',roles:['*']}];
 f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:expanded}}];
 f.save({routes:expanded,evaluatorRouteIds:['a']});f.queue();const {key}=await r.pumpEvaluation(f.agent);
 for(let i=0;i<3;i++)await providerOutage(f,i,{code:'TIMEOUT',message:'request timed out'});
 assert.deepEqual(f.starts.map(s=>s.agentOptions.model),['a','b','c']);
 const row=r.evaluations(f.agent,{key}).evaluation.result;assert.equal(row.complete,false);assert.equal(row.members[0].history.length,2);
 assert.equal(r.slots.summary().parallelEvaluators,0);
});
