import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { searchWorkspace } from '../runtime/workspace-search.mjs';
import { runGit } from '../runtime/git.mjs';
import { apply as maintain } from '../runtime/context-maintenance.mjs';
import { nativeTestShell } from './native-shell-fixture.mjs';

function directory(t){const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-workspace-tools-')));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}

test('bounded search returns line numbers, pages and no forbidden, generated or symlink content',t=>{
 const root=directory(t);
 for(const name of ['src','forbidden','.dsh','node_modules']){fs.mkdirSync(path.join(root,name));fs.writeFileSync(path.join(root,name,'file.dart'),'needle one\nneedle two\n');}
 fs.symlinkSync('forbidden',path.join(root,'alias'));
 const options={root,target:root,query:'needle',allowed:p=>!p.includes('/forbidden')};
 const first=searchWorkspace({...options,limit:1});assert.equal(first.total,2);assert.equal(first.nextOffset,1);assert.equal(first.matches[0].line,1);
 const second=searchWorkspace({...options,offset:1,limit:1});assert.equal(second.matches[0].line,2);assert.equal(second.nextOffset,null);
 assert.deepEqual(searchWorkspace({...options,mode:'files',query:'file.dart'}).matches,[{path:'src/file.dart'}]);
});

test('early context maintenance uses native pruner only after a bounded pressure threshold',async()=>{
 let handler,tokens=59000,pruned=0,next=0;
 maintain({on:(name,fn)=>{assert.equal(name,'agent/pre-step');handler=fn;},tokenMeter:{measure:()=>({totalTokens:tokens})},toolResultPruner:{pruneSession:()=>pruned++}});
 await handler({agent:{session:{}}},()=>next++);assert.equal(pruned,0);
 tokens=61000;await handler({agent:{session:{}}},()=>next++);assert.equal(pruned,1);assert.equal(next,2);
});

test('Git command recipes do not allow option/refspec injection or delegate pushes to children',async t=>{
 const root=directory(t),commands=[],agent={id:'root',session:{}},state={};
 const runtime={workspace:root,pending:new Set(),assertLead:a=>{assert.equal(a.id,'root');},signal:()=>new AbortController().signal,
  ctx:{shellEnv:{collect:()=>({})},shell:{resolve:s=>(commands.push(s),s),execute:async()=>({result:async()=>({code:0,stdout:{text:'ok'},stderr:{text:''}})})}},controller:{store:{transaction:f=>f(state)}}};
 await runGit(runtime,agent,{operation:'push',remote:'origin',branch:'main'});
 assert.match(commands[0].command,/'refs\/heads\/main:refs\/heads\/main'/);
 for(const branch of ['--force','main:other','../main','main; echo x'])await assert.rejects(runGit(runtime,agent,{operation:'push',remote:'origin',branch}),/explicit/);
 await assert.rejects(runGit(runtime,agent,{operation:'reset'}),/Unsupported/);
 await assert.rejects(runGit(runtime,{id:'child'},{operation:'status'}));
 await assert.rejects(runGit(runtime,agent,{operation:'diff',paths:['../outside']}),/OUTSIDE/);
 assert.equal(commands.length,1);assert.equal(state.gitRuns.length,1);
});

let host;
if(process.env.DSH_PACKAGE_ROOT){
 const require=createRequire(path.join(process.env.DSH_PACKAGE_ROOT,'package.json'));
 host=Object.assign({},...await Promise.all(['cordis','dsh-subprocess-local','dsh-bash-local'].map(n=>import(require.resolve('@deepseek-ai/'+n)))));
}
test('native Host Git status/diff/push operates on isolated temporary repositories',{skip:!host},async t=>{
 const root=directory(t),remote=path.join(root,'remote.git'),repo=path.join(root,'repo');fs.mkdirSync(repo);
 const git=(cwd,args)=>{const r=spawnSync('git',args,{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;};
 git(root,['init','--bare',remote]);git(repo,['init','-b','main']);fs.writeFileSync(path.join(repo,'one.txt'),'one\n');git(repo,['add','one.txt']);
 git(repo,['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture']);git(repo,['remote','add','origin',remote]);
 const ctx=new host.Context();new host.LocalSubprocessRuntime(ctx);const cell=v=>({get:()=>v});
 new host.LocalBashExecutor(ctx,{cwd:cell(repo),timeoutMs:cell(10000),maxTimeoutMs:cell(300000),maxOutputBytes:cell(64000),maxSpillBytes:cell(1000000),graceMs:cell(500)});
 t.after(()=>ctx.fiber.dispose());const state={};
 const runtime={workspace:repo,ctx:{shell:nativeTestShell(ctx.shell),shellEnv:{collect:()=>({})}},pending:new Set(),assertLead(){},signal:()=>new AbortController().signal,controller:{store:{transaction:f=>f(state)}}};
 const agent={id:'root',session:{}},pushed=await runGit(runtime,agent,{operation:'push',remote:'origin',branch:'main'});assert.equal(pushed.passed,true,JSON.stringify(pushed));
 assert.equal(git(root,['--git-dir',remote,'rev-parse','main']).trim(),git(repo,['rev-parse','HEAD']).trim());
 fs.appendFileSync(path.join(repo,'one.txt'),'two\n');assert.match((await runGit(runtime,agent,{operation:'status'})).output,/one.txt/);
 assert.match((await runGit(runtime,agent,{operation:'diff',paths:['one.txt']})).output,/\+two/);
});

test('ancestor traversal lists only specifically authorized files and supports empty file queries',t=>{
 const root=directory(t);fs.mkdirSync(path.join(root,'src'));fs.writeFileSync(path.join(root,'src/allowed.dart'),'needle');fs.writeFileSync(path.join(root,'src/secret.dart'),'needle');
 const file=path.join(root,'src/allowed.dart'),allowed=p=>p===file,traverse=p=>p===file||file.startsWith(p+path.sep);
 assert.deepEqual(searchWorkspace({root,target:root,query:'',mode:'files',allowed,traverse}).matches,[{path:'src/allowed.dart'}]);
 assert.equal(searchWorkspace({root,target:root,query:'needle',allowed,traverse}).total,1);
});

test('absolute context budget invokes safe Host compaction and backs off failures',async()=>{
 let handler,tokens=95000,attempts=0;const agent={session:{}};
 maintain({on:(_,fn)=>{handler=fn;},tokenMeter:{measure:()=>({totalTokens:tokens})},toolResultPruner:{pruneSession(){}},compaction:{compactIfNeeded:async(a,reason)=>{assert.equal(a,agent);assert.equal(reason,'context-overflow');attempts++;throw new Error('provider unavailable');}}});
 await handler({agent},()=>{});await handler({agent},()=>{});assert.equal(attempts,1);
});
