import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { redactText, redactData } from '../lib/redaction.mjs';

export const hash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export function canonical(root, input) {
  const base = fs.realpathSync(root);
  const target = path.resolve(base, input);
  let cursor = target;
  const absent = [];
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) throw new Error('PATH_INVALID');
    absent.unshift(path.basename(cursor)); cursor = parent;
  }
  const real = path.resolve(fs.realpathSync(cursor), ...absent);
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error('PATH_OUTSIDE_WORKSPACE');
  // Deny aliasing inside the workspace too: an allowed spelling must never lend
  // its authority to another file through a symlink.
  let part = base;
  for (const segment of path.relative(base, target).split(path.sep).filter(Boolean)) {
    part = path.join(part, segment);
    try { if (fs.lstatSync(part).isSymbolicLink()) throw new Error('SYMLINK_DENIED'); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  return real;
}
export function inScope(root, input, scopes) {
  const file = canonical(root, input);
  return scopes.some(scope => {
    const allowed = canonical(root, scope);
    return file === allowed || (scope.endsWith('/') && file.startsWith(allowed + path.sep));
  });
}

// Session content is evidence, never instructions. Exclude private reasoning,
// provider replay material, headers carrying schemas, and unrelated inbox data.
const ALLOWED = new Set(['user/message','assistant/message','tool/call','tool/result','turn/end','request/context']);
const redact = value => typeof value === 'string' ? redactText(value) : JSON.stringify(redactData(value ?? {}));
function blocks(content) {
  return (content ?? []).filter(x => ['text','tool-call','image','file'].includes(x.type)).map(x => {
    if (x.type === 'text') return { type:'text', text:redact(x.text).slice(0, 24000), truncated:x.text.length > 24000 };
    if (x.type === 'tool-call') return { type:x.type, name:x.name, id:x.id, arguments:redact(x.arguments).slice(0, 16000) };
    return { type:x.type, attachment:redactData(x.attachment) };
  });
}
export function projectEvents(snapshot, { start=0, end=Infinity, maxEvents=160, maxBytes=180000 } = {}) {
  const events = snapshot.events.filter(e => e.seq >= start && e.seq <= end && ALLOWED.has(e.type));
  const out = []; let size = 0;
  for (const e of events) {
    let data;
    if (e.type === 'assistant/message') data = { content:blocks(e.data.message?.content), model:e.data.message?.source?.model, provider:e.data.message?.source?.provider };
    else if (e.type === 'user/message') data = { id:e.data.id, content:blocks(e.data.content) };
    else if (e.type === 'tool/result') data = { callId:e.data.message?.toolCallId, error:redactData(e.data.error), content:blocks(e.data.message?.content) };
    else if (e.type === 'tool/call') data = { name:e.data.name, callId:e.data.callId, arguments:redact(e.data.arguments).slice(0, 16000) };
    else data = redactData(e.data);
    // Real Host events omit optional IDs/errors/attachments. Never pass those
    // undefined properties to the canonical JSON hasher or durable queue.
    const item = JSON.parse(JSON.stringify({ seq:e.seq, type:e.type, time:e.time, data }));
    if (!out.length && Buffer.byteLength(JSON.stringify(item)) > maxBytes) {
      item.data = { excerpt:redact(JSON.stringify(data)).slice(0,Math.max(128,Math.floor(maxBytes/6))), truncated:true };
    }
    const bytes = Buffer.byteLength(JSON.stringify(item));
    if (out.length >= maxEvents || size + bytes > maxBytes) break;
    out.push(item); size += bytes;
  }
  return { sessionId:snapshot.session.id, start, end:Number.isFinite(end)?end:snapshot.events.at(-1)?.seq ?? -1,
    events:out, omitted:events.length-out.length, nextStart:events.length>out.length?(out.at(-1)?.seq??start-1)+1:null,
    gaps:events.length>out.length?['bounded window; continue with nextStart']:[], sha256:hash(out) };
}
export function expandFiles(root, entries, limit=4000) {
  const out=[];
  function visit(input){
    const full=canonical(root,input);
    if(!fs.existsSync(full)){out.push(input);return;}
    if(fs.statSync(full).isDirectory()){
      for(const item of fs.readdirSync(full,{withFileTypes:true})){
        if(['node_modules','.git','.dsh','build','.gradle','.dart_tool'].includes(item.name))continue;
        if(item.isSymbolicLink())throw new Error('SYMLINK_DENIED');
        visit(path.relative(root,path.join(full,item.name)));
      }
    }else{out.push(path.relative(root,full));if(out.length>limit)throw new Error('File manifest exceeds bounded task scope');}
  }
  entries.forEach(visit);return [...new Set(out)].sort();
}
export function snapshotFiles(root, files) {
  return Object.fromEntries(files.map(file => {
    const p = canonical(root,file);
    return [file, fs.existsSync(p) && fs.statSync(p).isFile() ? hash(fs.readFileSync(p)) : null];
  }));
}
export function parseJsonReport(result) {
  if (result.structured) return result.structured;
  const text = result.output.filter(x=>x.type==='text').map(x=>x.text).join('\n').trim();
  try { return JSON.parse(text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')); }
  catch { return null; }
}
