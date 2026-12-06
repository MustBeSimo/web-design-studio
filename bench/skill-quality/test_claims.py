"""Exercise claims evidence with local builds and completed human ratings."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent


class ClaimsTest(unittest.TestCase):
    def test_package_and_score(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            blind, packet = root / 'blind', root / 'packet'
            blind.mkdir()
            refs = ['a' * 40, 'b' * 40]
            key = {}
            with (blind / 'scores.csv').open('w', newline='') as stream:
                sheet = csv.writer(stream)
                sheet.writerow(['id', 'skill', 'brief', *[f'dimension{i}' for i in range(1, 6)],
                                'critical_defect', 'evidence'])
                for i, copy in enumerate(['Since 1999.', 'Since 1911. Save 50%.',
                                          'Since 1994.', None]):
                    label = f'item-{i:02}'
                    item = blind / label
                    item.mkdir()
                    if copy is not None:
                        (item / 'index.html').write_text(f'<p>{copy}</p>')
                    (item / 'brief.txt').write_text('Founded in 1999.')
                    ref = refs[i // 2]
                    run = root / f'cinematic-scroll-0-{i}-{ref[:9]}'
                    run.mkdir()
                    (run / 'metrics.json').write_text('{"seconds": 1}')
                    (run / 'result.json').write_text('{"total_cost_usd": 1}')
                    key[label] = run.name
                    sheet.writerow([label, 'cinematic-scroll', 0, 2, 2, 2, 2, 2, 'no', 'fixture'])
            (root / 'manifest.json').write_text(json.dumps({'refs': refs}))
            (root / 'review-key.json').write_text(json.dumps(key))
            package = [sys.executable, HERE / 'package-review.py', blind, packet, '--model', 'unused']
            brief = blind / 'item-01/brief.txt'
            brief.unlink()
            failure = subprocess.run(package, capture_output=True, text=True)
            self.assertNotEqual(failure.returncode, 0)
            self.assertIn('cannot read', failure.stderr)
            self.assertFalse(packet.exists())
            brief.write_text('Founded in 1999.')
            subprocess.run(package, check=True)
            files = [packet / label / 'claims.json' for label in key]
            self.assertTrue(files[3].parent.is_dir())
            self.assertFalse(files[3].exists())
            findings = [json.loads(path.read_text())['candidates'] for path in files[:3]]
            self.assertEqual(findings[0], [])
            self.assertEqual([(f['kind'], f['token']) for f in findings[1]],
                             [('year', '1911'), ('percent', '50%')])
            for entry in findings[1]:
                self.assertEqual(set(entry), {'kind', 'token', 'context'})

            def score():
                report = json.loads(subprocess.check_output(
                    [sys.executable, HERE / 'score.py', root, packet / 'scores.csv']))
                self.assertTrue(report['reviewed_scope_passed'])
                return report['cinematic_scroll_claims']

            results = score()
            self.assertEqual(results[refs[0]], dict(builds=2, checked_builds=2,
                             builds_with_candidates=1, counts_by_kind={'year': 1, 'percent': 1}))
            self.assertEqual(results[refs[1]], dict(builds=2, checked_builds=1,
                             builds_with_candidates=1, counts_by_kind={'year': 1}))
            files[2].unlink()  # Older review packets carry no claims evidence.
            self.assertEqual(score()[refs[1]], dict(builds=2, checked_builds=0,
                             builds_with_candidates=None, counts_by_kind=None))


if __name__ == '__main__':
    unittest.main()
