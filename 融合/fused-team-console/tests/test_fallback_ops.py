"""fallback_ops.py 端到端单测:链校验/状态流转/链尽/恢复/日志/席位名解析/留痕目录解析链。

全部在临时目录演练(env 重定向三路径),不触碰真源 config 与真实 history。
"""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

SCRIPTS = Path(__file__).resolve().parent.parent / 'scripts'
SCRIPT = SCRIPTS / 'fallback_ops.py'
REPO = SCRIPTS.parents[2]
HOME_CONSOLE_HISTORY = Path(
    os.path.expanduser('~/claude/WorkBuddy-content/融合/fused-team-console/history'))


def load_module(path=SCRIPT):
    """按路径加载 fallback_ops 模块(仅定义,不触发 __main__)。"""
    spec = importlib.util.spec_from_file_location('fallback_ops_under_test', str(path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def mp_fixture(tmp):
    src = REPO / '融合/fused-mp-tooling/package-config.json'
    dst = Path(tmp) / 'mp.json'
    shutil.copy(src, dst)
    return dst


def run(*args, env):
    p = subprocess.run([sys.executable, str(SCRIPT)] + list(args),
                       capture_output=True, text=True, env=env)
    try:
        out = json.loads(p.stdout)
    except ValueError:
        out = {'raw': p.stdout[:200], 'stderr': p.stderr[:200]}
    return p.returncode, out


class FallbackOpsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.mp = mp_fixture(self.tmp)
        self.hist = Path(self.tmp) / 'hist'
        self.env = dict(os.environ)
        self.env.update({
            'FUSED_TEAM_PACKAGE_CONFIG': str(self.mp),
            'FUSED_ANDROID_PACKAGE_CONFIG': os.devnull if os.path.exists(os.devnull) else str(Path(self.tmp) / 'absent.json'),
            'FUSED_WX_PACKAGE_CONFIG': os.devnull if os.path.exists(os.devnull) else str(Path(self.tmp) / 'absent-wx.json'),
            'FUSED_TEAM_CONSOLE_HISTORY': str(self.hist),
        })

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def seat(self):
        cfg = json.loads(self.mp.read_text())
        return cfg['teams']['dev']['agents']['mp-dev-qa']

    def test_set_chain_apply_writes_keys_log_and_backup(self):
        chain = [{'model': 'fixture/backup-a', 'thoughtLevel': 'max'},
                 {'model': 'fixture/backup-b'}]
        rc, out = run('--seat', 'dev-qa', '--set-chain', json.dumps(chain), '--apply', env=self.env)
        self.assertEqual(rc, 0)
        self.assertTrue(out['applied'])
        self.assertIn('预授权', out['note'])
        self.assertEqual(self.seat()['fallbackChain'], chain)
        self.assertNotIn('fallbackState', self.seat())
        log = (self.hist / 'degrade-log.jsonl').read_text().strip().splitlines()
        self.assertEqual(json.loads(log[-1])['op'], 'set-chain')
        self.assertTrue(list(self.hist.glob('*-fallback-ops/mp.json')))

    def test_set_chain_validation(self):
        cases = [
            ([{'model': 'a/b'}, {'model': 'c/d'}, {'model': 'e/f'}], '最多'),
            ([{'model': 'a/b'}, {'model': 'a/b'}], '重复'),
            ([{'model': 'no-slash'}], '限定名'),
        ]
        for chain, frag in cases:
            with self.subTest(chain=chain):
                rc, out = run('--seat', 'dev-qa', '--set-chain', json.dumps(chain), env=self.env)
                self.assertEqual(rc, 2)
                self.assertIn(frag, out['error'])
        # 备用=当前主模型 → 拒绝
        cur = self.seat()['zcode_frontmatter']['model']
        rc, out = run('--seat', 'dev-qa', '--set-chain',
                      json.dumps([{'model': cur}]), env=self.env)
        self.assertEqual(rc, 2)
        self.assertIn('不得等于当前主模型', out['error'])

    def test_degrade_l1_l2_exhausted_and_restore(self):
        chain = [{'model': 'fixture/backup-a', 'thoughtLevel': 'max'},
                 {'model': 'fixture/backup-b', 'thoughtLevel': 'high'}]
        run('--seat', 'mp-dev-qa', '--set-chain', json.dumps(chain), '--apply', env=self.env)
        primary = self.seat()['zcode_frontmatter']['model']
        # L1
        rc, out = run('--seat', 'mp-dev-qa', '--next', '--apply', '--reason', '429 quota', env=self.env)
        self.assertEqual(rc, 0)
        self.assertEqual(out['index'], 0)
        self.assertEqual(out['primary']['model'], primary)
        self.assertEqual(self.seat()['zcode_frontmatter']['model'], 'fixture/backup-a')
        self.assertEqual(self.seat()['fallbackState']['activeIndex'], 0)
        # L2
        rc, out = run('--seat', 'fused-mp-dev-qa', '--next', '--apply', env=self.env)
        self.assertEqual(rc, 0)
        self.assertEqual(out['index'], 1)
        self.assertEqual(self.seat()['zcode_frontmatter']['model'], 'fixture/backup-b')
        # 链尽:exit 3、状态 exhausted、零写入
        before = json.dumps(self.seat(), sort_keys=True)
        rc, out = run('--seat', 'zcode-fused-mp-dev-qa', '--next', env=self.env)
        self.assertEqual(rc, 3)
        self.assertEqual(out['status'], 'exhausted')
        self.assertEqual(json.dumps(self.seat(), sort_keys=True), before)
        # 降级中重配链被拒(无 --force)
        rc, out = run('--seat', 'mp-dev-qa', '--set-chain', '[]', env=self.env)
        self.assertEqual(rc, 2)
        # 恢复
        rc, out = run('--seat', 'mp-dev-qa', '--restore', '--apply', env=self.env)
        self.assertEqual(rc, 0)
        self.assertEqual(self.seat()['zcode_frontmatter']['model'], primary)
        self.assertNotIn('fallbackState', self.seat())
        # 空恢复:exit 4
        rc, out = run('--seat', 'mp-dev-qa', '--restore', env=self.env)
        self.assertEqual(rc, 4)
        # 日志完整:set-chain → degrade ×2 → restore
        ops = [json.loads(l)['op'] for l in
               (self.hist / 'degrade-log.jsonl').read_text().strip().splitlines()]
        self.assertEqual(ops, ['set-chain', 'degrade', 'degrade', 'restore'])

    def test_next_without_chain_is_exhausted(self):
        rc, out = run('--seat', 'dev-qa', '--next', env=self.env)
        self.assertEqual(rc, 3)
        self.assertIn('未配置降级链', out['error'])

    def test_clear_chain_with_apply(self):
        chain = [{'model': 'fixture/backup-a'}]
        run('--seat', 'dev-qa', '--set-chain', json.dumps(chain), '--apply', env=self.env)
        rc, out = run('--seat', 'dev-qa', '--set-chain', '[]', '--apply', env=self.env)
        self.assertEqual(rc, 0)
        self.assertNotIn('fallbackChain', self.seat())
        self.assertNotIn('fallbackState', self.seat())

    def test_unknown_seat_rejected(self):
        rc, out = run('--seat', 'no-such-seat', '--next', env=self.env)
        self.assertEqual(rc, 2)
        self.assertIn('未在三份', out['error'])

    def test_three_way_mutex(self):
        rc, out = run('--seat', 'dev-qa', '--next', '--restore', env=self.env)
        self.assertEqual(rc, 2)
        self.assertIn('三选一', out['error'])

    def test_wx_seat_lifecycle(self):
        """wx 团 members[] 席位:短名/全 id 解析、链写入、降级与恢复都落在 members 条目上。"""
        wx_path = Path(self.tmp) / 'wx.json'
        seat_id = 'fused-wx-miniprogram-dev-qa'
        wx_cfg = {'slug': 'fused-wx-miniprogram-team', 'members': [
            {'id': seat_id, 'zcode_frontmatter': {'model': 'p/m', 'thoughtLevel': 'high'}}]}
        wx_path.write_text(json.dumps(wx_cfg, ensure_ascii=False))
        env = dict(self.env)
        env['FUSED_WX_PACKAGE_CONFIG'] = str(wx_path)

        def member():
            return json.loads(wx_path.read_text())['members'][0]

        chain = [{'model': 'fixture/wx-backup', 'thoughtLevel': 'max'}]
        rc, out = run('--seat', 'wx-miniprogram-dev-qa', '--set-chain',
                      json.dumps(chain), '--apply', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(out['team'], 'wx')
        self.assertEqual(member()['fallbackChain'], chain)
        # 降级(全 id 形态)→ 恢复(zcode- 前缀形态)
        rc, out = run('--seat', seat_id, '--next', '--apply', '--reason', 'quota', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(member()['zcode_frontmatter']['model'], 'fixture/wx-backup')
        self.assertEqual(member()['fallbackState']['activeIndex'], 0)
        rc, out = run('--seat', 'zcode-' + seat_id, '--restore', '--apply', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(member()['zcode_frontmatter']['model'], 'p/m')
        self.assertNotIn('fallbackState', member())
        ops = [json.loads(l)['op'] for l in
               (self.hist / 'degrade-log.jsonl').read_text().strip().splitlines()]
        self.assertEqual(ops, ['set-chain', 'degrade', 'restore'])

    def test_android_seat_lifecycle(self):
        """安卓团 roles[] 席位:短名/全 id 解析、链写入、降级与恢复都落在 roles 条目上。"""
        android_path = Path(self.tmp) / 'android.json'
        seat_id = 'android-qa'
        android_cfg = {'slug': 'fused-android-team', 'roles': [
            {'id': seat_id, 'zcode_frontmatter': {'model': 'p/m', 'thoughtLevel': 'high'}}]}
        android_path.write_text(json.dumps(android_cfg, ensure_ascii=False))
        env = dict(self.env)
        env['FUSED_ANDROID_PACKAGE_CONFIG'] = str(android_path)

        def role():
            return json.loads(android_path.read_text())['roles'][0]

        chain = [{'model': 'fixture/android-backup', 'thoughtLevel': 'max'}]
        rc, out = run('--seat', 'android-qa', '--set-chain',
                      json.dumps(chain), '--apply', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(out['team'], 'android')
        self.assertEqual(role()['fallbackChain'], chain)
        # 降级(fused- 前缀形态)→ 恢复(zcode-fused- 前缀形态)
        rc, out = run('--seat', 'fused-android-qa', '--next', '--apply',
                      '--reason', 'quota', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(role()['zcode_frontmatter']['model'], 'fixture/android-backup')
        self.assertEqual(role()['zcode_frontmatter']['thoughtLevel'], 'max')
        self.assertEqual(role()['fallbackState']['activeIndex'], 0)
        rc, out = run('--seat', 'zcode-fused-android-qa', '--restore', '--apply', env=env)
        self.assertEqual(rc, 0)
        self.assertEqual(role()['zcode_frontmatter']['model'], 'p/m')
        self.assertNotIn('fallbackState', role())
        ops = [json.loads(l)['op'] for l in
               (self.hist / 'degrade-log.jsonl').read_text().strip().splitlines()]
        self.assertEqual(ops, ['set-chain', 'degrade', 'restore'])

    def test_history_dir_prefers_home_real_source_for_copied_script(self):
        """脚本被复制到任意目录(插件形态)运行时,history 仍解析到真源家目录;
        家目录不存在时回退脚本相对;env 始终最优先。"""
        copied = Path(self.tmp) / 'fallback_ops.py'
        shutil.copy(SCRIPT, copied)
        snippet = (
            "import importlib.util;"
            "spec = importlib.util.spec_from_file_location('fo_copied', %r);"
            "mod = importlib.util.module_from_spec(spec);"
            "spec.loader.exec_module(mod);"
            "print(mod.history_dir())" % str(copied)
        )
        env = {k: v for k, v in os.environ.items() if k != 'FUSED_TEAM_CONSOLE_HISTORY'}
        # 家目录真源存在 → 解析到家目录(与脚本所在位置无关)
        p = subprocess.run([sys.executable, '-c', snippet],
                           capture_output=True, text=True, env=env)
        self.assertEqual(p.returncode, 0, p.stderr)
        if os.path.isdir(str(HOME_CONSOLE_HISTORY.parent)):
            self.assertEqual(p.stdout.strip(), str(HOME_CONSOLE_HISTORY))
        else:
            self.assertEqual(p.stdout.strip(), str(Path(self.tmp).parent / 'history'))
        # 家目录不可见(HOME 重定向到空目录)→ 回退脚本相对(复制位置的 ../history)
        env_fallback = dict(env)
        env_fallback['HOME'] = self.tmp
        p = subprocess.run([sys.executable, '-c', snippet],
                           capture_output=True, text=True, env=env_fallback)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(p.stdout.strip(), str(Path(self.tmp).parent / 'history'))
        # env 最优先
        env_override = dict(env)
        env_override['FUSED_TEAM_CONSOLE_HISTORY'] = str(self.hist)
        p = subprocess.run([sys.executable, '-c', snippet],
                           capture_output=True, text=True, env=env_override)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(p.stdout.strip(), str(self.hist))

    def test_backup_config_same_stamp_same_op_appends_sequence(self):
        """同秒同 op 冲突:-2/-3 序号递增,目录互不覆盖、内容各为写前状态。"""
        mod = load_module()
        cfg = Path(self.tmp) / 'bk.json'
        old = os.environ.get('FUSED_TEAM_CONSOLE_HISTORY')
        os.environ['FUSED_TEAM_CONSOLE_HISTORY'] = str(self.hist)
        try:
            by_dir = {}
            for content in ('v1', 'v2', 'v3'):
                cfg.write_text(content)
                bpath = mod.backup_config(str(cfg), '2026-11-22T000000', 'degrade')
                by_dir[Path(bpath).parent.name] = Path(bpath).read_text()
        finally:
            if old is None:
                os.environ.pop('FUSED_TEAM_CONSOLE_HISTORY', None)
            else:
                os.environ['FUSED_TEAM_CONSOLE_HISTORY'] = old
        self.assertEqual(by_dir, {
            '2026-11-22T000000-degrade-fallback-ops': 'v1',
            '2026-11-22T000000-degrade-fallback-ops-2': 'v2',
            '2026-11-22T000000-degrade-fallback-ops-3': 'v3',
        })

    def test_consecutive_ops_get_independent_backup_dirs(self):
        """连续三操作(set-chain→next→next)各得独立备份目录,内容为当时写前状态。"""
        original = self.mp.read_bytes()
        chain = [{'model': 'fixture/backup-a'}, {'model': 'fixture/backup-b'}]
        run('--seat', 'dev-qa', '--set-chain', json.dumps(chain), '--apply', env=self.env)
        after_set_chain = self.mp.read_bytes()
        run('--seat', 'dev-qa', '--next', '--apply', env=self.env)
        after_l1 = self.mp.read_bytes()
        run('--seat', 'dev-qa', '--next', '--apply', env=self.env)
        dirs = {d.name for d in self.hist.iterdir() if d.is_dir()}
        self.assertEqual(len(dirs), 3)
        set_chain_dirs = [n for n in dirs if '-set-chain-fallback-ops' in n]
        degrade_dirs = [n for n in dirs if '-degrade-fallback-ops' in n]
        self.assertEqual(len(set_chain_dirs), 1)
        self.assertEqual(len(degrade_dirs), 2)
        # set-chain 的备份 = 原始 fixture(写前状态)
        self.assertEqual((self.hist / set_chain_dirs[0] / 'mp.json').read_bytes(), original)
        # 两次降级的备份 = 各自写前状态(链已配 / 已降到 L1)
        degrade_contents = sorted((self.hist / n / 'mp.json').read_bytes() for n in degrade_dirs)
        self.assertEqual(degrade_contents, sorted([after_set_chain, after_l1]))

    def test_restore_pops_thoughtlevel_when_primary_has_none(self):
        """primary 无档位:降级带入的 thoughtLevel 在 restore 后被显式删除。"""
        cfg = json.loads(self.mp.read_text())
        zfm = cfg['teams']['dev']['agents']['mp-dev-qa']['zcode_frontmatter']
        primary_model = zfm['model']
        del zfm['thoughtLevel']  # 构造"主模型无档位"场景(fixture 该席位原带 max)
        self.mp.write_text(json.dumps(cfg, ensure_ascii=False))
        chain = [{'model': 'fixture/backup-a', 'thoughtLevel': 'max'}]
        run('--seat', 'dev-qa', '--set-chain', json.dumps(chain), '--apply', env=self.env)
        rc, out = run('--seat', 'dev-qa', '--next', '--apply', env=self.env)
        self.assertEqual(rc, 0)
        zfm = self.seat()['zcode_frontmatter']
        self.assertEqual(zfm['model'], 'fixture/backup-a')
        self.assertEqual(zfm.get('thoughtLevel'), 'max')  # 备用带档 → 降级写入
        rc, out = run('--seat', 'dev-qa', '--restore', '--apply', env=self.env)
        self.assertEqual(rc, 0)
        zfm = self.seat()['zcode_frontmatter']
        self.assertEqual(zfm['model'], primary_model)
        self.assertNotIn('thoughtLevel', zfm)  # primary 无档 → 键被删除,无残留

    def test_next_level_semantics_documented(self):
        """「备用未指定档位=沿用当前档」写进 --help 与模块 docstring。"""
        p = subprocess.run([sys.executable, str(SCRIPT), '--help'],
                           capture_output=True, text=True)
        self.assertIn('备用未指定 thoughtLevel 时沿用当前档', p.stdout)
        self.assertIn('沿用当前档', SCRIPT.read_text(encoding='utf-8'))

    def test_env_config_missing_path_exits_2(self):
        """三个 FUSED_*_PACKAGE_CONFIG 任一指向不存在路径 → exit 2,不静默回退。"""
        absent = str(Path(self.tmp) / 'absent-config.json')
        for var in ('FUSED_TEAM_PACKAGE_CONFIG',
                    'FUSED_ANDROID_PACKAGE_CONFIG',
                    'FUSED_WX_PACKAGE_CONFIG'):
            with self.subTest(var=var):
                env = dict(self.env)
                env[var] = absent
                rc, out = run('--seat', 'dev-qa', '--next', env=env)
                self.assertEqual(rc, 2)
                self.assertIn(var, out['error'])
                self.assertIn('不存在', out['error'])

    def test_wx_seat_next_without_chain_exit3_zero_write(self):
        """wx 席位零链 --next:exit 3 且零写入(config 与 history 都不动)。"""
        wx_path = Path(self.tmp) / 'wx.json'
        wx_cfg = {'slug': 'fused-wx-miniprogram-team', 'members': [
            {'id': 'fused-wx-miniprogram-dev-qa',
             'zcode_frontmatter': {'model': 'p/m', 'thoughtLevel': 'high'}}]}
        wx_path.write_text(json.dumps(wx_cfg, ensure_ascii=False))
        env = dict(self.env)
        env['FUSED_WX_PACKAGE_CONFIG'] = str(wx_path)
        before = wx_path.read_bytes()
        rc, out = run('--seat', 'wx-miniprogram-dev-qa', '--next', env=env)
        self.assertEqual(rc, 3)
        self.assertIn('未配置降级链', out['error'])
        self.assertEqual(wx_path.read_bytes(), before)
        writes = list(self.hist.rglob('*')) if self.hist.exists() else []
        self.assertEqual(writes, [])


if __name__ == '__main__':
    unittest.main()
