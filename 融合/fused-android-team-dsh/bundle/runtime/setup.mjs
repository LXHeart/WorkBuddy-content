import fs from 'node:fs';
import path from 'node:path';
import { JSONStore, atomicJSON, clone, digest, event, identifier, requireThat, safePath, text } from '../lib/store.mjs';
import { validationToolsHash } from './validation.mjs';
import { normalizeRouting } from './routing.mjs';

const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const terminal = new Set(['completed', 'failed', 'cancelled', 'aborted', 'error', 'max-tokens', 'refusal', 'interrupted', 'start_failed']);
const defaultQaRoots = ['test/', 'tests/', '.android-test-output/', 'src/test/', 'src/androidTest/', 'src/testFixtures/'];
const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const ownKeys = (value, allowed, label) => {
  requireThat(plain(value), 'SETUP_INVALID', `${label} must be an object`);
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  requireThat(!unknown.length, 'SETUP_INVALID', `${label} contains unknown fields: ${unknown.join(', ')}`);
};
function list(value, label, { nonempty = false, ids = false } = {}) {
  requireThat(Array.isArray(value) && (!nonempty || value.length > 0) && new Set(value).size === value.length, 'SETUP_INVALID', `${label} must be a distinct${nonempty ? ' nonempty' : ''} array`);
  for (const item of value) ids ? identifier(item, label) : text(item, label);
  return value;
}
function relativePath(input, label, { directory = false } = {}) {
  text(input, label);
  const value = directory ? input.replace(/\/$/, '') : input;
  requireThat(!path.isAbsolute(value) && !/[\\\0?*\[\]{}]/.test(value) && value.split('/').every(part => part && part !== '.' && part !== '..' && !['.dsh', '.git', 'node_modules', '.android-team.json', '.android-models.json', '.android-team.setup.lock'].includes(part)), 'SETUP_PATH', `${label} must be a literal project-relative asset path`);
  return directory ? value + '/' : value;
}
function validateEnvironment(value) {
  requireThat(plain(value), 'SETUP_ENVIRONMENT', 'Export the environment descriptor from the actual DSH runtime');
  for (const field of ['runner', 'runtime', 'libuv', 'platform', 'arch']) text(value[field], `environment.${field}`);
  requireThat(plain(value.containment), 'SETUP_ENVIRONMENT', 'Environment requires the actual containment identity');
  digest(value);
  return value;
}
function validateCase(fixed, commands, { draft = false, environment } = {}) {
  ownKeys(fixed, ['id', 'kind', 'repetitions', 'input', 'inputHash', 'assertionSpec', 'assertionsHash', 'assertions', 'checkIds', 'route', 'environment', 'environmentHash', 'toolConfig', 'toolsHash'], 'validation case');
  identifier(fixed.id, 'case.id');
  requireThat(['mechanism', 'android'].includes(fixed.kind), 'SETUP_INVALID', 'Case kind must be mechanism or android');
  fixed.repetitions ??= 1;
  requireThat(Number.isSafeInteger(fixed.repetitions) && fixed.repetitions > 0, 'SETUP_INVALID', 'Case repetitions must be positive');
  ownKeys(fixed.input, ['files', 'prompt', 'readPaths', 'writePaths'], 'case.input');
  requireThat(plain(fixed.input.files) && Object.keys(fixed.input.files).length > 0 && Object.keys(fixed.input.files).length <= 1000, 'SETUP_INVALID', 'Case input needs a bounded nonempty file map');
  let bytes = 0;
  for (const [name, contents] of Object.entries(fixed.input.files)) {
    relativePath(name, 'input file');
    requireThat(typeof contents === 'string' && (bytes += Buffer.byteLength(contents)) <= 4 * 1024 * 1024, 'SETUP_INVALID', 'Case fixtures must fit the 4 MiB bound');
  }
  if (fixed.input.prompt !== undefined) text(fixed.input.prompt, 'input.prompt');
  for (const field of ['readPaths', 'writePaths']) if (fixed.input[field] !== undefined) {
    list(fixed.input[field], `input.${field}`);
    fixed.input[field].forEach(value => relativePath(value, `input.${field}`, { directory: value.endsWith('/') }));
  }
  list(fixed.checkIds, 'case.checkIds', { nonempty: true, ids: true });
  requireThat(Array.isArray(fixed.assertionSpec) && fixed.assertionSpec.length > 0, 'SETUP_INVALID', 'Executable assertionSpec is required');
  const assertionIds = [];
  for (const assertion of fixed.assertionSpec) {
    ownKeys(assertion, ['id', 'checkId', 'operator', 'path', 'expected'], 'assertion');
    identifier(assertion.id, 'assertion.id'); assertionIds.push(assertion.id);
    requireThat(fixed.checkIds.includes(assertion.checkId) && Object.hasOwn(assertion, 'expected'), 'SETUP_INVALID', 'Assertion must name a configured check and expected value');
    if (assertion.operator === 'exit-code') requireThat(Number.isSafeInteger(assertion.expected) && assertion.path === undefined, 'SETUP_INVALID', 'Exit-code assertion requires integer expected');
    else {
      requireThat(assertion.operator === 'json-equals' && Array.isArray(assertion.path) && assertion.path.every(key => typeof key === 'string' && !['__proto__', 'constructor', 'prototype'].includes(key)), 'SETUP_INVALID', 'JSON assertion requires safe property path');
    }
  }
  list(assertionIds, 'assertion IDs', { ids: true });
  if (!draft || fixed.assertions !== undefined) requireThat(digest([...list(fixed.assertions, 'case.assertions', { nonempty: true, ids: true })].sort()) === digest([...assertionIds].sort()), 'SETUP_INVALID', 'Assertion IDs and executable specs disagree');
  ownKeys(fixed.route, ['provider', 'model', 'reasoningEffort', 'routeId'], 'case.route');
  text(fixed.route.provider, 'route.provider'); text(fixed.route.model, 'route.model');
  for (const field of ['reasoningEffort', 'routeId']) if (fixed.route[field] !== undefined) text(fixed.route[field], `route.${field}`);
  requireThat(fixed.toolConfig === undefined || plain(fixed.toolConfig), 'SETUP_INVALID', 'toolConfig must be an object');
  for (const id of fixed.checkIds) {
    const command = commands.find(item => item.id === id);
    requireThat(command?.validation === true && command.roles.includes('candidate-verifier') && !(command.writableRoots?.length), 'SETUP_INVALID', 'Fixed cases require read-only validation commands allowing candidate-verifier');
  }
  if (!draft) {
    validateEnvironment(fixed.environment);
    requireThat(fixed.inputHash === digest(fixed.input) && fixed.assertionsHash === digest(fixed.assertionSpec) && fixed.environmentHash === digest(fixed.environment) && fixed.toolsHash === validationToolsHash(commands, fixed.checkIds, fixed.toolConfig ?? {}), 'SETUP_HASH_MISMATCH', 'Case hashes differ; regenerate with freeze-cases and an actual DSH environment export');
    // A different current runtime is a readiness diagnostic, not permission to
    // silently refreeze the case or mutate its historical environment identity.
    if (environment) validateEnvironment(environment);
  }
}

export function normalizeSetup(input = {}, { workspace, roleIds, draft = false, environment } = {}) {
  ownKeys(input, ['schemaVersion', 'commands', 'validationPolicy', 'routing', 'qaWriteRoots', 'baselineVersion'], 'project setup');
  requireThat(input.schemaVersion === undefined || input.schemaVersion === 1, 'SETUP_INVALID', 'Unsupported project setup schema');
  const config = clone(input);
  config.schemaVersion = 1;
  if (config.baselineVersion !== undefined) requireThat(['v0001', 'v0002', 'v0003'].includes(config.baselineVersion), 'SETUP_INVALID', 'Unsupported baselineVersion');
  config.commands ??= [];
  requireThat(Array.isArray(config.commands), 'SETUP_INVALID', 'commands must be an array');
  list(config.commands.map(command => command?.id), 'command IDs', { ids: true });
  for (const command of config.commands) {
    ownKeys(command, ['id', 'argv', 'roles', 'validation', 'writableRoots', 'timeoutMs'], 'command');
    requireThat(Array.isArray(command.argv) && command.argv.length > 0 && command.argv.every(value => typeof value === 'string' && !value.includes('\0')) && command.argv[0].trim(), 'SETUP_INVALID', 'Command argv must be a nonempty string vector');
    list(command.roles, 'command.roles', { nonempty: true, ids: true });
    if (roleIds) requireThat(command.roles.every(role => roleIds.includes(role)), 'SETUP_INVALID', 'Command names an unknown role');
    requireThat(command.validation === undefined || typeof command.validation === 'boolean', 'SETUP_INVALID', 'Command validation must be boolean');
    requireThat(command.timeoutMs === undefined || Number.isSafeInteger(command.timeoutMs) && command.timeoutMs > 0 && command.timeoutMs <= 300000, 'SETUP_INVALID', 'Command timeoutMs must be 1..300000');
    if (command.writableRoots !== undefined) for (const root of list(command.writableRoots, 'command.writableRoots')) {
      relativePath(root, 'command writable root', { directory: root.endsWith('/') });
      requireThat(/^(?:build|\.gradle|\.dart_tool|\.android-test-output)(?:\/|$)/.test(root), 'SETUP_PATH', 'Checks may write only dedicated build/cache roots');
      if (workspace) safePath(workspace, root, { allowRoot: false });
    }
  }
  config.validationPolicy ??= { version: 'v1', cases: [] };
  ownKeys(config.validationPolicy, ['version', 'cases'], 'validationPolicy');
  text(config.validationPolicy.version, 'validationPolicy.version');
  requireThat(Array.isArray(config.validationPolicy.cases), 'SETUP_INVALID', 'validationPolicy.cases must be an array');
  list(config.validationPolicy.cases.map(fixed => fixed?.id), 'case IDs', { ids: true });
  for (const fixed of config.validationPolicy.cases) validateCase(fixed, config.commands, { draft, environment });
  if (config.routing !== undefined) normalizeRouting(config.routing, { routes: [] });
  config.qaWriteRoots ??= defaultQaRoots;
  config.qaWriteRoots = list(config.qaWriteRoots, 'qaWriteRoots').map(root => {
    const normalized = relativePath(root, 'qaWriteRoots', { directory: true });
    requireThat(!/(?:^|\/)src\/(?:main|debug|release)(?:\/|$)/.test(normalized), 'SETUP_PATH', 'QA roots cannot include Android business source sets');
    requireThat(/(?:^|\/)(?:test|tests|testFixtures|fixtures|androidTest|test[A-Z][A-Za-z0-9_]*|androidTest[A-Z][A-Za-z0-9_]*|\.android-test-output)\//.test(normalized), 'SETUP_PATH', 'QA roots must name test or fixture directories');
    if (workspace) safePath(workspace, normalized, { allowRoot: false });
    return normalized;
  });
  list(config.qaWriteRoots, 'normalized qaWriteRoots');
  return config;
}

export function isQaWritePath(workspace, input, config) {
  const absolute = safePath(workspace, input, { allowRoot: false });
  const relative = path.relative(fs.realpathSync(workspace), absolute).split(path.sep).join('/');
  if((config.qaWriteRoots ?? defaultQaRoots).some(root => relative.startsWith(root) || relative === root.replace(/\/$/, '')))return true;
  // Test reports are QA assets too; the task must still grant the exact write domain.
  if(/^docs\/testing\/(?:cycles|reports)\/.+\.(?:md|json|txt|log|png|jpg)$/.test(relative))return true;
  // A subproject's conventional test tree is still test-only. The exact task
  // write scope is checked separately; this does not authorize application code.
  if(/(?:^|\/)src\/(?:main|debug|release)(?:\/|$)/.test(relative))return false;
  const parts=relative.split('/');
  for(let i=0;i<parts.length;i++){
    if(!['test','tests','integration_test','androidTest','testFixtures'].includes(parts[i]))continue;
    const parent=parts.slice(0,i).join('/');
    const moduleRoot=parts[i-1]==='src'?parts.slice(0,i-1).join('/'):parent;
    if(['pubspec.yaml','package.json','build.gradle','build.gradle.kts'].some(name=>fs.existsSync(path.join(workspace,moduleRoot,name))))return true;
  }
  return false;
}

export function setupReadiness(config, { environment, configured = true, guiVerifier = false } = {}) {
  const cases = config.validationPolicy.cases, environmentMatches = !environment || cases.every(fixed => fixed.environmentHash === digest(environment));
  return { configuration: configured ? 'configured' : 'unconfigured', dispatch: 'available',
    checks: config.commands.length ? 'configured-requires-runtime-probe' : 'unconfigured',
    candidate: !cases.length ? 'unconfigured' : !environmentMatches ? 'environment-mismatch' : 'configured-requires-independent-execution',
    gui: guiVerifier ? 'collector-available-requires-device-evidence' : 'not-implemented', environmentMatches,
    commandCount: config.commands.length, caseCount: cases.length,
    boundaries: ['Configuration is not proof of a successful check or acceptance', 'Single-process checks cannot run Gradle or ADB process trees'] };
}

export function exportHostEnvironment(environment, { host = 'dsh', executable = process.execPath } = {}) {
  validateEnvironment(environment);
  return { format: 'android-team-environment-v1', source: 'dsh-runtime', host, executable, environment: clone(environment), environmentHash: digest(environment) };
}
export function validateEnvironmentExport(exported) {
  requireThat(exported?.format === 'android-team-environment-v1' && exported.source === 'dsh-runtime', 'SETUP_ENVIRONMENT', 'Use the environment export produced inside the actual DSH runtime');
  validateEnvironment(exported.environment);
  requireThat(exported.environmentHash === digest(exported.environment), 'SETUP_ENVIRONMENT', 'Environment export hash mismatch');
  return clone(exported.environment);
}
export function freezeCases(input, exported, options = {}) {
  const environment = validateEnvironmentExport(exported);
  const config = normalizeSetup(input, { ...options, draft: true });
  for (const fixed of config.validationPolicy.cases) {
    fixed.repetitions ??= 1;
    fixed.assertions = fixed.assertionSpec.map(spec => spec.id);
    fixed.inputHash = digest(fixed.input); fixed.assertionsHash = digest(fixed.assertionSpec);
    fixed.environment = clone(environment); fixed.environmentHash = exported.environmentHash;
    fixed.toolsHash = validationToolsHash(config.commands, fixed.checkIds, fixed.toolConfig ?? {});
  }
  return normalizeSetup(config, options);
}

function locations(workspace) {
  const root = fs.realpathSync(workspace), stateDir = safePath(root, '.dsh/android-team');
  return { workspace: root, stateDir, setupPath: safePath(root, '.dsh/android-team/setup.json'), sourcePath: safePath(root, '.android-team.json'), controllerDir: safePath(root, '.dsh/android-team/controller') };
}
function deadLock(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    requireThat(fs.fstatSync(fd).isFile(), 'SETUP_LOCK_CORRUPT', 'Project setup lock must be a regular file');
    const owner = JSON.parse(fs.readFileSync(fd, 'utf8'));
    requireThat(Number.isSafeInteger(owner.pid) && owner.pid > 0, 'SETUP_LOCK_CORRUPT', 'Project setup lock owner is invalid');
    try { process.kill(owner.pid, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; return false; }
  } catch (error) { if (error.code === 'ENOENT') return true; throw error; }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}
function createProjectLock(file) {
  try { return fs.openSync(file, 'wx', 0o600); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const recovery = `${file}.recovery`;
    let recoveryFd;
    try { recoveryFd = fs.openSync(recovery, 'wx', 0o600); }
    catch { requireThat(false, 'SETUP_LOCK_BUSY', 'A project setup or routing save is already in progress'); }
    try {
      if (fs.existsSync(file) && deadLock(file)) fs.unlinkSync(file);
    } finally { fs.closeSync(recoveryFd); try { fs.unlinkSync(recovery); } catch (cleanup) { if (cleanup.code !== 'ENOENT') throw cleanup; } }
    try { return fs.openSync(file, 'wx', 0o600); }
    catch (retry) { if (retry.code === 'EEXIST') requireThat(false, 'SETUP_LOCK_BUSY', 'A project setup or routing save is already in progress'); throw retry; }
  }
}
export function withProjectSetupLock(workspace, action) {
  const root = fs.realpathSync(workspace), lock = safePath(root, '.android-team.setup.lock', { allowRoot: false });
  const fd = createProjectLock(lock);
  try { fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, createdAt: Date.now() })); fs.fsyncSync(fd); return action(); }
  finally { fs.closeSync(fd); try { fs.unlinkSync(lock); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
}
function setupInput(paths, supplied) { return supplied ?? (fs.existsSync(paths.sourcePath) ? readJSON(paths.sourcePath) : undefined); }
function storedConfig(paths, options) { return fs.existsSync(paths.setupPath) ? normalizeSetup(readJSON(paths.setupPath), options) : null; }
function drift(expected, actual) {
  requireThat(digest(expected) === digest(actual), 'SETUP_DRIFT', 'Project checks already frozen / validation policy already frozen: project setup changed; inspect and explicitly upgrade before reuse', { expectedHash: digest(expected), actualHash: digest(actual) });
}
function openSetupLocked(workspace, input, options = {}) {
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace };
  const store = options.store ?? new JSONStore({ stateDir: paths.controllerDir });
  recoverSetupUpgrade(paths.workspace, { ...opts, store });
  let saved = storedConfig(paths, opts);
  let desired = setupInput(paths, input);
  if (saved && desired !== undefined) drift(saved, normalizeSetup(desired, opts));
  if (!saved) {
    const initialized = store.transaction(state => {
      const latest = storedConfig(paths, opts), latestDesired = setupInput(paths, input);
      if (latest) {
        if (latestDesired !== undefined) drift(latest, normalizeSetup(latestDesired, opts));
        state.projectSetup ??= { hash: digest(latest), revision: 1, configured: latestDesired !== undefined, initializedAt: Date.now() };
        return { saved: latest, desired: latestDesired };
      }
      // Save and initialization share this controller transaction lock. Re-read
      // source under it so a stale caller snapshot cannot overwrite a pool save.
      if (input !== undefined && latestDesired !== undefined) drift(normalizeSetup(latestDesired, opts), normalizeSetup(input, opts));
      const first = normalizeSetup(latestDesired ?? {}, opts);
      fs.mkdirSync(paths.stateDir, { recursive: true, mode: 0o700 });
      if (fs.existsSync(paths.setupPath)) drift(normalizeSetup(readJSON(paths.setupPath), opts), first);
      else atomicJSON(paths.setupPath, first);
      state.projectSetup ??= { hash: digest(first), revision: 1, configured: latestDesired !== undefined, initializedAt: Date.now() };
      return { saved: first, desired: latestDesired };
    });
    saved = initialized.saved;
    desired = initialized.desired;
  }
  const metadata = store.transaction(state => {
    requireThat(!state.setupMigration, 'SETUP_UPGRADE_PENDING', 'An explicit configuration upgrade requires recovery');
    state.projectSetup ??= { hash: digest(saved), revision: 1, configured: Boolean(saved.commands.length || saved.validationPolicy.cases.length || desired !== undefined), initializedAt: Date.now() };
    requireThat(state.projectSetup.hash === digest(saved), 'SETUP_DRIFT', 'Frozen setup and controller configuration hashes differ');
    return state.projectSetup;
  });
  return { ...paths, store, config: saved, hash: metadata.hash, revision: metadata.revision, configured: metadata.configured,
    options: opts, status: setupReadiness(saved, { ...opts, configured: metadata.configured }) };
}
export function openSetup(workspace, input, options = {}) {
  return withProjectSetupLock(workspace, () => openSetupLocked(workspace, input, options));
}
export function assertSetupMatches(record, input, options = {}) {
  if (input !== undefined) drift(record.config, normalizeSetup(input, { ...record.options, ...options, workspace: record.workspace }));
  return assertRuntimeSetup(record);
}
export function assertRuntimeSetup(record) {
  const state = record.store.read(value => ({ migration: value.setupMigration, setup: value.projectSetup }));
  requireThat(!state.migration, 'SETUP_UPGRADE_PENDING', 'Project setup upgrade is pending; complete recovery before starting more work');
  requireThat(state.setup?.hash === record.hash && state.setup?.revision === record.revision, 'SETUP_RUNTIME_STALE', 'Project configuration was upgraded; reinitialize this runtime');
  const saved = storedConfig(record, record.options);
  requireThat(saved, 'SETUP_DRIFT', 'Frozen setup file is missing'); drift(record.config, saved);
  if (fs.existsSync(record.sourcePath)) drift(record.config, normalizeSetup(readJSON(record.sourcePath), record.options));
  return record.status;
}

function blockers(state, evolution, validation) {
  const result = [];
  for (const [id, slot] of Object.entries(state.executionSlots ?? {})) result.push(`execution-slot-${slot.status ?? 'unknown'}:${id}`);
  for (const [id, evaluator] of Object.entries(state.evaluators ?? {})) if (evaluator.active === true || evaluator.turnActive === true || evaluator.inFlight === true || evaluator.lease || ['running', 'unknown'].includes(evaluator.status)) result.push(`active-evaluator:${id}`);
  for (const attempt of Object.values(state.attempts ?? {})) {
    if (!terminal.has(attempt.runStatus)) result.push(`active-attempt:${attempt.id}`);
    if (attempt.resourcesHeld || attempt.sourceWritesHeld || attempt.checkWritesHeld || attempt.namedResourcesHeld || attempt.handoffRequired) result.push(`held-lease:${attempt.id}`);
    if (Object.values(attempt.checkRuns ?? {}).some(check => check.status !== 'stopped' || check.stopped !== true)) result.push(`unconfirmed-check:${attempt.id}`);
  }
  for (const item of Object.values(state.queue ?? {})) if (!['recorded', 'skipped'].includes(item.status)) result.push(`evaluation-${item.status}:${item.key}`);
  if (Object.keys(evolution?.candidates ?? {}).length) result.push('candidate-history-requires-engineering-migration');
  if (Object.values(evolution?.releases ?? {}).some(release => !release.bootstrap)) result.push('published-candidate-history-requires-engineering-migration');
  if (Object.keys(validation?.validationBridge?.comparisons ?? {}).length || Object.keys(validation?.validationBridge?.observations ?? {}).length) result.push('comparison-history-requires-engineering-migration');
  return result;
}
function ledgers(paths) {
  return ['evolution', 'validation'].map(name => {
    const dir = safePath(paths.workspace, path.join(paths.stateDir, name)), file = path.join(dir, 'state.json');
    return { name, file, store: fs.existsSync(file) ? new JSONStore({ stateDir: dir }) : null };
  });
}
function readLedgerSnapshots(paths) {
  return Object.fromEntries(['evolution', 'validation'].map(name => {
    const file = safePath(paths.workspace, path.join(paths.stateDir, name, 'state.json'));
    return [name, fs.existsSync(file) ? readJSON(file) : null];
  }));
}
function routingSetupToken(paths, state, values) {
  const source = fs.existsSync(paths.sourcePath) ? readJSON(paths.sourcePath) : null;
  const frozen = fs.existsSync(paths.setupPath) ? readJSON(paths.setupPath) : null;
  return digest({ workspace: paths.workspace, sourceHash: source === null ? null : digest(source), frozenHash: frozen === null ? null : digest(frozen),
    controllerHash: digest(state), evolutionHash: values.evolution === null ? null : digest(values.evolution), validationHash: values.validation === null ? null : digest(values.validation) });
}
function inspectRoutingSetupSnapshot(paths, options, state, values) {
  const current = storedConfig(paths, options);
  const sourceRaw = fs.existsSync(paths.sourcePath) ? readJSON(paths.sourcePath) : null;
  const source = sourceRaw === null ? null : normalizeSetup(sourceRaw, options);
  const initialized = Boolean(current || state.projectSetup || state.setupMigration);
  const config = current ?? source ?? normalizeSetup({}, options);
  const reasons = [];
  if (state.setupMigration) reasons.push('setup-upgrade-pending');
  if (initialized) {
    if (!current || !state.projectSetup) reasons.push('setup-ledger-inconsistent');
    if (current && state.projectSetup?.hash !== digest(current)) reasons.push('frozen-setup-hash-mismatch');
    if (source && current && digest(source) !== digest(current)) reasons.push('source-setup-drift');
    reasons.push(...blockers(state, values.evolution, values.validation));
    if (values.evolution?.validationPolicy && current && digest(values.evolution.validationPolicy.policy) !== digest(current.validationPolicy)) reasons.push('release-policy-does-not-match-frozen-setup');
    const bridge = values.validation?.validationBridge?.setup;
    if (bridge && current && digest(bridge) !== digest({ workspace: paths.workspace, policyHash: digest(current.validationPolicy), commandsHash: digest(current.commands) })) reasons.push('validation-bridge-does-not-match-frozen-setup');
  } else if ((state.revision ?? 0) > 0 || Object.keys(state.attempts ?? {}).length || Object.keys(state.tasks ?? {}).length) {
    reasons.push('setup-ledger-without-setup');
  }
  return { workspace: paths.workspace, initialized, config: clone(config), sourceConfig: clone(sourceRaw), token: routingSetupToken(paths, state, values), blockers: [...new Set(reasons)] };
}
function inspectRoutingUpgradeInternal(paths, routing, options, state, values) {
  const snapshot = inspectRoutingSetupSnapshot(paths, options, state, values);
  const normalized = normalizeRouting(routing, { routes: [] });
  const next = normalizeSetup({ ...snapshot.config, routing: normalized }, options);
  const currentWithoutRouting = clone(snapshot.config), nextWithoutRouting = clone(next);
  delete currentWithoutRouting.routing; delete nextWithoutRouting.routing;
  const reasons = [...snapshot.blockers];
  if (!snapshot.initialized || !state.projectSetup || !storedConfig(paths, options)) reasons.push('setup-not-initialized');
  if (digest(currentWithoutRouting) !== digest(nextWithoutRouting)) reasons.push('routing-only-upgrade-changed-other-fields');
  return { ...snapshot, next, expectedHash: state.projectSetup?.hash, expectedRevision: state.projectSetup?.revision,
    nextHash: digest(next), blockers: [...new Set(reasons)] };
}
export function inspectRoutingSetup(workspace, options = {}) {
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace };
  const stateFile = safePath(paths.workspace, path.join(paths.controllerDir, 'state.json'));
  const state = fs.existsSync(stateFile) ? readJSON(stateFile) : {};
  return inspectRoutingSetupSnapshot(paths, opts, state, readLedgerSnapshots(paths));
}
export function planRoutingOnlyUpgrade(workspace, routing, options = {}) {
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace };
  const stateFile = safePath(paths.workspace, path.join(paths.controllerDir, 'state.json'));
  const state = fs.existsSync(stateFile) ? readJSON(stateFile) : {};
  return inspectRoutingUpgradeInternal(paths, routing, opts, state, readLedgerSnapshots(paths));
}
export function applyRoutingOnlyUpgrade(workspace, routing, { expectedToken, expectedHash, expectedRevision, actorId = 'model-pool-settings', validateRouting, ...options } = {}) {
  text(actorId, 'upgrade.actorId');
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace };
  const store = options.store ?? new JSONStore({ stateDir: paths.controllerDir });
  return withProjectSetupLock(paths.workspace, () => {
    store.transaction(state => {
      // Routing-only upgrades never mutate release or validation ledgers. Read
      // snapshots without opening transactions so their revisions/bytes stay put.
      const values = readLedgerSnapshots(paths);
      const plan = inspectRoutingUpgradeInternal(paths, routing, opts, state, values);
      requireThat(plan.token === expectedToken && plan.expectedHash === expectedHash && plan.expectedRevision === expectedRevision, 'SETUP_CAS', 'Project routing changed since the preview');
      requireThat(!plan.blockers.length, 'SETUP_UPGRADE_BLOCKED', 'Project is not at a safe routing-only checkpoint', { blockers: plan.blockers });
      if (validateRouting) validateRouting(plan.config.routing ?? null, plan.next.routing);
      const id = `routing-${expectedRevision}-${expectedHash}`;
      const newSourceConfig = plan.sourceConfig === null ? clone(plan.next) : { ...clone(plan.sourceConfig), routing: clone(plan.next.routing) };
      requireThat(digest(normalizeSetup(newSourceConfig, opts)) === plan.nextHash, 'SETUP_UPGRADE_BLOCKED', 'Source routing update would change non-routing setup semantics');
      state.setupMigration = { format: 1, sourceSync: true, migration: 'routing-only', id, actorId, preparedAt: Date.now(), expectedHash, expectedRevision,
        oldConfig: plan.config, newConfig: plan.next, nextHash: plan.nextHash,
        oldSourceConfig: clone(plan.sourceConfig), oldSourceHash: plan.sourceConfig === null ? null : digest(plan.sourceConfig),
        newSourceConfig, newSourceHash: digest(newSourceConfig),
        oldEvolutionHash: values.evolution === null ? null : digest(values.evolution), oldValidationHash: values.validation === null ? null : digest(values.validation) };
      event(state, 'setup.routing_prepared', { id, actorId, expectedHash, nextHash: plan.nextHash });
    });
    return recoverSetupUpgrade(paths.workspace, { ...opts, store });
  });
}
function withLedgers(rows, action, index = 0, values = {}) {
  if (index === rows.length) return action(values);
  const row = rows[index];
  if (!row.store) return withLedgers(rows, action, index + 1, { ...values, [row.name]: null });
  return row.store.transaction(state => withLedgers(rows, action, index + 1, { ...values, [row.name]: state }));
}
function inspectInternal(paths, next, options, state, values) {
  const current = storedConfig(paths, options);
  requireThat(current && state.projectSetup, 'SETUP_UNINITIALIZED', 'Initialize the project before planning an upgrade');
  const reasons = blockers(state, values.evolution, values.validation);
  if (state.projectSetup.hash !== digest(current)) reasons.push('frozen-setup-hash-mismatch');
  if (state.setupMigration) reasons.push('setup-upgrade-pending');
  if (current.commands.length || current.validationPolicy.cases.length) reasons.push('only-empty-configuration-upgrade-supported');
  if (values.evolution?.validationPolicy && digest(values.evolution.validationPolicy.policy) !== digest(current.validationPolicy)) reasons.push('release-policy-does-not-match-frozen-setup');
  const bridge = values.validation?.validationBridge?.setup;
  if (bridge && digest(bridge) !== digest({ workspace: paths.workspace, policyHash: digest(current.validationPolicy), commandsHash: digest(current.commands) })) reasons.push('validation-bridge-does-not-match-frozen-setup');
  if (digest({ routing: current.routing ?? null, baselineVersion: current.baselineVersion ?? null }) !== digest({ routing: next.routing ?? null, baselineVersion: next.baselineVersion ?? null })) reasons.push('routing-or-baseline-change-requires-engineering-migration');
  return { expectedHash: state.projectSetup.hash, expectedRevision: state.projectSetup.revision, nextHash: digest(next),
    previousPolicyHash: digest(current.validationPolicy), nextPolicyHash: digest(next.validationPolicy),
    commandIds: next.commands.map(command => command.id), caseIds: next.validationPolicy.cases.map(fixed => fixed.id), blockers: reasons };
}
export function inspectSetup(workspace, input, options = {}) {
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace };
  const desired = setupInput(paths, input), saved = storedConfig(paths, opts);
  const config = saved ?? normalizeSetup(desired ?? {}, opts);
  const stateFile = safePath(paths.workspace, path.join(paths.controllerDir, 'state.json')), state = fs.existsSync(stateFile) ? readJSON(stateFile) : {};
  const values = readLedgerSnapshots(paths);
  const diagnostics = [];
  if (saved && desired !== undefined && digest(saved) !== digest(normalizeSetup(desired, opts))) diagnostics.push('SETUP_DRIFT');
  if (state.setupMigration) diagnostics.push('SETUP_UPGRADE_PENDING');
  return { ...setupReadiness(config, { ...opts, configured: state.projectSetup?.configured ?? desired !== undefined }),
    hash: digest(config), revision: state.projectSetup?.revision ?? 0, diagnostics, blockers: blockers(state, values.evolution, values.validation),
    ...(saved && desired !== undefined && state.projectSetup ? { upgrade: inspectInternal(paths, normalizeSetup(desired, opts), opts, state, values) } : {}) };
}
export function planSetupUpgrade(workspace, nextInput, options = {}) {
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace }, next = normalizeSetup(nextInput, opts);
  const store = options.store ?? new JSONStore({ stateDir: paths.controllerDir });
  const state = store.read(value => value), values = readLedgerSnapshots(paths);
  return inspectInternal(paths, next, opts, state, values);
}

export function applySetupUpgrade(workspace, nextInput, { expectedHash, expectedRevision, actorId, ...options } = {}) {
  text(actorId, 'upgrade.actorId');
  const paths = locations(workspace), opts = { ...options, workspace: paths.workspace }, next = normalizeSetup(nextInput, opts);
  const store = options.store ?? new JSONStore({ stateDir: paths.controllerDir });
  const rows = ledgers(paths);
  store.transaction(state => withLedgers(rows, values => {
    const plan = inspectInternal(paths, next, opts, state, values);
    requireThat(plan.expectedHash === expectedHash && plan.expectedRevision === expectedRevision, 'SETUP_CAS', 'Project setup changed since the upgrade preview');
    requireThat(!plan.blockers.length, 'SETUP_UPGRADE_BLOCKED', 'Project is not at a safe empty-configuration checkpoint', { blockers: plan.blockers });
    const current = storedConfig(paths, opts), historyId = `setup-${expectedRevision}-${expectedHash}`;
    state.setupMigration = { format: 1, id: historyId, actorId, preparedAt: Date.now(), expectedHash, expectedRevision,
      oldConfig: current, newConfig: next, nextHash: digest(next),
      oldEvolutionPolicy: clone(values.evolution?.validationPolicy ?? null),
      oldBridgeSetup: clone(values.validation?.validationBridge?.setup ?? null),
      newBridgeSetup: { workspace: paths.workspace, policyHash: digest(next.validationPolicy), commandsHash: digest(next.commands) } };
    event(state, 'setup.upgrade_prepared', { id: historyId, actorId, expectedHash, nextHash: digest(next) });
  }));
  return recoverSetupUpgrade(paths.workspace, { ...opts, store });
}

export function recoverSetupUpgrade(workspace, options = {}) {
  const paths = locations(workspace), store = options.store ?? new JSONStore({ stateDir: paths.controllerDir });
  if (!store.read(state => state.setupMigration)) return null;
  return store.transaction(state => {
    const journal = state.setupMigration;
    if (!journal) return null;
    requireThat(journal.format === 1 && digest(journal.newConfig) === journal.nextHash && digest(journal.oldConfig) === journal.expectedHash, 'SETUP_RECOVERY_CONFLICT', 'Setup upgrade journal is inconsistent');
    requireThat(state.projectSetup.hash === journal.expectedHash && state.projectSetup.revision === journal.expectedRevision, 'SETUP_RECOVERY_CONFLICT', 'Controller setup changed outside the prepared upgrade');
    const rows = ledgers(paths);
    const recover = values => {
      requireThat(!blockers(state, values.evolution, values.validation).length, 'SETUP_RECOVERY_CONFLICT', 'New work appeared during the prepared setup upgrade');
      const current = storedConfig(paths, { ...options, workspace: paths.workspace }), currentHash = current && digest(current);
      requireThat([journal.expectedHash, journal.nextHash].includes(currentHash), 'SETUP_RECOVERY_CONFLICT', 'Frozen setup was edited outside the prepared upgrade');
      if (journal.sourceSync === true) {
        requireThat(journal.migration === 'routing-only' && journal.oldConfig && journal.newConfig, 'SETUP_RECOVERY_CONFLICT', 'Unknown source-synchronized setup migration');
        const oldComparable = clone(journal.oldConfig), newComparable = clone(journal.newConfig);
        delete oldComparable.routing; delete newComparable.routing;
        requireThat(digest(oldComparable) === digest(newComparable), 'SETUP_RECOVERY_CONFLICT', 'Routing migration changed fields outside routing');
        const sourceRaw = fs.existsSync(paths.sourcePath) ? readJSON(paths.sourcePath) : null;
        const sourceHash = sourceRaw === null ? null : digest(sourceRaw);
        requireThat(sourceHash === journal.oldSourceHash || sourceHash === journal.newSourceHash, 'SETUP_RECOVERY_CONFLICT', 'Source setup was edited outside the prepared routing migration');
        requireThat((journal.oldSourceConfig === null ? journal.oldSourceHash === null : digest(journal.oldSourceConfig) === journal.oldSourceHash)
          && digest(journal.newSourceConfig) === journal.newSourceHash && digest(normalizeSetup(journal.newSourceConfig, { ...options, workspace: paths.workspace })) === journal.nextHash,
          'SETUP_RECOVERY_CONFLICT', 'Routing migration source journal is inconsistent');
        requireThat((values.evolution === null ? null : digest(values.evolution)) === journal.oldEvolutionHash && (values.validation === null ? null : digest(values.validation)) === journal.oldValidationHash, 'SETUP_RECOVERY_CONFLICT', 'Historical setup ledgers changed during routing migration');
        const historyDir = safePath(paths.workspace, path.join(paths.stateDir, 'setup-history'));
        fs.mkdirSync(historyDir, { recursive: true, mode: 0o700 });
        const historyPath = path.join(historyDir, `${journal.id}.json`);
        if (fs.existsSync(historyPath)) requireThat(digest(readJSON(historyPath)) === digest(journal), 'SETUP_RECOVERY_CONFLICT', 'Setup history entry changed');
        else atomicJSON(historyPath, journal);
        // Both public source and frozen runtime setup move from the same durable
        // journal. If a crash lands between renames, this branch safely finishes.
        atomicJSON(paths.sourcePath, journal.newSourceConfig);
        atomicJSON(paths.setupPath, journal.newConfig);
        state.projectSetup = { ...state.projectSetup, configured: true, hash: journal.nextHash, revision: journal.expectedRevision + 1, upgradedAt: Date.now(), actorId: journal.actorId };
        delete state.setupMigration;
        event(state, 'setup.routing_updated', { id: journal.id, actorId: journal.actorId, hash: journal.nextHash, revision: state.projectSetup.revision });
        return { hash: journal.nextHash, revision: state.projectSetup.revision, historyPath, sourcePath: paths.sourcePath };
      }
      const nextPolicy = { hash: digest(journal.newConfig.validationPolicy), policy: journal.newConfig.validationPolicy };
      if (values.evolution) {
        const value = values.evolution.validationPolicy ?? null;
        requireThat([digest(journal.oldEvolutionPolicy), digest(nextPolicy)].includes(digest(value)), 'SETUP_RECOVERY_CONFLICT', 'Release policy drifted during upgrade');
      }
      if (values.validation?.validationBridge) requireThat([digest(journal.oldBridgeSetup), digest(journal.newBridgeSetup)].includes(digest(values.validation.validationBridge.setup)), 'SETUP_RECOVERY_CONFLICT', 'Validation bridge drifted during upgrade');
      const historyDir = safePath(paths.workspace, path.join(paths.stateDir, 'setup-history'));
      fs.mkdirSync(historyDir, { recursive: true, mode: 0o700 });
      const historyPath = path.join(historyDir, `${journal.id}.json`);
      if (fs.existsSync(historyPath)) requireThat(digest(readJSON(historyPath)) === digest(journal), 'SETUP_RECOVERY_CONFLICT', 'Setup history entry changed');
      else atomicJSON(historyPath, journal);
      // Keep every release, attempt, observation and event. Only the unused
      // policy/setup heads move; old policy identities remain in this journal.
      if (values.evolution) {
        values.evolution.validationPolicyHistory ??= [];
        if (!values.evolution.validationPolicyHistory.some(item => item.id === journal.id)) values.evolution.validationPolicyHistory.push({ id: journal.id, ...clone(journal.oldEvolutionPolicy) });
        values.evolution.validationPolicy = clone(nextPolicy);
      }
      if (values.validation?.validationBridge) values.validation.validationBridge.setup = clone(journal.newBridgeSetup);
      atomicJSON(paths.setupPath, journal.newConfig);
      state.projectSetup = { hash: journal.nextHash, revision: journal.expectedRevision + 1, configured: true, initializedAt: state.projectSetup.initializedAt, upgradedAt: Date.now(), actorId: journal.actorId };
      delete state.setupMigration;
      event(state, 'setup.upgraded', { id: journal.id, actorId: journal.actorId, hash: journal.nextHash, revision: state.projectSetup.revision });
      return { hash: journal.nextHash, revision: state.projectSetup.revision, historyPath };
    };
    return journal.sourceSync === true ? recover(readLedgerSnapshots(paths)) : withLedgers(rows, recover);
  });
}
