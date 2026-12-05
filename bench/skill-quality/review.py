"""Build a shuffled, opaque review directory from completed Claude outputs."""
import csv
import json
import random
import re
import shutil
import sys
from pathlib import Path

source, review = map(Path, sys.argv[1:])
manifest = json.loads((source / 'manifest.json').read_text())
expected = {(ref, skill, index, attempt) for ref in manifest['refs']
            for skill, prompts in manifest['briefs'].items()
            for index in range(len(prompts)) for attempt in range(2)}
jobs_in_manifest = list(map(tuple, manifest['jobs']))
if set(jobs_in_manifest) != expected or len(jobs_in_manifest) != len(expected):
    raise ValueError('Missing or duplicate paired attempts')
review.mkdir(parents=True, exist_ok=False)
for resource in ('REVIEWER.md', 'time-repair.py'):
    shutil.copyfile(Path(__file__).with_name(resource), review / resource)
jobs = list(manifest['jobs'])
random.SystemRandom().shuffle(jobs)
key = {}
with (review / 'scores.csv').open('w') as file:
    writer = csv.writer(file)
    writer.writerow(['id', 'skill', 'brief', 'dimension1', 'dimension2', 'dimension3',
                     'dimension4', 'dimension5', 'critical_defect', 'evidence',
                     'critical_defect_count', 'human_repair_seconds'])
    for i, (ref, skill, index, attempt) in enumerate(jobs):
        label = f'item-{i+1:02d}'
        run = source / f'{skill}-{index}-{attempt}-{ref[:9]}'
        metrics = json.loads((run / 'metrics.json').read_text())
        result = json.loads((run / 'result.json').read_text())
        if metrics['exit'] or result.get('is_error') or result.get('subtype') != 'success':
            raise ValueError(f'Incomplete attempt: {run}')
        content = result['result']
        folder = review / label
        folder.mkdir()
        (folder / 'brief.txt').write_text(manifest['briefs'][skill][index])
        (folder / 'answer.md').write_text(content)
        if skill == 'cinematic-scroll':
            html = re.search(r'<!doctype html\b.*?</html>', content, re.I | re.S)
            if html:
                (folder / 'index.html').write_text(html.group())
        if skill == 'launch-page-strategy':
            handoff = source / 'handoffs' / run.name
            if (handoff / 'handoff-response.txt').is_file():
                if (handoff / 'answer.md').read_text().rstrip('\n') != content.rstrip('\n'):
                    raise ValueError(f'Handoff input differs from frozen brief: {run}')
                receipt = json.loads((handoff / 'handoff.json').read_text())
                if receipt.get('subtype') != 'success' or receipt.get('is_error'):
                    raise ValueError(f'Failed handoff: {run}')
                (folder / 'handoff-response.txt').write_text(receipt['result'])
        key[label] = run.name
        writer.writerow([label, skill, index] + [''] * 9)
(source / 'review-key.json').write_text(json.dumps(key, indent=2))
