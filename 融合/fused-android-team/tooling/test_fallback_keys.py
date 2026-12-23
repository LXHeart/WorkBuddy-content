"""席位级降级链键(fallbackChain/fallbackState)的穿透性:不渲染、不破守卫。

fused-team-console fallback_ops.py 在 package-config.json 的 role 级维护这两个
非渲染键;本测试守护假设:渲染器对它们不可见,安装件字节不含链与状态。
render() 会把脚本自身计入 manifest sources 并要求其位于 root 内,故从夹具内
副本加载模块。
"""
import importlib.util
import json
from pathlib import Path
import shutil
import tempfile
import unittest

SOURCE = Path(__file__).with_name('build_package.py')


def load_builder(root):
    copy = root / 'tooling' / 'build_package.py'
    copy.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(SOURCE, copy)
    spec = importlib.util.spec_from_file_location('builder_fixture', copy)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FallbackKeysTests(unittest.TestCase):
    def _fixture_root(self):
        root = Path(tempfile.mkdtemp()).resolve()  # macOS /var→/private/var:与 render 内 resolve 同基
        for folder in ['references', 'templates', '提示词设计稿']:
            (root / folder).mkdir()
        (root / 'SKILL.md').write_text(
            '---\nname: fused-android-team\ndescription: fixture lead\n---\n# Lead\n')
        (root / '提示词设计稿/android-fixture.md').write_text(
            '---\nname: android-fixture\ndescription: fixture seat\n---\n# Fixture seat\n')
        (root / '提示词设计稿/android-lead.md').write_text(
            '---\nname: android-lead\ndescription: fixture lead\n---\n# Fixture lead\n')
        cfg = {
            'name': 'fused-android-team', 'version': 'fixture-fallback-v1', 'status': 'ready-for-use',
            'roles': [{
                'id': 'android-fixture', 'title': '夹具席', 'nickname': '测得真',
                'description': 'fixture role',
                'zcode_frontmatter': {'model': 'fixture/primary', 'thoughtLevel': 'high'},
                'fallbackChain': [{'model': 'fixture/backup', 'thoughtLevel': 'max'}],
                'fallbackState': {'primary': {'model': 'fixture/primary', 'thoughtLevel': 'high'},
                                  'activeIndex': 0, 'degradedAt': '2026-11-22T00:00:00',
                                  'reason': 'fixture'},
            }],
        }
        (root / 'package-config.json').write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
        return root

    def test_role_level_fallback_keys_do_not_render(self):
        root = self._fixture_root()
        try:
            b = load_builder(root)
            for host in ('zcode', 'claude', 'codex'):
                artifacts = b.render(root, host)
                member = next(p for p in artifacts if 'fused-android-fixture' in p)
                text = artifacts[member].decode()
                self.assertNotIn('fallbackChain', text, host)
                self.assertNotIn('fallbackState', text, host)
                self.assertNotIn('fixture/backup', text, host)
        finally:
            shutil.rmtree(root)


if __name__ == '__main__':
    unittest.main()
