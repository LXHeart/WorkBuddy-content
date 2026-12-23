import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {apply} from '../../bundle/panel.mjs';
import {memoryConcurrency} from '../../bundle/test/concurrency-fixture.mjs';
import {readModelPool,saveModelPool} from '../../bundle/runtime/model-pool-settings.mjs';
import {selectRoute} from '../../bundle/runtime/routing.mjs';
const require=createRequire(process.env.ANDROID_PANEL_TEST_MODULES ? path.join(process.env.ANDROID_PANEL_TEST_MODULES,'package.json') : import.meta.url);
// react-dom decides at load time whether real input events reach onChange. The
// DSH client runtime always has a DOM by then, so keep one present from here on
// and let each fixture swap in its own window: loading it first silently drops
// every typed value, while selects and clicks keep working and hide it.
const {JSDOM}=require('jsdom'),bootstrap=new JSDOM('<!doctype html><html></html>',{url:'http://localhost/'});
for(const [key,value] of Object.entries({window:bootstrap.window,document:bootstrap.window.document,IS_REACT_ACT_ENVIRONMENT:true}))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
const React=require('react'),{act}=React,{createRoot}=require('react-dom/client');
const code=fs.readFileSync(new URL('../client.js',import.meta.url),'utf8');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fixture(t,{blank=false,noModel=false}={}){
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-panel-dom-')));
 const current={provider:'p',model:'current'},other={provider:'p',model:'engineer'};
 if(!blank)fs.writeFileSync(path.join(workspace,'.android-team.json'),JSON.stringify({routing:{routes:[{...other,id:'engineer',status:'enabled',roles:['android-state'],qualityRank:10}],allowCurrentSessionFallback:true}}));
 let currentModel=noModel?undefined:current;
 const agent={id:'root',model:{current:()=>currentModel},session:{header:{id:'root'},snapshotEvents:()=>blank?[]:[{type:'subagent/model-selection-policy',data:{allowedModels:[current,other]}}],requestHeader:()=>blank?undefined:({config:current})}};
 let command,render,clientModule,locale='zh',preset='fused-android-lead-v0001',catalogCalls=0;
 const cleanups=[],concurrency=memoryConcurrency();
 apply({androidModelConcurrency:concurrency,commands:{register(value){command=value;return()=>{};}},agents:{currentInitiator:()=>null},workingDirectory:{get:()=>workspace},agentPresets:{presetForSession:()=>preset},modelController:{catalog:async()=>{catalogCalls++;return {groups:[{id:'p',models:[{id:'current'},{id:'engineer'},{id:'private'}]}],failures:[]};}},effect:fn=>cleanups.push(fn())});
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost/'}),previous={};
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true})) {previous[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});}
 vm.runInNewContext(code,{window:{__ModuleLoader__:{load:definition=>{clientModule=definition.factory(require);}}},setTimeout,clearTimeout});
 const dictionaries={};
 clientModule.apply({effect:fn=>cleanups.push(fn()),locale:{register(ns,value){Object.assign(dictionaries,value);return()=>{};},bind:()=>key=>dictionaries[locale][key],subscribe:()=>()=>{},getSnapshot:()=>locale},slots:{inject:(_name,fn)=>{cleanups.push(fn());},register:(_config,callback)=>{render=callback;return()=>{};}},remote:{commands:{execute:async(_session,input)=>({ok:true,value:{result:await command.handler({agent,rawInput:input.slice('/android-model-pool '.length),signal:new AbortController().signal})}})}}});
 const root=createRoot(dom.window.document.getElementById('root'));
 const rerender=async()=>{await act(async()=>{root.render(render({sessionId:'root',useSession:fn=>fn({subagent:null}),useProjection:key=>key==='agentPreset'?preset:{next:currentModel??null,lastUsed:blank?null:current},useAccess:()=>true}));});};
 await rerender();
 const click=async button=>{assert.ok(button);await act(async()=>{button.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true}));});};
 const change=async(el,value)=>{assert.ok(el);await act(async()=>{el.value=value;el.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});};
 // react-dom/test-utils was removed in React 19, which DSH 0.3 ships: set the
 // value through the native setter so React's change tracker sees a real input.
 const input=async(label,value)=>{const el=[...dom.window.document.querySelectorAll('input')].find(item=>item.getAttribute('aria-label')===label);assert.ok(el);await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new dom.window.Event('input',{bubbles:true}));});};
 const preview=async()=>{await act(async()=>{await pause(230);});};
 const button=text=>[...dom.window.document.querySelectorAll('button')].find(b=>b.textContent===text);
 const select=label=>[...dom.window.document.querySelectorAll('select')].find(el=>el.getAttribute('aria-label')===label);
 const expand=async(summary)=>{const item=[...dom.window.document.querySelectorAll('details')].find(el=>el.querySelector(':scope > summary')?.textContent.includes(summary));assert.ok(item,`missing details: ${summary}`);if(!item.open)await click(item.querySelector(':scope > summary'));};
 const openAdvanced=()=>expand('高级设置');
 const openQuota=async()=>{await expand('DSH 全局模型并发限额');await act(async()=>{await pause(30);});};
 t.after(async()=>{await act(async()=>root.unmount());cleanups.reverse().forEach(fn=>typeof fn==='function'&&fn());dom.window.close();for(const key of Object.keys(previous)){if(previous[key])Object.defineProperty(globalThis,key,previous[key]);else delete globalThis[key];}fs.rmSync(workspace,{recursive:true,force:true});});
 const openProject=async()=>{await expand('Android 团队模型配置');await act(async()=>{await pause(30);});};
 return {workspace,agent,dom,button,select,concurrency,input,click,change,preview,rerender,openProject,openAdvanced,openQuota,setPreset:value=>{preset=value;},setLocale:value=>{locale=value;},setModel:value=>{currentModel=value;},catalogCalls:()=>catalogCalls};
}

test('real React panel sync and save retain an unselected current model and preserve QA fallback',async t=>{
 const f=await fixture(t);
 await f.openProject();
 await f.preview();
 assert.equal(f.dom.window.document.querySelector('.amp-footer').parentElement.className,'amp-body');
 assert.equal(f.catalogCalls(),0);
 assert.equal(f.select('路由状态: p / current').closest('.amp-advanced').open,false);
 assert.equal(f.select('路由状态: p / private'),undefined);
 assert.match(f.dom.window.document.body.textContent,/使用其他模型：DSH 左侧/);
 const body=f.dom.window.document.body.textContent;
 assert.match(body,/Android 团队模型配置/);assert.match(body,/实际首选: p \/ current/);
 await f.change(f.select('团队默认模型'),'engineer');await f.preview();
 await f.openAdvanced();
 assert.equal(f.catalogCalls(),0);
 await f.click(f.button('同步模型目录'));await f.preview();
 await f.click(f.button('保存并应用'));
 assert.match(f.dom.window.document.body.textContent,/已应用到后续任务，无需重启/);
 const view=readModelPool(f.workspace,f.agent);
 assert.equal(view.routing.routes.some(r=>r.model==='current'),false);
 assert.equal(selectRoute(view.routing,f.agent,'qa-android').routeId,'current-session');
});

test('enable, role override, ordered backup and explicit disable preview match runtime selection',async t=>{
 const f=await fixture(t);await f.openProject();
 await f.openAdvanced();
 await f.click(f.button('显示全部角色'));
 await f.change(f.select('路由状态: p / current'),'enabled');await f.preview();
 const currentId=[...f.select('团队默认模型').options].find(o=>o.textContent==='p / current').value;
 await f.change(f.select('团队默认模型'),currentId);
 await f.change(f.select('角色覆盖与实际选模: android-state'),'engineer');
 await f.change(f.select('添加备用模型'),currentId);await f.preview();
 await f.click(f.button('保存并应用'));
 let view=readModelPool(f.workspace,f.agent);
 assert.equal(view.routing.backupRouteIds[0],currentId);
 assert.equal(selectRoute(view.routing,f.agent,'android-state').model,'engineer');
 assert.equal(selectRoute(view.routing,f.agent,'qa-android').model,'current');
 await f.change(f.select('路由状态: p / current'),'disabled');await f.preview();
 assert.match(f.dom.window.document.body.textContent,/无可用模型/);
 await f.click(f.button('保存并应用'));view=readModelPool(f.workspace,f.agent);
 assert.throws(()=>selectRoute(view.routing,f.agent,'qa-android'),/No authorized/);
});

test('evaluator selects multiple models, saves and reloads all selections, and removes one independently',async t=>{
 const f=await fixture(t);await f.openProject();
 await f.openAdvanced();
 // Make the existing engineering-only route eligible for process evaluation.
 const v=readModelPool(f.workspace,f.agent);
 saveModelPool(f.workspace,f.agent,{routing:{...v.routing,routes:v.routing.routes.map(r=>({...r,roles:['*']}))},expectedToken:v.token});
 await f.click(f.button('重新读取'));await f.preview();
 assert.equal(f.select('角色覆盖与实际选模: evaluator'),undefined);
 const add=()=>f.select('添加评估模型');
 assert.ok(add());
 const current=[...add().options].find(o=>o.textContent==='p / current').value;
 await f.change(add(),current);await f.preview();await f.change(add(),'engineer');await f.preview();
 assert.equal([...add().options].filter(o=>o.value).length,0,'selected models cannot be duplicated');
 assert.match(f.dom.window.document.body.textContent,/并行评估模型: p \/ current · p \/ engineer/);
 await f.click(f.button('保存并应用'));await f.preview();
 let saved=readModelPool(f.workspace,f.agent);
 assert.equal(saved.routing.evaluatorRouteIds.length,2);assert.equal(saved.routing.roleRoutes?.evaluator,undefined);
 assert.equal(saved.preview.find(r=>r.roleId==='evaluator').members.length,2);
 await f.click(f.button('重新读取'));await f.preview();
 const remove=f.dom.window.document.querySelector('button[aria-label="移除: p / engineer"]');
 await f.click(remove);await f.preview();await f.click(f.button('保存并应用'));await f.preview();
 saved=readModelPool(f.workspace,f.agent);assert.equal(saved.routing.evaluatorRouteIds.length,1);
 assert.equal(saved.preview.find(r=>r.roleId==='evaluator').members[0].selected.model,'current');
 await f.click(f.dom.window.document.querySelector('button[aria-label="移除: p / current"]'));await f.preview();
 assert.match(f.dom.window.document.body.textContent,/使用默认单评估师/);
 await f.click(f.button('保存并应用'));assert.deepEqual(readModelPool(f.workspace,f.agent).routing.evaluatorRouteIds,[]);
});

test('evaluator selection excludes unauthorized or role-restricted models and invalid disable preserves draft',async t=>{
 const f=await fixture(t);await f.openProject();await f.openAdvanced();const add=f.select('添加评估模型');
 assert.ok(![...add.options].some(o=>o.textContent==='p / engineer'));
 assert.ok(![...add.options].some(o=>o.textContent==='p / private'));
 const current=[...add.options].find(o=>o.textContent==='p / current').value;
 await f.change(add,current);await f.preview();await f.click(f.button('保存并应用'));await f.preview();
 await f.change(f.select('路由状态: p / current'),'disabled');await f.preview();
 assert.equal(f.button('保存并应用').disabled,true);assert.match(f.dom.window.document.body.textContent,/Evaluator route/);
 assert.equal(readModelPool(f.workspace,f.agent).routing.routes.find(r=>r.model==='current').status,'enabled');
});

test('external save conflicts preserve draft, sync is read-only and preset changes hide the panel',async t=>{
 const f=await fixture(t);
 await f.openProject();
 await f.change(f.select('团队默认模型'),'engineer');await f.preview();
 const before=readModelPool(f.workspace,f.agent);
 saveModelPool(f.workspace,f.agent,{routing:{...before.routing,allowCurrentSessionFallback:false},expectedToken:before.token});
 const file=path.join(f.workspace,'.android-models.json'),bytes=fs.readFileSync(file);
 await f.click(f.button('同步模型目录'));
 assert.match(f.dom.window.document.body.textContent,/草稿已保留/);
 assert.equal(f.select('团队默认模型').value,'engineer');assert.deepEqual(fs.readFileSync(file),bytes);
 f.setPreset('standard');await f.rerender();assert.equal(f.dom.window.document.querySelector('.amp'),null);
 f.setPreset('fused-android-lead-v0001');f.setLocale('en');await f.rerender();
 assert.match(f.dom.window.document.body.textContent,/Android team models/);
});

test('new session can directly select the current model, with Chinese roles and explicit authorization guidance',async t=>{
 const f=await fixture(t,{blank:true});
 await f.openProject();
 const before=fs.readdirSync(f.workspace);
 const dropdown=f.select('团队默认模型');
 const option=[...dropdown.options].find(o=>o.textContent==='p / current');
 assert.ok(option);assert.equal(option.disabled,false);
 assert.equal([...dropdown.options].some(o=>/private|engineer/.test(o.textContent)),false);
 assert.match(f.dom.window.document.body.textContent,/目前仅可使用当前会话模型/);
 await f.openAdvanced();await f.click(f.button('显示全部角色'));
 const role=f.dom.window.document.querySelector('.amp-role');
 assert.match(role.textContent,/需求规则分析师/);
 assert.match(role.textContent,/规则、权限矩阵和决策表/);
 const view=readModelPool(f.workspace,f.agent);
 assert.equal(view.roles.length,38);assert.ok(view.roles.every(r=>r.title!==r.id));
 assert.equal(view.preview.every(r=>r.selected?.model==='current'),true);
 assert.deepEqual(fs.readdirSync(f.workspace),before);
 await f.change(dropdown,option.value);await f.preview();await f.click(f.button('保存并应用'));
 const saved=readModelPool(f.workspace,f.agent);
 assert.equal(saved.routing.routes.length,1);
 assert.equal(saved.routing.routes[0].status,'enabled');
 assert.equal(saved.routing.defaultRouteId,saved.routing.routes[0].id);
 assert.equal(selectRoute(saved.routing,f.agent,'qa-android').model,'current');
});

for(const kind of ['role','backup'])test(`unselected authorized ${kind} models are selectable; disabled models stay disabled`,async t=>{
  const f=await fixture(t);await f.openProject();
  await f.openAdvanced();
  if(kind==='role')await f.click(f.button('显示全部角色'));
  const el=f.select(kind==='role'?'角色覆盖与实际选模: qa-android':'添加备用模型');
  const option=[...el.options].find(o=>o.textContent==='p / current');
  assert.ok(option);await f.change(el,option.value);await f.preview();await f.click(f.button('保存并应用'));
  const view=readModelPool(f.workspace,f.agent),route=view.routing.routes.find(r=>r.model==='current');
  assert.ok(route);
  assert.equal(kind==='role'?view.routing.roleRoutes['qa-android']:view.routing.backupRouteIds[0],route.id);
  await f.change(f.select('路由状态: p / current'),'disabled');await f.preview();
  assert.equal([...f.select('团队默认模型').options].find(o=>o.value===route.id).disabled,true);
  assert.equal([...f.select('添加备用模型').options].some(o=>o.value===route.id),false);
});

test('model projection updates an already open blank-session panel and retains the draft',async t=>{
 const f=await fixture(t,{blank:true,noModel:true});
 await f.openProject();
 assert.match(f.dom.window.document.body.textContent,/请先在输入框下方选择模型/);
 f.setModel({provider:'p',model:'current'});await f.rerender();await f.preview();
 assert.match(f.dom.window.document.body.textContent,/实际首选: p \/ current/);
 const option=[...f.select('团队默认模型').options].find(o=>o.textContent==='p / current');
 await f.change(f.select('团队默认模型'),option.value);await f.preview();
 f.setModel({provider:'p',model:'engineer'});await f.rerender();await f.preview();
 assert.match(f.dom.window.document.body.textContent,/有未保存修改/);
 assert.match(f.dom.window.document.body.textContent,/not authorized/);
 assert.equal(f.button('保存并应用').disabled,true);
 assert.deepEqual(fs.readdirSync(f.workspace),[]);
});


test('model quota can be saved or cleared without selecting or authorizing the model',async t=>{
 const f=await fixture(t),before=readModelPool(f.workspace,f.agent);
 await f.openQuota();
 assert.equal(f.dom.window.document.querySelector('.amp-global input[aria-label="并发上限: p / current"]')!==null,true);
 assert.equal(f.dom.window.document.querySelector('.amp:not(.amp-global) input[aria-label^="并发上限"]'),null);
 await f.click(f.button('刷新可限流模型'));await f.preview();
 assert.equal(f.dom.window.document.querySelector('.amp-global input[aria-label="并发上限: p / current"]')!==null,true);
 const other=[...f.dom.window.document.querySelectorAll('details')].find(el=>el.querySelector(':scope > summary')?.textContent.startsWith('未授权及历史模型'));
 assert.ok(other);if(!other.open)await f.click(other.querySelector(':scope > summary'));
 await f.input('并发上限: p / current','1');
 await f.input('并发上限: p / private','2');
 assert.equal(f.button('保存全局限额').disabled,false);
 await f.click(f.button('保存全局限额'));
 assert.match(f.dom.window.document.body.textContent,/DSH 全局并发上限已保存/);
 assert.deepEqual(f.concurrency.snapshot().limits,[{provider:'p',model:'current',limit:1},{provider:'p',model:'private',limit:2}]);
 assert.deepEqual(readModelPool(f.workspace,f.agent),before);
 await f.input('并发上限: p / current','');await f.click(f.button('保存全局限额'));
 assert.deepEqual(f.concurrency.snapshot().limits,[{provider:'p',model:'private',limit:2}]);
});

test('quota validation and concurrent save conflict retain the human draft',async t=>{
 const f=await fixture(t);
 await f.openQuota();
 await f.click(f.button('刷新可限流模型'));await f.preview();
 for(const value of ['0','1.5','1001']){await f.input('并发上限: p / current',value);assert.equal(f.button('保存全局限额').disabled,true);}
 await f.input('并发上限: p / current','1');
 await f.concurrency.save({limits:[{provider:'p',model:'current',limit:3}],expectedToken:f.concurrency.snapshot().token});
 await f.click(f.button('保存全局限额'));
 assert.match(f.dom.window.document.body.textContent,/草稿已保留/);
 assert.equal(f.dom.window.document.querySelector('input[aria-label="并发上限: p / current"]').value,'1');
 assert.equal(f.concurrency.snapshot().limits[0].limit,3);
 await f.click([...f.dom.window.document.querySelectorAll('.amp-global button')].find(el=>el.textContent==='重新读取'));
 assert.equal(f.dom.window.document.querySelector('input[aria-label="并发上限: p / current"]').value,'1','reload asks before replacing the draft');
 await f.click(f.button('放弃草稿并读取'));
 assert.equal(f.dom.window.document.querySelector('input[aria-label="并发上限: p / current"]').value,'3');
});

test('project and quota saves preserve the other unsaved draft',async t=>{
 const f=await fixture(t);
 await f.openQuota();
 await f.click(f.button('刷新可限流模型'));await f.preview();
 await f.input('并发上限: p / current','1');
 await f.openProject();
 await f.change(f.select('团队默认模型'),'engineer');await f.preview();
 await f.click(f.button('保存并应用'));
 assert.equal(f.button('保存全局限额').disabled,false);
 assert.equal(f.concurrency.snapshot().limits.length,0);
 await f.openAdvanced();await f.click(f.button('显示全部角色'));await f.change(f.select('角色覆盖与实际选模: qa-android'),JSON.stringify(['p','current']));await f.preview();
 await f.click(f.button('保存全局限额'));
 assert.match(f.dom.window.document.body.textContent,/有未保存修改/);
 assert.equal(readModelPool(f.workspace,f.agent).routing.roleRoutes?.['qa-android'],undefined);
 assert.equal(f.concurrency.snapshot().limits[0].limit,1);
 await f.click(f.button('保存并应用'));
 assert.ok(readModelPool(f.workspace,f.agent).routing.roleRoutes['qa-android']);
});
