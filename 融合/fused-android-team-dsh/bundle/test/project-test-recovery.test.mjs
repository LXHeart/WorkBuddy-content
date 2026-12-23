import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { assertRecoverable, assertOwnerEnded, processFindings } from '../tooling/recover-project-test.mjs';
const run=()=>({id:'legacy',owner:'child',parentId:'root',mode:'host-project-test',status:'unknown',checkId:'test',argv:['flutter','test','--no-pub','--reporter','json'],code:0,startedAt:1,finishedAt:2,passed:false,testSummary:{complete:false},outputFiles:{stdout:{hash:'a'},stderr:{hash:'b'}}});
test('legacy recovery rejects active, device, arbitrary, fresh, or passing executions',()=>{
 assert.doesNotThrow(()=>assertRecoverable(run(),70000));
 for(const change of [{status:'running'},{device:'serial'},{checkId:'npm-test'},{argv:['sh','run.sh']},{finishedAt:null},{code:null},{passed:true},{testSummary:{complete:true}},{outputFiles:{}}])assert.throws(()=>assertRecoverable({...run(),...change},70000));
 assert.throws(()=>assertRecoverable(run(),10),/settled/);
});
test('owner validation requires same workspace/lineage, native result, terminal event, and no subsequent work',()=>{
 const workspace=fs.realpathSync(os.tmpdir());
 const rows=[{type:'session',id:'child',parentSession:'root',cwd:workspace},{type:'tool/result',seq:1,data:{message:{content:[{type:'text',text:JSON.stringify({...run()})}]}}},{type:'turn/end',seq:2,time:10}];
 assert.equal(assertOwnerEnded(rows,run(),workspace).endSeq,2);
 assert.throws(()=>assertOwnerEnded([...rows,{type:'turn/start',seq:3}],run(),workspace),/not settled/);
 assert.throws(()=>assertOwnerEnded([...rows,{type:'user/message',seq:3}],run(),workspace),/not settled/);
 assert.throws(()=>assertOwnerEnded([rows[0],rows[2]],run(),workspace),/matching native/);
 assert.throws(()=>assertOwnerEnded([{...rows[0],parentSession:'other'},...rows.slice(1)],run(),workspace),/lineage/);
 assert.throws(()=>assertOwnerEnded(rows,{...run(),finishedAt:11},workspace),/not settled/);
});
test('process inspection catches orphaned Flutter workers and cwd/open-file use without sibling prefix matches',()=>{
 const ps=' 10 1 /sdk/bin/dart\n 11 1 /sdk/bin/flutter_tester\n 12 1 /sdk/bin/dartaotruntime\n 13 1 /Applications/DeepSeek Harness\n';
 const files='p13\nn/work/app\np14\nn/work/app/test/x.dart\np15\nn/work/application/file';
 const result=processFindings(ps,files,'/work/app');
 assert.deepEqual(result.workloads.map(r=>r.pid),[10,11,12]);assert.deepEqual(result.openFiles.map(r=>r.pid),[13,14]);
 assert.deepEqual(processFindings('1 0 /sbin/launchd','p1\nn/system','/work/app'),{workloads:[],openFiles:[]});
});
