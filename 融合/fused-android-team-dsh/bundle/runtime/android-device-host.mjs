// Fixed host-side operations, launched through the DSH Session shell policy.
// No model-provided executable or arbitrary shell/ADB command is accepted.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
const home=os.homedir();
export function environment(){
 const sdk=[process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,path.join(home,'Library/Android/sdk'),path.join(home,'Android/Sdk')].find(p=>p&&fs.existsSync(path.join(p,'platform-tools','adb')));
 const mcp=process.env.ANDROID_TEAM_MCP_COMMAND||path.join(home,'.local/bin/fused-android-mcp');
 return {platform:process.platform,arch:process.arch,sdk:sdk??null,adb:sdk?path.join(sdk,'platform-tools/adb'):'adb',emulator:sdk?path.join(sdk,'emulator/emulator'):null,mcp:fs.existsSync(mcp)?mcp:null};
}
const run=(exe,args)=>execFileSync(exe,args,{encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
export function parseDevices(text){return text.split(/\r?\n/).filter(l=>l&&!l.startsWith('List ')&&!l.startsWith('*')).map(line=>{const [id,state,...meta]=line.trim().split(/\s+/);return {id,state,kind:id.startsWith('emulator-')?'emulator':'physical',details:meta.join(' ')};}).filter(x=>x.id&&x.state);}
export async function mobileRequest(command,method,params,timeoutMs=45000){
 const child=spawn(command,[],{stdio:['pipe','pipe','pipe'],env:{...process.env,MOBILEMCP_DISABLE_TELEMETRY:'1'}});
 let serial=0,bytes=0,stderr='';const pending=new Map();
 const rejectAll=error=>{for(const p of pending.values())p.reject(error);pending.clear();};
 child.on('error',rejectAll);child.on('exit',code=>rejectAll(new Error(`MCP exited ${code}: ${stderr.slice(-500)}`)));
 child.stderr.on('data',data=>{stderr=(stderr+data).slice(-2000);});
 const lines=readline.createInterface({input:child.stdout});
 lines.on('line',line=>{bytes+=Buffer.byteLength(line);if(bytes>24*1024*1024){rejectAll(new Error('MCP output exceeds 24 MiB'));child.kill();return;}let value;try{value=JSON.parse(line);}catch{return;}
  if(value.id!==undefined&&pending.has(value.id)){const p=pending.get(value.id);pending.delete(value.id);value.error?p.reject(new Error(JSON.stringify(value.error))):p.resolve(value.result);}
 });
 const request=(method,params)=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');});
 const timer=setTimeout(()=>{rejectAll(new Error('MCP request deadline exceeded; device state is uncertain'));child.kill('SIGTERM');},timeoutMs);
 try{
  await request('initialize',{protocolVersion:'2024-11-05',capabilities:{},clientInfo:{name:'fused-android-dsh',version:'0.5.0'}});
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  return await request(method,params);
 }finally{
  clearTimeout(timer);lines.close();child.stdin.end();child.kill('SIGTERM');
  await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();const timer=setTimeout(()=>{child.kill('SIGKILL');resolve();},1500);child.once('exit',()=>{clearTimeout(timer);resolve();});});
 }
}
const free=port=>new Promise(resolve=>{const server=net.createServer();server.once('error',()=>resolve(false));server.listen(port,'127.0.0.1',()=>server.close(()=>resolve(true)));});
export async function deviceHost(input){
 const env=environment();
 if(input.operation==='processes'){
  if(process.platform!=='darwin')return {available:false,reason:'cwd process inspection currently supports macOS'};
  const root=fs.realpathSync(input.workdir),pids=new Set();let current;
  let listing='';try{listing=run('/usr/sbin/lsof',['-nP','-a','-d','cwd','-F','pn']);}catch(e){if(e.status===1)listing=e.stdout||'';else throw e;}
  for(const line of listing.split('\n')){if(line.startsWith('p'))current=Number(line.slice(1));if(line.startsWith('n')&&(line.slice(1)===root||line.slice(1).startsWith(root+path.sep)))pids.add(current);}
  const rows=run('/bin/ps',['-axo','pid=,ppid=,etime=,comm=']).split('\n').map(line=>/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line)).filter(Boolean).filter(m=>pids.has(Number(m[1]))).map(m=>({pid:Number(m[1]),ppid:Number(m[2]),elapsed:m[3],executable:m[4]}));
  return {available:true,workdir:root,processes:rows.slice(0,50),complete:rows.length<=50,proof:false,note:'cwd snapshot only; absence does not prove an entire process tree stopped. No processes were killed.'};
 }
 if(input.operation==='environment'){
  let devices=[],avds=[],errors=[];
  try{devices=parseDevices(run(env.adb,['devices','-l']));}catch(e){errors.push(String(e).slice(0,400));}
  try{if(env.emulator)avds=run(env.emulator,['-list-avds']).trim().split(/\r?\n/).filter(Boolean);}catch(e){errors.push(String(e).slice(0,400));}
  return {...env,devices,avds,errors};
 }
 if(input.operation==='logs'){
  if(!/^[a-zA-Z][\w]*(?:\.[\w]+)+$/.test(input.packageName??''))throw new Error('Invalid log package');
  const device=input.device;if(typeof device!=='string'||!parseDevices(run(env.adb,['devices','-l'])).some(d=>d.id===device&&d.state==='device'))throw new Error('Device unavailable');
  let pids=[];try{pids=run(env.adb,['-s',device,'shell','pidof',input.packageName]).trim().split(/\s+/).filter(p=>/^\d+$/.test(p));}catch{}
  const limit=Math.min(500,Math.max(1,input.limit??100));
  const logs=pids.map(pid=>run(env.adb,['-s',device,'logcat','-d','-t',String(limit),'--pid='+pid,'-v','threadtime'])).join('\n');
  return {source:'adb-logcat-snapshot',pids,content:[{type:'text',text:logs||'No current process logs; this is not evidence of no errors.'}]};
 }
 if(input.operation==='apk-info'){
  if(!env.sdk)throw new Error('Android SDK build-tools required for APK identity');
  const root=path.join(env.sdk,'build-tools'),versions=fs.readdirSync(root).sort((a,b)=>b.localeCompare(a,undefined,{numeric:true}));
  const aapt=versions.map(v=>path.join(root,v,'aapt2')).find(p=>fs.existsSync(p));if(!aapt)throw new Error('aapt2 missing from SDK build-tools');
  const text=run(aapt,['dump','badging',input.path]),match=/package: name='([^']+)' versionCode='([^']*)' versionName='([^']*)'/.exec(text);
  if(!match)throw new Error('Cannot verify APK package identity');return {packageName:match[1],versionCode:match[2],versionName:match[3]};
 }
 if(input.operation==='connect'){
  if(!/^(?:\d{1,3}\.){3}\d{1,3}:\d{1,5}$/.test(input.address??''))throw new Error('Use the paired device IPv4:port shown in wireless debugging');
  return {output:run(env.adb,['connect',input.address])};
 }
 if(input.operation==='start'){
  const avds=run(env.emulator,['-list-avds']).trim().split(/\r?\n/);
  if(!avds.includes(input.avd)||!/^[A-Za-z0-9_.-]+$/.test(input.avd))throw new Error('Choose an existing AVD from environment');
  const port=input.port??5554;if(!Number.isInteger(port)||port<5554||port>5682||port%2)throw new Error('Emulator port must be even, 5554..5682');
  const lock=path.join(home,'.dsh/android-emulator-start.lock');fs.mkdirSync(path.dirname(lock),{recursive:true});
  const fd=fs.openSync(lock,'wx',0o600);
  try{
   for(const d of parseDevices(run(env.adb,['devices','-l'])))if(d.kind==='emulator'&&d.state==='device'){
    try{if(run(env.adb,['-s',d.id,'emu','avd','name']).split(/\r?\n/)[0]===input.avd)return {alreadyRunning:true,device:d.id,avd:input.avd};}catch{}
   }
   if(!await free(port)||!await free(port+1))throw new Error('Emulator ports are occupied; do not disturb another device');
   const log=path.join(home,`.dsh/android-emulator-${port}.log`),out=fs.openSync(log,'a',0o600);
   try{
    const child=spawn(env.emulator,['-avd',input.avd,'-port',String(port),'-no-boot-anim','-no-snapshot-save'],{detached:true,stdio:['ignore',out,out]});
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});child.unref();
    return {pid:child.pid,device:`emulator-${port}`,avd:input.avd,log,status:'booting',next:'Check info.bootCompleted and then Mobile MCP discovery before interaction.'};
   }finally{fs.closeSync(out);}
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
 }
 if(input.operation==='info'){
  if(typeof input.device!=='string'||!parseDevices(run(env.adb,['devices','-l'])).some(d=>d.id===input.device&&d.state==='device'))throw new Error('Device is offline, unauthorized, or absent; USB authorization must be accepted on the phone');
  const adb=(...args)=>run(env.adb,['-s',input.device,...args]).trim();
  const info={device:input.device,bootCompleted:adb('shell','getprop','sys.boot_completed')==='1',api:adb('shell','getprop','ro.build.version.sdk'),model:adb('shell','getprop','ro.product.model'),fingerprint:adb('shell','getprop','ro.build.fingerprint')};
  if(input.device.startsWith('emulator-')){
   info.avd=adb('emu','avd','name').split(/\r?\n/)[0];
   for(const other of parseDevices(run(env.adb,['devices','-l'])))if(other.id!==input.device&&other.kind==='emulator'&&other.state==='device'){
    if(run(env.adb,['-s',other.id,'emu','avd','name']).split(/\r?\n/)[0]===info.avd)throw new Error('Multiple emulators share this AVD name; MCP identity is ambiguous');
   }
  }
  return info;
 }
 if(input.operation==='mcp'){
  if(!env.mcp)throw new Error('Mobile MCP launcher missing; set host ANDROID_TEAM_MCP_COMMAND or install ~/.local/bin/fused-android-mcp');
  return mobileRequest(env.mcp,input.method,input.params);
 }
 throw new Error('Unsupported device host operation');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const result=await deviceHost(JSON.parse(process.argv[2]));process.stdout.write(JSON.stringify(result)+'\n');}
 catch(e){process.stderr.write(String(e)+'\n');process.exitCode=1;}
}
