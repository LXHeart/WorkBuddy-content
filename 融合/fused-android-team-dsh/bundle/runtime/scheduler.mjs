import { randomUUID } from 'node:crypto';

// Durable workspace-wide reservations cover business, evaluator and comparison
// execution. Unknown ownership after restart is occupied, never timed out free.
export class ExecutionSlots {
 constructor(store,{limit=2}={}){this.store=store;if(!Number.isInteger(limit)||limit<1||limit>2)throw new Error('At most two child execution slots');this.limit=limit;}
 list(){return this.store.read(s=>Object.values(s.executionSlots??{}));}
 reserve(kind,parentId,details={}){
  return this.store.transaction(state=>{
   if(state.setupMigration){const error=new Error('SETUP_UPGRADE_PENDING: configuration migration owns the execution checkpoint');error.code='SETUP_UPGRADE_PENDING';throw error;}
   state.executionSlots??={};
   if(Object.values(state.executionSlots).filter(slot=>slot.kind!=='evaluation-member').length>=this.limit){const error=new Error('CONCURRENCY_LIMIT: the two shared child slots are occupied; reconcile existing work or wait for a completed turn');error.code='CONCURRENCY_LIMIT';throw error;}
   const id=randomUUID();return state.executionSlots[id]={id,kind,parentId,status:'reserved',...details,createdAt:new Date().toISOString()};
  });
 }
 reserveEvaluations(parentId,batchKey,members){
  return this.store.transaction(state=>{
   if(state.setupMigration)throw new Error('Configuration migration owns the execution checkpoint');
   if(!Array.isArray(members)||!members.length||members.length>100)throw new Error('Invalid evaluation batch size');
   state.executionSlots??={};
   if(Object.values(state.executionSlots).some(slot=>slot.kind==='evaluator'||slot.kind==='evaluation-member'&&slot.batchKey!==batchKey))throw new Error('A previous evaluation batch still has unconfirmed actors');
   return members.map(member=>{
    const existing=Object.values(state.executionSlots).find(slot=>slot.kind==='evaluation-member'&&slot.batchKey===batchKey&&slot.memberId===member.id);
    if(existing)return existing;
    const id=randomUUID();return state.executionSlots[id]={id,kind:'evaluation-member',parentId,batchKey,memberId:member.id,actorId:member.actorId,workspace:member.workspace,status:'reserved',createdAt:new Date().toISOString()};
   });
  });
 }
 update(id,details){return this.store.transaction(s=>{const slot=s.executionSlots?.[id];if(!slot)throw new Error('Execution slot was already released');Object.assign(slot,details);return slot;});}
 release(id){if(!id)return;this.store.transaction(s=>{if(s.executionSlots)delete s.executionSlots[id];});}
 importLegacy(records){this.store.transaction(s=>{s.executionSlots??={};for(const record of records){if(!Object.values(s.executionSlots).some(slot=>record.actorId?slot.actorId===record.actorId:slot.attemptId===record.attemptId)){const id=randomUUID();s.executionSlots[id]={id,status:'unknown',...record};}}});}
 summary(){const occupied=this.list(),evaluations=occupied.filter(slot=>slot.kind==='evaluation-member').length;return {totalLimit:3+evaluations,childLimit:this.limit,occupied:occupied.length,available:Math.max(0,this.limit-(occupied.length-evaluations)),parallelEvaluators:evaluations,reservations:occupied};}
}
