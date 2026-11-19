"""Codex packaging regressions; every write uses an isolated temporary root.

These checks exercise packaging and synchronization, not live agent registration
or the professional workflow implemented by the generated prompts.
"""

import copy
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib
import unittest

import team_package as package


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def write_files(root, files):
    for relative, data in files.items():
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)


def tree_state(root):
    """Include file timestamps and empty directories to detect rejected writes."""
    return {
        str(path.relative_to(root)): (path.read_bytes(), path.stat().st_mtime_ns)
        if path.is_file() else None
        for path in root.rglob('*')
    }


class CodexPackageChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.repo = self.root / 'repository with spaces'
        self.codex = self.root / 'Codex 用户 root'
        self.zcode = self.root / 'ZCode root'
        self.cc = self.root / 'Claude root'
        self.team = self.repo / '融合/fused-mp-req-team'
        self.tooling = self.repo / '融合/fused-mp-tooling'
        self.tooling.mkdir(parents=True)
        self.skill = Path('skills/fused-mp-req-team')
        self.member = Path('agents/fused-mp-req-analyst.toml')
        self.manifest = self.skill / 'package-manifest.json'
        self.snapshot = self.team / '移植codex'
        for folder in ['提示词设计稿', 'references', 'templates']:
            (self.team / folder).mkdir(parents=True)
        self.write_prompt('mp-req-lead', '# Lead\n[Rules](../references/runtime.md)\n')
        self.write_prompt('mp-req-analyst', '# Analyst\n[Rules](../references/runtime.md)\n')
        (self.team / 'references/runtime.md').write_text(
            '# Runtime\n[Record](../templates/record.md)\n', encoding='utf-8')
        (self.team / 'templates/record.md').write_text('# Record\n', encoding='utf-8')
        self.config = {'version': 'fixture-v1', 'teams': {'req': {
            'description': 'A fixture team', 'agents': {'mp-req-analyst': {
                'description': 'A fixture member', 'label': 'Analyst',
                'tools': 'Read, Write, Bash', 'zcode_frontmatter': {
                    'model': 'fixture/provider', 'thoughtLevel': 'high',
                    'color': 'yellow', 'injectAgentsMd': True}}}}}}

    def write_prompt(self, name, body):
        path = self.team / '提示词设计稿' / (name + '.md')
        path.write_text(f'---\nname: {name}\ndescription: fixture\n---\n' + body,
                        encoding='utf-8')

    def test_scripts_are_byte_exact_closed_and_fingerprinted_on_all_hosts(self):
        scripts = self.team / 'scripts'; scripts.mkdir()
        source = scripts / 'helper.py'
        content = b'# ZCode [literal](../not-a-reference)\r\nprint("ZCode")\r\n'
        source.write_bytes(content)
        (self.team / 'references/runtime.md').write_text('[Helper](../scripts/helper.py)\n')
        self.config['teams']['req']['self_contained_runtime'] = True
        for builder, root in [(package.build_artifacts, self.zcode),
                              (package.build_codex_artifacts, self.codex),
                              (package.build_cc_artifacts, self.cc)]:
            with self.subTest(builder=builder.__name__):
                artifacts, manifests = builder(self.repo, root, self.config)
                rel = self.skill / 'scripts/helper.py'
                self.assertEqual(artifacts['req'][rel], content)
                self.assertIn({'path': str(rel), 'sha256': sha256(content)}, manifests['req']['files'])
                self.assertIn({'path': 'scripts/helper.py', 'sha256': sha256(content)}, manifests['req']['source_files'])
                source.write_bytes(content + b'# changed\n')
                changed, _ = builder(self.repo, root, self.config)
                self.assertNotEqual(artifacts['req'][rel], changed['req'][rel])
                source.write_bytes(content)

    def render(self):
        return package.build_codex_artifacts(self.repo, self.codex, self.config)

    def sync(self, artifacts, apply=True):
        return package.synchronize(self.repo, self.codex, artifacts, apply,
                                   snapshot_dirname='移植codex', require_existing=False)

    def cli(self, *args):
        path = self.tooling / 'package-config.json'
        data = json.dumps(self.config, ensure_ascii=False).encode()
        if not path.exists() or path.read_bytes() != data:
            path.write_bytes(data)
        result = subprocess.run([
            sys.executable, '-B', str(Path(package.__file__).resolve()),
            '--repo', str(self.repo), '--zcode-root', str(self.zcode),
            '--cc-root', str(self.cc), '--codex-root', str(self.codex), *args,
        ], capture_output=True, text=True)
        self.assertIn(result.returncode, (0, 1), result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(result.returncode, 0 if report['ok'] else 1, report)
        return report

    def seed_all(self):
        output, _ = package.build_artifacts(self.repo, self.zcode, self.config)
        self.assertEqual(package.synchronize(self.repo, self.zcode, output, True,
                                            require_existing=False)[0], [])
        report = self.cli('--target', 'all', '--apply')
        self.assertTrue(report['ok'], report['errors'])

    def seed_legacy(self, schema=None):
        """Reproduce legacy metadata: .md names/stale hashes, actual TOML files.

        This fixture is handwritten independently of the renderer under test.
        Legacy acceptance must compare the installation to its snapshot, not
        trust the known-invalid legacy output names or hashes.
        """
        files = {
            self.member: b'name = "fused-mp-req-analyst"\ndescription = "legacy"\n'
                         b'developer_instructions = "legacy instructions"\n',
            self.skill / 'SKILL.md': b'# Legacy lead\n',
            self.skill / 'references/runtime.md': b'# Legacy runtime\n',
            self.skill / 'templates/record.md': b'# Legacy record\n',
        }
        manifest = {
            'target': 'codex-user', 'version': 'legacy-v0',
            'team': 'fused-mp-req-team', 'runtime_verified': False,
            'files': [{'path': str(path.with_suffix('.md') if path == self.member else path),
                       'sha256': '0' * 64} for path in files],
        }
        if schema is not None:
            manifest['schema'] = schema
        files[self.manifest] = (json.dumps(manifest) + '\n').encode()
        write_files(self.codex, files)
        write_files(self.snapshot, files)
        return files

    def test_tc_codex_001_first_install_relocated_and_idempotent(self):
        """TC-CODEX-001: explicit empty root installs, snapshots and rechecks."""
        output, _ = self.render()
        self.assertEqual(output, self.render()[0])
        errors, changed, count = package.process_target(
            self.repo, self.codex, self.config, 'codex', True)
        self.assertEqual(errors, [])
        self.assertTrue(changed)
        self.assertGreater(count, 0)
        for relative, data in output['req'].items():
            self.assertEqual((self.codex / relative).read_bytes(), data)
            self.assertEqual((self.snapshot / relative).read_bytes(), data)
        lead = (self.codex / self.skill / 'SKILL.md').read_text()
        self.assertIn(str(self.codex / self.skill / 'references/runtime.md'), lead)
        member = tomllib.loads((self.codex / self.member).read_text())
        self.assertIn('agent_type', lead)
        self.assertIn('`' + member['name'] + '`', lead)
        self.assertNotIn('subagent_type', lead)
        before = tree_state(self.root)
        self.assertEqual(package.process_target(
            self.repo, self.codex, self.config, 'codex', True), ([], [], count))
        self.assertEqual(before, tree_state(self.root))
        self.assertFalse(self.zcode.exists())
        self.assertFalse(self.cc.exists())

    def test_tc_codex_002_toml_special_strings_round_trip_without_host_fields(self):
        """TC-CODEX-002: parse actual TOML and recover arbitrary prompt text."""
        special = '引号 """ 与单引号 \'\'\'；反斜杠 \\；制表\t；退格\b；换页\f；emoji 🧪\n下一行\n'
        self.write_prompt('mp-req-analyst', special)
        self.config['teams']['req']['agents']['mp-req-analyst']['description'] = special
        rendered = self.render()[0]['req']
        self.assertIn(self.member, rendered)
        self.assertNotIn(self.member.with_suffix('.md'), rendered)
        member = tomllib.loads(rendered[self.member].decode())
        self.assertEqual(set(member), {'name', 'description', 'developer_instructions'})
        self.assertEqual(member['name'], 'fused-mp-req-analyst')
        self.assertEqual(member['description'], special)
        self.assertTrue(member['developer_instructions'].endswith(special), member)

    def test_codex_host_mapping_after_fenced_dispatch_brief_preserves_paths(self):
        """A fenced brief must not swallow the subsequent host adaptation."""
        source = self.team / 'references/ZCode-notes.md'
        source.write_text('# Host notes\n')
        self.write_prompt('mp-req-lead',
                          '# Lead\n```text\n包根 / context / input\n```\n'
                          '成员/资源\nZCode 主理人\n[ZCode notes](../references/ZCode-notes.md)\n'
                          '`/archive/ZCode/input.md`\n')
        rendered = self.render()[0]['req'][self.skill / 'SKILL.md'].decode()
        self.assertIn('Codex 主理人', rendered)
        self.assertIn('## Codex 适配与真实能力', rendered)
        self.assertNotIn('## ZCode 适配与真实能力', rendered)
        self.assertIn('[Codex notes](', rendered)
        self.assertIn(str(self.codex / self.skill / 'references/ZCode-notes.md'), rendered)
        self.assertIn('`/archive/ZCode/input.md`', rendered)

    def test_tc_codex_003_manifest_records_final_bytes_and_real_sources(self):
        """TC-CODEX-003: independent SHA256 checks include appended runtime."""
        (self.tooling / 'appendix.md').write_text(
            '# Host addition\n[Record](../fused-mp-req-team/templates/record.md)\n'
            '[Member](../fused-mp-req-team/提示词设计稿/mp-req-analyst.md)\n')
        (self.tooling / 'shared.md').write_text('# Shared reference\n')
        self.config['codex_runtime_appendix'] = 'appendix.md'
        self.config['shared_references'] = ['shared.md']
        output, manifests = self.render()
        files, manifest = output['req'], manifests['req']
        self.assertEqual(json.loads(files[self.manifest]), manifest)
        self.assertEqual(manifest['schema'], 2)
        self.assertEqual(manifest['target'], 'codex-user')
        self.assertFalse(manifest['runtime_verified'])
        self.assertEqual(manifest['install_root'], str(self.codex))
        actual_files = {str(path): sha256(data) for path, data in files.items()
                        if path != self.manifest}
        self.assertEqual({item['path']: item['sha256'] for item in manifest['files']},
                         actual_files)
        expected_sources = [*self.team.glob('提示词设计稿/*.md'),
                            self.team / 'references/runtime.md',
                            self.team / 'templates/record.md',
                            self.tooling / 'shared.md', self.tooling / 'appendix.md']
        source_files = {(self.team / item['path']).resolve(): item['sha256']
                        for item in manifest['source_files']}
        self.assertEqual(source_files, {p: sha256(p.read_bytes()) for p in expected_sources})
        runtime = files[self.skill / 'references/runtime.md'].decode()
        self.assertIn('# Host addition', runtime)
        self.assertIn(str(self.codex / self.skill / 'templates/record.md'), runtime)
        self.assertIn(str(self.codex / self.member), runtime)

    def test_team_codex_appendix_overrides_shared_without_changing_other_team(self):
        (self.tooling / 'shared-appendix.md').write_text('# Shared host rules\n')
        (self.tooling / 'team-appendix.md').write_text('# Team host rules\n')
        self.config['codex_runtime_appendix'] = 'shared-appendix.md'
        self.config['teams']['req']['codex_runtime_appendix'] = 'team-appendix.md'
        other = self.repo / '融合/fused-mp-dev-team'
        shutil.copytree(self.team, other)
        lead = other / '提示词设计稿/mp-req-lead.md'
        lead.rename(other / '提示词设计稿/mp-dev-lead.md')
        self.config['teams']['dev'] = copy.deepcopy(self.config['teams']['req'])
        del self.config['teams']['dev']['codex_runtime_appendix']
        output, manifests = self.render()
        req_runtime = output['req'][self.skill / 'references/runtime.md'].decode()
        dev_runtime = output['dev'][Path('skills/fused-mp-dev-team/references/runtime.md')].decode()
        self.assertIn('# Team host rules', req_runtime)
        self.assertNotIn('# Shared host rules', req_runtime)
        self.assertIn('# Shared host rules', dev_runtime)
        self.assertNotIn('# Team host rules', dev_runtime)
        req_sources = {Path(x['path']).name for x in manifests['req']['source_files']}
        self.assertIn('team-appendix.md', req_sources)
        self.assertNotIn('shared-appendix.md', req_sources)

    def test_tc_codex_004_matching_legacy_install_adopts_and_backs_up(self):
        """TC-CODEX-004: absent schema and schema 1 are adoptable if identical."""
        for schema in [None, 1]:
            with self.subTest(schema=schema):
                old = self.seed_legacy(schema)
                errors, changed = self.sync(self.render()[0])
                self.assertEqual(errors, [])
                self.assertTrue(changed)
                self.assertEqual(json.loads((self.codex / self.manifest).read_bytes())['schema'], 2)
                backups = list((self.team / 'history/snapshots').rglob(self.member.name))
                self.assertTrue(any(p.read_bytes() == old[self.member] for p in backups))
                self.assertEqual(self.sync(self.render()[0], False), ([], []))

    def test_tc_codex_005_legacy_differences_and_missing_pairs_reject_zero_writes(self):
        """TC-CODEX-005: manifests, TOML, old-only files all need matching pairs."""
        cases = [('edit-install', self.member), ('edit-snapshot', self.member),
                 ('edit-install', self.manifest), ('edit-snapshot', self.manifest),
                 ('missing-install', self.member), ('missing-snapshot', self.member),
                 ('missing-install', self.manifest), ('missing-snapshot', self.manifest),
                 ('missing-both', self.member), ('missing-both', self.manifest)]
        for operation, relative in cases:
            with self.subTest(operation=operation, path=relative):
                self.seed_legacy()
                if operation.startswith('edit'):
                    base = self.codex if operation.endswith('install') else self.snapshot
                    path = base / relative
                    # A JSON whitespace change is valid, but not byte-identical.
                    path.write_bytes(path.read_bytes() + b'\n')
                else:
                    roots = [self.codex, self.snapshot] if operation == 'missing-both' else [
                        self.codex if operation.endswith('install') else self.snapshot]
                    for root in roots:
                        (root / relative).unlink()
                output, _ = self.render()
                before = tree_state(self.root)
                errors, _ = self.sync(output)
                self.assertTrue(errors)
                self.assertEqual(before, tree_state(self.root), errors)

    def test_tc_codex_006_legacy_old_only_file_is_compared(self):
        """TC-CODEX-006: a legacy tracked file removed from output cannot hide drift."""
        self.seed_legacy()
        relative = self.skill / 'references/retired.md'
        write_files(self.codex, {relative: b'local change\n'})
        write_files(self.snapshot, {relative: b'old retained content\n'})
        old = json.loads((self.codex / self.manifest).read_bytes())
        old['files'].append({'path': str(relative), 'sha256': '0' * 64})
        for root in [self.codex, self.snapshot]:
            (root / self.manifest).write_text(json.dumps(old))
        before = tree_state(self.root)
        errors, _ = self.sync(self.render()[0])
        self.assertTrue(errors)
        self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_007_managed_toml_edit_or_deletion_blocks_all_writes(self):
        """TC-CODEX-007: both local edits and deletions remain protected."""
        for operation in ['edit', 'delete']:
            with self.subTest(operation=operation):
                output, _ = self.render()
                write_files(self.codex, output['req'])
                write_files(self.snapshot, output['req'])
                path = self.codex / self.member
                if operation == 'edit':
                    path.write_bytes(path.read_bytes() + b'\n# local preference\n')
                else:
                    path.unlink()
                (self.team / 'templates/record.md').write_text('# Changed source\n')
                revised, _ = self.render()
                before = tree_state(self.root)
                errors, _ = self.sync(revised)
                self.assertTrue(errors)
                self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_008_new_member_collision_is_not_overwritten(self):
        """TC-CODEX-008: an untracked local TOML cannot be claimed silently."""
        self.assertEqual(self.sync(self.render()[0])[0], [])
        self.write_prompt('mp-req-reviewer', '# Reviewer\n')
        self.config['teams']['req']['agents']['mp-req-reviewer'] = {
            'description': 'Reviewer', 'label': 'Reviewer', 'tools': 'Read'}
        local = Path('agents/fused-mp-req-reviewer.toml')
        write_files(self.codex, {local: b'name = "unrelated-local-agent"\n'})
        before = tree_state(self.root)
        errors, _ = self.sync(self.render()[0])
        self.assertTrue(errors)
        self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_009_cli_codex_target_preserves_other_hosts(self):
        """TC-CODEX-009: explicit Codex selection writes no other host/snapshot."""
        self.seed_all()
        other_roots = [self.zcode, self.cc, self.team / '移植zcode', self.team / '移植claude']
        before = [tree_state(root) for root in other_roots]
        (self.team / 'templates/record.md').write_text('# Codex only update\n')
        report = self.cli('--target', 'codex', '--apply')
        self.assertTrue(report['ok'], report['errors'])
        self.assertTrue(report['codex_changed_files'])
        self.assertGreater(report['codex_installed_local_links'], 0)
        self.assertEqual(report['changed_files'], [])
        self.assertEqual(report['cc_changed_files'], [])
        self.assertEqual(before, [tree_state(root) for root in other_roots])
        self.assertEqual((self.codex / self.skill / 'templates/record.md').read_text(),
                         '# Codex only update\n')

    def test_tc_codex_010_all_host_failures_do_not_skip_other_hosts(self):
        """TC-CODEX-010: each drifted host fails while the other two update."""
        self.seed_all()
        hosts = [('zcode', self.zcode, Path('agents/fused-mp-req-analyst.md'), 'changed_files'),
                 ('cc', self.cc, self.skill / 'agents/fused-mp-req-analyst.md', 'cc_changed_files'),
                 ('codex', self.codex, self.member, 'codex_changed_files')]
        for target, root, member, changed_key in hosts:
            with self.subTest(target=target):
                path = root / member
                clean = path.read_bytes()
                path.write_bytes(clean + b'\n# unreconciled local edit\n')
                (self.team / 'templates/record.md').write_text(f'# Update during {target} failure\n')
                report = self.cli('--target', 'all', '--apply')
                self.assertFalse(report['ok'])
                self.assertTrue(any(str(path) in error for error in report['errors']), report)
                self.assertEqual(report[changed_key], [])
                self.assertEqual(path.read_bytes(), clean + b'\n# unreconciled local edit\n')
                for other_target, other_root, _, other_key in hosts:
                    if other_target != target:
                        self.assertTrue(report[other_key], report)
                        self.assertEqual((other_root / self.skill / 'templates/record.md').read_text(),
                                         f'# Update during {target} failure\n')
                path.write_bytes(clean)
                self.assertTrue(self.cli('--target', 'all', '--apply')['ok'])

    def test_tc_codex_011_source_scan_excludes_stale_codex_snapshot_links(self):
        """TC-CODEX-011: stale archival links cannot block a fresh Codex install."""
        stale = self.snapshot / 'notes.md'
        stale.parent.mkdir(parents=True)
        stale.write_text('[Old machine](missing-on-this-machine.md)\n')
        self.assertNotIn(stale, package.current_sources(self.team))
        report = self.cli('--target', 'codex', '--apply')
        self.assertTrue(report['ok'], report['errors'])
        self.assertTrue((self.codex / self.member).is_file())
        self.assertEqual(stale.read_text(), '[Old machine](missing-on-this-machine.md)\n')

    def test_tc_codex_012_shared_source_error_blocks_three_hosts_zero_writes(self):
        """TC-CODEX-012: shared source validation remains before all writes."""
        self.seed_all()
        (self.team / 'references/runtime.md').write_text('[Broken](missing.md)\n')
        before = tree_state(self.root)
        report = self.cli('--target', 'all', '--apply')
        self.assertFalse(report['ok'])
        self.assertTrue(any('broken link:' in error for error in report['errors']))
        for key in ['changed_files', 'cc_changed_files', 'codex_changed_files']:
            self.assertEqual(report[key], [])
        self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_013_member_only_external_reference_blocks_closed_team(self):
        """TC-CODEX-013: TOML members, including unlinked ones, are entrypoints."""
        self.config['teams']['req']['self_contained_runtime'] = True
        external = self.root / 'existing external.md'
        external.write_text('# External dependency\n')
        self.write_prompt('mp-req-analyst', f'# Analyst\n[External](<{external}>)\n')
        with self.assertRaisesRegex(ValueError, 'outside generated team'):
            self.render()

    def test_tc_codex_016_codex_build_failure_still_updates_other_hosts(self):
        """TC-CODEX-016: a Codex appendix error does not stop ZCode/Claude."""
        self.seed_all()
        (self.team / 'templates/record.md').write_text('# Update despite Codex build failure\n')
        self.config['codex_runtime_appendix'] = 'missing-codex-appendix.md'
        codex_before = tree_state(self.codex)
        snapshot_before = tree_state(self.snapshot)
        report = self.cli('--target', 'all', '--apply')
        self.assertFalse(report['ok'])
        self.assertTrue(any(error.startswith('codex build:') for error in report['errors']))
        self.assertEqual(report['codex_changed_files'], [])
        for root, key in [(self.zcode, 'changed_files'), (self.cc, 'cc_changed_files')]:
            self.assertTrue(report[key])
            self.assertEqual((root / self.skill / 'templates/record.md').read_text(),
                             '# Update despite Codex build failure\n')
        self.assertEqual(codex_before, tree_state(self.codex))
        self.assertEqual(snapshot_before, tree_state(self.snapshot))

    def test_tc_codex_017_read_only_all_reports_three_targets_without_writes(self):
        """TC-CODEX-017: read-only mode reports all three sets of differences."""
        self.seed_all()
        (self.team / 'templates/record.md').write_text('# Planned update\n')
        before = tree_state(self.root)
        report = self.cli('--target', 'all')
        self.assertFalse(report['ok'])
        for prefix, key in [('out of sync:', 'changed_files'),
                            ('cc out of sync:', 'cc_changed_files'),
                            ('codex out of sync:', 'codex_changed_files')]:
            self.assertTrue(any(error.startswith(prefix) for error in report['errors']), report)
            self.assertEqual(report[key], [])
        self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_018_one_team_drift_blocks_writes_for_all_selected_teams(self):
        """TC-CODEX-018: preflight every selected team before any Codex write."""
        dev = self.repo / '融合/fused-mp-dev-team'
        for folder in ['提示词设计稿', 'references', 'templates']:
            (dev / folder).mkdir(parents=True)
        for role in ['lead', 'architect']:
            (dev / '提示词设计稿' / f'mp-dev-{role}.md').write_text(
                f'---\nname: mp-dev-{role}\ndescription: fixture\n---\n'
                '# Development fixture\n[Runtime](../references/runtime.md)\n')
        (dev / 'references/runtime.md').write_text('[Record](../templates/record.md)\n')
        (dev / 'templates/record.md').write_text('# Development record\n')
        self.config['teams']['dev'] = {'description': 'Development fixture', 'agents': {
            'mp-dev-architect': {'description': 'Architect', 'label': 'Architect', 'tools': 'Read'}}}
        self.assertEqual(self.sync(self.render()[0])[0], [])
        member = self.codex / 'agents/fused-mp-dev-architect.toml'
        member.write_bytes(member.read_bytes() + b'\n# unreconciled development edit\n')
        for team in [self.team, dev]:
            (team / 'templates/record.md').write_text('# New record for both teams\n')
        before = tree_state(self.root)
        errors, changed, _ = package.process_target(
            self.repo, self.codex, self.config, 'codex', True)
        self.assertTrue(errors)
        self.assertTrue(any(str(member) in error for error in errors), errors)
        self.assertEqual(changed, [])
        self.assertEqual(before, tree_state(self.root))

    def test_tc_codex_019_malformed_other_host_manifests_do_not_abort_all(self):
        """TC-CODEX-019: valid JSON with invalid manifest structure stays local."""
        self.seed_all()
        hosts = [('zcode', self.zcode, '移植zcode', 'changed_files'),
                 ('cc', self.cc, '移植claude', 'cc_changed_files'),
                 ('codex', self.codex, '移植codex', 'codex_changed_files')]
        cases = [
            ('missing-files', {}),
            ('root-list', []),
            ('files-object', {'files': {}}),
            ('entry-not-object', {'files': [None]}),
            ('missing-path', {'files': [{'sha256': '0' * 64}]}),
            ('missing-hash', {'files': [{'path': str(self.skill / 'SKILL.md')}]}),
            ('invalid-path-type', {'files': [{'path': [], 'sha256': '0' * 64}]}),
            ('invalid-hash-type', {'files': [{'path': str(self.skill / 'SKILL.md'),
                                            'sha256': None}]}),
        ]
        for target, root, snapshot_dir, changed_key in hosts[:2]:
            for case, malformed in cases:
                with self.subTest(target=target, manifest=case):
                    manifest = root / self.manifest
                    original = manifest.read_bytes()
                    manifest.write_text(json.dumps(malformed))
                    expected = f'# Update despite {target} manifest {case}\n'
                    (self.team / 'templates/record.md').write_text(expected)
                    host_before = tree_state(root)
                    snapshot_before = tree_state(self.team / snapshot_dir)
                    report = self.cli('--target', 'all', '--apply')
                    self.assertFalse(report['ok'])
                    self.assertTrue(any(error.startswith(target + ' sync/check:')
                                        and str(manifest) in error
                                        for error in report['errors']), report)
                    self.assertEqual(report[changed_key], [])
                    self.assertEqual(host_before, tree_state(root))
                    self.assertEqual(snapshot_before, tree_state(self.team / snapshot_dir))
                    for other, other_root, other_snapshot, other_key in hosts:
                        if other != target:
                            self.assertTrue(report[other_key], report)
                            for destination in [other_root, self.team / other_snapshot]:
                                self.assertEqual(
                                    (destination / self.skill / 'templates/record.md').read_text(),
                                    expected)
                    manifest.write_bytes(original)
                    recovered = self.cli('--target', 'all', '--apply')
                    self.assertTrue(recovered['ok'], recovered['errors'])

    def test_tc_codex_020_stale_codex_skill_does_not_block_zcode_sync(self):
        """TC-CODEX-020: obsolete Codex machine paths cannot block another host."""
        artifacts, _ = package.build_artifacts(self.repo, self.zcode, self.config)
        self.assertEqual(package.synchronize(self.repo, self.zcode, artifacts, True,
                                            require_existing=False)[0], [])
        stale = self.snapshot / self.skill / 'SKILL.md'
        stale.parent.mkdir(parents=True)
        obsolete = self.root / 'retired machine/Users/old/.codex/skills/missing/runtime.md'
        self.assertFalse(obsolete.exists())
        stale.write_text(f'# Old Codex snapshot\n[Runtime](<{obsolete}>)\n')
        self.assertNotIn(stale, package.current_sources(self.team))
        before = tree_state(self.snapshot)
        (self.team / 'templates/record.md').write_text('# ZCode update\n')
        report = self.cli('--target', 'zcode', '--apply')
        self.assertTrue(report['ok'], report['errors'])
        self.assertTrue(report['changed_files'])
        self.assertEqual(report['cc_changed_files'], [])
        self.assertEqual(report['codex_changed_files'], [])
        self.assertEqual((self.zcode / self.skill / 'templates/record.md').read_text(),
                         '# ZCode update\n')
        self.assertEqual(before, tree_state(self.snapshot))
        self.assertFalse(self.codex.exists())
        self.assertFalse(self.cc.exists())

    def test_tc_codex_021_new_install_root_with_old_snapshot_installs_and_backs_up(self):
        """TC-CODEX-021: an archived package does not make an empty host managed."""
        legacy = self.seed_legacy()
        shutil.rmtree(self.codex)
        self.codex = self.root / 'new empty Codex root'
        self.assertFalse(self.codex.exists())
        output, _ = self.render()
        errors, changed = self.sync(output)
        self.assertEqual(errors, [])
        self.assertTrue(changed)
        for relative, data in output['req'].items():
            self.assertEqual((self.codex / relative).read_bytes(), data)
            self.assertEqual((self.snapshot / relative).read_bytes(), data)
        manifest = json.loads((self.codex / self.manifest).read_bytes())
        self.assertEqual(manifest['schema'], 2)
        self.assertEqual(manifest['install_root'], str(self.codex))
        for relative, data in legacy.items():
            backups = (self.team / 'history/snapshots').glob('*/snapshot/' + str(relative))
            self.assertTrue(any(path.read_bytes() == data for path in backups), relative)
        self.assertEqual(self.sync(output, False), ([], []))


class RealCodexPackageChecks(unittest.TestCase):
    def test_tc_codex_014_real_packages_have_exact_hashes_and_source_provenance(self):
        """TC-CODEX-014: render real source without modifying source or installs."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve() / 'relocated Codex'
            config = json.loads((package.HERE / 'package-config.json').read_bytes())
            artifacts, manifests = package.build_codex_artifacts(package.REPO, root, config)
            self.assertEqual(set(artifacts), {'req', 'dev', 'test'})
            for kind, rendered in artifacts.items():
                with self.subTest(team=kind):
                    slug = f'fused-mp-{kind}-team'
                    team = package.REPO / '融合' / slug
                    manifest = manifests[kind]
                    manifest_path = Path('skills') / slug / 'package-manifest.json'
                    self.assertEqual(manifest['schema'], 2)
                    self.assertEqual(manifest['target'], 'codex-user')
                    self.assertEqual(json.loads(rendered[manifest_path]), manifest)
                    self.assertEqual(
                        {item['path']: item['sha256'] for item in manifest['files']},
                        {str(path): sha256(data) for path, data in rendered.items()
                         if path != manifest_path})
                    for item in manifest['source_files']:
                        source = (team / item['path']).resolve()
                        self.assertTrue(source.is_file(), source)
                        self.assertEqual(item['sha256'], sha256(source.read_bytes()), source)
                    expected_agents = {'fused-' + name for name in config['teams'][kind]['agents']}
                    actual_agents = set()
                    for relative, data in rendered.items():
                        if relative.suffix == '.toml':
                            parsed = tomllib.loads(data.decode())
                            actual_agents.add(parsed['name'])
                            self.assertEqual(relative, Path('agents') / (parsed['name'] + '.toml'))
                            self.assertEqual(set(parsed), {'name', 'description', 'developer_instructions'})
                    self.assertEqual(actual_agents, expected_agents)
            paths = {item['path'] for item in manifests['test']['source_files']}
            self.assertIn('../fused-mp-tooling/test-zcode-adapter.md', paths)
            self.assertNotIn('../fused-mp-tooling/test-codex-adapter.md', paths)

    def test_tc_codex_015_real_test_team_runtime_closes_with_toml_members(self):
        """TC-CODEX-015: traverse generated lead plus all five parsed members."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve() / 'isolated Codex'
            config = json.loads((package.HERE / 'package-config.json').read_bytes())
            config['teams'] = {'test': copy.deepcopy(config['teams']['test'])}
            artifacts, _ = package.build_codex_artifacts(package.REPO, root, config)
            rendered = artifacts['test']
            write_files(root, rendered)
            members = {path for path in rendered if path.suffix == '.toml'}
            self.assertEqual(len(members), 5)
            self.assertIn(Path('agents/fused-mp-test-visual-judge.toml'), members)
            errors, seen = package.check_runtime_closure(rendered, root, 'fused-mp-test-team')
            self.assertEqual(errors, [])
            self.assertTrue({root / path for path in members}.issubset(seen))
            self.assertTrue(all(path.is_relative_to(root) for path in seen))
            self.assertEqual(package.check_links(seen)[0], [])
            for filename in ['visual.md', 'wechatide.md', 'test-design.md']:
                self.assertIn(root / 'skills/fused-mp-test-team/references' / filename, seen)
            for relative in members:
                parsed = tomllib.loads(rendered[relative].decode())
                self.assertNotIn('/Users/LXH/.zcode/', parsed['developer_instructions'])
                self.assertNotIn('/Users/LXH/.agents/', parsed['developer_instructions'])


if __name__ == '__main__':
    unittest.main()
