"""Run independent paired attempts from two pinned Git revisions in scratch directories."""
import argparse
import concurrent.futures
import json
import random
import subprocess
import tempfile
import time
from pathlib import Path

parser = argparse.ArgumentParser()
for flag in ('baseline', 'candidate', 'model', 'out'):
    parser.add_argument('--' + flag, required=True)
parser.add_argument('--skill', choices=('cinematic-scroll', 'scroll-audit', 'launch-page-strategy'),
                    help='Run a focused paired regression; full acceptance still requires all skills.')
parser.add_argument('--briefs', type=Path, default=Path(__file__).with_name('briefs.json'),
                    help='Freeze a separate brief set for forward testing after tuning.')
args = parser.parse_args()
root = Path(__file__).resolve().parents[2]
out = Path(args.out).resolve()
out.mkdir(parents=True, exist_ok=False)
briefs = json.loads(args.briefs.read_text())
refs = [subprocess.check_output(['git', 'rev-parse', ref + '^{commit}'], cwd=root, text=True).strip()
        for ref in (args.baseline, args.candidate)]
if args.skill:
    briefs = {args.skill: briefs[args.skill]}
jobs = [(ref, skill, index, attempt) for skill, prompts in briefs.items()
        for index in range(len(prompts)) for attempt in range(2) for ref in refs]
random.Random(417).shuffle(jobs)
(out / 'manifest.json').write_text(json.dumps(dict(model=args.model, refs=refs, jobs=jobs, briefs=briefs), indent=2))

def run(job):
    ref, skill, index, attempt = job
    dest = out / f'{skill}-{index}-{attempt}-{ref[:9]}'
    dest.mkdir()
    with tempfile.TemporaryDirectory() as tmp:
        prefix = 'skills/' + skill + '/'
        paths = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', ref, prefix], cwd=root, text=True)
        for path in paths.splitlines():
            target = Path(tmp) / path[len(prefix):]
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_bytes(subprocess.check_output(['git', 'show', ref + ':' + path], cwd=root))
        prompt = 'Use SKILL.md and its references. Return the complete deliverable as your response. ' + briefs[skill][index]
        command = ['claude', '-p', '--model', args.model, '--restricted', '--tools', 'Read',
                   '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
                   '--disable-slash-commands', '--setting-sources', '',
                   '--system-prompt', 'Complete the supplied brief using the isolated skill files.',
                   '--no-session-persistence', '--max-budget-usd', '2', '--max-turns', '60',
                   '--output-format', 'json', prompt]
        start = time.monotonic()
        with (dest / 'result.json').open('w') as stdout, (dest / 'stderr.log').open('w') as stderr:
            try:
                code = subprocess.run(command, cwd=tmp, stdout=stdout, stderr=stderr, timeout=1200).returncode
            except subprocess.TimeoutExpired:
                code = 124
        (dest / 'metrics.json').write_text(json.dumps(dict(exit=code, seconds=time.monotonic()-start)))
        result = json.loads((dest / 'result.json').read_text() or '{}')
        if code or result.get('subtype') != 'success' or result.get('is_error'):
            raise RuntimeError(f'Runner failed at {dest}; inspect its retained logs.')

with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    # Finish each batch before scheduling more paid calls after an infrastructure error.
    for i in range(0, len(jobs), 2):
        list(pool.map(run, jobs[i:i+2]))
