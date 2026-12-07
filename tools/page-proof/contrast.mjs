#!/usr/bin/env node
/**
 * contrast.mjs — text contrast at reading positions, measured on rendered pixels.
 *
 * Automated checkers leave text over gradients, images, video and overlapping
 * layers undecided. This tool scrolls the page in steps. At each settled step it
 * pauses animations and video, takes three viewport captures with the measured text
 * hidden, black and white while all other text stays hidden (layout, scrims and
 * background unchanged), takes the
 * pixels where the black and white captures differ as letter strokes, and compares
 * each text element's computed colour, at its effective opacity, with the hidden
 * capture beneath those strokes. Each element is judged at the steps where its
 * element opacity is highest (its settled reveal), at its lowest median contrast
 * there; a colour that is itself translucent (an inactive nav label at white/35,
 * say) is a designed state and is judged as shown. WCAG AA thresholds: 4.5:1, or
 * 3:1 for text 24px or larger (18.66px bold).
 *
 * Usage: node tools/page-proof/contrast.mjs <url|file> [--mobile] [--dark]
 *          [--reduced-motion] [--steps N] [--json out.json] [--advisory]
 * Exit 1 when an element fails (0 with --advisory), 2 on setup errors.
 *
 * Limits: text drawn into canvas, SVG text, and gradient-filled text
 * (background-clip: text) are not measured; the report counts what it skipped.
 * Steps where a translucent or opaque layer covers the text (a fixed header it
 * scrolls under) are left out; text that is only ever covered is counted apart.
 * Borders and icons painted with currentColor inside a text element's box can be
 * counted as strokes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

/**
 * Pure: measure targets against three RGBA captures of the same viewport.
 * Serialized into a helper page, so it must not reference anything outside itself.
 * targets: [{ key, rects: [{x, y, w, h}], rgb: [r, g, b], alpha }]
 * returns: [{ key, strokes, peak, median, p10 }] (median/p10 are null with no strokes);
 * peak is the largest even black-to-white step found, which a translucent layer over
 * the text (a fixed header it scrolls under, say) reduces.
 */
export function measureTargets(hidden, black, white, width, height, targets) {
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const owners = new Map(); // pixel index -> number of targets whose boxes include it
  for (const t of targets) {
    const mine = new Set();
    for (const r of t.rects) {
      const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
      const x1 = Math.min(width, Math.ceil(r.x + r.w)), y1 = Math.min(height, Math.ceil(r.y + r.h));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) mine.add((y * width + x) * 4);
    }
    for (const i of mine) owners.set(i, (owners.get(i) || 0) + 1);
  }
  return targets.map((t) => {
    const seen = new Set();
    const strokes = [];
    let peak = 0;
    for (const r of t.rects) {
      const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
      const x1 = Math.min(width, Math.ceil(r.x + r.w)), y1 = Math.min(height, Math.ceil(r.y + r.h));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          if (seen.has(i) || owners.get(i) > 1) continue; // shared with another measured element
          seen.add(i);
          const dr = white[i] - black[i], dg = white[i + 1] - black[i + 1], db = white[i + 2] - black[i + 2];
          const lo = Math.min(dr, dg, db), hi = Math.max(dr, dg, db);
          // Text switched from black to white moves every channel by about the same
          // amount; a background that changed between captures does not.
          if (lo < 16 || hi - lo > 48) continue;
          if (lo > peak) peak = lo;
          strokes.push([i, lo]);
        }
      }
    }
    const ratios = [];
    for (const [i, lo] of strokes) {
      if (lo < peak * 0.5) continue; // keep glyph interiors, drop thin antialiased edges
      const br = hidden[i], bg = hidden[i + 1], bb = hidden[i + 2];
      const a = t.alpha;
      const fr = t.rgb[0] * a + br * (1 - a), fg = t.rgb[1] * a + bg * (1 - a), fb = t.rgb[2] * a + bb * (1 - a);
      const l1 = lum(fr, fg, fb), l2 = lum(br, bg, bb);
      ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
    }
    if (!ratios.length) return { key: t.key, strokes: 0, peak, median: null, p10: null };
    ratios.sort((p, q) => p - q);
    return { key: t.key, strokes: ratios.length, peak, median: ratios[Math.floor(ratios.length / 2)], p10: ratios[Math.floor(ratios.length * 0.1)] };
  });
}

/** Serialized into the page: visible text elements whose text sits in the reading band. */
export function collectTargets() {
  const out = new Map();
  let skipped = 0;
  const pathOf = (el) => {
    const parts = [];
    for (let n = el; n && n !== document.body && parts.length < 6; n = n.parentElement) {
      if (n.id) { parts.unshift('#' + n.id); break; }
      const same = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(n) + 1})` : ''));
    }
    return parts.join(' > ');
  };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!el || !/\S/.test(node.textContent)) continue;
    if (el.closest('script,style,noscript,template,svg,canvas,[aria-hidden="true"]')) continue;
    if (!el.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()]
      .filter((r) => r.height >= 6 && r.width >= 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)
      .map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
    if (!rects.length) continue;
    const mid = rects.reduce((s, r) => s + r.y + r.h / 2, 0) / rects.length;
    if (mid < innerHeight * 0.04 || mid > innerHeight * 0.96) continue; // a sliver at the viewport edge
    const cs = getComputedStyle(el);
    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') { skipped++; continue; }
    const m = cs.color.match(/rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/);
    if (!m) { skipped++; continue; }
    let opacity = 1;
    for (let p = el; p; p = p.parentElement) opacity *= Number(getComputedStyle(p).opacity);
    const key = pathOf(el);
    el.setAttribute('data-contrast-target', '');
    const entry = out.get(key) || {
      key, text: '', rects: [], rgb: [+m[1], +m[2], +m[3]], opacity,
      alpha: (m[4] === undefined ? 1 : +m[4]) * opacity,
      size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10) || 400,
    };
    entry.text = (entry.text + ' ' + node.textContent.trim()).trim().slice(0, 48);
    entry.rects.push(...rects);
    out.set(key, entry);
  }
  return { targets: [...out.values()], skipped };
}

// Every other text node stays hidden in all three captures, so only the measured
// elements' letters change between them.
const STATE_CSS = (color) => '*:not(svg):not(svg *){color:transparent!important;-webkit-text-fill-color:transparent!important;' +
  'text-shadow:none!important;-webkit-text-stroke:0!important;caret-color:transparent!important;' +
  'text-decoration-color:transparent!important;transition:none!important}' +
  `[data-contrast-target]{color:${color}!important;-webkit-text-fill-color:${color}!important;text-decoration-color:${color}!important}`;

function findBrowser(explicit) {
  const candidates = [explicit, process.env.CHROME_PATH,
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return candidates.find((c) => c && fs.existsSync(c));
}

/** Run the probe; returns { results, skipped, unmeasured, steps }. */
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
    const count = steps > 0 ? steps : Math.min(80, Math.ceil(max / (vh * 0.5)));
    const seen = new Map();
    let skipped = 0;
    for (let k = 0; k <= count; k++) {
      await page.evaluate((y) => window.scrollTo(0, y), count ? Math.round((max * k) / count) : 0);
      await page.waitForTimeout(1200);
      const found = await page.evaluate(collectTargets);
      skipped += found.skipped;
      if (!found.targets.length) continue;
      await page.evaluate(() => {
        for (const a of document.getAnimations()) a.pause();
        for (const v of document.querySelectorAll('video')) { v.dataset.contrastWasPlaying = String(!v.paused); v.pause(); }
        const s = document.createElement('style'); s.id = '__contrast_state'; document.head.append(s);
      });
      const shots = {};
      for (const [name, color] of [['hidden', 'transparent'], ['black', '#000'], ['white', '#fff']]) {
        await page.evaluate((css) => { document.getElementById('__contrast_state').textContent = css; }, STATE_CSS(color));
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        shots[name] = (await page.screenshot({ type: 'png' })).toString('base64');
      }
      await page.evaluate(() => {
        document.getElementById('__contrast_state')?.remove();
        for (const el of document.querySelectorAll('[data-contrast-target]')) el.removeAttribute('data-contrast-target');
        for (const a of document.getAnimations()) a.play();
        for (const v of document.querySelectorAll('video')) if (v.dataset.contrastWasPlaying === 'true') v.play().catch(() => {});
      });
      const measured = await helper.evaluate(async ({ shots, targets, src }) => {
        const decode = async (b64) => {
          const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
          const canvas = new OffscreenCanvas(bmp.width, bmp.height);
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(bmp, 0, 0);
          return { data: ctx.getImageData(0, 0, bmp.width, bmp.height).data, w: bmp.width, h: bmp.height };
        };
        const [hidden, black, white] = await Promise.all([decode(shots.hidden), decode(shots.black), decode(shots.white)]);
        const measure = new Function('return (' + src + ')')();
        return measure(hidden.data, black.data, white.data, hidden.w, hidden.h, targets);
      }, { shots, targets: found.targets, src: measureTargets.toString() });
      const byKey = new Map(found.targets.map((t) => [t.key, t]));
      for (const m of measured) {
        const t = byKey.get(m.key);
        const list = seen.get(m.key) || { key: m.key, text: t.text, size: t.size, weight: t.weight, rgb: t.rgb, runs: [] };
        // Uncovered text switching from black to white moves about 255 x its element opacity;
        // much less means something translucent lies over it at this step.
        const covered = m.peak < 0.6 * 255 * t.opacity;
        list.runs.push({ alpha: t.alpha, opacity: t.opacity, covered, peak: m.peak, strokes: m.strokes,
          median: covered ? null : m.median, p10: covered ? null : m.p10, at: count ? k / count : 0 });
        seen.set(m.key, list);
      }
    }
    const results = [];
    let unmeasured = 0, covered = 0;
    for (const e of seen.values()) {
      if (Math.max(...e.runs.map((r) => r.alpha)) < 0.05) continue; // never visible in the reading band
      // A reveal animates element opacity: judge only the steps where it has finished.
      // A translucent colour is a designed state, so every settled step counts.
      const open = e.runs.filter((r) => !r.covered);
      if (!open.length) { covered++; continue; }
      const peak = Math.max(...open.map((r) => r.opacity));
      const settled = open.filter((r) => r.opacity >= peak - 0.02 && r.median !== null);
      if (!settled.length) { unmeasured++; continue; }
      const worst = settled.reduce((a, b) => (b.median < a.median ? b : a));
      const need = e.size >= 24 || (e.size >= 18.66 && e.weight >= 700) ? 3 : 4.5;
      results.push({ key: e.key, text: e.text, size: e.size, need, alpha: +worst.alpha.toFixed(2),
        median: +worst.median.toFixed(2), p10: +worst.p10.toFixed(2), at: +worst.at.toFixed(2), pass: worst.median >= need,
        runs: e.runs.map((r) => ({ at: +r.at.toFixed(2), opacity: +r.opacity.toFixed(2), covered: r.covered, peak: r.peak,
          strokes: r.strokes, median: r.median === null ? null : +r.median.toFixed(2) })) });
    }
    return { results, skipped, unmeasured, covered, steps: count + 1 };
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
    const fails = report.results.filter((r) => !r.pass);
    for (const r of fails) console.log(`FAIL ${r.median}:1 (need ${r.need}; lowest 10% ${r.p10}) at ${Math.round(r.at * 100)}% scroll, ${r.size}px, opacity ${r.alpha} :: ${r.key} "${r.text}"`);
    console.log(`contrast: ${report.results.length} text element(s) measured over ${report.steps} step(s); ${fails.length} below AA; ${report.unmeasured} unmeasured; ${report.covered} only ever under another layer; ${report.skipped} skipped (gradient-filled or unparsable colour)`);
    if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(report, null, 2));
    process.exit(fails.length && !flag('advisory') ? 1 : 0);
  } catch (e) {
    console.error('contrast:', e.message);
    process.exit(2);
  }
}
