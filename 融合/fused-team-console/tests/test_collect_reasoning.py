"""collect.py 思考档目录的双 schema 单测。

宿主 v2/config.json 有两种 reasoning 形态:内建渠道条目用 variants/defaultVariant,
provider 条目(magpie 下 deepseek/glm/minimax/gpt 等)用 levels/defaultLevel。
加载时统一归一到 variants/default,reasoning_face 对两者一视同仁;目录缺失/为空
才落家族回退清单。夹具全部写临时文件,不读真实 ~/.zcode。
"""
import importlib.util
import json
import tempfile
from pathlib import Path
import unittest

SCRIPTS = Path(__file__).resolve().parent.parent / 'scripts'
spec = importlib.util.spec_from_file_location('collect', SCRIPTS / 'collect.py')
collect = importlib.util.module_from_spec(spec)
spec.loader.exec_module(collect)


def write_catalog(tmp, providers):
    path = Path(tmp) / 'config.json'
    path.write_text(json.dumps({'provider': providers}), encoding='utf-8')
    return str(path)


class LoadCatalogSchemaTests(unittest.TestCase):
    def test_levels_schema_normalized(self):
        """magpie 下 DeepSeek:levels/defaultLevel 归一为 variants/default。"""
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'magpie': {'models': {
                'linuxdo/deepseek-v4.1-flash-1017': {'reasoning': {
                    'enabled': True,
                    'levels': ['disabled', 'low', 'high', 'max'],
                    'defaultLevel': 'high',
                }},
            }}})
            cat = collect.load_reasoning_catalog(path)
            entry = cat[('magpie', 'linuxdo/deepseek-v4.1-flash-1017')]
            self.assertEqual(entry['variants'], ['disabled', 'low', 'high', 'max'])
            self.assertEqual(entry['default'], 'high')

    def test_variants_schema_kept(self):
        """内建渠道:variants/defaultVariant 路径不受 levels 支持影响。"""
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'builtin:bigmodel': {'models': {
                'GLM-5.3': {'reasoning': {
                    'variants': ['low', 'max', 'high'], 'defaultVariant': 'max',
                }},
            }}})
            cat = collect.load_reasoning_catalog(path)
            entry = cat[('builtin:bigmodel', 'GLM-5.3')]
            self.assertEqual(entry['variants'], ['low', 'max', 'high'])
            self.assertEqual(entry['default'], 'max')

    def test_variants_preferred_when_both(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'p': {'models': {
                'm': {'reasoning': {
                    'variants': ['low', 'high'], 'defaultVariant': 'low',
                    'levels': ['low', 'high', 'max'], 'defaultLevel': 'max',
                }},
            }}})
            entry = collect.load_reasoning_catalog(path)[('p', 'm')]
            self.assertEqual(entry['variants'], ['low', 'high'])
            self.assertEqual(entry['default'], 'low')

    def test_empty_levels_falls_through(self):
        """空 levels + 无 variants → 目录条目存在但档位为空(面板侧按回退清单)。"""
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'p': {'models': {
                'm': {'reasoning': {'levels': [], 'defaultLevel': 'high'}},
            }}})
            entry = collect.load_reasoning_catalog(path)[('p', 'm')]
            self.assertEqual(entry['variants'], [])

    def test_non_string_levels_filtered(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'p': {'models': {
                'm': {'reasoning': {'levels': ['low', 2, None, 'max']}},
            }}})
            entry = collect.load_reasoning_catalog(path)[('p', 'm')]
            self.assertEqual(entry['variants'], ['low', 'max'])
            self.assertIsNone(entry['default'])

    def test_malformed_config_returns_empty(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'config.json'
            path.write_text('not-json{{{', encoding='utf-8')
            self.assertEqual(collect.load_reasoning_catalog(str(path)), {})
        self.assertEqual(collect.load_reasoning_catalog('/nonexistent/config.json'), {})


class ReasoningFaceTests(unittest.TestCase):
    def test_levels_model_reports_catalog(self):
        """DeepSeek 走目录档位,不再落 high/xhigh 回退(xhigh 是其不支持档)。"""
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'magpie': {'models': {
                'auto/deepseek-v4.1-flash-1017': {'reasoning': {
                    'levels': ['disabled', 'low', 'high', 'max'],
                    'defaultLevel': 'high',
                }},
            }}})
            face = collect.reasoning_face(
                'magpie', 'auto/deepseek-v4.1-flash-1017',
                collect.load_reasoning_catalog(path))
            self.assertEqual(face['reasoning_levels'], ['disabled', 'low', 'high', 'max'])
            self.assertEqual(face['default_level'], 'high')
            self.assertEqual(face['reasoning_source'], 'catalog')

    def test_account_heuristic_uses_builtin_variants(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = write_catalog(tmp, {'builtin:bigmodel-coding-plan': {'models': {
                'GLM-5.3': {'reasoning': {'variants': ['low', 'high', 'max'],
                                          'defaultVariant': 'max'}},
            }}})
            face = collect.reasoning_face(
                'account:bigmodel-individual-coding-plan', 'GLM-5.3',
                collect.load_reasoning_catalog(path))
            self.assertEqual(face['reasoning_levels'], ['low', 'high', 'max'])
            self.assertEqual(face['reasoning_source'], 'catalog')

    def test_missing_entry_falls_back_conservative(self):
        face = collect.reasoning_face('some/provider', 'some-model', {})
        self.assertEqual(face['reasoning_levels'], list(collect.THOUGHT_FALLBACK_LEVELS))
        self.assertEqual(face['reasoning_levels'], ['high', 'xhigh'])
        self.assertIsNone(face['default_level'])
        self.assertEqual(face['reasoning_source'], 'fallback')

    def test_minimax_family_fallbacks_to_five(self):
        first = collect.reasoning_face('magpie', 'minimax-cn/MiniMax-M2', {})
        second = collect.reasoning_face('some/prov', 'MiniMax-H3', {})
        for face in (first, second):
            self.assertEqual(face['reasoning_levels'],
                             list(collect.MINIMAX_FALLBACK_LEVELS))
            self.assertEqual(face['reasoning_source'], 'fallback')


if __name__ == '__main__':
    unittest.main()
