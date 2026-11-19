// Component-level fault injection against unchanged project modules. No device or disk writes.
'use strict';
const assert = require('node:assert/strict');
const root = '/Users/LXH/claude/CC Helper';
const todoStore = require(root + '/miniprogram/utils/todo-store.js');
const todo = require(root + '/miniprogram/utils/todo.js');
const clone = x => JSON.parse(JSON.stringify(x));
const task = id => ({id, title:id, dueISO:'2026-11-17', repeat:'', note:'', done:false, source:'manual'});

async function main() {
  let disk = {version:todoStore.TODO_VERSION,tasks:[task('original')],updatedAt:1};
  let writes=0;
  global.wx = {
    getStorage(a) { a.fail({errMsg:'getStorage:fail storage I/O error'}); },
    setStorage(a) { writes++; disk=clone(a.data); a.success({}); },
  };
  const state = await todoStore.loadState();
  const added = await todoStore.mutate(ts => [...ts,task('new')]);
  assert.equal(state.state,'empty');
  assert.equal(added.ok,true);
  assert.deepEqual(disk.tasks.map(x=>x.id),['new']);
  console.log(JSON.stringify({case:'read-error-overwrites-existing-data',injected:'existing key; getStorage fails for I/O rather than not-found',state:state.state,reportedOk:added.ok,writes,remainingIds:disk.tasks.map(x=>x.id)}));

  disk={version:todoStore.TODO_VERSION,tasks:[task('a'),task('b')],updatedAt:1}; writes=0;
  global.wx = {
    getStorage(a) { const snapshot=clone(disk); setImmediate(()=>a.success({data:snapshot})); },
    setStorage(a) { const snapshot=clone(a.data); setImmediate(()=>{writes++;disk=snapshot;a.success({});}); },
  };
  const results = await Promise.all(['a','b'].map(id => todoStore.mutate(ts => todo.completeTask(ts,id,'2026-11-17',1).tasks)));
  assert.ok(results.every(x=>x.ok));
  assert.deepEqual(disk.tasks.filter(x=>x.done).map(x=>x.id),['b']);
  console.log(JSON.stringify({case:'read-modify-write-lost-update',reportedOk:results.map(x=>x.ok),writes,completedIds:disk.tasks.filter(x=>x.done).map(x=>x.id),expectedCompletedIds:['a','b']}));

  let removed=false;
  global.wx={removeStorage(a){a.fail({errMsg:'removeStorage:fail storage I/O error'});},getStorage(a){a.fail({errMsg:'getStorage:fail storage I/O error'});}};
  const cleared=await todoStore.clear();
  assert.equal(cleared,true);
  console.log(JSON.stringify({case:'clear-false-success-on-read-error',reportedOk:cleared,removed}));

  // Controls: distinguish the fault scenarios from healthy reads and first use.
  disk={version:todoStore.TODO_VERSION,tasks:[task('original')],updatedAt:1};
  global.wx={getStorage(a){setImmediate(()=>a.success({data:clone(disk)}));},setStorage(a){disk=clone(a.data);setImmediate(()=>a.success({}));}};
  const healthy=await todoStore.mutate(ts=>[...ts,task('new')]);
  assert.equal(healthy.ok,true);assert.deepEqual(disk.tasks.map(x=>x.id),['original','new']);
  console.log(JSON.stringify({case:'control-healthy-read-preserves-existing',remainingIds:disk.tasks.map(x=>x.id)}));
  global.wx={getStorage(a){setImmediate(()=>a.fail({errMsg:'getStorage:fail data not found'}));},setStorage(a){disk=clone(a.data);setImmediate(()=>a.success({}));}};
  const firstUse=await todoStore.mutate(ts=>[...ts,task('first')]);
  assert.equal(firstUse.ok,true);assert.deepEqual(disk.tasks.map(x=>x.id),['first']);
  console.log(JSON.stringify({case:'control-real-not-found-allows-first-write',remainingIds:disk.tasks.map(x=>x.id)}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
