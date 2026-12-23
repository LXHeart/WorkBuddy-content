import { optionalService } from './host-services.mjs';
import { canonical } from './evidence.mjs';
import { redactText } from '../lib/redaction.mjs';
import path from 'node:path';

const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
export async function runGit(runtime,agent,{operation,paths=[],remote,branch,limit=20},signal) {
  runtime.assertLead(agent);
  const shell=optionalService(runtime.ctx,'shell'), env=optionalService(runtime.ctx,'shellEnv'), policies=optionalService(runtime.ctx,'sandboxPolicy');
  if(!shell||!env||(shell.sandboxMode!==undefined&&!policies))throw new Error('Host command services unavailable');
  if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('limit must be 1..50');
  if(!Array.isArray(paths)||paths.some(p=>typeof p!=='string'))throw new Error('paths must be literal workspace paths');
  const selected=paths.map(p=>{
    const rel=path.relative(runtime.workspace,canonical(runtime.workspace,p)).split(path.sep).join('/');
    if(!rel||rel==='.git'||rel.startsWith('.git/')||rel==='.dsh'||rel.startsWith('.dsh/'))throw new Error('Choose source paths, not control directories');
    return rel;
  });
  let args;
  switch(operation){
    case 'status':args=['status','--short','--branch',...(selected.length?['--',...selected]:[])];break;
    case 'diff':args=['diff','--no-ext-diff','--no-textconv','--',...selected];break;
    case 'diff-staged':args=['diff','--cached','--no-ext-diff','--no-textconv','--',...selected];break;
    case 'log':args=['log',`-${limit}`,'--oneline','--decorate',...(selected.length?['--',...selected]:[])];break;
    case 'push':
      if(!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(remote??'')||!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(branch??'')||branch.includes('..')||branch.includes('//')||branch.endsWith('/')||branch.endsWith('.lock'))throw new Error('Push requires an explicit configured remote name and one branch; force/delete/refspecs are not supported');
      args=['push','--porcelain',remote,`refs/heads/${branch}:refs/heads/${branch}`];break;
    default:throw new Error('Unsupported Git operation');
  }
  const combined=runtime.signal(signal),policy=policies?.resolve({session:agent.session});
  const spec=shell.resolve({command:['git','--no-pager','--literal-pathspecs',...args].map(quote).join(' '),workdir:runtime.workspace,timeoutMs:operation==='push'?120000:30000,stdoutMaxBytes:1024*1024,signal:combined,dshEnv:env.collect({agent,signal:combined}),...(policy?{sandboxPolicy:policy}:{})});
  const handle=await shell.execute(spec),job=handle.result();runtime.pending.add(job);
  let result;try{result=await job;}finally{runtime.pending.delete(job);}
  const text=x=>typeof x==='string'?x:x?.text??'';
  const output=redactText(text(result.stdout)+'\n'+text(result.stderr));
  const code=result.code??result.exitCode??null,status=result.aborted||result.timedOut||result.signal||!Number.isInteger(code)?'unknown':'exited';
  const receipt={operation,code,status,passed:status==='exited'&&code===0,output:output.slice(0,8000),truncated:output.length>8000||!!result.stdout?.truncated||!!result.stderr?.truncated};
  // Audit the actual command and outcome; no fabricated commit or push success.
  runtime.controller.store.transaction(s=>{s.gitRuns??=[];s.gitRuns.push({owner:agent.id,at:Date.now(),args,...receipt});});
  return receipt;
}
