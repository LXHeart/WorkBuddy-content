import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSONStore } from '../lib/store.mjs';

test('read uses a detached committed snapshot and rejects corrupt or symlink state',t=>{
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-store-read-')));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=new JSONStore({stateDir:dir});store.transaction(s=>{s.payload={value:1};});
 const original=fs.readFileSync(store.file,'utf8');
 store.read(s=>{s.payload.value=2;});assert.equal(store.read(s=>s.payload.value),1);assert.equal(fs.readFileSync(store.file,'utf8'),original);
 assert.throws(()=>store.read(async()=>1),/synchronous/);
 fs.writeFileSync(store.file,'{');assert.throws(()=>store.read(),SyntaxError);
 fs.unlinkSync(store.file);fs.writeFileSync(path.join(dir,'elsewhere.json'),original);fs.symlinkSync(path.join(dir,'elsewhere.json'),store.file);
 assert.throws(()=>store.snapshot(),/symlink/i);
});
