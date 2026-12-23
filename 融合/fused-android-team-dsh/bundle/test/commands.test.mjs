import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { runCheck } from '../runtime/commands.mjs';
import { hash } from '../runtime/evidence.mjs';
import { digest } from '../lib/store.mjs';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const darwin = { skip: process.platform !== 'darwin', timeout: 15000 };
function alive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}
async function until(predicate, description, timeout = 5000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) { assert.ok(Date.now() < deadline, description); await wait(20); }
}
function fixture(t, makeCommand) {
  const workspace = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-command-')));
  const pidFile = path.join(workspace, 'build', 'processes.json');
  const readyFile = path.join(workspace, 'build', 'ready');
  const f = { workspace, pidFile, readyFile, cancel: new AbortController(), evidence: [], confinementCalls: 0, checkRuns: {} };
  const knownPids = () => {
    if (!fs.existsSync(pidFile)) return [];
    const pids = Object.values(JSON.parse(fs.readFileSync(pidFile, 'utf8')));
    assert.ok(pids.every(pid => Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid));
    return pids;
  };
  f.assertStopped = () => {
    const pids = knownPids(); assert.equal(pids.length, 1, 'only the direct leaf may have been created');
    for (const pid of pids) assert.equal(alive(pid), false, `process ${pid} must exit before evidence is recorded`);
  };
  t.after(async () => {
    f.cancel.abort();
    for (const pid of knownPids()) if (alive(pid)) process.kill(pid, 'SIGKILL');
    if (f.pending) await f.pending.catch(() => {});
    await until(() => knownPids().every(pid => !alive(pid)), 'fixture direct child must be reaped', 2000);
    assert.equal(path.dirname(workspace), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(workspace), /^android-command-[A-Za-z0-9]+$/);
    assert.equal(fs.realpathSync(workspace), workspace);
    fs.rmSync(workspace, { recursive: true, force: true });
  });
  for (const relative of ['.dsh/android-team', 'tests', 'build']) fs.mkdirSync(path.join(workspace, relative), { recursive: true });
  const command = typeof makeCommand === 'function' ? makeCommand(f) : makeCommand;
  const attempt = { id: 'attempt-1', actorId: 'actor-1', taskId: 'task-1', roleId: 'qa-android', runStatus: 'running', resourcesHeld: true };
  const task = { scope: { read: ['src/'], write: ['tests/'] } };
  const runtime = {
    workspace, stateDir: path.join(workspace, '.dsh', 'android-team'), commands: [command], commandHashes: { [command.id]: hash(command) },
    controller: {
      getAttempt: id => { assert.equal(id, attempt.id); return structuredClone(attempt); },
      getTask: id => { assert.equal(id, 'task-1'); return task; },
      beginCheck: (id, value) => { assert.equal(id, attempt.id); digest(value); f.checkRuns[value.id] = { ...value, stopped: false }; f.onBegin?.(value); },
      endCheck: (id, checkId, value) => { assert.equal(id, attempt.id); digest(value); assert.ok(f.checkRuns[checkId]); Object.assign(f.checkRuns[checkId], value); },
      appendEvidence: (id, value) => { assert.equal(id, attempt.id); digest(value); f.onEvidence?.(value); f.evidence.push(value); },
    },
  };
  const ctx = { sandbox: { confine: async (argv, policy) => {
    f.confinementCalls++; assert.equal(policy.mode, 'workspace-write');
    assert.ok(policy.workspaceRoot.startsWith(runtime.stateDir + path.sep));
    const roots = [policy.workspaceRoot, ...policy.additionalWritableRoots];
    const profile = '(version 1) (allow default) (deny file-write*) (allow file-write* (literal "/dev/null") ' +
      roots.map(root => `(subpath ${JSON.stringify(root)})`).join(' ') + ')';
    return { argv: ['sandbox-exec', '-p', profile, '--', ...argv], enforcement: 'full' };
  } } };
  Object.assign(f, { runtime, ctx, attempt, command });
  f.run = (signal = f.cancel.signal) => { f.pending = runCheck(ctx, runtime, attempt, command.id, signal); f.pending.catch(() => {}); return f.pending; };
  return f;
}
function command(code, options = {}) {
  return { id: 'check', roles: ['qa-android'], argv: [process.execPath, '-e', code], timeoutMs: 5000, ...options };
}
function stubbornLeaf(f, { timeoutMs = 5000, detached = false } = {}) {
  return command(`
    const fs = require('node:fs');
    process.on('SIGTERM', () => {});
    try {
      require('node:child_process').spawn(process.execPath, ['-e', 'process.exit(0)'], { detached: ${detached}, stdio: 'ignore' });
      process.exit(92);
    } catch (error) { if (error.code !== 'EPERM') throw error; }
    fs.writeFileSync(${JSON.stringify(f.pidFile)}, JSON.stringify({ parent: process.pid }));
    fs.writeFileSync(${JSON.stringify(f.readyFile)}, 'fork-denied-and-handler-ready');
    console.log('leaf ready');
    setInterval(() => {}, 1000);
  `, { writableRoots: ['build/'], timeoutMs });
}
function assertFailedEvidence(f, result, termination) {
  assert.equal(result.termination, termination); assert.equal(result.passed, false);
  assert.equal(result.descendantsStopped, true); assert.equal(f.evidence.length, 1);
  assert.deepEqual(f.evidence[0], { kind: 'check', ...result });
  assert.equal(f.attempt.resourcesHeld, true, 'runCheck must not release the attempt resource lease');
}

test('check rejects a terminal attempt before asking for confinement', async t => {
  const f = fixture(t, command('process.exit(0)')); f.attempt.runStatus = 'completed';
  await assert.rejects(f.run(), /live attempt/); assert.equal(f.confinementCalls, 0); assert.equal(f.evidence.length, 0);
});

test('normal single-process check records output, verified policy and direct-child exit', darwin, async t => {
  const f = fixture(t, command("console.log('check passed')"));
  f.onBegin = () => assert.equal(f.evidence.length, 0);
  const result = await f.run();
  assert.equal(result.code, 0); assert.equal(Object.hasOwn(result, 'termination'), false);
  assert.deepEqual(result, JSON.parse(JSON.stringify(result))); assert.equal(result.stdout, 'check passed\n');
  assert.ok(result.output.includes(result.stdout));
  if (result.stderr) assert.ok(result.output.includes(result.stderr), 'Host diagnostics remain in the complete evidence log');
  assert.equal(result.descendantsStopped, true); assert.equal(result.stopProof, 'supervisor-waitpid'); assert.equal(result.passed, true);
  assert.equal(result.containment.backend, 'darwin-seatbelt-single-process-v1');
  assert.equal(f.checkRuns[result.checkId].stopped, true); assert.deepEqual(f.checkRuns[result.checkId].writableRoots, []);
  assert.deepEqual(f.evidence, [{ kind: 'check', ...result }]);
});

test('R1 real confined checker redacts stdout, stderr and stop evidence before persistence',darwin,async t=>{
 const f=fixture(t,command(`process.stdout.write(JSON.stringify({password:'synthetic-check-password',value:2})); process.stderr.write('Authorization: Bearer synthetic-check-token');`));
 const result=await f.run();
 for(const value of [result,f.evidence,f.checkRuns]){
  assert(!JSON.stringify(value).includes('synthetic-check-password'));assert(!JSON.stringify(value).includes('synthetic-check-token'));
 }
 assert.equal(result.outputRedacted,true);assert.equal(result.code,0);assert.equal(result.descendantsStopped,true);
 assert.equal(result.commandHash,hash(f.command));assert.equal(JSON.parse(result.stdout).value,2);
 assert.deepEqual(f.evidence,[{kind:'check',...result}]);
});

test('missing command is an explicit failed sandbox launch, never a successful check', darwin, async t => {
  const f = fixture(t, state => command('', { argv: [path.join(state.workspace, 'build', 'missing-executable')] }));
  const result = await f.run(); assert.notEqual(result.code, 0); assert.equal(result.passed, false);
  assert.equal(result.descendantsStopped, true); assert.equal(f.checkRuns[result.checkId].stopped, true);
});

test('pre-cancelled check records failure without confinement or process startup', async t => {
  const f = fixture(t, state => command(`require('node:fs').writeFileSync(${JSON.stringify(state.readyFile)}, 'started')`));
  f.cancel.abort(); const result = await f.run(); assertFailedEvidence(f, result, 'cancelled');
  assert.equal(result.stopProof, 'not-started'); assert.equal(f.confinementCalls, 0);
  assert.equal(fs.existsSync(f.readyFile), false); assert.deepEqual(f.checkRuns, {});
});

for (const reject of [false, true]) test(`cancellation while file confinement resolves prevents startup (${reject ? 'throws' : 'returns'})`, async t => {
  const f = fixture(t, command('throw new Error("must not start")'));
  f.ctx.sandbox.confine = async argv => { f.cancel.abort(); await wait(10); if (reject) throw new Error('aborted'); return { argv, enforcement: 'full' }; };
  assertFailedEvidence(f, await f.run(), 'cancelled'); assert.deepEqual(f.checkRuns, {});
});

test('partial file sandbox cannot use process containment as a substitute', async t => {
  const f = fixture(t, command('process.exit(0)'));
  f.ctx.sandbox.confine = async argv => ({ argv, enforcement: 'partial' });
  await assert.rejects(f.run(), /Full command confinement unavailable/); assert.deepEqual(f.checkRuns, {});
});

test('failed persistent check registration prevents the user command from starting', darwin, async t => {
  const f = fixture(t, state => command(`require('node:fs').writeFileSync(${JSON.stringify(state.readyFile)}, 'started')`));
  f.runtime.controller.beginCheck = () => { throw new Error('check lease unavailable'); };
  await assert.rejects(f.run(), /check lease unavailable/); assert.equal(fs.existsSync(f.readyFile), false);
});

for (const detached of [false, true]) test(`kernel denies ${detached ? 'detached' : 'ordinary'} child creation on normal exit`, darwin, async t => {
  const f = fixture(t, state => command(`
    const fs = require('node:fs');
    fs.writeFileSync(${JSON.stringify(state.pidFile)}, JSON.stringify({parent:process.pid}));
    try { require('node:child_process').spawn(process.execPath, ['-e','process.exit(0)'], { detached:${detached},stdio:'ignore' }); process.exit(93); }
    catch (error) { if(error.code!=='EPERM') throw error; console.log('creation denied'); }
  `, { writableRoots: ['build/'] }));
  f.onEvidence = () => f.assertStopped(); const result = await f.run();
  assert.equal(result.passed, true); assert.match(result.output, /creation denied/); f.assertStopped();
});

for (const reason of ['cancelled', 'timeout']) test(`${reason} after detached spawn denial waits for a SIGTERM-resistant leaf exit`, darwin, async t => {
  const f = fixture(t, state => stubbornLeaf(state, { detached: true, timeoutMs: reason === 'timeout' ? 1800 : 5000 }));
  f.onEvidence = () => f.assertStopped(); const pending = f.run();
  await until(() => fs.existsSync(f.readyFile), 'leaf must reach denied detached spawn and install handler');
  const start = Date.now(); if (reason === 'cancelled') f.cancel.abort();
  const result = await pending; assertFailedEvidence(f, result, reason); f.assertStopped();
  assert.ok(Date.now() - start >= 900, 'must cross SIGTERM grace before SIGKILL');
  assert.equal(result.stopProof, 'supervisor-waitpid'); assert.equal(f.checkRuns[result.checkId].stopped, true);
});

for (const failedStage of ['probe', 'probe-aborted', 'check']) test(`unconfirmed ${failedStage} persists a failed lease and cannot turn into no-start cancellation`, darwin, async t => {
  const f = fixture(t, command('process.exit(0)'));
  const original = childProcess.spawn; let launches = 0;
  const mock = t.mock.method(childProcess, 'spawn', (...args) => {
    launches++;
    if (failedStage === 'check' && launches === 1) return original(...args);
    const fake = new EventEmitter();
    Object.assign(fake, { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), unref() {} });
    fake.stdio = [fake.stdin, fake.stdout, fake.stderr, new PassThrough()];
    process.nextTick(() => {
      if (failedStage === 'probe-aborted') f.cancel.abort();
      fake.stdio[3].write(JSON.stringify({ event: 'result', code: null, termination: 'cancelled', descendantsStopped: false,
        stopProof: 'unverified', cleanupError: 'simulated signal denial' }) + '\n');
    });
    return fake;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(f.run(), error => {
      assert.equal(error.code, 'CHECK_CLEANUP_FAILED'); assert.equal(error.check.descendantsStopped, false);
      assert.equal(error.check.passed, false); assert.equal(error.check.stopProof, 'unverified');
      assert.match(error.check.cleanupError, /simulated signal denial/); return true;
    });
    assert.equal(f.evidence.length, 1); assert.equal(Object.values(f.checkRuns)[0].stopped, false);
    assert.equal(f.attempt.resourcesHeld, true);
  } finally { mock.mock.restore(); syncBuiltinESMExports(); }
});
