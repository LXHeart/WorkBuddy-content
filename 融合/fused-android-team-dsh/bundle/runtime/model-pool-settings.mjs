import fs from 'node:fs';
import { authorizedRoutes, normalizeRouting, routingPreview, currentSessionModel, modelAuthorizationSource } from './routing.mjs';
import { roleTitles } from './role-titles.mjs';
import { withProjectSetupLock } from './setup.mjs';
import { atomicJSON, clone, digest, identifier, requireThat, text } from '../lib/store.mjs';
import { readProjectModels, modelConsentToken } from './model-config.mjs';

const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const catalog = JSON.parse(fs.readFileSync(new URL('../roles/catalog.json', import.meta.url), 'utf8'));
const roleIds = new Set(catalog.roles.map(role => role.id));
const mutableRouteFields = new Set(['id', 'provider', 'model', 'status', 'roles', 'qualityRank', 'defaultReasoningEffort']);
const roles = catalog.roles.filter(role => role.group !== 'lead');
function snapshot(workspace, agent) {
  requireThat(agent?.session && typeof agent.session.snapshotEvents === 'function' && typeof agent.session.requestHeader === 'function', 'MODEL_POOL_AGENT', 'An active DSH agent session is required');
  const storage = readProjectModels(workspace);
  const authorized = authorizedRoutes(agent);
  return { storage, authorized, token: digest({ workspace: storage.workspace, storageToken: storage.token, consent: modelConsentToken(storage.routing, agent, storage.workspace) }) };
}

function normalizePanelRouting(input, current) {
  requireThat(plain(input), 'MODEL_POOL_INVALID', 'routing must be an object');
  const serialized = JSON.stringify(input);
  requireThat(typeof serialized === 'string' && Buffer.byteLength(serialized) <= 128 * 1024, 'MODEL_POOL_LIMIT', 'Routing input exceeds 128 KiB');
  requireThat(Object.keys(input).every(key => ['routes', 'allowCurrentSessionFallback', 'defaultRouteId', 'roleRoutes', 'backupRouteIds', 'evaluatorRouteIds'].includes(key)), 'MODEL_POOL_INVALID', 'routing contains unsupported fields');
  if (input.allowCurrentSessionFallback !== undefined) requireThat(typeof input.allowCurrentSessionFallback === 'boolean', 'MODEL_POOL_INVALID', 'allowCurrentSessionFallback must be boolean');
  const requested = input.routes ?? current.routes;
  requireThat(Array.isArray(requested) && requested.length <= 100, 'MODEL_POOL_LIMIT', 'Routing supports at most 100 routes');
  const previousById = new Map(current.routes.map(route => [route.id, route]));
  const routes = requested.map((item, index) => {
    requireThat(plain(item), 'MODEL_POOL_INVALID', `routes[${index}] must be an object`);
    const id = text(item.id, `routes[${index}].id`);
    identifier(id, `routes[${index}].id`);
    const provider = text(item.provider, `routes[${index}].provider`);
    const model = text(item.model, `routes[${index}].model`);
    requireThat(provider.length <= 512 && model.length <= 512, 'MODEL_POOL_LIMIT', 'Provider and model names must be at most 512 characters');
    const previous = previousById.get(id);
    const sameIdentity = previous?.provider === provider && previous?.model === model;
    for (const key of Object.keys(item)) {
      if (mutableRouteFields.has(key)) continue;
      requireThat(sameIdentity && Object.hasOwn(previous, key) && digest(previous[key]) === digest(item[key]),
        'MODEL_POOL_INVALID', `Route field ${key} is not editable by the model-pool panel`);
    }
    const merged = sameIdentity ? clone(previous) : {};
    for (const key of mutableRouteFields) if (Object.hasOwn(item, key)) merged[key] = clone(item[key]);
    if (merged.defaultReasoningEffort === null) delete merged.defaultReasoningEffort;
    if (item.defaultReasoningEffort != null && item.defaultReasoningEffort !== previous?.defaultReasoningEffort) requireThat(sameIdentity && previous.reasoningEfforts?.includes(item.defaultReasoningEffort), 'MODEL_POOL_INVALID', 'Only registered reasoning efforts can be selected');
    if (Array.isArray(merged.roles)) {
      requireThat(merged.roles.length <= roleIds.size + 1, 'MODEL_POOL_LIMIT', 'A route has too many role entries');
      requireThat(merged.status !== 'enabled' || merged.roles.length > 0, 'MODEL_POOL_ROLE', 'An enabled route requires at least one role; use * to explicitly select all roles');
      for (const role of merged.roles) {
        requireThat(typeof role === 'string' && (role === '*' || roleIds.has(role)), 'MODEL_POOL_ROLE', `Unknown route role: ${String(role)}`);
      }
    }
    return merged;
  });
  for (const role of Object.keys(input.roleRoutes ?? {})) requireThat(roleIds.has(role) && role !== 'lead', 'MODEL_POOL_ROLE', `Unknown executable role: ${role}`);
  return normalizeRouting({ ...input, routes, allowCurrentSessionFallback: input.allowCurrentSessionFallback ?? current.allowCurrentSessionFallback }, { routes: [] });
}

function assertAuthorizedTransition(previous, next, authorized) {
  const same = (left, right) => left?.provider === right?.provider && left?.model === right?.model;
  const permitted = route => authorized.some(item => same(item, route));
  for (const id of next.evaluatorRouteIds ?? []) {
    const route = next.routes.find(item => item.id === id);
    requireThat(route?.status === 'enabled' && permitted(route) && (!route.roles?.length || route.roles.includes('*') || route.roles.includes('evaluator')),
      'MODEL_POOL_EVALUATOR', `Evaluator route ${id} must be authorized, enabled and allowed for evaluator`);
  }
  for (const route of next.routes) {
    const old = previous.routes.find(item => item.id === route.id && same(item, route));
    const added = !old;
    const reenabled = old?.status === 'disabled' && route.status === 'enabled';
    if (added || reenabled) requireThat(permitted(route), 'MODEL_POOL_UNAUTHORIZED', `Route ${route.id} is not authorized by the current session`);
    if (old && !permitted(old)) {
      const before = clone(old), after = clone(route);
      delete before.status; delete after.status;
      const statusOnlyDisable = route.status === old.status || (old.status === 'enabled' && route.status === 'disabled');
      requireThat(statusOnlyDisable && digest(before) === digest(after), 'MODEL_POOL_UNAUTHORIZED', `Unauthorized route ${route.id} may only be retained unchanged, disabled, or removed`);
    }
  }
}

/** Read without creating files, consulting mutable business ledgers or expanding authorization. */
export function readModelPool(workspace, agent) {
  const { storage, authorized, token } = snapshot(workspace, agent);
  return { workspace: storage.workspace, routing: clone(storage.routing), authorized, roles: roles.map(({id,group,description})=>({id,group,description:id==='evaluator'?'按所选模型分别评估成员执行与主控派发的同一份证据，报告交主控分析整合。':description,title:roleTitles[id]??id})),
    current: currentSessionModel(agent), authorizationSource: modelAuthorizationSource(agent),
    initialized: storage.initialized, revision: storage.revision, source: storage.source, token, blockers: [],
    preview: routingPreview(storage.routing, agent, roles) };
}

export function previewModelPool(workspace, agent, routing) {
  const view = readModelPool(workspace, agent);
  const next = normalizePanelRouting(routing, view.routing);
  assertAuthorizedTransition(view.routing, next, view.authorized);
  return { token: view.token, preview: routingPreview(next, agent, roles) };
}

/** One atomic revision, independent of engineering setup and historical comparisons. */
export function saveModelPool(workspace, agent, { routing, expectedToken } = {}) {
  text(expectedToken, 'expectedToken');
  requireThat(expectedToken.length <= 256, 'MODEL_POOL_INVALID', 'expectedToken is invalid');
  return withProjectSetupLock(workspace, () => {
    const view = snapshot(workspace, agent);
    requireThat(view.token === expectedToken, 'MODEL_POOL_CAS', 'Model settings or session authorization changed since they were read');
    const next = normalizePanelRouting(routing, view.storage.routing);
    assertAuthorizedTransition(view.storage.routing, next, authorization(agent));
    const hash = digest(next);
    // Saving is explicit human consent for this session and exact routing/authorization snapshot.
    const approvalToken = modelConsentToken(next, agent, view.storage.workspace);
    const record = { schemaVersion: 1, revision: view.storage.revision + 1, routing: next, hash, approvalToken,
      updatedAt: new Date().toISOString() };
    atomicJSON(view.storage.file, record);
    return { ...readModelPool(workspace, agent), saved: true, appliesTo: 'next-dispatch' };
  });
}
const authorization = agent => authorizedRoutes(agent);
