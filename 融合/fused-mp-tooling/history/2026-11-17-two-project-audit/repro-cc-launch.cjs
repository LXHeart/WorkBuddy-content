// Run unchanged App/storage modules with an in-memory platform adapter only.
'use strict';
const assert = require('node:assert/strict');
const root = '/Users/LXH/claude/CC Helper/miniprogram';
const storage = require(root + '/utils/storage.js');
const clone = value => JSON.parse(JSON.stringify(value));
let app;
const writes = [];
const disk = new Map();
global.App = value => { app = value; };
global.wx = {
  getStorage(a) { setImmediate(() => a.fail({errMsg:'getStorage:fail storage I/O error'})); },
  setStorage(a) { writes.push(a.key); disk.set(a.key, clone(a.data)); setImmediate(() => a.success({})); },
  setStorageSync(key, value) { disk.set(key, clone(value)); },
  showToast() {},
};
require(root + '/app.js');
async function main() {
  const key = storage.LS_KEY || 'shelf-life-manager-v1';
  disk.set(key, {schemaVersion:5,deviceId:'existing-device',items:[{id:'original'}],weights:[{id:'original-weight'}],ledgerEntries:[{id:'original-entry'}]});
  app.onLaunch();
  await app.globalData.ready;
  for (let i=0;i<8;i++) await new Promise(r=>setImmediate(r));
  assert.ok(writes.includes(key), 'expected a write of the main storage key');
  const saved = typeof disk.get(key) === 'string' ? JSON.parse(disk.get(key)) : disk.get(key);
  assert.deepEqual(saved.items, []);
  assert.deepEqual(saved.weights, []);
  assert.deepEqual(saved.ledgerEntries, []);
  assert.equal(app.globalData.loadError, false);
  console.log(JSON.stringify({case:'cold-start-read-errors-trigger-empty-autosave',fault:'both main and preferences reads fail; subsequent writes succeed',mainKey:key,mainWritten:writes.includes(key),remainingItems:saved.items.length,remainingWeights:saved.weights.length,remainingLedgerEntries:saved.ledgerEntries.length,loadError:app.globalData.loadError,corrupted:app.globalData.corrupted,boundary:'actual App and storage modules; in-memory wx only; no live storage touched'}));
}
main().catch(error => {console.error(error);process.exitCode=1;});
