"""Reveal completed blind ratings and evaluate per-attempt and efficiency gates."""
import argparse
import csv
import json
import statistics
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path)
parser.add_argument('sheet', type=Path)
args = parser.parse_args()
manifest = json.loads((args.source / 'manifest.json').read_text())
baseline, candidate = manifest['refs']
key = json.loads((args.source / 'review-key.json').read_text())
with args.sheet.open(newline='') as sheet:
    rows = list(csv.DictReader(sheet))
if len(rows) != len(key) or {r['id'] for r in rows} != set(key):
    raise SystemExit('Missing, duplicate or unknown review item')

outputs = []
timings = {ref: [] for ref in manifest['refs']}
costs = {ref: [] for ref in manifest['refs']}
for row in rows:
    run = args.source / key[row['id']]
    skill, index, attempt, prefix = run.name.rsplit('-', 3)
    ref, = [ref for ref in manifest['refs'] if ref.startswith(prefix)]
    values = [row[f'dimension{i}'].strip() for i in range(1, 6)]
    critical = row['critical_defect'].strip().lower()
    if (any(v not in ('0', '1', '2') for v in values) or critical not in ('yes', 'no')
            or not row['evidence'].strip() or row['skill'] != skill or row['brief'] != index):
        raise SystemExit(f"Incomplete or inconsistent rating for {row['id']}")
    total = sum(map(int, values))
    outputs.append(dict(id=row['id'], skill=skill, brief=index, attempt=attempt, ref=ref,
                        score=total, passed=total >= 9 and critical == 'no'))
    if skill == 'cinematic-scroll':
        result = json.loads((run / 'result.json').read_text())
        metrics = json.loads((run / 'metrics.json').read_text())
        costs[ref].append(result['total_cost_usd'])
        timings[ref].append(metrics['seconds'])

ratios = {}
if costs[baseline]:
    for name, series in [('cost', costs), ('seconds', timings)]:
        ratios[name] = statistics.median(series[candidate]) / statistics.median(series[baseline])
passed = all(r['passed'] for r in outputs if r['ref'] == candidate) and all(x <= 1.10 for x in ratios.values())
print(json.dumps(dict(attempts=outputs, median_build_ratios=ratios,
                      reviewed_scope_passed=passed), indent=2))
raise SystemExit(0 if passed else 1)
