import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Controller } from '../lib/controller.mjs';
import { ReleaseManager } from '../lib/release.mjs';
import { canonical, hash, inScope, projectEvents, snapshotFiles, expandFiles, parseJsonReport } from './evidence.mjs';
import { runCheck } from './commands.mjs';
import { containmentIdentity } from './process-containment.mjs';
import { ValidationBridge } from './validation.mjs';
import { digest } from '../lib/store.mjs';
import { evaluationPacket, redactText, redactData, redactReport } from '../lib/redaction.mjs';
import { evaluationResults, candidateResults, injectResultNotices } from './results.mjs';
import { authorizedRoutes, selectRoute, routeAvailability, assertFixedRoute, resolveRoute, routingPreview } from './routing.mjs';
import { readProjectModels } from './model-config.mjs';
import { ModelHealth, modelFailure, resolveAvailableRoute, modelChoices } from './model-health.mjs';
import { ExecutionSlots } from './scheduler.mjs';
import { ParallelEvaluation } from './parallel-evaluation.mjs';
import { attemptSummary, compactStatus } from './context.mjs';
import { assertNoProjectTest } from './project-tests.mjs';
import { modelPoolConfirmation, requireModelPoolConfirmation } from './model-pool-confirmation.mjs';
import { loadBaseline, presetForRelease, executionText } from '../roles/baseline.mjs';
import { openSetup, assertSetupMatches, assertRuntimeSetup, isQaWritePath, exportHostEnvironment } from './setup.mjs';
export { authorizedRoutes, selectRoute } from './routing.mjs';

const jsonData=value=>JSON.parse(JSON.stringify(value));
function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
// This describes the actual confined runner, excluding only its per-run scratch
// location. A case must freeze these measured conditions, not an arbitrary label.
export function validationEnvironment(){return {runner:'android-confined-check-v2',containment:containmentIdentity,libuv:process.versions.uv,runtime:process.version,platform:process.platform,arch:process.arch,JAVA_HOME:process.env.JAVA_HOME??null,ANDROID_HOME:process.env.ANDROID_HOME??null,ANDROID_SDK_ROOT:process.env.ANDROID_SDK_ROOT??null};}

export const packageRoot=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const readJson=p=>JSON.parse(fs.readFileSync(p,'utf8'));
export const runtimes=new Map();
const terminal=new Set(['completed','aborted','error','max-tokens','refusal','interrupted']);
function attemptId(a){return a.id??a.attemptId;}
function allAttempts(controller){return Object.values(controller.getState().attempts??{});}

export class AndroidRuntime {
 constructor(ctx,workspace,setup) {
  this.ctx=ctx;this.workspace=fs.realpathSync(workspace);
  this.stateDir=canonical(this.workspace,'.dsh/android-team');
  this.controller=new Controller({workspaceRoot:this.workspace,stateDir:path.join(this.stateDir,'controller'),maxActive:2});
  this.catalog=readJson(path.join(packageRoot,'roles/catalog.json'));
  this.setupRecord=openSetup(this.workspace,setup,{store:this.controller.store,roleIds:this.catalog.roles.map(r=>r.id),environment:validationEnvironment()});
  setup=this.setupRecord.config;
  this.baseline=loadBaseline(setup.baselineVersion);this.catalog=this.baseline.catalog;
  this.modelHealth=new ModelHealth(this.controller.store);
  this.modelRecord=readProjectModels(this.workspace);this.pool=freeze(this.modelRecord.routing);
  this.comparisonPools=new Map();
  this.slots=new ExecutionSlots(this.controller.store);this.comparisonSlots=new Map();
  this.commands=structuredClone(setup.commands);
  this.commandHashes=Object.fromEntries(this.commands.map(c=>[c.id,hash(c)]));
  this.checkLedger=new Map();this.pending=new Set();this.evaluatorBusy=false;
  this.closing=false;this.abortController=new AbortController();this.retryTimers=new Set();
  this.evaluatorSession=null;this.evaluatorParent=null;this.evaluationLease=null;this.evaluatorTurnActive=false;
  this.evaluatorTurnStartSeq=-1;this.evaluatorHandledEndSeq=-1;this.evaluatorHeartbeat=null;this.evaluatorReleaseHash=null;this.evaluatorTurnToken=null;
  this.setupPath=this.setupRecord.setupPath;
  const validationPolicy=setup.validationPolicy;
  this.validationControllers=new Map();this.validationRuns=new Map();this.validationParents=new Map();
  this.releases=new ReleaseManager({stateDir:path.join(this.stateDir,'evolution'),validationPolicy,
   evidenceVerifier:(observation,context)=>this.validationBridge?.verifyObservation(observation,context)===true});
  freeze(this.releases.policy);
  this.commands=freeze(structuredClone(this.commands));
  this.commandHashes=freeze(Object.fromEntries(this.commands.map(c=>[c.id,hash(c)])));
  for(const role of this.catalog.roles){
   if(!this.releases.resolve(role.id)){
    const baseline=this.baseline.rolePackages[role.id];
    this.releases.bootstrap({roleId:role.id,version:baseline.version,files:baseline.files,actorId:'installation-baseline'});
   }
  }
  this.validationBridge=new ValidationBridge({workspace:this.workspace,stateDir:path.join(this.stateDir,'validation'),releases:this.releases,controllerFor:workDir=>this.controllerFor(workDir),commands:this.commands,
   runCheck:request=>this.runValidationCheck(request),startIsolated:(spec,signal)=>this.startValidationExecution(spec,signal)});
  this.restoreSlots();
  this.parallelEvaluation=new ParallelEvaluation(this);
 }
 restoreSlots(){
  const state=this.controller.getState(),records=[];
  const add=(controller,workspace,comparisonId)=>{for(const a of Object.values(controller.getState().attempts??{})){
   if(!terminal.has(a.runStatus)||Object.values(a.checkRuns??{}).some(c=>c.stopped!==true))records.push({kind:comparisonId?'comparison':'business',parentId:a.parentSessionId,actorId:a.actorId,attemptId:a.id,workspace,...comparisonId?{comparisonId}:{}});
  }};
  add(this.controller,this.workspace);
  const comparisons=this.validationBridge.store.read(s=>s.validationBridge.comparisons);
  for(const c of Object.values(comparisons))for(const variant of Object.keys(c.bindings)){
   const workspace=c.manifest.variants[variant].workDir;add(this.controllerFor(workspace),workspace,c.id);
  }
  if(!state.executionSlotSchema)for(const e of Object.values(state.evaluators??{}))records.push({kind:'evaluator',parentId:e.parentId,actorId:e.sessionId,workspace:this.workspace});
  this.slots.importLegacy(records);
  this.controller.store.transaction(s=>{s.executionSlotSchema=1;});
 }
 releaseAttemptSlot(controller,id,{stopUnconfirmed=false}={}){
  const a=controller.getAttempt(id),pending=Object.values(a.checkRuns??{}).some(c=>c.stopped!==true);
  for(const slot of this.slots.list().filter(s=>s.kind==='business'&&s.attemptId===id)){
   if(!stopUnconfirmed&&terminal.has(a.runStatus)&&!pending)this.slots.release(slot.id);
   else this.slots.update(slot.id,{status:'unknown'});
  }
 }
 async reconcileSlots(agent,children){
  for(const slot of this.slots.list().filter(s=>s.parentId===agent.id)){
   if(slot.kind==='evaluation-member')continue; // The batch reconciles its own reports and stop evidence.
   if(slot.kind==='comparison'&&this.validationRuns.has(slot.comparisonId))continue;
   const row=children.find(c=>c.id===slot.actorId);if(!row||row.kind==='diagnostic'||row.activity==='running')continue;
   const snapshot=await this.ctx.sessionQuery.readSession(slot.actorId);
   if(snapshot.session.id!==slot.actorId||snapshot.session.parentSession!==agent.id||fs.realpathSync(snapshot.session.cwd)!==slot.workspace)throw new Error('Reserved session workspace/lineage mismatch');
   const end=snapshot.events.findLast(e=>e.type==='turn/end'&&e.seq>(slot.startSeq??-1));
   if(!end||snapshot.events.some(e=>e.seq>end.seq&&['user/message','turn/start'].includes(e.type)))continue;
   if(slot.kind==='evaluator'){
    // A saved report remains in the queue until separately reconciled. This only
    // establishes that its execution slot is now idle, never accepts its result.
    this.slots.release(slot.id);if(this.evaluatorSlot===slot.id)this.evaluatorSlot=null;
    continue;
   }
   const controller=slot.workspace===this.workspace?this.controller:this.controllerFor(slot.workspace);
   const a=controller.getAttempt(slot.attemptId);
   if(!terminal.has(a.runStatus))controller.finishRun(a.id,{status:terminal.has(end.data.reason.kind)?end.data.reason.kind:'error',endSeq:end.seq});
   if(Object.values(controller.getState().attempts).some(a=>Object.values(a.checkRuns??{}).some(c=>c.stopped!==true)))continue;
   this.slots.release(slot.id);
  }
 }
 refreshModels(){
  if(this.validationParent)return this.validationParent.refreshModels();
  const record=readProjectModels(this.workspace);
  if(record.token!==this.modelRecord?.token){this.modelRecord=record;this.pool=freeze(record.routing);}
  return this.pool;
 }
 modelSnapshot(){this.refreshModels();return {pool:this.pool,hash:digest(this.pool),revision:this.modelRecord?.revision??0};}
 assertModelSnapshot(snapshot,agent){
  this.refreshModels();
  if(digest(this.pool)!==snapshot.hash)throw Object.assign(new Error('Model route configuration changed before launch; retry dispatch with the new settings'),{code:'MODEL_CONFIG_CHANGED'});
  requireModelPoolConfirmation(this,agent);
 }
 assertOpen(){if(this.closing||this.abortController.signal.aborted)throw new Error('Android runtime is closing; reconcile from a new initialized session');assertRuntimeSetup(this.setupRecord);}
 signal(signal){this.assertOpen();return signal?AbortSignal.any([signal,this.abortController.signal]):this.abortController.signal;}
 async close({timeoutMs=2000}={}){
  if(this.closePromise)return this.closePromise;
  this.closing=true;this.abortController.abort(new Error('Android plugin disposed'));
  this._stopEvaluationHeartbeat();
  this.parallelEvaluation?.close();
  for(const timer of this.retryTimers)clearTimeout(timer);this.retryTimers.clear();
  // Pending native checks retain their durable leases until their real stop
  // receipts arrive. A bounded unload is never itself a stop receipt.
  this.closePromise=(async()=>{let timer;try{
   return await Promise.race([Promise.allSettled([...this.pending]).then(()=>({drained:true})),new Promise(resolve=>{timer=setTimeout(()=>resolve({drained:false}),timeoutMs);})]);
  }finally{clearTimeout(timer);}})();
  return this.closePromise;
 }
 assertLead(agent){this.assertOpen();if(this.validationParent||agent.session.header.parentSession)throw new Error('Only the root lead controls validation and releases');}
 controllerFor(workDir){
  const root=canonical(this.workspace,workDir),relative=path.relative(this.validationBridge.isolationRoot,root);
  const match=/^(comparison-[a-f0-9]{40})\/(baseline|candidate|judge)$/.exec(relative);
  if(!match||this.validationBridge.getComparison(match[1]).manifest.variants[match[2]].workDir!==root)throw new Error('Unknown isolated comparison workspace');
  let controller=this.validationControllers.get(root);
  if(!controller){
   controller=new Controller({workspaceRoot:root,maxActive:2,validationWorkspace:true,validationAuthorizer:({release,binding})=>this.validationBridge.authorizeExecution(release,binding)});
   this.validationControllers.set(root,controller);
   const runtime=Object.create(this);Object.assign(runtime,{workspace:root,stateDir:path.join(root,'.dsh/android-team'),controller,validationParent:this});
   runtimes.set(root,runtime);
  }
  return controller;
 }
 prepareComparison(agent,candidateId,caseId,options={}){
  this.assertLead(agent);
  const candidate=this.releases.getCandidate(candidateId);
  if(candidate.sourceAttemptId)this.assertOwner(agent,this.controller.getAttempt(candidate.sourceAttemptId));
  const comparison=this.validationBridge.prepareComparison(candidateId,caseId,options);
  this.controller.store.transaction(state=>{state.validationOwners??={};const owner=state.validationOwners[comparison.id];if(owner&&owner!==agent.id)throw new Error('Comparison belongs to another lead');state.validationOwners[comparison.id]=agent.id;});
  return comparison;
 }
 comparisonFor(agent,id){
  this.assertLead(agent);
  if(this.controller.getState().validationOwners?.[id]!==agent.id)throw new Error('Comparison belongs to another lead');
  return this.validationBridge.getComparison(id);
 }
 async runComparison(agent,id,signal){
  signal=this.signal(signal);
  this.comparisonFor(agent,id);
  requireModelPoolConfirmation(this,agent);
  if(this.validationRuns.has(id))throw new Error('Comparison execution already running');
  const modelSnapshot=this.modelSnapshot();this.assertModelSnapshot(modelSnapshot,agent);
  const slot=this.slots.reserve('comparison',agent.id,{comparisonId:id});this.comparisonSlots.set(id,slot.id);
  this.comparisonPools.set(id,modelSnapshot.pool);
  this.validationParents.set(id,agent);this.validationRuns.set(id,true);
  try{
   for(const variant of ['baseline','candidate','judge']){
    let comparison=this.validationBridge.getComparison(id);
    if(comparison.observationIds[variant])continue;
    if(!comparison.bindings[variant])await this.validationBridge.startExecution(id,variant,signal);
    comparison=this.validationBridge.getComparison(id);
    const workDir=comparison.manifest.variants[variant].workDir;
    const attempt=this.controllerFor(workDir).getAttempt(comparison.bindings[variant].attemptId);
    if(attempt.runStatus!=='completed')throw new Error('Comparison execution is incomplete; reconcile the existing isolated attempt');
    await this.validationBridge.runChecks(id,variant,signal);
   }
   return this.validationBridge.getComparison(id);
  }finally{
   const current=this.slots.list().find(s=>s.id===slot.id);
   const comparison=this.validationBridge.getComparison(id);
   const pending=Object.keys(comparison.bindings).some(variant=>Object.values(this.controllerFor(comparison.manifest.variants[variant].workDir).getState().attempts).some(a=>Object.values(a.checkRuns??{}).some(c=>c.stopped!==true)));
   if(current&&(!current.actorId||current.actorStopped===true)&&!pending)this.slots.release(slot.id);else if(current)this.slots.update(slot.id,{status:'unknown'});
   this.validationParents.delete(id);this.validationRuns.delete(id);this.comparisonSlots.delete(id);this.comparisonPools.delete(id);
  }
 }
 validateCandidate(agent,candidateId){
  this.assertLead(agent);
  const candidate=this.releases.getCandidate(candidateId);
  if(candidate.sourceAttemptId)this.assertOwner(agent,this.controller.getAttempt(candidate.sourceAttemptId));
  if(!this.releases.policy.cases.length)throw new Error('No fixed validation cases configured');
  const owned=Object.entries(this.controller.getState().validationOwners??{}).filter(([,owner])=>owner===agent.id).map(([id])=>this.validationBridge.getComparison(id));
  // Each frozen comparison retains its own independently authenticated judge.
  for(const fixed of this.releases.policy.cases)for(let repetition=0;repetition<fixed.repetitions;repetition++){
   const comparison=owned.find(item=>item.manifest.candidateId===candidateId&&item.manifest.caseId===fixed.id&&item.manifest.repetition===repetition);
   if(!comparison?.bindings.judge)throw new Error('Complete all independently owned fixed comparisons before validation');
  }
  return this.validationBridge.validate(this.validationBridge.buildReport(candidateId));
 }
 publishCandidate(agent,candidateId){
  this.assertLead(agent);
  const candidate=this.releases.getCandidate(candidateId);
  if(candidate.sourceAttemptId)this.assertOwner(agent,this.controller.getAttempt(candidate.sourceAttemptId));
  return this.releases.publish(candidateId);
 }
 async startValidationExecution(spec,signal){
  signal=this.signal(signal);
  const agent=this.validationParents.get(spec.comparisonId);if(!agent)throw new Error('No authenticated lead owns this comparison execution');
  this.comparisonFor(agent,spec.comparisonId);
  const pool=this.comparisonPools.get(spec.comparisonId)??this.pool;
  const route=spec.route,role=this.role(spec.roleId);assertFixedRoute(pool,agent,role.id,route);
  const slotId=this.comparisonSlots.get(spec.comparisonId);if(!slotId)throw new Error('Comparison has no shared execution reservation');
  await this.ctx.llm.resolveCallConfig({provider:route.provider,model:route.model,...route.reasoningEffort?{reasoningEffort:route.reasoningEffort}:{}},signal);
  signal.throwIfAborted();this.assertOpen();
  assertFixedRoute(pool,agent,role.id,route);
   const controller=this.controllerFor(spec.workDir),childId=randomUUID(),taskId=`validation-${spec.variant}`;
  const fixed=this.releases.policy.cases.find(item=>item.id===spec.caseId);
  controller.registerTask({id:taskId,kind:'meta',meta:true,objective:`Observe one frozen ${spec.variant} case`,deliverable:'isolated fixed-case artifact and structured report',ac:fixed.assertions,dependencies:[],contracts:{frozen:true,input:spec.validationBinding.inputHash,output:spec.validationBinding.assertionsHash},selfTests:fixed.checkIds,integrationOwner:'validation-host',seams:['isolated-artifact-to-fixed-check'],scope:spec.scope,baseline:spec.release.hash,resources:[]});
  const attemptSpec={actorId:childId,roleId:spec.roleId,release:spec.release,route,parentSessionId:agent.id,cwd:spec.workDir,validationBinding:spec.validationBinding,preset:presetForRelease(role.group,spec.release)};
  const attempt=spec.variant==='candidate'?controller.createValidationAttempt(taskId,{...attemptSpec,candidate:spec.release}):controller.createAttempt(taskId,attemptSpec);
  this.slots.update(slotId,{actorId:childId,attemptId:attempt.id,workspace:spec.workDir,status:'launching',actorStopped:false});
  const judgeInstruction=spec.variant==='judge'
    ? 'As the independent judge, also include acceptance:{status:"passed"|"failed"|"blocked",assertions:{<each frozen AC id>:true|false},evidence:[<nonempty observed evidence references>]}. Report failures and missing evidence explicitly; passing fixed commands alone cannot override your decision.'
    : '';
  const prompt=[executionText(spec.release),spec.release.files['SKILL.md']??'',`Frozen isolated comparison (${spec.variant}); this is a meta task, not a business delivery. Do not delegate or change policy. Judge must inspect without editing.`,JSON.stringify({attemptId:attempt.id,task:controller.getTask(taskId),input:spec.input,releaseHash:spec.release.hash,route}), 'Finish with android_report, or a final JSON report containing changedPaths:[{path,hash}],tests:[],evidence:[],unfinished:[],deviations:[]. A completed turn alone is not successful validation.',judgeInstruction].filter(Boolean).join('\n');
  try{
   const activation=await this.ctx.subagents.startActivation({provider:'spawn',parent:agent,childId,cwd:spec.workDir,agentPreset:presetForRelease(role.group,spec.release),label:`Android validation ${spec.variant}`,name:`validation-${childId.slice(0,12)}`,prompt:[{type:'text',text:prompt}],agentOptions:{provider:route.provider,model:route.model,reasoningEffort:route.reasoningEffort},maxDepth:this.ctx.subagents.resolveMaxDepth(1),signal,delivery:'caller'});
   if(activation.childId!==childId)throw new Error('Isolated activation changed its reserved session identity');
   controller.bindRun(attempt.id,{childSessionId:activation.childId,messageId:activation.messageId,startSeq:0});
   const binding={attemptId:attempt.id,sessionId:activation.childId};this.validationBridge.bindExecution(spec.comparisonId,spec.variant,binding);
   const result=await activation.result;this.slots.update(slotId,{actorStopped:true});
   const snapshot=await this.ctx.sessionQuery.readSession(activation.childId),end=snapshot.events.findLast(event=>event.type==='turn/end');
   if(snapshot.session.id!==activation.childId||fs.realpathSync(snapshot.session.cwd)!==spec.workDir||snapshot.session.parentSession!==agent.id)throw new Error('Isolated session workspace/lineage mismatch');
   const messages=snapshot.events.filter(event=>event.type==='assistant/message');
   if(!messages.length||messages.some(event=>event.data.message?.source?.provider!==route.provider||event.data.message?.source?.model!==route.model))throw new Error('Observed session model differs from the frozen route');
   controller.appendEvidence(attempt.id,jsonData({kind:'validation-process',...projectEvents(snapshot)}));
   const current=controller.getAttempt(attempt.id),report=parseJsonReport(result);
   if(report&&!current.report)controller.submitReport(attempt.id,report);
   const status=result.stopReason==='completed'&&end?.data.reason.kind==='completed'?'completed':'error';
   controller.finishRun(attempt.id,{status,endSeq:end?.seq,error:result.diagnostic});
   if(status!=='completed')throw new Error('Isolated execution did not complete successfully');
   return binding;
  }catch(error){
   const current=controller.getAttempt(attempt.id);if(!terminal.has(current.runStatus))controller.finishRun(attempt.id,{status:'error',error:String(error),actorStopped:this.slots.list().find(s=>s.id===slotId)?.actorStopped===true});
   throw error;
  }
 }
 async runValidationCheck({comparisonId,variant,attempt,command,workDir,environment,signal}){
  const comparison=this.validationBridge.getComparison(comparisonId),spec=comparison.manifest.variants[variant];
  if(spec.workDir!==workDir||comparison.bindings[variant]?.attemptId!==attempt.id||comparison.bindings[variant]?.sessionId!==attempt.childSessionId)throw new Error('Check is not bound to an actual isolated execution');
  const actualEnvironment=validationEnvironment();
  if(digest(environment)!==digest(actualEnvironment))throw new Error('Frozen validation environment differs from this confined Host runner');
  if(command.writableRoots?.length)throw new Error('Validation checks cannot grant artifact writes');
  const controller=this.controllerFor(workDir),id=`host-check-${randomUUID()}`,release=this.releases.resolve('candidate-verifier');
  controller.registerTask({id,kind:'meta',meta:true,objective:'Observe one immutable artifact with a fixed Host command',deliverable:'actual confined command log',ac:['fixed-check-observed'],dependencies:[],contracts:{frozen:true,input:comparison.manifestHash,output:digest(command)},selfTests:[command.id],integrationOwner:'validation-host',seams:['fixed-command-log'],scope:{read:this.controllerFor(workDir).getTask(attempt.taskId).scope.read,write:[],forbid:[]},baseline:release.hash,resources:[]});
  const checkAttempt=controller.createAttempt(id,{actorId:id,roleId:'candidate-verifier',release,route:comparison.manifest.route,parentSessionId:attempt.parentSessionId,hostCheck:true});
  try{
   const checkController={getAttempt:id=>controller.getAttempt(id),getTask:id=>controller.getTask(id),appendEvidence:(id,evidence)=>controller.appendEvidence(id,jsonData(evidence)),beginCheck:(id,spec)=>controller.beginCheck(id,spec),endCheck:(id,checkId,result)=>controller.endCheck(id,checkId,result)};
   const runtime={workspace:workDir,controller:checkController,commands:this.commands,commandHashes:this.commandHashes};
   const result=await runCheck(this.ctx,runtime,checkAttempt,command.id,signal);
   controller.finishRun(checkAttempt.id,{status:result.termination?'error':'completed'});
   if(result.argvHash!==hash(command.argv)||result.commandHash!==hash(command)||!result.descendantsStopped||digest(validationEnvironment())!==digest(actualEnvironment))throw new Error('Confined validation check identity or environment changed');
   // The native runner uses JSON byte hashes; the bridge uses canonical hashes.
   // Preserve its original authenticated record while converting only that format.
   return jsonData({...result,argvHash:digest(command.argv),commandHash:digest(command),environmentHash:digest(actualEnvironment),hostCheckAttemptId:checkAttempt.id,runnerRecord:result});
  }catch(error){const current=controller.getAttempt(checkAttempt.id);if(!terminal.has(current.runStatus))controller.finishRun(checkAttempt.id,{status:'error',error:String(error)});throw error;}
 }
 pinLead(agent){
  const current=this.releases.resolve('lead');
  const pinned=this.controller.store.transaction(state=>{state.leadPins??={};return state.leadPins[agent.id]??=current.hash;});
  const release=this.releases.verify(pinned);
  return {hash:release.hash,version:release.version,files:release.files};
 }
 role(id){const role=this.catalog.roles.find(r=>r.id===id);if(!role)throw new Error('Unknown role');return role;}
 forAgent(agent){
  const a=allAttempts(this.controller).find(a=>a.actorId===agent.id||a.childSessionId===agent.id||a.run?.childSessionId===agent.id);
  if(!a)throw new Error('Agent has no registered work package');return a;
 }
 assertOwner(agent,a){if(a.parentSessionId!==agent.id)throw new Error('Work package belongs to another lead');}
 evaluations(agent,options){return evaluationResults(this,agent,options);}
 candidates(agent,options){return candidateResults(this,agent,options);}
 notifyResults(agent){return injectResultNotices(this,agent);}
 sourceManifest(){
  const scopes=[...new Set(Object.values(this.controller.getState().tasks??{}).flatMap(t=>t.scope?.write??[]))];
  return snapshotFiles(this.workspace,expandFiles(this.workspace,scopes));
 }
 assertFile(agent,input,write=false){
  const a=this.forAgent(agent), task=this.controller.getTask(a.taskId);
  const rel=path.relative(this.workspace,canonical(this.workspace,input));
  if(rel==='.dsh'||rel.startsWith('.dsh/')||(write&&['.android-team.json','.android-models.json','.android-team.setup.lock'].includes(rel))||canonical(this.workspace,input).startsWith(packageRoot+path.sep))throw new Error('Protected controller and skill paths');
  if((task.scope.forbid??[]).some(p=>inScope(this.workspace,rel,[p])))throw new Error('Forbidden task path');
  if(write){
   if(!['design','engineering','qa'].includes(this.role(a.roleId).group))throw new Error('This role cannot write workspace files');
   if(this.role(a.roleId).group==='qa'&&!isQaWritePath(this.workspace,rel,this.setupRecord.config))throw new Error('QA writes only test assets');
   this.controller.assertWrite(attemptId(a),rel);
  }else if(!inScope(this.workspace,rel,[...(task.scope.read??[]),...(task.scope.write??[])]))throw new Error('File outside registered read scope');
  return rel;
 }
 status(agent,{offset=0,limit=25}={}){
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Status requires offset >= 0 and limit 1..100');
  const state=this.controller.getState(),all=Object.values(state.attempts??{});
  const visible=all.filter(a=>a.parentSessionId===agent.id||a.actorId===agent.id||a.childSessionId===agent.id);
  const parallelMember=this.parallelEvaluation?.memberFor(agent.id);
  const queue=Object.values(state.queue??{}).filter(item=>visible.some(a=>a.id===item.attemptId)||(agent.id===this.evaluatorSession&&item.key===this.evaluationLease?.key)||item.key===parallelMember?.batch.key);
  const comparisons=Object.entries(state.validationOwners??{}).filter(([,owner])=>owner===agent.id).map(([id])=>id);
  this.refreshModels();
  const routing=routeAvailability(this.pool,agent,'*');
  return {workspace:this.workspace,revision:state.revision,roles:this.catalog.roles.map(({id,group,description})=>({id,group,description})),
   pagination:{offset,limit,total:visible.length,nextOffset:offset+limit<visible.length?offset+limit:null},
   attempts:visible.slice(offset,offset+limit).map(a=>({id:a.id,taskId:a.taskId,roleId:a.roleId,actorId:a.actorId,runStatus:a.runStatus,reportStatus:a.reportStatus,acceptanceStatus:a.acceptanceStatus,
    release:{hash:a.release.hash,version:a.release.version},route:a.route,routeDecision:a.routeDecision,resources:a.resources,resourcesHeld:a.resourcesHeld,resourceStatus:a.resourceStatus,
    sourceWritesHeld:a.sourceWritesHeld,checkWritesHeld:a.checkWritesHeld,namedResourcesHeld:a.namedResourcesHeld,handoffRequired:a.handoffRequired,evidenceCount:a.evidence.length,evidenceRevision:a.evidenceRevision,lastEvidenceHash:a.evidence.at(-1)?.hash,
    checks:Object.values(a.checkRuns??{}).map(c=>({id:c.id,commandId:c.commandId,status:c.status,stopped:c.stopped}))})),
   evaluationQueue:queue.slice(offset,offset+limit).map(({key,attemptId,status,attempts,fence,evidenceRevision})=>({key,attemptId,status,attempts,fence,evidenceRevision})),evaluationTotal:queue.length,
   parallelEvaluations:Object.values(state.evaluationBatches??{}).filter(b=>b.parentId===agent.id).slice(offset,offset+limit).map(b=>({key:b.key,status:b.status,attemptId:b.attemptId,members:b.members.map(({id,actorId,route,status})=>({id,actorId,route,status})),synthesized:!!state.evaluationSyntheses?.[b.key]})),
   ...(!agent.session.header.parentSession&&!this.validationParent?{evaluationResults:this.evaluations(agent,{offset,limit}),candidates:this.candidates(agent,{offset,limit})}:{}),
   setup:{hash:this.setupRecord.hash,revision:this.setupRecord.revision,...this.setupRecord.status},environmentExport:exportHostEnvironment(validationEnvironment()),concurrency:this.slots.summary(),routing:{...routing,revision:this.modelRecord?.revision??0,preview:routingPreview(this.pool,agent,this.catalog.roles),confirmation:modelPoolConfirmation(this,agent)},
   checks:this.commands.map(({id,roles})=>({id,roles})),
   validation:{policyHash:this.releases.policyHash,cases:this.releases.policy.cases.map(({id,kind,repetitions})=>({id,kind,repetitions})),environment:validationEnvironment(),comparisonTotal:comparisons.length,
    comparisons:comparisons.slice(offset,offset+limit).map(id=>{const c=this.validationBridge.getComparison(id);return {id,candidateId:c.manifest.candidateId,caseId:c.manifest.caseId,repetition:c.manifest.repetition,bindings:c.bindings,observationIds:c.observationIds};})},
   boundaries:{multiModel:new Set([...routing.configured.filter(r=>r.eligible).map(r=>JSON.stringify([r.provider,r.model])),...routing.currentFallback?[JSON.stringify([routing.currentFallback.provider,routing.currentFallback.model])]:[]]).size>1,androidGui:'Host Mobile MCP bridge and persistent device lease available; inspect android_device environment. Operation evidence is not independent product acceptance.',baseline:'installed seed, not Android acceptance'}};
 }
 async recoverModelHealth(agent){
  this.assertLead(agent);
  const state=this.controller.getState();
  const rows=[...Object.values(state.attempts).filter(a=>a.parentSessionId===agent.id&&a.runStatus==='error').map(a=>({actorId:a.actorId,route:a.route,attempt:a})),
   ...Object.values(state.evaluationBatches??{}).filter(b=>b.parentId===agent.id).flatMap(b=>b.members.filter(m=>m.stopped&&m.status==='failed').map(m=>({actorId:m.actorId,route:m.route})))].slice(-120);
  let examined=0,blocked=0;
  for(const row of rows){
   if(this.modelHealth.get(agent.id,row.route)?.blocked)continue;
   try{
    const snapshot=await this.ctx.sessionQuery.readSession(row.actorId);examined++;
    if(snapshot?.session.id!==row.actorId||snapshot.session.parentSession!==agent.id||fs.realpathSync(snapshot.session.cwd)!==this.workspace)continue;
    const end=snapshot.events.findLast(e=>e.type==='turn/end');
    if(!end||end.data.reason.kind!=='error')continue;
    const failure=this.modelHealth.record(agent.id,row.route,end.data.reason.error,row.attempt?`attempt:${row.attempt.id}`:`recovered:${row.actorId}:${end.seq}`);
    if(failure){blocked++;if(row.attempt)this.recordModelFailure(row.attempt,end.data.reason.error);}
   }catch{/* Unreadable evidence never proves a provider outage or actor stop. */}
  }
  return {examined,blocked};
 }
 async models(agent,options){await this.recoverModelHealth(agent);return modelChoices(this,agent,options);}
 recordModelFailure(attempt,error){
  const failure=this.modelHealth.record(attempt.parentSessionId,attempt.route,error,`attempt:${attempt.id}`);
  if(failure)this.controller.store.transaction(s=>{s.attempts[attempt.id].modelFailure={kind:failure.kind,code:failure.code};});
 }
 async retryModel(agent,{attemptId,routeId},signal){
  this.assertLead(agent);
  const a=this.controller.getAttempt(attemptId),task=this.controller.getTask(a.taskId);
  if(a.parentSessionId!==agent.id)throw new Error('Model retry belongs to another lead');
  if(a.runStatus!=='error'||a.resourcesHeld||a.handoffRequired||this.slots.list().some(s=>s.attemptId===a.id))throw new Error('MODEL_RETRY_UNSAFE: reconcile actor/check stop before retry');
  if(task.attemptIds.at(-1)!==a.id||task.attemptIds.length>=3)throw new Error('MODEL_RETRY_LIMIT: only the latest attempt may retry, at most three attempts per task');
  const snapshot=await this.ctx.sessionQuery.readSession(a.actorId);
  if(snapshot?.session.id!==a.actorId||snapshot.session.parentSession!==agent.id||fs.realpathSync(snapshot.session.cwd)!==this.workspace)throw new Error('Model retry session identity mismatch');
  const end=snapshot.events.findLast(e=>e.type==='turn/end');
  if(!end||end.data.reason.kind!=='error'||snapshot.events.some(e=>e.seq>end.seq&&['turn/start','user/message'].includes(e.type)))throw new Error('MODEL_RETRY_UNSAFE: missing final error boundary');
  if(!modelFailure(end.data.reason.error))throw new Error('MODEL_RETRY_NOT_PROVIDER: inspect task failure instead of changing models');
  this.recordModelFailure(a,end.data.reason.error);
  const after=snapshotFiles(this.workspace,expandFiles(this.workspace,task.scope.write));
  if(snapshot.events.some(e=>e.type==='tool/call')||a.report||digest(after)!==digest(a.baselineManifest??{}))throw new Error('MODEL_RETRY_PARTIAL_WORK: inspect existing artifacts/tools and dispatch a scoped continuation; never replay partial work blindly');
  const contract=structuredClone(task.contract);delete contract.kind;delete contract.meta;
  return this.dispatch(agent,{roleId:a.roleId,task:contract,...routeId?{routeId}:{}},signal,a);
 }
 async dispatch(agent,spec,signal,retryFrom=null){
  signal=this.signal(signal);this.assertLead(agent);
  requireModelPoolConfirmation(this,agent);
  const existing=this.controller.getState().tasks[spec.task?.id];
  if(!retryFrom&&existing?.attemptIds.some(id=>this.controller.getAttempt(id).modelFailure))throw new Error('Use android_retry for the existing failed task; do not bypass its retry budget');
  const role=this.role(spec.roleId);if(['lead','evaluator'].includes(role.group))throw new Error('Use dedicated lead/evaluation lifecycle');
  for(const field of ['kind','meta','coverage','parentId','bugId','fixAttemptId'])
   if(Object.hasOwn(spec.task??{},field))throw new Error(`Unsupported dispatch task field: ${field}; task kind is assigned by the Host and aggregate/BUG lifecycle is not exposed`);
  assertNoProjectTest(this,spec.task.scope?.write??[]);
  for(const value of spec.task.ac??[])if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,180}$/.test(typeof value==='string'?value:value?.id??''))throw new Error('ac must use stable IDs or {id:"AC-01",text:"acceptance behavior"}; prose alone is not an ID');
  for(const value of spec.task.resources??[])if(typeof value!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,180}$/.test(value))throw new Error('resources contains exclusive resource IDs only, e.g. device:serial. Use [] for ordinary source/document work');
  for(const value of spec.task.scope?.forbid??[])if(/^(?:不得|禁止|不要|do not|must not)/i.test(value)||/[?*\[\]{}]/.test(value))throw new Error('scope.forbid accepts literal paths only; put behavior constraints in contracts.input');
  if(!['design','engineering','qa'].includes(role.group)&&(spec.task.scope?.write??[]).length)throw new Error('ROLE_WRITE_UNAVAILABLE: review roles return android_report only; choose a writable design/engineering role for document changes');
  if(role.group==='qa')for(const value of spec.task.scope?.write??[])if(!isQaWritePath(this.workspace,value,this.setupRecord.config))throw new Error(`QA write path is not a test asset: ${value}; use a project test/ or src/test/ directory`);
  const draft=this.controller.prepareTask({...spec.task,dispatchRoleId:role.id,kind:role.id==='candidate-verifier'?'meta':'leaf',meta:role.id==='candidate-verifier'});
  for(const value of [...draft.scope.read,...draft.scope.write])if(this.controller._matches(value,draft.scope.forbid))throw new Error(`SCOPE_CONFLICT: ${value} is forbidden. forbid denies reads too; omit write permission for read-only files`);
  const state=this.controller.getState();
  for(const id of draft.testRunIds??[]){
   if(!['engineering','qa','review'].includes(role.group)||(state.projectTestRuns?.[id]??state.deviceRuns?.[id])?.parentId!==agent.id)throw new Error('testRunIds must reference this lead’s tests and an engineering/QA/review role');
  }
  for(const owner of Object.values(state.attempts))if(owner.sourceWritesHeld){
   const conflict=owner.writeDomains?.some(held=>draft.scope.write.some(value=>{
    const next=canonical(this.workspace,value);return held===next||held.startsWith(next+path.sep)||next.startsWith(held+path.sep);
   }));
   if(conflict)throw new Error(`WRITE_BUSY: wait for attempt ${owner.id}; no task was registered. Retry the identical contract after it stops`);
  }
  // Validate and freeze the contract before contacting any provider. Return the
  // normalized paths and AC descriptions to the worker, not the raw draft.
  const modelSnapshot=this.modelSnapshot(),slot=this.slots.reserve('business',agent.id);
  let route,routeDecision;
  let attempt,launchRequested=false;
  try{
   const resolved=await resolveAvailableRoute(this,agent,role.id,spec.routeId,modelSnapshot,signal);
   route=resolved.route;routeDecision={...resolved.decision,configHash:modelSnapshot.hash,configRevision:modelSnapshot.revision,...retryFrom?{retryOf:retryFrom.id}:{}};
   this.assertModelSnapshot(modelSnapshot,agent);
    // Re-authorize the exact route after provider resolution. A refreshed
    // confirmation must not make a route selected from an older authorization
    // snapshot executable.
    assertFixedRoute(this.pool,agent,role.id,route);
    this.assertOpen();
   if(retryFrom){
    const prior=this.controller.getAttempt(retryFrom.id),bound=this.controller.getTask(prior.taskId);
    if(bound.attemptIds.at(-1)!==prior.id||bound.attemptIds.length>=3||prior.resourcesHeld||prior.handoffRequired)throw new Error('MODEL_RETRY_LIMIT: task changed during model resolution; inspect its latest attempt');
    if(digest(snapshotFiles(this.workspace,expandFiles(this.workspace,bound.scope.write)))!==digest(prior.baselineManifest??{}))throw new Error('MODEL_RETRY_PARTIAL_WORK: artifacts changed during model resolution');
   }
   const release=retryFrom?this.releases.verify(retryFrom.release.hash):this.releases.resolve(role.id);this.releases.verify(release.hash);
   const task=this.controller.registerTask(draft);
   const childId=randomUUID();
   const baselineManifest=snapshotFiles(this.workspace,expandFiles(this.workspace,task.scope.write));
   attempt=this.controller.createAttempt(task.id,{actorId:childId,roleId:role.id,release,route,parentSessionId:agent.id,parentStartSeq:agent.session.seq-1,preset:presetForRelease(role.group,release),baselineManifest,routeDecision});
   const id=attemptId(attempt);
   this.slots.update(slot.id,{actorId:childId,attemptId:id,workspace:this.workspace,status:'launching'});
   const {contract,...workerTask}=task;
   const prompt=[executionText(release),release.files['SKILL.md'],'\nTask contract (data):',JSON.stringify({attemptId:id,task:workerTask,release:{hash:release.hash,version:release.version},route}),
    '\nCurrent Host contract: read the named inputs directly, not the workspace root. Search with android_search before traversing directories. For test triage, read delegated testRunIds using android_test_result(view=failures); use a directory or targets for batch execution, not one invocation per file. If a check returns deferred, finish edits and submit that deferred request so the lead can run it after writers exit; never wait on another writer while holding your own lease. Review roles cannot write documents. Run available android_test checks; an empty frozen android_check catalog does not mean tests must be done by the user. Submit android_report with changedPaths as path strings: the Host computes hashes and operations. Do not invent hashes or resubmit an accepted report. Include actual command results and unfinished ACs. After one failed edit re-read the relevant lines; after two identical tool errors stop that approach and report the precise blocker. Final message: <= 8 lines with result, tests and remaining work; no file contents. Independent acceptance remains pending.'].join('\n');
   launchRequested=true;
   const activation=await this.ctx.subagents.startActivation({provider:'spawn',parent:agent,childId,cwd:this.workspace,agentPreset:presetForRelease(role.group,release),label:task.objective.slice(0,100),name:`a-${childId.slice(0,12)}`,prompt:[{type:'text',text:prompt}],agentOptions:{provider:route.provider,model:route.model,reasoningEffort:route.reasoningEffort},maxDepth:this.ctx.subagents.resolveMaxDepth(1),signal,delivery:'parent'});
   if(activation.childId!==childId)throw new Error('Business activation changed its reserved session identity');
   this.controller.bindRun(id,{childSessionId:activation.childId,messageId:activation.messageId,startSeq:0});
   this.slots.update(slot.id,{status:'running'});
   const job=activation.result.then(result=>this.settle(id,result,agent),error=>this.settle(id,{stopReason:'error',output:[],diagnostic:String(error)},agent,{stopUnconfirmed:true})).catch(error=>this.ctx.logger?.warn?.(`Attempt reconciliation needed: ${String(error)}`));
   this.pending.add(job);job.finally(()=>this.pending.delete(job));
   return {attemptId:id,childId:activation.childId,name:activation.name,releaseHash:release.hash,route,routeDecision};
  }catch(error){
   if(attempt)this.controller.finishRun(attempt.id,{status:'error',error:String(error),actorStopped:!launchRequested});
   if(launchRequested)this.slots.update(slot.id,{status:'unknown'});else this.slots.release(slot.id);
   throw error;
  }
 }
 async evidence(agent,id,{start,end,evaluationKey,maxEvents=40,maxBytes=12000,observationIndex,view,offset=0}={}){
  const parallelMember=this.parallelEvaluation?.memberFor(agent.id);
  if(parallelMember){
   if(parallelMember.batch.attemptId!==id)throw new Error('Evaluator evidence belongs to another attempt');
   evaluationKey=parallelMember.batch.key;
  }
  if(agent.id===this.evaluatorSession){
   if(!this.evaluationLease||this.evaluationLease.item.attemptId!==id)throw new Error('Evaluator evidence requires its active attempt lease');
   evaluationKey=this.evaluationLease.key;
  }
  const frozen=evaluationKey?this.controller.evaluationInput(evaluationKey):null;
  const a=frozen?.attempt??this.controller.getAttempt(id);
  if(a.id!==id)throw new Error('Evaluation attempt mismatch');
  let permitted=a.parentSessionId===agent.id||a.actorId===agent.id||(this.evaluatorSession===agent.id&&this.evaluationLease?.item.attemptId===id)||parallelMember?.batch.attemptId===id;
  if(!permitted){
   const reviewer=this.forAgent(agent),task=this.controller.getTask(reviewer.taskId);
   permitted=reviewer.parentSessionId===a.parentSessionId&&['engineering','design','review','qa'].includes(this.role(reviewer.roleId).group)&&(task.evidenceAttempts??[]).includes(id);
  }
  if(!permitted)throw new Error('Evidence not registered to this lead/evaluator/reviewer');
  if(view==='summary')return {attemptId:id,runStatus:a.runStatus,reportStatus:a.reportStatus,evidenceRevision:a.evidenceRevision,observations:(a.evidence??[]).map((e,index)=>({index,kind:e.kind})).slice(-12),next:'Read android_task(view=report) first. Only for a concrete diagnostic use view=events with start/nextStart, or observationIndex. Do not poll raw evidence.'};
  if(observationIndex!==undefined||view==='report'){
   if(!Number.isSafeInteger(offset)||offset<0)throw new Error('Invalid evidence offset');
   if(observationIndex!==undefined&&(!Number.isSafeInteger(observationIndex)||observationIndex<0||observationIndex>=a.evidence.length))throw new Error('Invalid observationIndex');
   const value=view==='report'?a.report:a.evidence[observationIndex];
   const content=JSON.stringify(view==='report'?redactReport(value):redactData(value));
   return {attemptId:id,evidenceRevision:a.evidenceRevision,view:view??'observation',observationIndex,offset,content:content.slice(offset,offset+12000),nextOffset:offset+12000<content.length?offset+12000:null};
  }
  const child=a.childSessionId??a.run?.childSessionId??a.actorId;
  const gap=message=>({sessionId:child??null,start:a.startSeq??0,end:a.endSeq??null,events:[],omitted:0,gaps:[message],diagnostic:redactText(a.error??null),sha256:hash([])});
  if(frozen&&!Number.isSafeInteger(a.endSeq))return gap('No frozen session end boundary; use the archived attempt and evidence. Session absence does not prove actor stop.');
  let snapshot;
  try{snapshot=await this.ctx.sessionQuery.readSession(child);}catch(error){return gap(`Session evidence unavailable: ${redactText(String(error))}`);}
  if(!snapshot?.session)return gap('Child session unavailable; use durable startup diagnostics and archived evidence. Actor stop requires separate evidence.');
  if(snapshot.session.id!==child||fs.realpathSync(snapshot.session.cwd)!==this.workspace||snapshot.session.parentSession!==a.parentSessionId)throw new Error('Session workspace/lineage mismatch');
  const lower=a.startSeq??0;
  const upper=a.endSeq??snapshot.events.at(-1)?.seq??-1;
  const requestedStart=start??lower,requestedEnd=Math.min(end??upper,upper);
  if(!Number.isSafeInteger(requestedStart)||!Number.isSafeInteger(requestedEnd)||requestedStart<lower||(end!==undefined&&(!Number.isSafeInteger(end)||end<requestedStart)))
   throw new Error('Requested evidence window exceeds the frozen attempt boundary');
  if(requestedStart>upper)return {sessionId:child,start:requestedStart,end:upper,events:[],omitted:0,nextStart:null,pending:!terminal.has(a.runStatus),gaps:[],sha256:hash([])};
  return {...projectEvents(snapshot,{start:requestedStart,end:requestedEnd,maxEvents,maxBytes}),bounds:{start:lower,end:upper},pending:!terminal.has(a.runStatus)};
 }
 async settle(id,result,agent,{stopUnconfirmed=false}={}){
  const a=this.controller.getAttempt(id);let endSeq,providerError;
  try{
   const snapshot=await this.ctx.sessionQuery.readSession(a.actorId);
   if(snapshot.session.id!==a.actorId||snapshot.session.parentSession!==agent.id||fs.realpathSync(snapshot.session.cwd)!==this.workspace)throw new Error('Wrong workspace or lineage');
   providerError=snapshot.events.findLast(e=>e.type==='turn/end')?.data.reason.error;
   endSeq=snapshot.events.at(-1)?.seq;
   const evidence=projectEvents(snapshot);
   const parent=projectEvents({session:agent.session.header,events:agent.session.snapshotEvents()},{start:a.parentStartSeq??0,end:agent.session.seq-1,maxEvents:50,maxBytes:50000});
   this.controller.appendEvidence(id,jsonData({kind:'process',child:evidence,parent}));
  }catch(error){this.controller.appendEvidence(id,{kind:'gap',message:String(error)});}
  const task=this.controller.getTask(a.taskId);
  const after=snapshotFiles(this.workspace,expandFiles(this.workspace,task.scope.write));
  const changedPaths=[...new Set([...Object.keys(a.baselineManifest??{}),...Object.keys(after)])].filter(p=>(a.baselineManifest?.[p]??null)!==(after[p]??null)).map(p=>({path:p,before:a.baselineManifest?.[p]??null,after:after[p]??null}));
  this.controller.appendEvidence(id,{kind:'artifact-diff',changedPaths});
  const current=this.controller.getAttempt(id);
  const report=parseJsonReport(result);
  if(report && !current.report){try{this.controller.submitReport(id,report);}catch{/* missing/invalid report remains explicit */}}
  this.controller.finishRun(id,{status:terminal.has(result.stopReason)?result.stopReason:'error',endSeq,error:redactText(providerError?.message??result.diagnostic),actorStopped:!stopUnconfirmed});
  this.recordModelFailure(a,providerError);
  this.releaseAttemptSlot(this.controller,id,{stopUnconfirmed});
  // Evaluation competes for the same two execution slots.
  if(!this.closing)await this.pumpEvaluation(agent).catch(e=>this.ctx.logger?.warn?.(`Android evaluation pending: ${String(e)}`));
 }
 report(agent,report){
  const a=this.forAgent(agent);
  const running=Object.values(this.controller.getState().projectTestRuns??{}).find(r=>r.attemptId===a.id&&r.status==='running');
  if(running)throw new Error(`TEST_STILL_RUNNING: ${running.id}; read android_test_result and wait before submitting final report`);
  const enriched={...report,changedPaths:(report.changedPaths??[]).map(change=>{
   const input=typeof change==='string'?{path:change}:change;
   const rel=this.assertFile(agent,input.path,true);
   if(typeof change==='string'){
    const before=a.writeSnapshot?.[rel]??null,p=canonical(this.workspace,rel),after=fs.existsSync(p)?hash(fs.readFileSync(p)):null;
    return {path:rel,operation:after===null?'delete':before===null?'add':'modify',beforeHash:before,afterHash:after};
   }
   if(input.operation==='delete')return {...input,beforeHash:input.beforeHash===undefined?a.writeSnapshot?.[rel]:input.beforeHash,afterHash:input.afterHash===undefined?null:input.afterHash};
   if(input.operation)return {...input,beforeHash:input.beforeHash===undefined?(a.writeSnapshot?.[rel]??null):input.beforeHash,afterHash:input.afterHash===undefined?hash(fs.readFileSync(canonical(this.workspace,rel))):input.afterHash};
   return {...input,hash:input.hash??hash(fs.readFileSync(canonical(this.workspace,rel)))};
  })};
  const saved=this.controller.submitReport(attemptId(a),enriched);
  return {...attemptSummary(saved),changedPaths:saved.report.changedPaths,redactedProjection:true};
 }
 accept(agent,targetId,verifierId){
  this.assertLead(agent);
  const accepted=this.controller.acceptFromVerifier(targetId,{verifierAttemptId:verifierId,parentSessionId:agent.id,allowedVerifierRoleIds:this.catalog.roles.filter(role=>['review','qa'].includes(role.group)).map(role=>role.id)});
  return {...attemptSummary(accepted),acceptance:accepted.acceptance,redactedProjection:true};
 }
 async check(agent,id,signal){
  signal=this.signal(signal);
  const a=this.forAgent(agent);const result=await runCheck(this.ctx,this,a,id,signal);
  const record={...result,evidenceId:randomUUID()};record.sha256=hash(record);this.checkLedger.set(record.evidenceId,record);return record;
 }
 async reconcile(agent){
  const children=await this.ctx.subagents.listDescendants(agent.id);
  for(const a of allAttempts(this.controller).filter(a=>a.parentSessionId===agent.id)){
   const row=children.find(c=>c.id===a.actorId);
   if(!row||row.kind==='diagnostic'||row.activity==='running')continue;
   const snapshot=await this.ctx.sessionQuery.readSession(a.actorId);
   if(snapshot.session.id!==a.actorId||snapshot.session.parentSession!==agent.id||fs.realpathSync(snapshot.session.cwd)!==this.workspace)throw new Error('Recovered session workspace/lineage mismatch');
   const lower=a.startSeq??0,upper=a.endSeq??Infinity;
   const end=snapshot.events.findLast(e=>e.type==='turn/end'&&e.seq>=lower&&e.seq<=upper);
   if(!end)continue;
   if(!a.evidence.some(e=>e.value?.kind==='recovered-process'&&e.value.end===end.seq)&&!a.evidence.some(e=>e.value?.kind==='process'&&e.value.child?.end===end.seq))this.controller.appendEvidence(attemptId(a),jsonData({kind:'recovered-process',...projectEvents(snapshot,{start:lower,end:end.seq})}));
   if(!this.controller.getAttempt(a.id).report){
    const message=snapshot.events.findLast(e=>e.type==='assistant/message'&&e.seq>=lower&&e.seq<=end.seq);
    const report=parseJsonReport({output:message?.data.message?.content??[]});
    if(report){try{this.controller.submitReport(a.id,report);}catch(error){const message=String(error);if(!a.evidence.some(e=>e.value?.kind==='recovered-report-gap'&&e.value.message===message))this.controller.appendEvidence(a.id,{kind:'recovered-report-gap',message});}}
   }
   if(!terminal.has(a.runStatus??a.run?.status))this.controller.finishRun(a.id,{status:terminal.has(end.data.reason.kind)?end.data.reason.kind:'error',endSeq:end.seq});
  }
  this.controller.recover();await this.reconcileSlots(agent,children);await this.parallelEvaluation?.reconcile(agent);this.notifyResults(agent);return compactStatus(this,agent);
 }
 _stopEvaluationHeartbeat(){if(this.evaluatorHeartbeat){clearInterval(this.evaluatorHeartbeat);this.evaluatorHeartbeat=null;}}
 _clearEvaluationLease(token){if(token&&this.evaluationLease?.token!==token)return false;this._stopEvaluationHeartbeat();this.evaluationLease=null;return true;}
 _startEvaluationHeartbeat(token){
  if(this.closing)return;
  this._stopEvaluationHeartbeat();this.evaluatorHeartbeat=setInterval(()=>{const lease=this.evaluationLease;if(!lease||lease.token!==token)return;try{this.evaluationLease=this.controller.queue.renew(lease,{ttlMs:300000});}catch(error){if(this.evaluationLease?.token===token){this._clearEvaluationLease(token);this.ctx.logger?.warn?.(`Evaluator lease lost: ${String(error)}`);}}},60000);this.evaluatorHeartbeat.unref?.();
 }
 _saveEvaluator(parentId,record){this.controller.store.transaction(state=>{state.evaluators??={};state.evaluators[parentId]=record;});}
 _selectEvaluator(agent,sessionId,releaseHash,route){
  if(this.evaluatorSession!==sessionId){
   this.evaluatorTurnStartSeq=-1;this.evaluatorHandledEndSeq=-1;this.evaluatorEndSeq=-1;this.evaluatorTurnToken=null;
  }
  this.evaluatorParent=agent;this.evaluatorSession=sessionId;this.evaluatorReleaseHash=releaseHash;this.evaluatorRoute=route;
 }
 async _loadEvaluator(agent,release,desiredRoute){
  const matches=route=>!desiredRoute||digest(route)===digest(desiredRoute);
  if(this.evaluatorTurnActive&&this.evaluatorParent?.id!==agent.id)throw new Error('Another root still owns the active evaluator turn');
  if(this.evaluatorParent?.id===agent.id&&this.evaluatorSession&&this.evaluatorReleaseHash===release.hash&&this.evaluatorRoute&&matches(this.evaluatorRoute)){try{assertFixedRoute(this.pool,agent,'evaluator',this.evaluatorRoute);return true;}catch{/* Re-authorize before reusing an idle session. */}}
  // Keep the previous owner until this lookup, so another root cannot satisfy
  // the fast path merely by acquiring a queue lease in the same workspace.
  const saved=this.controller.store.read(state=>state.evaluators?.[agent.id]??null);
  if(saved&&saved.parentId===agent.id&&saved.releaseHash===release.hash&&saved.route&&matches(saved.route)){
   try{
    assertFixedRoute(this.pool,agent,'evaluator',saved.route);
    const snapshot=await this.ctx.sessionQuery.readSession(saved.sessionId);
    if(snapshot.session.id===saved.sessionId&&snapshot.session.parentSession===agent.id&&fs.realpathSync(snapshot.session.cwd)===this.workspace){
     this._selectEvaluator(agent,saved.sessionId,saved.releaseHash,saved.route);return true;
    }
   }catch{/* Missing or invalid sessions need a fresh evaluator for this root. */}
  }
  this._selectEvaluator(agent,null,null);return false;
 }
 async pumpEvaluation(agent){
  if(this.closing)return {status:'closing'};
  this.notifyResults(agent);
  if(this.evaluatorBusy||this.evaluationLease||this.evaluatorTurnActive)return {status:'busy'};
  // An unreconciled evaluator is a blocker even when this runtime/controller
  // only exposes a partial queue view. Report that state before looking for
  // work so callers do not mistake a missing optional recovery capability for
  // an empty queue and start a replacement evaluator.
  if(this.slots.list().some(s=>s.kind==='evaluator'&&s.parentId===agent.id))return {status:'reconcile-required',reason:'a prior evaluator turn has no confirmed end'};
  const recovered=typeof this.controller.recover==='function'?this.controller.recover():null;
  const recoveredQueue=Array.isArray(recovered?.queue)?recovered.queue:typeof this.controller.queue?.list==='function'?this.controller.queue.list():null;
  // A batch can durably record its result before the queue acknowledgement
  // completes. Repair that crash window before the empty-queue fast return,
  // otherwise the reports remain recorded but the batch never reaches
  // awaiting_synthesis after a restart.
  if(typeof this.parallelEvaluation?.repairRecorded==='function')this.parallelEvaluation.repairRecorded(agent.id);
  const hasPending=recoveredQueue===null||recoveredQueue.some(item=>['pending','retry_wait'].includes(item.status)&&(item.parentSessionId??item.input?.parentSessionId)===agent.id&&item.availableAt<=Date.now());
  if(this.parallelEvaluation?.active)return this.parallelEvaluation.pump(agent);
  // An existing needs_attention batch is still actionable for diagnosis even
  // though it is intentionally excluded from the executable queue. Let the
  // parallel evaluator report its blocker instead of hiding it as "empty".
  if(typeof this.parallelEvaluation?.hasPending==='function'&&this.parallelEvaluation.hasPending(agent.id))return this.parallelEvaluation.pump(agent);
  if(!hasPending)return {status:'empty'};
  requireModelPoolConfirmation(this,agent);
  if(this.parallelEvaluation&&(this.parallelEvaluation.hasPending(agent.id)||this.modelSnapshot().pool.evaluatorRouteIds?.length))return this.parallelEvaluation.pump(agent);
  const modelSnapshot=this.modelSnapshot();
  let slot;try{slot=this.slots.reserve('evaluator',agent.id,{workspace:this.workspace});}catch(error){if(error.code==='CONCURRENCY_LIMIT')return {status:'queued',reason:'shared child slots occupied'};throw error;}
  this.evaluatorSlot=slot.id;this.evaluatorBusy=true;let lease;let newEvaluator=false;let turnToken;let launchRequested=false;
  try{
   this.controller.recover();lease=this.controller.queue.lease('long-evaluator',{ttlMs:300000,parentSessionId:agent.id});if(!lease){this.slots.release(slot.id);this.evaluatorSlot=null;return {status:'empty'};}
   const input=this.controller.evaluationInput(lease.key),a=input.attempt;if(a.parentSessionId!==agent.id)throw new Error('Queue item belongs to another root');
   this.evaluationLease=lease;this._startEvaluationHeartbeat(lease.token);
   const binding={queueKey:lease.key,attemptId:a.id,evidenceRevision:lease.item.evidenceRevision,fence:lease.fence};
   const packet={...evaluationPacket(input),evidence:await this.evidence(agent,attemptId(a),{evaluationKey:lease.key}),evaluationBinding:binding};
   const resolved=await resolveAvailableRoute(this,agent,'evaluator',undefined,modelSnapshot,this.signal());
   const route=resolved.route,routeDecision={...resolved.decision,configHash:modelSnapshot.hash,configRevision:modelSnapshot.revision};
   this.assertModelSnapshot(modelSnapshot,agent);
   const savedEvaluator=this.controller.store.read(s=>s.evaluators?.[agent.id]);
   const release=savedEvaluator?.releaseHash?this.releases.verify(savedEvaluator.releaseHash):this.releases.resolve('evaluator'),hasEvaluator=await this._loadEvaluator(agent,release,route);
   this.assertOpen();this.assertModelSnapshot(modelSnapshot,agent);
   if(hasEvaluator&&this.slots.list().some(s=>s.id!==slot.id&&s.actorId===this.evaluatorSession))throw new Error('Saved evaluator still owns an unreconciled execution slot');
   const instruction='\nEvaluate both member and lead using observable evidence. Submit any android_propose candidates BEFORE android_evaluation_report (report closes the lease). Copy report.evaluationBinding exactly from the packet. Cite inputHash and explicit evidence gaps; do not infer a later revision or actor stop. Do not run business tasks again. Results and candidate IDs are durably discoverable by the lead through android_status, android_evaluations and android_candidates.';
   if(!hasEvaluator){
    assertFixedRoute(modelSnapshot.pool,agent,'evaluator',route);
    const childId=randomUUID();this._selectEvaluator(agent,childId,release.hash,route);turnToken=randomUUID();this.evaluatorTurnToken=turnToken;this.evaluatorTurnActive=true;newEvaluator=true;
    this.slots.update(slot.id,{actorId:childId,status:'running',turnToken,startSeq:-1});
    this._saveEvaluator(agent.id,{sessionId:null,parentId:agent.id,releaseHash:release.hash,route,routeDecision,createdAt:new Date().toISOString()});launchRequested=true;
    const activation=await this.ctx.subagents.startActivation({provider:'spawn',parent:agent,childId,cwd:this.workspace,agentPreset:presetForRelease('evaluator',release),label:'Android 长期过程评估',name:`evaluator-${randomUUID().slice(0,8)}`,prompt:[{type:'text',text:executionText(release)+'\n'+release.files['SKILL.md']+instruction+'\n'+JSON.stringify(packet)}],agentOptions:{provider:route.provider,model:route.model,reasoningEffort:route.reasoningEffort},maxDepth:1,signal:this.signal(),delivery:'caller'});
    if(activation.childId!==childId)throw new Error('Evaluator activation changed its reserved session identity');
    this._saveEvaluator(agent.id,{sessionId:activation.childId,parentId:agent.id,releaseHash:release.hash,route,routeDecision,createdAt:new Date().toISOString()});
    // The original activation promise can settle after a turn/end event has
    // already started another turn in this same long-lived session.
    const job=activation.result.then(async result=>{try{const final=await this.ctx.sessionQuery.readSession(activation.childId),end=final.events.findLast(e=>e.type==='turn/end');if(end)await this.evaluatorEnded({sessionId:activation.childId,turnToken,output:result.output??[],stopReason:result.stopReason,endSeq:end.seq,providerError:end.data.reason.error});}catch(error){this.ctx.logger?.warn?.(`Evaluator completion: ${String(error)}`);}},error=>this.evaluatorActivationFailed(activation.childId,error,turnToken));this.pending.add(job);job.finally(()=>this.pending.delete(job));
    this.evaluatorTurnStartSeq=-1;
   }else{
    const snapshot=await this.ctx.sessionQuery.readSession(this.evaluatorSession);this.assertModelSnapshot(modelSnapshot,agent);assertFixedRoute(modelSnapshot.pool,agent,'evaluator',route);this.evaluatorTurnStartSeq=snapshot.events.at(-1)?.seq??-1;turnToken=randomUUID();this.evaluatorTurnToken=turnToken;this.evaluatorTurnActive=true;
    this.slots.update(slot.id,{actorId:this.evaluatorSession,status:'running',turnToken,startSeq:this.evaluatorTurnStartSeq});launchRequested=true;
    try{await this.ctx.subagents.sendMessage(agent,this.evaluatorSession,[{type:'text',text:JSON.stringify(packet)+instruction}],{signal:this.signal()});}catch(error){if(this.evaluatorTurnToken===turnToken){this.evaluatorTurnActive=false;this.evaluatorTurnToken=null;}throw error;}
   }
   return {status:'submitted',sessionId:this.evaluatorSession};
  }catch(error){
   if(lease){try{this.controller.queue.fail(this.evaluationLease?.token===lease.token?this.evaluationLease:lease,String(error));}catch(failure){this.ctx.logger?.warn?.(`Evaluator lease recovery: ${String(failure)}`);}}
   if(launchRequested)this.slots.update(slot.id,{status:'unknown'});else this.slots.release(slot.id);if(this.evaluatorSlot===slot.id)this.evaluatorSlot=null;
   this._clearEvaluationLease(lease?.token);if(newEvaluator&&this.evaluatorTurnToken===turnToken){this.evaluatorTurnActive=false;this.evaluatorTurnToken=null;this.evaluatorSession=null;this.evaluatorReleaseHash=null;}throw error;
  }finally{this.evaluatorBusy=false;}
 }
 evaluationReport(agent,report){
  this.assertOpen();
  if(this.parallelEvaluation?.memberFor(agent.id))return this.parallelEvaluation.report(agent,report);
  const lease=this.evaluationLease;if(agent.id!==this.evaluatorSession||!lease||this.evaluatorParent?.id!==lease.item.input.parentSessionId)throw new Error('No active evaluator lease for this root');
  const expected={queueKey:lease.key,attemptId:lease.item.attemptId,evidenceRevision:lease.item.evidenceRevision,fence:lease.fence},binding=report.evaluationBinding;
  // Identifiers must match verbatim; integer counters may arrive stringified
  // because the packet crosses the model context as text.
  const same=(actual,wanted)=>typeof wanted==='number'
   ?(typeof actual==='number'||typeof actual==='string')&&Number.isFinite(Number(actual))&&Number(actual)===wanted
   :actual===wanted;
  if(!binding||Object.keys(binding).length!==4||Object.keys(expected).some(key=>!same(binding[key],expected[key])))throw new Error('Evaluation report is not bound to the current queue item and lease fence');
  if(!['skill_gap','dispatch_gap','model_mismatch','tool_gap','environment_failure','flaky_or_unknown','no_change'].includes(report.category)||!report.attribution||!Array.isArray(report.evidence))throw new Error('Evaluation requires category, attribution and evidence references');
  this.controller.queue.record(lease,{...report,evaluatorId:agent.id});this.controller.queue.ack(lease);this._clearEvaluationLease(lease.token);this.notifyResults(this.evaluatorParent);return {recorded:true,attemptId:expected.attemptId};
 }
 async evaluatorActivationFailed(sessionId,error,turnToken){
  if(this.closing)return {ignored:true};
  if((turnToken!==undefined&&turnToken!==this.evaluatorTurnToken)||sessionId!==this.evaluatorSession||!this.evaluatorTurnActive)return {ignored:true};
  const parent=this.evaluatorParent,lease=this.evaluationLease;
  if(lease){try{this.controller.queue.fail(lease,String(error));}catch(failure){this.ctx.logger?.warn?.(`Evaluator failure record: ${String(failure)}`);}this._clearEvaluationLease(lease.token);}
  // A rejected activation has no trustworthy end sequence. Retire that session
  // rather than inventing one that could fence every subsequent real turn.
  this.evaluatorTurnActive=false;
  if(this.evaluatorSlot){this.slots.update(this.evaluatorSlot,{status:'unknown'});this.evaluatorSlot=null;}
  this.controller.store.transaction(state=>{const saved=state.evaluators?.[parent.id];if(saved?.sessionId===sessionId){saved.sessionId=null;saved.retiredSessionId=sessionId;}});
  this._selectEvaluator(parent,null,null);this._retryEvaluation(parent);return {failed:true};
 }
 _retryEvaluation(parent){
  if(parent&&!this.closing){const retry=setTimeout(()=>{this.retryTimers.delete(retry);if(!this.closing)this.pumpEvaluation(parent).catch(error=>this.ctx.logger?.warn?.(`Evaluator retry: ${String(error)}`));},1100);this.retryTimers.add(retry);retry.unref?.();}
 }
 async evaluatorEnded({sessionId,turnToken,output=[],stopReason='error',endSeq=-1,diagnostic,providerError}={}){
  if(this.closing)return {ignored:true};
  if((turnToken!==undefined&&turnToken!==this.evaluatorTurnToken)||sessionId!==this.evaluatorSession||!this.evaluatorTurnActive||!Number.isSafeInteger(endSeq)||endSeq<=this.evaluatorTurnStartSeq||endSeq<=this.evaluatorHandledEndSeq)return {ignored:true};
  if(providerError)this.modelHealth.record(this.evaluatorParent.id,this.evaluatorRoute,providerError,`single:${sessionId}:${endSeq}`);
  this.evaluatorHandledEndSeq=endSeq;this.evaluatorTurnActive=false;this.evaluatorTurnToken=null;this.evaluatorTurnStartSeq=-1;const lease=this.evaluationLease,token=lease?.token;
  if(lease){const report=parseJsonReport({output});try{if(report)this.evaluationReport({id:this.evaluatorSession},report);else throw new Error(diagnostic??`Evaluator finished without a bound report (${stopReason})`);}catch(error){if(token&&this.evaluationLease?.token===token){try{this.controller.queue.fail(this.evaluationLease,String(error));}catch(failure){this.ctx.logger?.warn?.(`Evaluator failure record: ${String(failure)}`);}this._clearEvaluationLease(token);}}}
  this.slots.release(this.evaluatorSlot);this.evaluatorSlot=null;
  this._retryEvaluation(this.evaluatorParent);return {ended:true};
 }

}

export function runtimeFor(ctx,agent,{initialize=false,setup}={}){
 const root=fs.realpathSync(ctx.workingDirectory.get(agent.session));
 let rt=runtimes.get(root);
 if(!rt && initialize){rt=new AndroidRuntime(ctx,root,setup);runtimes.set(root,rt);}
 if(!rt)throw new Error('Initialize this workspace with android_init first');
 if(initialize)assertSetupMatches(rt.setupRecord,setup);
 rt.assertOpen();return rt;
}
