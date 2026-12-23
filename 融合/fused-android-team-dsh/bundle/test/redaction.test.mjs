import test from 'node:test';
import assert from 'node:assert/strict';
import { redactText, redactData, redactReport, redactCheck, REDACTED } from '../lib/redaction.mjs';
import { projectEvents, hash } from '../runtime/evidence.mjs';

const secrets = ['synthetic-password', 'synthetic-api', 'synthetic-token', 'synthetic-secret', 'synthetic-auth'];
const sensitive = { password:secrets[0], API_KEY:secrets[1], nested:[{ access_token:secrets[2], secret:secrets[3], Authorization:`Bearer ${secrets[4]}` }], ordinary:'visible' };
function noSecrets(value) { const text = JSON.stringify(value); for (const secret of secrets) assert.ok(!text.includes(secret), secret); }

test('structured, escaped JSON and mixed log secrets are redacted idempotently', () => {
  for (const input of [JSON.stringify(sensitive), JSON.stringify(JSON.stringify(sensitive)), `prefix ${JSON.stringify(sensitive)} suffix`,
    `password='${secrets[0]}' api-key="${secrets[1]}"\naccess_token=${secrets[2]} secret=${secrets[3]}\nAuthorization: Bearer ${secrets[4]}`,
    JSON.stringify({ password:'with "escaped" quotes', child:{ password:{ raw:secrets[0] } } }),
    '{"pa\\u0073sword":"synthetic-password"}', `Cookie: session=${secrets[0]}; auth=${secrets[1]}`,
    `password="${secrets[0]}`, `{"password":"${secrets[0]}`, `secret='${secrets[3]}`]) {
    const safe = redactText(input); noSecrets(safe); assert.equal(redactText(safe), safe);
  }
  assert.equal(redactText('Authorization: Bearer synthetic-auth'), `Authorization: ${REDACTED}`);
  noSecrets(redactData(sensitive)); assert.equal(redactData(sensitive).ordinary, 'visible');
});

test('all observable event payloads and error paths redact secrets before projection hashing', () => {
  const snapshot = { session:{id:'child'}, events:[
    { seq:0, type:'assistant/message', data:{message:{content:[{type:'text',text:JSON.stringify(sensitive)},{type:'tool-call',arguments:JSON.stringify(sensitive)}]}} },
    { seq:1, type:'tool/call', data:{arguments:sensitive} },
    { seq:2, type:'tool/result', data:{error:sensitive,message:{content:[{type:'file',attachment:sensitive}]}} },
    { seq:3, type:'turn/end', data:{reason:{kind:'error',message:JSON.stringify(sensitive)}} },
    { seq:4, type:'request/context', data:sensitive },
  ] };
  const projected = projectEvents(snapshot); noSecrets(projected);
  assert.equal(projected.sha256, hash(projected.events));
});

test('report sanitization preserves assertion names, artifact hashes and control bindings', () => {
  const report = { changedPaths:[{path:'secret',hash:'a'.repeat(64)}],tests:[sensitive],evidence:[sensitive],unfinished:['password=synthetic-password'],deviations:[],
    acceptance:{status:'passed',assertions:{password:true,secret:false},evidence:[sensitive]} };
  const safe = redactReport(report); noSecrets(safe);
  assert.deepEqual(safe.changedPaths, report.changedPaths); assert.deepEqual(safe.acceptance.assertions, report.acceptance.assertions);
  assert.deepEqual(redactReport(safe), safe);
  assert.deepEqual(redactData({evaluationBinding:{queueKey:'a'.repeat(64),attemptId:'password',evidenceRevision:2,fence:1}}),
    {evaluationBinding:{queueKey:'a'.repeat(64),attemptId:'password',evidenceRevision:2,fence:1}});
});

test('checker redaction marks changed output without rewriting stop proof or command identity', () => {
  const raw = { stdout:JSON.stringify(sensitive),stderr:'password=synthetic-password',output:JSON.stringify(sensitive),code:0,descendantsStopped:true,stopProof:'supervisor-waitpid',commandHash:'b'.repeat(64) };
  const safe = redactCheck(raw); noSecrets(safe);
  assert.equal(safe.outputRedacted,true); assert.equal(safe.commandHash,raw.commandHash); assert.equal(safe.stopProof,raw.stopProof);
  assert.deepEqual(redactCheck(safe), safe);
  assert.equal(redactCheck({stdout:'{"value":2}'}).outputRedacted,undefined);
});
