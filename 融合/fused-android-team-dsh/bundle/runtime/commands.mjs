import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { canonical, hash, snapshotFiles, expandFiles } from './evidence.mjs';
import { prepareContainment, executeSupervised, containmentIdentity } from './process-containment.mjs';
import { redactCheck } from '../lib/redaction.mjs';

const active = new Set(['registered', 'running']);
const cancelledResult = () => ({ code: null, termination: 'cancelled', output: '', truncated: false, descendantsStopped: true, stopProof: 'not-started' });
function assertLiveAttempt(runtime, attempt) {
  const current = runtime.controller.getAttempt(attempt.id ?? attempt.attemptId);
  if (current.actorId !== attempt.actorId || !active.has(current.runStatus) || current.resourcesHeld !== true)
    throw new Error('Engineering checks require the registered live attempt and its active resource lease');
  return current;
}
function outputRoot(runtime, attempt) {
  const relative = path.join('.dsh', 'android-team', 'check-runs', attempt.id, randomUUID());
  const target = canonical(runtime.workspace, relative);
  fs.mkdirSync(target, { recursive: true, mode: 0o700 });
  const actual = fs.realpathSync(target);
  if (actual !== target) throw new Error('Check output root changed through a path alias');
  return actual;
}

// Frozen checks require both the DSH file sandbox and a separately verified
// kernel no-fork policy. Only a single leaf is supported: any process creation
// is denied before it can detach. Persist the check lease before spawning and
// settle it only from direct-child exit (or proof that no child was started).
export async function runCheck(ctx, runtime, attempt, commandId, signal) {
  const commands = runtime.commands;
  const command = commands.find(x => x.id === commandId);
  if (!command) throw new Error('Unknown frozen check id');
  const current = assertLiveAttempt(runtime, attempt);
  if (!Array.isArray(command.roles) || !command.roles.includes(current.roleId)) throw new Error('Check not allowed for this role');
  if (!Array.isArray(command.argv) || command.argv.length === 0 || command.argv.some(value => typeof value !== 'string')) throw new Error('Frozen check requires an argv vector');
  if (hash(command) !== runtime.commandHashes[commandId]) throw new Error('Frozen check changed');

  const task = runtime.controller.getTask(current.taskId);
  const before = snapshotFiles(runtime.workspace, expandFiles(runtime.workspace, task.scope.write ?? []));
  const scratch = outputRoot(runtime, current);
  const writable = [];
  for (const input of command.writableRoots ?? []) {
    const target = canonical(runtime.workspace, input);
    const rel = path.relative(runtime.workspace, target);
    if (!/^(?:build|\.gradle|\.dart_tool|\.android-test-output)(?:\/|$)/.test(rel)) throw new Error('Check writable root must be a dedicated build/cache directory');
    fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    const real = fs.realpathSync(target);
    if (real !== target) throw new Error('Check writable root changed through a path alias');
    writable.push(real);
  }
  const uniqueWritable = [...new Set(writable)];
  const policy = { mode: 'workspace-write', workspaceRoot: scratch, additionalWritableRoots: uniqueWritable, sessionId: current.actorId };
  let wrapped;
  if (!signal?.aborted) {
    try { wrapped = await ctx.sandbox.confine(command.argv, policy, signal); }
    catch (error) { if (!signal?.aborted) throw error; }
    if (!signal?.aborted && wrapped.enforcement !== 'full') throw new Error('Full command confinement unavailable');
  }

  const env = {
    PATH: '/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin',
    HOME: path.join(scratch, 'home'), TMPDIR: path.join(scratch, 'tmp'),
    LANG: 'en_US.UTF-8',
  };
  fs.mkdirSync(env.HOME, { recursive: true, mode: 0o700 });
  fs.mkdirSync(env.TMPDIR, { recursive: true, mode: 0o700 });
  // The Desktop executable is Electron; checks invoking its Node entrypoint
  // must not accidentally launch an application after environment minimization.
  if (process.versions.electron) env.ELECTRON_RUN_AS_NODE = '1';
  for (const name of ['JAVA_HOME', 'ANDROID_HOME', 'ANDROID_SDK_ROOT']) if (process.env[name]) env[name] = process.env[name];
  env.GRADLE_USER_HOME = path.join(scratch, 'gradle');
  env.ANDROID_USER_HOME = path.join(scratch, 'android');

  const timeout = Math.min(command.timeoutMs ?? 120000, 300000);
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error('Check timeout must be a finite positive duration');
  const checkId = randomUUID();
  let result, confined, preparationError;
  if (signal?.aborted) result = cancelledResult();
  else {
    // Cover capability-probe processes too. Neither abort nor a DSH turn/end
    // proves that a previously started native supervisor has stopped its leaf.
    runtime.controller.beginCheck(current.id, { id: checkId, commandId, containment: containmentIdentity, writableRoots: uniqueWritable });
    try {
      confined = await prepareContainment(wrapped, { cwd: scratch, env, signal });
      if (signal?.aborted) result = { ...cancelledResult(), ...(confined?.probeResult ? { stopProof: confined.probeResult.stopProof, stage: 'capability-probe' } : {}) };
      else {
        if (!confined) throw new Error('Verified process containment was not prepared');
        result = await executeSupervised(confined.argv, { cwd: runtime.workspace, env, timeout, signal });
      }
    } catch (error) {
      preparationError = error;
      const probe = error.probeResult;
      result = { code: null, termination: signal?.aborted ? 'cancelled' : 'containment-unavailable', output: probe?.output ?? '',
        truncated: probe?.truncated ?? false, descendantsStopped: probe?.descendantsStopped ?? error.neverStarted === true,
        stopProof: probe?.stopProof ?? (error.neverStarted ? 'not-started' : 'unverified'), stage: 'capability-probe', cleanupError: String(error) };
    }
    result = redactCheck(result);
    runtime.controller.endCheck(current.id, checkId, { stopped: result.descendantsStopped,
      evidence: [{ kind: 'native-check-stop', ...result, containment: confined?.identity ?? containmentIdentity }] });
  }

  const after = snapshotFiles(runtime.workspace, expandFiles(runtime.workspace, task.scope.write ?? []));
  const sourceChanged = JSON.stringify(before) !== JSON.stringify(after);
  const stillLive = active.has(runtime.controller.getAttempt(current.id).runStatus);
  const record = {
    id: commandId, checkId, containment: confined?.identity ?? { backend: 'not-started' }, argvHash: hash(command.argv), commandHash: hash(command),
    cwd: runtime.workspace, environmentHash: hash({ JAVA_HOME: env.JAVA_HOME ?? null, ANDROID_HOME: env.ANDROID_HOME ?? null, ANDROID_SDK_ROOT: env.ANDROID_SDK_ROOT ?? null, scratch: path.relative(runtime.workspace, scratch) }),
    ...result, sourceChanged,
    passed: result.code === 0 && !result.termination && !result.truncated && result.descendantsStopped && !sourceChanged && stillLive,
    at: new Date().toISOString(),
  };
  runtime.controller.appendEvidence(current.id, { kind: 'check', ...record });
  if (!result.descendantsStopped) {
    const error = new Error('Check direct-child exit could not be confirmed; the persistent check lease remains quarantined');
    error.code = 'CHECK_CLEANUP_FAILED'; error.check = record;
    throw error;
  }
  if (preparationError) { preparationError.check = record; throw preparationError; }
  return record;
}
