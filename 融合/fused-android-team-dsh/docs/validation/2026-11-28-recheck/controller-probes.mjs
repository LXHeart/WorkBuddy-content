import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Controller, ReleaseManager, digest } from '../../../bundle/lib/index.mjs';
import { AndroidRuntime } from '../../../bundle/runtime/adapter.mjs';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-controller-review-evidence-')));
const releases = new ReleaseManager({ stateDir: path.join(root, '.state/evolution') });
const writer = releases.bootstrap({ roleId: 'android-state', version: 'v0001', files: { 'SKILL.md': 'writer' }, actorId: 'installer' });
const qa = releases.bootstrap({ roleId: 'qa-android', version: 'v0001', files: { 'SKILL.md': 'qa' }, actorId: 'installer' });
const c = new Controller({ workspaceRoot: root, stateDir: path.join(root, '.state/controller') });
const task = (id, write = [], resources = [], extra = {}) => c.registerTask({
  id, objective: 'One scoped work item', deliverable: 'One output', ac: [id + '-ac'], baseline: 'frozen',
  scope: { read: [], write, forbid: [] }, contracts: { frozen: true, input: 'input', output: 'output' },
  selfTests: ['unit'], integrationOwner: 'integrator', seams: ['one seam'], resources, ...extra,
});
const create = (id, release = writer, suffix = '') => c.createAttempt(id, {
  actorId: id + '-actor' + suffix, roleId: release.roleId, release,
  route: { provider: 'authorized', model: 'model' }, parentSessionId: 'parent',
});
const errorCode = f => { try { f(); return 'NO_ERROR'; } catch (error) { return error.code ?? error.message; } };
const observations = [];

task('resource1', ['a.txt'], ['avd:pixel']);
const a = create('resource1');
c.finishRun(a.id, { status: 'completed' });
task('resource2', ['a.txt']);
observations.push({ case: 'resource_write_lock', held: c.getAttempt(a.id).resourcesHeld,
  status: c.getAttempt(a.id).resourceStatus, create: errorCode(() => create('resource2')) });

task('check1', ['b.txt']);
const b = create('check1');
c.beginCheck(b.id, { id: 'check-b', commandId: 'command', containment: { backend: 'fixture' } });
c.finishRun(b.id, { status: 'error' });
c.endCheck(b.id, 'check-b', { stopped: true, evidence: ['host actual stop'] });
task('check2', ['b.txt']);
const afterCheck = c.getAttempt(b.id);
observations.push({ case: 'late_check_stop_needs_handoff', pending: c._pendingChecks(afterCheck).length,
  status: afterCheck.runStatus, held: afterCheck.resourcesHeld, currentCreate: errorCode(() => create('check2')),
  proposedActive: !new Set(['completed', 'error']).has(afterCheck.runStatus) || c._pendingChecks(afterCheck).length > 0 });

const readRevision = () => JSON.parse(fs.readFileSync(c.store.file, 'utf8')).revision;
const beforeRevision = readRevision();
let syncs = 0;
const realSync = fs.fsyncSync;
try {
  fs.fsyncSync = (...args) => { syncs++; return realSync(...args); };
  c.getState(); c.getState(); c.getState();
} finally { fs.fsyncSync = realSync; }
observations.push({ case: 'three_read_snapshots', beforeRevision, afterRevision: readRevision(), fsyncCalls: syncs });

fs.writeFileSync(path.join(root, 'remove.txt'), 'old');
task('delete', ['remove.txt']);
const d = create('delete');
fs.unlinkSync(path.join(root, 'remove.txt'));
const report = { changedPaths: [], tests: [], evidence: ['observer statement'], unfinished: [], deviations: [] };
observations.push({ case: 'delete_file_report',
  hash: errorCode(() => c.submitReport(d.id, { ...report, changedPaths: [{ path: 'remove.txt', hash: digest('old') }] })),
  nullHash: errorCode(() => c.submitReport(d.id, { ...report, changedPaths: [{ path: 'remove.txt', hash: null, deleted: true }] })) });
c.complete(d.id, { report });
observations.push({ case: 'delete_omitted_from_report', acceptance: errorCode(() => c.setAcceptance(d.id, {
  actorId: 'independent-qa', status: 'passed', assertions: { 'delete-ac': true }, evidence: ['qa'],
})) });

task('target');
const target = create('target');
c.complete(target.id, { report });
task('qa', [], [], { evidenceAttempts: [target.id] });
const verifier = create('qa', qa);
c.beginCheck(verifier.id, { id: 'qa-check', commandId: 'gui-check', containment: { backend: 'fixture' } });
c.submitReport(verifier.id, { ...report, unfinished: ['GUI was not observed'],
  acceptance: { status: 'passed', assertions: { 'target-ac': true } } });
c.finishRun(verifier.id, { status: 'completed' });
// Invoke the actual runtime entrypoint, using only a minimal Host identity shell.
const runtime = { controller: c, assertOwner: AndroidRuntime.prototype.assertOwner, role: () => ({ group: 'qa' }) };
const accepted = AndroidRuntime.prototype.accept.call(runtime, { id: 'parent' }, target.id, verifier.id);
observations.push({ case: 'incomplete_verifier_acceptance', targetAcceptance: accepted.acceptanceStatus,
  verifierPendingChecks: c._pendingChecks(c.getAttempt(verifier.id)).length,
  verifierUnfinished: c.getAttempt(verifier.id).report.unfinished });
const queueBefore = c.queue.list().length;
AndroidRuntime.prototype.accept.call(runtime, { id: 'parent' }, target.id, verifier.id);
AndroidRuntime.prototype.accept.call(runtime, { id: 'parent' }, target.id, verifier.id);
observations.push({ case: 'identical_acceptance_replay', queueBefore, queueAfter: c.queue.list().length });

task('retry');
const first = create('retry');
c.complete(first.id, { report });
c.setAcceptance(first.id, { actorId: 'reviewer', status: 'failed', assertions: { 'retry-ac': false }, evidence: ['v1 failed'] });
const second = create('retry', writer, '-2');
c.complete(second.id, { report });
c.setAcceptance(second.id, { actorId: 'reviewer', status: 'passed', assertions: { 'retry-ac': true }, evidence: ['v2 passed'] });
const beforeStatus = c.getTask('retry').status;
c.setAcceptance(first.id, { actorId: 'reviewer', status: 'failed', assertions: { 'retry-ac': false }, evidence: ['late v1 failed'] });
observations.push({ case: 'stale_failure_overwrites_task', beforeStatus,
  afterStatus: c.getTask('retry').status, latestAttemptAcceptance: c.getAttempt(second.id).acceptanceStatus });

console.log(JSON.stringify({ verification: 'local-real-core-runtime-entrypoint-with-minimal-host-shell', root, observations }, null, 2));
