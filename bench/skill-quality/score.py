"""Reveal completed blind ratings and evaluate per-attempt and efficiency gates."""
import argparse
import csv
import json
import math
import statistics
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path)
parser.add_argument('sheet', type=Path)
parser.add_argument('--batch-sheet', type=Path, action='append', default=[],
                    help='Include ratings from an earlier packet with the same blind IDs.')
args = parser.parse_args()
manifest = json.loads((args.source / 'manifest.json').read_text())
baseline, candidate = manifest['refs']
key = json.loads((args.source / 'review-key.json').read_text())
with args.sheet.open(newline='') as sheet:
    rows = list(csv.DictReader(sheet))
if len(rows) != len(key) or {r['id'] for r in rows} != set(key):
    raise SystemExit('Missing, duplicate or unknown review item')

by_id = {row['id']: row for row in rows}
for batch_path in args.batch_sheet:
    with batch_path.open(newline='') as batch:
        seen = set()
        for entry in csv.DictReader(batch):
            label = entry['id']
            target = by_id.get(label)
            if target is None or label in seen or entry.keys() != target.keys():
                raise SystemExit(f'Unknown, duplicate or incompatible batch row: {label}')
            seen.add(label)
            for name in ('brief.txt', 'answer.md', 'index.html', 'handoff-response.txt'):
                early = batch_path.parent / label / name
                final = args.sheet.parent / label / name
                if name in ('index.html', 'handoff-response.txt') and not early.exists() and not final.exists():
                    continue
                if not early.is_file() or not final.is_file() or early.read_bytes() != final.read_bytes():
                    raise SystemExit(f'Batch content differs for {label}: {name}')
            for field, value in entry.items():
                if target[field] and value and target[field] != value:
                    raise SystemExit(f'Conflicting ratings for {label}: {field}')
                if value:
                    target[field] = value

outputs = []
audit_contract = {ref: dict(reports=0, checked_reports=0, clean_reports=0, error_count=0)
                 for ref in manifest['refs']}
claims = {ref: dict(builds=0, checked_builds=0, builds_with_candidates=0, counts_by_kind={})
          for ref in manifest['refs']}
timings = {ref: [] for ref in manifest['refs']}
costs = {ref: [] for ref in manifest['refs']}
measures = {name: {ref: [] for ref in manifest['refs']} for name in
            ('critical_defects_per_deliverable', 'human_repair_seconds', 'generation_seconds')}
for row in rows:
    run = args.source / key[row['id']]
    skill, index, attempt, prefix = run.name.rsplit('-', 3)
    ref, = [ref for ref in manifest['refs'] if ref.startswith(prefix)]
    values = [row[f'dimension{i}'].strip() for i in range(1, 6)]
    critical = row['critical_defect'].strip().lower()
    if (any(v not in ('0', '1', '2') for v in values) or critical not in ('yes', 'no')
            or not row['evidence'].strip() or row['skill'] != skill or row['brief'] != index):
        raise SystemExit(f"Incomplete or inconsistent rating for {row['id']}")
    count = row.get('critical_defect_count', '').strip()
    if count:
        if not count.isdecimal() or (int(count) > 0) != (critical == 'yes'):
            raise SystemExit(f"Inconsistent critical defect count for {row['id']}")
        measures['critical_defects_per_deliverable'][ref].append(int(count))
    repair = row.get('human_repair_seconds', '').strip()
    if repair:
        seconds = float(repair)
        if not math.isfinite(seconds) or seconds < 0:
            raise SystemExit(f"Invalid repair time for {row['id']}")
        measures['human_repair_seconds'][ref].append(seconds)
    metrics = json.loads((run / 'metrics.json').read_text())
    measures['generation_seconds'][ref].append(metrics['seconds'])
    total = sum(map(int, values))
    outputs.append(dict(id=row['id'], skill=skill, brief=index, attempt=attempt, ref=ref,
                        score=total, passed=total >= 9 and critical == 'no'))
    if skill == 'scroll-audit':
        summary = audit_contract[ref]
        summary['reports'] += 1
        findings = args.sheet.parent / row['id'] / 'audit-contract.json'
        if findings.exists():
            errors = json.loads(findings.read_text())['errors']
            if not isinstance(errors, list) or not all(isinstance(e, str) for e in errors):
                raise SystemExit(f'Invalid audit contract findings for {row["id"]}')
            summary['checked_reports'] += 1
            summary['error_count'] += len(errors)
            summary['clean_reports'] += int(not errors)
    if skill == 'cinematic-scroll':
        summary = claims[ref]
        summary['builds'] += 1
        findings = args.sheet.parent / row['id'] / 'claims.json'
        if findings.exists():
            candidates = json.loads(findings.read_text())['candidates']
            if not isinstance(candidates, list):
                raise SystemExit(f'Invalid claims findings for {row["id"]}')
            summary['checked_builds'] += 1
            summary['builds_with_candidates'] += int(bool(candidates))
            counts = summary['counts_by_kind']
            for entry in candidates:
                kind = entry['kind']
                counts[kind] = counts.get(kind, 0) + 1
        result = json.loads((run / 'result.json').read_text())
        costs[ref].append(result['total_cost_usd'])
        timings[ref].append(metrics['seconds'])

for summary in audit_contract.values():
    checked = summary['checked_reports']
    summary['clean_share'] = summary['clean_reports'] / checked if checked else None
    if not checked:
        summary['error_count'] = None

for summary in claims.values():
    if not summary['checked_builds']:
        summary['builds_with_candidates'] = None
        summary['counts_by_kind'] = None

ratios = {}
if costs[baseline]:
    for name, series in [('cost', costs), ('seconds', timings)]:
        ratios[name] = statistics.median(series[candidate]) / statistics.median(series[baseline])
passed = all(r['passed'] for r in outputs if r['ref'] == candidate) and all(x <= 1.10 for x in ratios.values())
targets = {}
for name, values in measures.items():
    if any(len(values[r]) != sum(item['ref'] == r for item in outputs) for r in manifest['refs']):
        targets[name] = {'status': 'unmeasured'}
        continue
    aggregate = statistics.mean if name == 'critical_defects_per_deliverable' else statistics.median
    before, after = (aggregate(values[r]) for r in manifest['refs'])
    status = 'no positive baseline' if before == 0 else ('met' if after <= before / 10 else 'missed')
    targets[name] = dict(baseline=before, candidate=after, status=status)
print(json.dumps(dict(tenfold_targets=targets, attempts=outputs, median_build_ratios=ratios,
                      scroll_audit_contract=audit_contract, cinematic_scroll_claims=claims,
                      reviewed_scope_passed=passed), indent=2))
raise SystemExit(0 if passed else 1)
