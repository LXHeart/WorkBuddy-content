import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import {readModelCatalog} from '../runtime/model-pool-catalog.mjs';

let host;
if (process.env.DSH_PACKAGE_ROOT) {
 const require=createRequire(path.join(process.env.DSH_PACKAGE_ROOT,'package.json'));
 const [{Context},{ModelController}]=await Promise.all([import(require.resolve('@deepseek-ai/cordis')),import(require.resolve('@deepseek-ai/dsh-api-settings-controller'))]);
 host={Context,ModelController};
}
test('catalog is deduplicated metadata, partial errors expose no provider diagnostic secrets',async()=>{
 const result=await readModelCatalog({catalog:async()=>({groups:[{id:'p',models:[{id:'m'},{id:'m'},{}]},{id:'q',models:[{id:'n'}]}],failures:[{id:'failed',message:'token=secret'}]})});
 assert.deepEqual(result.models,[{provider:'p',model:'m'},{provider:'q',model:'n'}]);assert.deepEqual(result.failedProviders,['failed']);assert(!JSON.stringify(result).includes('secret'));
});
test('missing, malformed, failed, cancelled and timed-out catalogs return clear failures',async()=>{
 await assert.rejects(readModelCatalog({}),{code:'MODEL_CATALOG_UNAVAILABLE'});
 // The pre-0.3 SessionController shape is not accepted silently.
 await assert.rejects(readModelCatalog({modelCatalog:async()=>({groups:[],failures:[]})}),{code:'MODEL_CATALOG_UNAVAILABLE'});
 await assert.rejects(readModelCatalog({catalog:async()=>({})}),{code:'MODEL_CATALOG_INVALID'});
 await assert.rejects(readModelCatalog({catalog:async()=>({groups:[],failures:[{id:'p'}]})}),{code:'MODEL_CATALOG_FAILED'});
 await assert.rejects(readModelCatalog({catalog:()=>new Promise(()=>{})},undefined,{timeoutMs:10}),{code:'MODEL_CATALOG_TIMEOUT'});
 const ac=new AbortController();const request=readModelCatalog({catalog:()=>new Promise(()=>{})},ac.signal);ac.abort(new Error('cancelled'));await assert.rejects(request,/cancelled/);
});
// DSH 0.3 serves the catalog from ModelController. Read the installed Host's
// real controller so a renamed method or reshaped catalog fails here, not in
// the panel's sync action.
test('installed DSH model controller feeds the catalog reader',{skip:!host&&'Set DSH_PACKAGE_ROOT to read the installed Host catalog'},async t=>{
 const ctx=new host.Context();
 ctx.provide('llm',{
  listProviders:()=>[{id:'p',name:'P'},{id:'q',name:'Q'},{id:'broken',name:'Broken'}],
  listModels:async provider=>provider==='p'?[{id:'m',name:'M'}]:provider==='q'?[]:Promise.reject(new Error('token=secret')),
  resolveModelInfo:async()=>({}),
 });
 ctx.provide('agentDefaultModel',{currentSelection:()=>({provider:'p',model:'m'})});
 const controller=new host.ModelController(ctx);
 t.after(()=>ctx.fiber.dispose());
 const result=await readModelCatalog(controller);
 assert.deepEqual(result.models,[{provider:'p',model:'m'}]);
 assert.deepEqual(result.failedProviders,['broken']);
 assert.equal(result.providerCount,1);
 assert.ok(!JSON.stringify(result).includes('secret'));
});
