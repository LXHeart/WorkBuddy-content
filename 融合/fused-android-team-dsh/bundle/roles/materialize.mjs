import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest } from '../lib/store.mjs';

export const defaultBundleRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
export const groups = ['lead', 'design', 'engineering', 'qa', 'review', 'evaluator'];
export const baselineVersions = ['v0001', 'v0002', 'v0003'];
const json = value => JSON.stringify(value, null, 2) + '\n';
const bullets = values => values.map(value => `- ${value}`).join('\n');
const enumerate = values => values.map((value, index) => `${index + 1}. ${value}`).join('\n');
export function persistImmutable(root, relative, text) {
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep)) throw new Error('Manifest output escaped bundle');
  if (fs.existsSync(target)) {
    if (fs.readFileSync(target, 'utf8') !== text) throw new Error(`Refusing to overwrite immutable content: ${relative}`);
    return;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, text, { flag: 'wx' });
}
function updateBaselineRegistry(root, manifests) {
  const relative = 'roles/baselines.json', target = path.join(root, relative);
  const next = { schemaVersion: 1, defaultVersion: 'v0003', versions: manifests };
  if (fs.existsSync(target)) {
    const current = JSON.parse(fs.readFileSync(target, 'utf8'));
    if (current.schemaVersion !== 1 || !Array.isArray(current.versions)) throw new Error('Invalid baseline registry');
    for (const old of current.versions) {
      if (old.version === 'v0003') continue;
      const preserved = manifests.find(item => item.version === old.version);
      if (!preserved || JSON.stringify(preserved) !== JSON.stringify(old)) throw new Error(`Refusing to rewrite a frozen baseline entry: ${old.version}`);
    }
  }
  const content = json(next);
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) fs.writeFileSync(target, content);
}
export function renderSkill(role, version) {
  return [
    '---', `name: ${JSON.stringify(`fused-android-${role.id}-${version}`)}`,
    `description: ${JSON.stringify(role.description)}`, `user-invocable: ${role.id === 'lead'}`, '---', '',
    `# ${role.title}`, '', `固定角色：\`${role.id}\`；职责组：\`${role.group}\`；方法版本：\`${version}\`。`, '',
    '## 执行前', '',
    role.id === 'lead'
      ? '先读取当前 android_init schema，取得本 root 固定主控 release 的完整正文与哈希，再执行下述方法。'
      : '使用工作包逐字带入的完整固定 release 正文与哈希；不自行从包源目录重读。你是叶子成员，不得再委派，只向主控报告。', '',
    `共享约束见同包冻结[执行契约 ${version}](../../policy/execution-${version}.md)和[工具能力索引](../../policy/tool-capabilities-${version}.json)。源链接仅供审计；实际执行使用已带入的正文。调用前读取当前可见工具 description/schema，本文不定义参数或增加权限。`, '',
    '## 输入', '', bullets(role.inputs), '', '## 职责与方法', '', enumerate(role.method), '',
    '## 产物与交接', '', bullets(role.outputs), '', '## 边界', '', bullets(role.boundaries), ''
  ].join('\n');
}
export function materialize({ bundleRoot = defaultBundleRoot } = {}) {
  bundleRoot = path.resolve(bundleRoot);
  const read = relative => fs.readFileSync(path.join(bundleRoot, relative), 'utf8');
  const asset = relative => ({ path: relative, sha256: digest(read(relative)) });
  const manifests = [];
  for (const version of baselineVersions) {
    const source = JSON.parse(read(`roles/definitions-${version}.json`));
    if (source.version !== version || source.schemaVersion !== 1 || source.roles.length !== 39) throw new Error(`Invalid definitions: ${version}`);
    const ids = new Set();
    for (const role of source.roles) {
      if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(role.id) || ids.has(role.id) || !groups.includes(role.group)) throw new Error('Invalid role identity');
      ids.add(role.id);
      for (const key of ['inputs', 'method', 'outputs', 'boundaries']) if (!Array.isArray(role[key]) || !role[key].length || role[key].some(value => typeof value !== 'string' || !value.trim())) throw new Error(`Incomplete role field: ${role.id}.${key}`);
    }
    const catalogPath = version === 'v0001' ? 'roles/catalog.json' : `roles/catalog-${version}.json`;
    const policyPath = `policy/execution-${version}.md`;
    const roles = source.roles.map(role => ({ id: role.id, group: role.group, skill: `fused-android-${role.id}-${version}`, description: role.description }));
    if (version !== 'v0001') {
      persistImmutable(bundleRoot, catalogPath, json({ schemaVersion: 1, roles }));
      for (const role of source.roles) persistImmutable(bundleRoot, `skills/fused-android-${role.id}-${version}/SKILL.md`, renderSkill(role, version));
      const resources = [asset(policyPath), asset(`policy/tool-capabilities-${version}.json`), asset(`roles/release-metadata-${version}.json`)];
      persistImmutable(bundleRoot, `roles/skills-${version}.lock.json`, json({ schemaVersion: 1, version, catalog: asset(catalogPath), policy: asset(policyPath), skills: roles.map(role => ({ roleId: role.id, skill: role.skill, ...asset(`skills/${role.skill}/SKILL.md`), resources })) }));
    }
    const common = [{ packagePath: `execution-${version}.md`, ...asset(policyPath) }];
    if (version !== 'v0001') common.push(
      { packagePath: `tool-capabilities-${version}.json`, ...asset(`policy/tool-capabilities-${version}.json`) },
      { packagePath: 'release-metadata.json', ...asset(`roles/release-metadata-${version}.json`) }
    );
    const immutablePaths = new Set([`roles/definitions-${version}.json`, catalogPath, policyPath, `roles/skills-${version}.lock.json`, ...roles.map(role => `skills/${role.skill}/SKILL.md`), ...common.map(item => item.path)]);
    if (version === 'v0001') immutablePaths.add('policy/model-pool.json');
    const manifest = { schemaVersion: 1, version, catalogPath, policyFile: `execution-${version}.md`, presetByGroup: Object.fromEntries(groups.map(group => [group, `fused-android-${group}-v0001`])),
      assets: [...immutablePaths].sort().map(asset), roles: roles.map(role => ({ roleId: role.id, files: [{ packagePath: 'SKILL.md', ...asset(`skills/${role.skill}/SKILL.md`) }, ...common] })) };
    const manifestPath = `roles/baseline-${version}.manifest.json`;
    persistImmutable(bundleRoot, manifestPath, json(manifest));
    manifests.push({ version, ...asset(manifestPath) });
  }
  updateBaselineRegistry(bundleRoot, manifests);
  return { versions: manifests.map(item => item.version), rolesPerVersion: 39, immutable: true };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(materialize({ bundleRoot: process.argv[2] ?? defaultBundleRoot }), null, 2));
