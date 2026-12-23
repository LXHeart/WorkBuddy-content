import fs from 'node:fs';
import path from 'node:path';
import { canonical, hash } from './evidence.mjs';
import { redactText } from '../lib/redaction.mjs';

export const maxTestOutputBytes = 16 * 1024 * 1024;

function capture(stream) {
  if (typeof stream === 'string') return {text:stream,complete:true};
  let text=stream?.text ?? '', complete=!stream?.truncated;
  // Only the native executor supplies this path. Never accept a model path.
  if (stream?.truncated && stream.spillPath) {
    const fd=fs.openSync(stream.spillPath,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
    try {
      const stat=fs.fstatSync(fd);
      if(stat.isFile() && stat.size<=maxTestOutputBytes) {text=fs.readFileSync(fd,'utf8');complete=true;}
    } finally {fs.closeSync(fd);}
  }
  if(Buffer.byteLength(text)>maxTestOutputBytes) {text=Buffer.from(text).subarray(-maxTestOutputBytes).toString('utf8');complete=false;}
  return {text:redactText(text),complete};
}

export function parseDartOutput(text,{complete=true}={}) {
  const suites=new Map(),tests=new Map(),errors=new Map();
  let done=null,events=0,malformed=0;
  for(const line of text.split(/\r?\n/)) {
    if(!line.trim())continue;
    let row;try{row=JSON.parse(line);}catch{if(line.trimStart().startsWith('{'))malformed++;continue;}
    if(!row || typeof row!=='object')continue;
    events++;
    if(row.type==='suite'&&row.suite)suites.set(row.suite.id,row.suite);
    if(row.type==='testStart'&&row.test)tests.set(row.test.id,{...(tests.get(row.test.id)??{}),...row.test});
    if(row.type==='error') {const items=errors.get(row.testID)??[];items.push({error:row.error,stackTrace:row.stackTrace});errors.set(row.testID,items);}
    if(row.type==='testDone')tests.set(row.testID,{...(tests.get(row.testID)??{id:row.testID}),result:row.result,hidden:row.hidden,skipped:row.skipped});
    if(row.type==='done')done=row;
  }
  const failures=[];let passed=0,skipped=0;
  for(const test of tests.values()) {
    const details=errors.get(test.id)??[];
    if(test.result==='failure'||test.result==='error'||details.length) failures.push({testId:test.id,file:suites.get(test.suiteID)?.path??null,name:test.name??null,result:test.result??'error',errors:details});
    else if(test.skipped)skipped++;
    else if(test.result==='success'&&!test.hidden)passed++;
  }
  for(const [id,details] of errors)if(!tests.has(id))failures.push({testId:id,file:null,name:null,result:'error',errors:details});
  return {format:'dart-json',complete:complete&&!!done&&!malformed,success:done?.success??null,
    passed,failed:failures.length,skipped,events,malformed,failures};
}

export function saveTestOutput(runtime,record,result) {
  const directory=canonical(runtime.workspace,'.dsh/android-team/project-test-output');
  fs.mkdirSync(directory,{recursive:true});
  const captured={};
  for(const key of ['stdout','stderr']) {
    let value;
    try{value=capture(result[key]);}catch{value={text:redactText(result[key]?.text??''),complete:false};}
    const file=canonical(runtime.workspace,path.join(directory,`${record.id}.${key}.log`));
    fs.writeFileSync(file,value.text,{flag:'wx',mode:0o600});
    record[key]=value.text.slice(-2000);
    captured[key]=value;
    record.outputFiles??={};record.outputFiles[key]={path:path.relative(runtime.workspace,file),hash:hash(value.text),chars:value.text.length};
  }
  record.outputTruncated=!!result.truncated||!captured.stdout.complete||!captured.stderr.complete;
  if(['test','device-test'].includes(record.checkId)) {
    const parsed=parseDartOutput(captured.stdout.text,{complete:captured.stdout.complete});
    const file=canonical(runtime.workspace,path.join(directory,`${record.id}.failures.json`));
    const body=JSON.stringify(parsed.failures);
    fs.writeFileSync(file,body,{flag:'wx',mode:0o600});
    record.failureFile={path:path.relative(runtime.workspace,file),hash:hash(body)};
    const {failures,...summary}=parsed;record.testSummary=summary;
  }
}

export function readTestArtifact(runtime,artifact) {
  const file=canonical(runtime.workspace,artifact.path);
  const directory=canonical(runtime.workspace,'.dsh/android-team/project-test-output');
  if(!file.startsWith(directory+path.sep))throw new Error('Test artifact outside managed output directory');
  const content=fs.readFileSync(file,'utf8');
  if(hash(content)!==artifact.hash)throw new Error('Test output artifact hash mismatch');
  return content;
}
