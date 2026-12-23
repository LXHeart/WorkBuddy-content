import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const groups={lead:'Android 主控',design:'Android 需求与设计',engineering:'Android 工程专责',qa:'Android 独立 QA',review:'Android 审查与裁决',evaluator:'Android 长期评估'};
const rows=[{id:'fused-android-runtime',name:'@local/fused-android-team-dsh'}];
for(const [group,title] of Object.entries(groups)){
 const plugins=[{id:'persona',name:'@deepseek-ai/dsh-persona',config:{prefix:'你是 Android 专责开发系统的一员。遵循已冻结的工作包、角色版本与当前工具契约。',complete:false,includeRuntimeContext:true}},
 {id:'tool-fs',name:'@deepseek-ai/dsh-tool-fs',config:{read:true,readImage:true,write:['design','engineering','qa'].includes(group),edit:['design','engineering','qa'].includes(group),applyPatch:false}},
 // Providers and their consumers must share a private realm. Preset scope
 // alone does not isolate Cordis services and the Host rejects leaked ones.
 {id:'compaction',name:'cordis:group',group:true,isolate:{compaction:true,toolResultPruner:true},config:[
 {id:'tool-result-pruner',name:'@deepseek-ai/dsh-compaction-tool-result-pruner',config:{thresholdChars:6000,headChars:3000,tailChars:1000}},
 {id:'context-maintenance',name:'@local/fused-android-team-dsh/context-maintenance'},
 {id:'compaction-basic',name:'@deepseek-ai/dsh-compaction-basic',config:{auto:true,thresholdRatio:0.35,headroomTokens:4096,retainTokens:12000,maxTokens:4096,compactionRetries:1,maxOverflowRetries:1}},
 {id:'command-compact',name:'@deepseek-ai/dsh-command-compact'}]},
 {id:'android-scope',name:'@local/fused-android-team-dsh/scope',config:{group}}];
 if(group==='lead')plugins.push({id:'ask-user',name:'@deepseek-ai/dsh-tool-ask-user'});
 rows.push({id:`preset-fused-android-${group}-v0001`,name:'@deepseek-ai/dsh-agent-preset',config:{id:`fused-android-${group}-v0001`,name:title,description:group==='lead'?'细分任务、受控模型派发、独立验收与技能演进。':'仅用于已登记的 Android 工作包；工具权限按职责限制。',order:group==='lead'?20:21,plugins}});
}
const target=path.join(root,'cordis.patch.yml');
fs.writeFileSync(target,JSON.stringify([{insert:rows}],null,2)+'\n');
console.log(`Generated ${rows.length} isolated entries: ${target}`);
