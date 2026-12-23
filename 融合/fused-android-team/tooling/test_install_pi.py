import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('pi_installer', Path(__file__).with_name('install_pi.py'))
inst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inst)
b = inst.b


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def restamp(artifacts, rel, data):
    """Simulate a new review render without changing any repository source."""
    out = dict(artifacts)
    out[rel] = data
    manifest = json.loads(out[inst.INSTALL_MANIFEST_KEY])
    manifest['files'][rel] = b.sha(data)
    review = dict(manifest)
    for key in ('install_root', 'installed_at', 'review_manifest_sha256'):
        review.pop(key)
    review['status'] = 'review-bundle-not-installed'
    manifest['review_manifest_sha256'] = b.sha(encoded(review))
    out[inst.INSTALL_MANIFEST_KEY] = encoded(manifest)
    return out


class InstallTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Read the real renderer once; every destination and backup is temporary.
        cls.review = b.render(b.ROOT, 'pi')
        cls.rel = 'agents/fused-android-qa.md'

    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        # Resolve the OS temporary-directory alias (e.g. macOS /var) up front.
        self.base = Path(temporary.name).resolve()
        self.repository = self.base / 'repository'
        self.team = self.repository / '融合' / inst.SLUG
        self.team.mkdir(parents=True)
        self.install = self.base / 'pi' / 'agent'
        self.snapshot = self.team / '移植pi'
        for name, value in (('ROOT', self.team), ('REPOSITORY_ROOT', self.repository)):
            mock = patch.object(inst, name, value)
            mock.start()
            self.addCleanup(mock.stop)
        renderer = patch.object(b, 'render', return_value=dict(self.review))
        self.renderer = renderer.start()
        self.addCleanup(renderer.stop)

    def render(self):
        return inst.render_installed(self.install, self.snapshot)

    def install_tree(self):
        artifacts = self.render()
        errors, changes = inst.plan(self.install, self.snapshot, artifacts)
        self.assertEqual(errors, [])
        inst.apply_writes(self.install, self.snapshot, self.base / 'initial-backup', changes)
        self.assert_trees(artifacts)
        return artifacts

    def assert_trees(self, artifacts):
        for root in (self.install, self.snapshot):
            for rel, data in artifacts.items():
                self.assertEqual((root / rel).read_bytes(), data, str(root / rel))

    def assert_refused(self, artifacts, contains=None, install=None, snapshot=None):
        errors, changes = inst.plan(install or self.install, snapshot or self.snapshot, artifacts)
        self.assertTrue(errors)
        if contains is not None:
            self.assertTrue(any(contains in error for error in errors), errors)
        self.assertEqual(changes, [])
        return errors

    def cli(self, *extra):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            code = inst.main(['--pi-root', str(self.install),
                              '--snapshot-root', str(self.snapshot), *extra])
        return code, json.loads(output.getvalue())

    def test_fresh_install_and_same_root_rerender_are_idempotent(self):
        artifacts = self.install_tree()
        self.renderer.assert_called_with(self.team, 'pi')
        self.assertNotIn('package-manifest.json', artifacts)
        manifest = json.loads(artifacts[inst.INSTALL_MANIFEST_KEY])
        self.assertEqual(manifest['name'], inst.SLUG)
        self.assertEqual(manifest['host'], 'pi')
        self.assertEqual(manifest['status'], 'installed')
        self.assertEqual(manifest['install_root'], str(self.install))
        self.assertEqual(manifest['review_manifest_sha256'], b.sha(self.review['package-manifest.json']))
        self.assertEqual(set(manifest['files']), set(artifacts) - {inst.INSTALL_MANIFEST_KEY})
        for rel, digest in manifest['files'].items():
            self.assertEqual(b.sha(artifacts[rel]), digest)
        self.assertEqual(self.render(), artifacts)
        self.assertEqual(inst.plan(self.install, self.snapshot, self.render()), ([], []))
        self.assertEqual(inst.apply_writes(self.install, self.snapshot,
                                          self.base / 'noop-backup', []), [])
        self.assertFalse((self.base / 'noop-backup').exists())

    def test_default_cli_is_a_read_only_plan(self):
        before = set(self.base.rglob('*'))
        code, result = self.cli()
        self.assertEqual(code, 0)
        self.assertTrue(result['ok'])
        self.assertFalse(result['applied'])
        self.assertFalse(result['runtime_verified'])
        self.assertEqual(result['planned_changes'], len(self.review) * 2)
        self.assertEqual(len(result['planned_files']), result['planned_changes'])
        self.assertEqual(set(self.base.rglob('*')), before)
        self.assertIn('not a transaction', result['note'])

    def test_default_install_root_is_home_pi_agent(self):
        output = io.StringIO()
        with patch.object(Path, 'home', return_value=self.base / 'home'), contextlib.redirect_stdout(output):
            code = inst.main(['--snapshot-root', str(self.snapshot)])
        self.assertEqual(code, 0)
        result = json.loads(output.getvalue())
        self.assertTrue(result['ok'])
        self.assertIn(str(self.base / 'home' / '.pi' / 'agent' / self.rel), result['planned_files'])
        self.assertFalse((self.base / 'home').exists())

    def test_cli_apply_updates_both_trees_and_uses_history_layout(self):
        original = self.install_tree()
        changed_review = dict(self.review)
        changed_review[self.rel] = b'new PI role\n'
        review_manifest = json.loads(changed_review['package-manifest.json'])
        review_manifest['files'][self.rel] = b.sha(changed_review[self.rel])
        changed_review['package-manifest.json'] = encoded(review_manifest)
        self.renderer.return_value = changed_review
        code, result = self.cli('--apply')
        self.assertEqual(code, 0, result)
        self.assertTrue(result['applied'])
        self.assertFalse(result['runtime_verified'])
        self.assertEqual(result['planned_changes'], 4)
        history = Path(result['backups_dir'])
        self.assertEqual(history.parent, self.team / 'docs' / 'history')
        self.assertRegex(history.name, r'^\d{8}T\d{12}Z-pi-sync$')
        for area in ('installed', 'snapshot'):
            for rel in (self.rel, inst.INSTALL_MANIFEST_KEY):
                self.assertEqual((history / area / rel).read_bytes(), original[rel])
        self.assert_trees(self.render())
        self.assertEqual(self.cli()[1]['planned_changes'], 0)

    def test_install_and_snapshot_local_edits_discard_whole_plan(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'rendered update\n')
        for root, label in ((self.install, 'installation'), (self.snapshot, 'snapshot')):
            with self.subTest(tree=label):
                target = root / self.rel
                target.write_bytes(b'hand edited\n')
                self.assert_refused(updated, 'Local %s edited' % label)
                self.assertEqual(target.read_bytes(), b'hand edited\n')
                target.write_bytes(original[self.rel])

    def test_snapshot_is_guarded_by_its_own_manifest(self):
        original = self.install_tree()
        snapshot_version = restamp(original, self.rel, b'snapshot older version\n')
        for rel in (self.rel, inst.INSTALL_MANIFEST_KEY):
            (self.snapshot / rel).write_bytes(snapshot_version[rel])
        updated = restamp(original, self.rel, b'new render\n')
        self.assertEqual(inst.plan(self.install, self.snapshot, updated)[0], [])
        # Installation bytes do not authorize a mismatch with the snapshot hash.
        (self.snapshot / self.rel).write_bytes(original[self.rel])
        self.assert_refused(updated, 'Local snapshot edited')

    def test_missing_managed_files_are_repaired(self):
        artifacts = self.install_tree()
        for root in (self.install, self.snapshot):
            (root / self.rel).unlink()
        errors, changes = inst.plan(self.install, self.snapshot, artifacts)
        self.assertEqual(errors, [])
        self.assertEqual(len(changes), 2)
        inst.apply_writes(self.install, self.snapshot, self.base / 'repair-backup', changes)
        self.assert_trees(artifacts)

    def test_missing_manifests_are_repaired_and_timestamp_is_preserved(self):
        original = self.install_tree()
        for root in (self.install, self.snapshot):
            with self.subTest(tree=str(root)):
                (root / inst.INSTALL_MANIFEST_KEY).unlink()
                artifacts = self.render()
                self.assertEqual(artifacts, original)
                errors, changes = inst.plan(self.install, self.snapshot, artifacts)
                self.assertEqual(errors, [])
                self.assertEqual(len(changes), 1)
                inst.apply_writes(self.install, self.snapshot,
                                  self.base / ('repair-' + root.name), changes)
                self.assert_trees(original)

    def test_unmanaged_different_bytes_are_refused_in_both_trees(self):
        artifacts = self.render()
        for root in (self.install, self.snapshot):
            with self.subTest(tree=str(root)):
                target = root / self.rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b'unmanaged\n')
                self.assert_refused(artifacts, 'Unmanaged destination exists')
                self.assertEqual(target.read_bytes(), b'unmanaged\n')
                target.unlink()

    def test_current_render_is_accepted_without_manifest_for_resume(self):
        artifacts = self.render()
        for root in (self.install, self.snapshot):
            target = root / self.rel
            target.parent.mkdir(parents=True)
            target.write_bytes(artifacts[self.rel])
        errors, changes = inst.plan(self.install, self.snapshot, artifacts)
        self.assertEqual(errors, [])
        self.assertEqual(len(changes), len(artifacts) * 2 - 2)

    def test_bad_manifest_identity_metadata_json_and_hashes_are_refused(self):
        artifacts = self.install_tree()
        valid = json.loads(artifacts[inst.INSTALL_MANIFEST_KEY])
        mutations = [('name', 'other-team'), ('host', 'zcode'),
                     ('status', 'review-bundle-not-installed'), ('schema', True),
                     ('files', []), ('version', ''), ('installed_at', 'not-a-date'),
                     ('installed_at', '2026-01-01T00:00:00'), ('install_root', 'relative'),
                     ('review_manifest_sha256', 'x' * 64)]
        for root in (self.install, self.snapshot):
            target = root / inst.INSTALL_MANIFEST_KEY
            for key, value in mutations:
                with self.subTest(root=str(root), key=key, value=value):
                    target.write_bytes(encoded(dict(valid, **{key: value})))
                    self.assert_refused(artifacts)
            for invalid in (b'[]', b'{broken', b'\xff'):
                with self.subTest(root=str(root), invalid=invalid):
                    target.write_bytes(invalid)
                    self.assert_refused(artifacts)
            for digest in ('0' * 63, '0' * 65, 'A' * 64, 'g' * 64, '0' * 64 + '\n', 1, None):
                with self.subTest(root=str(root), digest=digest):
                    manifest = json.loads(artifacts[inst.INSTALL_MANIFEST_KEY])
                    manifest['files'][self.rel] = digest
                    target.write_bytes(encoded(manifest))
                    self.assert_refused(artifacts, 'Invalid manifest hash entry')
            target.write_bytes(artifacts[inst.INSTALL_MANIFEST_KEY])

    def test_duplicate_manifest_keys_are_refused(self):
        artifacts = self.install_tree()
        text = artifacts[inst.INSTALL_MANIFEST_KEY].decode()
        entry = '"%s": "%s"' % (self.rel, b.sha(artifacts[self.rel]))
        self.assertIn(entry, text)
        duplicate_file = text.replace(entry, entry + ', ' + entry, 1)
        duplicate_identity = text.replace('"host": "pi"', '"host": "pi", "host": "pi"', 1)
        for root in (self.install, self.snapshot):
            target = root / inst.INSTALL_MANIFEST_KEY
            for duplicate in (duplicate_file, duplicate_identity):
                with self.subTest(root=str(root), duplicate=duplicate[:30]):
                    target.write_text(duplicate)
                    self.assert_refused(artifacts, 'Duplicate manifest key')
            target.write_bytes(artifacts[inst.INSTALL_MANIFEST_KEY])

    def test_unsafe_noncanonical_stale_and_self_manifest_entries_are_refused(self):
        artifacts = self.install_tree()
        invalid = ('../outside', '/tmp/outside', 'C:/outside', 'agents/other-team.md',
                   './' + self.rel, 'agents//' + Path(self.rel).name,
                   'agents/../' + self.rel, self.rel + '/', self.rel + '\\child',
                   'skills/%s/references/./a.md' % inst.SLUG,
                   'skills/%s//a.md' % inst.SLUG, 'skills/%s/../a.md' % inst.SLUG,
                   'skills/%s/invalid\x00.md' % inst.SLUG,
                   'skills/%s/invalid\n.md' % inst.SLUG, 'skills/%s/a:b.md' % inst.SLUG,
                   'skills/%s-else/SKILL.md' % inst.SLUG,
                   'skills/%s/obsolete.md' % inst.SLUG, inst.INSTALL_MANIFEST_KEY)
        outside = self.base / 'outside'
        outside.write_bytes(b'preserve outside\n')
        for root in (self.install, self.snapshot):
            target = root / inst.INSTALL_MANIFEST_KEY
            for rel in invalid:
                with self.subTest(root=str(root), rel=rel):
                    manifest = json.loads(artifacts[inst.INSTALL_MANIFEST_KEY])
                    manifest['files'][rel] = '0' * 64
                    target.write_bytes(encoded(manifest))
                    self.assert_refused(artifacts)
            target.write_bytes(artifacts[inst.INSTALL_MANIFEST_KEY])
        self.assertEqual(outside.read_bytes(), b'preserve outside\n')

    def test_invalid_rendered_tree_never_produces_a_partial_plan(self):
        artifacts = self.render()
        for mutation in ('path', 'hash', 'missing', 'parent'):
            with self.subTest(mutation=mutation):
                invalid = dict(artifacts)
                if mutation == 'path':
                    invalid['../outside'] = b'bad'
                elif mutation == 'hash':
                    invalid[self.rel] = b'not reflected in manifest'
                elif mutation == 'missing':
                    del invalid[self.rel]
                else:
                    manifest = json.loads(invalid[inst.INSTALL_MANIFEST_KEY])
                    manifest['files']['skills/%s/references' % inst.SLUG] = '0' * 64
                    invalid[inst.INSTALL_MANIFEST_KEY] = encoded(manifest)
                self.assert_refused(invalid)
        self.assertFalse(self.install.exists())
        self.assertFalse(self.snapshot.exists())

    def test_overlapping_roots_are_refused_in_both_directions(self):
        artifacts = self.render()
        for install, snapshot in ((self.install, self.install),
                                  (self.install, self.install / 'snapshot'),
                                  (self.install, self.install.parent)):
            with self.subTest(install=str(install), snapshot=str(snapshot)):
                self.assert_refused(artifacts, 'overlap', install, snapshot)
                with self.assertRaisesRegex(ValueError, 'overlap'):
                    inst.apply_writes(install, snapshot, self.base / 'backup', [])
        self.assertFalse(self.install.exists())

    def test_repository_install_root_is_refused_by_plan_apply_and_cli(self):
        for forbidden in (self.repository, self.repository / 'elsewhere', self.team / 'install'):
            with self.subTest(root=str(forbidden)):
                artifacts = inst.render_installed(forbidden)
                self.assert_refused(artifacts, 'repository', forbidden)
                with self.assertRaisesRegex(ValueError, 'repository'):
                    inst.apply_writes(forbidden, self.snapshot, self.base / 'backup', [])
        self.install = self.team / 'install'
        self.renderer.reset_mock()
        code, result = self.cli('--apply')
        self.assertEqual(code, 1)
        self.assertFalse(result['applied'])
        self.assertEqual(result['planned_changes'], 0)
        self.renderer.assert_not_called()
        self.assertFalse(self.install.exists())

    def test_symlink_roots_ancestors_files_parents_and_manifests_are_refused(self):
        index = 0
        for tree in ('installation', 'snapshot'):
            for kind in ('root', 'ancestor', 'parent', 'file', 'dangling', 'manifest'):
                with self.subTest(tree=tree, kind=kind):
                    case = self.base / ('symlink-%d' % index)
                    index += 1
                    install, snapshot = case / 'pi' / 'agent', case / 'snapshot-parent' / 'tree'
                    artifacts = inst.render_installed(install)
                    root = install if tree == 'installation' else snapshot
                    outside = case / 'outside'
                    outside.mkdir(parents=True)
                    victim = outside / 'victim'
                    victim.write_bytes(b'outside unchanged\n')
                    if kind == 'ancestor':
                        root.parent.symlink_to(outside, target_is_directory=True)
                    elif kind == 'root':
                        root.parent.mkdir(parents=True)
                        root.symlink_to(outside, target_is_directory=True)
                    elif kind == 'parent':
                        root.mkdir(parents=True)
                        (root / 'agents').symlink_to(outside, target_is_directory=True)
                    else:
                        rel = inst.INSTALL_MANIFEST_KEY if kind == 'manifest' else self.rel
                        target = root / rel
                        target.parent.mkdir(parents=True)
                        target.symlink_to(outside / 'absent' if kind == 'dangling' else victim)
                    self.assert_refused(artifacts, 'symlink', install, snapshot)
                    self.assertEqual(victim.read_bytes(), b'outside unchanged\n')

    def test_non_regular_root_parent_and_file_are_refused(self):
        artifacts = self.render()
        self.install.parent.mkdir(parents=True)
        self.install.write_bytes(b'root is file')
        self.assert_refused(artifacts, 'directory')
        self.install.unlink()
        (self.install / 'agents').mkdir(parents=True)
        target = self.install / self.rel
        target.mkdir()
        self.assert_refused(artifacts, 'regular file')
        target.rmdir()
        if hasattr(os, 'mkfifo'):
            os.mkfifo(target)
            self.assert_refused(artifacts, 'regular file')
            target.unlink()
        (self.install / 'agents').rmdir()
        (self.install / 'agents').write_bytes(b'parent is file')
        self.assert_refused(artifacts, 'directory')

    def test_all_backups_complete_before_any_replace_and_manifests_are_last(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        errors, changes = inst.plan(self.install, self.snapshot, updated)
        self.assertEqual(errors, [])
        backup = self.base / 'update-backup'
        real_replace = Path.replace
        replaced = []

        def check_backups_then_replace(source, target):
            if not replaced:
                self.assert_trees(original)
            for area in ('installed', 'snapshot'):
                for rel in (self.rel, inst.INSTALL_MANIFEST_KEY):
                    self.assertEqual((backup / area / rel).read_bytes(), original[rel])
            replaced.append(Path(target))
            return real_replace(source, target)

        with patch.object(Path, 'replace', check_backups_then_replace):
            backups = inst.apply_writes(self.install, self.snapshot, backup, changes)
        self.assertEqual(len(backups), 4)
        self.assertEqual([p.name for p in replaced[-2:]], ['package-manifest.json'] * 2)
        self.assertTrue(all(p.name != 'package-manifest.json' for p in replaced[:-2]))
        self.assert_trees(updated)
        self.assertEqual(inst.plan(self.install, self.snapshot, updated), ([], []))

    def test_backup_failure_precedes_any_replacement(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        real_copy = inst.shutil.copy2
        calls = 0

        def fail_second_copy(*args, **kwargs):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise OSError('simulated backup failure')
            return real_copy(*args, **kwargs)

        with patch.object(inst.shutil, 'copy2', side_effect=fail_second_copy), patch.object(Path, 'replace') as replace:
            with self.assertRaisesRegex(OSError, 'backup failure'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'failed-backup', changes)
            replace.assert_not_called()
        self.assert_trees(original)

    def test_bad_backup_bytes_precede_any_replacement(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        real_copy = inst.shutil.copy2

        def corrupt_copy(source, target):
            real_copy(source, target)
            Path(target).write_bytes(b'bad backup')

        with patch.object(inst.shutil, 'copy2', side_effect=corrupt_copy), patch.object(Path, 'replace') as replace:
            with self.assertRaisesRegex(ValueError, 'Backup verification failed'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'corrupt-backup', changes)
            replace.assert_not_called()
        self.assert_trees(original)

    def test_interrupted_atomic_update_preserves_old_manifests_and_resumes(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        real_replace = Path.replace
        count = 0

        def interrupt(source, target):
            nonlocal count
            count += 1
            if count == 2:
                raise OSError('simulated atomic replace interruption')
            return real_replace(source, target)

        with patch.object(Path, 'replace', interrupt):
            with self.assertRaisesRegex(OSError, 'interruption'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'partial-backup', changes)
        for root in (self.install, self.snapshot):
            self.assertEqual((root / inst.INSTALL_MANIFEST_KEY).read_bytes(),
                             original[inst.INSTALL_MANIFEST_KEY])
            self.assertFalse(list(root.rglob('.pi-sync-*')))
        errors, remaining = inst.plan(self.install, self.snapshot, updated)
        self.assertEqual(errors, [])
        self.assertEqual(len(remaining), len(changes) - 1)
        inst.apply_writes(self.install, self.snapshot, self.base / 'resume-backup', remaining)
        self.assert_trees(updated)
        self.assertEqual(inst.plan(self.install, self.snapshot, updated), ([], []))

    def test_fresh_install_interruption_resumes_without_prior_manifests(self):
        artifacts = self.render()
        _, changes = inst.plan(self.install, self.snapshot, artifacts)
        real_replace = Path.replace
        count = 0

        def interrupt(source, target):
            nonlocal count
            count += 1
            if count == 3:
                raise OSError('fresh install interrupted')
            return real_replace(source, target)

        with patch.object(Path, 'replace', interrupt):
            with self.assertRaisesRegex(OSError, 'interrupted'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'fresh-partial', changes)
        again = self.render()
        errors, remaining = inst.plan(self.install, self.snapshot, again)
        self.assertEqual(errors, [])
        inst.apply_writes(self.install, self.snapshot, self.base / 'fresh-resume', remaining)
        self.assert_trees(again)
        self.assertEqual(self.render(), again)

    def test_interrupted_manifest_phase_resumes_with_each_tree_own_guard(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        real_replace = Path.replace
        count = 0

        def interrupt(source, target):
            nonlocal count
            count += 1
            if count == len(changes):
                raise OSError('last manifest interrupted')
            return real_replace(source, target)

        with patch.object(Path, 'replace', interrupt):
            with self.assertRaisesRegex(OSError, 'interrupted'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'manifest-partial', changes)
        errors, remaining = inst.plan(self.install, self.snapshot, updated)
        self.assertEqual(errors, [])
        self.assertEqual(len(remaining), 1)
        self.assertEqual(remaining[0][0].name, 'package-manifest.json')
        inst.apply_writes(self.install, self.snapshot, self.base / 'manifest-resume', remaining)
        self.assert_trees(updated)

    def test_backup_symlink_and_outside_write_targets_are_refused(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        outside = self.base / 'outside'
        outside.mkdir()
        alias = self.base / 'backup-alias'
        alias.symlink_to(outside, target_is_directory=True)
        for backup in (alias, self.snapshot / 'history', self.install.parent):
            with self.subTest(backup=str(backup)), self.assertRaises(ValueError):
                inst.apply_writes(self.install, self.snapshot, backup, changes)
        with self.assertRaisesRegex(ValueError, 'outside'):
            inst.apply_writes(self.install, self.snapshot, self.base / 'backup',
                              [(outside / self.rel, b'bad')])
        self.assert_trees(original)
        self.assertEqual(list(outside.iterdir()), [])

    def test_post_write_bytes_are_verified(self):
        original = self.install_tree()
        updated = restamp(original, self.rel, b'new version\n')
        _, changes = inst.plan(self.install, self.snapshot, updated)
        real_replace = Path.replace

        def corrupt_after_replace(source, target):
            result = real_replace(source, target)
            if str(target).endswith(self.rel):
                Path(target).write_bytes(b'corrupt after replacement')
            return result

        with patch.object(Path, 'replace', corrupt_after_replace):
            with self.assertRaisesRegex(ValueError, 'Post-write verification failed'):
                inst.apply_writes(self.install, self.snapshot, self.base / 'verify-backup', changes)


if __name__ == '__main__':
    unittest.main()
