"""Record a reviewer's active repair time for one blinded item in their CSV."""
import argparse
import csv
import os
import tempfile
import time
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('sheet', type=Path)
parser.add_argument('item')
args = parser.parse_args()

def read_sheet():
    with args.sheet.open(newline='') as stream:
        reader = csv.DictReader(stream)
        rows = list(reader)
        fields = reader.fieldnames
    matches = [row for row in rows if row['id'] == args.item]
    if len(matches) != 1 or 'human_repair_seconds' not in fields:
        raise SystemExit('Select one existing review item in a sheet with a repair-time column.')
    if matches[0]['human_repair_seconds'].strip():
        raise SystemExit('This item already has a recorded repair time.')
    return rows, fields, matches[0]

read_sheet()
input('Press Enter when you begin inspecting ' + args.item + '. ')
elapsed = 0.0
while True:
    start = time.monotonic()
    action = input('Enter done after verifying the repair, clean if no repair was needed, or pause: ').strip()
    elapsed += time.monotonic() - start
    if action in ('done', 'clean'):
        break
    if action == 'pause':
        input('Paused. Press Enter when you resume. ')
    else:
        print('Unrecognised command; timing continues.')
# One reviewer owns this sheet. Re-read to preserve edits made during the repair.
rows, fields, row = read_sheet()
row['human_repair_seconds'] = '0' if action == 'clean' else f'{elapsed:.3f}'
with tempfile.NamedTemporaryFile(mode='w', dir=args.sheet.parent, newline='', delete=False) as stream:
    writer = csv.DictWriter(stream, fieldnames=fields)
    writer.writeheader()
    writer.writerows(rows)
os.replace(stream.name, args.sheet)
print(args.item, row['human_repair_seconds'], 'active repair seconds')
