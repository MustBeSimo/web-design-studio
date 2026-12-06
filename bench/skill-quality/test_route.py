"""Offline smoke test for route.py: no Claude CLI calls."""
from decimal import Decimal
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('route', HERE / 'route.py')
route = importlib.util.module_from_spec(spec)
spec.loader.exec_module(route)


def fake_classify(index, case, descriptions, out_dir):
    return case['should_trigger'], Decimal('0.001')


class RouteSmokeTest(unittest.TestCase):
    def test_case_file_outside_checkout(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            cases = tmp / 'external-cases.json'
            cases.write_text(json.dumps({'cases': [
                {'skill': 'scroll-audit', 'query': 'score this page', 'should_trigger': True},
                {'skill': 'scroll-audit', 'query': 'build a page', 'should_trigger': False},
            ]}))
            out = tmp / 'run'
            argv = ['route.py', '--out', str(out), '--cases', str(cases)]
            with mock.patch.object(route, 'classify', fake_classify), \
                    mock.patch.object(sys, 'argv', argv), \
                    mock.patch('sys.stdout', new_callable=io.StringIO) as printed:
                route.main()
            manifest = json.loads((out / 'manifest.json').read_text())
            self.assertEqual(manifest['cases_file'], str(cases.resolve()))
            self.assertIn('scroll-audit: precision 1.0000, recall 1.0000', printed.getvalue())

    def test_case_file_inside_checkout_is_relative(self):
        self.assertEqual(route.cases_label(route.ROOT / 'evals' / 'trigger.json'),
                         str(Path('evals') / 'trigger.json'))


if __name__ == '__main__':
    unittest.main()
