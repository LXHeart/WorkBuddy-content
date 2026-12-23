import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canonical, inScope, projectEvents, parseJsonReport } from '../runtime/evidence.mjs';
import { hasNativeSkillFrontmatter, apply as applyScope } from '../scope.mjs';

test('candidate guard accepts native generated skill frontmatter with name as first field',()=>{
 const native='---\nname: "fused-android-role-v0001"\ndescription: "A role"\nuser-invocable: false\n---\n# Method\n';
 assert.equal(hasNativeSkillFrontmatter(native),true);
 assert.equal(hasNativeSkillFrontmatter('---\ndescription: "A role"\n---\n'),false);
});

test('candidate metadata rejects empty, duplicate, structured and malformed scalar fields',()=>{
 const skill=(metadata,body='A concrete method.')=>`---\n${metadata}\n---\n${body}`;
 for(const metadata of [
  'name: valid-name\ndescription: ""',
  'name: valid-name\ndescription: []',
  'name: valid-name\ndescription: false',
  'name: valid-name\ndescription: 42',
  'name: valid-name\ndescription: "unterminated',
  'name: valid-name\nname: duplicate\ndescription: useful',
  'name: valid-name\ndescription: |\n  multiline',
  'name: valid-name\ndescription: useful\nuser-invocable: "false"',
  'name: invalid/name\ndescription: useful',
  'name: valid-name\ndescription: useful\nallowed-tools: bash',
 ])assert.equal(hasNativeSkillFrontmatter(skill(metadata)),false,metadata);
 assert.equal(hasNativeSkillFrontmatter(skill('name: valid-name\ndescription: useful',' \n')),false);
 assert.equal(hasNativeSkillFrontmatter(skill("name: 'valid-name'\ndescription: 'The author''s method'\nuser-invocable: false")),true);
});

test('exact file permissions cannot escape through siblings, traversal or symlinks',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'android-scope-'));
 fs.mkdirSync(path.join(root,'src'));fs.writeFileSync(path.join(root,'src','one.kt'),'a');
 assert.equal(inScope(root,'src/one.kt',['src/one.kt']),true);
 assert.equal(inScope(root,'src/two.kt',['src/one.kt']),false);
 assert.equal(inScope(root,'src/two.kt',['src/']),true);
 assert.throws(()=>canonical(root,'../outside'));
 fs.symlinkSync(path.join(root,'src'),path.join(root,'alias'));
 assert.throws(()=>canonical(root,'alias/one.kt'),/SYMLINK/);
});

test('evidence preserves observable calls but excludes private reasoning and replay payloads',()=>{
 const snapshot={session:{id:'child'},events:[
  {seq:0,type:'request/header',data:{secret:'key'}},
  {seq:1,type:'assistant/message',data:{message:{source:{provider:'p',model:'m',replayState:{secret:'never'}},content:[{type:'reasoning',text:'private never'},{type:'text',text:'token=example password=secret-value'},{type:'tool-call',name:'read',id:'c',arguments:'{}'}]},stream:[{secret:'never'}]}},
  {seq:2,type:'tool/call',data:{name:'read',callId:'c',arguments:'{"path":"src"}'}},
  {seq:3,type:'turn/end',data:{reason:{kind:'completed'}}}
 ]};
 const result=projectEvents(snapshot,{start:1,end:3});const text=JSON.stringify(result);
 assert.equal(result.events.length,3);assert(!text.includes('private never'));assert(!text.includes('replayState'));assert(!text.includes('secret-value'));assert(text.includes('tool/call'));
 assert.equal(projectEvents(snapshot,{maxEvents:1}).omitted,2);
});

test('normal completion without a report does not fabricate structured success',()=>{
 assert.equal(parseJsonReport({output:[{type:'text',text:'处理中'}]}),null);
 assert.deepEqual(parseJsonReport({output:[{type:'text',text:'```json\n{"status":"blocked"}\n```'}]}),{status:'blocked'});
});

test('preset owns role restrictions and guards unknown capabilities without an agent creation hook',()=>{
 const run=group=>{
  const masks=[],registered=[],handlers=new Map(),guards=[],sections=[];
  const globals=['read','write','edit','apply_patch','bash','web_search','ask_user_question'];
  const ctx={
   effect:fn=>fn(),
   on:(name,handler)=>{handlers.set(name,handler);return ()=>{};},
   tools:{getAll:()=>globals.map(name=>({name})),restrict:mask=>{masks.push(mask);return ()=>{};},register:t=>{registered.push(t.name);return ()=>{};},guard:guard=>{guards.push(guard);return ()=>{};}},
   systemPrompt:{section:section=>{sections.push(section);return ()=>{};}},
  };
  applyScope(ctx,{group});
  assert.equal(handlers.has('agent/created'),false);
  assert.equal(handlers.has('tools/change'),true);
  return {allow:globals.filter(name=>!masks.some(mask=>mask.deny.includes(name))),registered,sections,guard:(name)=>guards[0]({agent:{},name,arguments:{}})};
 };
 const lead=run('lead');
 assert.ok(lead.allow.includes('ask_user_question')&&lead.allow.includes('read'));
 assert.ok(!lead.allow.includes('write')&&!lead.allow.includes('edit'));
 assert.match(lead.guard('write'),/not allowed/);
 assert.match(lead.guard('apply_patch'),/not allowed/);
 assert.match(lead.guard('late_shell'),/not allowed/);
 assert.ok(lead.registered.includes('android_init'));
 const engineering=run('engineering');
 assert.ok(engineering.allow.includes('write')&&engineering.allow.includes('edit'));
 assert.ok(!engineering.allow.includes('ask_user_question')&&!engineering.allow.includes('apply_patch'));
 assert.ok(engineering.registered.includes('android_report')&&engineering.registered.includes('android_check'));
 const evaluator=run('evaluator');
 assert.ok(!evaluator.registered.includes('android_report')&&!evaluator.registered.includes('android_check'));
 assert.ok(!evaluator.allow.includes('write')&&!evaluator.allow.includes('edit'));
 assert.match(evaluator.sections[0].text,/android_evaluation_report/);
});

test('restriction refresh tolerates an unselected root registry and never names the PTC program entry',()=>{
 const run=getAll=>{
  const masks=[],handlers=new Map(),warnings=[];
  const ctx={
   logger:{warn:message=>warnings.push(message)},
   effect:fn=>fn(),
   on:(name,handler)=>{handlers.set(name,handler);return ()=>{};},
   tools:{getAll,restrict:mask=>{masks.push(mask.deny);return ()=>{};},register:()=>()=>{},guard:()=>()=>{}},
   systemPrompt:{section:()=>()=>{}},
  };
  applyScope(ctx,{group:'lead'});
  return {masks,warnings,change:()=>handlers.get('tools/change')()};
 };
 // DSH 0.3 throws until a root is selected; a throwing tools/change listener
 // would fail the Host's own registration.
 let listed;
 const late=run(()=>{if(!listed)throw new Error('The selected tool registry is unavailable.');return listed;});
 assert.equal(late.masks.length,0);
 assert.equal(late.warnings.length,1);
 assert.match(late.warnings[0],/^Android tool restriction: .*unavailable/);
 // Selecting the root emits tools/change: the refresh retries and denies
 // everything outside the role.
 listed=['read','run_code','bash'].map(name=>({name}));
 assert.doesNotThrow(()=>late.change());
 assert.deepEqual(late.masks,[['bash']]);
 assert.equal(late.warnings.length,1);
 // A PTC root lists only its program entry, which restrict() refuses to name.
 const ptc=run(()=>[{name:'run_code'}]);
 assert.equal(ptc.masks.length,0);
 assert.equal(ptc.warnings.length,0);
});
