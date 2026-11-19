// Execute the current HTTP module with only its config import and uni transport mocked.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source='/Users/LXH/claude/y-2/dining-miniapp/src/api/http.js';
const pending=[];let token='expired-token',loginCalls=0;
const sandbox={Promise,Set,console,module:{exports:{}},uni:{
  getStorageSync:()=>token,
  setStorageSync:(k,v)=>{token=v;},removeStorageSync:()=>{token='';},
  request:a=>pending.push(a),login:a=>{loginCalls++;a.success({code:'login-code'});},showToast:()=>{},
}};
let code=fs.readFileSync(source,'utf8').replace("import { BASE_URL, APP_ID, TIMEOUT } from './config.js'","const BASE_URL='http://stub', APP_ID='stub-app', TIMEOUT=15000").replace(/^export /gm,'');
vm.runInNewContext(code+'\nmodule.exports={request,setToken,getToken};',sandbox,{filename:source});
const {request}=sandbox.module.exports;
async function main(){
  const first=request({url:'/mini/member/levels'}).then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
  const second=request({url:'/mini/coupon/list'}).then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
  assert.equal(pending.length,2);
  pending[0].success({data:{code:2001,msg:'expired'}});
  pending[1].success({data:{code:2001,msg:'expired'}});
  assert.equal(loginCalls,1);
  const login=pending.find(a=>a.url.endsWith('/mini/auth/login'));
  login.success({data:{code:0,data:{token:'fresh-token'}}});
  await new Promise(r=>setImmediate(r));
  pending[pending.length-1].success({data:{code:0,data:'replayed-success'}});
  const result=await Promise.all([first,second]);
  assert.equal(result[0].ok,true);assert.equal(result[1].code,4090);
  assert.equal(pending.filter(a=>a.url.endsWith('/mini/coupon/list')).length,1);
  console.log(JSON.stringify({case:'two-expired-requests',loginCalls,results:result,secondRequestReplayed:false,transport:'in-memory uni stub; production HTTP module unchanged'}));
  const beforeSwitch=pending.length;
  const old=request({url:'/control/old-account-read'}).then(value=>({ok:true,value}),error=>({ok:false,code:error.code}));
  sandbox.module.exports.setToken('different-account-token');
  pending[beforeSwitch].success({data:{code:0,data:'old-account-data'}});
  const switched=await old;
  assert.equal(switched.code,4090);
  console.log(JSON.stringify({case:'control-real-identity-switch-blocks-stale-response',result:switched,warning:'retain this protection when fixing same-principal renewal'}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
