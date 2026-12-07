// Browser test for contrast.mjs: a fixture page with known passes and failures,
// including text over a gradient (which axe leaves undecided) and faded text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { probeContrast } from './contrast.mjs';

const FIXTURE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>contrast fixture</title><style>
body{margin:0;font:16px/1.4 Arial,Helvetica,sans-serif;background:#fff;color:#111}
section{height:900px;display:flex;align-items:center;justify-content:center;gap:40px}
.photo{background:linear-gradient(90deg,#d6d6d6,#bcbcbc)}
.dark{background:#141414}
</style></head><body>
<header style="position:fixed;top:0;left:0;right:0;height:120px;background:rgba(20,20,20,.9);z-index:2"></header>
<div id="under" style="position:fixed;top:60px;left:400px;color:#999;z-index:1">Text that only ever sits under the header.</div>
<section><p id="ok">Readable dark text on white paper.</p></section>
<section class="photo"><p id="low" style="color:#9a9a9a">Grey text over a pale gradient.</p></section>
<section class="dark"><p id="faded" style="color:#fff;opacity:.35">Faded white text on near black.</p></section>
<section class="dark"><p id="white" style="color:#fff">White text on near black.</p>
<span id="deco" aria-hidden="true" style="color:#222;font-size:80px">IV</span></section>
</body></html>`;

test('contrast probe flags faint and faded text and passes readable text', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'contrast-'));
  try {
    const file = join(dir, 'index.html');
    writeFileSync(file, FIXTURE);
    const report = await probeContrast(file);
    const by = Object.fromEntries(report.results.map((r) => [r.key, r]));
    assert.ok(by['#ok']?.pass, `ok: ${JSON.stringify(by['#ok'])}`);
    assert.ok(by['#white']?.pass, `white: ${JSON.stringify(by['#white'])}`);
    assert.equal(by['#low']?.pass, false, `low: ${JSON.stringify(by['#low'])}`);
    assert.ok(by['#low'].median < 3, `low median ${by['#low'].median}`);
    assert.equal(by['#faded']?.pass, false, `faded: ${JSON.stringify(by['#faded'])}`);
    assert.ok(by['#faded'].median > 2.5 && by['#faded'].median < 4.5, `faded median ${by['#faded'].median}`);
    assert.equal(by['#deco'], undefined, 'aria-hidden decoration is not measured');
    assert.equal(by['#under'], undefined, `text only ever under a header is not judged: ${JSON.stringify(by['#under'])}`);
    assert.ok(report.covered >= 1, `covered count ${report.covered}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
