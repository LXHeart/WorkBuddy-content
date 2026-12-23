import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('installer', Path(__file__).with_name('install_zcode.py'))
inst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inst)
b = inst.b


def restamp(artifacts, rel, data):
    """Simulate a config change: replace one rendered file and its manifest hash."""
    out = dict(artifacts)
    out[rel] = data
    manifest = json.loads(out[inst.INSTALL_MANIFEST_KEY])
    manifest['files'][rel] = b.sha(data)
    out[inst.INSTALL_MANIFEST_KEY] = (
        json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    return out


class RenderTests(unittest.TestCase):
    def test_zcode_frontmatter_matches_generator_style(self):
        artifacts = b.render(b.ROOT, 'zcode')
        text = artifacts['agents/fused-android-analyst.md'].decode()
        # Expectation derives from package-config, never hardcoded literals.
        cfg = json.loads((b.ROOT / 'package-config.json').read_text())
        analyst = next(r for r in cfg['roles'] if r['id'] == 'android-analyst')
        fm = analyst['zcode_frontmatter']
        self.assertIn('model: "%s"\nthoughtLevel: "%s"\n---'
                      % (fm['model'], fm['thoughtLevel']), text)
        # Extras are sorted and json-quoted, byte-identical to the mp generator.
        header = text.split('---')[1]
        keys = [line.split(':', 1)[0] for line in header.strip().splitlines()
                if line.split(':', 1)[0] in {'model', 'thoughtLevel'}]
        self.assertEqual(keys, sorted(keys))
        for host in ('codex', 'claude'):
            other = b.render(b.ROOT, host)
            agent = next(p for p in other if p.startswith('agents/fused-android-analyst'))
            self.assertNotIn('thoughtLevel:', other[agent].decode())


class InstallTests(unittest.TestCase):
    def install(self, install, snapshot):
        artifacts = inst.render_installed(install)
        errors, changes = inst.plan(install, snapshot, artifacts)
        self.assertEqual(errors, [])
        inst.apply_writes(install, snapshot, install.parent / 'backup', changes)
        return artifacts

    def test_fresh_install_idempotent_and_consistent(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            manifest = json.loads((install / inst.INSTALL_MANIFEST_KEY).read_text())
            self.assertEqual(manifest['status'], 'installed')
            self.assertEqual(manifest['install_root'], str(install))
            for rel, expected in manifest['files'].items():
                self.assertEqual(b.sha((install / rel).read_bytes()), expected)
            for rel, data in artifacts.items():
                self.assertEqual((snapshot / rel).read_bytes(), data)
            errors, changes = inst.plan(install, snapshot, artifacts)
            self.assertEqual((errors, changes), ([], []))

    def test_rerender_is_idempotent_after_install(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            self.install(install, snapshot)
            # A fresh render must not drift on installed_at (CLI check parity).
            again = inst.render_installed(install)
            errors, changes = inst.plan(install, snapshot, again)
            self.assertEqual((errors, changes), ([], []))

    def test_local_edit_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            target = install / 'agents/fused-android-analyst.md'
            target.write_bytes(target.read_bytes() + b'\nhand edit\n')
            errors, _ = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('Local installation edited' in e for e in errors))

    def test_missing_file_recreated(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            (install / 'agents/fused-android-qa.md').unlink()
            errors, changes = inst.plan(install, snapshot, artifacts)
            self.assertEqual(errors, [])
            rel = [str(t) for t, _ in changes]
            self.assertEqual(len(rel), 1)
            self.assertTrue(rel[0].endswith('fused-android-qa.md'))

    def test_snapshot_local_edit_rejected_without_planned_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            install, snapshot = Path(directory) / 'zcode', Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            target = snapshot / 'agents/fused-android-qa.md'
            target.write_bytes(target.read_bytes() + b'\nsnapshot edit\n')
            errors, changes = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('Local snapshot edited' in e for e in errors))
            self.assertEqual(changes, [])
            self.assertTrue(target.read_bytes().endswith(b'snapshot edit\n'))

    def test_symlink_file_parent_and_root_rejected(self):
        for tree in ('zcode', 'snapshot'):
            for kind in ('file', 'parent', 'root'):
                with self.subTest(tree=tree, kind=kind), tempfile.TemporaryDirectory() as directory:
                    base = Path(directory)
                    install, snapshot = base / 'zcode', base / 'snapshot'
                    artifacts = inst.render_installed(install)
                    root = base / tree
                    outside = base / 'outside'
                    outside.mkdir()
                    if kind == 'file':
                        (root / 'agents').mkdir(parents=True)
                        victim = outside / 'agent.md'
                        victim.write_bytes(artifacts['agents/fused-android-qa.md'])
                        (root / 'agents/fused-android-qa.md').symlink_to(victim)
                    elif kind == 'parent':
                        root.mkdir()
                        (root / 'agents').symlink_to(outside, target_is_directory=True)
                    else:
                        root.symlink_to(outside, target_is_directory=True)
                    before = {p.name: p.read_bytes() for p in outside.iterdir()}
                    errors, changes = inst.plan(install, snapshot, artifacts)
                    self.assertTrue(any('symlink' in e for e in errors), errors)
                    self.assertEqual(changes, [])
                    self.assertEqual({p.name: p.read_bytes() for p in outside.iterdir()}, before)

    def test_bad_manifest_paths_and_identity_rejected(self):
        for rel in ('../outside', '/tmp/outside', 'agents/other-team.md', None):
            with self.subTest(rel=rel), tempfile.TemporaryDirectory() as directory:
                install, snapshot = Path(directory) / 'zcode', Path(directory) / 'snapshot'
                artifacts = self.install(install, snapshot)
                target = snapshot / inst.INSTALL_MANIFEST_KEY
                manifest = json.loads(target.read_text())
                if rel is None:
                    manifest['name'] = 'other-team'
                else:
                    manifest['files'][rel] = '0' * 64
                target.write_text(json.dumps(manifest))
                errors, changes = inst.plan(install, snapshot, artifacts)
                self.assertTrue(errors)
                self.assertEqual(changes, [])

    def test_overlapping_roots_and_directory_collision_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            install, snapshot = Path(directory) / 'zcode', Path(directory) / 'snapshot'
            artifacts = inst.render_installed(install)
            self.assertTrue(inst.plan(install, install / 'snapshot', artifacts)[0])
            (snapshot / 'agents/fused-android-qa.md').mkdir(parents=True)
            errors, changes = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('regular file' in e for e in errors))
            self.assertEqual(changes, [])

    def test_backup_failure_occurs_before_any_replacement(self):
        with tempfile.TemporaryDirectory() as directory:
            install, snapshot = Path(directory) / 'zcode', Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            updated = restamp(artifacts, 'agents/fused-android-qa.md', b'new version')
            errors, changes = inst.plan(install, snapshot, updated)
            self.assertEqual(errors, [])
            real_copy = inst.shutil.copy2
            count = 0
            def fail_second_copy(*args, **kwargs):
                nonlocal count
                count += 1
                if count == 2:
                    raise OSError('simulated backup failure')
                return real_copy(*args, **kwargs)
            with patch.object(inst.shutil, 'copy2', side_effect=fail_second_copy):
                with self.assertRaises(OSError):
                    inst.apply_writes(install, snapshot, Path(directory) / 'fail-backup', changes)
            for rel, data in artifacts.items():
                self.assertEqual((install / rel).read_bytes(), data)
                self.assertEqual((snapshot / rel).read_bytes(), data)

    def test_interrupted_apply_keeps_manifest_and_resumes(self):
        with tempfile.TemporaryDirectory() as directory:
            install, snapshot = Path(directory) / 'zcode', Path(directory) / 'snapshot'
            artifacts = self.install(install, snapshot)
            updated = restamp(artifacts, 'agents/fused-android-qa.md', b'new version')
            _, changes = inst.plan(install, snapshot, updated)
            real_replace = Path.replace
            count = 0
            def fail_second_replace(source, target):
                nonlocal count
                count += 1
                if count == 2:
                    raise OSError('simulated interrupted apply')
                return real_replace(source, target)
            with patch.object(Path, 'replace', fail_second_replace):
                with self.assertRaises(OSError):
                    inst.apply_writes(install, snapshot, Path(directory) / 'partial-backup', changes)
            for root in (install, snapshot):
                self.assertEqual((root / inst.INSTALL_MANIFEST_KEY).read_bytes(),
                                 artifacts[inst.INSTALL_MANIFEST_KEY])
            errors, remaining = inst.plan(install, snapshot, updated)
            self.assertEqual(errors, [])
            self.assertEqual(len(remaining), len(changes) - 1)
            inst.apply_writes(install, snapshot, Path(directory) / 'resume-backup', remaining)
            self.assertEqual(inst.plan(install, snapshot, updated), ([], []))

    def test_config_change_updates_install_snapshot_and_backs_up(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            self.install(install, snapshot)
            rel = 'agents/fused-android-review-correct.md'
            fresh = inst.render_installed(install)
            # Config-agnostic change: swap whatever thoughtLevel the render
            # carries, so the test never couples to package-config values.
            old_bytes = fresh[rel]
            current = re.search(rb'thoughtLevel: "([^"]*)"', old_bytes).group(1)
            alt = b'xhigh' if current != b'xhigh' else b'high'
            new_bytes = re.sub(rb'thoughtLevel: "[^"]*"',
                               b'thoughtLevel: "' + alt + b'"', old_bytes, count=1)
            self.assertNotEqual(new_bytes, old_bytes)
            updated = restamp(fresh, rel, new_bytes)
            errors, changes = inst.plan(install, snapshot, updated)
            self.assertEqual(errors, [])
            changed = {t for t, _ in changes}
            self.assertTrue(any(str(t).endswith(rel) for t in changed))
            self.assertTrue(all(str(t).endswith(rel) or t.name == 'package-manifest.json'
                                for t in changed))
            backup = Path(directory) / 'history' / 'stamp'
            inst.apply_writes(install, snapshot, backup, changes)
            self.assertEqual((install / rel).read_bytes(), new_bytes)
            self.assertEqual((install / rel).read_bytes(), (snapshot / rel).read_bytes())
            saved = backup / 'installed' / rel
            self.assertTrue(saved.is_file())
            self.assertEqual(saved.read_bytes(), old_bytes)
            errors, changes = inst.plan(install, snapshot, updated)
            self.assertEqual((errors, changes), ([], []))

    def test_unmanaged_existing_destination_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            target = install / 'agents/fused-android-analyst.md'
            target.parent.mkdir(parents=True)
            target.write_text('stray pre-existing file')
            artifacts = inst.render_installed(install)
            errors, _ = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('Unmanaged destination exists' in e for e in errors))

    def test_orphan_member_or_skill_file_rejected_without_planned_writes(self):
        for where, rel in (
                ('installation', 'agents/fused-android-retired.md'),
                ('snapshot', 'skills/fused-android-team/references/retired.md')):
            with self.subTest(where=where), tempfile.TemporaryDirectory() as directory:
                install = Path(directory) / 'zcode'
                snapshot = Path(directory) / 'snapshot'
                artifacts = self.install(install, snapshot)
                root = install if where == 'installation' else snapshot
                orphan = root / rel
                orphan.parent.mkdir(parents=True, exist_ok=True)
                orphan.write_text('preserve this unmanaged file')
                errors, changes = inst.plan(install, snapshot, artifacts)
                self.assertTrue(any('Unmanaged' in e for e in errors), errors)
                self.assertEqual(changes, [])
                self.assertEqual(orphan.read_text(), 'preserve this unmanaged file')


if __name__ == '__main__':
    unittest.main()
