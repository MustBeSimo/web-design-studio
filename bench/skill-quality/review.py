"""Build a shuffled, opaque review directory from completed Claude outputs."""
import csv
import json
import random
import re
import sys
from pathlib import Path

source, review = map(Path, sys.argv[1:])
manifest = json.loads((source / 'manifest.json').read_text())
if len(manifest['jobs']) != 36:
    raise ValueError('Expected 36 attempts')
review.mkdir(parents=True, exist_ok=False)
jobs = list(manifest['jobs'])
random.SystemRandom().shuffle(jobs)
key = {}
with (review / 'scores.csv').open('w') as file:
    writer = csv.writer(file)
    writer.writerow(['id', 'skill', 'brief', 'dimension1', 'dimension2', 'dimension3',
                     'dimension4', 'dimension5', 'critical_defect', 'evidence'])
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
        key[label] = run.name
        writer.writerow([label, skill, index, '', '', '', '', '', '', ''])
(source / 'review-key.json').write_text(json.dumps(key, indent=2))
