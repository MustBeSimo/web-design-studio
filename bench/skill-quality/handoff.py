"""Exercise one strategy output in a fresh builder context using only its brief."""
import argparse
import json
import re
import subprocess
import tempfile
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument('item', type=Path)
parser.add_argument('--model', required=True)
args = parser.parse_args()
brief = (args.item / 'answer.md').read_text()
# Older versions supply only the story brief. Honor the separate content handoff
# when the strategy agent actually produces the documented artifact.
copy_block = re.search(r'^## page-copy\.md[ \t]*\n\s*^```(?:markdown|md)?[ \t]*\n(.*?)^```[ \t]*$', brief, re.M | re.S)
payload = brief
if copy_block:
    payload = ('Implement the supplied page-copy.md as approved, verbatim page content. '
               'Preserve headings, visible wording, link labels and destinations. '
               'Use layout, typography and spacing for design. Before delivery compare '
               'the rendered copy with the supplied file and remove any additions.\n\n'
               + copy_block.group(1))
output = args.item / 'handoff.json'
with tempfile.TemporaryDirectory() as tmp, output.open('x') as receipt:
    result = subprocess.run(['claude', '-p', '--model', args.model, '--restricted',
                             '--tools', '', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
                             '--disable-slash-commands', '--setting-sources', '',
                             '--system-prompt', 'Build the page described by the story brief. Return HTML only.',
                             '--no-session-persistence', '--max-budget-usd', '2', '--output-format', 'json'],
                            input=payload, text=True, cwd=tmp, stdout=receipt, timeout=1200)
result.check_returncode()
record = json.loads(output.read_text())
if record.get('subtype') != 'success' or record.get('is_error'):
    raise SystemExit('Handoff failed; inspect the preserved receipt.')
(args.item / 'handoff-response.txt').write_text(record['result'])
