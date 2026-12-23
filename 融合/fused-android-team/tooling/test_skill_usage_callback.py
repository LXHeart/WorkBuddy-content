import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('callback', Path(__file__).with_name('skill_usage_callback.py'))
hook = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hook)


class CallbackTests(unittest.TestCase):
    def run_hook(self, payload):
        output = io.StringIO()
        with patch.object(hook.sys, 'stdin', io.StringIO(payload)), patch.object(hook.sys, 'stdout', output):
            self.assertEqual(hook.main(), 0)
        return output.getvalue()

    def test_matching_load_injects_context_and_creates_log(self):
        with tempfile.TemporaryDirectory() as directory:
            log = Path(directory) / 'validation/usage.log'
            with patch.object(hook, 'USAGE_LOG', log):
                result = self.run_hook(json.dumps({'tool_name': 'Skill', 'tool_input': {'skill': hook.SLUG}}))
            context = json.loads(result)['hookSpecificOutput']
            self.assertEqual(context['hookEventName'], 'PostToolUse')
            self.assertIn(str(hook.HERE.parent), context['additionalContext'])
            self.assertEqual(json.loads(log.read_text().splitlines()[-1])['skill'], hook.SLUG)

    def test_bad_or_unrelated_input_does_not_log_or_inject(self):
        for raw in ('{bad', 'null', '{}', '{"tool_name":"Read"}',
                    '{"tool_name":"Skill","tool_input":{"skill":"other-team"}}'):
            with self.subTest(raw=raw), patch.object(hook, 'append_usage_log') as log:
                self.assertEqual(self.run_hook(raw), '')
                log.assert_not_called()

    def test_logging_failure_still_injects_context(self):
        with patch.object(hook, 'append_usage_log', side_effect=OSError('read-only source archive')):
            result = self.run_hook(json.dumps({'tool_name': 'Skill', 'tool_input': {'name': hook.SLUG}}))
        self.assertTrue(json.loads(result)['hookSpecificOutput']['additionalContext'])
