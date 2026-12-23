// Local-only visual QA harness. All preferences are stored in a disposable project.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {apply} from '../../bundle/panel.mjs';
import {memoryConcurrency} from '../../bundle/test/concurrency-fixture.mjs';
const require=createRequire(process.env.ANDROID_PANEL_TEST_MODULES?path.join(process.env.ANDROID_PANEL_TEST_MODULES,'package.json'):import.meta.url);
// React 19, which DSH 0.3 hands to client plugins, ships no UMD builds: wrap
// its CommonJS development builds in the module scope they expect and expose
// the globals the UMD tags used to. A build may only require what an earlier
// tag defined; createRoot moved to react-dom/client, which is merged into it.
const browserBuild=(pkg,file,global,requires={},merge)=>`(function(){const module={exports:{}},require=name=>{const global=${JSON.stringify(requires)}[name];if(!global||!window[global])throw new Error('preview: unexpected require '+name);return window[global];},process={env:{NODE_ENV:'development'}};(function(module,exports,require,process){\n${fs.readFileSync(path.join(path.dirname(require.resolve(`${pkg}/package.json`)),'cjs',`${file}.development.js`),'utf8')}\n})(module,module.exports,require,process);${merge?`Object.assign(window.${global},module.exports)`:`window.${global}=module.exports`};})();`;
const assets={
 '/react.js':()=>browserBuild('react','react','React'),
 '/scheduler.js':()=>browserBuild('scheduler','scheduler','Scheduler'),
 '/react-dom.js':()=>browserBuild('react-dom','react-dom','ReactDOM',{react:'React'}),
 '/react-dom-client.js':()=>browserBuild('react-dom','react-dom-client','ReactDOM',{react:'React','react-dom':'ReactDOM',scheduler:'Scheduler'},true),
 '/client.js':()=>fs.readFileSync(fileURLToPath(new URL('../client.js',import.meta.url)),'utf8'),
};
if(process.env.ANDROID_PANEL_BASELINE_CLIENT)assets['/baseline-client.js']=()=>fs.readFileSync(process.env.ANDROID_PANEL_BASELINE_CLIENT,'utf8');
const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-model-visual-')));
const routes=[{id:'engineering',provider:'demo-provider',model:'Engineering model',status:'enabled',roles:['*'],qualityRank:20},{id:'review',provider:'demo-provider',model:'Review model',status:'enabled',roles:['*'],qualityRank:10}];
// Large catalog fixture keeps scroll verification reproducible without user models.
if(process.env.ANDROID_PANEL_PREVIEW_MODE==='many')routes.push(...Array.from({length:30},(_,i)=>({id:`extra-${i+1}`,provider:'demo-provider',model:`Extra model ${String(i+1).padStart(2,'0')}`,status:'enabled',roles:['*'],qualityRank:0})));
const blank=process.env.ANDROID_PANEL_PREVIEW_MODE==='blank';
if(!blank)fs.writeFileSync(path.join(workspace,'.android-team.json'),JSON.stringify({routing:{routes,defaultRouteId:'engineering',roleRoutes:{'qa-android':'review',evaluator:'review'},backupRouteIds:['review'],allowCurrentSessionFallback:true}}));
const agent={id:'visual-root',model:{current:()=>routes[0]},session:{header:{id:'visual-root'},snapshotEvents:()=>blank?[]:[{type:'subagent/model-selection-policy',data:{allowedModels:routes}}],requestHeader:()=>blank?undefined:({config:routes[0]})}};
let command;
apply({androidModelConcurrency:memoryConcurrency(),commands:{register(value){command=value;return()=>{};}},agents:{currentInitiator:()=>null},workingDirectory:{get:()=>workspace},agentPresets:{presetForSession:()=> 'fused-android-lead-v0001'},modelController:{catalog:async()=>({groups:[{id:'demo-provider',models:[...routes.map(row=>({id:row.model})),{id:'Catalog model (not authorized)'}]}],failures:[]})},effect:fn=>fn()});
const html=`<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Android 团队模型配置 · 隔离验证</title><style>
:root{--dsw-alias-label-primary:#20232b;--dsw-alias-label-secondary:#667085;--dsw-alias-border-l1:#d8dce5;--dsw-alias-border-l2:#c6ccd6;--dsw-alias-bg-layer-1:#f7f8fa;--dsw-alias-bg-layer-2:#eef0f4;--dsw-alias-bg-base:#fff;--dsw-alias-brand-primary:#315df7;--dsw-alias-state-error-primary:#b42318;--dsw-alias-state-success-primary:#14804a}html[data-theme=dark]{--dsw-alias-label-primary:#e7eaf0;--dsw-alias-label-secondary:#9da7b8;--dsw-alias-border-l1:#343b48;--dsw-alias-border-l2:#4b5565;--dsw-alias-bg-layer-1:#202631;--dsw-alias-bg-layer-2:#2b3341;--dsw-alias-bg-base:#151a22}body{margin:0;padding:22px;font-family:system-ui;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}main{max-width:900px;margin:auto}h1{font-size:20px}header{display:flex;justify-content:space-between;align-items:center}small{color:var(--dsw-alias-label-secondary)}button{padding:6px 12px}
/* Mirror DSH's slot flattening and nested column flex layout. A plain block
   wrapper masks the details-card shrink bug seen in the Desktop composer. */
.qa-scroll{display:flex;flex-direction:column;justify-content:center;height:calc(100vh - 140px);overflow:auto}.qa-seat{display:flex;flex:none;flex-direction:column;--dsh-composer-text-max-height:336px}.qa-stack{display:flex;flex-direction:column;gap:8px;padding-bottom:32px;--dsh-composer-side-clearance:16px;--dsh-composer-dock-inset:8px;--dsh-composer-card-max-width:900px}.qa-brand{height:100%;min-width:0;display:flex;align-items:center;justify-content:center;padding:0 24px}.qa-headline{font-size:26px;line-height:32px;padding-bottom:12px}.qa-workspace{height:28px;flex:none;padding:0 20px}.qa-slot{display:contents}.qa-input{flex:none;box-sizing:border-box;height:116px;padding:16px;margin:0 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:24px;background:var(--dsw-alias-bg-base)}html[data-phase=active] .qa-scroll{justify-content:flex-start}html[data-phase=active] .qa-seat{margin-top:auto}html[data-phase=active] .qa-brand,html[data-phase=active] .qa-workspace{display:none}
</style><main><header><h1>Android 团队模型配置</h1><button onclick="document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark'">切换明暗主题</button></header><p><small>隔离验证 · 合成模型目录 · 不调用模型或修改业务项目</small></p><div class="qa-scroll"><div class="qa-seat"><div class="qa-stack"><div class="qa-brand"><div class="qa-headline">Android 主控 · 新会话</div></div><div class="qa-workspace">隔离测试项目</div><div class="qa-slot" id="root"></div><div class="qa-input">输入框占位（不发送消息）</div></div></div></div></main><script src="/react.js"></script><script src="/scheduler.js"></script><script src="/react-dom.js"></script><script src="/react-dom-client.js"></script><script>
document.documentElement.dataset.phase=new URLSearchParams(location.search).get('phase')||'hero';
const dictionaries={};window.__ModuleLoader__={load(definition){const plugin=definition.factory(name=>name==='react'?React:null);plugin.apply({effect:fn=>fn(),locale:{register(ns,values){Object.assign(dictionaries,values);return()=>{};},bind:()=>key=>dictionaries.zh[key],subscribe:()=>()=>{},getSnapshot:()=> 'zh'},slots:{inject:(_name,fn)=>fn(),register:(_config,render)=>{ReactDOM.createRoot(document.getElementById('root')).render(render({sessionId:'visual-root',useSession:fn=>fn({subagent:null}),useProjection:key=>key==='agentPreset'?'fused-android-lead-v0001':{next:null,lastUsed:null},useAccess:()=>true}));return()=>{};}},remote:{commands:{execute:async(_id,input)=>{const response=await fetch('/command',{method:'POST',body:input});return response.json();}}}});}};
</script><script src="/client.js"></script></html>`;
const server=http.createServer(async(req,res)=>{
 if(new URL(req.url,'http://localhost').pathname==='/'&&req.method==='GET'){res.setHeader('content-type','text/html; charset=utf-8');res.end(assets['/baseline-client.js']&&new URL(req.url,'http://localhost').searchParams.has('baseline')?html.replace('src="/client.js"','src="/baseline-client.js"'):html);return;}
 if(assets[req.url]&&req.method==='GET'){res.setHeader('content-type','text/javascript');res.end(assets[req.url]());return;}
 if(req.url==='/command'&&req.method==='POST'){
  let body='';for await(const chunk of req){body+=chunk;if(body.length>140000){res.writeHead(413);res.end();return;}}
  const result=await command.handler({agent,rawInput:body.slice('/android-model-pool '.length),signal:new AbortController().signal});res.setHeader('content-type','application/json');res.end(JSON.stringify({ok:true,value:{result}}));return;
 }
 res.writeHead(404);res.end();
});
server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:`http://127.0.0.1:${server.address().port}`,workspace})));
function stop(){server.close(()=>{fs.rmSync(workspace,{recursive:true,force:true});process.exit(0);});}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
