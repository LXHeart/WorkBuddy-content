import copy
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest
import check_handoff as gate
import team_package as package


class HandoffChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        (self.root / 'raw.txt').write_text('fixture evidence, not a business test')
        self.base = {'source': 'source1', 'build': 'build1', 'environment': 'fixture'}
        self.record = {
            'schema': 1, 'generated_at': '2026-10-31T12:00:00+08:00',
            'scope': 'full', 'completion': 'complete', 'baseline': self.base,
            'required_ids': ['AC-1'], 'checks': [{
                'id': 'AC-1', 'status': 'PASS', 'method': 'manual', 'executor': 'fixture',
                'assertion_ref': 'fixture AC-1', 'executed_at': '2026-10-31T11:00:00+08:00',
                'observed_baseline': dict(self.base), 'applicable': True,
                'origin': 'executed', 'independent_required': True, 'evidence': ['raw.txt']}],
            'attempts': [], 'writes': []}

    def tearDown(self): self.tmp.cleanup()
    def errors(self): return gate.validate(self.record, self.root)

    def test_valid_complete(self): self.assertEqual(self.errors(), [])

    def test_required_not_run_blocks_complete(self):
        for status in ['NOT-RUN', 'BLOCKED', 'FAIL']:
            with self.subTest(status=status):
                self.record['checks'][0]['status'] = status
                self.assertTrue(any('blocks completion' in e for e in self.errors()))

    def test_evidence_missing(self):
        (self.root / 'raw.txt').unlink()
        self.assertTrue(any('file missing' in e for e in self.errors()))

    def test_duplicate_attempt(self):
        self.record['attempts'] = [{'bug': 'B1', 'id': 'A1'}] * 2
        self.assertTrue(any('duplicate counted' in e for e in self.errors()))

    def test_old_build_invalid_without_review(self):
        self.record['checks'][0]['observed_baseline']['build'] = 'old'
        self.assertTrue(any('baseline differs' in e for e in self.errors()))

    def test_independent_cannot_be_adopted(self):
        self.record['checks'][0]['origin'] = 'adopted'
        self.assertTrue(any('cannot use adopted' in e for e in self.errors()))

    def test_low_risk_adoption_with_applicability(self):
        c = self.record['checks'][0]
        c['origin'] = 'adopted'; c['independent_required'] = False
        c['observed_baseline']['source'] = 'older-source'
        c['applicability_basis'] = 'fixture: reviewed change affects only unrelated text'
        self.assertEqual(self.errors(), [])

    def test_limited_completion_rejected(self):
        self.record['scope'] = 'limited'
        self.assertTrue(any('Limited task' in e for e in self.errors()))
        self.record['completion'] = 'partial'
        self.assertEqual(self.errors(), [])

    def test_missing_required_check(self):
        self.record['required_ids'].append('AC-2')
        self.assertTrue(any('required check missing' in e for e in self.errors()))

    def test_overlapping_write_paths(self):
        self.record['writes'] = [{'owner': 'one', 'path': 'src'}, {'owner': 'two', 'path': 'src/index.ts'}]
        self.assertTrue(any('Overlapping' in e for e in self.errors()))
        self.record['writes'][1]['owner'] = 'one'
        self.assertEqual(self.errors(), [])

    def test_contract_mismatch(self):
        self.record.update(expected_contract='v2', actual_contract='v1')
        self.assertIn('Contract version mismatch', self.errors())

    def test_na_requires_basis(self):
        self.record['checks'][0]['status'] = 'N/A'
        self.assertTrue(any('N/A requires' in e for e in self.errors()))

    def test_unknown_and_naive_time_rejected(self):
        self.record['checks'][0]['executed_at'] = '2026-10-31T11:00:00'
        self.record['checks'][0]['applicable'] = 'unknown'
        self.assertGreaterEqual(len(self.errors()), 2)

    def test_embedded_snapshot(self):
        path = self.root / 'handoff.md'
        path.write_text('# Example\n\n' + gate.MARKER + '\n~~~json\n' + json.dumps(self.record) + '\n~~~\n')
        self.assertEqual(gate.validate(gate.read_record(path), self.root), [])
        path.write_text(path.read_text() + '\n' + gate.MARKER)
        with self.assertRaises(ValueError): gate.read_record(path)

    def test_empty_complete_rejected(self):
        self.record['required_ids'] = []; self.record['checks'] = []
        self.assertTrue(self.errors())


class PackageChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        self.repo = self.root / 'repo with spaces'
        self.zcode = self.root / 'host with spaces'
        self.team = self.repo / '融合/fused-mp-req-team'
        for folder in ['提示词设计稿', 'references', 'templates']:
            (self.team / folder).mkdir(parents=True)
        (self.team / '提示词设计稿/mp-req-lead.md').write_text('---\nname: mp-req-lead\ndescription: test\n---\n# Lead\n[Rules](../references/runtime.md)\n')
        (self.team / '提示词设计稿/mp-req-analyst.md').write_text('---\nname: mp-req-analyst\ndescription: test\n---\n# Analyst\n[Rules](../references/runtime.md)\n')
        (self.team / 'references/runtime.md').write_text('# Runtime\n[Template](../templates/record.md)\n')
        (self.team / 'templates/record.md').write_text('# Template\n')
        self.config = {'version': 'fixture', 'teams': {'req': {'description': 'fixture', 'agents': {
            'mp-req-analyst': {'description': 'fixture', 'label': 'analyst', 'tools': 'Read, Write'}}}}}

    def tearDown(self): self.tmp.cleanup()
    def render(self): return package.build_artifacts(self.repo, self.zcode, self.config)[0]

    def test_render_migrated_roots_and_determinism(self):
        output = self.render(); self.assertEqual(output, self.render())
        for rel, data in output['req'].items():
            p = self.zcode / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(data)
        files = list(self.zcode.rglob('*.md'))
        self.assertEqual(package.check_links(files)[0], [])
        body = (self.zcode / 'skills/fused-mp-req-team/SKILL.md').read_text()
        self.assertIn(str(self.zcode / 'skills/fused-mp-req-team/references/runtime.md'), body)
        self.assertNotIn('/Users/LXH', body)

    def test_apply_snapshot_and_detect_drift(self):
        entry = self.zcode / 'skills/fused-mp-req-team/SKILL.md'
        entry.parent.mkdir(parents=True); entry.write_text('old fixture installation')
        output = self.render()
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertEqual(errors, [])
        self.assertEqual(package.synchronize(self.repo, self.zcode, output), ([], []))
        self.assertTrue(list((self.team / 'history/snapshots').rglob('SKILL.md')))
        entry.write_text(entry.read_text() + '\nlocal modification\n')
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertTrue(any('Local installation edited' in e for e in errors))
        self.assertIn('local modification', entry.read_text())

    def test_zcode_metadata_survives_body_update_without_leaking_to_cc(self):
        extras = {'model': 'fixture/provider', 'thoughtLevel': 'high',
                  'color': 'yellow', 'injectAgentsMd': True}
        self.config['teams']['req']['agents']['mp-req-analyst']['zcode_frontmatter'] = extras
        self.config['teams']['req']['version'] = 'fixture-revised'
        output = self.render()
        self.assertEqual(package.synchronize(self.repo, self.zcode, output, True,
                                             require_existing=False)[0], [])
        source = self.team / '提示词设计稿/mp-req-analyst.md'
        source.write_text(source.read_text() + '\nUpdated responsibility\n')
        revised = self.render()
        self.assertEqual(package.synchronize(self.repo, self.zcode, revised, True)[0], [])
        member = self.zcode / 'agents/fused-mp-req-analyst.md'
        front, body = package.split_prompt(member.read_text())
        for key, value in extras.items():
            line = next(line for line in front.splitlines() if line.startswith(key + ': '))
            self.assertEqual(json.loads(line.split(': ', 1)[1]), value)
        self.assertIn('Updated responsibility', body)
        cc, _ = package.build_cc_artifacts(self.repo, self.root / 'cc', self.config)
        cc_front, _ = package.split_prompt(cc['req'][Path(
            'skills/fused-mp-req-team/agents/fused-mp-req-analyst.md')].decode())
        self.assertNotIn('thoughtLevel:', cc_front)
        self.assertNotIn('fixture/provider', cc_front)
        self.assertEqual(json.loads(revised['req'][Path(
            'skills/fused-mp-req-team/package-manifest.json')])['version'], 'fixture-revised')

    def test_seat_level_fallback_keys_pass_through_without_drift(self):
        agent = self.config['teams']['req']['agents']['mp-req-analyst']
        agent['zcode_frontmatter'] = {'model': 'fixture/provider', 'thoughtLevel': 'high'}
        output = self.render()
        self.assertEqual(package.synchronize(self.repo, self.zcode, output, True,
                                             require_existing=False)[0], [])
        # 席位级非渲染键(fused-team-console 降级链/状态)不进安装件、不触发守卫:
        # 重渲染仅 config_sha256 变化(manifest 自身列为待刷新),apply 顺利
        agent['fallbackChain'] = [{'model': 'fixture/backup', 'thoughtLevel': 'max'}]
        agent['fallbackState'] = {'primary': {'model': 'fixture/provider', 'thoughtLevel': 'high'},
                                  'activeIndex': 0, 'degradedAt': '2026-11-22T00:00:00',
                                  'reason': 'fixture'}
        revised = self.render()
        member = self.zcode / 'agents/fused-mp-req-analyst.md'
        self.assertNotIn('fallbackChain', member.read_text())
        self.assertNotIn('fallbackState', member.read_text())
        self.assertEqual(package.synchronize(self.repo, self.zcode, revised, True)[0], [])

    def test_zcode_metadata_cannot_override_identity_or_tools(self):
        agent = self.config['teams']['req']['agents']['mp-req-analyst']
        for extras in [{'name': 'other'}, {'tools': 'Bash'}, {'injectAgentsMd': 'true'}, []]:
            with self.subTest(extras=extras):
                agent['zcode_frontmatter'] = extras
                with self.assertRaises(ValueError): self.render()

    def test_missing_install_not_created(self):
        errors, _ = package.synchronize(self.repo, self.zcode, self.render(), True)
        self.assertTrue(errors)
        self.assertFalse(self.zcode.exists())

    def test_source_description_colon_requires_quotes(self):
        bad = '---\nname: mp-req-lead\ndescription: review: detail\n---\nbody'
        self.assertTrue(package.check_prompt(bad, 'mp-req-lead'))
        good = bad.replace('review: detail', '"review: detail"')
        self.assertEqual(package.check_prompt(good, 'mp-req-lead'), [])

    def test_broken_link(self):
        path = self.team / 'references/runtime.md'
        path.write_text('[Missing](missing.md)')
        errors, count = package.check_links([path])
        self.assertEqual(count, 1); self.assertEqual(len(errors), 1)


    def test_source_change_reports_expected_install_difference(self):
        first = self.render()
        (self.team / 'references/runtime.md').write_text('# New rules\n')
        self.assertNotEqual(first, self.render())

    def test_unknown_team_cannot_be_generated(self):
        self.config['teams']['other'] = {'description': 'forbidden', 'agents': {}}
        with self.assertRaises(ValueError): self.render()

    def add_test_team(self):
        team = self.repo / '融合/fused-mp-test-team'
        shutil.copytree(self.team, team)
        for path in (team / '提示词设计稿').glob('*.md'):
            dest = path.with_name(path.name.replace('mp-req-', 'mp-test-'))
            dest.write_text(path.read_text().replace('mp-req-', 'mp-test-'))
            path.unlink()
        self.config['teams']['test'] = copy.deepcopy(self.config['teams']['req'])
        self.config['teams']['test']['agents'] = {
            k.replace('mp-req-', 'mp-test-'): v
            for k, v in self.config['teams']['test']['agents'].items()}
        return team

    def seed_manual_installs(self, output):
        for kind, rendered in output.items():
            for rel, data in rendered.items():
                if rel.name == 'package-manifest.json':
                    continue
                for root in [self.zcode, self.repo / f'融合/fused-mp-{kind}-team/移植zcode']:
                    path = root / rel
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_bytes(data)

    def test_shared_contract_packaged_for_all_teams(self):
        self.add_test_team()
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir()
        contract = tooling / 'handoff-contract.md'
        contract.write_text('# Shared fixture\n')
        self.config['shared_references'] = ['handoff-contract.md']
        for kind in self.config['teams']:
            (self.repo / f'融合/fused-mp-{kind}-team/references/runtime.md').write_text(
                '[Contract](../../fused-mp-tooling/handoff-contract.md)\n')
        output, manifests = package.build_artifacts(self.repo, self.zcode, self.config)
        for kind, rendered in output.items():
            rel = Path(f'skills/fused-mp-{kind}-team/references/handoff-contract.md')
            self.assertEqual(rendered[rel], contract.read_bytes())
            runtime = rendered[rel.with_name('runtime.md')].decode()
            self.assertIn(str(self.zcode / rel), runtime)
            self.assertTrue(any(x['path'] == '../fused-mp-tooling/handoff-contract.md'
                                for x in manifests[kind]['source_files']))
        contract.write_text('# Changed shared fixture\n')
        self.assertNotEqual(output, self.render())

    def test_adopt_test_install_and_detect_later_drift(self):
        self.add_test_team()
        output = self.render()
        self.seed_manual_installs(output)
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertEqual(errors, [])
        self.assertEqual(package.synchronize(self.repo, self.zcode, output), ([], []))
        path = self.zcode / 'skills/fused-mp-test-team/references/runtime.md'
        path.write_text(path.read_text() + 'local change\n')
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertTrue(any('Local installation edited' in e for e in errors))
        self.assertIn('local change', path.read_text())

    def test_manual_test_drift_blocks_all_writes(self):
        self.add_test_team()
        output = self.render()
        self.seed_manual_installs(output)
        path = self.zcode / 'skills/fused-mp-test-team/SKILL.md'
        path.write_text(path.read_text() + 'unreconciled local change\n')
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertTrue(any('differs from snapshot' in e for e in errors))
        self.assertIn('unreconciled local change', path.read_text())
        self.assertFalse((self.zcode / 'skills/fused-mp-req-team/package-manifest.json').exists())

    def test_test_install_not_created_when_missing(self):
        self.add_test_team()
        output = self.render()
        self.seed_manual_installs({'req': output['req']})
        errors, _ = package.synchronize(self.repo, self.zcode, output, True)
        self.assertTrue(any('Existing installation required' in e for e in errors))
        self.assertFalse((self.zcode / 'skills/fused-mp-test-team').exists())

    def test_test_adapter_maps_team_member_and_links(self):
        team = self.add_test_team()
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir()
        (tooling / 'adapter.md').write_text(
            'Root: `{{skill_root}}`\nUse fused-mp-test-analyst\n'
            '[Runtime](../fused-mp-test-team/references/runtime.md)\n')
        self.config['teams']['test']['lead_adapter'] = 'adapter.md'
        output = self.render()['test']
        body = output[Path('skills/fused-mp-test-team/SKILL.md')].decode()
        self.assertIn('fused-mp-test-analyst', body)
        self.assertIn(str(self.zcode / 'skills/fused-mp-test-team'), body)
        self.assertIn(str(self.zcode / 'skills/fused-mp-test-team/references/runtime.md'), body)
        self.assertNotIn('{{skill_root}}', body)
        self.assertNotIn(Path('agents/e2e-visual-judge.md'), output)

    def test_runtime_closure_rejects_external_existing_skill(self):
        self.add_test_team()
        self.config['teams']['test']['self_contained_runtime'] = True
        external = self.root / 'other-skill.md'
        external.write_text('# Unrelated installed skill\n')
        runtime = self.repo / '融合/fused-mp-test-team/references/runtime.md'
        runtime.write_text(f'[External]({external})\n')
        with self.assertRaisesRegex(ValueError, 'outside generated team'):
            self.render()

    def test_runtime_closure_rejects_missing_internal_reference(self):
        self.add_test_team()
        self.config['teams']['test']['self_contained_runtime'] = True
        runtime = self.repo / '融合/fused-mp-test-team/references/runtime.md'
        runtime.write_text('[Missing](missing-guide.md)\n')
        with self.assertRaisesRegex(ValueError, 'outside generated team'):
            self.render()

    def test_runtime_closure_follows_internal_cycles(self):
        self.add_test_team()
        self.config['teams']['test']['self_contained_runtime'] = True
        runtime = self.repo / '融合/fused-mp-test-team/references/runtime.md'
        runtime.write_text('[Self](runtime.md)\n[Template](../templates/record.md)\n')
        output = self.render()['test']
        errors, seen = package.check_runtime_closure(output, self.zcode, 'fused-mp-test-team')
        self.assertEqual(errors, [])
        self.assertEqual(len(seen), 4)


class TestTeamIsolation(unittest.TestCase):
    def test_real_team_runs_reference_resolution_without_external_skills(self):
        """Install only generated test artifacts into an empty, relocated root."""
        with tempfile.TemporaryDirectory() as tmp:
            zcode = Path(tmp).resolve() / 'isolated host'
            config = json.loads((package.HERE / 'package-config.json').read_text())
            config['teams'] = {'test': config['teams']['test']}
            artifacts, _ = package.build_artifacts(package.REPO, zcode, config)
            rendered = artifacts['test']
            for rel, data in rendered.items():
                path = zcode / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            errors, seen = package.check_runtime_closure(rendered, zcode, 'fused-mp-test-team')
            self.assertEqual(errors, [])
            self.assertEqual(package.check_links(seen)[0], [])
            self.assertTrue(all(p.is_relative_to(zcode) for p in seen))
            self.assertTrue((zcode / 'agents/fused-mp-test-visual-judge.md').is_file())
            self.assertEqual(len(list((zcode / 'agents').glob('*.md'))), 5)
            self.assertFalse((zcode / 'agents/e2e-visual-judge.md').exists())
            for name in ['visual.md', 'wechatide.md', 'test-design.md']:
                self.assertIn(zcode / 'skills/fused-mp-test-team/references' / name, seen)
            for path in seen:
                text = path.read_text()
                self.assertNotIn('/Users/LXH/.agents/', text)
                self.assertNotIn('/Users/LXH/.zcode/', text)
                self.assertNotIn('mmx vision describe', text)
                self.assertNotIn('`e2e-visual-judge`', text)

class ClaudeCodePackageChecks(unittest.TestCase):
    """The Claude Code target must not disturb the ZCode target."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name).resolve()
        self.repo = self.root / 'repo'
        self.cc = self.root / 'claude home'
        self.team = self.repo / '融合/fused-mp-req-team'
        for folder in ['提示词设计稿', 'references', 'templates']:
            (self.team / folder).mkdir(parents=True)
        (self.team / '提示词设计稿/mp-req-lead.md').write_text(
            '---\nname: mp-req-lead\ndescription: test\n---\n# Lead\n'
            '包根目录是本提示词上一级；安装后由入口提供实际包根。\n'
            '在支持 WorkBuddy 团队机制的环境，由主理人创建团队并按需要调用真实成员；`name = subagent_type = Agent ID`。\n'
            '[Rules](../references/runtime.md)\n')
        (self.team / '提示词设计稿/mp-req-analyst.md').write_text(
            '---\nname: mp-req-analyst\ndescription: test\n---\n# Analyst\n'
            '[Rules](../references/runtime.md)\n')
        (self.team / 'references/runtime.md').write_text('# Runtime\n[Template](../templates/record.md)\n')
        (self.team / 'templates/record.md').write_text('# Template\n')
        self.config = {'version': 'fixture', 'teams': {'req': {'description': 'fixture', 'agents': {
            'mp-req-analyst': {'description': 'fixture', 'label': 'analyst',
                               'tools': 'Read, Write, Glob'}}}}}

    def tearDown(self): self.tmp.cleanup()

    def render(self):
        return package.build_cc_artifacts(self.repo, self.cc, self.config)[0]

    def cli(self, *args):
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir(exist_ok=True)
        (tooling / 'package-config.json').write_text(json.dumps(self.config))
        result = subprocess.run([
            sys.executable, '-B', str(Path(package.__file__).resolve()),
            '--repo', str(self.repo), '--zcode-root', str(self.root / 'zcode home'),
            '--cc-root', str(self.cc), '--codex-root', str(self.root / 'codex home'), *args,
        ], capture_output=True, text=True)
        self.assertIn(result.returncode, (0, 1), result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(result.returncode, 0 if report['ok'] else 1)
        return report

    def seed_zcode(self):
        zcode = self.root / 'zcode home'
        output, _ = package.build_artifacts(self.repo, zcode, self.config)
        errors, _ = package.synchronize(self.repo, zcode, output, True,
                                        require_existing=False)
        self.assertEqual(errors, [])
        return zcode

    def test_cli_default_apply_only_updates_zcode(self):
        zcode = self.seed_zcode()
        (self.team / 'templates/record.md').write_text('# Updated template\n')
        report = self.cli('--apply')
        self.assertTrue(report['ok'], report['errors'])
        self.assertEqual(report['target'], 'zcode')
        self.assertTrue(report['changed_files'])
        self.assertEqual(report['cc_changed_files'], [])
        self.assertEqual(report['codex_changed_files'], [])
        self.assertFalse(self.cc.exists())
        self.assertFalse((self.root / 'codex home').exists())
        self.assertFalse((self.team / '移植claude').exists())
        self.assertFalse((self.team / '移植codex').exists())
        self.assertEqual((zcode / 'skills/fused-mp-req-team/templates/record.md').read_text(),
                         '# Updated template\n')

    def test_cli_team_scope_excludes_other_team_validation_and_writes(self):
        zcode = self.seed_zcode()
        dev = self.repo / '融合/fused-mp-dev-team'
        dev.mkdir()
        (dev / 'README.md').write_text('[broken](absent.md)\n')
        self.config['teams']['dev'] = copy.deepcopy(self.config['teams']['req'])
        sentinel = zcode / 'skills/fused-mp-dev-team/SKILL.md'
        sentinel.parent.mkdir(parents=True)
        sentinel.write_text('unrelated installation\n')
        (self.team / 'templates/record.md').write_text('# Scoped update\n')
        report = self.cli('--team', 'req', '--apply')
        self.assertTrue(report['ok'], report['errors'])
        self.assertEqual(report['team'], 'req')
        self.assertFalse(any('fused-mp-dev-team' in p for p in report['changed_files']))
        self.assertEqual(sentinel.read_text(), 'unrelated installation\n')
        self.assertFalse((dev / '移植zcode').exists())
        self.assertEqual((zcode / 'skills/fused-mp-req-team/templates/record.md').read_text(),
                         '# Scoped update\n')
        self.assertFalse(self.cli()['ok'])

    def test_cli_invalid_source_blocks_every_target_without_writes(self):
        zcode = self.seed_zcode()
        self.assertTrue(self.cli('--target', 'cc', '--apply')['ok'])
        roots = [zcode, self.cc, self.team / '移植zcode', self.team / '移植claude']
        before = {p: p.read_bytes() for root in roots for p in root.rglob('*') if p.is_file()}
        (self.team / 'references/runtime.md').write_text('[Broken](missing.md)\n')
        for target in ['cc', 'zcode', 'all']:
            with self.subTest(target=target):
                report = self.cli('--target', target, '--apply')
                self.assertFalse(report['ok'])
                self.assertTrue(any('broken link:' in e for e in report['errors']))
                self.assertEqual(report['changed_files'], [])
                self.assertEqual(report['cc_changed_files'], [])
                after = {p: p.read_bytes() for root in roots for p in root.rglob('*') if p.is_file()}
                self.assertEqual(before, after)
                self.assertFalse((self.team / 'history').exists())

    def test_cli_malformed_prompt_reports_source_error_without_installing(self):
        (self.team / '提示词设计稿/mp-req-lead.md').write_text('# No frontmatter\n')
        report = self.cli('--target', 'all', '--apply')
        self.assertFalse(report['ok'])
        self.assertTrue(any('Missing frontmatter' in e for e in report['errors']))
        self.assertFalse(self.cc.exists())
        self.assertFalse((self.root / 'zcode home').exists())

    def test_cli_all_continues_other_target_after_local_edit(self):
        zcode = self.seed_zcode()
        self.assertTrue(self.cli('--target', 'cc', '--apply')['ok'])
        member = Path('agents/fused-mp-req-analyst.md')
        edited = zcode / member
        edited.write_text('local model configuration\n')
        (self.team / 'templates/record.md').write_text('# New template\n')
        report = self.cli('--target', 'all', '--apply')
        self.assertFalse(report['ok'])
        self.assertTrue(any('Local installation edited' in e for e in report['errors']))
        self.assertEqual(report['changed_files'], [])
        self.assertTrue(report['cc_changed_files'])
        self.assertEqual(edited.read_text(), 'local model configuration\n')
        self.assertEqual((self.cc / 'skills/fused-mp-req-team/templates/record.md').read_text(),
                         '# New template\n')
        self.assertTrue(self.cli('--target', 'cc')['ok'])

    def test_cli_all_continues_zcode_after_cc_local_edit(self):
        zcode = self.seed_zcode()
        self.assertTrue(self.cli('--target', 'cc', '--apply')['ok'])
        edited = self.cc / 'skills/fused-mp-req-team/agents/fused-mp-req-analyst.md'
        edited.write_text('local Claude configuration\n')
        (self.team / 'templates/record.md').write_text('# New template\n')
        report = self.cli('--target', 'all', '--apply')
        self.assertFalse(report['ok'])
        self.assertTrue(any('cc: Local installation edited' in e for e in report['errors']))
        self.assertTrue(report['changed_files'])
        self.assertEqual(report['cc_changed_files'], [])
        self.assertEqual(edited.read_text(), 'local Claude configuration\n')
        self.assertEqual((zcode / 'skills/fused-mp-req-team/templates/record.md').read_text(),
                         '# New template\n')
        self.assertTrue(self.cli('--target', 'zcode')['ok'])

    def test_cli_all_build_failure_is_target_local(self):
        zcode = self.seed_zcode()
        for target, field in [('zcode', 'lead_adapter'), ('cc', 'cc_adapter')]:
            with self.subTest(target=target):
                self.config['teams']['req'][field] = 'missing-adapter.md'
                template = f'# Updated for {target} failure\n'
                (self.team / 'templates/record.md').write_text(template)
                report = self.cli('--target', 'all', '--apply')
                self.assertFalse(report['ok'])
                self.assertTrue(any(f'{target} build:' in e for e in report['errors']))
                other = self.cc if target == 'zcode' else zcode
                self.assertEqual((other / 'skills/fused-mp-req-team/templates/record.md').read_text(),
                                 template)
                del self.config['teams']['req'][field]

    def test_cli_all_read_only_reports_both_targets(self):
        self.seed_zcode()
        report = self.cli('--target', 'all')
        self.assertFalse(report['ok'])
        self.assertTrue(any(e.startswith('cc out of sync:') for e in report['errors']))
        self.assertFalse(any(e.startswith('out of sync:') for e in report['errors']))
        (self.team / 'templates/record.md').write_text('# Changed\n')
        report = self.cli('--target', 'all')
        self.assertTrue(any(e.startswith('out of sync:') for e in report['errors']))
        self.assertTrue(any(e.startswith('cc out of sync:') for e in report['errors']))
        self.assertFalse(self.cc.exists())

    def test_plugin_layout_and_manifest(self):
        output = self.render()['req']
        rel = Path('skills/fused-mp-req-team')
        self.assertIn(rel / 'SKILL.md', output)
        self.assertIn(rel / '.claude-plugin/plugin.json', output)
        self.assertIn(rel / 'agents/fused-mp-req-analyst.md', output)
        manifest = json.loads(output[rel / 'package-manifest.json'].decode())
        self.assertEqual(manifest['target'], 'claude-code-skills-dir')
        self.assertFalse(manifest['runtime_verified'])

    def test_agent_namespace_in_lead_table(self):
        output = self.render()['req']
        body = output[Path('skills/fused-mp-req-team/SKILL.md')].decode()
        self.assertIn('fused-mp-req-team:fused-mp-req-analyst', body)
        self.assertIn('## Claude Code 适配与真实能力', body)
        self.assertNotIn('WorkBuddy 团队机制', body)

    def test_member_tools_are_explicit_and_exclude_agent(self):
        output = self.render()['req']
        body = output[Path('skills/fused-mp-req-team/agents/fused-mp-req-analyst.md')].decode()
        self.assertIn('tools: Read, Write, Glob', body)
        self.assertNotIn('Agent', body.split('---')[1])

    def test_installed_links_close_without_zcode_paths(self):
        output = self.render()
        for kind, rendered in output.items():
            for rel, data in rendered.items():
                path = self.cc / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
        installed = [self.cc / rel for v in output.values() for rel in v if rel.suffix == '.md']
        self.assertEqual(package.check_links(installed)[0], [])
        for path in installed:
            self.assertNotIn('/Users/LXH/.zcode/', path.read_text())

    def test_snapshot_and_install_stay_in_sync(self):
        output = self.render()
        errors, _ = package.synchronize(self.repo, self.cc, output, True,
                                        snapshot_dirname='移植claude', require_existing=False)
        self.assertEqual(errors, [])
        snapshot = self.team / '移植claude/skills/fused-mp-req-team/SKILL.md'
        self.assertTrue(snapshot.is_file())
        self.assertEqual(snapshot.read_bytes(),
                         (self.cc / 'skills/fused-mp-req-team/SKILL.md').read_bytes())
        self.assertEqual(package.synchronize(self.repo, self.cc, output,
                                              snapshot_dirname='移植claude',
                                              require_existing=False), ([], []))

    def test_cc_target_does_not_touch_zcode_install(self):
        zcode = self.root / 'zcode home'
        zcode.mkdir()
        (zcode / 'skills/fused-mp-req-team').mkdir(parents=True)
        marker = zcode / 'skills/fused-mp-req-team/SKILL.md'
        marker.write_text('local zcode installation')
        output = self.render()
        errors, _ = package.synchronize(self.repo, self.cc, output, True,
                                        snapshot_dirname='移植claude', require_existing=False)
        self.assertEqual(errors, [])
        self.assertEqual(marker.read_text(), 'local zcode installation')

    def test_runtime_appendix_appends_host_section(self):
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir()
        (tooling / 'appendix.md').write_text(
            '## Claude Code 宿主适配\n[Ref](../fused-mp-req-team/references/runtime.md)\n')
        self.config['teams']['req']['cc_runtime_appendix'] = 'appendix.md'
        output = self.render()['req']
        runtime = output[Path('skills/fused-mp-req-team/references/runtime.md')].decode()
        self.assertIn('## Claude Code 宿主适配', runtime)
        self.assertIn('# Runtime', runtime)
        self.assertNotIn('{{skill_root}}', runtime)

    def test_source_scan_excludes_claude_snapshot(self):
        (self.team / '移植claude').mkdir()
        (self.team / '移植claude/notes.md').write_text('# snapshot\n[Missing](gone.md)\n')
        self.assertEqual(package.current_sources(self.team), [
            p for p in package.current_sources(self.team)
            if '移植claude' not in p.parts])


if __name__ == '__main__': unittest.main()
