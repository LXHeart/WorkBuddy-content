import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { prepareContainment, executeSupervised, wrapSingleProcess, containmentIdentity } from '../runtime/process-containment.mjs';
import { createHash } from 'node:crypto';
const confined = (argv, profile = '(version 1) (allow default)') => ({ argv: ['sandbox-exec', '-p', profile, '--', ...argv], enforcement: 'full' });
const sha256 = value => createHash('sha256').update(value).digest('hex');

const darwin = { skip: process.platform !== 'darwin', timeout: 20000 };
function temp(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'android-containment-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()));
    assert.match(path.basename(root), /^android-containment-[A-Za-z0-9]+$/);
    assert.equal(fs.realpathSync(root), root);
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

test('pre-cancelled process capability request starts no probe', async () => {
  const abort = new AbortController(); abort.abort();
  assert.equal(await prepareContainment({ argv: [] }, { signal: abort.signal }), null);
});

test('unsupported platform fails closed instead of using an ordinary process group', () => {
  const descriptor = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    Object.defineProperty(process, 'platform', { ...descriptor, value: 'unsupported-test-platform' });
    assert.throws(() => wrapSingleProcess(['/usr/bin/true']), error => error.code === 'CHECK_CONTAINMENT_UNAVAILABLE');
  } finally { Object.defineProperty(process, 'platform', descriptor); }
});

test('kernel capability probe is required and a broken runtime cannot launch the target', darwin, async t => {
  const root = temp(t), descriptor = Object.getOwnPropertyDescriptor(process, 'execPath');
  const marker = path.join(root, 'must-not-exist');
  try {
    Object.defineProperty(process, 'execPath', { ...descriptor, value: path.join(root, 'missing-runtime') });
    await assert.rejects(prepareContainment(confined(['/usr/bin/touch', marker]), { cwd: root, env: { PATH: '/usr/bin:/bin' } }),
      error => error.code === 'CHECK_CONTAINMENT_UNAVAILABLE');
    assert.equal(fs.existsSync(marker), false);
  } finally { Object.defineProperty(process, 'execPath', descriptor); }
});

test('live preflight returns the immutable policy identity and never runs target argv', darwin, async t => {
  const root = temp(t), marker = path.join(root, 'not-started');
  const wrapped = confined(['/usr/bin/touch', marker]);
  const prepared = await prepareContainment(wrapped, { cwd: root, env: { PATH: '/usr/bin:/bin' } });
  assert.deepEqual(prepared.identity, { ...containmentIdentity, runtime: process.version, libuv: process.versions.uv,
    filePolicyHash: sha256(wrapped.argv[2]), combinedPolicyHash: sha256(prepared.argv[2]) });
  assert.equal(prepared.argv[0], '/usr/bin/sandbox-exec');
  assert.ok(prepared.argv[2].startsWith(wrapped.argv[2] + '\n'));
  assert.deepEqual(prepared.argv.slice(3), ['--', '/usr/bin/touch', marker]);
  assert.equal(fs.existsSync(marker), false);
});

test('unknown file sandbox wrappers fail closed before target startup', darwin, async () => {
  for (const wrapped of [
    { argv: ['/usr/bin/true'], enforcement: 'full' },
    { argv: ['sandbox-exec', '-f', '/unknown/profile', '--', '/usr/bin/true'], enforcement: 'full' },
    { ...confined(['/usr/bin/true']), enforcement: 'partial' },
  ]) await assert.rejects(prepareContainment(wrapped), error => error.code === 'CHECK_CONTAINMENT_UNAVAILABLE' && error.neverStarted === true);
});

test('one merged Seatbelt invocation preserves file denials and blocks detached spawn', darwin, async t => {
  const root = temp(t), allowed = path.join(root, 'allowed');
  const protectedFile = path.join(root, 'protected');
  fs.writeFileSync(protectedFile, 'unchanged');
  const profile = `(version 1) (allow default) (deny file-write*) (allow file-write* (literal "/dev/null") (literal ${JSON.stringify(allowed)}))`;
  const code = `const fs=require('node:fs');let denied=false;try{fs.writeFileSync(${JSON.stringify(protectedFile)},'wrong')}catch(e){if(e.code!=='EPERM'&&e.code!=='EACCES')throw e;denied=true}if(!denied)process.exit(91);fs.writeFileSync(${JSON.stringify(allowed)},'ok');try{require('node:child_process').spawn(process.execPath,['-e','process.exit(0)'],{detached:true,stdio:'ignore'});process.exit(92)}catch(e){if(e.code!=='EPERM')throw e}console.log('merged confinement passed')`;
  const env = { PATH: '/usr/bin:/bin', ELECTRON_RUN_AS_NODE: '1' };
  const prepared = await prepareContainment(confined([process.execPath, '-e', code], profile), { cwd: root, env });
  const result = await executeSupervised(prepared.argv, { cwd: root, env, timeout: 5000 });
  assert.equal(result.code, 0, result.output); assert.equal(result.descendantsStopped, true);
  assert.equal(result.stopProof, 'supervisor-waitpid'); assert.match(result.output, /merged confinement passed/);
  assert.equal(fs.readFileSync(protectedFile, 'utf8'), 'unchanged'); assert.equal(fs.readFileSync(allowed, 'utf8'), 'ok');
});

test('native fork, posix_spawn and double-fork cannot start; setsid and exec retain denial', darwin, async t => {
  const root = temp(t), binary = path.join(root, 'native-probe');
  const source = fileURLToPath(new URL('./fixtures/containment-probe.c', import.meta.url));
  const compiled = spawnSync('/usr/bin/xcrun', ['clang', '-Wall', '-Wextra', source, '-o', binary], { encoding: 'utf8', timeout: 15000 });
  assert.equal(compiled.error, undefined, String(compiled.error));
  assert.equal(compiled.status, 0, compiled.stderr);
  const socket = path.join(root, 'listener.sock'), server = net.createServer(connection => connection.destroy());
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(socket, resolve); });
  try {
    for (const mode of ['fork', 'exec']) {
      const argv = wrapSingleProcess([binary, mode, socket]);
      const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 3000 });
      assert.equal(result.error, undefined, String(result.error)); assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /fork denied before double-fork/); assert.match(result.stdout, /posix_spawn denied/);
      assert.match(result.stdout, /network denied/); assert.match(result.stdout, /Unix socket denied/); assert.match(result.stdout, /Mach lookup denied/);
      if (mode === 'exec') assert.match(result.stdout, /setsid and exec preserved containment/);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
