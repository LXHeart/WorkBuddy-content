import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { apply as applyScope } from '../scope.mjs';
import { memoryDomainFacility } from './concurrency-fixture.mjs';
import { apply as applyRuntime } from '../index.mjs';
import { AndroidRuntime, runtimes } from '../runtime/adapter.mjs';

// Run with DSH_PACKAGE_ROOT pointing to an installed @deepseek-ai/dsh package.
// These tests use the official registry, scopes, guards and Cordis disposer;
// they neither boot a desktop profile nor invoke a provider/model.
const packageRoot=process.env.DSH_PACKAGE_ROOT;
let host;
if(packageRoot){
 const require=createRequire(path.join(path.resolve(packageRoot),'package.json'));
 const [{Context},{ToolsService},nativeRegistry,scope]=await Promise.all([
  import(require.resolve('@deepseek-ai/cordis')),
  import(require.resolve('@deepseek-ai/dsh-tools')),
  import(require.resolve('@deepseek-ai/dsh-tool-registry-native')),
  import(require.resolve('@deepseek-ai/dsh-scope')),
 ]);
 host={Context,ToolsService,...scope,nativeToolRegistry:nativeRegistry.apply};
}
const options={skip:!host&&'Set DSH_PACKAGE_ROOT to run official host contract tests'};
const definition=name=>({name,parameters:{type:'object'},output:{schema:{type:'object'},render:()=>[]},execute:async()=>({})});
async function fixture(t){
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-host-contract-')));
 fs.mkdirSync(path.join(workspace,'src/private'),{recursive:true});
 fs.writeFileSync(path.join(workspace,'src/open.mjs'),'export const value=1;\n');
 fs.writeFileSync(path.join(workspace,'src/private/secret.txt'),'restricted\n');
 fs.mkdirSync(path.join(workspace,'.dsh/android-team/controller'),{recursive:true});
 fs.writeFileSync(path.join(workspace,'.dsh/android-team/controller/state.json'),'{}\n');
 const ctx=new host.Context();
 ctx.provide('systemPrompt',{tools:()=>()=>{},section:()=>()=>{}});
 ctx.provide('workingDirectory',{get:()=>workspace});
 ctx.provide('fs',{
  resolve:async value=>value,
  listDir:async value=>fs.readdirSync(value,{withFileTypes:true}).map(entry=>({name:entry.name,type:entry.isDirectory()?'directory':'file'})),
 });
 new host.ToolsService(ctx);
 // The unscoped native root dsh-base selects before any tool or preset exists.
 host.nativeToolRegistry(ctx);
 for(const name of ['read','read_image','write','edit','glob','grep','ask_user_question','bash','apply_patch'])ctx.tools.register(definition(name));
 const task={scope:{read:['src/'],write:['src/open.mjs'],forbid:['src/private/']}};
 const runtime=Object.assign(Object.create(AndroidRuntime.prototype),{
  // This fixture isolates the real host tool registry and scope guards. Setup
  // lifecycle is tested separately; no project runtime is initialized here.
  assertOpen(){},
  setupRecord:{config:{}},
  workspace,forAgent:agent=>({id:agent.id,taskId:'task',roleId:agent.group}),role:id=>({group:id}),
  controller:{getTask:()=>task,assertWrite:(_id,file)=>{if(file!=='src/open.mjs')throw new Error('Outside registered write domain');}},
 });
 runtimes.set(workspace,runtime);
 const scopes=[];
 t.after(async()=>{
  for(const scope of scopes.reverse())await scope.dispose();
  await ctx.fiber.dispose();runtimes.delete(workspace);
  fs.rmSync(workspace,{recursive:true,force:true});
 });
 const makeAgent=async group=>{
  const presetKey={},preset=host.createScope(ctx,presetKey);scopes.push(preset);
  for(const name of ['read','read_image',...(group==='lead'?['ask_user_question']:[])])preset.ctx.tools.register(definition(name));
  applyScope(preset.ctx,{group});
  const agent={id:`${group}-${scopes.length}`,group,session:{header:{...(group==='lead'?{}:{parentSession:'lead'})}}};
  const scope=host.createScope(ctx,agent,{parent:presetKey});scopes.push(scope);agent.ctx=scope.ctx;
  await ctx.serial(host.scopeTarget(agent,agent),'agent/created',{agent,source:'fresh'});
  return agent;
 };
 return {ctx,workspace,runtime,makeAgent,
  visible:agent=>ctx.tools.getAll(agent).map(tool=>tool.name),
  guard:(agent,name,args={})=>ctx.tools.checkGuards({agent,name,arguments:args}),
  call:(agent,name,args)=>ctx.tools.get(name,agent).execute(args,{agent,signal:new AbortController().signal}),
 };
}

test('official agent scopes keep role tools and deny late global and same-scope capabilities',options,async t=>{
 const f=await fixture(t),agents=[];
 for(const group of ['lead','design','engineering','qa','review','evaluator']){
  const agent=await f.makeAgent(group);agents.push(agent);
  const names=f.visible(agent),writable=['design','engineering','qa'].includes(group);
  assert.ok(names.includes('android_status')&&names.includes('read'));
  assert.equal(names.includes('write'),writable,`${group} write visibility`);
  assert.equal(names.includes('edit'),writable,`${group} edit visibility`);
  assert.equal(names.includes('ask_user_question'),group==='lead');
  for(const query of ['android_evaluations','android_candidates','android_evaluation_synthesize','android_propose_synthesized'])assert.equal(names.includes(query),group==='lead',`${group} result-query scope`);
  for(const name of ['android_tests','android_test'])assert.equal(names.includes(name),['lead','engineering','qa'].includes(group));
  assert.equal(names.includes('android_test_result'),['lead','engineering','qa','review'].includes(group));
  assert.equal(names.includes('android_search'),group!=='evaluator');
  assert.equal(names.includes('android_git'),group==='lead');
  assert.equal(names.includes('android_models'),group==='lead');
  assert.equal(names.includes('android_retry'),group==='lead');
  assert.equal(names.includes('apply_patch'),false);
  if(!writable)assert.match(f.guard(agent,'write',{file_path:'src/open.mjs'}).reason,/not allowed/);
  assert.match(f.guard(agent,'apply_patch',{input:'*** Begin Patch\n*** End Patch'}).reason,/not allowed/);
 }
 f.ctx.tools.register(definition('late_shell'));
 for(const agent of agents){
  assert.equal(f.visible(agent).includes('late_shell'),false);
  agent.ctx.tools.register(definition('own_shell'));
  assert.ok(f.visible(agent).includes('own_shell'),'own registration is exempt from the host mask');
  assert.match(f.guard(agent,'own_shell').reason,/not allowed/,'the role guard covers the host exemption');
 }
 const engineer=agents.find(agent=>agent.group==='engineering');
 assert.equal(f.guard(engineer,'write',{file_path:'src/open.mjs'}),undefined);
 assert.match(f.guard(engineer,'write',{file_path:'src/other.mjs'}).reason,/write domain/);
 const qa=agents.find(agent=>agent.group==='qa');
 assert.match(f.guard(qa,'write',{file_path:'src/open.mjs'}).reason,/QA writes only test assets/);
 assert.match(f.guard(engineer,'write',{file_path:'.android-team.json'}).reason,/control configuration/);
});

test('official guards and directory tool deny protected traversal and filter forbidden entries',options,async t=>{
 const f=await fixture(t),lead=await f.makeAgent('lead'),review=await f.makeAgent('review');
 for(const name of ['glob','grep']){
  assert.match(f.guard(review,name,{pattern:'*',path:'src'}).reason,/crosses a protected path/);
  assert.match(f.guard(lead,name,{pattern:'*',path:'.dsh'}).reason,/Protected/);
  assert.match(f.guard(lead,name,{pattern:'*'}).reason,/crosses a protected path/);
 }
 assert.match(f.guard(review,'read',{file_path:'src/private/secret.txt'}).reason,/Forbidden/);
 assert.equal(f.guard(review,'read',{file_path:'src/open.mjs'}),undefined);
 assert.match(f.guard(lead,'read',{file_path:'.dsh/android-team'}).reason,/Protected/);
 assert.deepEqual((await f.call(review,'android_list',{path:'src'})).entries,[{name:'open.mjs',type:'file'}]);
 assert.deepEqual((await f.call(lead,'android_list',{path:'.'})).entries,[{name:'src',type:'directory'}]);
 await assert.rejects(f.call(lead,'android_list',{path:'.dsh/android-team/controller'}),/Protected/);
 await assert.rejects(f.call(review,'android_list',{path:'src/private'}),/Forbidden/);
 assert.equal((await f.call(review,'android_search',{path:'src',query:'value'})).matches[0].path,'src/open.mjs');
 assert.deepEqual((await f.call(review,'android_search',{path:'src',query:'restricted'})).matches,[]);
 await assert.rejects(f.call(review,'android_search',{path:'src/private',query:'restricted'}),/Forbidden/);
 await assert.rejects(f.call(lead,'android_search',{path:'.dsh',query:'schema'}),/Protected/);
});

test('official Cordis disposal closes runtimes and fences late lifecycle callbacks',options,async()=>{
 const ctx=new host.Context();let closed=0,bound=0,ended=0,stopped=0;
 const runtime={pending:new Set(),evaluatorSession:'eval',controller:{getState:()=>({attempts:{a:{actorId:'child',parentSessionId:'lead'}}}),bindRun:()=>{bound++;}},evaluatorEnded:async()=>{ended++;},close:async()=>{assert.equal(runtime.closing,true);closed++;}};
 const fallback={pending:new Set(),_stopEvaluationHeartbeat:()=>{stopped++;}};
 ctx.provide('storageDomain',memoryDomainFacility());
 await applyRuntime(ctx);
 runtimes.set('host-contract-close',runtime);runtimes.set('host-contract-fallback',fallback);
 try{
  await ctx.fiber.dispose();
  ctx.emit('subagent/end',{id:'child',parentSessionId:'lead',runId:'run'});
  ctx.emit('session/event',{id:'eval'},{type:'turn/end',seq:1,data:{reason:{kind:'completed'}}});
  assert.equal(closed,1);assert.equal(stopped,1);
  assert.equal(bound,0);assert.equal(ended,0);
  assert.equal(runtimes.has('host-contract-close'),false);assert.equal(runtimes.has('host-contract-fallback'),false);
 }finally{runtimes.delete('host-contract-close');runtimes.delete('host-contract-fallback');await ctx.fiber.dispose();}
});

test('scoped parent searches expose only exact delegated files and no sibling content',options,async t=>{
 const f=await fixture(t),engineer=await f.makeAgent('engineering');
 f.runtime.controller.getTask=()=>({scope:{read:['src/open.mjs'],write:[],forbid:[]}});
 const result=await f.call(engineer,'android_search',{path:'.',query:'',mode:'files'});
 assert.deepEqual(result.matches,[{path:'src/open.mjs'}]);
 assert.match(f.guard(engineer,'read',{file_path:'src/private/secret.txt'}).reason,/outside registered/);
});
