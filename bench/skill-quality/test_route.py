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


def fake_classify(index, case, descriptions, out_dir, collection):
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

    def test_collection_with_shared_query_and_negative(self):
        cases = [
            dict(skill='cinematic-scroll', query='audit this', should_trigger=True, route='scroll-audit'),
            dict(skill='scroll-audit', query='audit this', should_trigger=True, route='scroll-audit'),
            dict(skill='scroll-audit', query='write an email', should_trigger=False, route='none'),
        ]
        with tempfile.TemporaryDirectory() as tmp:
            source, out = Path(tmp) / 'cases.json', Path(tmp) / 'out'
            source.write_text(json.dumps({'cases': cases}))
            def classify(index, case, descriptions, out_dir, collection):
                self.assertTrue(collection)
                self.assertEqual(set(descriptions), set(route.SKILLS))
                return ('scroll-audit' if index == 2 else 'none'), Decimal('0.003')
            argv = ['route.py', '--collection', '--cases', str(source), '--out', str(out)]
            with mock.patch.object(route, 'classify', classify), mock.patch.object(sys, 'argv', argv), \
                    mock.patch('sys.stdout', new_callable=io.StringIO) as printed:
                route.main()
            manifest = json.loads((out / 'manifest.json').read_text())
            self.assertEqual(manifest['expected'], ['scroll-audit', 'scroll-audit', 'none'])
            self.assertIn('scroll-audit\t0\t1\t0\t1', printed.getvalue())
            self.assertIn('Expected none (same column order): 0 0 0 1', printed.getvalue())
            self.assertIn('USD 0.009000', printed.getvalue())

    def test_collection_requires_valid_route(self):
        for case in [{}, {'route': 'unknown'}]:
            with self.assertRaisesRegex(ValueError, 'explicit collection route'):
                route.collection_labels([case])

    def test_parse_answer_takes_an_exact_first_line_and_flags_extra_text(self):
        self.assertEqual(route.parse_answer('none', route.CHOICES), ('none', False))
        self.assertEqual(route.parse_answer(' skip \n', ('activate', 'skip')), ('skip', False))
        self.assertEqual(route.parse_answer('none\n\nThis is an ordinary dashboard.', route.CHOICES),
                         ('none', True))
        for reply in ['', 'I would pick none', 'none.', 'None', 'maybe\nnone']:
            with self.assertRaisesRegex(ValueError, 'first line'):
                route.parse_answer(reply, route.CHOICES)

    def test_case_file_inside_checkout_is_relative(self):
        self.assertEqual(route.cases_label(route.ROOT / 'evals' / 'trigger.json'),
                         str(Path('evals') / 'trigger.json'))


if __name__ == '__main__':
    unittest.main()
