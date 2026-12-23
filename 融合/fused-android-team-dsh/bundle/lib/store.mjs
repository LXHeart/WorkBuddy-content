import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function fail(code, message, detail) {
  const error = new Error(message);
  error.code = code;
  if (detail !== undefined) error.detail = detail;
  throw error;
}
export function requireThat(test, code, message, detail) {
  if (!test) fail(code, message, detail);
}
export const clone = value => value === undefined ? undefined : structuredClone(value);
export const digest = value => crypto.createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value)).digest('hex');
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  requireThat(value !== undefined && typeof value !== 'function' && typeof value !== 'symbol', 'INVALID_JSON', 'Value must be JSON data');
  return JSON.stringify(value);
}
export function identifier(value, name = 'id') {
  requireThat(typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,180}$/.test(value) && !['constructor', 'prototype', '__proto__'].includes(value), 'INVALID_ID', `Invalid ${name}`);
  return value;
}
export function text(value, name) {
  requireThat(typeof value === 'string' && value.trim().length > 0, 'INVALID_CONTRACT', `${name} is required`);
  return value;
}
export const inside = (root, target) => target === root || target.startsWith(`${root}${path.sep}`);

// Reject every symlink component, including links back into the workspace. This
// deliberately narrower rule prevents aliasing two nominally disjoint write locks.
export function safePath(root, input, { allowRoot = true } = {}) {
  requireThat(typeof input === 'string' && input.length > 0 && !input.includes('\0') && !input.includes('\\') && !/[?*\[\]{}]/.test(input), 'UNSAFE_PATH', 'A literal workspace path is required');
  requireThat(!input.split('/').includes('..'), 'UNSAFE_PATH', 'Parent traversal is not allowed');
  const realRoot = fs.realpathSync(root);
  const absolute = path.resolve(realRoot, input);
  requireThat(inside(realRoot, absolute) && (allowRoot || absolute !== realRoot), 'PATH_ESCAPE', 'Path leaves the workspace or addresses its root', { input });
  const relative = path.relative(realRoot, absolute);
  let cursor = realRoot;
  for (const part of relative.split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part);
    try {
      const stat = fs.lstatSync(cursor);
      requireThat(!stat.isSymbolicLink(), 'SYMLINK_PATH', 'Symlink paths are forbidden', { path: cursor });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return absolute;
}

export function atomicJSON(file, value) {
  const dir = path.dirname(file);
  if (fs.existsSync(file)) requireThat(!fs.lstatSync(file).isSymbolicLink(), 'SYMLINK_PATH', 'State file must not be a symlink');
  const temporary = path.join(dir, `.${path.basename(file)}.${process.pid}.${crypto.randomUUID()}.tmp`);
  const fd = fs.openSync(temporary, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(temporary, file);
  const dirfd = fs.openSync(dir, 'r');
  try { fs.fsyncSync(dirfd); } finally { fs.closeSync(dirfd); }
}

const pause = milliseconds => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

/** Synchronous, process-serialized, fsync + rename JSON transactions.
 * All components share one state file, so an evaluation and its queue record can
 * commit together. Live locks are NEVER stolen on a wall clock lease timeout.
 */
export class JSONStore {
  constructor({ stateDir, lockTimeoutMs = 10000 } = {}) {
    text(stateDir, 'stateDir');
    const requested = path.resolve(stateDir);
    // Validate existing ancestors before creating the directory.
    let ancestor = requested;
    while (!fs.existsSync(ancestor)) ancestor = path.dirname(ancestor);
    const realAncestor = fs.realpathSync(ancestor);
    requireThat(realAncestor === ancestor, 'SYMLINK_PATH', 'State directory ancestors must not be symlinks');
    fs.mkdirSync(requested, { recursive: true, mode: 0o700 });
    requireThat(!fs.lstatSync(requested).isSymbolicLink(), 'SYMLINK_PATH', 'State directory must not be a symlink');
    this.dir = fs.realpathSync(requested);
    this.file = path.join(this.dir, 'state.json');
    this.lock = path.join(this.dir, '.transaction-lock');
    fs.mkdirSync(this.lock, { recursive: true, mode: 0o700 });
    requireThat(!fs.lstatSync(this.lock).isSymbolicLink(), 'SYMLINK_PATH', 'Lock directory must not be a symlink');
    this.lockTimeoutMs = lockTimeoutMs;
  }
  _removeTicket(target) {
    requireThat(path.dirname(target) === this.lock && /^\d+-[a-f0-9-]+\.json$/.test(path.basename(target)), 'INTERNAL_PATH', 'Invalid ticket removal');
    try {
      requireThat(!fs.lstatSync(target).isSymbolicLink(), 'SYMLINK_PATH', 'Lock tickets must not be symlinks');
      fs.unlinkSync(target);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  _tickets() {
    return fs.readdirSync(this.lock).filter(name => /^\d+-[a-f0-9-]+\.json$/.test(name)).flatMap(name => {
      const file = path.join(this.lock, name);
      const pid = Number(name.slice(0, name.indexOf('-')));
      if (!alive(pid)) { this._removeTicket(file); return []; }
      try {
        requireThat(!fs.lstatSync(file).isSymbolicLink(), 'SYMLINK_PATH', 'Lock ticket must not be a symlink');
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        requireThat(data.pid === pid && Number.isSafeInteger(data.ticket) && data.ticket >= 0, 'LOCK_CORRUPT', 'Invalid process lock ticket');
        return [{ ...data, file, name }];
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        // The initial exclusive create can be observed before its payload is
        // written. Its filename already identifies a live PID: wait, never steal.
        if (error instanceof SyntaxError) return [{ pid, file, name, choosing: true, ticket: 0 }];
        throw error;
      }
    });
  }
  _acquire() {
    const started = Date.now();
    const token = crypto.randomUUID();
    const name = `${process.pid}-${token}.json`;
    const own = path.join(this.lock, name);
    const choosing = { pid: process.pid, token, choosing: true, ticket: 0 };
    fs.writeFileSync(own, JSON.stringify(choosing), { flag: 'wx', mode: 0o600 });
    try {
      // Lamport bakery lock: each contender owns a never-reused filename.
      // Dead-process cleanup can therefore never unlink a replacement owner's
      // lock (the classic stale-lock recovery TOCTOU race).
      const ticket = 1 + Math.max(0, ...this._tickets().map(item => item.ticket));
      requireThat(Number.isSafeInteger(ticket), 'LOCK_OVERFLOW', 'Process lock ticket overflow');
      atomicJSON(own, { ...choosing, choosing: false, ticket });
      while (true) {
        const blocked = this._tickets().some(other => other.name !== name && (other.choosing || (other.ticket > 0 && (other.ticket < ticket || (other.ticket === ticket && other.name < name)))));
        if (!blocked) return own;
        requireThat(Date.now() - started < this.lockTimeoutMs, 'LOCK_BUSY', 'Persistent state is locked by a live or unconfirmed process');
        pause(5);
      }
    } catch (error) { this._removeTicket(own); throw error; }
  }
  _readState() {
    requireThat(fs.realpathSync(this.dir) === this.dir, 'SYMLINK_PATH', 'State directory ancestors must not change through symlinks');
    let fd;
    try {
      safePath(this.dir, 'state.json', { allowRoot: false });
      fd = fs.openSync(this.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      requireThat(fs.fstatSync(fd).isFile(), 'STATE_SCHEMA', 'State must be a regular file');
      const state = JSON.parse(fs.readFileSync(fd, 'utf8'));
      requireThat(state.schemaVersion === 1 && Number.isSafeInteger(state.revision) && state.revision >= 0, 'STATE_SCHEMA', 'Unsupported state schema');
      return state;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { schemaVersion: 1, revision: 0, tasks: {}, attempts: {}, queue: {}, evaluations: {}, bugs: {}, releases: {}, candidates: {}, active: {}, events: [] };
    } finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  // Writers publish a complete new inode with atomic rename. Reading one open
  // descriptor sees one committed snapshot, without creating lock tickets or
  // changing the state revision. Mutations of this detached value never persist.
  read(action = state => state) {
    const result = action(this._readState());
    requireThat(!result || typeof result.then !== 'function', 'ASYNC_TRANSACTION', 'Reads must be synchronous');
    return clone(result);
  }
  transaction(action) {
    const token = this._acquire();
    try {
      const state = this._readState();
      const result = action(state);
      requireThat(!result || typeof result.then !== 'function', 'ASYNC_TRANSACTION', 'Transactions must be synchronous');
      state.revision += 1;
      atomicJSON(this.file, state);
      return clone(result);
    } finally {
      this._removeTicket(token);
    }
  }
  snapshot() { return this.read(); }
}

export function event(state, type, data, now = Date.now()) {
  state.events.push({ seq: state.events.length + 1, type, at: now, ...clone(data) });
}
export function getOwn(collection, id, kind = 'record') {
  requireThat(Object.hasOwn(collection, id), 'NOT_FOUND', `${kind} not found: ${id}`);
  return collection[id];
}
