import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const presets=JSON.parse(fs.readFileSync(new URL('../cordis.patch.yml',import.meta.url)))[0].insert.filter(p=>p.config?.plugins);
let host;
if(process.env.DSH_PACKAGE_ROOT){
 const require=createRequire(path.join(process.env.DSH_PACKAGE_ROOT,'package.json'));
 const [cordis,basic,pruner,command]=await Promise.all(['cordis','dsh-compaction-basic','dsh-compaction-tool-result-pruner','dsh-command-compact'].map(n=>import(require.resolve('@deepseek-ai/'+n))));
 host={...cordis,...basic,...pruner,command};
}
test('all six Android presets mount their own compaction, pruning and compact command',()=>{
 assert.equal(presets.length,6);
 for(const p of presets){
  const group=p.config.plugins.find(x=>x.id==='compaction');
  assert.equal(group.name,'cordis:group');assert.equal(group.group,true);
  assert.deepEqual(group.isolate,{compaction:true,toolResultPruner:true});
  for(const name of ['dsh-compaction-basic','dsh-compaction-tool-result-pruner','dsh-command-compact'])assert.ok(group.config.some(x=>x.name==='@deepseek-ai/'+name));
 }
});
test('installed DSH compaction mounts, receives pre-step pressure, prunes output and serves /compact',{skip:!host},async t=>{
 const ctx=new host.Context(),plugins=presets[0].config.plugins.find(x=>x.id==='compaction').config,commands=[];
 ctx.provide('llm',{});ctx.provide('tokenMeter',{measure:()=>({nodes:[],totalTokens:0})});ctx.provide('sessions',{});
 // DSH 0.3 compaction registers one answered-route projection while mounting.
 ctx.provide('sessionProjections',{register:async()=>({stateOf:()=>null})});
 ctx.provide('commands',{register:def=>(commands.push(def),()=>{})});
 const engine=new host.BasicCompactionEngine(ctx,plugins.find(p=>p.id==='compaction-basic').config);
 const pruner=new host.ToolResultPruner(ctx,plugins.find(p=>p.id==='tool-result-pruner').config);
 host.command.apply(ctx);t.after(()=>ctx.fiber.dispose());
 assert.equal(engine.config.auto,true);assert.equal(engine.config.thresholdRatio,0.35);
 let trigger;engine.compactIfNeeded=async(_agent,why)=>(trigger=why,null);
 // DSH 0.3 prices a model switch from the session's request header before step pressure.
 await ctx.waterfall('agent/pre-step',{agent:{session:{requestHeader:()=>undefined}},signal:new AbortController().signal},()=>{});assert.equal(trigger,'pressure');
 const result=pruner.pruneContent([{type:'text',text:'A'.repeat(3000)+'B'.repeat(40000)+'Z'.repeat(1000)}]);
 assert.ok(pruner.measureContent(result)<=6000);assert.ok(result[0].text.startsWith('A'.repeat(3000)));
 const command=commands.find(x=>x.name==='compact');assert.ok(command);
 const signal=new AbortController().signal;
 const agent={session:{surface:{nodes:[],replaceGeneration:0}},runMaintenance:fn=>fn(signal)};
 const outcome=await command.handler({agent,signal,rawInput:'',commandId:'test-compact'});
 assert.equal(outcome.kind,'success');assert.match(outcome.text,/No compactable history/);
});
