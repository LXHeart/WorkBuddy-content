import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { digest } from '../lib/store.mjs';
import { loadBaseline, executionText, presetForRelease } from './baseline.mjs';
import { renderSkill } from './materialize.mjs';

export function validateBaselines(bundleRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)))) {
  const registry = JSON.parse(fs.readFileSync(path.join(bundleRoot, 'roles/baselines.json'), 'utf8'));
  const names = [], idsByVersion = [], result = [];
  let links = 0;
  for (const entry of registry.versions) {
    const baseline = loadBaseline(entry.version, { bundleRoot });
    const definitions = JSON.parse(fs.readFileSync(path.join(bundleRoot, `roles/definitions-${entry.version}.json`), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(path.join(bundleRoot, `roles/skills-${entry.version}.lock.json`), 'utf8'));
    assert.equal(lock.skills.length, 39); assert.equal(definitions.roles.length, 39);
    idsByVersion.push(baseline.catalog.roles.map(role => role.id).sort());
    for (const role of baseline.catalog.roles) {
      assert.equal(role.skill, `fused-android-${role.id}-${entry.version}`);
      names.push(role.skill);
      const pack = baseline.rolePackages[role.id], body = pack.files['SKILL.md'];
      const match = /^---\n([\s\S]*?)\n---\n/.exec(body); assert.ok(match);
      const fields = Object.fromEntries(match[1].split('\n').map(line => { const m = /^([a-z-]+): (.+)$/.exec(line); assert.ok(m); return [m[1], JSON.parse(m[2])]; }));
      assert.equal(match[1].split('\n').length, 3); assert.equal(fields.name, role.skill); assert.equal(fields.description, role.description); assert.equal(fields['user-invocable'], role.id === 'lead');
      for (const heading of ['执行前', '输入', '职责与方法', '产物与交接', '边界']) assert.ok(body.includes(`## ${heading}`));
      assert.equal(lock.skills.find(item => item.roleId === role.id)?.sha256, digest(body));
      for (const asset of [lock.catalog, lock.policy, ...lock.skills.find(item => item.roleId === role.id).resources]) assert.equal(digest(fs.readFileSync(path.join(bundleRoot, asset.path))), asset.sha256);
      if (entry.version !== 'v0001') assert.equal(body, renderSkill(definitions.roles.find(item => item.id === role.id), entry.version));
      assert.ok(executionText(pack)); assert.equal(presetForRelease(role.group, pack), `fused-android-${role.group}-v0001`);
      for (const ref of body.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
        if (/^(?:[a-z]+:|#)/i.test(ref[1])) continue;
        const target = path.resolve(bundleRoot, 'skills', role.skill, ref[1]);
        assert.ok(target.startsWith(bundleRoot + path.sep) && fs.existsSync(target), `Broken or escaping skill link: ${ref[1]}`); links++;
      }
    }
    result.push({ version: entry.version, roleCount: baseline.catalog.roles.length, manifestHash: baseline.manifestHash });
  }
  assert.ok(idsByVersion.every(ids => JSON.stringify(ids) === JSON.stringify(idsByVersion[0])));
  assert.deepEqual(fs.readdirSync(path.join(bundleRoot, 'skills')).sort(), names.sort());
  assert.equal(new Set(names).size, names.length);
  return { ok: true, baselines: result, skillCount: names.length, checkedLocalLinks: links, limitation: 'Static package integrity only; no Android GUI or behavior acceptance claim.' };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(validateBaselines(process.argv[2]), null, 2));
