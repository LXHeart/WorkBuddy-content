import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deviceOperation, mobileOperation, deviceResult, deviceImageAllowed } from '../runtime/devices.mjs';
import { parseDevices } from '../runtime/android-device-host.mjs';
function fixture(t){
 const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-device-test-')));t.after(()=>fs.rmSync(workspace,{force:true,recursive:true}));const state={},calls=[];
 const agent={id:'lead',session:{header:{}}};
 const f={state,calls,agent,workspace,respond:input=>input.operation==='info'?{device:input.device,bootCompleted:true}:input.method==='tools/list'?{tools:[{name:'mobile_take_screenshot',inputSchema:{type:'object'}},{name:'mobile_uninstall_app'}]}:{content:[{type:'text',text:JSON.stringify({devices:[{id:'emulator-5554',platform:'android'},{id:'USB-123',platform:'android'}]})}]}};
 f.runtime={workspace,deviceLeaseRoot:path.join(workspace,'leases'),assertOpen(){},assertLead:a=>assert.equal(a,agent),signal:s=>s??new AbortController().signal,pending:new Set(),controller:{store:{read:fn=>structuredClone(fn(state)),transaction:fn=>fn(state)}},ctx:{shellEnv:{collect:()=>({})},shell:{resolve:s=>{calls.push(s);return s;},execute:async spec=>({result:async()=>({exitCode:0,stdout:{text:JSON.stringify(await f.respond(JSON.parse(spec.command.match(/'(\{.*\})'$/)[1].replaceAll("'\\''","'"))))},stderr:{text:''}})})}}};return f;
}
const claim=f=>deviceOperation(f.runtime,f.agent,{operation:'claim',device:'emulator-5554',packageName:'org.example.probe'});
test('ADB discovery distinguishes physical, unauthorized, offline and emulator serials',()=>{
 assert.deepEqual(parseDevices('List of devices attached\nemulator-5554 device model:Pixel\nUSB-123 unauthorized\n10.0.0.2:1234 offline\n').map(x=>[x.id,x.state,x.kind]),[['emulator-5554','device','emulator'],['USB-123','unauthorized','physical'],['10.0.0.2:1234','offline','physical']]);
});
test('local devices require matching ADB/MCP identity and an exclusive persistent owner',async t=>{
 const f=fixture(t);await claim(f);
 const another={...f.runtime,assertLead(){}};
 await assert.rejects(deviceOperation(another,{id:'another',session:{header:{}}},{operation:'claim',device:'emulator-5554',packageName:'org.example.probe'}),/BUSY/);
 assert.equal((await deviceOperation(f.runtime,f.agent,{operation:'tools'})).tools.includes('mobile_uninstall_app'),false);
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_launch_app',arguments:{packageName:'com.other.app'}}),/claimed/);
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_take_screenshot',arguments:{device:'USB-123'}}),/mismatch/);
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_click_on_screen_at_coordinates',arguments:{ref:'@e1'}}),/connection-local/);
 await deviceOperation(f.runtime,f.agent,{operation:'release',device:'emulator-5554',handoff:'Home; no test data or pending changes'});
 assert.equal((await deviceOperation(f.runtime,f.agent,{operation:'lease',device:'emulator-5554'})).status,'free');
});
test('screenshot evidence stays out of context, is reader bound and detects tampering',async t=>{
 const f=fixture(t);await claim(f);f.respond=input=>input.operation==='info'?{device:input.device,bootCompleted:true}:({content:[{type:'image',mimeType:'image/png',data:Buffer.from('image-fixture').toString('base64')}]});
 const r=await mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_take_screenshot'});assert.equal(r.images.length,1);assert.equal(JSON.stringify(r).includes('aW1hZ2Ut'),false);
 assert.equal(deviceImageAllowed(f.runtime,f.agent,path.join(f.workspace,r.images[0].path)),true);
 assert.throws(()=>deviceResult(f.runtime,{id:'other',session:{header:{}}},{id:r.id}),/reader/);
 fs.appendFileSync(path.join(f.workspace,r.images[0].path),'tamper');assert.throws(()=>deviceImageAllowed(f.runtime,f.agent,path.join(f.workspace,r.images[0].path)),/hash mismatch/);
});
test('in-flight and uncertain commands cannot be repeated or silently released',async t=>{
 const f=fixture(t);await claim(f);let finish;f.respond=input=>input.operation==='info'?{device:input.device,bootCompleted:true}:new Promise(resolve=>{finish=resolve;});
 const task=mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_type_keys',arguments:{text:'test'}});
 await new Promise(resolve=>setImmediate(resolve));
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_press_button',arguments:{button:'ENTER'}}),/BUSY/);
 finish({isError:true,content:[{type:'text',text:'device disconnected'}]});await task;
 await assert.rejects(deviceOperation(f.runtime,f.agent,{operation:'release',device:'emulator-5554',handoff:'unknown'}),/UNKNOWN/);
});
test('offline or mismatched device discovery never claims a phone',async t=>{
 const f=fixture(t);f.respond=()=>({bootCompleted:false});await assert.rejects(claim(f),/booting/);
 f.respond=i=>i.operation==='info'?{bootCompleted:true}:{content:[{type:'text',text:'{"devices":[{"id":"emulator-5554","platform":"ios"}]}'}]};await assert.rejects(claim(f),/exact local Android/);
});

test('physical Android follows the same explicit claim and does not fall back to an emulator',async t=>{
 const f=fixture(t);const lease=await deviceOperation(f.runtime,f.agent,{operation:'claim',device:'USB-123',packageName:'org.example.probe'});
 assert.equal(lease.device,'USB-123');assert.equal(lease.mcpDevice,'USB-123');
 const r=await mobileOperation(f.runtime,f.agent,{device:'USB-123',tool:'mobile_list_elements_on_screen'});assert.equal(r.device,'USB-123');
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_list_elements_on_screen'}),/UNCLAIMED/);
});

test('delegated device work requires the actual device resource and a live permitted role',async t=>{
 const f=fixture(t),child={id:'qa-child',session:{header:{parentSession:'lead'}}};let resources=[];
 f.runtime.forAgent=()=>({id:'attempt',taskId:'qa',parentSessionId:'lead',roleId:'qa',runStatus:'running'});f.runtime.role=()=>({group:'qa'});f.runtime.controller.getTask=()=>({resources});
 await assert.rejects(deviceOperation(f.runtime,child,{operation:'claim',device:'USB-123',packageName:'org.example.probe'}),/resources/);
 resources=['device:USB-123'];await deviceOperation(f.runtime,child,{operation:'claim',device:'USB-123',packageName:'org.example.probe'});
 f.runtime.role=()=>({group:'review'});await assert.rejects(mobileOperation(f.runtime,child,{device:'USB-123',tool:'mobile_list_elements_on_screen'}),/live engineering/);
});

test('instrumented Flutter test reserves the same device lease as UI operations',async t=>{
 const {runProjectTest,projectTestResult}=await import('../runtime/project-tests.mjs');
 const f=fixture(t);f.state.attempts={};f.runtime.controller.getState=()=>f.state;await claim(f);
 fs.mkdirSync(path.join(f.workspace,'integration_test'));fs.writeFileSync(path.join(f.workspace,'pubspec.yaml'),'name: probe\ndependencies:\n  flutter:\n    sdk: flutter\n');fs.writeFileSync(path.join(f.workspace,'integration_test/probe_test.dart'),'// probe');
 const old=f.runtime.ctx.shell;let finish;
 f.runtime.ctx.shell={resolve:s=>s,execute:async spec=>spec.command.includes("'flutter'")?{result:()=>new Promise(resolve=>{finish=resolve;})}:old.execute(spec)};
 const r=await runProjectTest(f.runtime,f.agent,{checkId:'device-test',target:'integration_test/probe_test.dart',device:'emulator-5554',waitMs:0});
 assert.equal(r.status,'running');assert.deepEqual(r.argv.slice(-2),['-d','emulator-5554']);
 await assert.rejects(mobileOperation(f.runtime,f.agent,{device:'emulator-5554',tool:'mobile_take_screenshot'}),/BUSY/);
 finish({exitCode:0,stdout:{text:'{"type":"done","success":true}'},stderr:{text:''}});await Promise.all([...f.runtime.pending]);
 assert.equal(projectTestResult(f.runtime,f.agent,{id:r.id}).passed,true);
 assert.equal((await deviceOperation(f.runtime,f.agent,{operation:'lease',device:'emulator-5554'})).inFlight,null);
});
