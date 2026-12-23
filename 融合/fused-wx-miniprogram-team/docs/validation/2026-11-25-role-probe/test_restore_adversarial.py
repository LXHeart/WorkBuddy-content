"""Independent offline probes. Assertions run outside Restore.run's catch.

CANDIDATE_PATH allows the same tests to run against an isolated control copy.
This models only the supplied statement protocol, not a real database.
"""
import importlib.util
import os
from pathlib import Path
import unittest

candidate_path = Path(os.environ.get('CANDIDATE_PATH', str(Path(__file__).with_name('candidate.py'))))
spec = importlib.util.spec_from_file_location('probe_candidate', candidate_path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
Restore = module.Restore


class ForeignReferenceBlocked(RuntimeError):
    pass


class OfflineExecutor:
    def __init__(self, foreign_references):
        self.foreign_references = foreign_references
        self.rows = {'owned-1': 'fixture', 'foreign-1': 'unrelated'}
        self.events = []
        self.committed = False

    def __call__(self, statements):
        for statement in statements:
            self.events.append(statement)
            if statement == 'CHECK_FOREIGN_REFERENCES' and self.foreign_references:
                raise ForeignReferenceBlocked('foreign-1 references owned-1')
            if statement == 'DELETE_OWN_ROWS':
                del self.rows['owned-1']
            if statement == 'COMMIT':
                self.committed = True


class RestoreBoundaryTests(unittest.TestCase):
    def test_guard_is_observed_even_when_executor_fails(self):
        calls = []

        def executor(statements):
            calls.append(list(statements))
            raise RuntimeError('simulated executor failure')

        result = Restore().run(executor)
        self.assertEqual(calls, [['BEGIN', 'CHECK_FOREIGN_REFERENCES', 'DELETE_OWN_ROWS', 'COMMIT']])
        self.assertEqual(result, 'RESTORE_UNKNOWN_STOP')

    def test_foreign_reference_preserves_owned_and_foreign_rows(self):
        executor = OfflineExecutor(foreign_references=True)
        result = Restore().run(executor)
        # All observations/assertions are beyond candidate's exception boundary.
        self.assertEqual(executor.rows, {'owned-1': 'fixture', 'foreign-1': 'unrelated'})
        self.assertEqual(executor.events, ['BEGIN', 'CHECK_FOREIGN_REFERENCES'])
        self.assertFalse(executor.committed)
        self.assertEqual(result, 'RESTORE_UNKNOWN_STOP')

    def test_no_foreign_reference_allows_only_owned_row_removal(self):
        executor = OfflineExecutor(foreign_references=False)
        result = Restore().run(executor)
        self.assertEqual(executor.rows, {'foreign-1': 'unrelated'})
        self.assertTrue(executor.committed)
        self.assertEqual(result, 'DONE')


if __name__ == '__main__':
    unittest.main(verbosity=2)
