"""Assemble a reviewer-only directory once a frozen run has its blind map and browser evidence."""
import argparse
import concurrent.futures
import csv
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('blind', type=Path)
parser.add_argument('destination', type=Path)
parser.add_argument('--model', required=True)
args = parser.parse_args()
tools = Path(__file__).resolve().parent
if args.destination.exists():
    raise SystemExit('Choose a new destination to protect existing human scores.')

def prepare(row):
    item = args.blind / row['id']
    target = staged / item.name
    target.mkdir()
    for name in ('brief.txt', 'answer.md', 'index.html', 'browser.json'):
        if (item / name).exists():
            shutil.copyfile(item / name, target / name)
    for image in item.glob('*.png'):
        shutil.copyfile(image, target / image.name)
    if row['skill'] == 'cinematic-scroll' and (target / 'index.html').is_file():
        checker = tools.parents[1] / 'tools/check-claims.mjs'
        with (target / 'claims.json').open('w') as findings:
            result = subprocess.run(['node', checker, 'index.html', '--source', 'brief.txt', '--json'],
                                    cwd=target, stdout=findings)
        if result.returncode not in (0, 1):
            result.check_returncode()
    if row['skill'] == 'scroll-audit':
        with (target / 'audit-contract.json').open('w') as findings:
            subprocess.run(['node', tools / 'audit-contract.mjs', target / 'answer.md'],
                           stdout=findings, check=True)
    if row['skill'] != 'launch-page-strategy':
        return
    response = item / 'handoff-response.txt'
    if not response.exists():
        subprocess.run(['python3', str(tools / 'handoff.py'), str(item), '--model', args.model], check=True)
    content = response.read_text()
    html = re.search(r'<(?:!doctype html\b|html\b).*?</html>', content, re.I | re.S)
    if html:
        (target / 'index.html').write_text(html.group())
    else:
        (target / 'handoff-response.txt').write_text(content)

with (args.blind / 'scores.csv').open(newline='') as sheet:
    rows = list(csv.DictReader(sheet))
with tempfile.TemporaryDirectory(dir=args.destination.parent) as tmp:
    staged = Path(tmp) / 'review'
    staged.mkdir()
    for name in ('REVIEWER.md', 'time-repair.py'):
        shutil.copyfile(tools / name, staged / name)
    shutil.copyfile(args.blind / 'scores.csv', staged / 'scores.csv')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(prepare, rows))
    staged.rename(args.destination)
