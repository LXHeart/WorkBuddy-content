import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {createRequire} from 'node:module';
import {currentSessionModel,authorizedRoutes,normalizeRouting,selectRoute} from '../runtime/routing.mjs';
let host;
if(process.env.DSH_PACKAGE_ROOT){
 const require=createRequire(path.join(process.env.DSH_PACKAGE_ROOT,'package.json'));
 host=await import(require.resolve('@deepseek-ai/dsh-agent'));
}
const options={skip:!host&&'Set DSH_PACKAGE_ROOT to validate the native Host selection projection'};

test('native AgentModel supplies a blank session selection, then recorded requests pin delegation',options,()=>{
 const definition=host.modelSelectionProjectionDefinition;
 let state=definition.init(),header;
 const events=[];
 const session={requestHeader:()=>header,snapshotEvents:()=>events,append(type,data){const event={type,data};events.push(event);state=definition.apply(state,event);}};
 const a={session,options:{provider:'p',model:'created'}};
 a.model=new host.AgentModel(()=>state,session,a.options);
 const pool=normalizeRouting({routes:[]});
 assert.equal(selectRoute(pool,a,'qa-android').model,'created');
 a.model.select({provider:'p',model:'picked',reasoningEffort:'high'});
 assert.deepEqual(authorizedRoutes(a),[{provider:'p',model:'picked'}]);
 assert.deepEqual(currentSessionModel(a),a.model.current());
 header={config:{provider:'p',model:'picked',reasoningEffort:'high'}};
 session.append('request/header',{header});
 a.model.select({provider:'p',model:'pending'});
 assert.equal(a.model.current().model,'pending');
 assert.equal(selectRoute(pool,a,'qa-android').model,'picked');
});
