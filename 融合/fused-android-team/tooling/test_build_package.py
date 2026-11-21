import importlib.util
import json
from pathlib import Path
import tempfile
import tomllib
import unittest

spec = importlib.util.spec_from_file_location('builder', Path(__file__).with_name('build_package.py'))
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)


class BundleTests(unittest.TestCase):
    def test_host_formats_and_runtime_closure(self):
        for host in b.HOSTS:
            artifacts = b.render(b.ROOT, host)
            manifest = json.loads(artifacts['package-manifest.json'])
            agents = [p for p in artifacts if p.startswith('agents/')]
            self.assertEqual(len(agents), len(b.check_source(b.ROOT)['roles']))
            for p, data in artifacts.items():
                self.assertNotIn(b'/Users/LXH', data)
                if p != 'package-manifest.json':
                    self.assertEqual(b.sha(data), manifest['files'][p])
                if p.endswith('.toml'):
                    role = tomllib.loads(data.decode())
                    self.assertEqual(set(role), {'name', 'description', 'developer_instructions'})
                    self.assertEqual(role['name'], Path(p).stem)
            self.assertFalse(manifest['runtime_verified'])

    def test_relocated_bundle_links(self):
        with tempfile.TemporaryDirectory(prefix='android bundle ') as directory:
            for host in b.HOSTS:
                dest = Path(directory) / 'arbitrary install root' / host
                data = b.render(b.ROOT, host)
                b.write_bundle(dest, data)
                for name, contents in data.items():
                    if name.endswith('.toml'):
                        text = tomllib.loads(contents.decode())['developer_instructions']
                    elif name.endswith('.md'):
                        text = contents.decode()
                    else:
                        continue
                    for raw in b.LINK.findall(text):
                        target = b.destination(raw, dest / name)
                        if target:
                            self.assertTrue(target.is_file(), f'{name}: {raw}')
                            self.assertTrue(target.is_relative_to(dest.resolve()))

    def test_repeat_build_preserves_extra_files(self):
        with tempfile.TemporaryDirectory() as directory:
            dest = Path(directory) / 'codex'
            data = b.render(b.ROOT, 'codex')
            b.write_bundle(dest, data)
            (dest / 'user-note.txt').write_text('keep')
            b.write_bundle(dest, data)
            self.assertEqual((dest / 'user-note.txt').read_text(), 'keep')
            self.assertTrue(all((dest / name).read_bytes() == blob for name, blob in data.items()))

    def test_local_edit_and_missing_file_rejected_before_write(self):
        for mode in ['modified', 'missing']:
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                dest = Path(directory) / 'zcode'
                data = b.render(b.ROOT, 'zcode')
                b.write_bundle(dest, data)
                p = dest / 'skills/fused-android-team/SKILL.md'
                if mode == 'modified':
                    p.write_text('user edit')
                else:
                    p.unlink()
                before = {str(x.relative_to(dest)): x.read_bytes() for x in dest.rglob('*') if x.is_file()}
                with self.assertRaises(ValueError):
                    b.write_bundle(dest, data)
                after = {str(x.relative_to(dest)): x.read_bytes() for x in dest.rglob('*') if x.is_file()}
                self.assertEqual(before, after)

    def test_nonempty_unmanaged_destination_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory)
            (p / 'user.txt').write_text('keep')
            with self.assertRaises(ValueError):
                b.write_bundle(p, b.render(b.ROOT, 'claude'))
            self.assertEqual(list(p.iterdir()), [p / 'user.txt'])

    def test_symlink_output_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            p = Path(directory)
            (p / 'outside').mkdir()
            (p / 'dest').symlink_to(p / 'outside', target_is_directory=True)
            with self.assertRaises(ValueError):
                b.write_bundle(p / 'dest', b.render(b.ROOT, 'codex'))
            self.assertEqual(list((p / 'outside').iterdir()), [])


if __name__ == '__main__':
    unittest.main()
