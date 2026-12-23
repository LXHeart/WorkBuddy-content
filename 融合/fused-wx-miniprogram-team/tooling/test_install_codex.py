"""Codex sync checks use isolated directories and never touch the user's host."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('codex_installer', Path(__file__).with_name('install_codex.py'))
inst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inst)


class CodexInstallTests(unittest.TestCase):
    def fixture_artifacts(self):
        return {'agents/fused-wx-miniprogram-dev-fixture.toml': b'name = "fixture"\n',
                'skills/fused-wx-miniprogram-team/SKILL.md': b'fixture skill\n'}

    def record(self, root, artifacts):
        return {'team': inst.SLUG, 'target': 'codex', 'install_root': str(root), 'installed': True,
                'installed_at': '2026-11-23T17:26:30+08:00', 'version': 'old',
                'runtime_verified': False, 'files': {p: inst.b.sha(data) for p, data in artifacts.items()}}

    def install_fixture(self, root, artifacts):
        for rel, data in artifacts.items():
            path = root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

    def test_fresh_install_and_idempotent_record(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            record_path = Path(directory) / 'codex-installation.json'
            artifacts = self.fixture_artifacts()
            errors, changes = inst.plan(root, artifacts, None)
            self.assertEqual(errors, [])
            record = inst.installation_record(Path(directory), root, artifacts, {'version': 'new'}, 'a' * 64, {}, None)
            inst.apply_writes(root, record_path, Path(directory) / 'backup', changes, inst.b.json_bytes(record))
            previous = inst.read_record(record_path, root)
            self.assertEqual(inst.plan(root, artifacts, previous), ([], []))
            again = inst.installation_record(Path(directory), root, artifacts, {'version': 'new'}, 'a' * 64, {}, previous)
            self.assertEqual(record, again)
            self.assertFalse(previous['runtime_verified'])

    def test_existing_legacy_record_upgrade_backs_up_changed_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            record_path = Path(directory) / 'codex-installation.json'
            old = self.fixture_artifacts()
            self.install_fixture(root, old)
            previous = self.record(root, old)
            record_path.write_bytes(inst.b.json_bytes(previous))
            old_record_bytes = record_path.read_bytes()
            current = {**old, 'skills/fused-wx-miniprogram-team/SKILL.md': b'new skill\n',
                       'agents/fused-wx-miniprogram-dev-new-seat.toml': b'name = "new"\n'}
            errors, changes = inst.plan(root, current, inst.read_record(record_path, root))
            self.assertEqual(errors, [])
            record = inst.installation_record(Path(directory), root, current, {'version': 'new'}, 'b' * 64, {}, previous)
            backup = Path(directory) / 'backup'
            inst.apply_writes(root, record_path, backup, changes, inst.b.json_bytes(record))
            self.assertEqual((backup / 'installed/skills/fused-wx-miniprogram-team/SKILL.md').read_bytes(),
                             old['skills/fused-wx-miniprogram-team/SKILL.md'])
            self.assertEqual((backup / 'record/codex-installation.json').read_bytes(), old_record_bytes)
            self.assertEqual(inst.plan(root, current, record), ([], []))
            self.assertEqual(record['installed_at'], previous['installed_at'])

    def test_updated_at_changes_only_when_installation_identity_changes(self):
        root = Path('/fixture/codex')
        artifacts = self.fixture_artifacts()
        previous = {**self.record(root, artifacts), 'review_manifest_sha256': 'a' * 64,
                    'updated_at': '2026-11-24T10:00:00+08:00'}
        unchanged = inst.installation_record(Path('/fixture'), root, artifacts, {'version': 'old'}, 'a' * 64, {}, previous)
        self.assertEqual(unchanged['updated_at'], previous['updated_at'])
        for version, digest, content in (
                ('new', 'a' * 64, artifacts), ('old', 'b' * 64, artifacts),
                ('old', 'a' * 64, {**artifacts, 'skills/fused-wx-miniprogram-team/SKILL.md': b'changed'})):
            updated = inst.installation_record(Path('/fixture'), root, content, {'version': version}, digest, {}, previous)
            self.assertNotEqual(updated['updated_at'], previous['updated_at'])
            self.assertEqual(updated['installed_at'], previous['installed_at'])
            again = inst.installation_record(Path('/fixture'), root, content, {'version': version}, digest, {}, updated)
            self.assertEqual(updated, again)

    def test_local_edit_missing_file_and_unknown_destination_are_rejected(self):
        for mutation in ('edited', 'missing', 'unknown'):
            with self.subTest(mutation=mutation), tempfile.TemporaryDirectory() as directory:
                root = Path(directory) / 'codex'
                artifacts = self.fixture_artifacts()
                previous = self.record(root, artifacts)
                self.install_fixture(root, artifacts)
                path = root / 'skills/fused-wx-miniprogram-team/SKILL.md'
                if mutation == 'edited':
                    path.write_bytes(b'local edit')
                elif mutation == 'missing':
                    path.unlink()
                else:
                    artifacts['agents/fused-wx-miniprogram-dev-new-seat.toml'] = b'new'
                    (root / 'agents/fused-wx-miniprogram-dev-new-seat.toml').write_bytes(b'new')
                errors, _ = inst.plan(root, artifacts, previous)
                self.assertTrue(errors)
                if mutation == 'edited':
                    self.assertEqual(path.read_bytes(), b'local edit')

    def test_old_hash_is_not_bypassed_by_matching_new_render(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            old = self.fixture_artifacts()
            current = {**old, 'skills/fused-wx-miniprogram-team/SKILL.md': b'new'}
            self.install_fixture(root, current)
            errors, _ = inst.plan(root, current, self.record(root, old))
            self.assertTrue(any('Local installation edited' in error for error in errors))

    def test_removed_paths_need_explicit_reconciliation(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            old = self.fixture_artifacts()
            self.install_fixture(root, old)
            current = {'skills/fused-wx-miniprogram-team/SKILL.md': old['skills/fused-wx-miniprogram-team/SKILL.md']}
            errors, _ = inst.plan(root, current, self.record(root, old))
            self.assertTrue(any('Obsolete' in error for error in errors))

    def test_unrelated_paths_and_symlink_destinations_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            root.mkdir()
            for rel in ('config.toml', 'agents/old-team.toml', '../outside', '/tmp/outside',
                        'skills/fused-wx-miniprogram-team/../../../outside'):
                with self.subTest(path=rel), self.assertRaises(ValueError):
                    inst.managed_path(root, rel)
            outside = Path(directory) / 'outside'
            outside.mkdir()
            (root / 'agents').symlink_to(outside, target_is_directory=True)
            with self.assertRaises(ValueError):
                inst.managed_path(root, 'agents/fused-wx-miniprogram-dev-fixture.toml')

    def test_mismatched_record_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / 'codex'
            path = Path(directory) / 'record.json'
            record = self.record(root, self.fixture_artifacts())
            for key, value in (('target', 'zcode'), ('install_root', '/another/root'),
                               ('files', {'config.toml': 'a' * 64})):
                path.write_text(json.dumps({**record, key: value}))
                with self.subTest(key=key), self.assertRaises(ValueError):
                    inst.read_record(path, root)

    def test_bundle_must_match_current_render_before_install(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'package-config.json').write_text('{}')
            artifacts = self.fixture_artifacts()
            manifest = {'files': {rel: inst.b.sha(data) for rel, data in artifacts.items()}, 'version': 'new'}
            files = {Path(rel): data for rel, data in artifacts.items()}
            files[Path('package-manifest.json')] = inst.b.json_bytes(manifest)
            for rel, data in files.items():
                path = root / '适配包/codex' / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(data)
            with patch.object(inst.b, 'render_all', return_value=({'codex': files}, {'codex': {}})):
                actual, _, _, _ = inst.verified_bundle(root)
                self.assertEqual(actual, artifacts)
                (root / '适配包/codex/skills/fused-wx-miniprogram-team/SKILL.md').write_bytes(b'edited')
                with self.assertRaisesRegex(ValueError, 'stale, missing or edited'):
                    inst.verified_bundle(root)


if __name__ == '__main__':
    unittest.main()
