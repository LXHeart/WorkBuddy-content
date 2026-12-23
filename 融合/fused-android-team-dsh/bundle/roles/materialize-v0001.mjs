import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Authoring utility only. It never replaces a changed immutable v0001 file.
const bundleRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const source = JSON.parse(fs.readFileSync(new URL('./definitions-v0001.json', import.meta.url), 'utf8'));
const groups = new Set(['lead', 'design', 'engineering', 'review', 'qa', 'evaluator']);
if (source.schemaVersion !== 1 || source.version !== 'v0001' || !Array.isArray(source.roles)) throw new Error('Invalid role definitions.');
const ids = new Set();
const skillNames = new Set();
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
function persist(relative, text) {
  const target = path.resolve(bundleRoot, relative);
  if (!target.startsWith(bundleRoot + path.sep) && target !== bundleRoot) throw new Error('Out of bundle scope.');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (fs.existsSync(target)) {
    if (fs.readFileSync(target, 'utf8') !== text) throw new Error(`Refusing to overwrite immutable content: ${relative}`);
    return;
  }
  fs.writeFileSync(target, text, { flag: 'wx' });
}
const enumerate = values => values.map((text, i) => `${i + 1}. ${text}`).join('\n');
const bullets = values => values.map(text => `- ${text}`).join('\n');
function toolsFor(role) {
  if (role.id === 'lead') return '主控先按当前 android_init schema 读取本 root 固定包，再使用 android_status、android_dispatch、android_evidence、android_evaluate 以及经固定门禁的 android_publish/android_rollback；不得让成员代行派发。';
  if (role.id === 'evaluator') return '仅用当前受限读取、android_evidence、android_propose 和适用的 android_report 契约读取登记窗口与提交评估/提案；没有发布权或任意 shell。';
  if (role.group === 'review') return '只读冻结材料，通过当前 android_report 契约写本席报告；没有业务源码写入、任意 shell 或派发权。';
  if (role.group === 'qa') return '用当前受限读取、android_check 的固定命令/用例和 android_report 契约执行/提交；仅写工作包授予的隔离 test/report 资产，业务源码只读。';
  return '用当前实际可见的受限读取/列目录/读图和写入/编辑工具在指定路径工作，工程检查仅用已批准的 android_check 固定目标，结果按 android_report 当前契约提交。';
}
const roles = source.roles.map(role => {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(role.id) || ids.has(role.id)) throw new Error(`Invalid or duplicate role: ${role.id}`);
  if (!groups.has(role.group)) throw new Error(`Invalid group: ${role.group}`);
  for (const key of ['inputs', 'method', 'outputs', 'boundaries']) if (!Array.isArray(role[key]) || role[key].length < 2) throw new Error(`Incomplete ${role.id}.${key}`);
  ids.add(role.id);
  const skill = `fused-android-${role.id}-v0001`;
  if (skillNames.has(skill)) throw new Error('Duplicate skill name.');
  skillNames.add(skill);
  return { id: role.id, group: role.group, skill, description: role.description };
});
const catalog = JSON.stringify({ schemaVersion: 1, roles }, null, 2) + '\n';
persist('roles/catalog.json', catalog);
const policyPath = 'policy/execution-v0001.md';
const policyText = fs.readFileSync(path.join(bundleRoot, policyPath), 'utf8');
const skills = [];
for (const [index, role] of source.roles.entries()) {
  const entry = roles[index];
  const paragraphs = [
    '---',
    `name: ${JSON.stringify(entry.skill)}`,
    `description: ${JSON.stringify(role.description)}`,
    `user-invocable: ${role.id === 'lead' ? 'true' : 'false'}`,
    '---', '',
    `# ${role.title}`, '',
    `固定角色：\`${role.id}\`；职责组：\`${role.group}\`；技能版本：\`v0001\`。本版本和已冻结引用资源不得原地改写。`, '',
    '## 执行前', '',
    role.id === 'lead' ? '先读取当前 android_init 的 description/schema，再用该工具读取本 root 固定主控 release 的完整 SKILL 与执行契约正文并核对哈希。恢复沿用本 root 既有 release，不依赖 filesystem skill 从源目录重读后静默换版；新 root 才能在安全点选择新版本。' : '本工作包只使用主控已冻结 release 逐字带入的完整 SKILL 与执行契约正文，视为已经加载；不自行从包源目录重读。正文或哈希缺失时向主控补齐，不能假定成员有包目录读取权限。', '',
    '执行前完整阅读该固定[执行契约 v0001](../../policy/execution-v0001.md)正文；此相对链接仅用于源包审计。核对任务/尝试、精确读写域、冻结 AC/输入/版本哈希、依赖、BUG 和资源。本文不授予工具权限。', '',
    role.id === 'lead' ? '你是唯一主控，按 hub-and-spoke 通过受控工具派发叶子工作包，自己不代签独立验收。' : '你是叶子成员，只向主控回报。不得再委派、扩展委派树或安排同级工作；发现第二独立目标/契约变化/新写域先报主控。', '',
    toolsFor(role),
    '调用前必须读取当前可见工具 description/schema；这里不定义参数。缺工具、输入或权限就报告缺口，不能猜 API、改 profile 或使用其他宿主命令代替。', '',
    '## 输入', '', bullets(role.inputs), '',
    '## 职责与方法', '', enumerate(role.method), '',
    '## 产物与交接', '', bullets(role.outputs), '',
    '将实际执行结果、产物路径/哈希、测试与原始证据引用、未完成/偏差、BUG/修复关联和资源交接按当前工具契约提交。清楚区分已执行、未执行与被阻塞；正常 stop 或一句自述不等于验收通过。', '',
    '## 边界', '', bullets(role.boundaries), '',
    role.id === 'lead' ? '范围外问题保留定位、影响与选项，涉及重要未授权取舍时交用户决定。沿用本 root 固定主控包及本 attempt 冻结资源；后续版本只在规定安全点供新 root/新 attempt 使用。' : '所有范围外问题保留定位和影响后交主控，不顺手修复。沿用本 attempt 冻结技能及引用资源；后续新版本只用于新 attempt。', ''
  ];
  const text = paragraphs.join('\n');
  const relative = `skills/${entry.skill}/SKILL.md`;
  persist(relative, text);
  skills.push({ roleId: entry.id, skill: entry.skill, path: relative, sha256: hash(text), resources: [{ path: policyPath, sha256: hash(policyText) }] });
}
const lock = { schemaVersion: 1, version: 'v0001', catalog: { path: 'roles/catalog.json', sha256: hash(catalog) }, policy: { path: policyPath, sha256: hash(policyText) }, skills };
persist('roles/skills-v0001.lock.json', JSON.stringify(lock, null, 2) + '\n');
console.log(JSON.stringify({ roleCount: roles.length, skillCount: skills.length, groups: roles.reduce((counts, role) => ({ ...counts, [role.group]: (counts[role.group] || 0) + 1 }), {}) }, null, 2));
