import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

// A single leaf, not an arbitrary process tree. These restrictions apply before
// exec and survive setsid/exec. Standard daemon/service delegation is denied;
// this is not a VM or a guarantee against an independently cooperating process.
const containmentRestrictions = '(deny process-fork) (deny mach-lookup) (deny network*) (deny signal)';
export const containmentPolicy = `(version 1) (allow default) ${containmentRestrictions}`;
const supervisor = fileURLToPath(new URL('./check-supervisor.py', import.meta.url));
export const containmentIdentity = Object.freeze({
  backend: 'darwin-seatbelt-single-process-v1',
  policyHash: createHash('sha256').update(containmentPolicy).digest('hex'),
  supervisorHash: createHash('sha256').update(fs.readFileSync(supervisor)).digest('hex'),
  supervisor: 'python3-isolated-waitpid-v1',
  composition: 'dsh-seatbelt-profile-append-v1',
  capture: 'bounded-stdout-stderr-v1',
  descendants: 'creation-denied',
  externalServices: 'mach-lookup-and-network-denied',
});
const runner = '/usr/bin/sandbox-exec';
const probeToken = 'android-single-process-probe-v1';
const probe = `
  const { spawnSync } = require('node:child_process');
  for (const detached of [false, true]) {
    const result = spawnSync(process.execPath, ['-e', 'process.exit(0)'], {
      detached, stdio: 'ignore', timeout: 1000,
      env: { PATH: '/usr/bin:/bin', ELECTRON_RUN_AS_NODE: '1' }
    });
    if (result.error?.code !== 'EPERM') process.exit(91);
  }
  console.log('${probeToken}');
`;
function unavailable(message, probeResult) {
  const error = new Error(`Verified single-process containment unavailable: ${message}`);
  error.code = 'CHECK_CONTAINMENT_UNAVAILABLE';
  if (probeResult) error.probeResult = probeResult;
  else error.neverStarted = true;
  return error;
}
export function wrapSingleProcess(argv) {
  if (process.platform !== 'darwin') throw unavailable(`no verified backend for ${process.platform}`);
  return [runner, '-p', containmentPolicy, ...argv];
}

// Node never signals a cached PID/PGID. The isolated, single-threaded supervisor
// is the sole reaper and receives cancellation through a pipe, also closing it
// on Host death. Only its private fd 3 can supply a waitpid stop receipt.
export function executeSupervised(argv, { cwd, env, timeout, signal } = {}) {
  if (signal?.aborted) return Promise.resolve({ code: null, termination: 'cancelled', output: '', stdout: '', stderr: '', truncated: false,
    descendantsStopped: true, stopProof: 'not-started' });
  return new Promise(resolve => {
    const child = spawn('/usr/bin/python3', ['-I', '-S', '-u', supervisor, String(timeout), ...argv], {
      cwd, env, stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
    });
    let output = '', stdout = '', stderr = '', control = '', truncated = false, settled = false, receipt, supervisorError;
    let timer;
    const finish = result => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener('abort', abort);
      // EOF tells an extant supervisor to clean its own child. A missing receipt
      // leaves the durable check lease quarantined; closing pipes is not proof.
      child.stdin?.destroy(); child.stdout?.destroy(); child.stderr?.destroy(); child.stdio?.[3]?.destroy();
      child.unref?.();
      resolve({ ...result, output, stdout, stderr, truncated });
    };
    const unverified = message => finish({ code: null, termination: signal?.aborted ? 'cancelled' : 'supervisor-error',
      descendantsStopped: false, stopProof: 'unverified', cleanupError: message });
    const abort = () => { if (!settled && !child.stdin.destroyed) child.stdin.end('cancel\n'); };
    const append = (chunk, channel) => {
      const value = chunk.toString(), remaining = 80000 - output.length;
      if (value.length > remaining) truncated = true;
      if (remaining > 0) {
        const captured = value.slice(0, remaining);
        output += captured;
        if (channel === 'stdout') stdout += captured;
        else stderr += captured;
      }
    };
    // Install this before inspecting stdio: ENFILE/EMFILE can return a handle
    // with missing pipes and queue an error for the next tick. Missing pid is
    // not by itself proof that native spawn never happened.
    child.on('error', error => unverified(String(error)));
    if (!child.stdin || !child.stdout || !child.stderr || !child.stdio?.[3]) {
      unverified('Supervisor spawn returned incomplete stdio'); return;
    }
    child.stdout.on('data', chunk => append(chunk, 'stdout')); child.stderr.on('data', chunk => append(chunk, 'stderr'));
    child.stdout.on('error', error => unverified(String(error)));
    child.stderr.on('error', error => unverified(String(error)));
    child.stdin.on('error', error => { supervisorError = String(error); });
    child.stdio[3].on('error', error => unverified(String(error)));
    child.stdio[3].on('data', chunk => {
      control += chunk.toString();
      if (control.length > 8192) { unverified('Supervisor control record exceeded its bound'); return; }
      for (;;) {
        const end = control.indexOf('\n'); if (end < 0) break;
        const line = control.slice(0, end); control = control.slice(end + 1);
        try {
          const item = JSON.parse(line);
          if (item.event === 'started') continue;
          if (item.event !== 'result' || typeof item.descendantsStopped !== 'boolean' ||
              !(item.code === null || Number.isInteger(item.code)) ||
              !['supervisor-waitpid', 'not-started', 'unverified'].includes(item.stopProof) ||
              (item.descendantsStopped && item.stopProof === 'unverified')) throw new Error('Invalid supervisor stop receipt');
          const { event, ...result } = item; receipt = result;
          if (!result.descendantsStopped) finish(result);
        } catch (error) { unverified(String(error)); return; }
      }
    });
    child.once('close', code => {
      if (receipt?.descendantsStopped && code === 0) finish(receipt);
      else unverified(supervisorError ?? 'Supervisor exited without a complete authenticated stop receipt');
    });
    timer = setTimeout(() => unverified('Supervisor stop receipt deadline exceeded'), timeout + 5000);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}

// Probe the exact policy and current runtime for every launch, through the same
// supervisor. Only benign bounded exit commands are attempted by the probe.
export async function prepareContainment(wrapped, { cwd, env, signal } = {}) {
  if (signal?.aborted) return null;
  // Seatbelt cannot be applied twice in one process. Preserve the trusted DSH
  // file-effect profile verbatim and add only denials in the same invocation.
  // Unknown/custom wrapper dialects cannot silently lose either confinement.
  wrapSingleProcess([]); // Fail closed on unsupported platforms before probing.
  const source = wrapped?.argv;
  if (wrapped?.enforcement !== 'full' || !Array.isArray(source) || source.length < 5 ||
      !['sandbox-exec', runner].includes(source[0]) || source[1] !== '-p' ||
      typeof source[2] !== 'string' || !source[2].trim() || source[3] !== '--' ||
      source.some(value => typeof value !== 'string')) throw unavailable('unsupported DSH Seatbelt wrapper');
  const profile = source[2] + '\n' + containmentRestrictions;
  const prefix = [runner, '-p', profile, '--'];
  const argv = [...prefix, ...source.slice(4)];
  const result = await executeSupervised([...prefix, process.execPath, '-e', probe], {
    cwd, env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 5000, signal,
  });
  const identity = { ...containmentIdentity, runtime: process.version, libuv: process.versions.uv,
    filePolicyHash: createHash('sha256').update(source[2]).digest('hex'),
    combinedPolicyHash: createHash('sha256').update(profile).digest('hex') };
  if (signal?.aborted && result.descendantsStopped) return { argv, identity, cancelled: true, probeResult: result };
  if (result.code !== 0 || result.termination || !result.descendantsStopped || !result.output.includes(probeToken))
    throw unavailable(result.cleanupError ?? 'kernel fork-denial probe failed', result);
  return { argv, identity };
}
