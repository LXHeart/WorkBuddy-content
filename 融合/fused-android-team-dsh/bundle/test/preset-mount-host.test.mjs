import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { runtimes } from '../runtime/adapter.mjs';
import { createRequire } from 'node:module';

// Real Loader, preset plugin, registry validation, service realms and commands.
// Only project I/O/model services are inert: this test makes no model request.
const presets = JSON.parse(fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url)))[0].insert.filter(row => row.config?.plugins);
let host;
if (process.env.DSH_PACKAGE_ROOT) {
  const require = createRequire(path.join(process.env.DSH_PACKAGE_ROOT, 'package.json'));
  const local = createRequire(new URL('../package.json', import.meta.url));
  const modules = await Promise.all(['cordis', 'cordis-plugin-loader', 'dsh-tools', 'dsh-scope', 'dsh-agent-preset-registry', 'dsh-commands', 'dsh-system-prompt'].map(name => import(require.resolve('@deepseek-ai/' + name))));
  // DSH 0.3 reads tools through a selected root registry: dsh-base mounts this
  // official plugin unscoped right after dsh-tools, before any tool or preset.
  const nativeRegistry = await import(require.resolve('@deepseek-ai/dsh-tool-registry-native'));
  host = Object.assign({ importPlugin: name => import((name.startsWith('@local/') ? local : require).resolve(name)), nativeToolRegistry: nativeRegistry.apply }, ...modules);
  if (process.env.DSH_SESSION_REPLAY) {
    Object.assign(host, await import(require.resolve('@deepseek-ai/dsh-session')),
      await import(require.resolve('@deepseek-ai/dsh-session-format-catalog/message-projections')));
  }
}
const options = { skip: !host && 'Set DSH_PACKAGE_ROOT to validate real preset mounts' };

async function fixture(t, workspace=process.cwd()) {
  const ctx = new host.Context(), live = new Map(), scopes = [];
  new host.SystemPrompt(ctx, {});
  ctx.provide('workingDirectory', { get: () => workspace, ensure:async()=>workspace });
  ctx.provide('fs', {});
  ctx.provide('llm', {});
  ctx.provide('tokenMeter', { measure: () => ({ nodes: [], totalTokens: 0 }) });
  ctx.provide('sessions', {});
  ctx.provide('subagents', {});
  ctx.provide('sessionQuery', {});
  ctx.provide('sandbox', {});
  ctx.provide('userQuestions', { ask: async () => { throw new Error('Unexpected question'); } });
  ctx.provide('agents', { get: id => live.get(id), values: () => live.values(), turnBoundaryOf: () => ({ openTurnStartSeq: null, lastTurn: 0 }) });
  ctx.provide('sessionProjections', { register: async () => ({ stateOf: session => session.selected ?? session.header.agentPreset }) });
  const loader = new host.Loader(ctx);
  loader.builtins.group = host.Group;
  // Resolve installed packages, including Electron ASAR, without editing the
  // declaration under test or replacing any plugin / mounting implementation.
  loader.internal = { import: host.importPlugin };
  new host.ToolsService(ctx);
  host.nativeToolRegistry(ctx);
  new host.CommandRuntime(ctx);
  const registry = new host.AgentPresetRegistry(ctx, { default: presets[0].config.id, selectedDefault: { get: () => undefined } });
  await registry[host.Service.init]();
  t.after(async () => {
    for (const scope of scopes.toReversed()) await scope.dispose();
    loader.root.stop();
    await ctx.fiber.dispose();
  });
  async function load(rows) {
    await loader.root.update(structuredClone(rows));
    await loader.await();
    return registry.list();
  }
  async function create(preset, source = 'fresh', restored) {
    const id = restored?.id ?? `mount-test-${live.size}`;
    const session = restored ?? { header: { id, cwd:workspace, agentPreset: preset }, requestHeader:()=>({config:{provider:'fixture',model:'fixture'}}),snapshotEvents(){return this.events;}, selected: preset, surface: { nodes: [], replaceGeneration: 0 }, events: [], append(type, data) {
      const event = { type, data, seq: this.events.length };
      this.events.push(event);
      if (type === 'agent-preset/selected') this.selected = data.agentPreset;
      ctx.emit('session/event', this, event);
    } };
    const agent = { id, session, runMaintenance: fn => fn(new AbortController().signal) };
    const scope = host.createScope(ctx, agent); scopes.push(scope); agent.ctx = scope.ctx; live.set(id, agent);
    await registry.mount(agent.ctx, preset);
    await ctx.serial(host.scopeTarget(agent, agent), 'agent/created', { agent, source });
    return agent;
  }
  return { ctx, registry, load, create };
}

test('real Host rejects the 0.4.0 flat compaction declaration with the reported error', options, async t => {
  const f = await fixture(t), broken = structuredClone(presets[0]);
  broken.config.plugins = broken.config.plugins.flatMap(row => row.id === 'compaction' ? row.config : [row]);
  const [row] = await f.load([broken]);
  assert.match(row.broken, /Preset services require isolate realms: compaction, toolResultPruner/);
  await assert.rejects(f.create(row.id), /Preset services require isolate realms/);
});

// Optional private input is read in memory only and never copied to fixtures.
if (process.env.DSH_SESSION_REPLAY) test('provided historical session restores and binds the generated preset without changing its log', options, async t => {
  // Plain JSONL rows on the DSH 0.2 API. DSH 0.3 removed Session.fromRestore:
  // it restores through the format catalog's createRestore over v4 zstd frames,
  // which this replay does not decode, so the check needs a 0.2 host.
  assert.equal(typeof host.Session?.fromRestore, 'function', 'DSH_SESSION_REPLAY needs a DSH 0.2 host: Session.fromRestore was removed in 0.3');
  const bytes = fs.readFileSync(process.env.DSH_SESSION_REPLAY);
  const rows = bytes.toString().trim().split('\n').map(JSON.parse), header = rows.shift();
  const restored = host.Session.fromRestore(header.id, rows, header, 0, 'detached', host.currentSessionMessageProjections);
  const originalSeq = restored.seq, f = await fixture(t);
  await f.load(presets);
  const agent = await f.create(header.agentPreset, 'resume', restored);
  assert.equal(f.registry.composedPreset(agent.ctx), header.agentPreset);
  assert.ok(f.registry.serviceFor(agent, 'compaction'));
  assert.ok(f.ctx.commands.find(agent, 'compact'));
  assert.ok(f.ctx.tools.getAll(agent).some(tool => tool.name === 'android_status'));
  assert.equal(restored.seq, originalSeq);
  assert.ok(fs.readFileSync(process.env.DSH_SESSION_REPLAY).equals(bytes));
});

test('all generated presets mount through real Host with isolated working compaction for fresh and resumed agents', options, async t => {
  const f = await fixture(t), rows = await f.load(presets), services = new Set();
  assert.equal(rows.length, 6);
  for (const row of rows) assert.equal(row.broken, undefined, `${row.id}: ${row.broken}`);
  assert.equal(f.ctx.get('compaction'), undefined);
  assert.equal(f.ctx.get('toolResultPruner'), undefined);
  for (const row of rows) {
    for (const source of ['fresh', 'resume']) {
      const agent = await f.create(row.id, source);
      const composition = f.registry.inspectCompositions(agent.ctx);
      assert.equal(composition.length, 1);
      assert.deepEqual(composition[0].leakedServices, []);
      const engine = f.registry.serviceFor(agent, 'compaction');
      const pruner = f.registry.serviceFor(agent, 'toolResultPruner');
      assert.ok(engine && pruner);
      assert.equal(engine.config.auto, true);
      assert.equal(engine.ctx.get('toolResultPruner').config === pruner.config, true, 'consumer resolves its own pruner');
      if (source === 'fresh') { assert.ok(!services.has(engine)); services.add(engine); }
      assert.ok(f.ctx.tools.getAll(agent).some(tool => tool.name === 'android_status'));
      const commands = f.ctx.commands.list(agent);
      assert.ok(commands.some(command => command.name === 'compact'));
      const compact = f.ctx.commands.find(agent, 'compact');
      const outcome = await compact.handler({ agent, signal: new AbortController().signal, rawInput: '', commandId: 'mount-test' });
      assert.equal(outcome.kind, 'success');
      assert.match(outcome.text, /No compactable history/);
    }
  }
  assert.equal(services.size, 6);
});


test('real generated lead preset executes android_init twice without undeclared-service access or questions', options, async t=>{
  const workspace=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'android-init-host-')));
  const f=await fixture(t,workspace);await f.load(presets);
  t.after(async()=>{await runtimes.get(workspace)?.close();runtimes.delete(workspace);fs.rmSync(workspace,{recursive:true,force:true});});
  for(const source of ['fresh','resume']){
    const agent=await f.create(presets[0].config.id,source);
    const result=await f.ctx.tools.get('android_init',agent).execute({}, {agent,signal:new AbortController().signal});
    assert.equal(result.modelConfirmation.required,false);
    assert.equal(result.context.compactionAvailable,true);
    assert.ok(result.leadRelease.method);
    assert.equal(f.ctx.get('compaction'),undefined);
  }
});
