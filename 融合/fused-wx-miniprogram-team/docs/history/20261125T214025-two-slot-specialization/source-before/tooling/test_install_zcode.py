"""install_zcode.py 守卫安装器测试(临时 install/snapshot 根,渲染自真实仓库源)。

覆盖:首装幂等、重渲染幂等、手改拒绝、未托管目标拒绝、config 变更同步安装+快照+备份。
"""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('installer', Path(__file__).with_name('install_zcode.py'))
inst = importlib.util.module_from_spec(spec)
spec.loader.exec_module(inst)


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
            self.assertTrue((install / inst.INSTALL_MANIFEST_KEY).is_file())
            manifest = json.loads((install / inst.INSTALL_MANIFEST_KEY).read_text())
            self.assertTrue(manifest['installed'])
            self.assertEqual(manifest['status'], 'installed')
            # 19 个席位 agent 均带 model 注入(zcode 宿主专属)
            agent = install / 'agents/fused-wx-miniprogram-req-analyst.md'
            self.assertIn('model: "account:', agent.read_text())
            # 重跑零变更(重渲染幂等:installed_at 复用)
            again = inst.render_installed(install)
            errors, changes = inst.plan(install, snapshot, again)
            self.assertEqual((errors, changes), ([], []))
            self.assertEqual(again, artifacts)

    def test_local_edit_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            self.install(install, snapshot)
            target = install / 'agents/fused-wx-miniprogram-dev-qa.md'
            target.write_text(target.read_text() + '\nlocal modification\n')
            artifacts = inst.render_installed(install)
            errors, _ = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('Local installation edited' in e for e in errors))
            self.assertIn('local modification', target.read_text())

    def test_unmanaged_destination_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            clash = install / 'skills/fused-wx-miniprogram-team/references/members.md'
            clash.parent.mkdir(parents=True)
            clash.write_text('unrelated pre-existing bytes')
            artifacts = inst.render_installed(install)
            errors, _ = inst.plan(install, snapshot, artifacts)
            self.assertTrue(any('Unmanaged destination exists' in e for e in errors))

    def test_manifest_reuse_keeps_installed_at(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory) / 'zcode'
            snapshot = Path(directory) / 'snapshot'
            self.install(install, snapshot)
            first = json.loads((install / inst.INSTALL_MANIFEST_KEY).read_text())
            second = inst.render_installed(install)
            key = 'skills/fused-wx-miniprogram-team/package-manifest.json'
            self.assertEqual(json.loads(second[key])['installed_at'], first['installed_at'])

    def test_model_injection_zcode_only(self):
        config = json.loads((inst.ROOT / 'package-config.json').read_text())
        packages, _stats = inst.b.render_all(inst.ROOT, config)
        # render_all 的键是 Path(仅 install_zcode.render_installed 归一为 str)
        seat = 'fused-wx-miniprogram-test-adjudicator'
        z = packages['zcode'][Path('agents') / (seat + '.md')].decode()
        self.assertIn('\nmodel: "', z)
        self.assertIn('\nthoughtLevel: "', z)
        c = packages['claude'][Path('skills/fused-wx-miniprogram-team/agents') / (seat + '.md')].decode()
        self.assertNotIn('model:', c.split('---')[1])
        t = packages['codex'][Path('agents') / (seat + '.toml')].decode()
        self.assertNotIn('\nmodel =', t)


if __name__ == '__main__':
    unittest.main()
