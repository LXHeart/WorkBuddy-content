import { createHash } from 'node:crypto';
import { redactData } from '../lib/redaction.mjs';

const terminal = new Set(['completed','failed','cancelled','aborted','error','max-tokens','refusal','interrupted','start_failed']);
const json = value => JSON.parse(JSON.stringify(value));
const brief = value => typeof value === 'string' ? value.slice(0,400) : value;
export function attemptSummary(a) {
  return json({id:a.id,taskId:a.taskId,roleId:a.roleId,actorId:a.actorId,runStatus:a.runStatus,
    reportStatus:a.reportStatus,acceptanceStatus:a.acceptanceStatus,riskLevel:a.riskLevel??'normal',deliveryMode:a.deliveryMode??'strict',integrationReady:a.integrationReady===true,resourcesHeld:a.resourcesHeld,
    resourceStatus:a.resourceStatus,handoffRequired:a.handoffRequired,evidenceRevision:a.evidenceRevision,
    route:a.route,modelFailure:a.modelFailure??null,...a.modelFailure?{recovery:{tool:'android_retry',attemptId:a.id,requires:'confirmed stop and no partial work; otherwise inspect and dispatch a scoped continuation'}}:{},
    startSeq:a.startSeq??0,endSeq:a.endSeq??null,error:brief(a.error),unfinishedCount:a.report?.unfinished?.length??0});
}

// The frequent control-plane query must not repeat a role/model directory or
// evidence. Rich configuration stays available through an explicit details call.
export function compactStatus(runtime, agent, {offset=0,limit=10}={}) {
  if (!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>25) throw new Error('Use offset >= 0 and limit 1..25');
  const s=runtime.controller.getState();
  const all=Object.values(s.attempts).filter(a=>a.parentSessionId===agent.id||a.actorId===agent.id||a.childSessionId===agent.id);
  const ids=new Set(all.map(a=>a.id)), queues=Object.values(s.queue).filter(q=>ids.has(q.attemptId));
  const ordered=[...all.filter(a=>!terminal.has(a.runStatus)),...all.filter(a=>terminal.has(a.runStatus)).reverse()];
  const count=(rows,key)=>rows.reduce((out,row)=>(out[row[key]]=(out[row[key]]??0)+1,out),{});
  const workspaceTestBlockers=Object.values(s.projectTestRuns??{}).filter(r=>['running','unknown'].includes(r.status));
  const slots=runtime.slots.list(),businessSlots=slots.filter(slot=>slot.kind!=='evaluation-member');
  return json(redactData({workspace:runtime.workspace,revision:s.revision,
    pagination:{offset,limit,total:all.length,nextOffset:offset+limit<all.length?offset+limit:null},
    attempts:ordered.slice(offset,offset+limit).map(attemptSummary),
    totals:{runs:count(all,'runStatus'),reports:count(all,'reportStatus'),acceptance:count(all,'acceptanceStatus'),evaluations:count(queues,'status')},
    concurrency:{childLimit:runtime.slots.limit,occupied:businessSlots.length,available:Math.max(0,runtime.slots.limit-businessSlots.length),parallelEvaluators:slots.length-businessSlots.length},
    blockers:queues.filter(q=>q.status==='needs_attention').slice(0,3).map(q=>({key:q.key,attemptId:q.attemptId,error:brief(q.failures?.at(-1)?.message)})),
    workspaceTestBlockers:workspaceTestBlockers.slice(0,10).map(({id,owner,parentId,workdir,checkId,status})=>({id,owner,parentId,workdir,checkId,status,foreign:![owner,parentId].includes(agent.id),next:'android_test_control operation=inspect; do not retry blocked work or assume restart releases it'})),
    workspaceTestBlockerCount:workspaceTestBlockers.length,
    deferredTests:Object.values(s.projectTestRequests??{}).filter(r=>r.parentId===agent.id&&r.status==='deferred').slice(-10),
    projectTests:Object.values(s.projectTestRuns??{}).filter(run=>run.owner===agent.id||run.parentId===agent.id).slice(-5).map(({id,workdir,checkId,status,code,passed})=>({id,workdir,checkId,status,code,passed})),
    setup:{configuration:runtime.setupRecord.status.configuration,checks:runtime.commands.map(({id})=>id)},
    next:'Use android_task for a single task/report, android_wait for running work, android_status details only when configuration is needed.'}));
}

export function taskDetail(runtime, agent, id, {view='summary',offset=0,limit=10}={}) {
  const a=runtime.controller.getAttempt(id);
  const own=a.parentSessionId===agent.id||a.actorId===agent.id||a.childSessionId===agent.id;
  if (!own) {
    if(!agent.session?.header?.parentSession)throw new Error(`Task belongs to another lead (${a.parentSessionId}); this root cannot read its report. Continue from authorized project handoff documents; do not infer an empty workspace from empty current-root status.`);
    const reviewer=runtime.forAgent(agent),task=runtime.controller.getTask(reviewer.taskId);
    if(reviewer.parentSessionId!==a.parentSessionId||!['engineering','design','qa','review'].includes(runtime.role(reviewer.roleId).group)||!task.evidenceAttempts?.includes(id)) throw new Error('Task is not assigned to this reader; delegate evidenceAttempts explicitly');
  }
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>25)throw new Error('Use offset >= 0 and limit 1..25');
  const result={attempt:attemptSummary(a)};
  if(view==='contract') {
    const {contract,...task}=runtime.controller.getTask(a.taskId);
    result.task=task;
  } else if(view==='report') {
    if(a.report){
      result.report=Object.fromEntries(['changedPaths','tests','unfinished','deviations','evidence'].map(key=>[key,(a.report[key]??[]).slice(offset,offset+limit)]));
      result.report.acceptance=a.report.acceptance??null;
      result.counts=Object.fromEntries(['changedPaths','tests','unfinished','deviations','evidence'].map(key=>[key,a.report[key]?.length??0]));
      result.nextOffset=Math.max(...Object.values(result.counts))>offset+limit?offset+limit:null;
    }else result.report=null;
  }else if(view!=='summary')throw new Error('Unknown task view');
  return json(redactData(result));
}

const waitSnapshots = new WeakMap();
function progress(runtime, agent) {
  const state = runtime.controller.getState();
  const attempts = Object.values(state.attempts).filter(a => a.parentSessionId === agent.id).map(attemptSummary);
  const tests = Object.values(state.projectTestRuns ?? {}).filter(r => r.parentId === agent.id).map(({id,status,code,passed}) => ({id,status,code,passed}));
  const body = {attempts, tests};
  return {revision:state.revision, cursor:createHash('sha256').update(JSON.stringify(body)).digest('hex'), ...body};
}
export async function waitForWork(runtime,agent,{cursor,revision,waitMs=30000}={},signal) {
  runtime.assertLead(agent);
  if(!Number.isInteger(waitMs)||waitMs<0||waitMs>30000)throw new Error('waitMs must be 0..30000');
  let readers = waitSnapshots.get(runtime);
  if (!readers) waitSnapshots.set(runtime, readers = new Map());
  const previous = readers.get(agent.id), initial = progress(runtime,agent);
  const before = cursor ?? previous?.cursor ?? (revision !== undefined && revision !== initial.revision ? '' : initial.cursor);
  const combined=runtime.signal(signal), start=Date.now();
  let current=initial;
  const active = p => p.attempts.some(a => !terminal.has(a.runStatus)) || p.tests.some(r => r.status === 'running');
  // Only business progress wakes the waiter; queue heartbeats and unrelated
  // roots change the ledger revision but must not cause a tight polling loop.
  while(current.cursor===before && active(current) && Date.now()-start<waitMs) {
    combined.throwIfAborted();
    await new Promise(resolve=>{const done=()=>{clearTimeout(timer);combined.removeEventListener('abort',done);resolve();};const timer=setTimeout(done,Math.min(500,waitMs-(Date.now()-start)));combined.addEventListener('abort',done,{once:true});});
    current=progress(runtime,agent);
  }
  combined.throwIfAborted();
  const changed=current.cursor!==before;
  const delta=(rows,old=[])=>rows.filter(row=>JSON.stringify(row)!==JSON.stringify(old.find(x=>x.id===row.id)));
  const attempts=delta(current.attempts,previous?.attempts), tests=delta(current.tests,previous?.tests);
  readers.set(agent.id,current);
  return {changed,revision:current.revision,cursor:current.cursor,idle:!active(current),
    attempts:changed||!previous?attempts.slice(-10):[],projectTests:changed||!previous?tests.slice(-5):[],
    more:attempts.length>10||tests.length>5,
    next:active(current)?'Pass cursor to android_wait; read android_task only for newly completed attempts.':'No running business work. Read outstanding reports and finish or continue the next authorized task; do not poll.'};
}
