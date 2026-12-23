> 0.2.0 模型配置：用户命令 read/sync/preview/save 通过独立 `.android-models.json` revision/CAS 保存，不改工程 setup 或历史账本。runtime 每次新派发读取配置；attempt.routeDecision 记录配置 hash/revision、计划/实际路由和启动前失败类别。android_status.routing 增加 revision 和各子角色 preview。显式 routeId/固定对照不自动换模型，已启动 actor 不自动重放。面板保存同时确认当前 root，普通模型配置无需重启。

# Host-independent core API

All public methods are synchronous and throw an `Error` with a stable `code` on rejection. No third-party dependency or DSH service is used. Import `Controller` from `./controller.mjs`, `PersistentQueue` from `./queue.mjs`, `ReleaseManager` (alias `ReleaseStore`) from `./release.mjs`, or all exports from `./index.mjs`.

## Storage and trust boundary

Every instance re-reads and writes the same JSON state under a process lock. State commits use fsync, temporary file and atomic rename; queue result and queue metadata share the same transactional state. The Lamport bakery lock assigns a never-reused PID/UUID ticket file to each transaction. A dead process's ticket can be recovered without unlinking a replacement owner's ticket; an alive owner is never replaced because a wall clock timeout expired. Even an interrupted initial payload write has its PID in the ticket filename, so recovery does not depend on an arbitrary stale timeout. Corrupt state is rejected, never silently reset. The state directory must not use symlink ancestors.

`Controller` enforces scope only for callers that use `assertRead`/`assertWrite`. A caller given arbitrary shell/filesystem access can bypass the library, so the Host must expose controlled read/write/command tools and protect state and immutable skill directories. Paths are literal: no wildcards, traversal or symlink components (even links back inside the workspace). Callers must perform the actual write without yielding after the scope check; hostile external processes swapping filesystem ancestors are outside this cooperative process boundary.

## Controller

```js
const controller = new Controller({
  workspaceRoot: '/real/project', // alias workspace
  stateDir: '/real/project/.dsh/android-team/controller', // alias root
  policyVersion: 'v1', maxActive: 8,
  // If omitted, authorized route selection remains the trusted Host's job.
  allowedRoutes: [{ provider: 'authorized-provider', model: 'authorized-model' }],
});
const task = {
  id: 'login-state', kind: 'leaf', // kind:'meta' or meta:true excludes evaluation recursion
  objective: 'Prevent a second login submission while the request is pending',
  deliverable: 'One login state machine and its engineering tests',
  ac: ['AC-login-once'], dependencies: [], baseline: 'commit-or-content-manifest-hash',
  scope: { read: ['contracts/login.json'], write: ['src/login-state.mjs', 'tests/login-state.test.mjs'], forbid: [] },
  contracts: { input: 'contracts/login.json#request-v1', output: 'login-state-v1', frozen: true },
  selfTests: ['node --test tests/login-state.test.mjs'],
  integrationOwner: 'android-integrator', seams: ['state-to-page-events'], resources: [],
};
controller.registerTask(task);
const attempt = controller.createAttempt(task.id, {
  actorId: 'reserved-child-session-id', parentSessionId: 'lead-session-id',
  roleId: release.roleId, release, // full resolve() object, copied and hash-checked
  route: { provider: 'authorized-provider', model: 'authorized-model' },
  preset: 'fused-android-engineering-v0001', parentStartSeq: 14,
});
controller.bindRun(attempt.id, { childSessionId: attempt.actorId, messageId: 'dispatch-message', startSeq: 0 });
controller.assertWrite(attempt.id, 'src/login-state.mjs'); // returns absolute path
controller.appendEvidence(attempt.id, { kind: 'process', ref: 'registered-session-window', hash: '...' });
controller.submitReport(attempt.id, {
  changedPaths: [{ path: 'src/login-state.mjs', hash: 'SHA256-of-current-file-bytes' }],
  tests: [{ command: 'node --test tests/login-state.test.mjs', exitCode: 0 }],
  evidence: ['trusted-test-log-ref'], unfinished: [], deviations: [],
});
controller.finishRun(attempt.id, { status: 'completed', endSeq: 28 });
controller.setAcceptance(attempt.id, {
  actorId: 'independent-qa-session', status: 'passed',
  assertions: { 'AC-login-once': true }, evidence: ['independent-targeted-run-ref'],
});
```

For a proposed candidate, configure a separate Controller in `<project>/.dsh/android-team/comparisons/<comparisonId>/candidate` with `{validationWorkspace:true,validationAuthorizer:({release,binding,actorId,workspace,taskId})=> /* trusted manifest authentication */ true}`. Register only `kind:'meta'` validation tasks and call `createValidationAttempt(taskId,{candidate,...normalAttemptFields,validationBinding})`. The binding must include `candidateHash`, `parentHash`, `policyHash`, `caseId`, `inputHash`, `assertionsHash`, and exact absolute `isolatedWorkspace`; the trusted authorizer additionally checks the prepared comparison manifest and authentic actor. This API records `validationOnly:true, validationStatus:'unverified'` without changing `release.verified`. Ordinary `createAttempt` ignores any attempt to inject a `validationOnly` flag and continues rejecting proposed packages. Baseline and judge use normal verified releases in separate meta workspaces. This API never publishes a candidate or grants product acceptance.

`registerAttempt({task,...attemptFields})` combines task registration and attempt creation (or use `{taskId,...}` for an existing task). `bindChild` aliases `bindRun`. `complete(id,{status,endSeq,error,report?})` combines optional report and finish. Re-registering the same task is idempotent; changing its frozen contract is rejected. Retrying always creates a new attempt. `getState()` returns `{tasks:{id:task},attempts:{id:attempt},queue:{key:item},bugs,...}`. `getTask(id)`, `getAttempt(id)`, `getBug(id)` throw `NOT_FOUND` if absent.

Attempt fields include `id`, `attemptId`, `taskId`, `actorId`, `roleId`, `parentSessionId`, `childSessionId`, `startSeq`, `endSeq`, `runStatus`, `reportStatus`, `acceptanceStatus`, `release`, `route`, `evidence`, `evidenceRevision`, `resourcesHeld`, `resourceStatus`. Runtime success never implies report receipt or independent acceptance. A normal stop with only “processing” remains report missing / acceptance pending. Reports are immutable; supplemental evidence is append-only and deduplicated by content hash. Every new evidence revision after a terminal outcome creates another evaluation input revision. Add evidence before `finishRun` to have the initial queued input cover it.

Run terminal statuses: `completed`, `failed`, `cancelled`, `aborted`, `error`, `max-tokens`, `refusal`, `interrupted`, `start_failed`. Launch failure has no fabricated child ID. Duplicate identical terminal notifications are idempotent; conflicting outcomes are rejected. A bound continuable session can later execute another attempt after stopping its earlier one. `continueAttempt(id,{messageId,startSeq})` records additional instructions while a run remains active.

Scope entries ending with `/` grant descendants; existing directories are normalized to trailing `/`. Literal file entries grant only that file. Parent/child write domains conflict, as do the same file and device/resource ID. Separate files may execute concurrently. Resource IDs are opaque (`avd:pixel-api35`, `build:gradle`); they must be selected by trusted Host policy. A completed run with no unconfirmed native check releases file ownership but quarantines requested resources until `releaseResources(id,{actorStopped:true,resourcesReady:true,evidence:[...]})`. `finishRun(...,{resourcesSafe:true})` is a trusted Host shortcut for resource readiness and must never be copied from a model report; it cannot override an unconfirmed native check. Recovery never steals resources merely because a timeout elapsed.

Trusted Host checks call `beginCheck(attemptId,{id,commandId,containment,writableRoots:[]})` before launching even a capability probe. This records a durable `checkRuns` entry and retains shared build/cache roots in `checkWriteDomains`. Overlapping tasks or checks conflict with these roots. A pending check prevents ordinary writes, execution continuation and acceptance. Call `endCheck(attemptId,checkId,{stopped,evidence:[...]})` only from authenticated Host observations; a model boolean is not a stop receipt. `stopped:false`, a Host crash, `finishRun`, `recover` and resource-ready shortcuts cannot release the attempt's file or resource leases while any check remains unconfirmed. Even after `stopped:true`, a terminal attempt requires a separate explicit resource handoff. Historical checks without an associated durable lease or recognized single-process/no-start proof are imported as unconfirmed, even when an old process-group-only record says `descendantsStopped:true`. Their original evidence is preserved. Unknown write roots conservatively reserve the entire workspace. Recovery does not invent a native stop proof, and there is no model-facing force-release API.

`recover({observations:[{attemptId,stopped:true,status:'interrupted',endSeq?,error?}]})` records only externally confirmed stopped attempts and reconciles evaluation inputs. Without observations it only reconciles known terminal attempts and queue leases; it cannot infer an unknown live child's death. `verifyResume(id,{verifyRelease,verifyPreset})` authenticates the saved package and versioned preset using trusted synchronous callbacks and rejects missing/tampered resources. It does not itself spawn or resume DSH children.

For a parent task use `kind:'aggregate'`, `ac:['parent-ac']`, `coverage:{'parent-ac':[{taskId:'child',assertionId:'child-ac'}]}`, `integrationOwner`, `seams:['seam-id']`, the normal baseline/scope/dependencies. Register the parent first, then children with `parentId`. `aggregateTask(parentId,{actorId,assertions:{'seam-id':true},evidence:[...]})` requires each mapped child assertion, each dependency and independent integration/seam evidence. Aggregate tasks cannot create fake execution attempts. This check records an independent decision; the Host must authenticate the accepting actor.

BUG APIs: `registerBug({id,rootCause,evidence})`, `beginFix(bugId,{id?,kind:'regular'|'architecture'})`, `submitFix(bugId,fixId,{actorId,evidence})`, `validateFix(bugId,fixId,{actorId,passed,evidence})`. Associate task slices with the same `{bugId,fixAttemptId}` in `createAttempt`. A submitted fix remains `awaiting_validation`; only independent targeted validation settles a code round. Two failed regular rounds permit one architecture round; a failed architecture round sets `needs_user`. Environment retries never call `beginFix`. Repackaging work or changing sessions does not reset these persisted counters.

## Evaluation queue

`controller.queue` is a `PersistentQueue` sharing the same state transaction store. Standalone use is `new PersistentQueue({stateDir,policyVersion:'v1',maxAttempts:3,retryDelayMs:1000})`.

```js
const lease = controller.queue.lease('long-evaluator', { ttlMs: 300000 });
// null if no ready work or any evaluator already holds a live lease
// otherwise {key,token,fence,workerId,expiresAt,item:{attemptId,taskId,evidenceRevision,input,...}}
controller.queue.record(lease, {
  category: 'no_change', attribution: 'uncertain', evidence: ['evidence-ref-or-explicit-gap'],
}); // writes result BEFORE ack
controller.queue.ack(lease);
```

`enqueue({taskId,attemptId,evidenceRevision,policyVersion?,meta?})` is idempotent on all four identity fields; `meta:true` returns null. States are `pending → leased → recorded`, with `retry_wait`, `needs_attention`, and Host-settled `skipped`. `skipped` is reserved for successful, Host-verified low-risk fast integration and is not an evaluation or acceptance result. `record` is idempotent for the same result hash, rejects overwrites, and requires the current unexpired token and fencing number. `ack` requires a recorded result. After a crash between record/ack, `recover()` marks that item recorded when the lease expires instead of rerunning evaluation. Expired workers cannot record, ack, renew or fail a newer lease. `renew(lease,{ttlMs})` returns an updated lease. `fail(lease,error)` applies bounded retries. `list()` and `getResult(key)` read persisted records. `controller.leaseEvaluation`, `recordEvaluation`, `ackEvaluation` are aliases.

Categories: `skill_gap`, `dispatch_gap`, `model_mismatch`, `tool_gap`, `environment_failure`, `flaky_or_unknown`, `no_change`. Attribution: `child`, `lead`, `project_input`, `host_environment`, `uncertain`. Later QA evidence creates another revision rather than overwriting the earlier conclusion. Queue operations do not re-execute business code.

## Immutable releases and candidate validation

```js
const releases = new ReleaseManager({
  stateDir: '/real/project/.dsh/android-team/evolution',
  validationPolicy: {version:'v1',cases:[{
    id:'duplicate-submit', kind:'mechanism', repetitions:1,
    inputHash:'sha256-of-frozen-input-and-starting-code',
    assertionsHash:'sha256-of-frozen-acceptance-rules', assertions:['one-request'],
  }]},
  evidenceVerifier(observation, {candidate,case:fixedCase,variant}) {
    // Trusted, synchronous, side-effect-free code authenticates tool-log references,
    // hashes, commands, actual outcomes and case conditions. Never return a report's PASS.
    return trustedLedgerAuthenticates(observation, fixedCase, variant);
  },
});
const v1 = releases.bootstrap({roleId:'android-state',version:'v0001',files:{'SKILL.md':'...'},actorId:'installation-baseline'});
const candidate = releases.propose({roleId:v1.roleId,version:'v0002',parentHash:v1.hash,
  files:{'SKILL.md':'...new UTF-8 content...'},authorId:'evaluator-session',reason:'documented evidence'});
```

File encoding is `{ 'relative/path': 'UTF-8 text' }`; no arbitrary path, byte buffer or symlink is accepted. Package hash covers sorted file content, role ID, version and parent hash. Files never change after release. Administrative `disabled` metadata can change during rollback. `resolve(roleId)` returns null for an unknown role, otherwise `{id:hash,hash,roleId,version,parentHash,files,verified:true,disabled:false,validationLevel,...}`. Pass this full object to `createAttempt`. `bootstrap` is only for the trusted installation baseline: its `validationLevel:'baseline_only'` does not claim fixed-case or Android verification. Initializing twice with identical bytes is idempotent; changing a released role/version is rejected.

`validate(candidate.id,report)` requires:

```js
{
  candidateHash: candidate.hash, parentHash: candidate.parentHash,
  policyHash: releases.policyHash,
  format: 'independent-judges-v1', judgeActorIds: ['independent-judge'],
  cases: [{ id:'duplicate-submit', inputHash:fixed.inputHash, assertionsHash:fixed.assertionsHash,
    runs:[{
      baseline: {actorId:'baseline-worker',releaseHash:candidate.parentHash,route:'provider/model',toolsHash,environmentHash,
        inputHash:fixed.inputHash,assertionsHash:fixed.assertionsHash,assertions:{'one-request':false},evidence:[{ref:'trusted-log',hash:logHash}]},
      candidate: {actorId:'candidate-worker',releaseHash:candidate.hash,route:'provider/model',toolsHash,environmentHash,
        inputHash:fixed.inputHash,assertionsHash:fixed.assertionsHash,assertions:{'one-request':true},evidence:[{ref:'trusted-log',hash:logHash}]},
      judge: {actorId:'independent-judge',candidateHash:candidate.hash,
        inputHash:fixed.inputHash,assertionsHash:fixed.assertionsHash,assertions:{'one-request':true},evidence:[{ref:'trusted-log',hash:logHash}],
        acceptance:{status:'passed',assertions:{'one-request':true},evidence:['actual-independent-inspection-ref']}},
    }],
  }],
}
```

Every configured case and predeclared repetition is mandatory. Candidate and judge assertions all pass; baseline failures are preserved for comparison. Each comparison has separate baseline, candidate, judge and author identities; no judge may execute any baseline or candidate anywhere in the report. `judgeActorIds` must be the exact deduplicated, sorted list of observed judges, with no synthetic report-wide `actorId`. Observation evidence and prepared comparison identities cannot be replayed across cases or repetitions. Route/tools/environment match between compared runs. All observations bind case input and frozen assertion hashes and pass the trusted verifier. A model boolean, fabricated log descriptor, changed case or regressed assertion cannot promote a candidate. An absent verifier or empty fixed-case policy blocks validation. The Host must authenticate actor identities and log provenance and must not expose bootstrap or policy changes to the evaluator.

The bridge records the actual completed judge attempt's `report.acceptance` into its immutable observation and compares it again during verification. Its status must be `passed`, every frozen assertion must be `true`, and evidence must be a nonempty array of nonblank strings. Optional `acceptance.actorId` must identify that judge. Passing fixed commands cannot override a veto or missing acceptance decision. `buildReport(candidateId)` returns the independent-judges format, supporting a distinct judge per case/repetition. `buildReport(candidateId, judgeActorId)` retains the legacy single-judge format without `format`/`judgeActorIds`; all runs must then use that exact judge. Both formats require authentic acceptance.

Old observations without persisted judge acceptance fail closed. Their immutable observations cannot be patched with an invented pass; use a new candidate/comparison or an explicit engineering migration.

`publish(candidateId)` accepts only a verified exact candidate and reauthenticates its latest complete validation report and report hash outside the registry lock. The trusted bridge rechecks live artifact bytes, recorded command evidence, judge acceptance and, for Android cases, screenshot bytes and collector events. Stale evidence blocks publication even if status remains `verified`. Inside one transaction publication compares the exact candidate snapshot, latest validation hash and active parent, then commits immutable version plus active pointer. Same-parent competitors must rebase and validate again; late publication cannot overwrite the earlier winner. Publishing the same still-active candidate is idempotent. `rollback(roleId,{expectedHash,targetHash?,actorId,reason})` CAS-checks the current pointer, targets an enabled verified ancestor (default direct parent), disables the bad version and retains all history. `verify(hash)` checks stored bytes; it allows reading disabled history for an already pinned in-flight task. New attempts reject disabled releases. Publishing a new version never mutates existing attempt pins or replaces a running lead personality.

## Host runtime lifecycle

The asynchronous adapter keeps a persisted Evaluator session per root and release. An A→B→A root switch restores A's own session after authenticating its workspace and parent; switching session identities resets local sequence watermarks. Each spawn or reused-session message has its own in-memory turn token. Original activation promise callbacks carry that token through asynchronous session reads, so late success or rejection cannot settle another turn in the same session. The live turn-end listener reads assistant output only between the current turn's starting boundary and that specific end event. Queue reports still require the exact queue key, attempt, evidence revision and lease fence.

Cold business-attempt reconciliation authenticates session ID, parent and workspace, imports only a real final structured report inside the saved sequence window, and preserves missing report/independent acceptance states. It never fabricates acceptance from a normal stop.

Fixed checks now require both DSH `sandbox.confine(...).enforcement === 'full'` and the verified macOS `darwin-seatbelt-single-process-v1` backend. The kernel policy denies process creation, Mach service lookup, networking and process signalling before the check executes; `setsid` or `exec` does not lift the policy. Only the official inline Seatbelt wrapper shape (`sandbox-exec` or `/usr/bin/sandbox-exec`, `-p`, profile, `--`, argv) is currently supported. Its complete file policy is preserved and the process restrictions are appended in the same profile; nested `sandbox-exec` would be rejected by macOS. Probe and target use exactly that merged profile, and each check records its file/combined policy hashes. Each launch first probes ordinary and detached spawn denial in the current runtime. An unsupported platform, unknown wrapper or failed capability probe throws `CHECK_CONTAINMENT_UNAVAILABLE` before the target starts; an unconfirmed probe instead throws `CHECK_CLEANUP_FAILED` and keeps its lease quarantined.

An isolated system Python supervisor owns exactly one check leaf and is its sole `waitpid` reaper. Node requests cancellation through stdin, including EOF when the Host closes the channel; it never sends signals to cached PIDs or PGIDs. The supervisor sends SIGTERM, then SIGKILL after one second, and uses a private fd 3 unavailable to the leaf for stop receipts. A successful receipt also requires supervisor exit code zero. Missing, malformed or failed receipt transport, an abnormal supervisor exit or an exceeded deadline remains unverified; a supervisor that cannot reap its leaf reports failure after three seconds and keeps ownership rather than treating a timeout as proof of death. Pre-cancelled requests spawn nothing. Normal success is JSON-safe and includes `stopProof:'supervisor-waitpid'`, the policy and supervisor hashes, runtime and libuv identity.

`descendantsStopped:true` in the new runner means the confined single leaf was reaped, or a trusted supervisor confirmed it never started; descendant creation was denied. It is not arbitrary process-tree cleanup, Android/device readiness, or proof about independently cooperating processes. Old process-group-only records do not acquire this stronger meaning during an upgrade. This backend intentionally cannot run commands that spawn subprocesses or require network/service access, including ordinary shell build pipelines and Gradle/ADB workflows. It requires `/usr/bin/sandbox-exec` and `/usr/bin/python3`. Supporting broader Android checks needs a separately verified containment backend; the runner never silently falls back to ordinary process groups.

Fixed-check results retain the combined `output` log and separate `stdout` and `stderr` fields within one shared 80,000-character capture budget; `truncated` marks overflow. JSON assertions parse `stdout`, falling back to `output` only when a legacy result has no stdout value. Diagnostics remain in the evidence log and are not stripped. The `bounded-stdout-stderr-v1` capture identity is part of the frozen validation environment, so an older environment cannot silently reuse new capture semantics. Electron-as-Node launches explicitly preserve `ELECTRON_RUN_AS_NODE` in their minimal environment.

## Evidence limits

Core tests cover local state transitions, actual process concurrency, crash persistence, lease fencing, immutable/CAS release behavior and path/symlink rejection. They do not demonstrate Android product acceptance, mobile MCP visibility, actual GUI screenshot input, DSH tool isolation or cold resume by themselves. A mechanism-only candidate is labelled `mechanism_only`; Android claims require fixed `kind:'android'` cases and a trusted verifier that authenticates mobile MCP/UI and screenshot evidence. The project still needs a real Android pilot with independent QA and adjudication.


## 2026-11-28 runtime corrections

Model-facing acceptance uses `Controller.acceptFromVerifier(targetId,{verifierAttemptId,parentSessionId,allowedVerifierRoleIds})`. The controller reads the actual verifier report inside the same transaction and authenticates its role, identity, latest attempt, complete report, stopped checks and frozen target artifact/evidence/acceptance binding. Old verifiers without this binding need a new verification attempt. The older `setAcceptance` API remains trusted Host only. Replayed identical decisions do not create revisions or evaluation items; stale attempts cannot change current task status.

Reports accept legacy `{path,hash}` or `{path,operation:'add'|'modify'|'delete',beforeHash,afterHash}` (null represents absence). A rename is delete plus add. Acceptance rechecks the full write domain. File tools still do not expose delete or general apply_patch; report support alone does not grant a new mutation channel.

Lease fields are `sourceWritesHeld`, `checkWritesHeld`, `namedResourcesHeld`, `handoffRequired`; `resourcesHeld` remains their summary. Historical write domains are retained. An unknown actor or late check requires trusted handoff, even when all checks eventually stop. No automatic force-release CLI is shipped.

`JSONStore.read()` and getters read one atomic committed snapshot without a lock ticket, fsync or revision increment. `android_status({offset,limit})` projects summaries (limit 1..100); it does not return release source or full evidence. Detailed evidence remains scope-authorized and bounded.

`ExecutionSlots` reserves workspace-wide child capacity in the controller ledger before any asynchronous activation. Business, default single-evaluator and full comparison execution share two slots. Explicit evaluatorRouteIds batches instead reserve one additional evaluation-member slot per selected model; provider/model request limits still apply. Unknown launches and unfinished native cleanup retain their reservations across restart. Idle evaluator identity remains persisted but its completed turn releases the slot. An evaluation report alone does not end execution. `android_reconcile` uses authenticated session lineage and actual turn-end boundaries; it does not invent stop proofs or resume execution.

The effect disposer aborts lifetime signals, clears heartbeat/retry timers and drains local pending work for a bounded duration. Drain timeout does not release durable leases. Late callbacks cannot restart evaluation after closing.

`runtime/setup.mjs` owns normalized configuration and explicit empty-configuration upgrades with CAS and a recovery journal. `android_status({details:true}).environmentExport` describes the actual DSH check runtime. The freeze-cases CLI uses this exported descriptor, never its own Node identity. Routing is configured under `routing`; known disabled or role-excluded models cannot fall back, and explicit route IDs are never silently substituted. `qaWriteRoots` limits QA writes to registered test/fixture directories in addition to task scope.

Method baselines use `roles/baselines.json` plus complete version manifests. `loadBaseline`, `executionText` and `presetForRelease` support old and new immutable packages. Fresh workspaces use v0003; existing active releases require the trusted `tooling/upgrade-baseline.mjs plan/apply` path. Upgrades preserve historical releases and pinned root/attempt/Evaluator identities and remain `baseline_only`.

BUG bookkeeping, parent aggregation and continuation APIs documented above are Host primitives, not exposed model tools. Android GUI collection/authentication and a verified Gradle/ADB process-tree backend remain unimplemented.

## Runtime changes in 0.1.3

`Controller.evaluationInput(queueKey)` returns the immutable input for that queue revision. The controller snapshots mutable attempt/task fields and ordered evidence `{hash,revision}` references at enqueue; pinned release bytes and evidence bodies are verified before reconstruction. `inputHash` authenticates this descriptor. Later report/acceptance/evidence revisions never replace it. The evaluator's `android_evidence` reads the same active queue revision and event end boundary. A missing session or missing frozen end becomes an explicit gap and does not establish actor stop. A lineage mismatch remains an error. Legacy queue items return `snapshotFormat:legacy-summary` with revision-bounded archived evidence and an explicit missing-history gap; reports, acceptance and cutoffs are not inferred.

Root tools `android_evaluations({key?,offset?,limit?})` and `android_candidates({id?,offset?,limit?})` expose persisted results and source-attempt-owned candidates, including results recorded before queue acknowledgement. Lists have `items` and `pagination`; details use `evaluation` or `candidate`. `android_status` includes their paginated summaries. Child roles and other roots cannot query them. Candidate validation/publication also check source-attempt ownership. Re-proposing identical candidate bytes from another source attempt is rejected. Candidate proposals precede evaluation report submission, which closes the lease.

Queue recording atomically creates an `evaluationNotices` outbox entry with a stable message ID. Runtime uses DSH `Agent.inject(UserMessage)` with producer `fused-android-evaluation`, notice form, and result key, without waking the model. Initialization, reconciliation and evaluation retry pending injection; failure does not undo the evaluation. `injected` means accepted into the host inbox, not consumed by the model. Queries are the durable recovery path when cancellation discards host context. No exactly-once model consumption guarantee is made.

`android_dispatch` rejects `kind`, `meta`, `coverage`, `parentId`, `bugId`, and `fixAttemptId` before provider resolution, slot reservation or registration. Its schema omits those fields. The trusted core aggregate and BUG APIs remain available as documented above. The runtime assigns leaf/meta according to the selected role.

Secret filtering applies before hashing newly captured session evidence, errors, reports, checker output, acceptance evidence and evaluation results. Checks retain command/stop identities and add `outputRedacted:true` if output changed; JSON equality assertions then fail closed, even if their expected value is `[REDACTED]`. Source artifacts, frozen releases, control IDs, changed-path hashes and assertion-name maps remain exact. Evaluation/report views of old records are sanitized without rewriting the ledger; `redactedProjection:true` indicates that displayed text does not reproduce original hashed bytes. This is known-pattern redaction, not arbitrary secret detection, and does not purge upstream DSH session logs or source files.


## Parallel evaluator orchestration (0.3.0)

Nonempty `routing.evaluatorRouteIds` selects one independent actor per model, including the one-selection case. Missing/empty lists retain the legacy default evaluator. Members share the same persisted evidence packet and root-pinned evaluator release, but have separate fresh sessions. A batch holds one fenced queue lease and N durable evaluation-member reservations. No selected model is substituted with a backup. Only one evidence batch consumes the queue at a time.

The lead calls `android_evaluate({waitMs?:0..30000})` (default 30000) to reconcile/start and wait for the current batch. A ready reply identifies the result hash; pending replies preserve individual status. `android_evaluations({key})` includes all member reports/failures and the optional synthesis. Unknown stops retain capacity and require real session evidence. Reconciliation authenticates session lineage, workspace, selected model source and final turn boundary. Recorded members and packets survive lease recovery; known actors are never blindly restarted.

`android_evaluation_synthesize({key,resultHash,summary,agreements,disagreements,actions,evidence})` is root-only, hash-bound and append-only. `android_propose_synthesized({key,candidate})` requires successful reports from every member plus that synthesis. It records `sourceAttemptId`, `sourceEvaluationKey`, `sourceSynthesisHash`, and root author identity. Only a role's SKILL.md method can change, excluding fixed evaluator/verifier roles; native frontmatter, independent comparison, evidence verification and publication CAS still apply. A synthesis may record failed-model outcomes, but cannot promote them to a complete evaluation set.

Parallel members only have report/evidence responsibilities; the legacy evaluator candidate tool rejects their identities. Completion outbox injection remains non-waking. The lead's bounded tool wait supports in-turn synthesis; an interrupted/closed root must resume before it can synthesize persisted results. Runtime instructions supplement the immutable v0001/v0002 capability catalogs.


## Host 0.4.0 context and project-check extensions

Execution no longer waits for a second model-pool confirmation; live Session authorization and exact-route checks remain mandatory. Default status is compact; use `android_task` for one contract/report and `android_wait` for bounded waits. Evidence has continuation cursors and a bounded body; evaluators can retrieve observation/report pages from their immutable revision.

`android_tests`, `android_test`, and `android_test_result` expose ordinary project checks to lead/engineering/QA through the current Host shell and Session policy. These engineering receipts do not substitute for fixed candidate-validation or native stop proofs. See [the current contract](../../docs/implementation/context-and-project-tests.md).
