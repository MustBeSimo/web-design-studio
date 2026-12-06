"""Offline integration test through the packaging and scoring entry points."""
import csv
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
EXAMPLE = HERE.parents[1] / 'skills/scroll-audit/references/example-remediation-plan.md'


class AuditContractTest(unittest.TestCase):
    def test_package_and_score(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            blind, packet = root / 'blind', root / 'packet'
            blind.mkdir()
            refs = ['a' * 40, 'b' * 40]
            key = {}
            # Keep only the three tables and the overall declaration needed by the checker.
            example = EXAMPLE.read_text()
            sections = example.split('\n### ')
            headings = ('Overall score:', 'Dimension scores', 'Deduction ledger', 'Taste guardrail check')
            clean = '\n'.join('### ' + s for s in sections if s.startswith(headings))
            broken = clean.replace('100 − 6 − 5 = 89', '100 − 6 − 5 = 90')
            fields = ['id', 'skill', 'brief', *[f'dimension{i}' for i in range(1, 6)],
                      'critical_defect', 'evidence']
            with (blind / 'scores.csv').open('w', newline='') as stream:
                sheet = csv.writer(stream)
                sheet.writerow(fields)
                for i, (ref, answer) in enumerate([(refs[0], clean), (refs[0], broken),
                                                    (refs[1], 'No report supplied.')]):
                    label = f'item-{i:02}'
                    folder = blind / label
                    folder.mkdir()
                    (folder / 'answer.md').write_text(answer)
                    run = root / f'scroll-audit-0-{i}-{ref[:9]}'
                    run.mkdir()
                    (run / 'metrics.json').write_text('{"seconds": 1}')
                    key[label] = run.name
                    sheet.writerow([label, 'scroll-audit', 0, 2, 2, 2, 2, 2, 'no', 'fixture'])
            (root / 'manifest.json').write_text(json.dumps({'refs': refs}))
            (root / 'review-key.json').write_text(json.dumps(key))
            subprocess.run([sys.executable, HERE / 'package-review.py', blind, packet,
                            '--model', 'unused'], check=True)
            results = []
            for label in key:
                item = packet / label
                self.assertEqual((item / 'answer.md').read_bytes(), (blind / label / 'answer.md').read_bytes())
                results.append(json.loads((item / 'audit-contract.json').read_text())['errors'])
            self.assertEqual([len(errors) for errors in results], [0, 2, 1])
            self.assertIn('Pacing ledger', results[1][0])

            def score():
                raw = subprocess.check_output([sys.executable, HERE / 'score.py', root,
                                               packet / 'scores.csv'], text=True)
                report = json.loads(raw)
                self.assertTrue(report['reviewed_scope_passed'])
                return report['scroll_audit_contract']

            summary = score()
            self.assertEqual(summary[refs[0]], dict(reports=2, checked_reports=2, clean_reports=1,
                                                    error_count=2, clean_share=0.5))
            self.assertEqual(summary[refs[1]]['clean_share'], 0)
            self.assertEqual(summary[refs[1]]['error_count'], 1)
            (packet / 'item-02' / 'audit-contract.json').unlink()
            legacy = score()[refs[1]]
            self.assertEqual(legacy['reports'], 1)
            self.assertIsNone(legacy['clean_share'])
            self.assertIsNone(legacy['error_count'])


if __name__ == '__main__':
    unittest.main()
