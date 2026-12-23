import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { canonical, inScope, hash } from './evidence.mjs';
import { optionalService as service } from './host-services.mjs';
import { redactData, redactText } from '../lib/redaction.mjs';
import { assertTestResultReader } from './project-tests.mjs';
const readOnlyMobile=new Set(['mobile_list_elements_on_screen','mobile_take_screenshot','mobile_get_device_logs','mobile_get_screen_size']);
const hostScript=fileURLToPath(new URL('./android-device-host.mjs',import.meta.url));
const quote=s=>"'"+String(s).replaceAll("'","'\\''")+"'";
export const mobileTools=new Set(['mobile_list_elements_on_screen','mobile_take_screenshot','mobile_click_on_screen_at_coordinates','mobile_type_keys','mobile_swipe_on_screen','mobile_press_button','mobile_launch_app','mobile_terminate_app','mobile_install_app','mobile_get_device_logs','mobile_get_screen_size']);
function actor(runtime,agent){
 runtime.assertOpen();if(runtime.validationParent)throw new Error('Devices cannot be used in isolated candidate comparisons');
 if(!agent.session.header.parentSession){runtime.assertLead(agent);return null;}
 const a=runtime.forAgent(agent);if(!['engineering','qa'].includes(runtime.role(a.roleId).group)||!['registered','running'].includes(a.runStatus))throw new Error('Device operations require a live engineering/QA task');return a;
}
export async function hostOperation(runtime,agent,input,signal){
 const shell=service(runtime.ctx,'shell'),env=service(runtime.ctx,'shellEnv'),policies=service(runtime.ctx,'sandboxPolicy');
 if(!shell||!env||(shell.sandboxMode!==undefined&&!policies))throw new Error('Host command services unavailable');
 const combined=runtime.signal(signal),policy=policies?.resolve({session:agent.session});
 const spec=shell.resolve({command:[process.execPath,hostScript,JSON.stringify(input)].map(quote).join(' '),workdir:runtime.workspace,timeoutMs:55000,stdoutMaxBytes:24*1024*1024,signal:combined,env:{...(process.versions.electron?{ELECTRON_RUN_AS_NODE:'1'}:{})},dshEnv:env.collect({agent,signal:combined}),...(policy?{sandboxPolicy:policy}:{})});
 const h=await shell.execute(spec),job=h.result();runtime.pending.add(job);let r;
 try{r=await job;}finally{runtime.pending.delete(job);}
 if(r.aborted||r.timedOut||r.signal||(r.code??r.exitCode)!==0)throw new Error(`Device operation did not complete: ${redactText(typeof r.stderr==='string'?r.stderr:r.stderr?.text??'').slice(-1000)}`);
 let text=typeof r.stdout==='string'?r.stdout:r.stdout?.text??'';
 if(r.stdout?.truncated){if(!r.stdout.spillPath)throw new Error('Device output truncated');const fd=fs.openSync(r.stdout.spillPath,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{if(fs.fstatSync(fd).size>24*1024*1024)throw new Error('Device output too large');text=fs.readFileSync(fd,'utf8');}finally{fs.closeSync(fd);}}
 return JSON.parse(text);
}
function leaseFile(runtime,device){
 if(typeof device!=='string'||!device||device.length>200)throw new Error('Explicit discovered device id required');
 const dir=runtime.deviceLeaseRoot??path.join(os.homedir(),'.dsh/android-device-leases');fs.mkdirSync(dir,{recursive:true,mode:0o700});
 return path.join(dir,hash(device)+'.json');
}
function readLease(runtime,device){try{return JSON.parse(fs.readFileSync(leaseFile(runtime,device),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function saveLease(runtime,lease){fs.writeFileSync(leaseFile(runtime,lease.device),JSON.stringify(lease),{mode:0o600});}
export function requireDeviceLease(runtime,agent,device){
 actor(runtime,agent);const lease=readLease(runtime,device);
 if(!lease||lease.owner!==agent.id||lease.workspace!==runtime.workspace)throw new Error('DEVICE_BUSY_OR_UNCLAIMED: claim this serial first; the prior operator must release it');
 if(lease.inFlight||lease.uncertain)throw new Error('DEVICE_UNKNOWN_OR_BUSY: inspect the recorded operation before handoff; do not repeat a write');
 return lease;
}
function record(runtime,agent,attempt,input,result){
 const id=randomUUID(),directory=canonical(runtime.workspace,'.dsh/android-team/device-output');fs.mkdirSync(directory,{recursive:true,mode:0o700});
 const images=[];const safe={...result,content:(result.content??[]).map(b=>{
  if(b.type!=='image')return b.type==='text'?{type:'text',text:redactText(b.text)}:{type:b.type};
  if(!['image/png','image/jpeg'].includes(b.mimeType))throw new Error('Unsupported device screenshot encoding');
  const data=Buffer.from(b.data,'base64');if(data.length>16*1024*1024)throw new Error('Screenshot too large');
  const file=canonical(runtime.workspace,path.join(directory,`${id}-${images.length}.${b.mimeType==='image/png'?'png':'jpg'}`));fs.writeFileSync(file,data,{flag:'wx',mode:0o600});
  const image={path:path.relative(runtime.workspace,file),hash:hash(data),mimeType:b.mimeType};images.push(image);return {type:'image',...image};
 })};
 const text=JSON.stringify(redactData(safe)),file=canonical(runtime.workspace,path.join(directory,id+'.json'));fs.writeFileSync(file,text,{flag:'wx',mode:0o600});
 const row={id,owner:agent.id,parentId:attempt?.parentSessionId??agent.id,attemptId:attempt?.id??null,device:input.device??input.arguments?.device??null,operation:input.tool??input.operation,at:Date.now(),ok:!result.isError,artifact:{path:path.relative(runtime.workspace,file),hash:hash(text)},images};
 runtime.controller.store.transaction(s=>{s.deviceRuns??={};s.deviceRuns[id]=row;});
 if(attempt)runtime.controller.appendEvidence(attempt.id,{kind:'device-operation',...row});
 return {...row,result:JSON.parse(text.length<=5000?text:JSON.stringify({preview:text.slice(0,5000),truncated:true})),next:'Operation receipt is not business acceptance. Inspect postconditions and attach the run id to TC/AC evidence.'};
}
export async function deviceOperation(runtime,agent,input,signal){
 const attempt=actor(runtime,agent),op=input.operation;
 if(op==='environment')return hostOperation(runtime,agent,{operation:op},signal);
 if(['start','connect'].includes(op)){runtime.assertLead(agent);return record(runtime,agent,null,input,await hostOperation(runtime,agent,input,signal));}
 if(op==='info')return hostOperation(runtime,agent,{operation:op,device:input.device},signal);
 if(op==='tools'){
  const result=await hostOperation(runtime,agent,{operation:'mcp',method:'tools/list',params:{}},signal);
  const tools=result.tools.filter(t=>mobileTools.has(t.name)&&(!input.tool||t.name===input.tool));
  return input.tool?{tools:tools.map(({name,inputSchema})=>({name,inputSchema}))}:{tools:tools.map(t=>t.name),next:'Request tools with tool=<name> for its exact input schema. Use explicit serial; claim first. This bridge uses coordinates, not session-local element refs. Logs use a bounded ADB snapshot for the claimed app; omit filter/saveTo.'};
 }
 if(op==='claim'){
  if(!/^[a-zA-Z][\w]*(?:\.[\w]+)+$/.test(input.packageName??''))throw new Error('Claim requires the authorized test application packageName');
  if(attempt&&!runtime.controller.getTask(attempt.taskId).resources?.includes('device:'+input.device))throw new Error('Delegate resources=[device:<serial>] in the task');
  const info=await hostOperation(runtime,agent,{operation:'info',device:input.device},signal);if(!info.bootCompleted)throw new Error('Android is still booting');
  const discovery=await hostOperation(runtime,agent,{operation:'mcp',method:'tools/call',params:{name:'mobile_list_available_devices',arguments:{}}},signal);
  const devices=(discovery.content??[]).flatMap(b=>{try{return JSON.parse(b.text).devices??[];}catch{return [];}});
  const matches=devices.filter(d=>String(d.platform??d.os??'').toLowerCase()==='android'&&(d.id===input.device||(info.avd&&d.id===info.avd)));
  if(matches.length!==1)throw new Error('Mobile MCP must discover this exact local Android device before claim');
  const mcpDevice=matches[0].id;
  const lease={device:input.device,owner:agent.id,workspace:runtime.workspace,parentId:attempt?.parentSessionId??agent.id,packageName:input.packageName,mcpDevice,info,token:randomUUID(),at:Date.now(),inFlight:null,uncertain:false};
  const old=readLease(runtime,input.device);if(old){if(old.owner===agent.id&&old.workspace===runtime.workspace&&old.packageName===input.packageName&&!old.inFlight&&!old.uncertain)return old;throw new Error('DEVICE_BUSY_OR_UNKNOWN: prior operator must explicitly release; no expiry takeover');}
  fs.writeFileSync(leaseFile(runtime,input.device),JSON.stringify(lease),{flag:'wx',mode:0o600});return lease;
 }
 if(op==='recover-read'){
  const lease=readLease(runtime,input.device);
  if(!lease||lease.owner!==agent.id||lease.workspace!==runtime.workspace||!lease.uncertain||!readOnlyMobile.has(lease.inFlight?.tool))throw new Error('Only this operator can acknowledge a failed read-only operation; writes stay quarantined');
  const result=record(runtime,agent,attempt,input,{recoveredRead:lease.inFlight,error:lease.error,reason:'Read-only operation cannot have pending application writes'});
  lease.inFlight=null;lease.uncertain=false;lease.lastRunId=result.id;saveLease(runtime,lease);return result;
 }
 if(op==='lease')return readLease(runtime,input.device)?{...readLease(runtime,input.device),token:undefined}: {device:input.device,status:'free'};
 if(op==='release'){
  const lease=requireDeviceLease(runtime,agent,input.device);if(typeof input.handoff!=='string'||!input.handoff.trim())throw new Error('Record current screen, test data and pending actions in handoff');
  const result=record(runtime,agent,attempt,input,{released:true,device:input.device,handoff:input.handoff,packageName:lease.packageName});fs.unlinkSync(leaseFile(runtime,input.device));return result;
 }
 throw new Error('Unsupported device operation');
}
export async function mobileOperation(runtime,agent,{device,tool,arguments:args={}},signal){
 const attempt=actor(runtime,agent);if(!mobileTools.has(tool))throw new Error('Unsupported Mobile MCP operation; call android_device tools');
 const lease=requireDeviceLease(runtime,agent,device);
 const liveInfo=await hostOperation(runtime,agent,{operation:'info',device},signal);
 if(!liveInfo.bootCompleted||liveInfo.avd!==lease.info.avd||liveInfo.fingerprint!==lease.info.fingerprint)throw new Error('Device identity changed; release and rediscover before testing');
 if(args.device!==undefined&&args.device!==device)throw new Error('Device argument mismatch');
 if(args.ref!==undefined)throw new Error('Element refs are connection-local. Re-read the current hierarchy and use x/y coordinates in this bridge.');
 if(args.saveTo!==undefined)throw new Error('Output paths are managed by the Host; use take_screenshot or logs without saveTo');
 const parameters={...args,device:lease.mcpDevice};let installedArtifact;
 if(['mobile_launch_app','mobile_terminate_app'].includes(tool)){
  if(args.packageName!==lease.packageName)throw new Error('App must match the claimed test package');
 }
 if(tool==='mobile_get_device_logs'){
  if(args.filter?.length)throw new Error('This bridge returns bounded logcat snapshots scoped to the claimed app PID; omit filter');
  parameters.limit=Math.min(args.limit??100,500);
 }
 if(tool==='mobile_install_app'){
  const file=canonical(runtime.workspace,args.path??'');if(!file.endsWith('.apk')||!fs.statSync(file).isFile())throw new Error('Install requires a workspace APK');
  if(attempt){const task=runtime.controller.getTask(attempt.taskId);if(!inScope(runtime.workspace,file,[...task.scope.read,...task.scope.write])||inScope(runtime.workspace,file,task.scope.forbid))throw new Error('APK outside task scope');}
  const apk=await hostOperation(runtime,agent,{operation:'apk-info',path:file},signal);if(apk.packageName!==lease.packageName)throw new Error('APK package does not match the claimed application');
  parameters.path=file;installedArtifact={...apk,path:path.relative(runtime.workspace,file),sha256:hash(fs.readFileSync(file))};
 }
 if(requireDeviceLease(runtime,agent,device).token!==lease.token)throw new Error('Device lease changed during preflight');
 // Synchronous persistent reservation before the first asynchronous device action.
 lease.inFlight={id:randomUUID(),tool,startedAt:Date.now()};saveLease(runtime,lease);
 try{
  const result=await hostOperation(runtime,agent,tool==='mobile_get_device_logs'?{operation:'logs',device,packageName:lease.packageName,limit:parameters.limit}:{operation:'mcp',method:'tools/call',params:{name:tool,arguments:parameters}},signal);
  const receipt=record(runtime,agent,attempt,{device,tool},{...result,...(installedArtifact?{installedArtifact}:{})});lease.inFlight=null;lease.lastRunId=receipt.id;lease.uncertain=!!result.isError&&!readOnlyMobile.has(tool);saveLease(runtime,lease);return receipt;
 }catch(e){lease.uncertain=!readOnlyMobile.has(tool);lease.error=redactText(String(e));if(!lease.uncertain)lease.inFlight=null;saveLease(runtime,lease);throw e;}
}
export function deviceResult(runtime,agent,{id,offset=0,limit=6000}){
 const row=runtime.controller.store.read(s=>s.deviceRuns?.[id]);assertTestResultReader(runtime,agent,row);
 if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>12000)throw new Error('Invalid device output page');
 const text=fs.readFileSync(canonical(runtime.workspace,row.artifact.path),'utf8');if(hash(text)!==row.artifact.hash)throw new Error('Device artifact hash mismatch');
 return {...row,output:text.slice(offset,offset+limit),nextOffset:offset+limit<text.length?offset+limit:null};
}
export function deviceImageAllowed(runtime,agent,file){
 const rows=runtime.controller.store.read(s=>Object.values(s.deviceRuns??{}));
 for(const row of rows)for(const img of row.images??[])if(canonical(runtime.workspace,img.path)===file){assertTestResultReader(runtime,agent,row);if(hash(fs.readFileSync(file))!==img.hash)throw new Error('Device image hash mismatch');return true;}
 return false;
}

export function reserveDeviceTest(runtime,agent,device,id){
 const lease=requireDeviceLease(runtime,agent,device);lease.inFlight={id,tool:'flutter-device-test',startedAt:Date.now()};saveLease(runtime,lease);
}
export function finishDeviceTest(runtime,agent,device,id,status){
 const lease=readLease(runtime,device);if(!lease||lease.owner!==agent.id||lease.workspace!==runtime.workspace||lease.inFlight?.id!==id)throw new Error('Device test lease changed');
 if(['exited','not_started'].includes(status)){lease.inFlight=null;lease.lastRunId=id;}else lease.uncertain=true;
 saveLease(runtime,lease);
}
