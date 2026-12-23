import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, requireThat, safePath } from '../lib/store.mjs';

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const groups = ['lead', 'design', 'engineering', 'qa', 'review', 'evaluator'];
const legacyPresets = Object.fromEntries(groups.map(group => [group, `fused-android-${group}-v0001`]));
function metadata(release) {
  const value = release?.files?.['release-metadata.json'];
  if (value === undefined) return { policyFile: 'execution-v0001.md', presetByGroup: legacyPresets };
  const parsed = JSON.parse(value);
  requireThat(parsed.schemaVersion === 1 && typeof parsed.policyFile === 'string' && parsed.presetByGroup && groups.every(group => parsed.presetByGroup[group] === legacyPresets[group]), 'BASELINE_METADATA', 'Unknown release capability preset binding');
  return parsed;
}
export function presetForRelease(group, release) {
  requireThat(groups.includes(group), 'BASELINE_GROUP', 'Unknown role group');
  return metadata(release).presetByGroup[group];
}
export function executionText(release) {
  const descriptor = metadata(release);
  const policy = release?.files?.[descriptor.policyFile];
  requireThat(typeof policy === 'string' && policy.trim(), 'BASELINE_POLICY', 'Pinned execution policy is missing');
  if (!descriptor.capabilityFile) return policy;
  const capabilities = release.files[descriptor.capabilityFile];
  requireThat(typeof capabilities === 'string' && capabilities.trim(), 'BASELINE_CAPABILITIES', 'Pinned capability index is missing');
  return `${policy}\n\n## 同包冻结工具能力索引\n\n${capabilities}`;
}
export function loadBaseline(version, { bundleRoot = root } = {}) {
  bundleRoot = fs.realpathSync(bundleRoot);
  const read = relative => fs.readFileSync(safePath(bundleRoot, relative, { allowRoot: false }), 'utf8');
  const registry = JSON.parse(read('roles/baselines.json'));
  requireThat(registry.schemaVersion === 1 && Array.isArray(registry.versions), 'BASELINE_MANIFEST', 'Unsupported baseline registry');
  version ??= registry.defaultVersion;
  const record = registry.versions.find(item => item.version === version);
  requireThat(record && registry.versions.filter(item => item.version === version).length === 1, 'BASELINE_VERSION', 'Unknown or duplicated method baseline');
  const body = read(record.path);
  requireThat(digest(body) === record.sha256, 'BASELINE_TAMPERED', 'Baseline manifest digest changed');
  const manifest = JSON.parse(body);
  requireThat(manifest.schemaVersion === 1 && manifest.version === version && Array.isArray(manifest.assets) && Array.isArray(manifest.roles), 'BASELINE_MANIFEST', 'Invalid method baseline manifest');
  const assets = new Map();
  for (const asset of manifest.assets) {
    requireThat(!assets.has(asset.path), 'BASELINE_MANIFEST', 'Duplicate immutable asset');
    const value = read(asset.path);
    requireThat(digest(value) === asset.sha256, 'BASELINE_TAMPERED', `Immutable baseline asset changed: ${asset.path}`);
    assets.set(asset.path, { sha256: asset.sha256, value });
  }
  requireThat(assets.has(manifest.catalogPath), 'BASELINE_MANIFEST', 'Unpinned catalog');
  const catalog = JSON.parse(assets.get(manifest.catalogPath).value);
  requireThat(catalog.schemaVersion === 1 && catalog.roles?.length === 39 && manifest.roles.length === catalog.roles.length, 'BASELINE_MANIFEST', 'Incomplete role manifest');
  const rolePackages = {};
  for (const role of catalog.roles) {
    requireThat(!Object.hasOwn(rolePackages, role.id) && groups.includes(role.group), 'BASELINE_MANIFEST', 'Invalid or duplicated catalog role');
    const entry = manifest.roles.find(item => item.roleId === role.id);
    requireThat(entry && manifest.roles.filter(item => item.roleId === role.id).length === 1 && Array.isArray(entry.files), 'BASELINE_MANIFEST', 'Missing or duplicated role package');
    const files = {};
    for (const item of entry.files) {
      requireThat(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(item.packagePath) && !['constructor', 'prototype', '__proto__'].includes(item.packagePath) && !Object.hasOwn(files, item.packagePath) && assets.get(item.path)?.sha256 === item.sha256, 'BASELINE_MANIFEST', 'Unpinned or unsafe package resource');
      files[item.packagePath] = assets.get(item.path).value;
    }
    requireThat(typeof files['SKILL.md'] === 'string' && entry.files.find(item => item.packagePath === 'SKILL.md')?.path === `skills/${role.skill}/SKILL.md`, 'BASELINE_MANIFEST', 'Role skill identity mismatch');
    const pack = { roleId: role.id, version, files, policyFile: manifest.policyFile, presetId: manifest.presetByGroup?.[role.group] };
    requireThat(pack.presetId === presetForRelease(role.group, pack) && typeof files[pack.policyFile] === 'string', 'BASELINE_METADATA', 'Manifest capability or policy mismatch');
    executionText(pack);
    rolePackages[role.id] = pack;
  }
  return { version, catalog, manifestHash: record.sha256, rolePackages };
}
