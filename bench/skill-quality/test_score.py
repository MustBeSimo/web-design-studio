"""Offline smoke test for the score.py command."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class ScoreSmokeTest(unittest.TestCase):
    def test_quality_timing_and_missing_ratings(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            baseline, candidate = 'a' * 40, 'b' * 40
            (root / 'manifest.json').write_text(json.dumps({'refs': [baseline, candidate]}))
            key = {}
            fields = ['id', 'skill', 'brief', *[f'dimension{i}' for i in range(1, 6)],
                      'critical_defect', 'evidence', 'critical_defect_count', 'human_repair_seconds']
            rows = []
            for i, ref in enumerate([baseline, candidate]):
                label = f'item-{i + 1:02d}'
                run = root / f'cinematic-scroll-0-0-{ref[:9]}'
                run.mkdir()
                key[label] = run.name
                (run / 'metrics.json').write_text(json.dumps({'seconds': 100 if i == 0 else 10}))
                (run / 'result.json').write_text(json.dumps({'total_cost_usd': 0.2}))
                rows.append([label, 'cinematic-scroll', '0', 2, 2, 2, 2, 1,
                             'no', 'Observed in fixture', 0, ''])
            (root / 'review-key.json').write_text(json.dumps(key))
            sheet = root / 'scores.csv'

            def score():
                with sheet.open('w', newline='') as stream:
                    writer = csv.writer(stream)
                    writer.writerow(fields)
                    writer.writerows(rows)
                return subprocess.run([sys.executable, str(Path(__file__).with_name('score.py')),
                                       str(root), str(sheet)], capture_output=True, text=True)

            passed = score()
            self.assertEqual(passed.returncode, 0, passed.stderr)
            report = json.loads(passed.stdout)
            self.assertTrue(report['reviewed_scope_passed'])
            targets = report['tenfold_targets']
            self.assertEqual(targets['generation_seconds']['status'], 'met')
            self.assertEqual(targets['human_repair_seconds']['status'], 'unmeasured')

            rows[1][fields.index('critical_defect')] = 'yes'
            rows[1][fields.index('critical_defect_count')] = 1
            failed = score()
            self.assertEqual(failed.returncode, 1)
            self.assertFalse(json.loads(failed.stdout)['reviewed_scope_passed'])

            rows[1][fields.index('dimension1')] = ''
            incomplete = score()
            self.assertNotEqual(incomplete.returncode, 0)
            self.assertIn('Incomplete or inconsistent rating', incomplete.stderr)


if __name__ == '__main__':
    unittest.main()
