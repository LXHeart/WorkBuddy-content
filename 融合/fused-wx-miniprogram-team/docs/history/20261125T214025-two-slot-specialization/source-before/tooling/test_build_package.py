"""Verify packaging boundaries and failure behavior, not natural-language quality."""
import contextlib
import copy
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import tomllib
import unittest

SPEC = importlib.util.spec_from_file_location('wx_builder', Path(__file__).with_name('build_package.py'))
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)


class PackageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.root = builder.ROOT
        cls.config = json.loads((cls.root / 'package-config.json').read_text())
        cls.packages, cls.stats = builder.render_all(cls.root, cls.config)

    @contextlib.contextmanager
    def fixture(self):
        with tempfile.TemporaryDirectory(prefix='wx-team-package-') as temporary:
            parent = Path(temporary) / '融合'
            root = parent / self.root.name
            root.mkdir(parents=True)
            for rel in ['package-config.json', 'sources.lock.json', '提示词设计稿/wx-lead.md',
                        'tooling/build_package.py', *self.config['owned_runtime']]:
                dest = root / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(self.root / rel, dest)
            lock = json.loads((self.root / 'sources.lock.json').read_text())
            for rel in lock['files']:
                dest = root / rel
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(self.root / rel, dest)
            yield root

    def test_roles_and_host_schemas(self):
        expected = {m['id'] for m in self.config['members']}
        self.assertEqual(len(expected), 19)
        names = set()
        for rel, data in self.packages['codex'].items():
            if rel.suffix == '.toml':
                parsed = tomllib.loads(data.decode())
                names.add(parsed['name'])
                self.assertEqual(set(parsed), {'name', 'description', 'developer_instructions'})
                self.assertTrue(parsed['developer_instructions'].strip())
        self.assertEqual(expected, names)
        for target in ('zcode', 'claude'):
            agents = [data.decode() for rel, data in self.packages[target].items()
                      if rel.parent.name == 'agents' and rel.suffix == '.md']
            self.assertEqual(len(agents), 19)
            for text in agents:
                front, _ = builder.split_prompt(text)
                self.assertIn('\ntools: ', front)
                self.assertNotIn('Agent,', front)
                if target == 'zcode':
                    # 席位级 zcode_frontmatter 注入(2026-11-22 起,经 fused-team-console 纳管)
                    self.assertIn('\nmodel: "', front)
                    self.assertIn('\nthoughtLevel: "', front)
                else:
                    self.assertNotIn('\nmodel:', front)

    def test_all_runtime_links_closed_after_relocation(self):
        with self.fixture() as root:
            packages, stats = builder.render_all(root, self.config)
            for target, files in packages.items():
                original = {k: v for k, v in self.packages[target].items() if k.name != 'package-manifest.json'}
                actual = {k: v for k, v in files.items() if k.name != 'package-manifest.json'}
                self.assertEqual(original, actual, target)
                self.assertTrue(stats[target]['runtime_closed'])
                self.assertNotIn(str(self.root).encode(), b''.join(actual.values()))

    def test_upstream_change_stops_before_any_generation_write(self):
        with self.fixture() as root:
            source = root.parent / 'fused-mp-test-team/references/defects.md'
            source.write_text(source.read_text() + '\nchanged upstream\n')
            with self.assertRaisesRegex(ValueError, 'Upstream sources changed'):
                builder.render_all(root, self.config)
            self.assertFalse((root / 'SKILL.md').exists())

    def test_unmapped_dependency_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Unmapped runtime dependency'):
            builder.rewrite_links('[outside](../unknown.md)', Path('/source/a.md'), Path('/out/a.md'), {})

    def test_changed_generated_file_blocks_all_writes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            packages = {'portable': copy.deepcopy(self.packages['portable'])}
            builder.write_or_check(root, packages, True, self.config['owned_runtime'])
            victim = root / 'members' / (self.config['members'][0]['id'] + '.md')
            victim.write_text(victim.read_text() + '\nlocal edit\n')
            next_output = copy.deepcopy(packages)
            next_output['portable'][Path('new-output.md')] = b'new'
            with self.assertRaisesRegex(ValueError, 'reconcile before writing'):
                builder.write_or_check(root, next_output, True, self.config['owned_runtime'])
            self.assertFalse((root / 'new-output.md').exists())

    def test_idempotence_and_hashes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            builder.write_or_check(root, self.packages, True, self.config['owned_runtime'])
            self.assertEqual(builder.write_or_check(root, self.packages), [])
            for target, files in self.packages.items():
                manifest = json.loads(files[Path('package-manifest.json')])
                self.assertFalse(manifest['runtime_verified'])
                self.assertFalse(manifest['installed'])
                for rel, digest in manifest['files'].items():
                    self.assertEqual(builder.sha(files[Path(rel)]), digest)

    def test_path_traversal_and_symlink_escape_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / 'team'
            root.mkdir()
            outside = Path(temporary) / 'outside'
            outside.mkdir()
            (root / 'escape').symlink_to(outside, target_is_directory=True)
            for rel in (Path('../outside/x'), Path('/tmp/x'), Path('escape/x')):
                with self.assertRaises(ValueError):
                    builder.safe_path(root, rel)

    def test_untracked_output_not_overwritten(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / 'SKILL.md').write_text('user content')
            with self.assertRaisesRegex(ValueError, 'untracked output'):
                builder.write_or_check(root, {'portable': {Path('SKILL.md'): b'new'}}, True)
            self.assertEqual((root / 'SKILL.md').read_text(), 'user content')

    def test_host_root_symlink_cannot_write_outside_team(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / 'team'
            outside = Path(temporary) / 'old-skill'
            (root / '适配包').mkdir(parents=True)
            outside.mkdir()
            (root / '适配包/codex').symlink_to(outside, target_is_directory=True)
            with self.assertRaisesRegex(ValueError, 'base escapes team'):
                builder.write_or_check(root, {'codex': {Path('SKILL.md'): b'new'}}, True)
            self.assertFalse((outside / 'SKILL.md').exists())


if __name__ == '__main__':
    unittest.main()
