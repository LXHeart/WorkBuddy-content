import { runtimes } from './runtime/adapter.mjs';
import { installModelConcurrency } from './runtime/model-concurrency.mjs';
export const name='fused-android-team-dsh';
export const inject=['subagents','sessionQuery','workingDirectory','llm','storageDomain'];
export function apply(ctx){
 let closing=false;
 // The runtime has no global business tools. Only dedicated Android presets
 // mount capabilities; existing Standard/Creator sessions are unaffected.
 ctx.on('subagent/end',info=>{
  if(closing)return;
  for(const r of runtimes.values()){
   if(r.closing)continue;
   const attempts=Object.values(r.controller.getState().attempts??{});
   const a=attempts.find(a=>a.actorId===info.id&&a.parentSessionId===info.parentSessionId);
   if(a){
    try{r.controller.bindRun(a.id??a.attemptId,{childSessionId:info.id,runId:info.runId});}
    catch(error){ctx.logger?.warn?.(`Android lifecycle binding: ${String(error)}`);}
   }
  }
 });
 ctx.on('session/event',(session,event)=>{
  if(closing||event.type!=='turn/end')return;
  // Publish availability failure before the parent can dispatch another work
  // package. Settling artifact evidence may finish later; health is idempotent.
  for(const r of runtimes.values())if(!r.closing&&!r.validationParent){
   const attempt=Object.values(r.controller.getState().attempts??{}).find(a=>a.actorId===session.id&&a.parentSessionId===session.header?.parentSession);
   if(attempt&&event.data.reason.kind==='error')r.recordModelFailure(attempt,event.data.reason.error);
  }
  for(const r of runtimes.values())if(!r.closing&&!r.validationParent&&r.parallelEvaluation?.memberFor(session.id)){
   r.parallelEvaluation.track(r.parallelEvaluation.onEvent(session,event).catch(error=>ctx.logger?.warn?.(`Parallel evaluator: ${String(error)}`)));
  }
  for(const r of runtimes.values())if(!r.closing&&r.evaluatorSession===session.id){
   if((r.evaluatorEndSeq??-1)>=event.seq)continue;r.evaluatorEndSeq=event.seq;
   const message=session.snapshotEvents().findLast(e=>e.type==='assistant/message'&&e.seq>r.evaluatorTurnStartSeq&&e.seq<=event.seq)?.data.message;
   const job=r.evaluatorEnded({sessionId:session.id,output:message?.content??[],stopReason:event.data.reason.kind,endSeq:event.seq,providerError:event.data.reason.error}).catch(error=>ctx.logger?.warn?.(`Evaluator queue: ${String(error)}`));
   r.pending.add(job);job.finally(()=>r.pending.delete(job));
  }
 });
 ctx.effect(()=>async()=>{
  closing=true;
  // Durable state survives unload. Do not transfer resource leases to another
  // actor merely because a notification or in-memory promise disappeared.
  const owned=[...runtimes.entries()];
  for(const [,r] of owned)r.closing=true;
  const settled=await Promise.allSettled(owned.map(async([,r])=>{
   if(typeof r.close==='function')return r.close();
   r._stopEvaluationHeartbeat?.();
   clearTimeout(r.evaluatorRetryTimer);r.evaluatorRetryTimer=null;
  }));
  for(let i=0;i<owned.length;i++){
   const [key,r]=owned[i];
   if(settled[i].status==='rejected')ctx.logger?.warn?.(`Android runtime close: ${String(settled[i].reason)}`);
   if(runtimes.get(key)===r)runtimes.delete(key);
  }
 });
 return installModelConcurrency(ctx);
}
