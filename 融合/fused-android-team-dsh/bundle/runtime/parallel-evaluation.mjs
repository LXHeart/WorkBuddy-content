import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { digest, clone, requireThat } from '../lib/store.mjs';
import { redactData, redactText, evaluationPacket } from '../lib/redaction.mjs';
import { assertFixedRoute } from './routing.mjs';
import { availableCandidates, modelKey, modelFailure } from './model-health.mjs';
import { executionText, presetForRelease } from '../roles/baseline.mjs';
import { parseJsonReport } from './evidence.mjs';
import { requireModelPoolConfirmation } from './model-pool-confirmation.mjs';

const categories=['skill_gap','dispatch_gap','model_mismatch','tool_gap','environment_failure','flaky_or_unknown','no_change'];
const attributions=['child','lead','project_input','host_environment','uncertain'];
const done=member=>member.stopped===true&&['completed','failed'].includes(member.status);
const json=value=>JSON.parse(JSON.stringify(value));
const routeOf=route=>({provider:route.provider,model:route.model,routeId:route.id,...route.defaultReasoningEffort?{reasoningEffort:route.defaultReasoningEffort}:{}});

// One queue item, one frozen evidence revision, N independent actors. Individual
// reports are append-only; only the root lead can synthesize their complete set.
export class ParallelEvaluation {
 constructor(runtime){this.runtime=runtime;this.active=null;this.busy=false;this.heartbeat=null;this.waiters=new Set();}
 get store(){return this.runtime.controller.store;}
 get(key){return this.store.read(s=>s.evaluationBatches?.[key]??null);}
 hasPending(parentId){return this.store.read(s=>Object.values(s.evaluationBatches??{}).some(b=>b.parentId===parentId&&s.queue[b.key]?.status!=='recorded'));}
 memberFor(actorId){
  if(!this.active)return null;
  const batch=this.get(this.active.lease.key),member=batch?.members.find(m=>m.actorId===actorId);
  return member?{batch,member}:null;
 }
 close(){clearInterval(this.heartbeat);this.heartbeat=null;for(const wake of this.waiters)wake();}
 track(job){const r=this.runtime;r.pending.add(job);job.finally(()=>r.pending.delete(job));return job;}
 recoverActive(){
  this.runtime.controller.queue.recover();
  if(!this.active)return;
  const {lease}=this.active,q=this.store.read(s=>s.queue[lease.key]);
  if(q?.status==='leased'&&q.lease.token===lease.token&&q.lease.expiresAt>this.runtime.controller.queue.clock())return;
  this.close();this.active=null;
 }
 repairRecorded(parentId){
  const batches=this.store.read(s=>Object.values(s.evaluationBatches??{}).filter(b=>b.parentId===parentId&&s.queue[b.key]?.status==='recorded'));
  if(!batches.length)return;
  this.store.transaction(s=>{for(const b of batches){s.evaluationBatches[b.key].status=s.evaluationSyntheses?.[b.key]?'synthesized':'awaiting_synthesis';for(const m of b.members)if(done(m)&&m.slotId)delete s.executionSlots?.[m.slotId];}});
 }
 repairUnstarted(){
  // In 0.3.0 packet hashing could fail after reserving slots but before start().
  // Pending + reserved is a durable proof of no launch: start() first persists
  // running. Never infer a running/unknown actor's stop from a missing session.
  const state=this.store.read(s=>s);
  const stale=Object.values(state.executionSlots??{}).filter(slot=>{
   const b=state.evaluationBatches?.[slot.batchKey],m=b?.members.find(m=>m.id===slot.memberId);
   const q=b&&state.queue[b.key],liveLease=q?.status==='leased'&&q.lease?.expiresAt>this.runtime.controller.queue.clock();
   // Slots are workspace-wide: a dead prelaunch reservation from a previous
   // root must not block a new conversation. Preserve live leases and every
   // possibly launched actor regardless of which root owns them.
   return !liveLease&&slot.kind==='evaluation-member'&&slot.status==='reserved'&&m?.status==='pending'&&!b.packetHash&&this.active?.lease.key!==b.key;
  });
  if(stale.length)this.store.transaction(s=>{for(const slot of stale){delete s.executionSlots[slot.id];const b=s.evaluationBatches[slot.batchKey];delete b.members.find(m=>m.id===slot.memberId).slotId;b.recovery='prelaunch-reservation-released';}});
 }
 async wait(agent,key,{waitMs=30000,signal}={}){
  this.runtime.assertLead(agent);
  requireThat(Number.isSafeInteger(waitMs)&&waitMs>=0&&waitMs<=30000,'EVALUATOR_WAIT','waitMs must be 0..30000');
  requireThat(this.get(key)?.parentId===agent.id,'EVALUATOR_OWNER','Evaluation belongs to another root');
  const ready=()=>this.store.read(s=>s.queue[key]?.status==='recorded');
  const blocked=()=>this.store.read(s=>s.queue[key]?.status==='needs_attention'||s.evaluationBatches[key].members.some(m=>m.status==='unknown'));
  if(!ready()&&!blocked()&&waitMs){
   const combined=this.runtime.signal(signal);combined.throwIfAborted();
   await new Promise(resolve=>{const wake=()=>{clearTimeout(timer);combined.removeEventListener('abort',wake);this.waiters.delete(wake);resolve();};const timer=setTimeout(wake,waitMs);this.waiters.add(wake);combined.addEventListener('abort',wake,{once:true});});
   combined.throwIfAborted();
  }
  const batch=this.get(key),row=this.runtime.controller.queue.getResult(key);
  return {status:ready()?'ready':blocked()?'blocked':'pending',mode:'parallel',key,...row?{resultHash:row.resultHash,complete:row.result.complete}:{},members:batch.members.map(({id,route,status})=>({id,route,status})),next:ready()?'Read every report with android_evaluations, then submit android_evaluation_synthesize.':blocked()?'Do not poll or rollback skills. An actor needs authentic stop evidence or the queue exhausted its retry budget. Continue independent business work.':'Use a bounded wait for active actors; do not poll evidence.'};
 }
 async pump(agent){
  const r=this.runtime;r.assertLead(agent);requireModelPoolConfirmation(r,agent);
  this.recoverActive();this.repairRecorded(agent.id);this.repairUnstarted();
  if(this.busy||this.active)return {status:'busy',mode:'parallel'};
  const blockers=r.slots.list().filter(slot=>slot.kind==='evaluator'||slot.kind==='evaluation-member');
  const pendingKeys=new Set(r.controller.queue.list().filter(q=>!['recorded','skipped','needs_attention'].includes(q.status)).map(q=>q.key));
  if(blockers.some(slot=>slot.kind==='evaluator'||!pendingKeys.has(slot.batchKey)))return {status:'blocked',mode:'parallel',retryable:false,blockers:blockers.map(({actorId,batchKey,status})=>json({actorId,batchKey,status})),next:'Reconcile the recorded actors; do not poll or spend other queue retry budgets.'};
  this.busy=true;
  let lease;
  try{
   const occupiedKey=blockers.find(slot=>slot.kind==='evaluation-member')?.batchKey;
   if(new Set(blockers.map(slot=>slot.batchKey)).size>1)return {status:'blocked',mode:'parallel',retryable:false,next:'Multiple existing batches require reconciliation; no new batch was leased.'};
   lease=r.controller.queue.lease('parallel-evaluators',{ttlMs:300000,parentSessionId:agent.id,...occupiedKey?{key:occupiedKey}:{}});
   if(!lease)return {status:'empty'};
   const input=r.controller.evaluationInput(lease.key),snapshot=r.modelSnapshot();
   let batch=this.get(lease.key);
   if(!batch){
    const ids=snapshot.pool.evaluatorRouteIds;
    requireThat(ids?.length,'EVALUATOR_MODE','Parallel evaluation needs selected models');
    const pinned=this.store.transaction(s=>{s.parallelEvaluatorPins??={};return s.parallelEvaluatorPins[agent.id]??=s.evaluators?.[agent.id]?.releaseHash??r.releases.resolve('evaluator').hash;});
    const release=r.releases.verify(pinned);
    batch={key:lease.key,parentId:agent.id,attemptId:input.attempt.id,evidenceRevision:lease.item.evidenceRevision,inputHash:input.inputHash??lease.item.input.snapshotHash,
     configHash:snapshot.hash,configRevision:snapshot.revision,releaseHash:release.hash,status:'running',createdAt:Date.now(),
     members:ids.map((id,index)=>({id:`model-${index+1}`,actorId:randomUUID(),token:randomUUID(),route:routeOf(snapshot.pool.routes.find(route=>route.id===id)),status:'pending',stopped:false}))};
    this.store.transaction(s=>{s.evaluationBatches??={};requireThat(!s.evaluationBatches[lease.key],'EVALUATOR_BATCH','Batch already exists');s.evaluationBatches[lease.key]=batch;});
   }
   requireThat(batch.parentId===agent.id,'EVALUATOR_OWNER','Evaluation belongs to another root');
   this.active={lease,parent:agent};
   this.heartbeat=setInterval(()=>{try{if(this.active)this.active.lease=r.controller.queue.renew(this.active.lease,{ttlMs:300000});}catch(error){this.close();r.ctx.logger?.warn?.(`Parallel evaluator lease: ${redactText(String(error))}`);}},60000);this.heartbeat.unref?.();
   for(const member of batch.members.filter(done))r.slots.release(member.slotId);
   const unfinished=batch.members.filter(m=>!done(m));
   const slots=unfinished.length?r.slots.reserveEvaluations(agent.id,batch.key,unfinished.map(m=>({...m,workspace:r.workspace}))):[];
   this.store.transaction(s=>{for(const slot of slots){const m=s.evaluationBatches[batch.key].members.find(m=>m.id===slot.memberId);m.slotId=slot.id;}});
   const release=r.releases.verify(batch.releaseHash);
   const packet=batch.packet??json(redactData({...evaluationPacket(input),evidence:await r.evidence(agent,batch.attemptId,{evaluationKey:batch.key})}));
   if(!batch.packet)this.store.transaction(s=>{r.controller.queue._assertLease(s,this.active.lease);s.evaluationBatches[batch.key].packet=packet;s.evaluationBatches[batch.key].packetHash=digest(packet);});
   else requireThat(digest(packet)===batch.packetHash,'EVALUATOR_EVIDENCE','Frozen evaluation packet changed');
   // Persisted members are reconciled, never silently respawned after a crash.
   await Promise.all(batch.members.map(m=>m.status==='pending'?this.start(batch.key,m.id,agent,snapshot,packet,release):this.reconcileMember(batch.key,m.id)));
   await this.finish();
   return {status:'submitted',mode:'parallel',key:batch.key,agents:this.get(batch.key).members.map(m=>({memberId:m.id,sessionId:m.actorId,route:m.route,status:m.status}))};
  }catch(error){
   // Release only never-launched members. A failure preparing input must not
   // leave ghost actors that block every subsequent batch in this workspace.
   const b=lease&&this.get(lease.key);
   if(b)this.store.transaction(s=>{for(const m of s.evaluationBatches[b.key].members){if(m.status==='pending'){if(m.slotId)delete s.executionSlots[m.slotId];delete m.slotId;}}});
   this.close();this.active=null;
   if(lease){try{r.controller.queue.fail(lease,String(error));}catch{/* A committed result or expired lease must not be overwritten. */}}
   throw error;
  }finally{this.busy=false;}
 }
 binding(batch,member){return {queueKey:batch.key,attemptId:batch.attemptId,evidenceRevision:batch.evidenceRevision,memberId:member.id,token:member.token};}
 async start(key,memberId,agent,snapshot,packet,release){
  const r=this.runtime,member=this.get(key).members.find(m=>m.id===memberId);let launchRequested=false;
  try{
   r.assertModelSnapshot(snapshot,agent);assertFixedRoute(snapshot.pool,agent,'evaluator',member.route);
   r.modelHealth.assert(agent.id,member.route);
   const signal=r.signal();
   await r.ctx.llm.resolveCallConfig({provider:member.route.provider,model:member.route.model,...member.route.reasoningEffort?{reasoningEffort:member.route.reasoningEffort}:{}},signal);
   r.assertModelSnapshot(snapshot,agent);assertFixedRoute(snapshot.pool,agent,'evaluator',member.route);signal.throwIfAborted();
   this.store.transaction(s=>{r.controller.queue._assertLease(s,this.active.lease);const m=s.evaluationBatches[key].members.find(m=>m.id===memberId);requireThat(m.status==='pending','EVALUATOR_STARTED','Member already started');m.status='running';});
   r.slots.update(member.slotId??this.get(key).members.find(m=>m.id===memberId).slotId,{status:'launching'});
   const batch=this.get(key),instruction='Parallel evaluation mode: independently review BOTH the member and lead using only this frozen evidence. Do not read other evaluators or propose/publish candidates. Return your findings, disagreements/uncertainty and suggested method changes through android_evaluation_report. Copy evaluationBinding exactly. The root lead will analyze ALL model reports and synthesize the final decision. This mode replaces the single-evaluator candidate workflow in the frozen method. Do not rerun business tasks. Use the supplied packet first; retrieve additional evidence only for a specific unresolved finding, and stop once the evidence is sufficient. Submit one concise JSON report; never concatenate multiple JSON objects in tool arguments. State gaps instead of repeatedly reading the same evidence.';
   launchRequested=true;
   const activation=await r.ctx.subagents.startActivation({provider:'spawn',parent:agent,childId:member.actorId,cwd:r.workspace,agentPreset:presetForRelease('evaluator',release),label:`过程评估师 · ${member.route.provider}/${member.route.model}`,name:`eval-${member.actorId.slice(0,12)}`,
    prompt:[{type:'text',text:[executionText(release),release.files['SKILL.md'],instruction,JSON.stringify({...packet,evaluationBinding:this.binding(batch,member)})].join('\n')}],
    agentOptions:{provider:member.route.provider,model:member.route.model,...member.route.reasoningEffort?{reasoningEffort:member.route.reasoningEffort}:{}},maxDepth:1,signal,delivery:'caller'});
   requireThat(activation.childId===member.actorId,'EVALUATOR_IDENTITY','Unexpected evaluator session identity');
   if(this.get(key).members.find(m=>m.id===memberId)?.actorId===member.actorId&&!done(this.get(key).members.find(m=>m.id===memberId)))r.slots.update(this.get(key).members.find(m=>m.id===memberId).slotId,{status:'running'});
   this.track(activation.result.then(()=>{if(this.get(key)?.members.find(m=>m.id===memberId)?.actorId===member.actorId)return this.reconcileMember(key,memberId);},error=>{if(this.get(key)?.members.find(m=>m.id===memberId)?.actorId===member.actorId)this.failure(key,memberId,error,false);}).then(()=>this.finish()).catch(error=>r.ctx.logger?.warn?.(`Parallel evaluation needs reconciliation: ${redactText(String(error))}`)));
  }catch(error){if(this.get(key)?.members.find(m=>m.id===memberId)?.actorId===member.actorId)this.failure(key,memberId,error,!launchRequested);}
 }
 report(agent,report){
  this.runtime.assertOpen();const found=this.memberFor(agent.id);requireThat(found,'EVALUATOR_MEMBER','No active parallel evaluator');
  const {batch,member}=found;
  requireThat(digest(report.evaluationBinding)===digest(this.binding(batch,member)),'EVALUATOR_BINDING','Report must bind its exact model, evidence revision and token');
  requireThat(categories.includes(report.category)&&attributions.includes(report.attribution)&&Array.isArray(report.evidence),'INVALID_EVALUATION','Evaluation requires category, attribution and evidence');
  report=redactData(report);const reportHash=digest(report);
  this.store.transaction(s=>{
   this.runtime.controller.queue._assertLease(s,this.active.lease);
   const m=s.evaluationBatches[batch.key].members.find(m=>m.id===member.id);
   requireThat(m.status==='running'&&m.stopped!==true,'EVALUATOR_ENDED','Evaluator is no longer running');
   requireThat(!m.reportHash||m.reportHash===reportHash,'EVALUATION_IMMUTABLE','Cannot replace an evaluator report');
   m.report=report;m.reportHash=reportHash;
  });
  return {recorded:true,key:batch.key,memberId:member.id,awaiting:'all evaluators then lead synthesis'};
 }
 failure(key,memberId,error,stopped){
  if(this.runtime.closing)return;
  const batch=this.get(key),old=batch?.members.find(m=>m.id===memberId);if(!old||done(old))return;
  const availability=error.code==='MODEL_QUARANTINED'?error.health:this.runtime.modelHealth.record(batch.parentId,old.route,error,`evaluation:${key}:${old.actorId}`);
  this.store.transaction(s=>{const m=s.evaluationBatches[key].members.find(m=>m.id===memberId);m.status=stopped?'failed':'unknown';m.stopped=stopped;m.error=redactText(String(error));if(availability)m.modelFailure={kind:availability.kind,code:availability.code};});
  if(old.slotId){if(stopped)this.runtime.slots.release(old.slotId);else this.runtime.slots.update(old.slotId,{status:'unknown'});}
 }
 async reconcileMember(key,memberId){
  const r=this.runtime;if(r.closing)return;
  const batch=this.get(key),member=batch?.members.find(m=>m.id===memberId);if(!member)return;if(done(member)){r.slots.release(member.slotId);return;}
  try{
   const snapshot=await r.ctx.sessionQuery.readSession(member.actorId);
   if(this.get(key)?.members.find(m=>m.id===memberId)?.actorId!==member.actorId)return;
   requireThat(snapshot?.session?.id===member.actorId&&snapshot.session.parentSession===batch.parentId&&fs.realpathSync(snapshot.session.cwd)===r.workspace,'EVALUATOR_IDENTITY','Evaluator workspace or lineage mismatch');
   const end=snapshot.events.findLast(e=>e.type==='turn/end');
   if(!end||snapshot.events.some(e=>e.seq>end.seq&&['turn/start','user/message'].includes(e.type)))return;
   const messages=snapshot.events.filter(e=>e.type==='assistant/message'&&e.seq<=end.seq);
   let error;
   try{
    requireThat(messages.length&&messages.every(e=>e.data.message?.source?.provider===member.route.provider&&e.data.message?.source?.model===member.route.model),'EVALUATOR_MODEL','Missing assistant evidence or observed evaluator model differs from the selected model');
    // Import only a real bounded final response when the report tool was not used.
    if(!this.get(key).members.find(m=>m.id===memberId).reportHash){const report=parseJsonReport({output:messages.at(-1)?.data.message?.content??[]});if(report){
      this.store.transaction(s=>{const m=s.evaluationBatches[key].members.find(m=>m.id===memberId);if(!done(m))m.status='running';});
      this.report({id:member.actorId},report);
    }}
   }catch(failure){error=redactText(String(failure));}
   const current=this.get(key).members.find(m=>m.id===memberId);
   if(current.actorId!==member.actorId||done(current)||r.closing)return;
   const providerError=end.data.reason.error;
   const availability=r.modelHealth.record(batch.parentId,member.route,providerError,`evaluation:${key}:${member.actorId}`);
   if(availability)error=redactText(providerError.message??String(providerError));
   const passed=!error&&end.data.reason.kind==='completed'&&!!current.reportHash;
   this.store.transaction(s=>{const m=s.evaluationBatches[key].members.find(m=>m.id===memberId);m.status=passed?'completed':'failed';m.stopped=true;m.endSeq=end.seq;if(availability)m.modelFailure={kind:availability.kind,code:availability.code};if(!passed)m.error=error??`Evaluator ended ${end.data.reason.kind}${m.reportHash?'':' without a valid report'}`;else delete m.error;});
   r.slots.release(current.slotId);
  }catch(error){if(this.get(key)?.members.find(m=>m.id===memberId)?.actorId===member.actorId)this.failure(key,memberId,error,false);}
 }
 async onEvent(session,event){
  const found=this.memberFor(session.id);if(!found||event.type!=='turn/end')return;
  await this.reconcileMember(found.batch.key,found.member.id);await this.finish();
 }
 async reconcile(agent){
  this.recoverActive();this.repairRecorded(agent.id);
  if(!this.active){if(this.hasPending(agent.id))return this.pump(agent);return;}
  if(this.active.parent.id!==agent.id)return;
  const batch=this.get(this.active.lease.key);
  await Promise.all(batch.members.filter(m=>!done(m)).map(m=>this.reconcileMember(batch.key,m.id)));await this.finish();
 }
 async replaceUnavailable(){
  if(!this.active)return;
  const r=this.runtime,{lease,parent}=this.active,batch=this.get(lease.key);
  for(const old of batch.members){
   if(!done(old)||old.status!=='failed'||!old.modelFailure||(old.history?.length??0)>=2)continue;
   const snapshot=r.modelSnapshot();
   // Frozen batch config/evidence stay unchanged; later configuration applies
   // to the next batch. Do not turn a revoked route into an implicit switch.
   if(snapshot.hash!==batch.configHash)continue;
   const live=this.get(batch.key),exclude=live.members.flatMap(m=>[m.route,...(m.history??[]).map(h=>h.route)]);
   const route=availableCandidates(r,parent,'evaluator',{exclude})[0];
   if(!route)continue;
   const history=[...(old.history??[]),json({actorId:old.actorId,route:old.route,status:old.status,error:old.error,modelFailure:old.modelFailure,report:old.report,reportHash:old.reportHash,endSeq:old.endSeq})];
   const member={id:old.id,actorId:randomUUID(),token:randomUUID(),requestedRoute:old.requestedRoute??old.route,route,status:'pending',stopped:false,history};
   this.store.transaction(s=>{r.controller.queue._assertLease(s,this.active.lease);const b=s.evaluationBatches[batch.key],i=b.members.findIndex(m=>m.id===old.id);requireThat(b.members[i].actorId===old.actorId&&done(b.members[i]),'EVALUATOR_RETRY_RACE','Member changed during replacement');b.members[i]=member;});
   const [slot]=r.slots.reserveEvaluations(parent.id,batch.key,[{...member,workspace:r.workspace}]);
   this.store.transaction(s=>{s.evaluationBatches[batch.key].members.find(m=>m.id===member.id).slotId=slot.id;});
   await this.start(batch.key,member.id,parent,snapshot,batch.packet,r.releases.verify(batch.releaseHash));
  }
 }
 async finish(){
  if(!this.active||this.runtime.closing||this.finishing)return;
  this.finishing=true;
  try {
  // At most two replacements per slot, never retry a provider/model already
  // used by any member in this batch. No replacement before authentic stop.
  for(let i=0;i<2;i++)await this.replaceUnavailable();

  const {lease,parent}=this.active,batch=this.get(lease.key);if(!batch.members.every(done))return;
  const result={format:'parallel-evaluations-v1',category:'multi_model_review',attribution:'uncertain',evidence:[batch.inputHash],requiresSynthesis:true,
   complete:batch.members.every(m=>m.status==='completed'),members:batch.members.map(({id,actorId,route,status,report,reportHash,error,modelFailure,requestedRoute,history})=>({id,actorId,route,status,...report?{report,reportHash}:{},...error?{error}:{},...modelFailure?{modelFailure}:{},...requestedRoute?{requestedRoute,history}:{}}))};
  this.runtime.controller.queue.record(lease,result);this.runtime.controller.queue.ack(lease);
  this.store.transaction(s=>{s.evaluationBatches[batch.key].status='awaiting_synthesis';});
  this.close();this.active=null;this.runtime.notifyResults(parent);this.runtime._retryEvaluation(parent);
  } finally {this.finishing=false;}
 }
 synthesize(agent,{key,resultHash,summary,agreements=[],disagreements=[],actions=[],evidence=[]}){
  this.runtime.assertLead(agent);
  requireThat(typeof summary==='string'&&summary.trim()&&[agreements,disagreements,actions,evidence].every(Array.isArray),'EVALUATOR_SYNTHESIS','A summary and list fields are required');
  return this.store.transaction(s=>{
   const row=s.evaluations[key],batch=s.evaluationBatches?.[key];
   requireThat(batch?.parentId===agent.id&&row?.result?.format==='parallel-evaluations-v1'&&s.queue[key].status==='recorded','EVALUATOR_SYNTHESIS','All evaluator executions must finish before lead synthesis');
   requireThat(row.resultHash===resultHash,'EVALUATOR_SYNTHESIS_CAS','Synthesis must reference the exact complete report set');
   const data=redactData({key,resultHash,actorId:agent.id,summary,agreements,disagreements,actions,evidence});
   const hash=digest(data);s.evaluationSyntheses??={};
   requireThat(!s.evaluationSyntheses[key]||s.evaluationSyntheses[key].hash===hash,'EVALUATION_IMMUTABLE','Synthesis is append-only');
   s.evaluationBatches[key].status='synthesized';
   return s.evaluationSyntheses[key]??={...data,hash,recordedAt:Date.now()};
  });
 }
 synthesisFor(agent,key){
  this.runtime.assertLead(agent);
  return this.store.read(s=>{
   const batch=s.evaluationBatches?.[key],row=s.evaluations[key],synthesis=s.evaluationSyntheses?.[key];
   requireThat(batch?.parentId===agent.id&&synthesis&&row?.result.complete===true&&synthesis.resultHash===row.resultHash,'EVALUATOR_SYNTHESIS','Complete model reports and lead synthesis are required before proposing a candidate');
   return {batch:clone(batch),synthesis:clone(synthesis)};
  });
 }
}
