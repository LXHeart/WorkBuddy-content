import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { projectTests, runProjectTest, projectTestResult, assertNoProjectTest, projectTestControl } from '../runtime/project-tests.mjs';
import { parseDartOutput } from '../runtime/test-output.mjs';
import { nativeTestShell } from './native-shell-fixture.mjs';

function fixture(t) {
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-project-test-')));
 t.after(()=>fs.rmSync(workspace,{recursive:true,force:true}));
 fs.mkdirSync(path.join(workspace,'app/test'),{recursive:true});
 fs.writeFileSync(path.join(workspace,'app/pubspec.yaml'),'name: test_app\ndependencies:\n  flutter:\n    sdk: flutter\n');
 fs.writeFileSync(path.join(workspace,'app/test/unit_test.dart'),'// fixture');
 const state={attempts:{}},calls=[];
 const agent={id:'root',session:{header:{id:'root'}}};
 const runtime={workspace,ctx:{shell:{resolve:s=>(calls.push(s),s),execute:async()=>({result:async()=>({exitCode:0,stdout:{text:'{"type":"done","success":true}'},stderr:{text:''}})})}},pending:new Set(),assertOpen(){},assertLead(a){assert.equal(a.id,'root');},signal:s=>s??new AbortController().signal,
 controller:{getState:()=>state,store:{read:f=>structuredClone(f(state)),transaction:f=>f(state)}}};
 runtime.ctx.shellEnv={collect:()=>({DSH_SESSION_ID:agent.id})};
 return {runtime,agent,workspace,state,calls};
}

test('Flutter commands execute through native shell with session policy and structured streams',async t=>{
 const f=fixture(t);const policy={mode:'workspace-write',workspaceRoot:f.workspace};
 f.runtime.ctx.shell.sandboxMode='workspace-write';
 f.runtime.ctx.sandboxPolicy={resolve:({session})=>(assert.equal(session,f.agent.session),policy)};
 assert.deepEqual(projectTests(f.runtime,f.agent,{workdir:'app'}).recipes.map(r=>r.id),['analyze','test','build-debug','device-test']);
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'test/unit_test.dart'});
 assert.equal(run.passed,true);assert.equal(run.code,0);assert.match(run.stdout,/success/);
 assert.equal(f.calls[0].command,"'flutter' 'test' '--no-pub' '--reporter' 'json' 'test/unit_test.dart'");
 assert.equal(f.calls[0].sandboxPolicy,policy);assert.equal(f.calls[0].workdir,path.join(f.workspace,'app'));
 assert.equal(f.runtime.pending.size,0);
 assert.match(projectTestResult(f.runtime,f.agent,{id:run.id,view:'output'}).output,/success/);
 assert.throws(()=>projectTestResult(f.runtime,{id:'stranger'},{id:run.id}),/does not belong/);
});

test('failure, cancellation, scope and overlapping writers never become test PASS',async t=>{
 const f=fixture(t);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'missing'}),/Unknown project test/);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'../outside',checkId:'test'}),/OUTSIDE/);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'../outside.dart'}),/inside the project/);
 f.runtime.ctx.shell.execute=async()=>({result:async()=>({exitCode:1,stdout:{text:'x'.repeat(15000)},stderr:{text:'assertion failed'}})});
 const failed=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});
 assert.equal(failed.passed,false);assert.equal(failed.stdout.length,2000);
 const page=projectTestResult(f.runtime,f.agent,{id:failed.id,view:'output',limit:6000});assert.equal(page.nextOffset,6000);
 f.runtime.ctx.shell.execute=async()=>{throw new Error('unusable shell');};
 const absent=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});assert.equal(absent.status,'not_started');
 assert.doesNotThrow(()=>assertNoProjectTest(f.runtime,['app/test/new.dart']));
 f.runtime.ctx.shell.execute=async()=>({result:async()=>({exitCode:null,timedOut:true,stdout:{text:''},stderr:{text:''}})});
 const timeout=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});assert.equal(timeout.status,'unknown');assert.equal(timeout.passed,false);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'}),/PROJECT_TEST_BUSY/);
 assert.throws(()=>assertNoProjectTest(f.runtime,['app/test/new.dart']),/PROJECT_TEST_BUSY/);
});

let host;
if(process.env.DSH_PACKAGE_ROOT){
 const require=createRequire(path.join(process.env.DSH_PACKAGE_ROOT,'package.json'));
 host=Object.assign({},...await Promise.all(['cordis','dsh-subprocess-local','dsh-bash-local'].map(n=>import(require.resolve('@deepseek-ai/'+n)))));
}
test('installed DSH shell actually runs a project check and records its real exit code',{skip:!host},async t=>{
 const f=fixture(t),ctx=new host.Context();new host.LocalSubprocessRuntime(ctx);
 const cell=v=>({get:()=>v});new host.LocalBashExecutor(ctx,{cwd:cell(f.workspace),timeoutMs:cell(10000),maxTimeoutMs:cell(300000),maxOutputBytes:cell(64000),maxSpillBytes:cell(1000000),graceMs:cell(500)});
 t.after(()=>ctx.fiber.dispose());f.runtime.ctx={shell:nativeTestShell(ctx.shell),shellEnv:{collect:()=>({})}};
 fs.mkdirSync(path.join(f.workspace,'node-app'));
 fs.writeFileSync(path.join(f.workspace,'node-app/package.json'),JSON.stringify({scripts:{test:'node -e "console.log(\'native-project-test-ok\'); process.exit(7)"'}}));
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'node-app',checkId:'npm-test',timeoutMs:10000});
 assert.equal(run.status,'exited');assert.equal(run.code,7);assert.equal(run.passed,false);assert.match(run.stdout,/native-project-test-ok/);
});

test('Dart JSON keeps early and late failures, stack traces and honest incomplete status',()=>{
 const rows=[{type:'suite',suite:{id:0,path:'test/first_test.dart'}},{type:'testStart',test:{id:1,suiteID:0,name:'early regression'}},
  {type:'error',testID:1,error:'Expected: true, Actual: false',stackTrace:'first_test.dart:12'},
  {type:'testDone',testID:1,result:'failure',hidden:false,skipped:false},
  ...Array.from({length:1500},(_,i)=>[{type:'testStart',test:{id:i+2,suiteID:0,name:`case ${i}`}},{type:'testDone',testID:i+2,result:'success',hidden:false,skipped:false}]).flat(),
  {type:'testStart',test:{id:2000,suiteID:0,name:'last regression'}},{type:'error',testID:2000,error:'late error'},
  {type:'testDone',testID:2000,result:'error'},{type:'done',success:false}];
 const output=rows.map(JSON.stringify).join('\n'),result=parseDartOutput(output);
 assert.equal(result.complete,true);assert.equal(result.passed,1500);assert.equal(result.failed,2);
 assert.equal(result.failures[0].name,'early regression');assert.match(result.failures[0].errors[0].stackTrace,/12/);
 assert.equal(parseDartOutput(output,{complete:false}).complete,false);
 assert.equal(parseDartOutput(rows.slice(0,-1).map(JSON.stringify).join('\n')).complete,false);
});

test('full output survives native tail truncation and stays out of controller state; assigned QA can read it',async t=>{
 const f=fixture(t),spill=path.join(f.workspace,'native-spill.log');
 const output=[{type:'suite',suite:{id:0,path:'test/unit_test.dart'}},{type:'testStart',test:{id:1,suiteID:0,name:'first failed test'}},
  {type:'error',testID:1,error:'Expected A, Actual B'},{type:'testDone',testID:1,result:'failure'},
  ...Array.from({length:2000},()=>({type:'print',message:'noise'.repeat(20)})),{type:'done',success:false}].map(JSON.stringify).join('\n');
 fs.writeFileSync(spill,output);
 f.runtime.ctx.shell.execute=async()=>({result:async()=>({exitCode:1,stdout:{text:output.slice(-100),truncated:true,spillPath:spill},stderr:{text:''}})});
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',targets:['test/','test/unit_test.dart']});
 assert.equal(run.outputTruncated,false);assert.equal(run.testSummary.failed,1);assert.equal(run.testSummary.complete,true);
 assert.ok(JSON.stringify(f.state).length<8000);assert.ok(JSON.stringify(run).length<5000);
 const assigned={id:'qa',session:{header:{parentSession:'root'}}};
 f.runtime.forAgent=()=>({taskId:'review',parentSessionId:'root',roleId:'qa-cases'});
 let ids=[run.id];f.runtime.controller.getTask=()=>({testRunIds:ids});f.runtime.role=()=>({group:'qa'});
 const page=projectTestResult(f.runtime,assigned,{id:run.id,view:'failures'});
 assert.equal(page.failures[0].name,'first failed test');assert.equal(page.nextOffset,null);
 assert.match(projectTestResult(f.runtime,assigned,{id:run.id,view:'output',limit:1000}).output,/Expected A/);
 f.runtime.role=()=>({group:'engineering'});assert.equal(projectTestResult(f.runtime,assigned,{id:run.id}).id,run.id);
 ids=[];assert.throws(()=>projectTestResult(f.runtime,assigned,{id:run.id}),/delegate testRunIds/);
 const file=f.state.projectTestRuns[run.id].outputFiles.stdout.path;
 fs.appendFileSync(path.join(f.workspace,file),'tampered');
 assert.throws(()=>projectTestResult(f.runtime,f.agent,{id:run.id,view:'output'}),/hash mismatch/);
});

test('directory and multiple targets are validated before running, including forbidden paths',async t=>{
 const f=fixture(t);
 await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'test'});
 assert.match(f.calls[0].command,/'test'$/);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'test',targets:['test']}),/not both/);
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'test/unit_test.dart test/second.dart'}),/use targets/);
 fs.symlinkSync('test',path.join(f.workspace,'app/link'));
 await assert.rejects(runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'link/unit_test.dart'}),/SYMLINK/);
});

test('another project writer yields one durable deferred check instead of mutual waiting',async t=>{
 const f=fixture(t);f.state.attempts.other={id:'other',sourceWritesHeld:true};
 f.runtime.controller.getTask=()=>({scope:{write:['app/test/']}});
 const request=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});
 assert.equal(request.status,'deferred');assert.equal(f.calls.length,0);
 await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});
 assert.equal(Object.keys(f.state.projectTestRequests).length,1);
 f.state.attempts.other.sourceWritesHeld=false;
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});
 assert.equal(f.state.projectTestRequests[request.id].runId,run.id);
 assert.equal(f.state.projectTestRequests[request.id].status,'exited');
});

test('optional absent Cordis services never fall through to undeclared property access',t=>{
 const f=fixture(t);f.runtime.ctx=new Proxy({get:()=>undefined},{get(target,key){if(key==='get')return target.get;throw new Error('without inject');}});
 assert.equal(projectTests(f.runtime,f.agent,{workdir:'app'}).available,false);
});

if(process.env.ANDROID_FLUTTER_PROBE==='1')test('real Flutter directory run retains both failing cases through the native Host',{skip:!host},async t=>{
 const f=fixture(t),dir=path.join(f.workspace,'app');
 fs.writeFileSync(path.join(dir,'pubspec.yaml'),"name: android_host_probe\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\ndependencies:\n  flutter:\n    sdk: flutter\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n");
 fs.writeFileSync(path.join(dir,'test/unit_test.dart'),"import 'package:flutter_test/flutter_test.dart';\nvoid main() { test('early failing case', () => expect(1, 2)); test('passing case', () => expect(1, 1)); test('late failing case', () => expect(3, 4)); }\n");
 const get=spawnSync('flutter',['pub','get','--offline'],{cwd:dir,encoding:'utf8',timeout:60000});assert.equal(get.status,0,get.stderr);
 const ctx=new host.Context();new host.LocalSubprocessRuntime(ctx);const cell=v=>({get:()=>v});
 new host.LocalBashExecutor(ctx,{cwd:cell(dir),timeoutMs:cell(60000),maxTimeoutMs:cell(300000),maxOutputBytes:cell(200),maxSpillBytes:cell(1000000),graceMs:cell(500)});
 t.after(()=>ctx.fiber.dispose());f.runtime.ctx={shell:nativeTestShell(ctx.shell),shellEnv:{collect:()=>({})}};
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',target:'test',timeoutMs:60000});
 assert.equal(run.code,1,JSON.stringify(run));assert.equal(run.status,'exited');assert.equal(run.testSummary.complete,true);
 assert.equal(run.testSummary.passed,1);assert.equal(run.testSummary.failed,2);
 assert.deepEqual(projectTestResult(f.runtime,f.agent,{id:run.id,view:'failures'}).failures.map(f=>f.name),['early failing case','late failing case']);
});

test('long checks outlive the tool call, retain their lease, and settle exactly once',async t=>{
 const f=fixture(t);let finish;let nativeSignal;
 f.runtime.ctx.shell.resolve=s=>(nativeSignal=s.signal,s);
 f.runtime.ctx.shell.execute=async()=>({status:'running',result:()=>new Promise(resolve=>{finish=resolve;})});
 const outer=new AbortController();
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test',waitMs:0},outer.signal);
 assert.equal(run.status,'running');outer.abort();assert.equal(nativeSignal.aborted,false);
 assert.throws(()=>assertNoProjectTest(f.runtime,['app/test/']),/PROJECT_TEST_BUSY/);
 assert.equal((await projectTestControl(f.runtime,f.agent,{id:run.id})).liveHandle,true);
 finish({exitCode:0,stdout:{text:'{"type":"done","success":true}'},stderr:{text:''}});
 await Promise.all([...f.runtime.pending]);
 assert.equal(projectTestResult(f.runtime,f.agent,{id:run.id}).passed,true);
 assert.equal((await projectTestControl(f.runtime,f.agent,{id:run.id})).liveHandle,false);
 assert.equal(Object.keys(f.state.projectTestRuns).length,1);
});

test('exit zero without a completed Dart reporter cannot pass; control cannot release legacy unknown',async t=>{
 const f=fixture(t);f.runtime.ctx.shell.execute=async()=>({result:async()=>({exitCode:0,stdout:{text:'{"type":"testStart","test":{"id":1}}'},stderr:{text:''}})});
 const run=await runProjectTest(f.runtime,f.agent,{workdir:'app',checkId:'test'});assert.equal(run.passed,false);assert.equal(run.status,'exited');
 f.state.projectTestRuns[run.id].status='unknown';
 const result=await projectTestControl(f.runtime,f.agent,{id:run.id,operation:'cancel'});assert.equal(result.canRelease,false);assert.equal(result.cancelRequested,false);
 await assert.rejects(projectTestControl(f.runtime,{id:'stranger'},{id:run.id}),/Only the test owner/);
});

test('workspace lead can inspect foreign active test locks without reading logs or cancelling',async t=>{
 const f=fixture(t);f.state.projectTestRuns={old:{id:'old',owner:'old-child',parentId:'old-root',workdir:'app',checkId:'test',status:'unknown',stdout:'PRIVATE_OLD_LOG',error:'PRIVATE_ERROR'}};
 f.runtime.ctx.shell.execute=async()=>({result:async()=>({exitCode:0,stdout:JSON.stringify({available:true,processes:[],complete:true,proof:false}),stderr:''})});
 const before=JSON.stringify(f.state);
 const result=await projectTestControl(f.runtime,f.agent,{id:'old',operation:'inspect'});
 assert.equal(result.owner,'old-child');assert.equal(result.parentId,'old-root');assert.equal(result.canRelease,false);assert.equal(result.canCancel,false);
 assert.equal(result.recovery.kind,'host-maintenance-required');assert.ok(!JSON.stringify(result).includes('PRIVATE'));
 assert.equal(JSON.stringify(f.state),before);
 await assert.rejects(projectTestControl(f.runtime,f.agent,{id:'old',operation:'cancel'}),/Only the test owner/);
 await assert.rejects(projectTestControl(f.runtime,{id:'qa',session:{header:{parentSession:'root'}}},{id:'old'}),/Only the test owner/);
 f.state.projectTestRuns.old.status='exited';
 await assert.rejects(projectTestControl(f.runtime,f.agent,{id:'old'}),/Only the test owner/);
 assert.throws(()=>projectTestResult(f.runtime,f.agent,{id:'old'}),/does not belong/);
});
