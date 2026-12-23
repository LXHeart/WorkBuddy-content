import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { executeSupervised } from '../runtime/process-containment.mjs';

const nativeSpawn = childProcess.spawn;
const supervisorPath = fileURLToPath(new URL('../runtime/check-supervisor.py', import.meta.url));
const receipt = { event: 'result', code: 0, descendantsStopped: true, stopProof: 'supervisor-waitpid' };
const tick = () => new Promise(resolve => setImmediate(resolve));
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const options = { cwd: process.cwd(), env: { PATH: '/usr/bin:/bin' }, timeout: 1 };
function fakeTransport(t, { streams = true, missingFd3 = false } = {}) {
  const child = new EventEmitter();
  child.pid = undefined; // A missing pid never proves the native launch did not happen.
  child.unref = () => { child.unreferenced = true; };
  if (streams) {
    child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.stdio = [child.stdin, child.stdout, child.stderr, missingFd3 ? null : new PassThrough()];
  }
  const mock = t.mock.method(childProcess, 'spawn', () => child);
  syncBuiltinESMExports();
  t.after(() => {
    mock.mock.restore(); syncBuiltinESMExports();
    for (const stream of child.stdio ?? []) stream?.destroy();
  });
  const start = extra => executeSupervised(['/trusted/frozen-check'], { ...options, ...extra });
  const send = value => child.stdio[3].write(JSON.stringify(value) + '\n');
  return { child, start, send };
}
function assertUnknown(result) {
  assert.equal(result.descendantsStopped, false);
  assert.equal(result.stopProof, 'unverified');
  assert.equal(result.termination, 'supervisor-error');
  assert.ok(result.cleanupError);
}

test('stdout remains machine readable while stderr stays in the complete evidence log', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.stderr.write('SecCodeCheckValidity diagnostic\n');
  f.child.stdout.write('{"value":2}');
  f.send(receipt); f.child.emit('close', 0);
  const result = await pending;
  assert.deepEqual(JSON.parse(result.stdout), { value: 2 });
  assert.equal(result.stderr, 'SecCodeCheckValidity diagnostic\n');
  assert.equal(result.output, result.stderr + result.stdout);
  assert.equal(result.truncated, false);
});

test('stdout and stderr share the bounded combined capture budget', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.stderr.write('e'.repeat(79999)); f.child.stdout.write('ok');
  f.send(receipt); f.child.emit('close', 0);
  const result = await pending;
  assert.equal(result.output.length, 80000);
  assert.equal(result.stderr.length, 79999); assert.equal(result.stdout, 'o');
  assert.equal(result.stdout.length + result.stderr.length, result.output.length);
  assert.equal(result.truncated, true);
});

test('stdout cannot forge the private stop receipt', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.stdout.write(JSON.stringify(receipt) + '\n');
  f.child.emit('close', 0);
  const result = await pending;
  assertUnknown(result);
  assert.match(result.output, /supervisor-waitpid/, 'forged stdout remains ordinary captured output');
});

test('valid private receipt requires supervisor completion', async t => {
  const f = fakeTransport(t), pending = f.start(); let settled = false;
  pending.then(() => { settled = true; });
  f.send(receipt);
  await tick();
  assert.equal(settled, false, 'a proof without supervisor exit cannot settle the runner');
  f.child.emit('close', 0);
  const result = await pending;
  assert.equal(result.descendantsStopped, true);
  assert.equal(result.stopProof, 'supervisor-waitpid');
  assert.equal(result.code, 0);
});

test('valid receipt followed by failed supervisor exit remains unverified', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.send(receipt); f.child.emit('close', 71);
  assertUnknown(await pending);
});

test('a supervisor with valid proof but no exit reaches the bounded unknown watchdog', { timeout: 8000 }, async t => {
  const f = fakeTransport(t), pending = f.start();
  f.send(receipt);
  const result = await pending;
  assertUnknown(result);
  assert.match(result.cleanupError, /deadline exceeded/);
  assert.equal(f.child.stdin.destroyed, true, 'deadline closes control stdin to request leaf cleanup');
});

for (const data of ['', '{"event":"result"', '{invalid-json}\n', 'null\n']) {
  test(`missing or malformed fd3 proof cannot release: ${JSON.stringify(data)}`, async t => {
    const f = fakeTransport(t), pending = f.start();
    if (data) f.child.stdio[3].write(data);
    f.child.emit('close', 0);
    assertUnknown(await pending);
  });
}

for (const proof of [
  { ...receipt, stopProof: 'unverified' },
  { ...receipt, stopProof: 'invented-proof' },
  { ...receipt, descendantsStopped: 'true' },
  { ...receipt, code: '0' },
]) {
  test(`invalid proof fields fail closed: ${JSON.stringify(proof)}`, async t => {
    const f = fakeTransport(t), pending = f.start();
    f.send(proof);
    assertUnknown(await pending);
  });
}

test('fd3 stream errors without a complete receipt remain unknown', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.stdio[3].emit('error', new Error('simulated fd3 read failure'));
  f.child.emit('close', 0);
  const result = await pending;
  assertUnknown(result); assert.match(result.cleanupError, /fd3 read failure/);
});

for (const streamName of ['stdout', 'stderr', 'fd3']) {
  test(`${streamName} transport error is handled and invalidates even an earlier receipt`, async t => {
    const f = fakeTransport(t), pending = f.start();
    f.send(receipt);
    const stream = streamName === 'fd3' ? f.child.stdio[3] : f.child[streamName];
    assert.doesNotThrow(() => stream.emit('error', new Error(`simulated ${streamName} transport failure`)));
    const result = await pending;
    assertUnknown(result); assert.match(result.cleanupError, new RegExp(streamName));
  });
}

test('a supervisor-confirmed failed fork may prove no leaf started but never reports command success', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.send({ event: 'result', code: null, termination: 'start-failed', descendantsStopped: true, stopProof: 'not-started' });
  f.child.emit('close', 0);
  const result = await pending;
  assert.equal(result.descendantsStopped, true); assert.equal(result.stopProof, 'not-started');
  assert.equal(result.code, null); assert.equal(result.termination, 'start-failed');
});

test('oversized control data fails closed without trusting a later result', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.stdio[3].write('x'.repeat(8193));
  const result = await pending;
  assertUnknown(result); assert.match(result.cleanupError, /exceeded its bound/);
});

for (const errorCode of ['EMFILE', 'ENFILE', 'ENOENT']) {
  test(`startup ${errorCode} without stdio installs an error handler and stays unknown`, async t => {
    const f = fakeTransport(t, { streams: false }), pending = f.start();
    assert.ok(f.child.listenerCount('error') > 0, 'listen before inspecting incomplete native spawn results');
    await tick();
    assert.doesNotThrow(() => f.child.emit('error', Object.assign(new Error(`spawn ${errorCode}`), { code: errorCode })));
    assertUnknown(await pending);
    assert.equal(f.child.unreferenced, true);
  });
}

test('startup with missing private fd3 never counts as no-start proof', async t => {
  const f = fakeTransport(t, { missingFd3: true });
  assertUnknown(await f.start());
  assert.equal(f.child.stdin.destroyed, true);
});

test('post-start transport error cannot be hidden by a later successful receipt', async t => {
  const f = fakeTransport(t), pending = f.start();
  f.child.emit('error', new Error('post-start transport failure'));
  const result = await pending;
  assertUnknown(result); assert.match(result.cleanupError, /post-start transport failure/);
});

test('cancellation uses only the supervisor control stream and still waits for proof', async t => {
  const f = fakeTransport(t), controller = new AbortController(), pending = f.start({ signal: controller.signal });
  let control = '', settled = false;
  f.child.stdin.on('data', chunk => { control += chunk.toString(); });
  f.child.kill = () => assert.fail('Node must never signal a cached PID');
  pending.then(() => { settled = true; });
  controller.abort();
  await tick();
  assert.equal(control, 'cancel\n'); assert.equal(settled, false);
  f.send({ ...receipt, code: null, termination: 'cancelled' });
  f.child.emit('close', 0);
  const result = await pending;
  assert.equal(result.termination, 'cancelled'); assert.equal(result.descendantsStopped, true);
});

test('pre-cancellation avoids spawning the supervisor entirely', async t => {
  const f = fakeTransport(t), controller = new AbortController(); controller.abort();
  const result = await f.start({ signal: controller.signal });
  assert.equal(childProcess.spawn.mock.callCount(), 0);
  assert.equal(result.descendantsStopped, true); assert.equal(result.stopProof, 'not-started');
});

function processExists(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}
async function bounded(promise, milliseconds, message) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })]); }
  finally { clearTimeout(timer); }
}

test('real Python supervisor treats Host stdin EOF as cancellation, closes leaf proof fd and reaps the leaf', {
  skip: process.platform === 'win32', timeout: 12000,
}, async t => {
  const leafCode = [
    'import errno,json,os,signal,time',
    'signal.signal(signal.SIGTERM,signal.SIG_IGN)',
    'closed=False',
    'try: os.fstat(3)',
    'except OSError as error: closed=error.errno==errno.EBADF',
    'os.write(1,(json.dumps({"leafReady":os.getpid(),"fd3Closed":closed,"stdinEof":os.read(0,1)==b""})+"\\n").encode())',
    // Even a broken supervisor cannot leave an indefinite process in this fixture.
    'deadline=time.monotonic()+5',
    'while time.monotonic()<deadline: time.sleep(0.05)',
  ].join('\n');
  const child = nativeSpawn('/usr/bin/python3', ['-I', '-S', '-u', supervisorPath, '2000', '/usr/bin/python3', '-I', '-S', '-u', '-c', leafCode], {
    env: { PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
  });
  let output = '', readyBuffer = '', errors = '', control = '', closed = false, leafPid;
  const records = [];
  let resolveReady;
  const ready = new Promise(resolve => { resolveReady = resolve; });
  const completion = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => { closed = true; resolve({ code, signal }); });
  });
  child.stdout.on('data', chunk => {
    const value = chunk.toString(); output += value; readyBuffer += value;
    for (;;) {
      const end = readyBuffer.indexOf('\n'); if (end < 0) break;
      const line = readyBuffer.slice(0, end); readyBuffer = readyBuffer.slice(end + 1);
      if (line.includes('leafReady')) { const data = JSON.parse(line); leafPid = data.leafReady; resolveReady(data); }
    }
  });
  child.stderr.on('data', chunk => { errors += chunk.toString(); });
  child.stdin.on('error', () => {});
  child.stdio[3].on('data', chunk => {
    control += chunk.toString();
    for (;;) {
      const end = control.indexOf('\n'); if (end < 0) break;
      records.push(JSON.parse(control.slice(0, end))); control = control.slice(end + 1);
    }
  });
  t.after(async () => {
    if (!closed) child.stdin.end();
    await bounded(completion, 7000, `supervisor fixture did not end: ${errors}`);
    leafPid ??= records.find(item => item.event === 'started')?.pid;
    if (leafPid) {
      const deadline = Date.now() + 6000;
      while (processExists(leafPid) && Date.now() < deadline) await delay(20);
      assert.equal(processExists(leafPid), false, 'finite fixture leaf must be reaped during teardown');
    }
    for (const stream of child.stdio) stream?.destroy();
  });
  const leaf = await bounded(Promise.race([ready, completion.then(ended => {
    throw new Error(`supervisor ended before leaf readiness: ${JSON.stringify({ ended, output, errors, records })}`);
  })]), 3000, 'leaf never became ready');
  assert.equal(leaf.fd3Closed, true, 'the leaf cannot access the authenticated receipt pipe');
  assert.equal(leaf.stdinEof, true, 'leaf stdin is /dev/null, not the Host control stream');
  const start = Date.now(); child.stdin.end();
  const ended = await bounded(completion, 5000, `supervisor failed to handle EOF: ${errors}`);
  assert.equal(ended.code, 0, errors); assert.equal(ended.signal, null);
  assert.ok(Date.now() - start >= 900, 'TERM-resistant leaf requires the SIGKILL grace interval');
  const result = records.findLast(item => item.event === 'result');
  assert.equal(result?.termination, 'cancelled');
  assert.equal(result?.descendantsStopped, true); assert.equal(result?.stopProof, 'supervisor-waitpid');
  assert.equal(records.find(item => item.event === 'started')?.pid, leafPid);
  assert.equal(processExists(leafPid), false, 'waitpid proof arrives after the leaf is gone');
});
