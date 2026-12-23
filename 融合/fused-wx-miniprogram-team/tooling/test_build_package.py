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
                        'tooling/build_package.py', *self.config['owned_runtime'],
                        *(m['local_source'] for m in self.config['members'] if 'local_source' in m)]:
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
        self.assertEqual(len(expected), len(self.config['members']))
        names = set()
        for rel, data in self.packages['codex'].items():
            if rel.suffix == '.toml':
                parsed = tomllib.loads(data.decode())
                names.add(parsed['name'])
                self.assertEqual(set(parsed), {'name', 'description', 'developer_instructions'})
                self.assertTrue(parsed['developer_instructions'].strip())
        self.assertEqual(expected, names)
        for target in ('zcode', 'claude'):
            agents = [(rel, data.decode()) for rel, data in self.packages[target].items()
                      if rel.parent.name == 'agents' and rel.suffix == '.md']
            self.assertEqual(len(agents), len(expected))
            for rel, text in agents:
                front, _ = builder.split_prompt(text)
                self.assertIn('\ntools: ', front)
                self.assertNotIn('Agent,', front)
                if target == 'zcode':
                    member = next(m for m in self.config['members'] if m['id'] == rel.stem)
                    extras = member.get('zcode_frontmatter', {})
                    for key in builder.ZCODE_FM_FIELDS:
                        if key in extras:
                            self.assertIn('\n' + key + ': ' + json.dumps(extras[key], ensure_ascii=False), front)
                        else:
                            self.assertNotIn('\n' + key + ':', front)
                else:
                    self.assertNotIn('\nmodel:', front)

    def test_invalid_member_definitions_rejected(self):
        changes = [
            lambda c: c.update(slug='another-team'),
            lambda c: c['members'].append(copy.deepcopy(c['members'][0])),
            lambda c: c['members'][0].update(phase='unknown'),
            lambda c: c['members'][0].update(id='outside-team-role'),
            lambda c: c['members'][0].update(local_source='提示词设计稿/local.md'),
            lambda c: c['members'][0].update(tools='Read, Agent'),
            lambda c: c['members'][0].update(tools='Read, Task'),
            lambda c: c['members'][0].update(tools='Read, *'),
            lambda c: c['members'][0].update(responsibility_scope=['invalid']),
        ]
        for change in changes:
            config = copy.deepcopy(self.config)
            change(config)
            with self.subTest(config=config['members'][0]), self.assertRaises(ValueError):
                builder.validate_config(self.root, config)

    def test_owned_slice_rules_propagate_to_all_hosts_and_phase_links(self):
        with self.fixture() as root:
            config = json.loads((root / 'package-config.json').read_text())
            before, _ = builder.render_all(root, config)
            upstream_lock = builder.current_lock(root, config)
            reference = Path('references/business-quality.md')
            (root / reference).write_text((root / reference).read_text() + '\nLocal validation revision.\n')
            after, _ = builder.render_all(root, config)
            self.assertEqual(upstream_lock, builder.current_lock(root, config))
            for host in builder.TARGETS:
                prefix = Path() if host == 'portable' else Path('skills') / config['slug']
                self.assertNotEqual(before[host][prefix / reference], after[host][prefix / reference])
                for key, (target, _) in builder.PHASE_GUIDANCE.items():
                    phase_file = prefix / 'phases' / key
                    targets = [m[2] for m in builder.LINK.finditer(after[host][phase_file].decode())]
                    route = '../../../references/' + target
                    self.assertIn(route, targets)
                    resolved = (root / phase_file.parent / route).resolve().relative_to(root.resolve())
                    self.assertIn(resolved, after[host])
                manifest = json.loads(after[host][Path('package-manifest.json')])
                self.assertEqual(manifest['files'][str(prefix / reference)], builder.sha(after[host][prefix / reference]))

    def test_concurrency_policy_requires_user_input_without_package_default_or_cap(self):
        builder.validate_config(self.root, self.config)
        invalid = [None, {}, {'default_total': 3, 'max_active_children': 2, 'includes_root': True}]
        for key, value in [('source', 'last_execution'), ('ask_if_unspecified', False),
                           ('ask_if_unspecified', 1), ('includes_root', False),
                           ('includes_root', 1), ('default_total', 3), ('max_active_children', 2)]:
            policy = copy.deepcopy(self.config['concurrency'])
            policy[key] = value
            invalid.append(policy)
        for policy in invalid:
            config = copy.deepcopy(self.config)
            config['concurrency'] = policy
            with self.subTest(policy=policy), self.assertRaisesRegex(ValueError, 'concurrency'):
                builder.validate_config(self.root, config)

    def test_local_source_and_tools_generate_all_hosts_without_lock_refresh(self):
        with self.fixture() as root:
            config = copy.deepcopy(self.config)
            member = {'phase': 'dev', 'id': 'fused-wx-miniprogram-dev-fixture-specialist',
                      'label': 'Fixture specialist', 'local_source': '提示词设计稿/fixture-specialist.md',
                      'tools': 'Read, Write', 'responsibility_scope': 'Own exactly the requested fixture task.'}
            config['members'].append(member)
            source = root / member['local_source']
            source.write_text('---\nname: fixture\n---\n\nUnique local wording. [Rules](../references/runtime.md)\n')
            before_lock = builder.current_lock(root, config)
            packages, _ = builder.render_all(root, config)
            member_path = Path('members') / (member['id'] + '.md')
            self.assertIn(b'Unique local wording.', packages['portable'][member_path])
            self.assertIn(b'Own exactly', packages['portable'][member_path])
            manifest = json.loads(packages['portable'][Path('package-manifest.json')])
            self.assertIn(member['local_source'], manifest['source_files'])
            self.assertNotIn(member['local_source'], before_lock['files'])
            self.assertIn(Path('agents') / (member['id'] + '.toml'), packages['codex'])
            self.assertIn(b'tools: Read, Write', packages['zcode'][Path('agents') / (member['id'] + '.md')])
            source.write_text(source.read_text() + '\nA revised local responsibility.\n')
            after, _ = builder.render_all(root, config)
            self.assertEqual(before_lock, builder.current_lock(root, config))
            self.assertNotEqual(packages['portable'][member_path], after['portable'][member_path])
            next_manifest = json.loads(after['portable'][Path('package-manifest.json')])
            self.assertNotEqual(manifest['source_files'][member['local_source']],
                                next_manifest['source_files'][member['local_source']])

    def test_local_source_paths_and_duplicate_sources_rejected(self):
        with self.fixture() as root:
            for path in ('../outside.md', '/tmp/outside.md', 'references/runtime.md'):
                config = copy.deepcopy(self.config)
                member = config['members'][0]
                member.pop('source_id', None)
                member.update(local_source=path, tools='Read')
                with self.subTest(path=path), self.assertRaises(ValueError):
                    builder.validate_config(root, config)
            outside = root.parent / 'outside.md'
            outside.write_text('outside')
            alias = root / '提示词设计稿/escape.md'
            alias.symlink_to(outside)
            config['members'][0]['local_source'] = str(alias.relative_to(root))
            with self.assertRaisesRegex(ValueError, 'escapes team'):
                builder.validate_config(root, config)
            config = copy.deepcopy(self.config)
            duplicate = copy.deepcopy(config['members'][0])
            duplicate['id'] += '-duplicate'
            config['members'].append(duplicate)
            with self.assertRaisesRegex(ValueError, 'Duplicate member source'):
                builder.validate_config(root, config)

    def test_owned_concurrency_keeps_upstream_links_closed(self):
        self.assertIn('references/concurrency.md', self.config['owned_runtime'])
        self.assertNotIn('../fused-mp-tooling/concurrency.md',
                         builder.current_lock(self.root, self.config)['files'])
        for phase in builder.PHASES:
            text = self.packages['portable'][Path('phases') / phase / 'references/runtime.md'].decode()
            self.assertIn('../../../references/concurrency.md', text)
        for member in self.config['members']:
            text = self.packages['portable'][Path('members') / (member['id'] + '.md')].decode()
            self.assertIn('../references/task-slicing.md', text)
            self.assertIn('../references/evidence-boundaries.md', text)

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
