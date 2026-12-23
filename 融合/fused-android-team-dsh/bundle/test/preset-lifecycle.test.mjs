import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { apply as applyScope } from '../scope.mjs';

// This fixture uses the installed Host's actual preset selection, binding,
// scoped tools and guards. Only YAML mounting and Session persistence are
// replaced by inert in-memory fixtures. No provider, model or desktop is run.
const packageRoot = process.env.DSH_PACKAGE_ROOT;
let host;
if (packageRoot) {
  const require = createRequire(path.join(path.resolve(packageRoot), 'package.json'));
  const [cordis, tools, nativeRegistry, scope, presets, questions] = await Promise.all([
    import(require.resolve('@deepseek-ai/cordis')),
    import(require.resolve('@deepseek-ai/dsh-tools')),
    import(require.resolve('@deepseek-ai/dsh-tool-registry-native')),
    import(require.resolve('@deepseek-ai/dsh-scope')),
    import(require.resolve('@deepseek-ai/dsh-agent-preset-registry')),
    import(require.resolve('@deepseek-ai/dsh-tool-ask-user')),
  ]);
  host = { ...cordis, ...tools, ...scope, ...presets, applyQuestions: questions.apply, nativeToolRegistry: nativeRegistry.apply };
}
const options = { skip: !host && 'Set DSH_PACKAGE_ROOT to run official preset lifecycle tests' };
const common = ['read', 'read_image', 'write', 'edit', 'bash', 'glob', 'grep', 'apply_patch', 'ask_user_question'];
const writable = new Set(['design', 'engineering', 'qa']);
const definition = name => ({ name, parameters: { type: 'object' }, output: { schema: { type: 'object' }, render: () => [] }, execute: async () => ({ name }) });

async function fixture(t, globals = common, groups = ['lead', 'design', 'engineering', 'qa', 'review', 'evaluator']) {
  const ctx = new host.Context();
  const live = new Map(), agents = [], generations = [], questionCalls = [];
  let serial = 0;
  ctx.provide('systemPrompt', { tools: () => () => {}, section: () => () => {} });
  ctx.provide('workingDirectory', { get: () => process.cwd() });
  ctx.provide('userQuestions', { ask: async request => {
    questionCalls.push(request);
    return { answers: request.questions.map(question => ({ id: question.id, selected: ['Proceed'] })) };
  } });
  ctx.provide('agents', {
    get: id => live.get(id),
    values: () => live.values(),
    turnBoundaryOf: session => ({ openTurnStartSeq: null, lastTurn: session.lastTurn ?? 0 }),
  });
  ctx.provide('sessionProjections', {
    register: async () => ({ stateOf: session => session.selected }),
  });
  new host.ToolsService(ctx);
  // The unscoped native root dsh-base selects before any tool or preset exists.
  host.nativeToolRegistry(ctx);
  const registry = new host.AgentPresetRegistry(ctx, { default: 'standard', selectedDefault: { get: () => undefined } });
  await registry[host.Service.init]();
  const registerTools = (context, names) => {
    for (const name of names) {
      if (name === 'ask_user_question') host.applyQuestions(context);
      else context.tools.register(definition(name));
    }
  };
  registerTools(ctx, globals);

  function addPreset(id, group) {
    const key = {}, scope = host.createScope(ctx, key);
    const generation = { key, scope, users: 0, retired: false, mount: { presetId: id, tree: { await: async () => {}, entries: () => [] } } };
    generations.push(generation);
    const own = group ? ['read', 'read_image', ...(writable.has(group) ? ['write', 'edit'] : []), ...(group === 'lead' ? ['ask_user_question'] : [])] : common;
    registerTools(scope.ctx, own);
    if (group) applyScope(scope.ctx, { group });
    registry.generations.set(key, generation);
    registry.definitions.set(id, { config: { id }, ready: Promise.resolve(), generation });
    return generation;
  }
  addPreset('standard');
  addPreset('cordis');
  for (const group of groups) addPreset(`android-${group}`, group);

  async function create(preset, source = 'fresh', history) {
    const id = `agent-${++serial}`;
    const session = {
      header: { agentPreset: history?.initial ?? preset },
      selected: preset, events: [...(history?.events ?? [])],
      append(type, data) {
        const event = { type, data, seq: this.events.length };
        this.events.push(event);
        if (type === 'agent-preset/selected') this.selected = data.agentPreset;
        ctx.emit('session/event', this, event);
      },
    };
    const agent = { id, session };
    const scope = host.createScope(ctx, agent);
    agent.ctx = scope.ctx;
    agents.push({ agent, scope });
    live.set(id, agent);
    await registry.mount(agent.ctx, preset);
    await ctx.serial(host.scopeTarget(agent, agent), 'agent/created', { agent, source });
    return agent;
  }
  async function disposeAgent(agent) {
    const item = agents.find(x => x.agent === agent);
    live.delete(agent.id);
    await item.scope.dispose();
  }
  t.after(async () => {
    for (const { agent } of agents.toReversed()) await disposeAgent(agent);
    for (const generation of generations.toReversed()) await generation.scope.dispose();
    await ctx.fiber.dispose();
  });
  const visible = agent => ctx.tools.getAll(agent).map(x => x.name).sort();
  const guard = (agent, name) => ctx.tools.checkGuards({ agent, name, arguments: {} });
  return { ctx, registry, create, disposeAgent, addPreset, visible, guard, questionCalls, select: (agent, id) => registry.select(agent, id) };
}

function assertNormal(f, agent) {
  const names = f.visible(agent);
  for (const name of common) assert.ok(names.includes(name), `${name} must survive switching to ${agent.session.selected}`);
  assert.equal(names.some(name => name.startsWith('android_')), false);
  assert.equal(f.guard(agent, 'bash'), undefined, 'old Android guard must leave with its preset');
}

function assertAndroid(f, agent, group) {
  const names = f.visible(agent);
  assert.ok(names.includes('read') && names.includes('read_image') && names.includes('android_status'));
  assert.equal(names.includes('write'), writable.has(group), `${group} write visibility`);
  assert.equal(names.includes('edit'), writable.has(group), `${group} edit visibility`);
  assert.equal(names.includes('ask_user_question'), group === 'lead', `${group} official question tool visibility`);
  assert.equal(names.includes('android_init'), group === 'lead');
  assert.equal(names.includes('android_check'), ['engineering', 'qa'].includes(group));
  for(const tool of ['android_device','android_mobile','android_test_control'])assert.equal(names.includes(tool),['lead','engineering','qa'].includes(group));
  assert.equal(names.includes('android_device_result'),['lead','engineering','qa','review'].includes(group));
  assert.equal(names.includes('android_propose'), group === 'evaluator');
  assert.equal(names.includes('bash'), false);
  assert.equal(names.includes('apply_patch'), false);
  assert.match(f.guard(agent, 'bash').reason, /not allowed/);
  assert.equal(f.guard(agent, 'ask_user_question') === undefined, group === 'lead');
}

for (const target of ['standard', 'cordis']) {
  test(`official preset select restores ${target} tools after Android creation`, options, async t => {
    const f = await fixture(t), agent = await f.create('android-lead');
    await f.select(agent, target);
    assertNormal(f, agent);
    assert.deepEqual(agent.session.events.at(-1), { type: 'agent-preset/selected', seq: 0, data: { agentPreset: target } });
  });
}

test('official preset select applies each Android role on entry and repeated round trips', options, async t => {
  const f = await fixture(t), agent = await f.create('standard');
  for (let round = 0; round < 2; round++) {
    for (const group of ['lead', 'engineering', 'review', 'qa', 'evaluator', 'design']) {
      await f.select(agent, `android-${group}`);
      assertAndroid(f, agent, group);
    }
    await f.select(agent, 'cordis');
    assertNormal(f, agent);
  }
});

test('fresh and resumed Android agents expose official question tool only to the lead', options, async t => {
  const f = await fixture(t);
  for (const source of ['fresh', 'resume']) {
    for (const group of ['lead', 'engineering', 'review', 'qa', 'evaluator', 'design']) {
      const agent = await f.create(`android-${group}`, source);
      assertAndroid(f, agent, group);
      if (group === 'lead') {
        const result = await f.ctx.tools.get('ask_user_question', agent).execute({ questions: [{ id: 'next', question: 'Choose a next step.' }] }, { agent, signal: new AbortController().signal });
        assert.deepEqual(result, { answers: [{ id: 'next', selected: ['Proceed'] }] });
        assert.equal(f.questionCalls.at(-1).agent, agent);
      }
    }
  }
});

test('late registration of an allowed global tool becomes visible without recreating Android agents', options, async t => {
  const f = await fixture(t, common.filter(name => name !== 'grep'));
  const lead = await f.create('android-lead'), engineer = await f.create('android-engineering');
  assert.equal(f.visible(lead).includes('grep'), false);
  f.ctx.tools.register(definition('grep'));
  assert.ok(f.visible(lead).includes('grep'));
  assert.ok(f.visible(engineer).includes('grep'));
});

test('resuming the persisted selected preset does not reuse an Android creation-header mask', options, async t => {
  const f = await fixture(t), original = await f.create('android-lead');
  await f.select(original, 'standard');
  const history = { initial: original.session.header.agentPreset, events: original.session.events };
  await f.disposeAgent(original);
  const resumed = await f.create('standard', 'resume', history);
  assert.equal(resumed.session.header.agentPreset, 'android-lead');
  assertNormal(f, resumed);
});

test('late global registrations stay denied only in Android and do not accumulate stale restrictions', options, async t => {
  const f = await fixture(t), lead = await f.create('android-lead'), normal = await f.create('standard');
  f.ctx.tools.register(definition('late_shell'));
  assert.equal(f.visible(lead).includes('late_shell'), false);
  assert.ok(f.visible(normal).includes('late_shell'));
  await f.select(lead, 'standard');
  assert.ok(f.visible(lead).includes('late_shell'));
  await f.select(normal, 'android-engineering');
  assert.equal(f.visible(normal).includes('late_shell'), false);
  f.ctx.tools.register(definition('later_shell'));
  assert.equal(f.visible(normal).includes('later_shell'), false);
  assert.ok(f.visible(lead).includes('later_shell'));
  await f.select(normal, 'cordis');
  assert.ok(f.visible(normal).includes('late_shell') && f.visible(normal).includes('later_shell'));
});

test('nested tools/change registrations cannot escape the preset restriction refresh', options, async t => {
  // Only one Android preset: another preset's refresh must not accidentally
  // repair a missed nested registration and hide this race.
  const f = await fixture(t, common, ['lead']);
  const agent = await f.create('android-lead');
  let nested = false;
  f.ctx.on('tools/change', () => {
    if (nested || !f.ctx.tools.getAll().some(tool => tool.name === 'outer_shell') || f.visible(agent).includes('outer_shell')) return;
    nested = true;
    f.ctx.tools.register(definition('nested_shell'));
  });
  f.ctx.tools.register(definition('outer_shell'));
  assert.equal(nested, true, 'the second global is registered during a restriction update');
  assert.equal(f.visible(agent).includes('outer_shell'), false);
  assert.equal(f.visible(agent).includes('nested_shell'), false);
  await f.select(agent, 'standard');
  assert.ok(f.visible(agent).includes('outer_shell') && f.visible(agent).includes('nested_shell'));
});

test('shared Android preset agents remain independent when one switches or is disposed', options, async t => {
  const f = await fixture(t), one = await f.create('android-lead'), two = await f.create('android-lead');
  await f.select(one, 'standard');
  assertNormal(f, one);
  assertAndroid(f, two, 'lead');
  await f.disposeAgent(one);
  assertAndroid(f, two, 'lead');
  await f.select(two, 'standard');
  assertNormal(f, two);
});

test('retired preset disposal cleans tools and guards without leaving restrictions on a surviving agent', options, async t => {
  const f = await fixture(t), agent = await f.create('android-lead');
  for (let revision = 0; revision < 3; revision++) {
    const generation = f.registry.definitions.get('android-lead').generation;
    generation.retired = true;
    f.registry.definitions.delete('android-lead');
    await f.select(agent, 'standard');
    assert.equal(generation.users, 0);
    assert.equal(f.registry.generations.has(generation.key), false);
    assertNormal(f, agent);
    assert.equal(f.ctx.tools.layers.peek(generation.key), undefined, 'retired preset leaves no tool-layer entries');
    assert.equal(f.ctx.tools.guards.peek(generation.key), undefined, 'retired preset leaves no guard-layer entries');
    f.addPreset('android-lead', 'lead');
    await f.select(agent, 'android-lead');
    assertAndroid(f, agent, 'lead');
  }
});

test('scope-local unknown tools remain blocked by guards and cannot bypass role restrictions', options, async t => {
  const f = await fixture(t), agent = await f.create('standard');
  await f.select(agent, 'android-lead');
  f.registry.definitions.get('android-lead').generation.scope.ctx.tools.register(definition('preset_shell'));
  assert.match(f.guard(agent, 'preset_shell').reason, /not allowed/);
  agent.ctx.tools.register(definition('own_shell'));
  assert.ok(f.visible(agent).includes('own_shell'), 'Host exempts own registrations from inherited masks');
  assert.match(f.guard(agent, 'own_shell').reason, /not allowed/);
  await f.select(agent, 'standard');
  assert.equal(f.visible(agent).includes('preset_shell'), false);
  assert.equal(f.guard(agent, 'own_shell'), undefined);
});
