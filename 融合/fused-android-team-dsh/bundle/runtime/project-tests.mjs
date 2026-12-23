import fs from 'node:fs';
import path from 'node:path';
import { reserveDeviceTest, finishDeviceTest, hostOperation } from './devices.mjs';
import { randomUUID } from 'node:crypto';
import { canonical, inScope, hash } from './evidence.mjs';
import { redactData, redactText } from '../lib/redaction.mjs';
import { optionalService as service } from './host-services.mjs';
import { maxTestOutputBytes, saveTestOutput, readTestArtifact } from './test-output.mjs';

const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
const liveRuns=new WeakMap();
const active=s=>['running','unknown'].includes(s);
const relative=(root,target)=>path.relative(root,target).split(path.sep).join('/')||'.';
const overlap=(a,b)=>a===b||a.startsWith(b+path.sep)||b.startsWith(a+path.sep);

function project(runtime,agent,workdir){
 const dir=canonical(runtime.workspace,workdir);
 let attempt=null;
 if(agent.session.header.parentSession){
  attempt=runtime.forAgent(agent);
  if(!['engineering','qa'].includes(runtime.role(attempt.roleId).group)||!['registered','running'].includes(attempt.runStatus))throw new Error('Project tests require a live engineering/QA task');
  const task=runtime.controller.getTask(attempt.taskId);
  if(![...task.scope.read,...task.scope.write].some(p=>canonical(runtime.workspace,p)===dir||canonical(runtime.workspace,p).startsWith(dir+path.sep)))throw new Error('Project is outside this task');
 }else runtime.assertLead(agent);
 return {dir,attempt};
}

export function projectTests(runtime,agent,{workdir='.'}={}){
 const {dir}=project(runtime,agent,workdir),files={};
 for(const file of ['pubspec.yaml','package.json','gradlew']){
  const p=canonical(runtime.workspace,path.join(dir,file));
  if(fs.existsSync(p)&&fs.statSync(p).isFile())files[file]=fs.readFileSync(p,'utf8');
 }
 const recipes=[];
 if(files['pubspec.yaml']){
  const flutter=/\bflutter\s*:/.test(files['pubspec.yaml']),bin=flutter?'flutter':'dart';
  recipes.push({id:'analyze',argv:[bin,'analyze',...(flutter?['--no-pub']:[])]});
  recipes.push({id:'test',argv:[bin,'test',...(flutter?['--no-pub']:[]),'--reporter','json']});
  if(flutter)recipes.push({id:'build-debug',argv:['flutter','build','apk','--debug','--no-pub']},{id:'device-test',argv:['flutter','test','--no-pub','--reporter','json'],requiresDevice:true});
 }
 if(files.gradlew)recipes.push({id:'gradle-test',argv:['sh','./gradlew','--no-daemon','test']},{id:'gradle-lint',argv:['sh','./gradlew','--no-daemon','lint']},{id:'gradle-build-debug',argv:['sh','./gradlew','--no-daemon','assembleDebug']});
 if(files['package.json']){
  const pkg=JSON.parse(files['package.json']);
  for(const id of ['test','lint','typecheck'])if(typeof pkg.scripts?.[id]==='string')recipes.push({id:`npm-${id}`,argv:['npm','run',id]});
 }
 return {workdir:relative(runtime.workspace,dir),recipes,manifestHash:hash(files),available:!!service(runtime.ctx,'shell'),
  mode:'host-project-test',boundary:'Uses the existing DSH Session command policy. This is engineering evidence, not isolated candidate-validation or a process-tree stop proof.'};
}

export function assertNoProjectTest(runtime,paths){
 const runs=runtime.controller.store.read(s=>Object.values(s.projectTestRuns??{}));
 const blocked=runs.find(run=>active(run.status)&&paths.some(p=>overlap(canonical(runtime.workspace,p),canonical(runtime.workspace,run.workdir))));
 if(blocked)throw new Error(`PROJECT_TEST_BUSY: ${blocked.id} (${blocked.status}); owner=${blocked.owner}, parent=${blocked.parentId}; use android_test_control inspect for diagnostics (workspace lead may inspect foreign blockers). Only the original owner/lead may cancel a live handle. A legacy orphan requires audited Host maintenance; do not retry, edit the ledger, kill broadly, or promise restart clears it.`);
}

export async function runProjectTest(runtime,agent,{workdir='.',checkId,target,targets,timeoutMs=300000,waitMs=1000,device},signal){
 runtime.assertOpen();signal?.throwIfAborted();const {dir,attempt}=project(runtime,agent,workdir);
 if(!Number.isInteger(waitMs)||waitMs<0||waitMs>30000)throw new Error('waitMs must be 0..30000');
 if(runtime.validationParent)throw new Error('Project tests cannot replace isolated fixed-case checks');
 const discovered=projectTests(runtime,agent,{workdir}),recipe=discovered.recipes.find(r=>r.id===checkId);
 if(!recipe)throw new Error(`Unknown project test; call android_tests for ${workdir}`);
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>300000)throw new Error('timeoutMs must be 1..300000');
 const shell=service(runtime.ctx,'shell'),shellEnv=service(runtime.ctx,'shellEnv'),policies=service(runtime.ctx,'sandboxPolicy');
 if(!shell||!shellEnv)throw new Error('Host command services unavailable; no command was started');
 if(shell.sandboxMode!==undefined&&!policies)throw new Error('Host sandbox policy service unavailable');
 const argv=[...recipe.argv];
 if(target!==undefined && targets!==undefined)throw new Error('Use target or targets, not both');
 const selected=targets??(target===undefined?[]:[target]);
 if(!Array.isArray(selected)||selected.length>100||selected.some(p=>typeof p!=='string'||!p))throw new Error('targets must contain 1..100 literal test paths');
 if(selected.length && !['test','device-test'].includes(checkId))throw new Error('Targets are supported only for Flutter/Dart test');
 if(checkId==='device-test'&&(!device||!selected.length))throw new Error('device-test requires a claimed device and explicit integration_test targets');
 if(device&&checkId!=='device-test')throw new Error('device is supported only by device-test');
 for(const input of selected){
  const file=canonical(runtime.workspace,path.join(dir,input)),rel=relative(dir,file);
  const valid=(checkId==='device-test'?/^integration_test(?:\/|$)/:/^(?:test|integration_test|tool)(?:\/|$)/).test(rel);
  const stat=valid&&fs.existsSync(file)?fs.statSync(file):null;
  if(!stat||(!stat.isDirectory()&&!/\.dart$/.test(rel)))throw new Error('Target must be a Dart test file or directory inside the project; use targets for multiple paths');
  if(attempt){
   const task=runtime.controller.getTask(attempt.taskId);
   if(!inScope(runtime.workspace,file,[...task.scope.read,...task.scope.write])||inScope(runtime.workspace,file,task.scope.forbid))throw new Error('Target test is outside the task read scope');
  }
  argv.push(rel);
 }
 if(checkId==='device-test')argv.push('-d',device);
 assertNoProjectTest(runtime,[workdir]);
 const other=Object.values(runtime.controller.getState().attempts).find(a=>a.id!==attempt?.id&&a.sourceWritesHeld&&runtime.controller.getTask(a.taskId).scope.write.some(p=>overlap(canonical(runtime.workspace,p),dir)));
 if(other){
  const requestId=hash({parentId:attempt?.parentSessionId??agent.id,workdir:discovered.workdir,checkId,targets:selected,...(device?{device}:{})});
  const request={id:requestId,parentId:attempt?.parentSessionId??agent.id,attemptId:attempt?.id??null,workdir:discovered.workdir,checkId,targets:selected,...(device?{device}:{}),parameters:{workdir:discovered.workdir,checkId,...(device?{device}:{}),...(selected.length?{targets:selected}:{})},status:'deferred'};
  runtime.controller.store.transaction(s=>{s.projectTestRequests??={};s.projectTestRequests[requestId]=request;});
  return {...request,blockedBy:other.id,next:'Do not wait while holding a write lease. Finish your edits and report this deferred check. The lead must run it once all project writers finish.'};
 }
 const cancel=new AbortController(),combined=AbortSignal.any([runtime.signal(),cancel.signal]);combined.throwIfAborted();
 const id=randomUUID(),policy=policies?.resolve({session:agent.session});
 const command=argv.map(quote).join(' '),spec=shell.resolve({command,workdir:dir,timeoutMs,stdoutMaxBytes:maxTestOutputBytes,signal:combined,dshEnv:shellEnv.collect({agent,signal:combined}),...(policy?{sandboxPolicy:policy}:{})});
 const record={id,owner:agent.id,parentId:attempt?.parentSessionId??agent.id,attemptId:attempt?.id??null,workdir:discovered.workdir,checkId,argv,manifestHash:discovered.manifestHash,startedAt:Date.now(),status:'running',mode:'host-project-test',...(device?{device}:{})};
 if(device)reserveDeviceTest(runtime,agent,device,id);
 try{runtime.controller.store.transaction(s=>{s.projectTestRuns??={};s.projectTestRuns[id]=record;});}catch(error){if(device)finishDeviceTest(runtime,agent,device,id,'not_started');throw error;}
 let handles=liveRuns.get(runtime);if(!handles)liveRuns.set(runtime,handles=new Map());
 const live={cancel,handle:null};handles.set(id,live);
 const finish=async()=>{
 let result,handle;
 try{
  handle=await shell.execute(spec);live.handle=handle;
  const job=handle.result();runtime.pending.add(job);
  try{result=await job;}finally{runtime.pending.delete(job);}
  const code=result.code??result.exitCode??null;
  record.status=result.aborted||result.timedOut||result.signal||!Number.isInteger(code)?'unknown':'exited';
  record.code=code;record.passed=code===0&&record.status==='exited';
  saveTestOutput(runtime,record,result);
  record.sandbox=result.sandbox??null;record.finishedAt=Date.now();
  record.termination={aborted:!!result.aborted,timedOut:!!result.timedOut,signal:result.signal??null,effectiveTimeoutMs:result.timeoutMs??null};
  if(record.testSummary && (!record.testSummary.complete || record.testSummary.success!==true))record.passed=false;
 }catch(error){if(!result)record.status=handle?'unknown':'not_started';record.error=redactText(String(error));record.passed=false;record.finishedAt=Date.now();}
 if(device)finishDeviceTest(runtime,agent,device,id,record.status);
 const saved=JSON.parse(JSON.stringify(redactData(record)));
 runtime.controller.store.transaction(s=>{s.projectTestRuns[id]=saved;if(saved.status==='exited')for(const request of Object.values(s.projectTestRequests??{}))if(request.parentId===saved.parentId&&request.workdir===saved.workdir&&request.checkId===checkId&&JSON.stringify(request.targets)===JSON.stringify(selected)){request.status='exited';request.runId=id;}});
 if(attempt)runtime.controller.appendEvidence(attempt.id,{kind:'project-test',...saved});
 return testReceipt(saved);
 };
 const job=finish();live.job=job;runtime.pending.add(job);
 job.then(()=>{runtime.pending.delete(job);handles.delete(id);},()=>{runtime.pending.delete(job);handles.delete(id);});
 let timer;try{return await Promise.race([job,new Promise(resolve=>{timer=setTimeout(()=>resolve(testReceipt(record)),waitMs);})]);}finally{clearTimeout(timer);}
}

function testReceipt(record){
 const {stdout='',stderr='',outputFiles,failureFile,...meta}=record;
 return {...meta,stdout:stdout.slice(-3000),stderr:stderr.slice(-2000),outputChars:outputFiles?Object.values(outputFiles).reduce((n,f)=>n+f.chars,0):stdout.length+stderr.length,
  next:record.status==='running'?'Test continues in the background. Use android_wait or android_test_result with this id; do not launch a duplicate or report completion.':record.status==='unknown'?'Use android_test_control(operation=inspect). Stop is unproven; retrying or restarting cannot clear the durable lease.':'Read additional output only if needed with android_test_result.'};
}
export function assertTestResultReader(runtime,agent,run){
 if(run&&[run.owner,run.parentId].includes(agent.id))return;
 if(run&&agent.session?.header?.parentSession){
  const attempt=runtime.forAgent(agent),task=runtime.controller.getTask(attempt.taskId);
  if(attempt.parentSessionId===run.parentId && ['engineering','qa','review'].includes(runtime.role(attempt.roleId).group)
    && ((task.testRunIds??[]).includes(run.id)||(run.attemptId&&(task.evidenceAttempts??[]).includes(run.attemptId))))return;
 }
 throw new Error('Test result does not belong to this reader; the lead must delegate testRunIds explicitly');
}
export function projectTestResult(runtime,agent,{id,view='summary',offset=0,limit=6000}){
 const run=runtime.controller.store.read(s=>s.projectTestRuns?.[id]);
 assertTestResultReader(runtime,agent,run);
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>12000)throw new Error('Invalid output page');
 if(view==='summary')return testReceipt(run);
 if(view==='failures'){
  const all=run.failureFile?JSON.parse(readTestArtifact(runtime,run.failureFile)):[];
  const size=Math.min(limit,4),page=all.slice(offset,offset+size);
  return {id,testSummary:run.testSummary??null,total:all.length,failures:page.map(f=>({...f,name:f.name?.slice(0,500)??null,errors:f.errors.slice(0,2).map(e=>({error:String(e.error??'').slice(0,800),stackTrace:String(e.stackTrace??'').slice(0,400)}))})),nextOffset:offset+size<all.length?offset+size:null,
    next:run.failureFile?'Full diagnostics remain available in view=output.':'Legacy result: use view=output; rerun only if the old output was truncated.'};
 }
 if(view!=='output')throw new Error('Unknown test result view');
 const stream=key=>run.outputFiles?.[key]?readTestArtifact(runtime,run.outputFiles[key]):run[key]??'';
 const output=stream('stdout')+'\n'+stream('stderr');
 return {id,status:run.status,passed:run.passed,code:run.code,output:output.slice(offset,offset+limit),outputTruncated:run.outputTruncated,nextOffset:offset+limit<output.length?offset+limit:null};
}

export async function projectTestControl(runtime,agent,{id,operation='inspect'},signal){
 runtime.assertOpen();
 if(!['inspect','cancel'].includes(operation))throw new Error('Unknown test control operation');
 const run=runtime.controller.store.read(s=>s.projectTestRuns?.[id]);
 const owned=run&&[run.owner,run.parentId].includes(agent.id);
 if(!owned){
  if(!run||operation!=='inspect'||!active(run.status)||!agent.session?.header||agent.session.header.parentSession)
   throw new Error('Only the test owner or its lead can control this run; a workspace lead may inspect an active blocker');
  runtime.assertLead(agent);
 }
 const live=liveRuns.get(runtime)?.get(id);
 if(operation==='cancel'&&live)live.cancel.abort(new Error('Explicit project test cancellation'));
 let processes;
 if(operation==='inspect'&&!live&&active(run.status))try{processes=await hostOperation(runtime,agent,{operation:'processes',workdir:canonical(runtime.workspace,run.workdir)},signal);}catch(error){processes={available:false,error:redactText(String(error))};}
 return {id,owner:run.owner,parentId:run.parentId,workdir:run.workdir,checkId:run.checkId,status:run.status,liveHandle:!!live,
  nativeStatus:live?.handle?.status??null,cancelRequested:operation==='cancel'&&!!live,canCancel:!!owned&&!!live,
  startedAt:run.startedAt,finishedAt:run.finishedAt??null,termination:run.termination??null,canRelease:false,...(processes?{processes}:{}),
  recovery:!live&&active(run.status)?{kind:'host-maintenance-required',automaticRelease:false,
   tool:'tooling/recover-project-test.mjs',reason:'Legacy orphan requires reviewed native-result/session/process evidence. Current owner is shown above. Do not ask the user to cancel a handle that no longer exists.'}:null,
  next:live?(owned?'Read android_test_result after the native job settles. Cancellation is not PASS or a process-tree stop proof.':'Another root owns this live test. Do not cancel or read its output; wait for that run to finish.'):
   'No live handle in this runtime. Diagnose the recorded owner and Host processes. An empty cwd snapshot is not stop proof. Do not retry, alter protected state, or recommend restart/manual cancel as recovery.'};
}
