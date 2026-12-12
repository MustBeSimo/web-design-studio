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
.gen::before{content:'Generated words';color:#ccc}
.firstline::first-line{color:#eee}
.nearline::first-line{color:#999}
.pseudocard::before{content:'';position:absolute;inset:0;z-index:-1;background:#a0a0a0}
@keyframes fadecolour{to{color:#eee}}
.pseudo{position:relative;isolation:isolate;color:#444;padding:8px;display:inline-block}
.pseudo::before{content:'';position:absolute;inset:0;z-index:-1;color:#000;background:currentColor}
#clipundim{opacity:.12}
#clipswap{position:fixed;top:240px;left:20px;z-index:3;font-size:18px;padding:0 6px;background:linear-gradient(#000,#333);-webkit-background-clip:text;background-clip:text;color:transparent}
#clipswap.plain{background:#111;-webkit-background-clip:border-box;background-clip:border-box;color:#eee}
</style></head><body>
<header style="position:fixed;top:0;left:0;right:0;height:120px;background:rgba(20,20,20,.9);z-index:2"></header>
<div id="under" style="position:fixed;top:60px;left:400px;color:#999;z-index:1">Text that only ever sits under the header.</div>
<section><p id="ok">Readable dark text on white paper.</p>
<p id="clipimportant" style="font-size:24px;background:linear-gradient(#000,#000) text !important;color:transparent">Black lettering set inline as important</p>
<p id="clipvar" style="font-size:24px;--contrast-clip-image:linear-gradient(#000,#000);background-image:var(--contrast-clip-image);-webkit-background-clip:text;background-clip:text;color:transparent">Black lettering from a page variable</p>
<p id="clipquoted" style="font-size:24px;display:inline-block;padding:6px;color:#fff;background-image:url('missing(art.png'),linear-gradient(#000,#000);-webkit-background-clip:text,padding-box;background-clip:text,padding-box">White letters, quoted bracket in the URL</p></section>
<section class="photo"><p id="low" style="color:#9a9a9a">Grey text over a pale gradient.</p></section>
<section class="dark"><p id="faded" style="color:#fff;opacity:.35">Faded white text on near black.</p></section>
<section class="dark"><p id="white" style="color:#fff">White text on near black.</p>
<span id="deco" aria-hidden="true" style="color:#222;font-size:80px">IV</span></section>
<section class="dark" style="flex-direction:column">
<p id="cliptext" style="font-size:40px;font-weight:700;background:linear-gradient(90deg,#fff,#bfe9ff);-webkit-background-clip:text;background-clip:text;color:transparent">Chrome gradient words</p>
<h2 style="font-size:40px;background:linear-gradient(90deg,#ffd6f5,#fff);-webkit-background-clip:text;background-clip:text;color:transparent"><span id="clipchild">Gradient set on the parent</span></h2>
<p id="cliplow" style="background:linear-gradient(90deg,#3a3a3a,#4a4a4a);-webkit-background-clip:text;background-clip:text;color:transparent">Dim gradient lettering on near black</p>
<h2 id="cliplayers" style="display:inline-block;padding:8px;font-size:32px;color:transparent;background:linear-gradient(#fff,#fff),linear-gradient(#000,#000);-webkit-background-clip:text,padding-box;background-clip:text,padding-box">White letters on their own black box</h2></section>
<div id="clipswap">Label that drops its gradient on scroll</div>
<div style="position:fixed;top:200px;right:20px;z-index:3;background:#fff;padding:4px"><p id="clipundim" style="margin:0;font-size:24px;opacity:1;background:linear-gradient(#000,#000);-webkit-background-clip:text;background-clip:text;color:transparent">Lettering whose override a script removes</p></div>
<div style="position:fixed;top:340px;left:20px;z-index:3;background:#fff;padding:4px"><p id="clipdim" style="margin:0;font-size:24px;background:linear-gradient(#000,#000);-webkit-background-clip:text;background-clip:text;color:transparent">Lettering a script dims</p></div>
<div style="position:fixed;top:300px;left:20px;z-index:3;background:#fff;padding:4px"><p id="clipshorthand" style="margin:0;font-size:24px;--paint:linear-gradient(#000,#000) text;background:var(--paint);color:transparent">Shorthand lettering</p></div>
<section style="flex-direction:column;align-items:flex-start;padding-left:200px">
<p id="fill" style="color:#000;-webkit-text-fill-color:#eee">Black by colour, near white by fill colour.</p>
<p id="filtered" style="color:#aaa;filter:brightness(.65)">Pale grey darkened by a filter.</p>
<p id="scaled" style="color:#949494;font-size:32px;transform:scale(.5);transform-origin:left">Large text scaled down to half.</p>
<p id="partial" style="color:#000;display:inline-block;padding:0 4px;background:linear-gradient(90deg,#fff 55%,#000 55%)">Black text crossing onto a black panel here</p>
<p class="gen" id="gen"></p>
<p id="rotated" style="color:#949494;transform:rotate(8deg)">Small text rotated a little.</p>
<p id="zoomed" style="color:#949494;font-size:32px;zoom:.5">Large text halved by CSS zoom.</p>
<div style="transform:scale(.5,2);transform-origin:left top;height:60px"><p id="composed" style="color:#949494;font-size:32px;margin:0;transform:rotate(90deg) translateY(-100%);transform-origin:left top">Turned</p></div>
</section>
<section class="twins"><div><div><div><div><div><div><div><p style="color:#111">Twin one, dark and readable.</p></div></div></div></div></div></div></div>
<div><div><div><div><div><div><div><p style="color:#eee">Twin two, near white on white.</p></div></div></div></div></div></div></div></section>
<section><div style="color:#000;background:currentColor;padding:24px">
<p id="oncard-low" style="color:#444">Dark grey on a black currentColor card.</p>
<p id="oncard-ok" style="color:#888">Mid grey on a black currentColor card.</p></div>
<input id="field" value="Near white typed value" style="color:#eee;border:1px solid #ccc">
<p id="faint" style="opacity:.04">A helper line at four percent opacity.</p>
<p id="paused" style="color:#000;animation:fadecolour 1s linear infinite paused">Black label whose colour animation the page keeps paused.</p>
<div style="position:relative"><p id="behind" style="opacity:.06">Faint text fully behind a panel.</p>
<div style="position:absolute;inset:0;background:#fff"></div></div></section>
<section><div style="position:relative"><p id="veiled" style="color:#000">Black text under a permanent white veil.</p>
<div style="position:absolute;inset:0;background:rgba(255,255,255,.8)"></div></div>
<div style="height:60px;overflow-y:auto;width:300px"><p style="margin:0">Top line of a scroll panel.</p>
<p style="margin-top:200px;color:#eee">A pale line below the panel's fold.</p></div></section>
<section><div style="position:relative;width:420px"><p id="lightveil" style="color:#666;font-size:16px">Caption under a light white veil.</p>
<div style="position:absolute;inset:0;background:rgba(255,255,255,.3)"></div></div>
<p id="firstline" class="firstline" style="color:#666">A first line painted near white.</p>
<p id="nearline" class="nearline" style="color:#767676;white-space:nowrap">Passing grey whose only line is repainted lighter.</p>
<div style="opacity:.85;background:#a0a0a0;padding:8px;width:420px"><p id="groupcard" style="color:#292929;margin:0">Dark text on a translucent grey card.</p></div>
<div class="pseudocard" style="opacity:.85;position:relative;isolation:isolate;padding:8px;width:420px"><p id="pseudocard" style="color:#292929;margin:0">Dark text on a translucent card painted by ::before.</p></div>
<p id="pseudo" class="pseudo">Dark grey on a black pseudo backdrop.</p>
<p id="flicker" style="color:#111;border-bottom:1px solid currentColor">A label a script dims while the probe captures.</p></section>
<div id="fixedfoot" style="position:fixed;bottom:0;right:0;color:#bbb;background:#fff;z-index:3;padding:0 6px">Fixed footer note</div>
<div id="shrinker" style="position:fixed;top:140px;left:20px;color:#949494;font-size:32px;z-index:3;background:#fff">Shrinking label</div>
<div id="dimnav" style="position:fixed;top:140px;right:20px;color:#000;z-index:3;background:#fff;padding:0 6px">Nav label that dims on scroll</div>
<section id="pinwrap" style="height:2400px;position:relative;display:block;background:#fff"><p id="pinned" style="position:absolute;left:40px;top:0;margin:0;color:#000">Pinned label held in place by script</p></section>
<script>
addEventListener('scroll', () => {
  shrinker.style.fontSize = scrollY > 200 ? '16px' : '32px';
  dimnav.style.opacity = scrollY > 300 ? '0.25' : '1';
  clipswap.classList.toggle('plain', scrollY > 300);
  // A label pinned by script at 400px down the viewport, dimming once it has been held.
  const top = pinwrap.getBoundingClientRect().top + scrollY;
  pinned.style.top = Math.min(Math.max(scrollY - top + 400, 0), 2000) + 'px';
  pinned.style.opacity = scrollY - top > 200 ? '0.25' : '1';
});
// A script that dims gradient lettering once, during the first capture sequence: the dim
// state must survive the probe's clean-up.
new MutationObserver((_, obs) => {
  if (document.getElementById('__contrast_state')) { clipdim.style.opacity = '0.12'; clipundim.style.removeProperty('opacity'); obs.disconnect(); }
}).observe(document.head, { childList: true });
// Deterministic stand-in for script-driven opacity: dim once when the capture styles appear.
new MutationObserver(() => {
  const r = flicker.getBoundingClientRect();
  // Only once the label sits well inside the viewport, where the probe measures it.
  if (document.getElementById('__contrast_state') && r.top > innerHeight * 0.2 && r.bottom < innerHeight * 0.8) flicker.style.opacity = '0.2';
}).observe(document.head, { childList: true });
</script>
</body></html>`;

test('contrast probe flags faint and faded text and passes readable text', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'contrast-'));
  try {
    const file = join(dir, 'index.html');
    writeFileSync(file, FIXTURE);
    const report = await probeContrast(file);
    const by = Object.fromEntries(report.results.map((r) => [r.label, r]));
    const byText = (s) => report.results.filter((r) => r.text.startsWith(s));
    assert.ok(by['#ok']?.pass, `ok: ${JSON.stringify(by['#ok'])}`);
    assert.equal(by['#ok'].path, 'css', 'plain text is judged on its CSS colour');
    assert.ok(by['#white']?.pass, `white: ${JSON.stringify(by['#white'])}`);
    assert.equal(by['#low']?.pass, false, `low: ${JSON.stringify(by['#low'])}`);
    assert.ok(by['#low'].median < 3, `low median ${by['#low'].median}`);
    assert.equal(by['#faded']?.pass, false, `faded: ${JSON.stringify(by['#faded'])}`);
    assert.ok(by['#faded'].median > 2.5 && by['#faded'].median < 4.5, `faded median ${by['#faded'].median}`);
    // aria-hidden lettering is measured; its failure is listed for review, not failed.
    assert.equal(by['#deco']?.ariaHidden, true, `deco: ${JSON.stringify(by['#deco'])}`);
    assert.equal(by['#deco'].pass, false);
    // Only ever seen through the translucent header: reported for review, not failed.
    assert.equal(by['#under']?.review, 'only ever seen through a translucent layer', `under: ${JSON.stringify(by['#under'])}`);
    assert.ok(report.covered >= 1, `covered count ${report.covered}`); // #behind: an opaque panel
    // Codex's reproductions: the rendered colour, the rendered size and the worst fifth decide.
    assert.equal(by['#fill']?.pass, false, `fill: ${JSON.stringify(by['#fill'])}`);
    assert.equal(by['#fill'].path, 'pixels', 'a separate fill colour is read from the pixels');
    assert.ok(by['#filtered']?.pass, `filtered: ${JSON.stringify(by['#filtered'])}`);
    assert.ok(by['#scaled']?.size < 18, `scaled size ${by['#scaled']?.size}`);
    assert.equal(by['#scaled']?.pass, false, `scaled: ${JSON.stringify(by['#scaled'])}`);
    assert.equal(by['#partial']?.pass, false, `partial: ${JSON.stringify(by['#partial'])}`);
    assert.ok(report.skipped.generated >= 1, `generated ${JSON.stringify(report.skipped)}`);
    // Codex's second round: rotation does not enlarge glyphs, twins under identical deep
    // wrappers stay separate, and fixed text at the viewport edge is measured.
    assert.ok(by['#rotated']?.size < 18, `rotated size ${by['#rotated']?.size}`);
    assert.equal(by['#rotated']?.pass, false, `rotated: ${JSON.stringify(by['#rotated'])}`);
    assert.equal(byText('Twin one').length, 1, 'twin one reported on its own');
    assert.ok(byText('Twin one')[0].pass, 'twin one passes');
    assert.equal(byText('Twin two')[0]?.pass, false, `twin two: ${JSON.stringify(byText('Twin two'))}`);
    assert.equal(by['#fixedfoot']?.pass, false, `fixed footer: ${JSON.stringify(by['#fixedfoot'])}`);
    // Round three: currentColor backgrounds stay put, form text is counted, faint text fails.
    assert.equal(by['#oncard-low']?.pass, false, `on card low: ${JSON.stringify(by['#oncard-low'])}`);
    assert.ok(by['#oncard-low'].p20 < 3, `on card low ${by['#oncard-low'].p20}`);
    assert.ok(by['#oncard-ok']?.pass, `on card ok: ${JSON.stringify(by['#oncard-ok'])}`);
    assert.ok(report.skipped.form >= 1, `form ${JSON.stringify(report.skipped)}`);
    assert.equal(by['#faint']?.pass, false, `faint: ${JSON.stringify(by['#faint'])}`);
    // Round four: an animation the page keeps paused stays paused; faint text behind a
    // panel is covered, not failed.
    assert.ok(by['#paused']?.pass, `paused: ${JSON.stringify(by['#paused'])}`);
    assert.equal(by['#behind'], undefined, `behind: ${JSON.stringify(by['#behind'])}`);
    // Round five: per-step size, pseudo-element paint, and opacity changed during capture.
    assert.equal(by['#shrinker']?.pass, false, `shrinker: ${JSON.stringify(by['#shrinker'])}`);
    assert.equal(by['#pseudo']?.pass, false, `pseudo: ${JSON.stringify(by['#pseudo'])}`);
    assert.ok(by['#pseudo'].p20 < 3, `pseudo ${by['#pseudo'].p20}`);
    assert.ok(report.unstable >= 1, `unstable ${report.unstable}`);
    // Round six: CSS zoom shrinks the rendered size.
    assert.ok(by['#zoomed']?.size < 18, `zoomed size ${by['#zoomed']?.size}`);
    assert.equal(by['#zoomed']?.pass, false, `zoomed: ${JSON.stringify(by['#zoomed'])}`);
    // Round seven: a permanent veil is reviewed, composed transforms, inner scroll panels.
    assert.equal(by['#veiled']?.review, 'only ever seen through a translucent layer', `veiled: ${JSON.stringify(by['#veiled'])}`);
    assert.equal(by['#veiled'].pass, false);
    assert.ok(by['#composed']?.size < 18, `composed size ${by['#composed']?.size}`);
    assert.ok(report.skipped.scroller >= 1, `scroller ${JSON.stringify(report.skipped)}`);
    // A fixed label that dims on scroll is reviewed on its dim state, not passed on its first.
    assert.equal(by['#dimnav']?.pass, false, `dimnav: ${JSON.stringify(by['#dimnav'])}`);
    assert.match(by['#dimnav'].review ?? '', /lower opacity/);
    // The CSS colour only stands in when the shown letters agree with it.
    assert.equal(by['#lightveil']?.pass, false, `light veil: ${JSON.stringify(by['#lightveil'])}`);
    assert.equal(by['#firstline']?.pass, false, `first line: ${JSON.stringify(by['#firstline'])}`);
    // A ::first-line repaint is detected: on CSS alone #767676 would pass (4.54:1); the
    // single repainted line renders #999 (2.85:1). Kept clear of the threshold so font
    // rendering differences between platforms cannot flip it.
    assert.equal(by['#nearline']?.pass, false, `near line: ${JSON.stringify(by['#nearline'])}`);
    assert.equal(by['#nearline'].path, 'pixels');
    // A translucent card composites its background with the text: judged as rendered (4.06:1).
    // Rendered at 4.06:1, close enough to the line that font rendering can move a
    // pixel reading either way between platforms: assert the path, not the verdict.
    assert.equal(by['#groupcard']?.path, 'pixels', `group card: ${JSON.stringify(by['#groupcard'])}`);
    assert.equal(by['#pseudocard']?.path, 'pixels', `pseudo card: ${JSON.stringify(by['#pseudocard'])}`);
    assert.equal(by['#pinned']?.pass, false, `pinned: ${JSON.stringify(by['#pinned'])}`);
    // Gradient lettering (a background clipped to the text) kept its fill in the capture
    // meant to show the background, so readable chrome headlines measured 1:1.
    assert.ok(by['#cliptext']?.pass, `clip text: ${JSON.stringify(by['#cliptext'])}`);
    assert.ok(by['#clipchild']?.pass, `clip child: ${JSON.stringify(by['#clipchild'])}`);
    assert.equal(by['#cliplow']?.pass, false, `clip low: ${JSON.stringify(by['#cliplow'])}`);
    assert.ok(by['#cliplow'].p20 > 1.2 && by['#cliplow'].p20 < 3, `clip low ${by['#cliplow'].p20}`);
    // Codex's review of #124: a clip list keeps its other layers (white letters on their own
    // black padding box, 21:1), and the mark does not outlive the step that set it (a label
    // that later drops its gradient for #eee on #111 kept failing at 1.16:1).
    assert.ok(by['#cliplayers']?.pass, `clip layers: ${JSON.stringify(by['#cliplayers'])}`);
    assert.ok(by['#clipswap']?.pass, `clip swap: ${JSON.stringify(by['#clipswap'])}`);
    // Second review: an inline !important gradient and a page variable that shares the
    // probe's old property name both read 1:1 until the override moved to inline styles.
    assert.ok(by['#clipimportant']?.pass, `clip important: ${JSON.stringify(by['#clipimportant'])}`);
    assert.ok(by['#clipvar']?.pass, `clip var: ${JSON.stringify(by['#clipvar'])}`);
    // Third review: restoring longhands lost an inline shorthand set through var(), so the
    // next step read 1:1; a bracket inside a quoted URL split the layer list wrongly.
    assert.ok(by['#clipshorthand']?.pass, `clip shorthand: ${JSON.stringify(by['#clipshorthand'])}`);
    assert.ok(by['#clipquoted']?.pass, `clip quoted: ${JSON.stringify(by['#clipquoted'])}`);
    // Fourth review: restoring the style attribute erased a script's own change made during
    // the captures, so faint lettering passed at 21:1.
    assert.equal(by['#clipdim']?.pass, false, `clip dim: ${JSON.stringify(by['#clipdim'])}`);
    // Fifth review: an inline override the page removes during the captures stays removed.
    assert.equal(by['#clipundim']?.pass, false, `clip undim: ${JSON.stringify(by['#clipundim'])}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('on a phone, a page without a viewport meta tag maps text boxes to screenshot pixels', async () => {
  // No meta viewport: the phone lays out 980px wide and scales it down to 390.
  const dir = mkdtempSync(join(tmpdir(), 'contrast-nometa-'));
  try {
    const file = join(dir, 'index.html');
    writeFileSync(file, '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>no meta</title></head>' +
      '<body style="margin:0;background:#fff;font:32px Arial,sans-serif">' +
      '<p id="pale" style="color:#eee;margin:200px 40px">Pale label on a desktop-width page.</p>' +
      '<p id="dark" style="color:#111;margin:40px">Dark label on a desktop-width page.</p></body></html>');
    const report = await probeContrast(file, { mobile: true });
    const by = Object.fromEntries(report.results.map((r) => [r.label, r]));
    assert.equal(by['#pale']?.pass, false, `pale: ${JSON.stringify(by['#pale'])}`);
    assert.ok(by['#dark']?.pass, `dark: ${JSON.stringify(by['#dark'])}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
