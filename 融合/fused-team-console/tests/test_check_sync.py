"""check_sync.py 三方版本比对(c 项)的单测(函数级 + 一次 CLI 集成)。

全部走临时目录,不触碰真实 ~/.zcode 与仓库 融合/plugins/ 分发件。
"""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parent.parent / 'scripts'
spec = importlib.util.spec_from_file_location('check_sync', SCRIPTS / 'check_sync.py')
check_sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(check_sync)


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')


class ParseVersionTests(unittest.TestCase):
    def test_tuple_parse(self):
        self.assertEqual(check_sync.parse_version('0.3.1'), (0, 3, 1))
        self.assertEqual(check_sync.parse_version(2), (2,))

    def test_invalid_returns_none(self):
        for bad in ['x.y.z', '0.1.x', None]:
            self.assertIsNone(check_sync.parse_version(bad), bad)


class InstalledEntriesTests(unittest.TestCase):
    def test_missing_file_no_problem(self):
        entries, problems = check_sync.installed_plugin_entries('/nonexistent/ip.json')
        self.assertEqual((entries, problems), ([], []))

    def test_no_entry_no_problem(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'ip.json'
            write_json(p, {'plugins': [{'name': 'other', 'version': '9.9.9'}]})
            entries, problems = check_sync.installed_plugin_entries(str(p))
            self.assertEqual((entries, problems), ([], []))

    def test_broken_json_reports_e_problem(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'ip.json'
            p.write_text('{ not json', encoding='utf-8')
            entries, problems = check_sync.installed_plugin_entries(str(p))
            self.assertEqual(entries, [])
            self.assertEqual(len(problems), 1)
            self.assertIn('(e) installed_plugins.json 读取/解析失败', problems[0])

    def test_match_by_name_and_by_id_prefix(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / 'ip.json'
            write_json(p, {'plugins': [
                {'id': 'fused-team-console@dev-workbuddy-fusion',
                 'name': 'fused-team-console', 'version': '0.1.12'},
            ]})
            entries, _ = check_sync.installed_plugin_entries(str(p))
            self.assertEqual(len(entries), 1)
            self.assertEqual(entries[0]['version'], '0.1.12')


class CheckVersionsTests(unittest.TestCase):
    """(c) 三方比对:函数级,三方 json 均注入临时文件。"""

    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        base = Path(self.dir.name)
        self.plugin_json = base / 'plugin.json'
        self.marketplace_json = base / 'marketplace.json'
        self.installed_json = base / 'installed_plugins.json'
        write_json(self.plugin_json, {'name': 'fused-team-console', 'version': '0.3.0'})
        write_json(self.marketplace_json, {'plugins': [
            {'name': 'fused-team-console', 'version': '0.3.0'}]})
        write_json(self.installed_json, {'plugins': [
            {'id': 'fused-team-console@dev-workbuddy-fusion',
             'name': 'fused-team-console', 'version': '0.1.12'}]})

    def run_c(self):
        return check_sync.check_versions(str(self.plugin_json), str(self.marketplace_json),
                                         str(self.installed_json))

    def test_installed_behind_reports_market_update(self):
        ok, problems = self.run_c()
        self.assertIsNone(ok)
        self.assertEqual(len(problems), 1)
        self.assertIn('已装 0.1.12 落后发行版 0.3.0', problems[0])
        self.assertIn('市场更新', problems[0])

    def test_installed_equal_passes(self):
        write_json(self.installed_json, {'plugins': [
            {'name': 'fused-team-console', 'version': '0.3.0'}]})
        ok, problems = self.run_c()
        self.assertEqual(problems, [])
        self.assertIn('三方一致', ok)

    def test_installed_ahead_passes(self):
        write_json(self.installed_json, {'plugins': [
            {'name': 'fused-team-console', 'version': '0.3.1'}]})
        ok, problems = self.run_c()
        self.assertEqual(problems, [])
        self.assertIn('三方一致', ok)

    def test_installed_file_missing_falls_back_two_way(self):
        self.installed_json.unlink()
        ok, problems = self.run_c()
        self.assertEqual(problems, [])
        self.assertIn('version=0.3.0 一致', ok)

    def test_installed_broken_json_not_reported_in_c(self):
        # 读取失败由 (e) 报告,(c) 退回两方比对、不误报
        self.installed_json.write_text('{ not json', encoding='utf-8')
        ok, problems = self.run_c()
        self.assertEqual(problems, [])
        self.assertIn('version=0.3.0 一致', ok)

    def test_installed_no_entry_falls_back_two_way(self):
        write_json(self.installed_json, {'plugins': []})
        ok, problems = self.run_c()
        self.assertEqual(problems, [])
        self.assertIn('version=0.3.0 一致', ok)

    def test_plugin_marketplace_mismatch_still_reported(self):
        write_json(self.marketplace_json, {'plugins': [
            {'name': 'fused-team-console', 'version': '0.2.0'}]})
        ok, problems = self.run_c()
        self.assertIsNone(ok)
        self.assertEqual(len(problems), 1)
        self.assertIn('version 不一致', problems[0])

    def test_marketplace_missing_entry_reported(self):
        write_json(self.marketplace_json, {'plugins': []})
        ok, problems = self.run_c()
        self.assertIsNone(ok)
        self.assertEqual(len(problems), 1)
        self.assertIn('无 fused-team-console 条目', problems[0])


class CliIntegrationTests(unittest.TestCase):
    """一次 CLI 集成:插件渠道 + 已装落后 → 恰好一条 (c) 问题,行首 '  - '。"""

    def test_outdated_installed_yields_single_c_problem(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            src = base / 'src'
            (src / 'scripts').mkdir(parents=True)
            (src / 'scripts' / 'a.py').write_text('x = 1\n', encoding='utf-8')
            (src / 'SKILL.md').write_text(
                '# fused-team-console\n\n渠道登记:插件活跃(版本以 plugin.json 为准)。\n',
                encoding='utf-8')
            snap = base / 'snapshot'
            (snap / 'scripts').mkdir(parents=True)
            (snap / 'scripts' / 'a.py').write_text('x = 1\n', encoding='utf-8')
            write_json(base / 'plugin.json', {'name': 'fused-team-console', 'version': '0.3.0'})
            write_json(base / 'marketplace.json', {'plugins': [
                {'name': 'fused-team-console', 'version': '0.3.0'}]})
            write_json(base / 'installed_plugins.json', {'plugins': [
                {'id': 'fused-team-console@dev-workbuddy-fusion',
                 'name': 'fused-team-console', 'version': '0.1.12'}]})

            proc = subprocess.run(
                [sys.executable, str(SCRIPTS / 'check_sync.py'),
                 '--src-root', str(src),
                 '--installed-root', str(base / 'direct'),
                 '--snapshot-root', str(snap),
                 '--plugin-json', str(base / 'plugin.json'),
                 '--marketplace-json', str(base / 'marketplace.json'),
                 '--installed-plugins-json', str(base / 'installed_plugins.json'),
                 '--skill-md', str(src / 'SKILL.md')],
                capture_output=True, text=True)

            self.assertEqual(proc.returncode, 2, proc.stdout + proc.stderr)
            self.assertIn('共 1 个问题', proc.stdout)
            self.assertIn('  - (c) 已装 0.1.12 落后发行版 0.3.0', proc.stdout)
            self.assertIn('市场更新', proc.stdout)
            # 其余四项全绿,确认 (c) 是唯一问题来源
            self.assertIn('(a) 直装件比对:插件渠道,直装件已正确移除', proc.stdout)
            self.assertIn('(b) 真源 scripts vs 插件快照 scripts:一致', proc.stdout)
            self.assertIn('(d) 渠道登记行:登记行无写死版本号', proc.stdout)
            self.assertIn('(e) 双活遮蔽检查:插件渠道', proc.stdout)


if __name__ == '__main__':
    unittest.main()
