import { deviceOperation, mobileOperation, deviceResult, deviceImageAllowed } from './runtime/devices.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { runtimeFor, packageRoot } from './runtime/adapter.mjs';
import { canonical } from './runtime/evidence.mjs';
import { confirmModelPool } from './runtime/model-pool-confirmation.mjs';
import { taskSchema, reportSchema, candidateSchema } from './runtime/input-schemas.mjs';
import { compactStatus, taskDetail, waitForWork } from './runtime/context.mjs';
import { projectTests, runProjectTest, projectTestResult, projectTestControl } from './runtime/project-tests.mjs';
import { executionText } from './roles/baseline.mjs';
import { presetService } from './runtime/host-services.mjs';
import { runGit } from './runtime/git.mjs';
import { searchWorkspace } from './runtime/workspace-search.mjs';

export const name='fused-android-scope';
export const inject=['tools','fs','workingDirectory','subagents','llm','sessionQuery','systemPrompt','sandbox','userQuestions'];
const object=properties=>({type:'object',properties,additionalProperties:false});
const str=description=>({type:'string',description});
const json={type:'object',additionalProperties:true};
const required=(properties,fields)=>({...object(properties),required:fields});
const within=(parent,target)=>target===parent||target.startsWith(parent+path.sep);
export function hasNativeSkillFrontmatter(text){
 if(typeof text!=='string')return false;
 const match=/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
 if(!match||!text.slice(match[0].length).trim())return false;
 // Candidate metadata uses the generator's single-line scalar subset. Reject
 // ambiguous YAML, duplicate keys and non-string identities before publication.
 const fields=new Map();
 for(const line of match[1].split(/\r?\n/)){
  if(!line.trim()||line.trimStart().startsWith('#'))continue;
  const field=/^([a-z][a-z0-9-]*):[ \t]*(.*)$/.exec(line);
  if(!field||fields.has(field[1])||!['name','description','user-invocable'].includes(field[1]))return false;
  const [key,value]=field.slice(1);let parsed;
  if(key==='user-invocable'){
   if(!/^(?:true|false)$/.test(value))return false;
   parsed=value==='true';
  }else if(value.startsWith('"')){
   try{parsed=JSON.parse(value);}catch{return false;}
  }else if(value.startsWith("'")){
   if(!/^'(?:[^']|'')*'$/.test(value))return false;
   parsed=value.slice(1,-1).replace(/''/g,"'");
  }else{
   if(!value.trim()||/^[\[\]{}&*!|>@`%?#:-]/.test(value)||/[\r\n]|:\s|\s#/.test(value)||/^(?:null|true|false|yes|no|on|off|~|[-+]?\d.*)$/i.test(value))return false;
   parsed=value.trim();
  }
  if(key!=='user-invocable'&&(typeof parsed!=='string'||!parsed.trim()))return false;
  fields.set(key,parsed);
 }
 return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.get('name')??'')&&fields.get('name').length<=64&&fields.has('description');
}
function register(ctx,name,description,parameters,execute){
 // Tool results must be lossless JSON: drop undefined holes (e.g. optional
 // evidence-window fields) instead of failing the whole call at the host layer.
 const lossless=value=>{
  if(value===undefined)return {};
  if(!value||typeof value!=='object'||Array.isArray(value))return value;
  return JSON.parse(JSON.stringify(value));
 };
 ctx.effect(()=>ctx.tools.register({name,description,parameters,output:{schema:{type:'object',additionalProperties:true},render:(_args,result)=>[{type:'text',text:JSON.stringify(result)}]},async execute(args,exec){if(!exec.agent)throw new Error('Agent required');return lossless(await execute(args,exec));}}));
}
export function apply(ctx,config={}){
 const group=config.group;
 if(!['lead','design','engineering','qa','review','evaluator'].includes(group))throw new Error('Invalid Android scope group');
 let closing=false;
 ctx.effect(()=>()=>{closing=true;});
 const rt=agent=>{const runtime=runtimeFor(ctx,agent);if(closing||runtime.closing)throw new Error('Android runtime is closing');return runtime;};
 const leadRt=agent=>{const runtime=rt(agent);runtime.assertLead(agent);return runtime;};
 const writable=['design','engineering','qa'].includes(group);
 const fsTools=new Set(['read','read_image','glob','grep',...(writable?['write','edit']:[])]);
 const allowed=new Set([...fsTools,...(group==='lead'?['ask_user_question']:[])]);
 const add=(name,description,parameters,execute)=>{
  allowed.add(name);
  register(ctx,name,description,parameters,(args,exec)=>{
   if(closing)throw new Error('Android scope is closing');
   return execute(args,exec);
  });
 };
 const access=(agent,input,{write=false,recursive=false}={})=>{
  const root=fs.realpathSync(ctx.workingDirectory.get(agent.session));
  const target=canonical(root,input);
  if(!write&&!recursive&&target.startsWith(path.join(root,'.dsh/android-team/device-output')+path.sep)&&deviceImageAllowed(rt(agent),agent,target))return {root,target};
  if(write&&['.android-team.json','.android-models.json','.android-team.setup.lock'].some(file=>target===path.join(root,file)))throw new Error('Project control configuration is read-only to agents');
  const isRootLead=group==='lead'&&!agent.session.header.parentSession;
  const runtime=isRootLead?null:rt(agent);
  if(runtime)runtime.assertFile(agent,input,write);
  const forbidden=[{root:path.join(root,'.dsh'),directory:true},{root:packageRoot,directory:true}];
  if(runtime){
   const attempt=runtime.forAgent(agent),task=runtime.controller.getTask(attempt.taskId);
   for(const entry of task.scope.forbid??[]){
    const denied=canonical(root,entry);
    forbidden.push({root:denied,directory:entry.endsWith('/')||(fs.existsSync(denied)&&fs.statSync(denied).isDirectory())});
   }
  }
  for(const denied of forbidden){
   if(target===denied.root||(denied.directory&&within(denied.root,target)))throw new Error('Protected controller, skill or forbidden task path');
   if(recursive&&within(target,denied.root))throw new Error('Search or directory read crosses a protected path; choose a narrower authorized directory');
  }
  return {root,target};
 };
 ctx.effect(()=>ctx.tools.guard(exec=>{
  if(closing)return 'Android scope is closing';
  if(!exec.agent)return 'Agent required';
  if(!allowed.has(exec.name))return `Tool ${exec.name} is not allowed for Android ${group}`;
  if(!fsTools.has(exec.name))return;
  try{
   const input=exec.arguments.file_path??exec.arguments.path??'.';
   const {target}=access(exec.agent,input,{write:['write','edit'].includes(exec.name),recursive:['glob','grep'].includes(exec.name)});
   if(exec.name==='read'&&fs.existsSync(target)&&fs.statSync(target).isDirectory())access(exec.agent,input,{recursive:true});
  }catch(error){return String(error);}
 }));
 const capabilityNote=' 工具是否可用以本次实际暴露的 schema 为准。冻结能力索引中的 ask_user 在当前宿主名为 ask_user_question；glob/grep 仅在宿主提供时可用，不存在时使用 android_search、read 或 android_list，不反复调用未注册工具。';
 ctx.effect(()=>ctx.systemPrompt.section({name:'fused-android-contract',order:50,text:(group==='lead'
  ? '你是 Android 专责系统的稳定入口。先调用一次 android_init，读取该会话固定哈希的主控方法。直接使用当前已授权模型与面板配置，不再确认模型团。不要从源目录重读其他版本。'
  : `你是 Android 专责成员。严格按本次固定版本角色与工作包执行；禁止再委派。用 ${group==='evaluator'?'android_evaluation_report':'android_report'} 提交证据，运行结束不等于业务验收通过。只使用当前可见工具。`)+capabilityNote+(group==='lead'?' 模型可用性以实际调用为准：401、额度、超时、模型不存在后用 android_models(roleId) 选替代路由；不要重复派给已失败模型，不必找用户确认。零工具失败用 android_retry 保留原任务；已执行部分工作先检查工件，再派发剩余范围。禁止通过换模型重置业务修复预算。并行评估会有界替换明确失效的模型，实际模型和原失败均保留。 同一目标优先一个明确工作包，避免为探测参数派发空任务。派发前列清输入文件和字面读写路径；ac 用 {id,text}，resources 仅真实独占资源 ID。日常用 android_status 摘要，报告用 android_task，等待用 android_wait 并传回 cursor；同一项目写任务全部结束后统一跑测试，不要让两个持有写域的成员互等测试锁。Git 状态、diff 和已授权推送由主控 android_git 执行。审查角色不能写文档；派发前查看 writable。工程/QA 任务用 testRunIds 授权已有测试结果；只有定位具体缺陷才读取 android_evidence。不要轮询证据或重读完整状态。相同错误最多重试一次，再换方法或记录 blocker；blocked/unknown 评估不是 busy，不循环调用、不 rollback 技能试图解锁。评估是后台工作，不阻塞独立业务修复；正常 pending 用有界等待，完成后读齐报告并 android_evaluation_synthesize。压缩后从持久任务/报告恢复，不重派已完成任务。':group==='evaluator'?' 单模型旧模式先提出有据候选再交报告。并行评估只交独立报告，不读取其他评估师，不自行发布候选。':'')+' 当前运行时补充：工程/QA/主控用 android_tests 发现项目检查，再用 android_test 执行；未配置 android_check 不等于不能测试。自动处理已授权的构建、静态检查与测试，仅真机连接等必须由人完成的动作才交给用户。路径字符串即可提交 changedPaths，哈希由宿主计算；成功报告后不要重复提交。android_test 返回 running 是后台任务，使用 android_wait/android_test_result，不能重复启动或立即报告完成。unknown 用 android_test_control inspect；主控可查看跨 root 活动锁，取消仍限原所有者。无句柄的旧占用按 Host 维护入口处理，不让用户回旧会话 cancel，也不声称重启或等待会清锁。android_status 的 attempts 仅当前 root；workspaceTestBlockers 为全项目测试阻塞，不能把空 attempts 误称项目无历史。设备测试优先 android_device environment；可复用当前电脑的 AVD，或按用户要求使用 USB/已配对 Wi-Fi 真机。明确 serial、测试包名并 claim，交接时 release；子任务必须声明 device:serial 资源。android_mobile 的工具 schema 按 tools 查询；本桥每次连接独立，元素 ref 不跨调用复用，按当前元素坐标操作。图片使用 take_screenshot，回执路径交 read_image；截图和执行回执均不能替代业务后置断言。仅插线、手机系统 USB 授权或未配对时输入手机显示的配对信息需用户实际操作，其余可执行步骤由 agent 完成。冻结旧方法里的仅模拟器限制在用户明确要求真机测试时被此契约覆盖。每次 edit 失败先回读，连续两次失败换策略。检索先用 android_search。测试失败先读 android_test_result 的 failures；目录或 targets 批量运行，不要逐个枚举全部文件。deferred 检查交由主控在写者结束后执行；不得把缺失测试、失败定位不完整写成全部完成。' }));
 add('android_status','默认返回精简进度；details=true 才加载完整角色、模型及固定验证配置。',object({offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:25},details:{type:'boolean'}}),(a,e)=>a.details?rt(e.agent).status(e.agent,a):compactStatus(rt(e.agent),e.agent,a));
 if(group!=='evaluator')add('android_task','按 attemptId 读取单个任务摘要、合同或分页报告；优先于读取会话日志。',required({attemptId:str('尝试 ID。'),view:{type:'string',enum:['summary','contract','report']},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:25}},['attemptId']),(a,e)=>taskDetail(rt(e.agent),e.agent,a.attemptId,a));
 add('android_list','列出工作包读取范围内目录的直接条目，隐藏受保护路径。',required({path:str('工作区相对目录。')},['path']),async(a,e)=>{
  rt(e.agent);
  const {root,target:directory}=access(e.agent,a.path);
  const target=await ctx.fs.resolve(directory,{cwd:root});
  const entries=(await ctx.fs.listDir(target,e.signal)).filter(entry=>{
   try{access(e.agent,path.join(directory,entry.name));return true;}catch{return false;}
  });
  return {entries:entries.slice(0,200).map(x=>({name:x.name,type:x.type})),limit:200};
 });
 if(group!=='evaluator')add('android_search','在授权目录搜索字面文本或文件名，返回行号和分页结果；优先于逐层 list 和全文 read。',required({path:str('授权目录或文件。'),query:str('字面关键词，不是正则。'),mode:{type:'string',enum:['text','files']},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:50}},['path','query']),(a,e)=>{
  const root=fs.realpathSync(ctx.workingDirectory.get(e.agent.session)),target=canonical(root,a.path);
  const allowed=file=>{try{access(e.agent,file);return true;}catch{return false;}};
  const traverse=file=>{
   if(allowed(file))return true;
   if(!e.agent.session.header.parentSession)return false;
   const runtime=rt(e.agent),task=runtime.controller.getTask(runtime.forAgent(e.agent).taskId);
   if([path.join(root,'.dsh'),path.join(root,'.git'),packageRoot,...task.scope.forbid.map(p=>canonical(root,p))].some(p=>within(p,file)))return false;
   return [...task.scope.read,...task.scope.write].some(p=>within(file,canonical(root,p)));
  };
  if(!traverse(target))access(e.agent,a.path);
  return searchWorkspace({...a,root,target,allowed,traverse});
 });
 if(group==='lead'){
  add('android_git','主控直接执行 Git 状态、diff、日志；只有用户已授权推送时才用 push，指定现有远端名和分支。不支持强推、删除或回退。',required({operation:{type:'string',enum:['status','diff','diff-staged','log','push']},paths:{type:'array',items:str('可选字面源码路径。')},remote:str('已配置的远端名。'),branch:str('明确分支名。'),limit:{type:'integer',minimum:1,maximum:50}},['operation']),(a,e)=>runGit(leadRt(e.agent),e.agent,a,e.signal));
  const queryPage={offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:100}};
  add('android_evaluations','查询当前主理人的持久评估结果；key 读取详情，否则分页摘要。',object({...queryPage,key:str('评估队列 key。')}),(a,e)=>leadRt(e.agent).evaluations(e.agent,a));
  add('android_candidates','查询当前主理人的持久候选；id 读取详情，否则分页摘要。',object({...queryPage,id:str('候选 ID，用于后续对照和验证。')}),(a,e)=>leadRt(e.agent).candidates(e.agent,a));
  add('android_wait','等待已派发任务进度变化，最多 30 秒；代替重复 status/evidence 轮询。',object({cursor:str('上次返回的进度 cursor。'),revision:{type:'integer',minimum:0},waitMs:{type:'integer',minimum:0,maximum:30000}}),(a,e)=>waitForWork(leadRt(e.agent),e.agent,a,e.signal));
  add('android_init','初始化并恢复当前项目进度，使用当前已授权模型，不弹模型团确认。每个会话初始化一次即可。',object({}),async(_,e)=>{
   if(e.agent.session.header.parentSession){const runtime=rt(e.agent),attempt=runtime.forAgent(e.agent);if(!runtime.validationParent||attempt.roleId!=='lead')throw new Error('Only a registered isolated lead replay can initialize here');return {...compactStatus(runtime,e.agent),leadRelease:{hash:attempt.release.hash,version:attempt.release.version,method:attempt.release.files['SKILL.md']}};}
   const root=await ctx.workingDirectory.ensure(e.agent,e.signal);
   const setupPath=path.join(root,'.android-team.json');
   const setup=fs.existsSync(setupPath)?JSON.parse(fs.readFileSync(setupPath,'utf8')):undefined;
   const runtime=runtimeFor(ctx,e.agent,{initialize:true,setup});
   await confirmModelPool(runtime,e.agent,e.signal);
   await runtime.recoverModelHealth(e.agent);
   runtime.notifyResults(e.agent);
   const release=runtime.pinLead(e.agent);
   return {...compactStatus(runtime,e.agent),leadRelease:{hash:release.hash,version:release.version,method:release.files['SKILL.md'],execution:executionText(release)},roles:runtime.catalog.roles.map(({id,group})=>({id,group,writable:['design','engineering','qa'].includes(group)})),modelConfirmation:{required:false},context:{compactionAvailable:!!presetService(ctx,e.agent,'compaction'),recovery:'android_status -> android_task; preserve completed attempts.'}};
  });
  add('android_models','按角色查询已授权模型池、不可用原因及推荐替代模型，不请求用户确认、不修改面板配置。',required({roleId:str('细分角色 ID。'),offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:50}},['roleId']),(a,e)=>leadRt(e.agent).models(e.agent,a));
  add('android_retry','为明确供应商失败且未执行工具/修改文件的已停止任务换模型重试；沿用原任务和技能，每任务最多三次。部分执行需先检查工件并派发续接任务。',required({attemptId:str('失败尝试 ID。'),routeId:str('可选替代路由；省略则自动选当前角色可用模型。')},['attemptId']),(a,e)=>leadRt(e.agent).retryModel(e.agent,a,e.signal));
  add('android_dispatch','登记一个细工作包，冻结技能与模型后启动专业子 Agent。',required({roleId:str('android_init 返回的细分角色 ID。'),routeId:str('可选的已授权模型路由 ID；默认优先角色/项目设置，跳过本会话已失败模型后选择授权池替代；显式指定不可用模型会拒绝并提示换模。'),task:taskSchema},['roleId','task']),(a,e)=>leadRt(e.agent).dispatch(e.agent,a,e.signal));
  add('android_reconcile','核对已登记子任务的运行终态并恢复待评估记录。',object({}),(_,e)=>leadRt(e.agent).reconcile(e.agent));
  add('android_evaluate','处理后台评估并有界等待；blocked/unknown 不要轮询，业务可继续。ready 后读取全部报告并整合。',object({waitMs:{type:'integer',minimum:0,maximum:30000,description:'等待并行批次的毫秒数，默认 30000；0 只查询。'}}),async(a,e)=>{
   const r=leadRt(e.agent);await r.parallelEvaluation.reconcile(e.agent);
   const result=await r.pumpEvaluation(e.agent);if(result.status==='blocked')return result;const key=result.key??(r.parallelEvaluation.active?.parent.id===e.agent.id?r.parallelEvaluation.active.lease.key:null)??r.controller.store.read(s=>Object.values(s.evaluationBatches??{}).find(b=>b.parentId===e.agent.id&&s.queue[b.key]?.status==='recorded'&&!s.evaluationSyntheses?.[b.key])?.key);
   return key?r.parallelEvaluation.wait(e.agent,key,{waitMs:a.waitMs??30000,signal:e.signal}):result;
  });
  add('android_evaluation_synthesize','主控分析全部并行评估结果后提交综合结论；须包含共识、分歧、后续动作与证据，绑定 android_evaluations 返回的 resultHash。',required({key:str('评估队列 key。'),resultHash:str('完整评估结果哈希。'),summary:str('主控综合分析结论。'),agreements:{type:'array',items:str('有证据支持的共识。')},disagreements:{type:'array',items:str('分歧及取舍理由。')},actions:{type:'array',items:str('后续动作或无需更新的理由。')},evidence:{type:'array',items:str('证据引用。')}},['key','resultHash','summary','agreements','disagreements','actions','evidence']),(a,e)=>leadRt(e.agent).parallelEvaluation.synthesize(e.agent,a));
  add('android_propose_synthesized','主控基于已整合的完整多模型评估提交单一方法候选；不改变独立验证与发布门。',required({key:str('已提交主控整合结论的评估 key。'),candidate:candidateSchema},['key','candidate']),(a,e)=>{
   const r=leadRt(e.agent),{batch,synthesis}=r.parallelEvaluation.synthesisFor(e.agent,a.key);
   if(['evaluator','candidate-verifier'].includes(a.candidate.roleId)||Object.keys(a.candidate.files??{}).some(f=>f!=='SKILL.md')||!hasNativeSkillFrontmatter(a.candidate.files?.['SKILL.md']??''))throw new Error('Only valid role method SKILL.md candidates are allowed');
   const parent=r.releases.verify(a.candidate.parentHash);
   return r.releases.propose({...a.candidate,files:{...parent.files,...a.candidate.files},sourceAttemptId:batch.attemptId,sourceEvaluationKey:batch.key,sourceSynthesisHash:synthesis.hash,authorId:e.agent.id});
  });
  add('android_accept','从已登记独立 QA/裁决报告读取验收决定，不能使用作者自测代签。',required({attemptId:str('被验收尝试。'),verifierAttemptId:str('报告含 acceptance:{status,assertions} 的独立验收尝试；任务 evidenceAttempts 须引用被验对象。')},['attemptId','verifierAttemptId']),(a,e)=>leadRt(e.agent).accept(e.agent,a.attemptId,a.verifierAttemptId));
  add('android_prepare_comparison','按初始化时固定的案例、断言、模型、工具和环境准备隔离 baseline/candidate/judge 对照。',required({candidateId:str('已登记候选 ID。'),caseId:str('android_status.validation 中的固定案例 ID。'),repetition:{type:'integer',minimum:0}},['candidateId','caseId']),(a,e)=>leadRt(e.agent).prepareComparison(e.agent,a.candidateId,a.caseId,{repetition:a.repetition??0}));
  add('android_run_comparison','执行已准备对照的真实隔离会话和固定宿主检查；不接受上传 passed 或自造观察记录。',required({comparisonId:str('android_prepare_comparison 返回的对照 ID。')},['comparisonId']),(a,e)=>leadRt(e.agent).runComparison(e.agent,a.comparisonId,e.signal));
  add('android_validate','仅从可信持久账本构建完整对照报告并验证候选；全部固定案例通过后才允许发布。',required({candidateId:str('完成所有固定对照的候选 ID。')},['candidateId']),(a,e)=>leadRt(e.agent).validateCandidate(e.agent,a.candidateId));
  add('android_publish','发布已通过固定独立验证的候选；活动父版本必须仍匹配。',required({candidateId:str('候选 ID。')},['candidateId']),(a,e)=>leadRt(e.agent).publishCandidate(e.agent,a.candidateId));
  add('android_rollback','以当前哈希为前置条件回滚后续任务版本。',required({roleId:str('角色。'),decision:json},['roleId','decision']),(a,e)=>leadRt(e.agent).releases.rollback(a.roleId,a.decision));
 }
 if(group!=='evaluator'){
  add('android_report','提交当前工作包报告，包括改动、测试、证据与未完成项。',required({report:reportSchema},['report']),(a,e)=>rt(e.agent).report(e.agent,a.report));
 }
 if(['lead','evaluator','review','qa'].includes(group)){
  add('android_evidence','只在定位问题时读取有界日志。按 nextStart 翻页；nextStart=null 已读完，不轮询证据。报告用 android_task。',required({attemptId:str('尝试 ID。'),start:{type:'integer',minimum:0},end:{type:'integer',minimum:0},observationIndex:{type:'integer',minimum:0,description:'读取持久观察正文；评估师固定在其输入版本。'},view:{type:'string',enum:['summary','events','report'],description:'默认只读证据索引；具体诊断才用 events，按 nextStart 翻页。'},offset:{type:'integer',minimum:0}},['attemptId']),(a,e)=>rt(e.agent).evidence(e.agent,a.attemptId,{...a,view:a.view??(a.observationIndex!==undefined?undefined:'summary')}));
 }
 if(['lead','engineering','qa'].includes(group)){
  add('android_tests','发现指定项目的 Flutter/Dart/Gradle/npm 检查，不要求预先配置 android_check。',object({workdir:str('项目相对目录，默认 .；例如 cc_helper_app。')}),(a,e)=>projectTests(rt(e.agent),e.agent,a));
  add('android_test','直接执行发现的项目检查并留存退出码/输出；使用当前 DSH 权限，无需用户手动测试。',required({workdir:str('项目相对目录。'),checkId:str('android_tests 返回的检查 ID。'),device:str('device-test 必须提供已 claim 的 serial，不能自动选设备。'),target:str('可选 Dart 测试文件或目录。'),targets:{type:'array',minItems:1,maxItems:100,items:str('多个测试文件或目录；不可同时给 target。')},timeoutMs:{type:'integer',minimum:1,maximum:300000},waitMs:{type:'integer',minimum:0,maximum:30000,description:'默认只等待 1 秒，长测试返回 running 后继续后台执行。'}},['workdir','checkId']),(a,e)=>runProjectTest(rt(e.agent),e.agent,a,e.signal));
 }
 if(['lead','engineering','qa','review'].includes(group)){
  add('android_test_result','读取已有测试。默认摘要；view=failures 分页查看失败用例；view=output 查看完整落盘日志。QA/审查须由任务 testRunIds 授权。',required({id:str('运行 ID。'),view:{type:'string',enum:['summary','failures','output']},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:12000}},['id']),(a,e)=>projectTestResult(rt(e.agent),e.agent,a));
 }

 if(['lead','engineering','qa'].includes(group)){
  add('android_device','本机 Android 环境、现有 AVD 启动、USB/已配对 Wi-Fi 真机发现、设备独占与 MCP schema。先 environment，明确 serial 和测试 packageName，再 claim。',required({operation:{enum:['environment','start','connect','info','tools','claim','lease','release','recover-read']},device:str('environment 返回的精确设备 serial。'),packageName:str('用户授权的测试应用包名。'),avd:str('已有 AVD 名称。'),port:{type:'integer',minimum:5554,maximum:5682},address:str('已配对设备的 IPv4:port。'),tool:str('tools 可选 MCP 原始工具名。'),handoff:str('release 时记录页面、数据、未确认写入。')},['operation']),(a,e)=>deviceOperation(rt(e.agent),e.agent,a,e.signal));
  add('android_mobile','通过本机 Mobile MCP 操作已 claim 的模拟器或真实 Android 手机。先 tools 读实际 schema；显式 device；截图、日志和回执落盘。禁止远程云设备、任意 ADB shell、卸载及清数据。',required({device:str('已 claim 的设备 serial。'),tool:str('android_device tools 返回的原始名称。'),arguments:json},['device','tool']),(a,e)=>mobileOperation(rt(e.agent),e.agent,a,e.signal));
 }
 if(['lead','engineering','qa','review'].includes(group))add('android_device_result','分页读取获授权的设备证据。截图路径可用 read_image 读取；操作成功不等于业务断言通过。',required({id:str('设备运行 ID；主控可用 testRunIds 授权读取。'),offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:12000}},['id']),(a,e)=>deviceResult(rt(e.agent),e.agent,a));
 if(['lead','engineering','qa'].includes(group))add('android_test_control','检查测试占用：主控可 inspect 本工程跨会话的活动锁，只返回诊断；cancel 仍限原所有者/主控的活句柄。旧无句柄占用需 Host 有据维护，不能让用户回旧会话取消不存在的句柄。',required({id:str('测试运行 ID。'),operation:{enum:['inspect','cancel']}},['id']),(a,e)=>projectTestControl(rt(e.agent),e.agent,a,e.signal));
 if(['engineering','qa'].includes(group)){
  add('android_check','执行项目预先冻结的工程检查，记录命令哈希、输出和源码变化。',required({checkId:str('android_status 中的检查 ID。')},['checkId']),(a,e)=>rt(e.agent).check(e.agent,a.checkId,e.signal));
 }
 if(group==='evaluator'){
  add('android_evaluation_report','提交当前评估队列项的归因记录。',required({report:json},['report']),(a,e)=>rt(e.agent).evaluationReport(e.agent,a.report));
  add('android_propose','为成员或主控方法提交隔离候选；不能更改工具、授权、验收门或 Evaluator 自身。',required({candidate:candidateSchema},['candidate']),(a,e)=>{
   const r=rt(e.agent);if(e.agent.id!==r.evaluatorSession)throw new Error('Not the registered evaluator');
   if(['evaluator','candidate-verifier'].includes(a.candidate.roleId))throw new Error('Fixed control-plane role');
   if(Object.keys(a.candidate.files??{}).some(f=>f!=='SKILL.md'))throw new Error('Only role method text is eligible');
   if(!r.evaluationLease)throw new Error('Candidate requires an active evidence-bound evaluation');
   const parent=r.releases.verify(a.candidate.parentHash);
   if(!hasNativeSkillFrontmatter(a.candidate.files?.['SKILL.md']??''))throw new Error('Candidate requires native skill frontmatter');
   return r.releases.propose({...a.candidate,files:{...parent.files,...a.candidate.files},sourceAttemptId:r.evaluationLease.item.attemptId,authorId:e.agent.id});
  });
 }
 // Restrictions belong to this preset, not an Agent's longer lifetime. DSH
 // changes a blank Agent's preset by rebinding its parent scope; agent/created
 // is not emitted again. An Agent-owned allow mask would survive that switch.
 // Only inherited global names can be passed to restrict(). A preset allow
 // list would also hide its own android_* tools from descendants, so deny the
 // other global capabilities instead. Refresh synchronously for late tools;
 // the execution guard above still rejects unknown preset/Agent-local tools.
 // DSH 0.3 lists inherited names through the selected root registry
 // (tools.getAll(), unscoped). Without one nothing is callable and selecting
 // it emits tools/change again; a listener that throws here would fail the
 // Host's own registration, so an unreadable inventory is logged and skipped.
 const denied=new Set();
 let refreshing=false,refreshPending=false;
 const restrictGlobals=()=>{
  if(closing)return;
  if(refreshing){refreshPending=true;return;}
  refreshing=true;
  try{
   do{
    refreshPending=false;
    let names;
    try{names=ctx.tools.getAll().map(tool=>tool.name);}
    catch(error){ctx.logger?.warn?.(`Android tool restriction: ${String(error)}`);continue;}
    // run_code is the PTC program entry: restrict() refuses to name it.
    const fresh=names.filter(name=>name!=='run_code'&&!allowed.has(name)&&!denied.has(name));
    if(!fresh.length)continue;
    // Mark first: installing the restriction emits tools/change synchronously.
    for(const name of fresh)denied.add(name);
    try{ctx.effect(()=>ctx.tools.restrict({deny:fresh}));}
    catch(error){for(const name of fresh)denied.delete(name);throw error;}
   }while(refreshPending&&!closing);
  }finally{refreshing=false;}
 };
 ctx.on('tools/change',restrictGlobals);
 restrictGlobals();
}
