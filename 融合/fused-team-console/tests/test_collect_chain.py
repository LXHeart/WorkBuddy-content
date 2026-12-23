"""collect.py 降级链透传与 quota 提示的单测(函数级 + CLI 集成)。

不触碰真实 ~/.zcode 与真源 config:android_spec/collect_config 均以显式参数注入。
另覆盖 v0.3.1 修复:--last-call 席位名归一与裸短名拒绝、config 解析失败诊断键、
wx 适配包缺席位标记、manifest 双 schema、内存 sqlite 使用量、file: URI 转义、
五团 short 撞名的显示名限定。
"""
import importlib.util
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parent.parent / 'scripts'
spec = importlib.util.spec_from_file_location('collect', SCRIPTS / 'collect.py')
collect = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collect)


class QuotaFlagTests(unittest.TestCase):
    def test_quota_words_flagged(self):
        for msg in ['insufficient balance', '账号额度已耗尽', 'Arrears detected',
                    'quota exceeded for this key', '余额不足', 'current quota']:
            self.assertTrue(collect.quota_flag(msg), msg)

    def test_rate_limit_not_flagged(self):
        for msg in ['429 Too Many Requests', 'rate limit exceeded, retry later',
                    'connection reset', 'timeout after 30s']:
            self.assertFalse(collect.quota_flag(msg), msg)

    def test_none_and_empty(self):
        self.assertFalse(collect.quota_flag(None))
        self.assertFalse(collect.quota_flag(''))


class FallbackPositionTests(unittest.TestCase):
    def test_positions(self):
        chain = [{'model': 'a/b'}, {'model': 'c/d'}]
        self.assertIsNone(collect.fallback_position([], None))            # 未配链
        self.assertEqual(collect.fallback_position(chain, None), -1)      # 主模型
        self.assertEqual(collect.fallback_position(chain, {'activeIndex': 0}), 0)
        self.assertEqual(collect.fallback_position(chain, {'activeIndex': 1}), 1)
        self.assertIsNone(collect.fallback_position(chain, {'activeIndex': 9}))   # 越界=不可判定


class AndroidSpecPassthroughTests(unittest.TestCase):
    def test_roles_chain_and_state_carried(self):
        acfg = {'name': 'fused-android-team', 'roles': [{
            'id': 'android-fixture', 'title': 'T', 'nickname': 'N', 'description': 'd',
            'zcode_frontmatter': {'model': 'p/m'},
            'fallbackChain': [{'model': 'p/b', 'thoughtLevel': 'max'}],
            'fallbackState': {'primary': {'model': 'p/m'}, 'activeIndex': 0,
                              'degradedAt': '2026-11-22T00:00:00', 'reason': 't'},
        }]}
        spec_face = collect.android_spec(acfg)
        seat = spec_face['agents']['android-fixture']
        self.assertEqual(seat['fallbackChain'][0]['model'], 'p/b')
        self.assertEqual(seat['fallbackState']['activeIndex'], 0)


class WxSpecPassthroughTests(unittest.TestCase):
    def _fixture(self, tmp):
        seat_id = 'fused-wx-miniprogram-dev-qa'
        root = Path(tmp) / 'wx-team'
        bundle = root / '适配包' / 'zcode' / 'agents'
        bundle.mkdir(parents=True)
        fm = ('---\nname: %s\ndescription: "QA 席位夹具"\n'
              'tools: Read, Write\nmodel: "p/m"\nthoughtLevel: "high"\n---\n\n正文\n') % seat_id
        (bundle / (seat_id + '.md')).write_text(fm, encoding='utf-8')
        wcfg = {'slug': 'fused-wx-miniprogram-team', 'description': 'wx 夹具团', 'members': [{
            'id': seat_id, 'label': 'QA', 'zcode_frontmatter': {'model': 'p/m', 'thoughtLevel': 'high'},
            'fallbackChain': [{'model': 'p/b', 'thoughtLevel': 'max'}],
            'fallbackState': {'primary': {'model': 'p/m'}, 'activeIndex': 0,
                              'degradedAt': '2026-11-22T00:00:00', 'reason': 't'},
        }, {'id': 'not-wx-prefix', 'label': 'x'}]}
        return wcfg, root

    def test_members_chain_state_and_frontmatter_carried(self):
        with tempfile.TemporaryDirectory() as tmp:
            wcfg, root = self._fixture(tmp)
            spec_face, missing = collect.wx_spec(wcfg, str(root))
            self.assertEqual(missing, [])
            seat = spec_face['agents']['fused-wx-miniprogram-dev-qa']
            self.assertEqual(seat['description'], 'QA 席位夹具')
            self.assertEqual(seat['tools'], 'Read, Write')
            self.assertEqual(seat['fallbackChain'][0]['model'], 'p/b')
            self.assertEqual(seat['fallbackState']['activeIndex'], 0)
            self.assertNotIn('bundle_missing', seat)               # 适配包在的席位无标记
            self.assertNotIn('not-wx-prefix', spec_face['agents'])   # 非 wx 前缀 id 不入团

    def test_bundle_dir_missing_returns_none(self):
        wcfg = {'slug': 'fused-wx-miniprogram-team', 'members': [
            {'id': 'fused-wx-miniprogram-dev-qa', 'zcode_frontmatter': {'model': 'p/m'}}]}
        spec_face, missing = collect.wx_spec(wcfg, '/nonexistent-wx-root')
        self.assertIsNone(spec_face)
        self.assertEqual(missing, [])

    def test_seat_md_missing_keeps_seat_with_flag(self):
        """个别席位适配包 md 缺失:席位保留(空 description/tools+bundle_missing),不再静默跳过。"""
        with tempfile.TemporaryDirectory() as tmp:
            wcfg, root = self._fixture(tmp)
            gone = 'fused-wx-miniprogram-dev-ops'
            wcfg['members'].append({'id': gone, 'label': 'OPS',
                                    'zcode_frontmatter': {'model': 'p/m'}})
            spec_face, missing = collect.wx_spec(wcfg, str(root))
            self.assertEqual(missing, [gone])
            seat = spec_face['agents'][gone]
            self.assertEqual(seat['description'], '')
            self.assertEqual(seat['tools'], '')
            self.assertTrue(seat['bundle_missing'])


def make_usage_db():
    """内存 sqlite 夹具:覆盖 collect_usage/collect_flow 实际查询到的全部列。"""
    db = sqlite3.connect(':memory:')
    db.execute('CREATE TABLE session (id TEXT PRIMARY KEY, parent_id TEXT, title TEXT, '
               'directory TEXT, project_id TEXT)')
    db.execute('CREATE TABLE model_usage (id INTEGER PRIMARY KEY, session_id TEXT, '
               'agent TEXT, provider_id TEXT, model_id TEXT, input_tokens INT, '
               'output_tokens INT, reasoning_tokens INT, computed_total_tokens INT, '
               'duration_ms INT, status TEXT, started_at INT, completed_at INT, '
               'error_message TEXT)')
    return db


class ManifestHashesTests(unittest.TestCase):
    """load_manifest_hashes 的 list/dict 双 schema 与损坏 manifest。"""

    def _skills_root(self, tmp, body):
        root = Path(tmp) / 'skills' / 'fused-mp-dev-team'
        root.mkdir(parents=True)
        (root / 'package-manifest.json').write_text(body, encoding='utf-8')
        return str(Path(tmp) / 'skills')

    def test_list_schema(self):
        with tempfile.TemporaryDirectory() as tmp:
            skills = self._skills_root(tmp, json.dumps({'files': [
                {'path': 'agents/fused-mp-dev-qa.md', 'sha256': 'aa'},
                {'path': 1, 'sha256': 'bb'},          # 非 str path 条目跳过
                {'path': 'other.md', 'sha256': None},  # 非 str sha 条目跳过
            ]}))
            hashes, mpath = collect.load_manifest_hashes(skills, 'dev')
            self.assertEqual(hashes, {'agents/fused-mp-dev-qa.md': 'aa'})
            self.assertTrue(mpath.endswith('package-manifest.json'))

    def test_dict_schema(self):
        with tempfile.TemporaryDirectory() as tmp:
            skills = self._skills_root(tmp, json.dumps(
                {'files': {'agents/a.md': 'cc', 'agents/bad.md': 2}}))
            hashes, _ = collect.load_manifest_hashes(skills, 'dev')
            self.assertEqual(hashes, {'agents/a.md': 'cc'})

    def test_corrupt_manifest_returns_none(self):
        with tempfile.TemporaryDirectory() as tmp:
            skills = self._skills_root(tmp, 'not-json{{{')
            hashes, _ = collect.load_manifest_hashes(skills, 'dev')
            self.assertIsNone(hashes)

    def test_missing_manifest_returns_none(self):
        hashes, _ = collect.load_manifest_hashes('/nonexistent-skills', 'dev')
        self.assertIsNone(hashes)


class CollectUsageTests(unittest.TestCase):
    """collect_usage 用内存 sqlite:AGENT_PREFIXES 匹配、config 缺席席位兜底。"""

    def _config_face(self):
        return {'teams': [{'team': 'dev', 'seats': [
            {'agent': 'fused-mp-dev-qa', 'short': 'dev-qa'}]}]}

    def test_prefix_match_and_absent_seat_fallback(self):
        db = make_usage_db()
        rows = [
            # (session_id, agent, provider, model, tokens, started_at, status, error, completed_at)
            ('s1', 'zcode-fused-mp-dev-qa', 'p', 'm', 100, 1737648000000, 'ok', None, 1737648000100),
            ('s1', 'zcode-fused-mp-dev-qa', 'p', 'm', 150, 1737734400000, 'error', '账号额度已耗尽', 1737734400100),
            ('s1', 'zcode-fused-wx-miniprogram-orphan', 'p', 'w', 50, 1737648000000, 'ok', None, 1737648000100),
            ('s1', 'unrelated-agent', 'p', 'x', 999, 1737648000000, 'ok', None, 1737648000100),
        ]
        for sid, agent, prov, model, tok, at, status, err, done in rows:
            db.execute('INSERT INTO model_usage (session_id, agent, provider_id, model_id, '
                       'computed_total_tokens, started_at, completed_at, status, '
                       'error_message, duration_ms) VALUES (?,?,?,?,?,?,?,?,?,?)',
                       (sid, agent, prov, model, tok, at, done, status, err, 10))
        home = os.path.expanduser('~')
        # 目录归并口径见 project_root 文档串:家目录下一级视为项目根
        db.execute('INSERT INTO session VALUES (?,?,?,?,?)',
                   ('s1', None, 't', home + '/claude/temp/docs/x', 'proj'))
        db.commit()
        usage = collect.collect_usage(db, self._config_face(), errors_n=5)
        seats = usage['seats']
        seat = seats['fused-mp-dev-qa']
        self.assertEqual(seat['calls'], 2)
        self.assertEqual(seat['errors'], 1)
        self.assertEqual(seat['total_tok'], 250)
        self.assertEqual(seat['by_model'], [{'m': 'p/m', 'c': 2, 't': 250}])
        self.assertEqual(seat['by_project'][0]['p'], home + '/claude/temp')  # 归并到项目根
        self.assertEqual(len(seat['recent_errors']), 1)
        self.assertTrue(seat['recent_errors'][0]['quota'])             # 额度类错误提示
        # config 缺席席位兜底:库里有、config 没有的席位仍入结果
        self.assertEqual(seats['fused-wx-miniprogram-orphan']['calls'], 1)
        # 前缀不匹配的其他 agent 不入结果
        self.assertNotIn('unrelated-agent', seats)
        self.assertEqual(usage['overall']['calls'], 3)
        self.assertEqual(usage['projects'][0]['id'], home + '/claude/temp')

    def test_db_none_returns_empty(self):
        """db 不可用时直接返回空壳(不聚合、不占位)。"""
        usage = collect.collect_usage(None, self._config_face(), errors_n=5)
        self.assertEqual(usage['seats'], {})
        self.assertEqual(usage['projects'], [])


class OpenDbRoTests(unittest.TestCase):
    """open_db_ro 的 file: URI 转义:含 '?' '#' 的路径必须连对库,不得静默连错。"""

    def test_question_mark_path_connects_right_db(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / 'q?mark#tag.sqlite'
            w = sqlite3.connect(str(db_path))
            w.execute('CREATE TABLE t (v TEXT)')
            w.execute("INSERT INTO t VALUES ('right-db')")
            w.commit()
            w.close()
            ro = collect.open_db_ro(str(db_path))
            self.assertIsNotNone(ro)
            self.assertEqual(ro.execute('SELECT v FROM t').fetchone()[0], 'right-db')
            ro.close()

    def test_missing_file_returns_none(self):
        self.assertIsNone(collect.open_db_ro('/nonexistent/q.sqlite'))


class SeatDisplayNamesTests(unittest.TestCase):
    """五团内 short 撞名带团限定前缀;models.in_use_by 与 flow 派发点直接消费该字符串。"""

    def _config_face(self):
        return {'teams': [
            {'team': 'dev', 'seats': [
                {'agent': 'fused-mp-dev-qa', 'short': 'dev-qa', 'team': 'dev',
                 'installed': {'model': 'p/m'}}]},
            {'team': 'wx', 'seats': [
                {'agent': 'fused-wx-miniprogram-dev-qa', 'short': 'dev-qa', 'team': 'wx',
                 'installed': {'model': 'p/m'}}]},
            {'team': 'android', 'seats': [
                {'agent': 'fused-android-architect', 'short': 'android-architect',
                 'team': 'android', 'installed': {'model': 'p/w'}}]},
        ]}

    def test_collision_gets_team_qualifier(self):
        d = collect.seat_display_names(self._config_face())
        self.assertEqual(d['fused-mp-dev-qa'], 'dev:dev-qa')
        self.assertEqual(d['fused-wx-miniprogram-dev-qa'], 'wx:dev-qa')
        self.assertEqual(d['fused-android-architect'], 'android-architect')  # 不撞名保持 short

    def test_models_in_use_by_uses_display(self):
        items = collect.collect_models(None, '/nonexistent-provider.json',
                                       self._config_face(), {})
        by_value = {i['value']: i for i in items}
        self.assertEqual(by_value['p/m']['in_use_by'], ['dev:dev-qa', 'wx:dev-qa'])
        self.assertEqual(by_value['p/w']['in_use_by'], ['android-architect'])

    def test_flow_dispatch_uses_display_and_absent_fallback(self):
        db = make_usage_db()
        db.execute('INSERT INTO session VALUES (?,?,?,?,?)',
                   ('p1', None, '主会话', '/tmp/proj', 'proj'))
        db.execute('INSERT INTO session VALUES (?,?,?,?,?)',
                   ('c1', 'p1', '派发1', '/tmp/proj', 'proj'))
        db.execute('INSERT INTO session VALUES (?,?,?,?,?)',
                   ('c2', 'p1', '派发2', '/tmp/proj', 'proj'))
        db.execute('INSERT INTO session VALUES (?,?,?,?,?)',
                   ('c3', 'p1', '派发3', '/tmp/proj', 'proj'))
        for sid, agent in (('c1', 'zcode-fused-mp-dev-qa'),
                           ('c2', 'zcode-fused-wx-miniprogram-dev-qa'),
                           ('c3', 'zcode-fused-mp-test-ghost')):
            db.execute('INSERT INTO model_usage (session_id, agent, provider_id, model_id, '
                       'started_at, completed_at, status) VALUES (?,?,?,?,?,?,?)',
                       (sid, agent, 'p', 'm', 1737648000000, 1737648000100, 'ok'))
        db.commit()
        flow = collect.collect_flow(db, 5, self._config_face())
        dispatches = {d['agent']: d['short']
                      for d in flow['sessions'][0]['dispatches']}
        self.assertEqual(dispatches['fused-mp-dev-qa'], 'dev:dev-qa')
        self.assertEqual(dispatches['fused-wx-miniprogram-dev-qa'], 'wx:dev-qa')
        self.assertEqual(dispatches['fused-mp-test-ghost'], 'test-ghost')  # config 缺席兜底


class LastCallNormalizeTests(unittest.TestCase):
    def test_prefix_branches(self):
        n = collect.normalize_agent_name
        self.assertEqual(n('zcode-fused-mp-dev-qa'), 'zcode-fused-mp-dev-qa')
        self.assertEqual(n('fused-mp-dev-qa'), 'zcode-fused-mp-dev-qa')
        self.assertEqual(n('mp-dev-qa'), 'zcode-fused-mp-dev-qa')
        self.assertEqual(n('fused-android-architect'), 'zcode-fused-android-architect')
        self.assertEqual(n('android-architect'), 'zcode-fused-android-architect')
        self.assertEqual(n('fused-wx-miniprogram-dev-qa'),
                         'zcode-fused-wx-miniprogram-dev-qa')   # 新增 wx 分支
        self.assertIsNone(n('dev-qa'))                          # 裸短名不再默认并入 mp 团

    def test_bare_name_rejected_with_candidates(self):
        index = {'dev-qa': ['zcode-fused-mp-dev-qa',
                            'zcode-fused-wx-miniprogram-dev-qa']}
        with self.assertRaises(ValueError) as cm:
            collect.last_call(None, 'dev-qa', index)
        self.assertIn('zcode-fused-mp-dev-qa', str(cm.exception))
        self.assertIn('zcode-fused-wx-miniprogram-dev-qa', str(cm.exception))

    def test_bare_name_rejected_without_index_prompts_full_name(self):
        with self.assertRaises(ValueError) as cm:
            collect.last_call(None, 'dev-qa', None)
        self.assertIn('完整席位名', str(cm.exception))


class LastCallCliTests(unittest.TestCase):
    """--last-call CLI 契约:wx 全名可查、裸名拒绝且 stderr 含候选、mp 全名不回归。"""

    def _fixture(self, tmp):
        mp_path = Path(tmp) / 'mp.json'
        mp_path.write_text(json.dumps({'version': 'fixture', 'teams': {'dev': {
            'description': 'd', 'agents': {'mp-dev-qa': {
                'description': 'd', 'label': 'QA', 'tools': 'Read',
                'zcode_frontmatter': {'model': 'p/m'}}}}}}, ensure_ascii=False))
        wx_root = Path(tmp) / 'wx-team'
        bundle = wx_root / '适配包' / 'zcode' / 'agents'
        bundle.mkdir(parents=True)
        wx_seat = 'fused-wx-miniprogram-dev-qa'
        (bundle / (wx_seat + '.md')).write_text(
            '---\nname: %s\ndescription: "夹具"\ntools: Read\n---\n' % wx_seat,
            encoding='utf-8')
        wx_path = wx_root / 'package-config.json'
        wx_path.write_text(json.dumps({'slug': 'fused-wx-miniprogram-team', 'members': [
            {'id': wx_seat, 'label': 'QA', 'zcode_frontmatter': {'model': 'p/w'}}]},
            ensure_ascii=False))
        db_path = Path(tmp) / 'usage.sqlite'
        db = sqlite3.connect(str(db_path))
        db.execute('CREATE TABLE model_usage (agent TEXT, provider_id TEXT, model_id TEXT, '
                   'status TEXT, started_at INT, duration_ms INT, error_message TEXT)')
        for agent, model in (('zcode-fused-mp-dev-qa', 'm'),
                             ('zcode-' + wx_seat, 'w')):
            db.execute('INSERT INTO model_usage VALUES (?,?,?,?,?,?,?)',
                       (agent, 'p', model, 'ok', 1737648000000, 120, None))
        db.commit()
        db.close()
        return mp_path, wx_path, db_path

    def _run(self, tmp, agent, mp_path, wx_path, db_path):
        return subprocess.run(
            [sys.executable, str(SCRIPTS / 'collect.py'), '--last-call', agent,
             '--db', str(db_path), '--package-config', str(mp_path),
             # 显式指向不存在的安卓配置:候选索引跳过该团,保证夹具确定性
             '--android-package-config', str(Path(tmp) / 'no-android.json'),
             '--wx-package-config', str(wx_path)],
            capture_output=True, text=True)

    def test_wx_full_name_found(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_path, wx_path, db_path = self._fixture(tmp)
            p = self._run(tmp, 'fused-wx-miniprogram-dev-qa', mp_path, wx_path, db_path)
            self.assertEqual(p.returncode, 0, p.stderr)
            out = json.loads(p.stdout)
            self.assertTrue(out['found'])
            self.assertEqual(out['agent'], 'zcode-fused-wx-miniprogram-dev-qa')
            self.assertEqual(out['model'], 'p/w')

    def test_bare_short_rejected_with_candidates_on_stderr(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_path, wx_path, db_path = self._fixture(tmp)
            p = self._run(tmp, 'dev-qa', mp_path, wx_path, db_path)
            self.assertEqual(p.returncode, 2)
            self.assertIn('zcode-fused-mp-dev-qa', p.stderr)
            self.assertIn('zcode-fused-wx-miniprogram-dev-qa', p.stderr)

    def test_mp_full_name_no_regression(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_path, wx_path, db_path = self._fixture(tmp)
            p = self._run(tmp, 'fused-mp-dev-qa', mp_path, wx_path, db_path)
            self.assertEqual(p.returncode, 0, p.stderr)
            out = json.loads(p.stdout)
            self.assertTrue(out['found'])
            self.assertEqual(out['agent'], 'zcode-fused-mp-dev-qa')
            self.assertEqual(out['model'], 'p/m')


class ConfigErrorDiagnosticsTests(unittest.TestCase):
    """两团配置文件存在但解析失败:退出 0、stderr 有原因、config 面带诊断键。"""

    def test_broken_wx_and_android_config_diag(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_path = Path(tmp) / 'mp.json'
            mp_path.write_text(json.dumps({'version': 'fixture', 'teams': {}}))
            bad_wx = Path(tmp) / 'bad-wx.json'
            bad_wx.write_text('{"slug": "fused-wx-miniprogram-team", ', encoding='utf-8')
            bad_android = Path(tmp) / 'bad-android.json'
            bad_android.write_text(json.dumps({'name': 'not-fused-android-team'}))
            out_path = Path(tmp) / 'out.json'
            p = subprocess.run(
                [sys.executable, str(SCRIPTS / 'collect.py'),
                 '--out', str(out_path), '--package-config', str(mp_path),
                 '--android-package-config', str(bad_android),
                 '--wx-package-config', str(bad_wx),
                 '--agents-dir', str(Path(tmp) / 'no-agents'),
                 '--db', str(Path(tmp) / 'no-db.sqlite')],
                capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertIn('小程序全流程团 package-config 解析失败', p.stderr)
            self.assertIn(str(bad_wx), p.stderr)
            self.assertIn('安卓团 package-config 解析失败', p.stderr)
            self.assertIn('unexpected package name', p.stderr)
            data = json.loads(out_path.read_text())
            self.assertEqual(data['config']['teams'], [])             # 两团缺席不致命
            self.assertIsNone(data['config']['android_config'])
            self.assertIsNone(data['config']['wx_config'])
            self.assertIn(str(bad_wx), data['config']['wx_config_error'])   # 含异常文本
            self.assertIn('Expecting', data['config']['wx_config_error'])
            self.assertIn('unexpected package name', data['config']['android_config_error'])
            self.assertIsNone(data['config']['wx_bundle_missing'])

    def test_healthy_configs_no_errors_and_empty_missing(self):
        """两团配置健康:无 stderr、诊断键为 null/空表。"""
        with tempfile.TemporaryDirectory() as tmp:
            mp_path = Path(tmp) / 'mp.json'
            mp_path.write_text(json.dumps({'version': 'fixture', 'teams': {}}))
            android_path = Path(tmp) / 'android.json'
            android_path.write_text(json.dumps({'name': 'fused-android-team', 'roles': []}))
            wx_root = Path(tmp) / 'wx-team'
            bundle = wx_root / '适配包' / 'zcode' / 'agents'
            bundle.mkdir(parents=True)
            wx_seat = 'fused-wx-miniprogram-dev-qa'
            (bundle / (wx_seat + '.md')).write_text(
                '---\nname: %s\ndescription: "在"\ntools: Read\n---\n' % wx_seat,
                encoding='utf-8')
            wx_path = wx_root / 'package-config.json'
            wx_path.write_text(json.dumps({'slug': 'fused-wx-miniprogram-team', 'members': [
                {'id': wx_seat, 'label': 'QA', 'zcode_frontmatter': {'model': 'p/m'}}]},
                ensure_ascii=False))
            out_path = Path(tmp) / 'out.json'
            p = subprocess.run(
                [sys.executable, str(SCRIPTS / 'collect.py'),
                 '--out', str(out_path), '--package-config', str(mp_path),
                 '--android-package-config', str(android_path),
                 '--wx-package-config', str(wx_path),
                 '--agents-dir', str(Path(tmp) / 'no-agents'),
                 '--db', str(Path(tmp) / 'no-db.sqlite')],
                capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertEqual(p.stderr, '')
            data = json.loads(out_path.read_text())
            self.assertIsNone(data['config']['android_config_error'])
            self.assertIsNone(data['config']['wx_config_error'])
            self.assertEqual(data['config']['wx_bundle_missing'], [])
            self.assertEqual({t['team'] for t in data['config']['teams']},
                             {'android', 'wx'})


class WxBundleMissingConfigTests(unittest.TestCase):
    """删一个席位 md 的夹具 → 席位仍在 config 面且带 bundle_missing,清单入 wx_bundle_missing。"""

    def test_missing_seat_flagged_in_config_face(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_path = Path(tmp) / 'mp.json'
            mp_path.write_text(json.dumps({'version': 'fixture', 'teams': {}}))
            wx_root = Path(tmp) / 'wx-team'
            bundle = wx_root / '适配包' / 'zcode' / 'agents'
            bundle.mkdir(parents=True)
            ok_seat = 'fused-wx-miniprogram-dev-qa'
            gone_seat = 'fused-wx-miniprogram-dev-ops'
            (bundle / (ok_seat + '.md')).write_text(
                '---\nname: %s\ndescription: "在"\ntools: Read\n---\n' % ok_seat,
                encoding='utf-8')
            wx_path = wx_root / 'package-config.json'
            wx_path.write_text(json.dumps({'slug': 'fused-wx-miniprogram-team', 'members': [
                {'id': ok_seat, 'label': 'QA', 'zcode_frontmatter': {'model': 'p/m'}},
                {'id': gone_seat, 'label': 'OPS', 'zcode_frontmatter': {'model': 'p/m'}}]},
                ensure_ascii=False))
            cfg = collect.collect_config(str(mp_path), None,
                                         str(Path(tmp) / 'no-agents'),
                                         str(Path(tmp) / 'no-skills'), str(wx_path))
            wx_team = {t['team']: t for t in cfg['teams']}['wx']
            seats = {s['key']: s for s in wx_team['seats']}
            self.assertIn(gone_seat, seats)                    # 席位不再被静默跳过
            self.assertTrue(seats[gone_seat]['bundle_missing'])
            self.assertEqual(seats[gone_seat]['tools'], '')
            self.assertNotIn('bundle_missing', seats[ok_seat])
            self.assertEqual(cfg['wx_bundle_missing'], [gone_seat])
            self.assertIsNone(cfg['wx_config_error'])



    def test_collect_output_contains_chain_fields(self):
        with tempfile.TemporaryDirectory() as tmp:
            mp_cfg = {'version': 'fixture', 'teams': {'dev': {'description': 'd', 'agents': {
                'mp-dev-qa': {'description': 'd', 'label': 'QA', 'tools': 'Read',
                              'zcode_frontmatter': {'model': 'p/m'},
                              'fallbackChain': [{'model': 'p/b', 'thoughtLevel': 'max'}],
                              'fallbackState': None}}}}}
            mp_path = Path(tmp) / 'mp.json'
            mp_path.write_text(json.dumps(mp_cfg, ensure_ascii=False))
            # 最小安卓夹具(collect 校验 name;roles 带链与状态一并验证透传)
            android_cfg = {'name': 'fused-android-team', 'version': 'fixture', 'roles': [{
                'id': 'android-fixture', 'title': 'T', 'nickname': 'N', 'description': 'd',
                'zcode_frontmatter': {'model': 'p/m'},
                'fallbackChain': [{'model': 'p/b'}],
                'fallbackState': {'primary': {'model': 'p/m'}, 'activeIndex': 0,
                                  'degradedAt': '2026-11-22T00:00:00', 'reason': 't'}}]}
            android_path = Path(tmp) / 'android.json'
            android_path.write_text(json.dumps(android_cfg, ensure_ascii=False))
            # 最小 wx 夹具(slug 校验 + members 适配包 frontmatter 解析 + 链透传)
            wx_team = Path(tmp) / 'wx-team'
            wx_bundle = wx_team / '适配包' / 'zcode' / 'agents'
            wx_bundle.mkdir(parents=True)
            wx_seat = 'fused-wx-miniprogram-dev-qa'
            (wx_bundle / (wx_seat + '.md')).write_text(
                '---\nname: %s\ndescription: "夹具"\ntools: Read\nmodel: "p/m"\n---\n\n正文\n' % wx_seat,
                encoding='utf-8')
            wx_cfg = {'slug': 'fused-wx-miniprogram-team', 'description': 'wx 团夹具', 'members': [{
                'id': wx_seat, 'label': 'QA', 'zcode_frontmatter': {'model': 'p/m'},
                'fallbackChain': [{'model': 'p/b'}], 'fallbackState': None}]}
            wx_path = wx_team / 'package-config.json'
            wx_path.write_text(json.dumps(wx_cfg, ensure_ascii=False))
            out_path = Path(tmp) / 'out.json'
            # db 指向不存在文件 → usage 为空,config 面照常产出
            p = subprocess.run([sys.executable, str(SCRIPTS / 'collect.py'),
                                '--out', str(out_path), '--package-config', str(mp_path),
                                '--android-package-config', str(android_path),
                                '--wx-package-config', str(wx_path),
                                '--agents-dir', str(Path(tmp) / 'no-agents'),
                                '--db', str(Path(tmp) / 'no-db.sqlite')],
                               capture_output=True, text=True)
            self.assertEqual(p.returncode, 0, p.stderr)
            data = json.loads(out_path.read_text())
            teams = {t['team']: t for t in data['config']['teams']}
            self.assertIn('wx', teams)
            self.assertEqual(data['paths']['wx_package_config'], str(wx_path))
            seat = teams['dev']['seats'][0]
            self.assertEqual(seat['agent'], 'fused-mp-dev-qa')
            self.assertEqual(seat['fallbackChain'][0]['model'], 'p/b')
            self.assertIsNone(seat['fallbackState'])
            self.assertEqual(seat['fallbackPosition'], -1)
            aseat = teams['android']['seats'][0]
            self.assertEqual(aseat['fallbackChain'][0]['model'], 'p/b')
            self.assertEqual(aseat['fallbackPosition'], 0)
            wseat = teams['wx']['seats'][0]
            self.assertEqual(wseat['agent'], 'fused-wx-miniprogram-dev-qa')
            self.assertEqual(wseat['short'], 'dev-qa')
            self.assertEqual(wseat['fallbackChain'][0]['model'], 'p/b')
            self.assertEqual(wseat['fallbackPosition'], -1)


if __name__ == '__main__':
    unittest.main()
