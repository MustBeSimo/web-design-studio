#!/usr/bin/env node
/**
 * contrast.mjs — text contrast at reading positions, measured on rendered pixels.
 *
 * Automated checkers leave text over gradients, images, video and overlapping
 * layers undecided. This tool scrolls the page in steps. At each settled step it
 * pauses animations and video and takes four viewport captures: the page as shown,
 * then three in which only the measured text changes (hidden, black, white) while
 * all other text stays hidden. Pixels where the black and white captures differ by
 * an even step on all three channels are letter strokes. At those pixels the shown
 * capture gives the rendered text colour (after fill colour, filters, blend modes
 * and opacity) and the hidden capture the background beneath it.
 *
 * aria-hidden text is measured too, and its failures are listed for review rather than
 * failed: WCAG exempts pure decoration, which only a person can confirm.
 *
 * An element fails when a fifth or more of its stroke pixels fall below WCAG AA:
 * 4.5:1, or 3:1 for text rendered at 24px or larger (18.66px bold). It is judged at
 * the steps where its element opacity is highest (a finished reveal), at the worst
 * of those; a translucent colour, such as an inactive label at white/35, is a
 * designed state and is judged as shown.
 *
 * Usage: node tools/page-proof/contrast.mjs <url|file> [--mobile] [--dark]
 *          [--reduced-motion] [--steps N] [--json out.json] [--advisory]
 * Exit 1 when an element fails (0 with --advisory), 2 on setup errors.
 *
 * Left out and counted: steps where a layer covers the text (a fixed header it
 * scrolls under), steps where the text's opacity changed during the captures, and
 * generated (::before/::after), iframe and form-field text. Canvas and SVG text
 * are not text nodes and are not seen. Pixels inside two measured elements are
 * dropped as ambiguous. Colours painted in currentColor are frozen during the
 * captures so they stay put. Text whose element opacity peaks between 2% and 10% fails
 * as too faint (no colour pair reaches 3:1 there); below 2% it is treated as unseen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

/**
 * Pure: measure targets against four RGBA captures of the same viewport.
 * Serialized into a helper page, so it must not reference anything outside itself.
 * targets: [{ key, rects: [{x, y, w, h}], css?, opacity? }] — css [r, g, b, alpha] is the
 * text colour when nothing alters it; without it, or when a layer covers the text, the
 * colour is recovered from the shown capture.
 * returns: [{ key, strokes, peak, exposure, median, p20, p10 }] (contrasts are null
 * with no strokes); peak is the largest even black-to-white step among stroke pixels,
 * which a translucent layer over the text reduces; exposure is the same with no
 * minimum, so faint text that shows through at all is distinguished from hidden text.
 */
export function measureTargets(hidden, black, white, shown, width, height, targets) {
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const boxPixels = (rects) => {
    const set = new Set();
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
      const x1 = Math.min(width, Math.ceil(r.x + r.w)), y1 = Math.min(height, Math.ceil(r.y + r.h));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set.add((y * width + x) * 4);
    }
    return set;
  };
  const boxes = targets.map((t) => boxPixels(t.rects));
  const owners = new Map(); // pixel index -> number of targets whose boxes include it
  for (const set of boxes) for (const i of set) owners.set(i, (owners.get(i) || 0) + 1);
  return targets.map((t, n) => {
    const strokes = [];
    let peak = 0, exposure = 0;
    for (const i of boxes[n]) {
      if (owners.get(i) > 1) continue; // shared with another measured element
      const dr = white[i] - black[i], dg = white[i + 1] - black[i + 1], db = white[i + 2] - black[i + 2];
      const lo = Math.min(dr, dg, db), hi = Math.max(dr, dg, db);
      // Text switched from black to white moves every channel by about the same
      // amount; a background that changed between captures does not.
      if (lo < 2 || hi - lo > 48) continue;
      if (lo > exposure) exposure = lo;
      if (lo < 16) continue;
      if (lo > peak) peak = lo;
      strokes.push([i, lo]);
    }
    const ratios = [];
    // The CSS colour stands in for the rendered one only when the shown pixels agree with
    // it. Antialiasing shifts them by a few levels; a veil, mask, ::first-line colour or
    // anything else that changes the letters shifts them by far more, and then the shown
    // pixels decide. A layer that shrinks the black-to-white step rules it out as well.
    // Thin small text never fills a pixel (its step peaks near 94%), so a step cut-off
    // cannot tell it from a faint veil; the colour-gap check below catches stronger veils.
    let useCss = !!t.css && peak >= 0.6 * 255 * (t.opacity ?? 1);
    let gap = null, gapRel = null;
    if (useCss) {
      const gaps = [], rels = [];
      for (const [i, lo] of strokes) {
        const c = lo / peak;
        if (c < 0.9) continue;
        let g = 0, d = 0;
        for (let k = 0; k < 3; k++) {
          const recovered = clamp((shown[i + k] - (1 - c) * hidden[i + k]) / c);
          const expected = t.css[k] * t.css[3] + hidden[i + k] * (1 - t.css[3]);
          g = Math.max(g, Math.abs(recovered - expected));
          d = Math.max(d, Math.abs(hidden[i + k] - expected));
        }
        gaps.push(g); rels.push(g / Math.max(d, 1));
      }
      gaps.sort((p, q) => p - q); rels.sort((p, q) => p - q);
      if (gaps.length) { gap = gaps[Math.floor(gaps.length / 2)]; gapRel = rels[Math.floor(rels.length / 2)]; }
      if (gap === null || gap > 24) useCss = false;
    }
    for (const [i, lo] of strokes) {
      // Coverage: how much of this pixel the glyph fills, from its black-to-white step.
      // An antialiased pixel shows text and background blended, so recover the text
      // colour at full coverage, keeping pixels the glyph mostly fills.
      const c = lo / peak;
      if (c < 0.75) continue;
      let tr, tg, tb;
      if (useCss) {
        // Nothing alters the text colour, so use its CSS value over the real background:
        // browsers blend antialiased text non-linearly, which makes recovered pixels read light.
        const a = t.css[3];
        tr = t.css[0] * a + hidden[i] * (1 - a);
        tg = t.css[1] * a + hidden[i + 1] * (1 - a);
        tb = t.css[2] * a + hidden[i + 2] * (1 - a);
      } else {
        tr = clamp((shown[i] - (1 - c) * hidden[i]) / c);
        tg = clamp((shown[i + 1] - (1 - c) * hidden[i + 1]) / c);
        tb = clamp((shown[i + 2] - (1 - c) * hidden[i + 2]) / c);
      }
      const l1 = lum(tr, tg, tb), l2 = lum(hidden[i], hidden[i + 1], hidden[i + 2]);
      ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
    }
    const path = useCss ? 'css' : 'pixels';
    if (!ratios.length) return { key: t.key, strokes: 0, peak, exposure, path, gap, gapRel, median: null, p20: null, p10: null };
    ratios.sort((p, q) => p - q);
    // The k-th smallest, k = the share rounded up: p20 below a threshold means at least
    // a fifth of the stroke pixels are below it.
    const at = (q) => ratios[Math.max(0, Math.ceil(ratios.length * q) - 1)];
    return { key: t.key, strokes: ratios.length, peak, exposure, path, gap, gapRel, median: at(0.5), p20: at(0.2), p10: at(0.1) };
  });
}

/**
 * The steps that judge an element: those at its peak opacity (a reveal has finished) that
 * also show a fair share of its letters. A step that catches a sliver of them, one or two
 * stroke pixels as the text is cut off or crossed by an edge, measures noise, not text.
 * A small glyph that never shows more than a few stroke pixels is still judged.
 */
export function settledRuns(open) {
  const peak = Math.max(...open.map((r) => r.opacity));
  const measured = open.filter((r) => r.opacity >= peak - 0.02 && r.p20 !== null);
  // Stroke pixels grow with the square of the rendered size, so compare densities: a header
  // that shrinks on scroll is still judged at its small size.
  const density = (r) => r.strokes / (r.size || 1) ** 2;
  const densest = Math.max(0, ...measured.map(density));
  // The few-pixel floor for slivers scales the same way, from the largest rendered size.
  const floor = Math.min(4, Math.max(0, ...measured.map((r) => r.strokes)));
  const largest = Math.max(1, ...measured.map((r) => r.size || 1));
  return measured.filter((r) => density(r) >= 0.25 * densest && r.strokes >= floor * ((r.size || 1) / largest) ** 2);
}

/**
 * The verdict for one element from its measured steps: the worst settled step, or what
 * readers see through a translucent layer when no step is exposed. Returns { result },
 * { covered: true } or { unmeasured: true }.
 */
export function judgeElement(e) {
  const open = e.runs.filter((r) => !r.covered);
  if (!open.length) {
    // Never exposed. If it shows through a translucent layer, report what readers see.
    const seenThrough = e.runs.filter((r) => r.raw && r.raw.p20 !== null);
    if (!seenThrough.length) return { covered: true };
    const w = seenThrough.reduce((a, b) => (b.raw.p20 / b.need < a.raw.p20 / a.need ? b : a));
    return { result: { key: e.key, label: e.label, text: e.text, ariaHidden: e.ariaHidden, size: w.size, need: w.need,
      opacity: +w.opacity.toFixed(2), p20: +w.raw.p20.toFixed(2), median: +w.raw.median.toFixed(2), p10: +w.raw.p10.toFixed(2),
      at: +w.at.toFixed(2), pass: w.raw.p20 >= w.need, review: 'only ever seen through a translucent layer' } };
  }
  // A reveal animates element opacity: judge only the steps where it has finished.
  const peak = Math.max(...open.map((r) => r.opacity));
  const settled = settledRuns(open);
  if (!settled.length) return { unmeasured: true };
  // The worst step relative to its own threshold.
  const worst = settled.reduce((a, b) => (b.p20 / b.need < a.p20 / a.need ? b : a));
  const result = { key: e.key, label: e.label, text: e.text, ariaHidden: e.ariaHidden, size: worst.size, need: worst.need, opacity: +worst.opacity.toFixed(2),
    p20: +worst.p20.toFixed(2), median: +worst.median.toFixed(2), p10: +worst.p10.toFixed(2),
    at: +worst.at.toFixed(2), pass: worst.p20 >= worst.need, path: worst.path,
    runs: e.runs.map((r) => ({ at: +r.at.toFixed(2), opacity: +r.opacity.toFixed(2), size: r.size, need: r.need, covered: r.covered, moved: r.moved,
      peak: r.peak, strokes: r.strokes, path: r.path, gap: r.gap, gapRel: r.gapRel === null || r.gapRel === undefined ? null : +r.gapRel.toFixed(3),
      p20: r.p20 === null ? null : +r.p20.toFixed(2) })) };
  // Text held in place across scroll steps (fixed, sticky or pinned) does not scroll
  // in, so its dimmer states are states readers see, not a reveal in progress: list
  // sustained failures there for review.
  const heldInPlace = (r) => e.fixed || e.runs.some((o) => o !== r && o.at !== r.at && Math.abs(o.y - r.y) <= 4);
  const dimFails = open.filter((r) => heldInPlace(r) && r.p20 !== null && r.opacity < peak - 0.02 && r.opacity >= 0.1 && r.p20 < r.need);
  if (result.pass && dimFails.length >= 2) {
    const d = dimFails.reduce((a, b) => (b.p20 / b.need < a.p20 / a.need ? b : a));
    Object.assign(result, { pass: false, review: `falls below AA at lower opacity on ${dimFails.length} steps`,
      opacity: +d.opacity.toFixed(2), p20: +d.p20.toFixed(2), median: +d.median.toFixed(2), p10: +d.p10.toFixed(2),
      at: +d.at.toFixed(2), size: d.size, need: d.need });
  }
  return { result };
}

/** Serialized into the page: visible text elements in the viewport, marked for the captures. */
export function collectTargets() {
  const out = new Map();
  // Elements whose background fills lettering, with the layers to keep in the captures.
  window.__contrastClips = new Map();
  const skipped = { generated: 0, iframe: 0, form: 0, scroller: 0 };
  const pathOf = (el) => {
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 6; n = n.parentElement) {
      if (n.id) { parts.unshift('#' + n.id); break; }
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
    }
    return parts.join(' > ');
  };
  // The screenshot shows the visual viewport. Without a viewport meta tag a phone lays
  // the page out wider and scales it down, so map CSS boxes to screenshot pixels.
  const vv = window.visualViewport || { offsetLeft: 0, offsetTop: 0, width: innerWidth, height: innerHeight, scale: 1 };
  const inView = (r) => r.bottom > vv.offsetTop && r.top < vv.offsetTop + vv.height && r.right > vv.offsetLeft && r.left < vv.offsetLeft + vv.width;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!el || !/\S/.test(node.textContent)) continue;
    if (el.closest('script,style,noscript,template,svg,canvas')) continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()]
      .filter((r) => r.height >= 6 && r.width >= 2 && inView(r))
      .map((r) => ({ x: (r.left - vv.offsetLeft) * vv.scale, y: (r.top - vv.offsetTop) * vv.scale, w: r.width * vv.scale, h: r.height * vv.scale }));
    if (!rects.length) continue;
    // Each element keeps one id for the whole run, so identical DOM paths never merge.
    window.__contrastSeq = window.__contrastSeq || 0;
    if (!el.__contrastId) el.__contrastId = String(++window.__contrastSeq);
    const key = el.__contrastId;
    let entry = out.get(key);
    if (!entry) {
      const cs = getComputedStyle(el);
      let opacity = 1, blended = false, fixed = false, zoom = 1;
      const matrices = []; // innermost first
      for (let p = el; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        opacity *= Number(s.opacity);
        if (s.mixBlendMode !== 'normal' || s.filter !== 'none') blended = true;
        if (s.position === 'fixed' || s.position === 'sticky') fixed = true;
        // Each element's transform in CSS order: translate, rotate, scale, then transform.
        let m = new DOMMatrix();
        const deg = /^(-?[\d.]+)deg$/.exec(s.rotate || '');
        if (deg) m = m.rotate(0, 0, Number(deg[1]));
        if (s.scale && s.scale !== 'none') {
          const v = s.scale.split(/\s+/).map(Number);
          m = m.scale(v[0], v.length > 1 ? v[1] : v[0]);
        }
        if (s.transform && s.transform !== 'none') m = m.multiply(new DOMMatrix(s.transform));
        matrices.push(m);
        const z = parseFloat(s.zoom);
        if (Number.isFinite(z) && z > 0) zoom *= z; // CSS zoom also shrinks the glyphs
      }
      // Rendered size: compose outermost to innermost, then measure where the glyph's
      // vertical axis lands; rotation alone leaves it at 1.
      const total = matrices.reverse().reduce((acc, m) => acc.multiply(m), new DOMMatrix());
      const scale = Math.hypot(total.m21, total.m22, total.m23) * zoom;
      // aria-hidden lettering may be decoration (exempt) or visible copy hidden by mistake;
      // it is measured and its failures are reported for review, not as failures.
      const ariaHidden = !!el.closest('[aria-hidden="true"]');
      // The CSS colour stands for the rendered one unless a filter, blend mode, separate fill
      // colour or background-clipped fill changes the glyphs; then the shown pixels decide.
      const rgba = (v) => { const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/.exec(v); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
      const colour = rgba(cs.color);
      // ::first-line and ::first-letter can repaint part of the text in another colour.
      const pseudoColour = ['::first-line', '::first-letter'].some((ps) => getComputedStyle(el, ps).color !== cs.color);
      // A translucent group composites whatever it paints (backgrounds, pseudo-elements,
      // children) together with the text, so the CSS colour over the captured background can
      // overstate contrast: below full opacity the shown pixels decide. Reveals lose nothing,
      // since they are judged once finished.
      // Lettering filled by a background clipped to the glyphs (gradient headlines), on the
      // element or an ancestor, keeps that fill when the captures make text transparent.
      // Record the painting element with the layers that stay (those not clipped to the text,
      // such as a box behind the letters), so the captures drop only the lettering's fill,
      // and read the shown pixels. The override is applied inline, after the shown capture.
      // Split a layer list on top-level commas; brackets inside quoted URLs do not count.
      const layersOf = (v) => { const out = []; let depth = 0, cur = '', quote = '';
        for (let i = 0; i < v.length; i++) { const ch = v[i];
          if (quote) { if (ch === '\\') { cur += ch + (v[++i] ?? ''); continue; } if (ch === quote) quote = ''; }
          else if (ch === '"' || ch === "'") quote = ch;
          else if (ch === '(') depth++; else if (ch === ')') depth--;
          if (ch === ',' && depth === 0 && !quote) { out.push(cur.trim()); cur = ''; } else cur += ch; }
        out.push(cur.trim()); return out; };
      let clipped = false;
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
        const ns = n === el ? cs : getComputedStyle(n);
        const clips = [ns.webkitBackgroundClip, ns.backgroundClip].find((v) => /(^|,)\s*text\s*(,|$)/.test(v || ''));
        if (!clips) continue;
        clipped = true;
        if (window.__contrastClips.has(n)) continue;
        const list = clips.split(',').map((s) => s.trim()), clipOf = (i) => list[i % list.length];
        const images = layersOf(ns.backgroundImage);
        // The background colour is clipped like the bottom layer.
        window.__contrastClips.set(n, [images.map((img, i) => (clipOf(i) === 'text' ? 'none' : img)).join(', '),
          clipOf(images.length - 1) === 'text' ? 'transparent' : ns.backgroundColor]);
      }
      const simple = colour && opacity === 1 && !blended && !pseudoColour && !clipped && cs.webkitTextFillColor === cs.color &&
        cs.getPropertyValue('-webkit-text-stroke-width') === '0px';
      const css = simple ? [colour[0], colour[1], colour[2], colour[3] * opacity] : null;
      entry = { key, label: pathOf(el), text: '', rects: [], opacity, blended, fixed, ariaHidden, css,
        size: +(parseFloat(cs.fontSize) * (Number.isFinite(scale) && scale > 0 ? scale : 1)).toFixed(2),
        weight: parseInt(cs.fontWeight, 10) || 400 };
      out.set(key, entry);
    }
    // Scrolling text is measured away from the viewport's very edges; fixed and sticky
    // text is read wherever it sits, so it is always measured.
    const mid = rects.reduce((s, r) => s + r.y + r.h / 2, 0) / rects.length;
    const viewH = vv.height * vv.scale;
    if (!entry.fixed && (mid < viewH * 0.04 || mid > viewH * 0.96)) continue;
    el.setAttribute('data-contrast-target', key);
    if (!entry.box) { const b = el.getBoundingClientRect(); entry.box = [b.left, b.top]; }
    entry.text = (entry.text + ' ' + node.textContent.trim()).trim().slice(0, 48);
    entry.rects.push(...rects);
  }
  // Text this probe cannot isolate, counted so the report does not overstate coverage.
  for (const el of document.body.querySelectorAll('*')) {
    for (const pseudo of ['::before', '::after']) {
      const content = getComputedStyle(el, pseudo).content;
      if (content && content !== 'none' && content !== 'normal' && /\p{L}/u.test(content) && inView(el.getBoundingClientRect())) skipped.generated++;
    }
  }
  for (const frame of document.querySelectorAll('iframe')) if (inView(frame.getBoundingClientRect())) skipped.iframe++;
  // Inner scroll panels are not scrolled, so text below their fold is never seen.
  for (const el of document.body.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    if (!/(auto|scroll)/.test(cs.overflowY + cs.overflowX)) continue;
    if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) continue;
    if (/\S/.test(el.textContent) && inView(el.getBoundingClientRect())) skipped.scroller++;
  }
  // Form values, placeholders and input-button labels are painted text but not text nodes.
  for (const f of document.querySelectorAll('input,textarea,select')) {
    if (!inView(f.getBoundingClientRect()) || !f.checkVisibility({ visibilityProperty: true })) continue;
    if (['hidden', 'checkbox', 'radio', 'range', 'color', 'file', 'image'].includes((f.type || '').toLowerCase())) continue;
    if ((f.value && String(f.value).trim()) || f.placeholder) skipped.form++;
  }
  return { targets: [...out.values()].filter((t) => t.rects.length), skipped };
}

// Every other text node stays hidden in the hidden/black/white captures, so only the
// measured elements' letters change between them.
const STATE_CSS = (color) => '*:not(svg):not(svg *){color:transparent!important;-webkit-text-fill-color:transparent!important;' +
  'text-shadow:none!important;-webkit-text-stroke:0!important;caret-color:transparent!important;' +
  'text-decoration-color:transparent!important;transition:none!important}' +
  // Underlines and other decorations stay hidden: contrast is judged on the letters, and a
  // faint decorative underline would otherwise count as stroke pixels.
  `[data-contrast-target]{color:${color}!important;-webkit-text-fill-color:${color}!important;text-decoration-color:transparent!important}`;

function findBrowser(explicit) {
  const candidates = [explicit, process.env.CHROME_PATH,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return candidates.find((c) => c && fs.existsSync(c));
}

/** Run the probe; returns { results, skipped, unmeasured, covered, unstable, steps }. */
export async function probeContrast(target, { mobile = false, dark = false, reducedMotion = false, steps = 0, browserPath } = {}) {
  const exe = findBrowser(browserPath);
  if (!exe) throw new Error('no Chrome/Chromium found; set $CHROME_PATH');
  const { chromium } = await import('playwright-core');
  const url = /^https?:\/\//.test(target) ? target : pathToFileURL(path.resolve(target)).href;
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 1,
      isMobile: mobile, hasTouch: mobile, colorScheme: dark ? 'dark' : 'light',
      reducedMotion: reducedMotion ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    const helper = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForTimeout(2000);
    const { vh, max } = await page.evaluate(() => ({ vh: innerHeight, max: Math.max(0, document.documentElement.scrollHeight - innerHeight) }));
    const count = steps > 0 ? steps : Math.ceil(max / (vh * 0.5));
    const seen = new Map();
    const skipped = { generated: 0, iframe: 0, form: 0, scroller: 0 };
    let unstable = 0;
    for (let k = 0; k <= count; k++) {
      await page.evaluate((y) => window.scrollTo(0, y), count ? Math.round((max * k) / count) : 0);
      await page.waitForTimeout(1200);
      await page.evaluate(() => {
        window.__contrastPaused = document.getAnimations().filter((a) => a.playState === 'running');
        for (const a of window.__contrastPaused) a.pause();
        for (const v of document.querySelectorAll('video')) { v.dataset.contrastWasPlaying = String(!v.paused); v.pause(); }
      });
      const found = await page.evaluate(collectTargets);
      skipped.generated = Math.max(skipped.generated, found.skipped.generated);
      skipped.iframe = Math.max(skipped.iframe, found.skipped.iframe);
      skipped.form = Math.max(skipped.form, found.skipped.form);
      skipped.scroller = Math.max(skipped.scroller, found.skipped.scroller);
      const shots = {};
      if (found.targets.length) {
        shots.shown = (await page.screenshot({ type: 'png' })).toString('base64');
        // The capture styles change every element's color, so anything painted in
        // currentColor (a card's background, a border, an icon) would change with it.
        // Freeze each colour that equals the element's text colour first.
        await page.evaluate(() => {
          const props = ['background-color', 'border-top-color', 'border-right-color', 'border-bottom-color',
            'border-left-color', 'outline-color', 'column-rule-color', 'fill', 'stroke'];
          const paintedInColour = (cs) => {
            const frozen = [];
            for (const p of props) if (cs.getPropertyValue(p) === cs.color) frozen.push([p, cs.getPropertyValue(p)]);
            for (const p of ['box-shadow', 'background-image', 'text-shadow']) {
              const v = cs.getPropertyValue(p);
              if (v && v !== 'none' && (v.includes(cs.color) || /currentcolor/i.test(v))) frozen.push([p, v]);
            }
            return frozen;
          };
          // Lettering elements get their whole style attribute back afterwards: restoring
          // longhands would lose an inline shorthand written with var().
          window.__contrastClipStyles = [...(window.__contrastClips || new Map()).keys()].map((el) => [el, el.getAttribute('style')]);
          // Restore only what the probe set, so a script's own inline changes survive.
          window.__contrastFrozen = [];
          const pseudoRules = [];
          let n = 0;
          for (const el of document.querySelectorAll('*')) {
            for (const [p, v] of paintedInColour(getComputedStyle(el))) {
              window.__contrastFrozen.push([el, p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
              el.style.setProperty(p, v, 'important');
            }
            // Pseudo-elements take no inline style: freeze them with a rule keyed to the element.
            for (const pseudo of ['::before', '::after']) {
              const pcs = getComputedStyle(el, pseudo);
              if (pcs.content === 'none' || pcs.content === 'normal') continue;
              const frozen = paintedInColour(pcs);
              if (!frozen.length) continue;
              if (!el.hasAttribute('data-contrast-pseudo')) el.setAttribute('data-contrast-pseudo', String(++n));
              pseudoRules.push(`[data-contrast-pseudo="${el.getAttribute('data-contrast-pseudo')}"]${pseudo}{` +
                frozen.map(([p, v]) => `${p}:${v}!important`).join(';') + '}');
            }
          }
          // Lettering filled by a clipped background loses that fill in the remaining captures.
          // Inline and important, so a page's own inline !important background cannot win.
          for (const [el, [image, color]] of window.__contrastClips || []) {
            el.style.setProperty('background-image', image, 'important');
            el.style.setProperty('background-color', color, 'important');
          }
          const freeze = document.createElement('style'); freeze.id = '__contrast_freeze'; freeze.textContent = pseudoRules.join('\n');
          const s = document.createElement('style'); s.id = '__contrast_state';
          document.head.append(freeze, s);
        });
        for (const [name, color] of [['hidden', 'transparent'], ['black', '#000'], ['white', '#fff']]) {
          await page.evaluate((css) => { document.getElementById('__contrast_state').textContent = css; }, STATE_CSS(color));
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          shots[name] = (await page.screenshot({ type: 'png' })).toString('base64');
        }
      }
      // Script-driven opacity can keep changing while CSS animations are paused:
      // re-read each element's opacity after the captures and drop the step if it moved.
      const opacityAfter = await page.evaluate(() => {
        const out = {};
        document.getElementById('__contrast_state')?.remove();
        document.getElementById('__contrast_freeze')?.remove();
        for (const el of document.querySelectorAll('[data-contrast-pseudo]')) el.removeAttribute('data-contrast-pseudo');
        for (const [el, p, value, priority] of window.__contrastFrozen || []) {
          if (value) el.style.setProperty(p, value, priority); else el.style.removeProperty(p);
        }
        for (const [el, style] of window.__contrastClipStyles || []) {
          // Put the attribute back verbatim, then re-apply what the page itself changed during
          // the captures (anything but the backgrounds the probe overrode): values it set and
          // properties it removed.
          const live = [...el.style].filter((p) => !p.startsWith('background'))
            .map((p) => [p, el.style.getPropertyValue(p), el.style.getPropertyPriority(p)]);
          const kept = new Set(live.filter(([, v]) => v).map(([p]) => p));
          if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
          for (const p of [...el.style]) if (!p.startsWith('background') && el.style.getPropertyValue(p) && !kept.has(p)) el.style.removeProperty(p);
          for (const [p, v, pr] of live) {
            if (el.style.getPropertyValue(p) !== v || el.style.getPropertyPriority(p) !== pr) el.style.setProperty(p, v, pr);
          }
        }
        window.__contrastFrozen = [];
        window.__contrastClips = null;
        window.__contrastClipStyles = null;
        for (const el of document.querySelectorAll('[data-contrast-target]')) {
          let o = 1;
          for (let p = el; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity);
          const b = el.getBoundingClientRect();
          out[el.getAttribute('data-contrast-target')] = { o, x: b.left, y: b.top };
          el.removeAttribute('data-contrast-target');
        }
        for (const a of window.__contrastPaused || []) a.play(); // only those the page was running
        window.__contrastPaused = [];
        for (const v of document.querySelectorAll('video')) if (v.dataset.contrastWasPlaying === 'true') v.play().catch(() => {});
        return out;
      });
      if (!found.targets.length) continue;
      const measured = await helper.evaluate(async ({ shots, targets, src }) => {
        const decode = async (b64) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
          const canvas = new OffscreenCanvas(bmp.width, bmp.height);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(bmp, 0, 0);
          return { data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
        };
        const [hidden, black, white, shown] = await Promise.all([shots.hidden, shots.black, shots.white, shots.shown].map(decode));
        const measure = new Function('return (' + src + ')')();
        return measure(hidden.data, black.data, white.data, shown.data, hidden.w, hidden.h, targets);
      }, { shots, targets: found.targets.map(({ key, rects, css, opacity }) => ({ key, rects, css, opacity })), src: measureTargets.toString() });
      const byKey = new Map(found.targets.map((t) => [t.key, t]));
      for (const m of measured) {
        const t = byKey.get(m.key);
        // Script can move or fade an element while CSS animations are paused; the four
        // captures then disagree, so drop the step.
        const after = opacityAfter[m.key];
        const moved = !!after && (Math.abs(after.o - t.opacity) > 0.02 ||
          Math.abs(after.x - t.box[0]) > 0.5 || Math.abs(after.y - t.box[1]) > 0.5);
        if (moved) unstable++;
        // Uncovered text switching from black to white moves about 255 x its element
        // opacity; much less means a layer lies over it. Filters and blend modes change
        // that step themselves, so the rule does not apply to them.
        const covered = !t.blended && m.peak < 0.6 * 255 * t.opacity;
        const usable = !covered && !moved;
        const list = seen.get(m.key) || { key: m.key, label: t.label, text: t.text, ariaHidden: t.ariaHidden, fixed: t.fixed, runs: [] };
        // Size and weight per step: a header can shrink on scroll and change its threshold.
        const need = t.size >= 24 || (t.size >= 18.66 && t.weight >= 700) ? 3 : 4.5;
        const y = Math.round(t.rects.reduce((sum, r) => sum + r.y + r.h / 2, 0) / t.rects.length);
        list.runs.push({ opacity: t.opacity, size: t.size, need, y, covered, moved, peak: m.peak, exposure: m.exposure, path: m.path, gap: m.gap, gapRel: m.gapRel, strokes: m.strokes,
          median: usable ? m.median : null, p20: usable ? m.p20 : null, p10: usable ? m.p10 : null,
          raw: moved ? null : { p20: m.p20, median: m.median, p10: m.p10 }, at: count ? k / count : 0 });
        seen.set(m.key, list);
      }
    }
    const results = [];
    let unmeasured = 0, covered = 0;
    for (const e of seen.values()) {
      const brightest = Math.max(...e.runs.map((r) => r.opacity));
      const brightRun = e.runs.find((r) => r.opacity === brightest);
      if (brightest < 0.02) continue; // never visible: at most the first frame of a fade
      // Below 10% element opacity no colour pair reaches 3:1, and the black-to-white step
      // is too small to find strokes or tell a covering layer: fail it as too faint.
      // Faint text must show at some step (half its expected black-to-white step); text
      // that is faint and also behind an opaque layer is counted as covered instead.
      const exposed = e.runs.some((r) => r.exposure >= Math.max(2, 0.5 * 255 * r.opacity));
      if (brightest < 0.1 && !exposed) { covered++; continue; }
      if (brightest < 0.1) {
        results.push({ key: e.key, label: e.label, text: e.text, ariaHidden: e.ariaHidden, size: brightRun.size, need: brightRun.need, opacity: +brightest.toFixed(2),
          p20: null, median: null, p10: null, at: null, pass: false, note: 'too faint to read: element opacity never reaches 10%' });
        continue;
      }
      const v = judgeElement(e);
      if (v.covered) covered++;
      else if (v.unmeasured) unmeasured++;
      else results.push(v.result);
    }
    return { results, skipped, unmeasured, covered, unstable, steps: count + 1 };
  } finally {
    await browser.close();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const args = process.argv.slice(2);
  const flag = (n) => args.includes(`--${n}`);
  const opt = (n) => { const i = args.indexOf(`--${n}`); return i > -1 ? args[i + 1] : undefined; };
  const target = args.find((a, i) => !a.startsWith('--') && !['--steps', '--json', '--browser'].includes(args[i - 1]));
  if (!target) { console.error('usage: contrast.mjs <url|file> [--mobile] [--dark] [--reduced-motion] [--steps N] [--json out.json] [--advisory]'); process.exit(2); }
  try {
    const report = await probeContrast(target, { mobile: flag('mobile'), dark: flag('dark'), reducedMotion: flag('reduced-motion'), steps: Number(opt('steps') || 0), browserPath: opt('browser') });
    const reviewOf = (r) => r.review ?? (r.ariaHidden ? 'aria-hidden: exempt only if decoration' : null);
    const fails = report.results.filter((r) => !r.pass && !reviewOf(r));
    const review = report.results.filter((r) => !r.pass && reviewOf(r));
    for (const r of [...fails, ...review]) {
      const why = r.note ?? `a fifth of strokes below ${r.p20}:1 (need ${r.need}; median ${r.median}) at ${Math.round(r.at * 100)}% scroll`;
      console.log(`${reviewOf(r) ? `REVIEW (${reviewOf(r)})` : 'FAIL'} ${why}, ${r.size}px :: ${r.label} "${r.text}"`);
    }
    const s = report.skipped;
    console.log(`contrast: ${report.results.length} text element(s) measured over ${report.steps} step(s); ${fails.length} below AA; ${review.length} for review; ` +
      `${report.unmeasured} unmeasured; ${report.covered} only ever under another layer; ${report.unstable} step(s) dropped as moving; ` +
      `not measured: ${s.generated} generated, ${s.iframe} iframe, ${s.form} form field, ${s.scroller} inner scroll panel`);
    if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(report, null, 2));
    process.exit(fails.length && !flag('advisory') ? 1 : 0);
  } catch (e) {
    console.error('contrast:', e.message);
    process.exit(2);
  }
}
