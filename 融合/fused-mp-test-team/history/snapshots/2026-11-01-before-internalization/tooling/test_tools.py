import copy
import importlib.util
import json
import shutil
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

    def test_test_adapter_keeps_external_agent_and_maps_links(self):
        team = self.add_test_team()
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir()
        (tooling / 'adapter.md').write_text(
            'Root: `{{skill_root}}`\nUse e2e-visual-judge\n'
            '[Runtime](../fused-mp-test-team/references/runtime.md)\n')
        self.config['teams']['test']['lead_adapter'] = 'adapter.md'
        output = self.render()['test']
        body = output[Path('skills/fused-mp-test-team/SKILL.md')].decode()
        self.assertIn('e2e-visual-judge', body)
        self.assertIn(str(self.zcode / 'skills/fused-mp-test-team'), body)
        self.assertIn(str(self.zcode / 'skills/fused-mp-test-team/references/runtime.md'), body)
        self.assertNotIn('{{skill_root}}', body)
        self.assertNotIn(Path('agents/e2e-visual-judge.md'), output)

if __name__ == '__main__': unittest.main()
