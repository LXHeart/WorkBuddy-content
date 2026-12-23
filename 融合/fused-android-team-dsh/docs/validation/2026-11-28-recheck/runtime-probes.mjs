import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { AndroidRuntime, runtimes, runtimeFor, selectRoute } from '../../../bundle/runtime/adapter.mjs';
import { hasNativeSkillFrontmatter } from '../../../bundle/scope.mjs';

const result={level:'isolated adapter probes; mocked DSH services; no model or GUI run'};
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-dsh-review-probe-')));
fs.mkdirSync(path.join(root,'src'));
fs.mkdirSync(path.join(root,'app/src/test'),{recursive:true});
const config={provider:'magpie-responses',model:'xingchiapi/gpt-6.1-sol'};
const agent={id:'probe-root',session:{header:{id:'probe-root',cwd:root},seq:0,snapshotEvents:()=>[],requestHeader:()=>({config})}};
const started=[];
const ctx={logger:{warn(){}},workingDirectory:{get:()=>root},llm:{resolveCallConfig:async c=>c},subagents:{resolveMaxDepth:v=>v,startActivation:async spec=>{
 started.push({childId:spec.childId,role:spec.agentPreset});
 return {childId:spec.childId,name:spec.name,messageId:'message',result:new Promise(()=>{})};
}}};
const runtime=runtimeFor(ctx,agent,{initialize:true,setup:{}});
const later={commands:[{id:'later',argv:['/usr/bin/true'],roles:['android-state']}]};
const warm=runtimeFor(ctx,agent,{initialize:true,setup:later});
result.setupWarm={sameInstance:warm===runtime,commands:warm.commands.length};
try{new AndroidRuntime(ctx,root,later);result.setupCold={accepted:true};}catch(e){result.setupCold={accepted:false,error:e.message};}
const task=(id,write)=>({id,objective:'Implement one testable transition',deliverable:'one transition',ac:['AC-one'],dependencies:[],baseline:'fixed',scope:{read:['src/','app/src/test/'],write:[write],forbid:[]},contracts:{input:'input-v1',output:'output-v1',frozen:true},selfTests:['one-case'],integrationOwner:'integrator',seams:['one-seam'],resources:[]});
const qa=await runtime.dispatch(agent,{roleId:'qa-fixtures',task:task('qa','app/src/test/Case.kt')});
try{runtime.assertFile({id:qa.childId},'app/src/test/Case.kt',true);result.qaTestPath={allowed:true};}catch(e){result.qaTestPath={allowed:false,error:e.message};}
for(let i=1;i<8;i++)await runtime.dispatch(agent,{roleId:'android-state',task:task('work-'+i,'src/work-'+i+'.mjs')});
result.concurrentChildren={started:started.length,controllerMaxActive:runtime.controller.maxActive};
try{await runtime.dispatch(agent,{roleId:'android-state',task:task('work-9','src/work-9.mjs')});result.ninthChild={allowed:true};}catch(e){result.ninthChild={allowed:false,code:e.code,error:e.message};}
const attempt=Object.values(runtime.controller.getState().attempts)[0];
runtime.controller.appendEvidence(attempt.id,{kind:'process-probe',marker:'RAW_EVIDENCE_MARKER',text:'x'.repeat(180000)});
const status=runtime.status(agent);
result.status={bytes:Buffer.byteLength(JSON.stringify(status)),attempts:status.attempts.length,rawEvidenceReturned:JSON.stringify(status).includes('RAW_EVIDENCE_MARKER'),fullSkillBodyReturned:!!status.attempts[0].release.files['SKILL.md']};
result.frontmatter={emptyQuotedDescriptionAccepted:hasNativeSkillFrontmatter('---\nname: "valid-name"\ndescription: ""\n---\n'),invalidUnclosedYamlAccepted:hasNativeSkillFrontmatter('---\nname: [\ndescription: [\n---\n')};
const other={session:{snapshotEvents:()=>[],requestHeader:()=>({config:{provider:'other',model:'authorized-current'}})}};
try{result.unknownAuthorizedRoute=selectRoute(runtime.pool,other,'android-state');}catch(e){result.unknownAuthorizedRoute={error:e.message};}
console.log(JSON.stringify(result,null,2));
runtimes.delete(root);
