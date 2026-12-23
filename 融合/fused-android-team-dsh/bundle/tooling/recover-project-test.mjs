// Trusted operator maintenance, deliberately NOT exposed as an android_* model tool.
// Legacy tests lack process identities. This records a reviewed administrative
// release, never fabricates a process-tree stop certificate or a successful test.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { JSONStore, digest, safePath } from '../lib/store.mjs';

const ensure=(value,message)=>{if(!value)throw new Error(message);};
export function assertRecoverable(run,now=Date.now()){
 ensure(run?.mode==='host-project-test'&&run.status==='unknown'&&!run.device,'Only an unknown non-device project test is eligible');
 ensure(run.checkId==='test'&&JSON.stringify(run.argv)===JSON.stringify(['flutter','test','--no-pub','--reporter','json']),'Only the known legacy full Flutter test recipe is supported');
 ensure(Number.isInteger(run.code)&&Number.isSafeInteger(run.startedAt)&&Number.isSafeInteger(run.finishedAt)&&run.finishedAt>=run.startedAt&&now-run.finishedAt>=60000,'A settled native result older than one minute is required');
 ensure(run.passed===false&&run.testSummary?.complete===false,'An incomplete failed/non-passing result must be preserved');
 ensure(run.outputFiles?.stdout?.hash&&run.outputFiles?.stderr?.hash,'Hashed native output evidence is required');
}
export function assertOwnerEnded(rows,run,workspace){
 const header=rows[0];ensure(header?.type==='session'&&header.id===run.owner&&fs.realpathSync(header.cwd)===workspace,'Owner session identity/workspace mismatch');
 ensure((header.parentSession??header.id)===run.parentId,'Owner session lineage mismatch');
 const end=rows.findLast(r=>r.type==='turn/end');
 ensure(end&&end.time>=run.finishedAt&&!rows.some(r=>r.seq>end.seq&&['turn/start','user/message'].includes(r.type)),'Owner session has not settled after this test');
 const receipt=rows.some(r=>r.type==='tool/result'&&(r.data?.message?.content??[]).some(b=>{
  if(b.type!=='text')return false;try{const v=JSON.parse(b.text);return v.id===run.id&&v.status==='unknown'&&v.passed===false&&v.code===run.code;}catch{return false;}
 }));
 ensure(receipt,'Original owner session must contain the matching native unknown result');
 return {id:header.id,parentId:run.parentId,endSeq:end.seq,endTime:end.time};
}
export function processFindings(ps,lsof,workdir){
 const workloads=ps.split('\n').flatMap(line=>{const m=/^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(line);if(!m)return [];
  return /^(?:dart(?:aotruntime|vm)?|flutter(?:_tester)?|gen_snapshot|frontend_server)(?:[.-].*)?$/i.test(path.basename(m[3]))?[{pid:Number(m[1]),ppid:Number(m[2]),executable:m[3]}]:[];});
 let pid;const openFiles=[];
 for(const line of lsof.split('\n')){
  if(/^p\d+$/.test(line))pid=Number(line.slice(1));
  if(line.startsWith('n')){const name=line.slice(1);if(name===workdir||name.startsWith(workdir+path.sep))openFiles.push({pid,path:name});}
 }
 return {workloads,openFiles};
}
function sample(workdir){
 const options={encoding:'utf8',timeout:20000,maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']};
 const ps=execFileSync('/bin/ps',['-axo','pid=,ppid=,comm='],options);
 let lsof;try{lsof=execFileSync('/usr/sbin/lsof',['-nP','-Fpn'],options);}catch(error){if(error.status===1&&!String(error.stderr??'').trim())lsof=error.stdout??'';else throw error;}
 const findings=processFindings(ps,lsof,workdir);
 ensure(!findings.workloads.length&&!findings.openFiles.length,'Recovery blocked: Flutter/Dart workload or open project files still present');
 return {at:Date.now(),psHash:digest(ps),lsofHash:digest(lsof),...findings,
  boundary:'Visible host process and open-file snapshot; not a process-tree stop proof'};
}
function sourceSession(workspace,owner){
 ensure(/^[a-zA-Z0-9_-]+$/.test(owner),'Invalid owner id');
 const root=path.join(os.homedir(),'.dsh/sessions');const matches=[];
 for(const dir of fs.readdirSync(root,{withFileTypes:true}).filter(d=>d.isDirectory())){
  const file=path.join(root,dir.name,owner,'session.v4.jsonl.zstd');if(fs.existsSync(file))matches.push(file);
 }
 ensure(matches.length===1,'Exactly one original owner session is required');
 const file=matches[0],bytes=fs.readFileSync(file),zstd=fs.existsSync('/opt/homebrew/bin/zstd')?'/opt/homebrew/bin/zstd':'zstd';
 const decoded=execFileSync(zstd,['-dc',file],{encoding:'utf8',timeout:20000,maxBuffer:64*1024*1024});
 ensure(digest(fs.readFileSync(file))===digest(bytes),'Session changed while reading');
 return {file,hash:digest(bytes),rows:decoded.trim().split('\n').map(line=>JSON.parse(line))};
}
export async function recoverProjectTest({workspace,id,expectedHash,reason,apply=false}){
 ensure(process.platform==='darwin','Recovery inspection currently supports macOS only');
 workspace=fs.realpathSync(workspace);ensure(typeof reason==='string'&&reason.trim().length>=10,'Record the explicit operator repair request and rationale');
 const stateDir=safePath(workspace,'.dsh/android-team/controller'),store=new JSONStore({stateDir});
 const initial=store.read(),run=initial.projectTestRuns?.[id];assertRecoverable(run);
 const originalHash=digest(run);if(expectedHash!==undefined)ensure(expectedHash===originalHash,'Run hash changed; inspect again');
 if(apply)ensure(expectedHash===originalHash,'Apply requires the exact inspected run hash');
 const workdir=safePath(workspace,run.workdir);
 for(const artifact of Object.values(run.outputFiles))ensure(digest(fs.readFileSync(safePath(workspace,artifact.path)))===artifact.hash,'Native output hash mismatch');
 const source=sourceSession(workspace,run.owner),owner=assertOwnerEnded(source.rows,run,workspace);
 const snapshots=[sample(workdir)];await new Promise(resolve=>setTimeout(resolve,1000));snapshots.push(sample(workdir));
 ensure(digest(fs.readFileSync(source.file))===source.hash,'Owner session changed during inspection');
 const record={kind:'operator-reviewed-legacy-release',originalHash,originalStatus:run.status,originalPassed:run.passed,
  at:Date.now(),reason,ownerSession:{...owner,hash:source.hash},snapshots,stopProof:false,
  boundary:'Administrative release of a settled legacy engineering lease after session/output/process inspection. Unknown process ancestry cannot be reconstructed. Original test remains incomplete and non-passing; rerun required.'};
 if(!apply)return {id,eligible:true,expectedHash:originalHash,inspection:record,applied:false};
 const backupDir=safePath(workspace,'.dsh/android-team/recovery');fs.mkdirSync(backupDir,{recursive:true,mode:0o700});
 const backup=path.join(backupDir,`${id}-${originalHash}.json`);
 if(fs.existsSync(backup))ensure(digest(JSON.parse(fs.readFileSync(backup)))===originalHash,'Recovery backup mismatch');
 else fs.writeFileSync(backup,JSON.stringify(run,null,2)+'\n',{flag:'wx',mode:0o600});
 store.transaction(s=>{
  ensure(s.revision===initial.revision&&digest(s.projectTestRuns?.[id])===originalHash,'Ledger changed during recovery; inspect again');
  ensure(digest(fs.readFileSync(source.file))===source.hash,'Owner session changed before commit');
  s.projectTestRuns[id]={...run,status:'interrupted',passed:false,leaseRecovery:{...record,backup:path.relative(workspace,backup)}};
  s.events.push({seq:s.events.length+1,type:'project-test/legacy-release',at:record.at,id,originalHash,source:'trusted-operator-maintenance',stopProof:false});
 });
 return {id,applied:true,status:'interrupted',passed:false,originalHash,backup: path.relative(workspace,backup),inspection:record};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2),options={};
  for(let i=0;i<args.length;i++){const key=args[i];if(key==='--apply'){options.apply=true;continue;}ensure(['--workspace','--id','--expected-hash','--reason'].includes(key)&&args[i+1],'Invalid option');options[key==='--expected-hash'?'expectedHash':key.slice(2)]=args[++i];}
  console.log(JSON.stringify(await recoverProjectTest(options),null,2));
 }catch(error){console.error(error.message);process.exitCode=1;}
}
