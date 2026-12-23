import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AndroidRuntime, runtimes, selectRoute, runtimeFor } from '../runtime/adapter.mjs';
import { apply } from '../index.mjs';
import { memoryDomainFacility } from './concurrency-fixture.mjs';
import { confirmationSnapshot } from '../runtime/model-pool-confirmation.mjs';
import { digest } from '../lib/store.mjs';
import { taskSchema } from '../runtime/input-schemas.mjs';
import { apply as applyScope } from '../scope.mjs';

function fixture(t){
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-runtime-')));fs.mkdirSync(path.join(workspace,'src'));
 t?.after(()=>{
  runtime._stopEvaluationHeartbeat();
  const intended=fs.realpathSync(workspace);
  assert.ok(intended.startsWith(path.join(fs.realpathSync(os.tmpdir()),'android-runtime-')));
  fs.rmSync(intended,{recursive:true,force:true});
 });
 const session={header:{id:'root',cwd:workspace},seq:20,snapshotEvents:()=>[],requestHeader:()=>({config:{provider:'magpie-responses',model:'xingchiapi/gpt-6.1-sol'}})};
 const agent={id:'root',session};const snapshots=new Map();const starts=[];let resolveRun;
 const ctx={logger:{warn:()=>{}},workingDirectory:{get:()=>workspace},llm:{resolveCallConfig:async c=>c},sessionQuery:{readSession:async id=>snapshots.get(id)},subagents:{resolveMaxDepth:n=>n,startActivation:async spec=>{
  starts.push(spec);snapshots.set(spec.childId,{session:{id:spec.childId,cwd:workspace,parentSession:spec.parent.id},events:[{seq:0,type:'user/message',data:{id:'m',content:spec.prompt}},{seq:1,type:'assistant/message',data:{message:{content:[{type:'text',text:'处理中'}],source:{provider:spec.agentOptions.provider,model:spec.agentOptions.model}}}},{seq:2,type:'turn/end',data:{reason:{kind:'completed'}}}]});
  return {childId:spec.childId,name:spec.name,messageId:'m',result:new Promise(r=>{resolveRun=r;})};
 },sendMessage:async()=> 'next'}};
 const runtime=new AndroidRuntime(ctx,workspace);
 // Legacy receipts may exist; they no longer gate execution.
 runtime.controller.store.transaction(state=>{state.modelPoolConfirmations={[agent.id]:{token:confirmationSnapshot(runtime,agent).token}};});
 return {runtime,ctx,agent,workspace,starts,snapshots,finish:result=>resolveRun(result)};
}
const task=id=>({id,objective:'Implement one login state transition',deliverable:'one state reducer',ac:['AC-one'],dependencies:[],baseline:'fixed-input',scope:{read:['src/'],write:[`src/${id}.mjs`],forbid:[]},contracts:{input:'frozen-login-v1',output:'state-v1',frozen:true},selfTests:['state-case'],integrationOwner:'integrator',seams:['state-to-page'],resources:[]});

test('route selection checks Session authorization before provider use',()=>{
 const pool={routes:[{id:'a',status:'enabled',provider:'p',model:'m',roles:['*']}]};
 const agent={session:{snapshotEvents:()=>[],requestHeader:()=>({config:{provider:'q',model:'n'}})}};
 assert.throws(()=>selectRoute(pool,agent,'android-state'),/authorized/);
 agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[{provider:'p',model:'m'}]}}];
 assert.equal(selectRoute(pool,agent,'android-state').routeId,'a');
});

test('status is a paginated read without evidence bodies, release text, fsync or revision changes',t=>{
 const f=fixture(t),r=f.runtime;
 queuedWork(f,f.agent,'summary-one');queuedWork(f,f.agent,'summary-two');
 const a=Object.values(r.controller.getState().attempts)[0];
 r.controller.appendEvidence(a.id,{kind:'test',payload:'PRIVATE_EVIDENCE_MARKER'.repeat(10000)});
 const before=fs.readFileSync(r.controller.store.file,'utf8');let syncs=0;const sync=fs.fsyncSync;
 let status;
 try{fs.fsyncSync=(...args)=>{syncs++;return sync(...args);};status=r.status(f.agent,{limit:1});}finally{fs.fsyncSync=sync;}
 assert.equal(syncs,0);assert.equal(fs.readFileSync(r.controller.store.file,'utf8'),before);
 assert.equal(status.attempts.length,1);assert.equal(status.pagination.total,2);assert.equal(status.pagination.nextOffset,1);
 assert.equal(status.attempts[0].release.files,undefined);assert.equal(status.attempts[0].evidence,undefined);
 assert(!JSON.stringify(status).includes('PRIVATE_EVIDENCE_MARKER'));assert(Buffer.byteLength(JSON.stringify(status))<20000);
 assert.equal(r.status(f.agent,{offset:1,limit:1}).attempts[0].taskId,'summary-two');
});

test('close aborts active host work, clears retry/heartbeat and fences late evaluator callbacks',async t=>{
 const f=fixture(t),r=f.runtime;
 const pending=new Promise(()=>{});r.pending.add(pending);
 r._retryEvaluation(f.agent);r.evaluationLease={token:'lease'};r._startEvaluationHeartbeat('lease');
 const signal=r.signal();const result=await r.close({timeoutMs:10});
 assert.equal(result.drained,false);assert.equal(signal.aborted,true);assert.equal(r.evaluatorHeartbeat,null);assert.equal(r.retryTimers.size,0);
 assert.deepEqual(await r.pumpEvaluation(f.agent),{status:'closing'});
 assert.deepEqual(await r.evaluatorEnded({sessionId:'late',endSeq:10}),{ignored:true});
 assert.deepEqual(await r.evaluatorActivationFailed('late',new Error('late'),''),{ignored:true});
 r._retryEvaluation(f.agent);assert.equal(r.retryTimers.size,0);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:task('after-close')}),/closing/);
});

test('Host adapter freezes scope and release, then records missing report without PASS',async t=>{
 const f=fixture(t);f.runtime.pumpEvaluation=async()=>({status:'test-disabled'});
 const receipt=await f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('one')},new AbortController().signal);
 assert.equal(f.starts[0].agentPreset,'fused-android-engineering-v0001');
 assert.equal(f.runtime.controller.getAttempt(receipt.attemptId).release.hash,receipt.releaseHash);
 assert(f.starts[0].prompt[0].text.includes('执行契约'));
 const child={id:receipt.childId};assert.equal(f.runtime.assertFile(child,'src/one.mjs',true),'src/one.mjs');
 assert.throws(()=>f.runtime.assertFile(child,'src/two.mjs',true));
 f.finish({stopReason:'completed',output:[{type:'text',text:'处理中'}]});await Promise.all([...f.runtime.pending]);
 const attempt=f.runtime.controller.getAttempt(receipt.attemptId);
 assert.equal(attempt.runStatus,'completed');assert.equal(attempt.reportStatus,'missing');assert.equal(attempt.acceptanceStatus,'pending');
 assert.equal(f.runtime.controller.queue.list().length,1);
});

test('start failure stays an attempt without fabricated bound child identity',async t=>{
 const f=fixture(t);f.ctx.subagents.startActivation=async()=>{throw new Error('provider start failed')};
 await assert.rejects(f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('failed')},new AbortController().signal));
 const a=Object.values(f.runtime.controller.getState().attempts)[0];
 assert.equal(a.runStatus,'error');assert.equal(a.childSessionId,undefined);assert.equal(f.runtime.controller.queue.list().length,1);
});

test('R2 startup failure without a child reaches evaluation with a gap and retains unknown leases',async t=>{
 const f=fixture(t),r=f.runtime,original=f.ctx.subagents.startActivation;r._retryEvaluation=()=>{};
 f.ctx.subagents.startActivation=async()=>{throw new Error('provider start failed password=synthetic-start-secret')};
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:task('startup-gap')}));
 const a=Object.values(r.controller.getState().attempts)[0];
 assert.equal(a.actorStopped,false);assert.equal(a.sourceWritesHeld,true);
 assert(!a.error.includes('synthetic-start-secret'));
 f.ctx.subagents.startActivation=original;
 assert.equal((await r.pumpEvaluation(f.agent)).status,'submitted');
 const packet=JSON.parse(f.starts.at(-1).prompt[0].text.split('\n').at(-1));
 assert.equal(packet.attempt.id,a.id);assert.equal(packet.attempt.runStatus,'error');
 assert(packet.evidence.gaps.length>0);assert.equal(packet.evidence.events.length,0);
 assert.equal(r.controller.queue.list()[0].failures.length,0);
 const e=await r.evidence(f.agent,a.id);assert(e.gaps.length>0);
 f.finish({stopReason:'completed',output:[{type:'text',text:JSON.stringify({...evaluationFor(r),category:'environment_failure'})}]});
 await Promise.all([...r.pending]);
 assert.equal(r.controller.queue.list()[0].status,'recorded');
 assert.equal(r.slots.list().length,1);assert.equal(r.slots.list()[0].status,'unknown');
 assert.equal(r.controller.getAttempt(a.id).sourceWritesHeld,true);
});

test('R3 each queue revision freezes report, acceptance, evidence and event cutoff across restart',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 const a=queuedWork(f,f.agent,'frozen-revision'),initial=r.controller.queue.list()[0];
 const before=r.controller.evaluationInput(initial.key);
 r.controller.submitReport(a.id,{changedPaths:[],tests:[],evidence:['late-report'],unfinished:[],deviations:[]});
 r.controller.appendEvidence(a.id,{kind:'later-evidence',value:'LATER-ONLY'});
 r.controller.setAcceptance(a.id,{actorId:'independent-qa',status:'failed',assertions:{'AC-one':false},evidence:['late-acceptance']});
 f.snapshots.get(a.actorId).events.push({seq:1,type:'assistant/message',data:{message:{content:[{type:'text',text:'FUTURE-SESSION-EVENT'}]}}});
 assert.deepEqual(r.controller.evaluationInput(initial.key),before);
 const restored=new AndroidRuntime(f.ctx,f.workspace);t.after(()=>restored._stopEvaluationHeartbeat());
 assert.deepEqual(restored.controller.evaluationInput(initial.key),before);
 assert.equal((await restored.pumpEvaluation(f.agent)).status,'submitted');
 const packet=JSON.parse(f.starts.at(-1).prompt[0].text.split('\n').at(-1));
 assert.equal(packet.attempt.evidenceRevision,initial.evidenceRevision);assert.equal(packet.attempt.report,null);assert.equal(packet.attempt.acceptance,null);
 assert(!JSON.stringify(packet).includes('LATER-ONLY'));assert(!JSON.stringify(packet).includes('late-report'));assert(!JSON.stringify(packet).includes('FUTURE-SESSION-EVENT'));
 assert.equal(packet.inputHash,before.inputHash);assert.equal(packet.evidence.end,0);
 assert.deepEqual(JSON.parse(JSON.stringify((await restored.evidence({id:restored.evaluatorSession},a.id)).events)),packet.evidence.events);
 const latest=r.controller.queue.list().at(-1),last=r.controller.evaluationInput(latest.key);
 assert.equal(last.attempt.acceptanceStatus,'failed');assert.equal(last.attempt.report.evidence[0],'late-report');assert.equal(last.attempt.evidence[0].value.value,'LATER-ONLY');
 r.controller.store.transaction(state=>{state.queue[latest.key].input.snapshot.attempt.report.evidence.push('tampered');});
 assert.throws(()=>r.controller.evaluationInput(latest.key),{code:'EVALUATION_INPUT_TAMPERED'});
 await restored.close({timeoutMs:1});
});

test('R3 old queues expose only archived summary and never invent a historical report or session window',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};const a=queuedWork(f,f.agent,'legacy-input');
 const item=r.controller.queue.list()[0];
 r.controller.store.transaction(state=>{delete state.queue[item.key].input.snapshot;delete state.queue[item.key].input.snapshotHash;});
 r.controller.submitReport(a.id,{changedPaths:[],tests:[],evidence:['LATER-REPORT'],unfinished:[],deviations:[]});
 r.controller.appendEvidence(a.id,{kind:'late',text:'LATER-EVIDENCE'});
 const legacy=r.controller.evaluationInput(item.key);
 assert.equal(legacy.snapshotFormat,'legacy-summary');assert(legacy.gaps.length>0);assert.equal(legacy.attempt.report,null);
 assert.equal(legacy.attempt.evidence.length,0);assert(!JSON.stringify(legacy).includes('LATER-'));
 assert.equal((await r.pumpEvaluation(f.agent)).status,'submitted');
 const packet=JSON.parse(f.starts.at(-1).prompt[0].text.split('\n').at(-1));assert(packet.evidence.gaps.length>0);
});

test('R4 persisted evaluations and candidate IDs are root-scoped, paginated and exposed as lead tools',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 const other={...f.agent,id:'other-root',session:{...f.agent.session,header:{id:'other-root',cwd:f.workspace}}};
 const a=queuedWork(f,f.agent,'visible-result'),foreign=queuedWork(f,other,'foreign-result');
 const parent=r.releases.resolve('android-state');
 const propose=(attempt,suffix)=>r.releases.propose({roleId:parent.roleId,version:`v-${suffix}`,parentHash:parent.hash,files:{...parent.files,'SKILL.md':parent.files['SKILL.md']+`\n${suffix}`},authorId:'evaluator',sourceAttemptId:attempt.id,reason:'method gap'});
 const candidate=propose(a,'own'),foreignCandidate=propose(foreign,'foreign');
 assert.throws(()=>r.releases.propose({...candidate,sourceAttemptId:foreign.id}),{code:'CANDIDATE_OWNER'});
 const lease=r.controller.queue.lease('long-evaluator',{parentSessionId:f.agent.id});
 r.controller.queue.record(lease,{category:'skill_gap',attribution:'child',evidence:[{password:'synthetic-result-secret'}]});
 // Simulate the record-before-ack crash: discovery must not depend on ack.
 const restored=new AndroidRuntime(f.ctx,f.workspace),key=lease.key;
 const definitions=new Map();runtimes.set(f.workspace,restored);t.after(()=>runtimes.delete(f.workspace));
 applyScope({...f.ctx,effect:fn=>fn(),on:()=>()=>{},systemPrompt:{section:()=>()=>{}},tools:{getAll:()=>[],restrict:()=>()=>{},guard:()=>()=>{},register:d=>{definitions.set(d.name,d);return()=>{};}}},{group:'lead'});
 const call=(name,args,agent=f.agent)=>definitions.get(name).execute(args,{agent,signal:new AbortController().signal});
 const result=await call('android_evaluations',{key});assert.equal(result.queueStatus,'leased');assert.equal(result.evaluation.key,key);assert(!JSON.stringify(result).includes('synthetic-result-secret'));
 assert.equal((await call('android_candidates',{id:candidate.id})).candidate.id,candidate.id);
 const status=restored.status(f.agent,{limit:1});assert.equal(status.evaluationResults.items[0].key,key);assert.equal(status.candidates.items[0].id,candidate.id);
 assert.equal(status.candidates.pagination.total,1);assert.equal(status.evaluationResults.pagination.total,1);
 assert.equal((await call('android_candidates',{offset:1,limit:1})).items.length,0);
 await assert.rejects(call('android_candidates',{id:foreignCandidate.id}),/not found for this lead/);
 await assert.rejects(call('android_publish',{candidateId:foreignCandidate.id}),/another lead/);
 await assert.rejects(call('android_evaluations',{key},other),/not found for this lead/);
 await assert.rejects(call('android_candidates',{id:candidate.id},{id:'child',session:{header:{parentSession:f.agent.id}}}),/root lead/);
 assert.throws(()=>restored.candidates(f.agent,{offset:-1}),/offset/);
 const injected=[];f.agent.inject=message=>injected.push(message);
 restored.notifyResults(other);assert.equal(injected.length,0);
 restored.notifyResults(f.agent);restored.notifyResults(f.agent);assert.equal(injected.length,1);
 assert.equal(injected[0].source.kind,'fused-android-evaluation');assert(injected[0].content[0].text.includes(key));
});

test('R4 notification failures remain pending and retry without replaying evaluation',t=>{
 const f=fixture(t),r=f.runtime,a=queuedWork(f,f.agent,'notice-retry');
 const lease=r.controller.queue.lease('long-evaluator',{parentSessionId:f.agent.id});
 r.controller.queue.record(lease,{category:'no_change',attribution:'uncertain',evidence:['observed']});
 r.controller.queue.ack(lease);f.agent.inject=()=>{throw new Error('host closing password=synthetic-notice-secret');};
 r.notifyResults(f.agent);const pending=r.controller.getState().evaluationNotices[lease.key];
 assert.equal(pending.status,'pending');assert(!pending.lastError.includes('synthetic-notice-secret'));
 // Host accepted the notice just before a crash: its durable ID prevents replay.
 f.agent.inbox={nextStep:[{id:pending.id}],nextTurn:[]};
 let calls=0;f.agent.inject=()=>calls++;r.notifyResults(f.agent);
 assert.equal(calls,0);assert.equal(r.controller.getState().evaluationNotices[lease.key].status,'injected');
 assert.equal(r.controller.queue.getResult(lease.key).attemptId,a.id);assert.equal(r.controller.queue.list()[0].attempts,1);
});

test('R5 every unsupported task field is absent from schema and rejected before state or provider side effects',async t=>{
 const f=fixture(t),r=f.runtime;let resolves=0;f.ctx.llm.resolveCallConfig=async()=>{resolves++;};
 for(const [field,value] of Object.entries({kind:'aggregate',meta:false,parentId:'parent',coverage:{},bugId:'nonexistent-bug',fixAttemptId:'nonexistent-fix'})){
  assert.equal(Object.hasOwn(taskSchema.properties,field),false);
  await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:{...task(`invalid-${field}`),[field]:value}}),new RegExp(`Unsupported dispatch task field: ${field}`));
 }
 assert.equal(resolves,0);assert.equal(f.starts.length,0);assert.equal(r.slots.list().length,0);
 assert.equal(Object.keys(r.controller.getState().tasks).length,0);assert.equal(Object.keys(r.controller.getState().attempts).length,0);
});

test('R1 durable report/evidence redaction preserves artifact identity and historical hashes in model projections',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 const a=queuedWork(f,f.agent,'redacted-ledger');
 const report={changedPaths:[],tests:[{password:'synthetic-report-secret'}],evidence:['access_token=synthetic-evidence-secret'],unfinished:[],deviations:[],acceptance:{status:'failed',assertions:{password:false},evidence:[{secret:'synthetic-acceptance-secret'}]}};
 r.controller.submitReport(a.id,report);r.controller.submitReport(a.id,report);
 r.controller.appendEvidence(a.id,{kind:'diagnostic',password:'synthetic-new-secret'});
 const stored=r.controller.getAttempt(a.id);assert.equal(stored.report.acceptance.assertions.password,false);
 assert(!JSON.stringify(stored).includes('synthetic-'));
 assert.equal(stored.evidence[0].hash,digest(stored.evidence[0].value));
 // Simulate a pre-fix ledger. Preserve original bytes/hash, redact only the view.
 r.controller.store.transaction(state=>{
  const attempt=state.attempts[a.id],value={kind:'old-diagnostic',password:'synthetic-old-secret'};
  attempt.evidence.push({revision:++attempt.evidenceRevision,hash:digest(value),value,at:Date.now()});
  for(const item of Object.values(state.queue))item.status='recorded';
 });
 r.controller.recover();const raw=r.controller.getAttempt(a.id).evidence.at(-1);
 assert.equal((await r.pumpEvaluation(f.agent)).status,'submitted');
 const packet=JSON.parse(f.starts.at(-1).prompt[0].text.split('\n').at(-1));
 assert(!JSON.stringify(packet).includes('synthetic-old-secret'));assert.equal(packet.attempt.evidence.at(-1).hash,raw.hash);
 assert.equal(packet.redactedProjection,true);assert.equal(r.controller.getAttempt(a.id).evidence.at(-1).value.password,'synthetic-old-secret');
});

test('a business caller cannot exclude an execution by marking its task meta',async t=>{
 const f=fixture(t);f.runtime.pumpEvaluation=async()=>{};
 await assert.rejects(f.runtime.dispatch(f.agent,{roleId:'android-state',task:{...task('not-meta'),meta:true,kind:'meta'}},new AbortController().signal),/Unsupported dispatch task field/);
 assert.equal(f.starts.length,0);assert.equal(f.runtime.slots.list().length,0);
 assert.equal(Object.keys(f.runtime.controller.getState().tasks).length,0);
});

test('evaluation report accepts stringified counters but never a wrong fence',async t=>{
 const f=fixture(t);f.runtime.pumpEvaluation=async()=>({status:'test-disabled'});
 const receipt=await f.runtime.dispatch(f.agent,{roleId:'android-state',task:task('bound')},new AbortController().signal);
 f.finish({stopReason:'completed',output:[{type:'text',text:'```json\n{"status":"done"}\n```'}]});await Promise.all([...f.runtime.pending]);
 const lease=f.runtime.controller.queue.lease('long-evaluator',{ttlMs:60000,parentSessionId:f.agent.id});
 assert.ok(lease,'queue item should be leasable');
 f.runtime.evaluatorSession='eval-child';f.runtime.evaluatorParent=f.agent;f.runtime.evaluationLease=lease;
 const binding={queueKey:lease.key,attemptId:lease.item.attemptId,evidenceRevision:String(lease.item.evidenceRevision),fence:String(lease.fence)};
 assert.throws(()=>f.runtime.evaluationReport({id:'eval-child'},{evaluationBinding:{...binding,fence:String(lease.fence+1)},category:'no_change',attribution:'child',evidence:['e']}),/not bound/);
 assert.deepEqual(f.runtime.evaluationReport({id:'eval-child'},{evaluationBinding:binding,category:'no_change',attribution:'child',evidence:['process']}),{recorded:true,attemptId:lease.item.attemptId});
 assert.equal(f.runtime.controller.queue.list()[0].status,'recorded');
});

function queuedWork(f,agent,id){
 const r=f.runtime,release=r.releases.resolve('android-state');
 r.controller.registerTask(task(id));
 const a=r.controller.createAttempt(id,{actorId:`worker-${id}`,roleId:'android-state',release,route:{provider:'magpie-responses',model:'xingchiapi/gpt-6.1-sol'},parentSessionId:agent.id});
 r.controller.bindRun(a.id,{childSessionId:a.actorId,startSeq:0});
 f.snapshots.set(a.actorId,{session:{id:a.actorId,cwd:f.workspace,parentSession:agent.id},events:[{seq:0,type:'turn/end',data:{reason:{kind:'completed'}}}]});
 r.controller.finishRun(a.id,{status:'completed',endSeq:0});
 return a;
}
function evaluationFor(r){
 const lease=r.evaluationLease;
 return {evaluationBinding:{queueKey:lease.key,attemptId:lease.item.attemptId,evidenceRevision:lease.item.evidenceRevision,fence:lease.fence},category:'no_change',attribution:'uncertain',evidence:['observed-process']};
}

test('authorization revoked while evaluator evidence is loading prevents evaluator launch',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};queuedWork(f,f.agent,'revoke-evaluator-route');
 r.evidence=async()=>{f.agent.session.snapshotEvents=()=>[{type:'subagent/model-selection-policy',data:{allowedModels:[]}}];return {};};
 r._loadEvaluator=async()=>false;
 await assert.rejects(r.pumpEvaluation(f.agent),/authorized|route/i);
 assert.equal(f.starts.length,0);assert.equal(r.slots.list().length,0);assert.equal(r.controller.queue.list()[0].status,'retry_wait');
});

test('one workspace keeps evaluator identity per root and reuses A after A-to-B-to-A',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 const other={id:'root-B',session:{...f.agent.session,header:{id:'root-B',cwd:f.workspace}}};
 r.controller.store.transaction(state=>{state.modelPoolConfirmations[other.id]={token:confirmationSnapshot(r,other).token};});
 const sent=[];f.ctx.subagents.sendMessage=async(sender,target)=>{
  assert.equal(f.snapshots.get(target).session.parentSession,sender.id,'messages stay in the sender tree');
  sent.push({sender:sender.id,target});return 'next';
 };
 async function evaluateSpawn(agent,id){
  queuedWork(f,agent,id);
  const result=await r.pumpEvaluation(agent),sessionId=result.sessionId;
  f.finish({stopReason:'completed',output:[{type:'text',text:JSON.stringify(evaluationFor(r))}]});
  await Promise.all([...r.pending]);assert.equal(r.evaluationLease,null);return sessionId;
 }
 const a=await evaluateSpawn(f.agent,'root-a-first'),b=await evaluateSpawn(other,'root-b-first');
 assert.notEqual(a,b);assert.equal(f.starts.length,2);assert.equal(sent.length,0);
 queuedWork(f,f.agent,'root-a-second');
 const reused=await r.pumpEvaluation(f.agent);
 assert.equal(reused.sessionId,a);assert.deepEqual(sent,[{sender:'root',target:a}]);
 r.evaluationReport({id:a},evaluationFor(r));
 await r.evaluatorEnded({sessionId:a,endSeq:5,stopReason:'completed'});
 assert.equal(r.evaluatorTurnActive,false);
 assert.ok(r.controller.queue.list().every(item=>item.status==='recorded'&&item.failures.length===0));
});

test('session switch resets end sequences and stale activation callbacks cannot settle the new turn',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 r._selectEvaluator(f.agent,'old-evaluator','old-release');
 r.evaluatorHandledEndSeq=100;r.evaluatorEndSeq=100;
 r._selectEvaluator(f.agent,'new-evaluator','new-release');r.evaluatorTurnActive=true;
 assert.equal(r.evaluatorHandledEndSeq,-1);assert.equal(r.evaluatorEndSeq,-1);
 assert.deepEqual(await r.evaluatorEnded({sessionId:'old-evaluator',endSeq:200}),{ignored:true});
 assert.deepEqual(await r.evaluatorActivationFailed('old-evaluator',new Error('late rejection')),{ignored:true});
 assert.equal(r.evaluatorTurnActive,true);
 assert.deepEqual(await r.evaluatorEnded({sessionId:'new-evaluator',endSeq:5,stopReason:'completed'}),{ended:true});
 assert.equal(r.evaluatorTurnActive,false);assert.equal(r.evaluatorHandledEndSeq,5);
});

test('rejected evaluator activation records a bounded failure and retires its sequence identity',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 queuedWork(f,f.agent,'failed-evaluator');
 const result=await r.pumpEvaluation(f.agent),id=result.sessionId;
 assert.equal(r.controller.getState().evaluators[f.agent.id].sessionId,id);
 assert.deepEqual(await r.evaluatorActivationFailed(id,new Error('activation result unavailable')),{failed:true});
 assert.equal(r.evaluationLease,null);assert.equal(r.evaluatorSession,null);assert.equal(r.evaluatorTurnActive,false);
 assert.equal(r.controller.getState().evaluators[f.agent.id].sessionId,null);
 assert.equal(r.controller.getState().evaluators[f.agent.id].releaseHash,r.releases.resolve('evaluator').hash,'retired identity retains the root method pin');
 assert.equal(r.controller.queue.list()[0].failures.length,1);
 f.finish({stopReason:'error',output:[]});await Promise.all([...r.pending]);
});

for(const content of [JSON.stringify({changedPaths:[],tests:[],evidence:[],unfinished:[],deviations:[]}), 'Finished without a structured report']){
 test(`cold reconcile recovers only actual final JSON: ${content.startsWith('{')?'received':'missing'}`,async t=>{
  const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>({status:'disabled'});
  const receipt=await r.dispatch(f.agent,{roleId:'android-state',task:task('recover')},new AbortController().signal);
  const snapshot=f.snapshots.get(receipt.childId);
  snapshot.events[1].data.message.content=[{type:'text',text:content}];
  f.ctx.subagents.listDescendants=async()=>[{id:receipt.childId,kind:'child',activity:'inactive',parentId:f.agent.id}];
  await r.reconcile(f.agent);
  const a=r.controller.getAttempt(receipt.attemptId);
  assert.equal(a.runStatus,'completed');assert.equal(a.acceptanceStatus,'pending');
  assert.equal(a.reportStatus,content.startsWith('{')?'received':'missing');
  if(a.report)assert.deepEqual(a.report,JSON.parse(content));
  await r.reconcile(f.agent);
  assert.equal(r.controller.getAttempt(a.id).evidenceRevision,a.evidenceRevision,'recovery is idempotent');
  f.finish({stopReason:'completed',output:[]});await Promise.all([...r.pending]);
 });
}

for(const outcome of ['resolved','rejected']){
 test(`late ${outcome} activation cannot settle a later turn in the same evaluator session`,async t=>{
  const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
  const original=f.ctx.subagents.startActivation;let resolveActivation,rejectActivation;
  f.ctx.subagents.startActivation=async spec=>{
   const activation=await original(spec);
   return {...activation,result:new Promise((resolve,reject)=>{resolveActivation=resolve;rejectActivation=reject;})};
  };
  queuedWork(f,f.agent,`late-${outcome}-first`);
  const first=await r.pumpEvaluation(f.agent),firstReport=evaluationFor(r);
  r.evaluationReport({id:first.sessionId},firstReport);
  await r.evaluatorEnded({sessionId:first.sessionId,endSeq:2,stopReason:'completed'});
  queuedWork(f,f.agent,`late-${outcome}-second`);
  const second=await r.pumpEvaluation(f.agent),lease=r.evaluationLease,secondReport=evaluationFor(r);
  assert.equal(second.sessionId,first.sessionId,'long-lived session is reused');
  f.snapshots.get(first.sessionId).events.push(
   {seq:3,type:'assistant/message',data:{message:{content:[{type:'text',text:JSON.stringify(secondReport)}]}}},
   {seq:4,type:'turn/end',data:{reason:{kind:'completed'}}});
  if(outcome==='resolved')resolveActivation({stopReason:'completed',output:[{type:'text',text:JSON.stringify(firstReport)}]});
  else rejectActivation(new Error('late rejection from the prior activation'));
  await Promise.all([...r.pending]);
  assert.equal(r.evaluationLease?.token,lease.token,'late callback leaves the current lease untouched');
  assert.equal(r.evaluatorTurnActive,true);
  assert.equal(r.evaluatorSession,first.sessionId);
  assert.equal(r.controller.getState().evaluators[f.agent.id].sessionId,first.sessionId);
  assert.equal(r.controller.queue.list().find(item=>item.key===lease.key).failures.length,0);
  r.evaluationReport({id:second.sessionId},secondReport);
  await r.evaluatorEnded({sessionId:second.sessionId,endSeq:4,stopReason:'completed'});
  assert.ok(r.controller.queue.list().every(item=>item.status==='recorded'));
 });
}

test('turn-end listener reads only assistant output inside that exact event window',async t=>{
 const f=fixture(t),r=f.runtime,handlers=new Map(),observed=[];
 const key=`event-window-${f.workspace}`;runtimes.set(key,r);t.after(()=>runtimes.delete(key));
 f.ctx.on=(name,handler)=>{handlers.set(name,handler);};f.ctx.effect=fn=>fn();f.ctx.storageDomain=memoryDomainFacility();f.ctx.provide=(name,value)=>{f.ctx[name]=value;};await apply(f.ctx);
 r._selectEvaluator(f.agent,'event-evaluator','release');r.evaluatorTurnStartSeq=2;
 r.evaluatorEnded=async info=>{observed.push(info);};
 const message=(seq,text)=>({seq,type:'assistant/message',data:{message:{content:[{type:'text',text}]}}});
 const events=[message(1,'prior turn'),message(3,'current turn'),message(5,'later turn')];
 const session={id:'event-evaluator',snapshotEvents:()=>events};
 handlers.get('session/event')(session,{type:'turn/end',seq:4,data:{reason:{kind:'completed'}}});
 await Promise.all([...r.pending]);
 assert.deepEqual(observed[0].output,[{type:'text',text:'current turn'}]);
 r.evaluatorTurnStartSeq=5;
 handlers.get('session/event')(session,{type:'turn/end',seq:6,data:{reason:{kind:'error'}}});
 await Promise.all([...r.pending]);
 assert.deepEqual(observed[1].output,[],'a turn with no new assistant message cannot reuse earlier output');
});

test('reconcile rejects foreign lineage and never imports messages beyond the frozen end boundary',async t=>{
 const f=fixture(t),r=f.runtime;r.pumpEvaluation=async()=>({status:'disabled'});
 const receipt=await r.dispatch(f.agent,{roleId:'android-state',task:task('recover-boundary')},new AbortController().signal);
 const snapshot=f.snapshots.get(receipt.childId);
 f.ctx.subagents.listDescendants=async()=>[{id:receipt.childId,kind:'child',activity:'inactive'}];
 snapshot.session.parentSession='foreign-root';
 await assert.rejects(r.reconcile(f.agent),/lineage mismatch/);
 assert.equal(r.controller.getAttempt(receipt.attemptId).runStatus,'running');
 snapshot.session.parentSession=f.agent.id;
 r.controller.finishRun(receipt.attemptId,{status:'completed',endSeq:2});
 snapshot.events.push({seq:3,type:'assistant/message',data:{message:{content:[{type:'text',text:JSON.stringify({changedPaths:[],tests:[],evidence:[],unfinished:[],deviations:[]})}]}}},{seq:4,type:'turn/end',data:{reason:{kind:'completed'}}});
 await r.reconcile(f.agent);
 assert.equal(r.controller.getAttempt(receipt.attemptId).reportStatus,'missing');
 f.finish({stopReason:'completed',output:[]});await Promise.all([...r.pending]);
});

test('business reservations happen before awaits and share exactly two slots with evaluator',async t=>{
 const f=fixture(t),r=f.runtime;let resolveModel;const original=f.ctx.llm.resolveCallConfig;
 f.ctx.llm.resolveCallConfig=()=>new Promise(resolve=>{resolveModel=resolve;});
 const first=r.dispatch(f.agent,{roleId:'android-state',task:task('quota-one')});
 assert.equal(r.slots.list().length,1);
 f.ctx.llm.resolveCallConfig=original;
 const second=await r.dispatch(f.agent,{roleId:'android-state',task:task('quota-two')});
 assert.equal(r.slots.list().length,2);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:task('quota-three')}),/CONCURRENCY_LIMIT/);
 queuedWork(f,f.agent,'quota-evaluator');
 assert.deepEqual(await r.pumpEvaluation(f.agent),{status:'queued',reason:'shared child slots occupied'});
 resolveModel({});await first;
 assert.equal(f.starts.length,2);assert.equal(r.status(f.agent).concurrency.childLimit,2);
 r.controller.beginCheck(second.attemptId,{id:'pending-check',commandId:'fixed',containment:{backend:'test'},writableRoots:[]});
 r.controller.finishRun(second.attemptId,{status:'completed'});r.releaseAttemptSlot(r.controller,second.attemptId);
 assert.equal(r.slots.list().length,2);assert.equal(r.slots.list().find(s=>s.attemptId===second.attemptId).status,'unknown');
});

test('evaluator report does not release its slot before turn end; cold reservations survive',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 queuedWork(f,f.agent,'quota-eval');
 const evaluated=await r.pumpEvaluation(f.agent);r.evaluationReport({id:evaluated.sessionId},evaluationFor(r));
 assert.equal(r.slots.list().filter(s=>s.kind==='evaluator').length,1);
 await r.dispatch(f.agent,{roleId:'android-state',task:task('quota-during-eval')});
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:task('quota-overflow')}),/CONCURRENCY_LIMIT/);
 const restored=new AndroidRuntime(f.ctx,f.workspace);assert.equal(restored.slots.list().length,2);
 await assert.rejects(restored.dispatch(f.agent,{roleId:'android-state',task:task('quota-after-restart')}),/CONCURRENCY_LIMIT/);
 await r.evaluatorEnded({sessionId:evaluated.sessionId,endSeq:3,stopReason:'completed'});
 assert.equal(r.slots.list().length,1);
});


test('warm and cold initialization reject the same configuration drift and identify unconfigured state',t=>{
 const f=fixture(t),r=f.runtime;runtimes.set(f.workspace,r);t.after(()=>runtimes.delete(f.workspace));
 assert.equal(r.status(f.agent).setup.configuration,'unconfigured');
 assert.equal(r.releases.resolve('lead').version,'v0003');
 const config={commands:[{id:'fixture-check',argv:['/bin/test','-f','input.txt'],roles:['qa-android']}]};
 fs.writeFileSync(path.join(f.workspace,'.android-team.json'),JSON.stringify(config));
 assert.throws(()=>runtimeFor(f.ctx,f.agent,{initialize:true,setup:config}),e=>e.code==='SETUP_DRIFT');
 assert.throws(()=>new AndroidRuntime(f.ctx,f.workspace,config),e=>e.code==='SETUP_DRIFT');
});

test('runtime QA honors configured Android source sets and report operations preserve explicit mismatches',async t=>{
 const f=fixture(t);fs.mkdirSync(path.join(f.workspace,'app/src/test'),{recursive:true});
 const config={qaWriteRoots:['app/src/test/']};
 // Use a fresh workspace for a distinct frozen configuration.
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-runtime-qa-')));t.after(()=>fs.rmSync(workspace,{recursive:true,force:true}));
 fs.mkdirSync(path.join(workspace,'app/src/test'),{recursive:true});fs.mkdirSync(path.join(workspace,'app/src/main'),{recursive:true});
 const r=new AndroidRuntime(f.ctx,workspace,config),release=r.releases.resolve('qa-android');
 const spec={...task('qa-assets'),scope:{read:['app/src/'],write:['app/src/test/','app/src/main/'],forbid:[]}};r.controller.registerTask(spec);
 const old=path.join(workspace,'app/src/test/Old.kt');fs.writeFileSync(old,'old');
 const a=r.controller.createAttempt(spec.id,{actorId:'qa-child',roleId:'qa-android',release,route:{provider:'p',model:'m'},parentSessionId:f.agent.id});
 const qa={id:a.actorId};assert.equal(r.assertFile(qa,'app/src/test/New.kt',true),'app/src/test/New.kt');
 assert.throws(()=>r.assertFile(qa,'app/src/main/Main.kt',true),/QA writes/);
 fs.unlinkSync(old);const base={changedPaths:[{path:'app/src/test/Old.kt',operation:'delete',afterHash:'f'.repeat(64)}],tests:[],evidence:[],unfinished:[],deviations:[]};
 assert.throws(()=>r.report(qa,base),e=>e.code==='INVALID_REPORT');
 const report=r.report(qa,{...base,changedPaths:[{path:'app/src/test/Old.kt',operation:'delete'}]});
 assert.equal(report.changedPaths[0].afterHash,null);assert.equal(report.changedPaths[0].beforeHash,a.writeSnapshot['app/src/test/Old.kt']);
});

test('session review: compact control results and evidence cursors avoid repetitive full-state reads',async t=>{
 const {compactStatus,taskDetail}=await import('../runtime/context.mjs');
 const f=fixture(t),r=f.runtime,a=queuedWork(f,f.agent,'compact');r._retryEvaluation=()=>{};
 r.controller.appendEvidence(a.id,{kind:'large',text:'SECRET_BIG_BODY'.repeat(10000)});
 const summary=compactStatus(r,f.agent),text=JSON.stringify(summary);
 assert.ok(text.length<5000);assert.ok(!text.includes('SECRET_BIG_BODY'));
 assert.equal(summary.pagination.total,1);assert.equal(taskDetail(r,f.agent,a.id).attempt.id,a.id);
 const snapshot=f.snapshots.get(a.actorId);
 snapshot.events=[{seq:0,type:'user/message',data:{content:[{type:'text',text:'long'.repeat(10000)}]}},{seq:1,type:'tool/result',data:{message:{content:[{type:'text',text:'done'}]}}}];
 r.controller.store.transaction(s=>{s.attempts[a.id].endSeq=1;});
 const page=await r.evidence(f.agent,a.id,{end:999,maxEvents:1});
 assert.equal(page.nextStart,1);assert.equal(page.bounds.end,1);
 const next=await r.evidence(f.agent,a.id,{start:page.nextStart,end:999});assert.equal(next.nextStart,null);
 assert.equal((await r.evidence(f.agent,a.id,{start:999})).events.length,0);
 assert.doesNotThrow(()=>digest(page));
});

test('session review: object AC descriptions reach child; bad resource/prose paths fail before provider',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};let calls=0;
 f.ctx.llm.resolveCallConfig=async c=>(calls++,c);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:{...task('bad-resource'),resources:['src/a.mjs']}}),/exclusive resource IDs/);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:{...task('bad-forbid'),scope:{...task('x').scope,forbid:['不要修改配置']}}}),/literal paths/);
 assert.equal(calls,0);assert.equal(r.slots.list().length,0);
 const receipt=await r.dispatch(f.agent,{roleId:'android-state',task:{...task('object-ac'),ac:[{id:'AC-01',text:'已登录时显示主页'}]}});
 assert.deepEqual(r.controller.getTask('object-ac').ac,['AC-01']);
 assert.match(f.starts[0].prompt[0].text,/已登录时显示主页/);
 fs.writeFileSync(path.join(f.workspace,'src/object-ac.mjs'),'export const x=1;');
 const report=r.report({id:receipt.childId},{changedPaths:['src/object-ac.mjs'],tests:[],evidence:[],unfinished:[],deviations:[]});
 assert.equal(report.changedPaths[0].operation,'add');assert.match(report.changedPaths[0].afterHash,/^[a-f0-9]{64}$/);
 assert.ok(JSON.stringify(report).length<3000);
});

test('round two: impossible role/scopes and busy writes fail before provider or contract registration',async t=>{
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};let calls=0;
 f.ctx.llm.resolveCallConfig=async c=>(calls++,c);
 await assert.rejects(r.dispatch(f.agent,{roleId:'review-correctness',task:task('review-write')}),/ROLE_WRITE_UNAVAILABLE/);
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:{...task('masked'),scope:{read:['src/'],write:[],forbid:['src/']}}}),/SCOPE_CONFLICT/);
 assert.equal(calls,0);assert.deepEqual(r.controller.getState().tasks,{});
 await r.dispatch(f.agent,{roleId:'android-state',task:task('writer')});
 const count=calls;
 await assert.rejects(r.dispatch(f.agent,{roleId:'android-state',task:{...task('waiting'),scope:{...task('writer').scope}}}),/WRITE_BUSY/);
 assert.equal(calls,count);assert.equal(r.controller.getState().tasks.waiting,undefined);
});

test('round two: wait emits small deltas and ignores unrelated ledger churn',async t=>{
 const {waitForWork}=await import('../runtime/context.mjs');
 const f=fixture(t),r=f.runtime;r._retryEvaluation=()=>{};
 const receipt=await r.dispatch(f.agent,{roleId:'android-state',task:task('wait-delta')});
 const initial=await waitForWork(r,f.agent,{waitMs:0});assert.equal(initial.attempts.length,1);
 r.controller.store.transaction(s=>{s.unrelated='heartbeat';});
 const unchanged=await waitForWork(r,f.agent,{cursor:initial.cursor,waitMs:0});
 assert.equal(unchanged.changed,false);assert.deepEqual(unchanged.attempts,[]);assert.ok(JSON.stringify(unchanged).length<700);
 f.finish({stopReason:'completed',output:[]});await Promise.all([...r.pending]);
 const done=await waitForWork(r,f.agent,{cursor:initial.cursor,waitMs:0});
 assert.equal(done.changed,true);assert.equal(done.idle,true);assert.equal(done.attempts[0].id,receipt.attemptId);
 const idle=await waitForWork(r,f.agent,{cursor:done.cursor,waitMs:30000});
 assert.equal(idle.changed,false);assert.equal(idle.idle,true);
});

test('session review: repeated reconciliation does not append duplicate evidence or queue revisions',async t=>{
 const f=fixture(t),r=f.runtime,a=queuedWork(f,f.agent,'reconcile-once');
 f.ctx.subagents.listDescendants=async()=>[{id:a.actorId,activity:'idle'}];
 f.snapshots.set(a.actorId,{session:{id:a.actorId,cwd:f.workspace,parentSession:f.agent.id},events:[{seq:0,type:'turn/end',data:{reason:{kind:'completed'}}}]});
 r.reconcileSlots=async()=>{};r.parallelEvaluation.reconcile=async()=>{};
 await r.reconcile(f.agent);
 const before=r.controller.getAttempt(a.id),queues=r.controller.queue.list().length;
 await r.reconcile(f.agent);
 assert.equal(r.controller.getAttempt(a.id).evidenceRevision,before.evidenceRevision);
 assert.deepEqual(r.controller.getAttempt(a.id).evidence,before.evidence);
 assert.equal(r.controller.queue.list().length,queues);
});

test('new root status exposes bounded workspace blockers and identifies foreign task ownership',async t=>{
 const {compactStatus,taskDetail}=await import('../runtime/context.mjs');
 const f=fixture(t),r=f.runtime,a=queuedWork(f,f.agent,'history');
 r.controller.store.transaction(s=>{s.attempts[a.id].parentSessionId='previous-root';s.projectTestRuns=Object.fromEntries(Array.from({length:12},(_,i)=>['old-'+i,{id:'old-'+i,owner:'old-child',parentId:'previous-root',workdir:'src',status:'unknown',checkId:'test',stdout:'PRIVATE_LOG'}]));});
 const before=fs.readFileSync(r.controller.store.file,'utf8'),summary=compactStatus(r,f.agent);
 assert.equal(summary.attempts.length,0);assert.equal(summary.workspaceTestBlockerCount,12);assert.equal(summary.workspaceTestBlockers.length,10);
 assert.equal(summary.workspaceTestBlockers[0].foreign,true);assert.equal(summary.workspaceTestBlockers[0].parentId,'previous-root');
 assert.ok(!JSON.stringify(summary).includes('PRIVATE_LOG'));assert.equal(fs.readFileSync(r.controller.store.file,'utf8'),before);
 assert.throws(()=>taskDetail(r,f.agent,a.id),/another lead \(previous-root\)/);
});
