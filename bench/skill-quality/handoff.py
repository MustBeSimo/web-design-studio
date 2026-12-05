"""Exercise one strategy output in a fresh builder context using only its brief."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('item', type=Path)
parser.add_argument('--model', required=True)
args = parser.parse_args()
brief = (args.item / 'answer.md').read_text()
output = args.item / 'handoff.json'
with tempfile.TemporaryDirectory() as tmp, output.open('x') as receipt:
    result = subprocess.run(['claude', '-p', '--model', args.model, '--restricted',
                             '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
                             '--disable-slash-commands', '--setting-sources', '',
                             '--system-prompt', 'Build the page described by the story brief. Return HTML only.',
                             '--no-session-persistence', '--max-budget-usd', '2', '--output-format', 'json'],
                            input=brief, text=True, cwd=tmp, stdout=receipt, timeout=1200)
result.check_returncode()
record = json.loads(output.read_text())
if record.get('subtype') != 'success' or record.get('is_error'):
    raise SystemExit('Handoff failed; inspect the preserved receipt.')
(args.item / 'handoff-response.txt').write_text(record['result'])
