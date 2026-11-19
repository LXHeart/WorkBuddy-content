"""Behavior tests for explicit file baselines. All data stays in temporary roots."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parent.parent / 'fused-mp-dev-team/scripts/baseline_manifest.py'
spec = importlib.util.spec_from_file_location('baseline_manifest', SCRIPT)
baseline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(baseline)


class BaselineChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.project = self.root / 'project space'
        self.project.mkdir()
        (self.project / 'a.txt').write_bytes(b'first\r\n')
        (self.project / '中文.txt').write_bytes(b'last\n')
        self.names = ['中文.txt', 'a.txt']

    def test_known_digest_order_and_cross_root(self):
        result = baseline.capture(self.project, self.names)
        expected = '\n'.join(name + ':' + hashlib.sha256((self.project / name).read_bytes()).hexdigest()
                             for name in ['a.txt', '中文.txt'])
        self.assertEqual(result['aggregate_sha256'], hashlib.sha256(expected.encode()).hexdigest())
        self.assertEqual(result, baseline.capture(self.project, self.names[::-1]))
        other = self.root / 'second'; other.mkdir()
        for name in self.names:
            (other / name).write_bytes((self.project / name).read_bytes())
        self.assertEqual(result['aggregate_sha256'], baseline.capture(other, self.names)['aggregate_sha256'])

    def test_verify_change_and_no_content_disclosure(self):
        old = baseline.capture(self.project, self.names)
        self.assertTrue(baseline.verify(self.project, old)['ok'])
        (self.project / 'a.txt').write_bytes(b'sensitive example changed')
        result = baseline.verify(self.project, old)
        self.assertFalse(result['ok'])
        self.assertEqual(result['changed_files'], ['a.txt'])
        self.assertNotIn('sensitive example', json.dumps(result))

    def test_reject_bad_scopes(self):
        for paths in [[], ['../a.txt'], ['/a.txt'], ['a.txt', 'a.txt'], ['a.txt\n'], ['x//y'], ['./a.txt'], ['x\\y'], ['.'], [3]]:
            with self.subTest(paths=paths), self.assertRaises(ValueError):
                baseline.capture(self.project, paths)
        with self.assertRaises(OSError):
            baseline.capture(self.project, ['missing'])
        with self.assertRaises(ValueError):
            baseline.capture(self.root, ['project space'])

    def test_symlink_files_and_parent_directories_rejected(self):
        (self.project / 'linked').symlink_to(self.project / 'a.txt')
        (self.project / 'parent').symlink_to(self.root, target_is_directory=True)
        for name in ['linked', 'parent/project space/a.txt']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                baseline.capture(self.project, [name])

    def test_manifest_corruption_and_missing_file_fail_closed(self):
        old = baseline.capture(self.project, self.names)
        for key, value in [('schema', 'future'), ('algorithm', 'guess'), ('aggregate_sha256', '0' * 64), ('files', []), ('files', [{'path': '../out'}])]:
            bad = copy.deepcopy(old); bad[key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                baseline.verify(self.project, bad)
        (self.project / 'a.txt').unlink()
        with self.assertRaises(OSError):
            baseline.verify(self.project, old)

    def test_change_during_capture_rejected(self):
        original = baseline.signature
        calls = 0
        def changing(path):
            nonlocal calls
            calls += 1
            value = original(path)
            return value if calls == 1 else (*value[:-1], value[-1] + 1)
        with patch.object(baseline, 'signature', side_effect=changing), self.assertRaises(ValueError):
            baseline.capture(self.project, ['a.txt'])

    def test_cli_exit_codes_and_read_only(self):
        files = self.root / 'files.json'; files.write_text(json.dumps(self.names))
        command = [sys.executable, str(SCRIPT), '--root', str(self.project)]
        result = subprocess.run([*command, '--files', str(files)], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)
        manifest = self.root / 'manifest.json'; manifest.write_text(result.stdout)
        self.assertEqual(subprocess.run([*command, '--verify', str(manifest)], capture_output=True).returncode, 0)
        (self.project / 'a.txt').write_bytes(b'changed')
        self.assertEqual(subprocess.run([*command, '--verify', str(manifest)], capture_output=True).returncode, 1)
        (self.project / 'a.txt').unlink()
        result = subprocess.run([*command, '--verify', str(manifest)], capture_output=True)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, b'')
        self.assertEqual(sorted(p.name for p in self.project.iterdir()), ['中文.txt'])


if __name__ == '__main__':
    unittest.main()
