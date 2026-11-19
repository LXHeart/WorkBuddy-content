"""Rolling retention of history/snapshots package-sync backups; isolated temporary roots."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import team_package as package


def stamps(root, count, start=1):
    names = [f'20200101T000000{index:06d}Z-package-sync' for index in range(start, start + count)]
    for name in names:
        (root / name / 'installed').mkdir(parents=True)
        (root / name / 'installed' / 'marker.md').write_text(name)
    return names


class PruneChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.snapshots = self.root / 'repo with spaces/fused-mp-req-team/history/snapshots'
        self.snapshots.mkdir(parents=True)

    def test_prune_keeps_newest_and_spares_manual_entries(self):
        names = stamps(self.snapshots, 6)
        manual = ['2026-10-31-before-team-rename', '20261107T123541+0800-long-session-before']
        for name in manual:
            (self.snapshots / name).mkdir()
        (self.snapshots / '20261106-direct-install.tar.gz').write_text('fixture')
        removed = package.prune_snapshots(self.snapshots.parent.parent, 3)
        self.assertEqual(removed, names[:3])
        self.assertEqual(sorted(p.name for p in self.snapshots.iterdir()),
                         sorted(names[3:] + manual + ['20261106-direct-install.tar.gz']))

    def test_prune_disabled_or_missing_root_is_noop(self):
        names = stamps(self.snapshots, 4)
        self.assertEqual(package.prune_snapshots(self.snapshots.parent.parent, 0), [])
        self.assertEqual(package.prune_snapshots(self.snapshots.parent.parent, -1), [])
        self.assertEqual(package.prune_snapshots(self.snapshots.parent.parent, 9), [])
        self.assertEqual(sorted(p.name for p in self.snapshots.iterdir()), sorted(names))
        self.assertEqual(package.prune_snapshots(self.root / 'no such team', 3), [])


class ApplyRollingChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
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
        self.entry = self.zcode / 'skills/fused-mp-req-team/SKILL.md'
        self.entry.parent.mkdir(parents=True)
        self.entry.write_text('old fixture installation')
        self.snapshots = self.team / 'history/snapshots'
        self.names = stamps(self.snapshots, 5)

    def render(self): return package.build_artifacts(self.repo, self.zcode, self.config)[0]

    def disk(self): return sorted(p.name for p in self.snapshots.iterdir())

    def test_apply_rolls_to_newest_three(self):
        pruned = []
        errors, _ = package.synchronize(self.repo, self.zcode, self.render(), True, pruned_sink=pruned)
        self.assertEqual(errors, [])
        self.assertEqual(len([n for n in self.disk() if package.SNAPSHOT_STAMP.match(n)]), 3)
        self.assertEqual(sorted(n for n in self.disk() if n in self.names), self.names[3:])
        self.assertEqual(sorted(pruned), sorted(f'fused-mp-req-team/{n}' for n in self.names[:3]))

    def test_keep_zero_disables_rolling(self):
        errors, _ = package.synchronize(self.repo, self.zcode, self.render(), True, keep_snapshots=0)
        self.assertEqual(errors, [])
        self.assertEqual(len([n for n in self.disk() if package.SNAPSHOT_STAMP.match(n)]), 6)

    def test_readonly_and_rejected_apply_never_prune(self):
        errors, _ = package.synchronize(self.repo, self.zcode, self.render())
        self.assertEqual(errors, [])
        self.assertEqual(self.disk(), self.names)
        self.assertEqual(package.synchronize(self.repo, self.zcode, self.render(), True)[0], [])
        rolled = self.disk()
        self.assertEqual(len(rolled), 3)
        self.entry.write_text(self.entry.read_text() + '\nlocal modification\n')
        errors, _ = package.synchronize(self.repo, self.zcode, self.render(), True)
        self.assertTrue(any('Local installation edited' in e for e in errors))
        self.assertEqual(self.disk(), rolled)


class PruneCliChecks(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.repo = self.root / 'repo with spaces'
        self.config = {'version': 'fixture', 'teams': {'req': {'description': 'fixture', 'agents': {
            'mp-req-analyst': {'description': 'fixture', 'label': 'analyst', 'tools': 'Read, Write'}}}}}
        tooling = self.repo / '融合/fused-mp-tooling'
        tooling.mkdir(parents=True)
        (tooling / 'package-config.json').write_text(json.dumps(self.config), encoding='utf-8')
        self.snapshots = self.repo / '融合/fused-mp-req-team/history/snapshots'
        self.snapshots.mkdir(parents=True)

    def cli(self, *extra):
        result = subprocess.run(
            [sys.executable, str(Path(package.__file__).resolve()), '--repo', str(self.repo),
             '--prune-snapshots', *extra],
            capture_output=True, text=True, check=True)
        return json.loads(result.stdout)

    def test_cli_prunes_to_keep_and_reports(self):
        names = stamps(self.snapshots, 7)
        report = self.cli('--keep-snapshots', '5', '--team', 'req')
        self.assertTrue(report['ok'])
        self.assertEqual(report['keep_snapshots'], 5)
        self.assertEqual(report['pruned_snapshots'],
                         [f'fused-mp-req-team/{n}' for n in names[:2]])
        self.assertEqual(sorted(p.name for p in self.snapshots.iterdir()), names[2:])
        self.assertEqual(self.cli('--keep-snapshots', '5', '--team', 'req')['pruned_snapshots'], [])
