#!/usr/bin/env node
/**
 * page-proof — runtime evidence for a cinematic build.
 *
 * The doctor (tools/cinematic-doctor) grades the static contract; page-proof
 * answers the question the doctor can't: does the page actually RUN — no
 * console errors, no dead canvas — and what does it LOOK like at each scroll
 * depth? It opens the page in headless Chromium, scrolls through it, collects
 * every console error / pageerror / failed request, and writes screenshots an
 * agent (or a human) can eyeball.
 *
 *   node tools/page-proof/proof.mjs <url-or-file> [options]
 *     --shots 0,0.33,0.66,1     scroll fractions to screenshot (default)
 *     --out <dir>               output dir (default .page-proof/)
 *     --wait <ms>               settle time per shot (default 1200; use
 *                               6000+ for WebGL pages under software GL)
 *     --viewport 1440x900       viewport size
 *     --sweep                   sample readable story copy at 5% stops; consecutive gaps are advisory.
 *     --fps                     measure scroll smoothness: drives a steady
 *                               6s scroll on rAF and reports avg fps + the
 *                               share of dropped frames (>34ms). DOM pages
 *                               only — headless software-GL makes WebGL fps
 *                               unrepresentative; measure those in a real
 *                               browser.
 *     --browser <path>          Chromium/Chrome executable. Auto-detected from
 *                               $CHROME_PATH, Playwright/Puppeteer caches, and
 *                               common system locations.
 *
 *     --require-webgl-frame    require a visible canvas drawn to by WebGL.
 *     --reduced-motion          emulate prefers-reduced-motion: reduce. At each
 *                               shot the page is left idle for 800 ms and any
 *                               motion still running is reported as an advisory
 *                               `reduced-motion` finding: infinite animations,
 *                               transform/opacity changes, a requestAnimationFrame
 *                               loop that changes pixels, playing video or other
 *                               pixel change; then content whose transform follows
 *                               a scroll step. Fixed-position chrome is ignored.
 *
 * Exit code: 0 = ran clean · 1 = runtime errors found · 2 = could not run.
 * Report: <out>/proof.json  { url, errors[], shots[], verdict }.
 *
 * Requires `playwright-core` (npm i -D playwright-core) + any Chrome/Chromium.
 * Media/codec notes: open-source Chromium builds skip H.264 — an mp4 that
 * aborts here may be fine in branded Chrome; the report flags these as `media`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { blankRuns, sweep } from './sweep.mjs';
import { inspectLayout } from './layout.mjs';
import { classifyRequestFailure } from './request-failure.mjs';

const args = process.argv.slice(2);
if (!args.length || args[0].startsWith('--')) {
  console.error('usage: node tools/page-proof/proof.mjs <url-or-file> [--shots 0,0.5,1] [--out dir] [--wait ms] [--viewport WxH] [--browser path]');
  process.exit(2);
}
const target = args[0];
const opt = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i > -1 && args[i + 1] ? args[i + 1] : dflt;
};
const SHOTS = opt('shots', '0,0.33,0.66,1').split(',').map(Number);
const OUT = path.resolve(opt('out', '.page-proof'));
const WAIT = Number(opt('wait', 1200));
const [VW, VH] = opt('viewport', '1440x900').split('x').map(Number);
const REDUCED = args.includes('--reduced-motion');
const MOBILE = args.includes('--mobile');
const NO_JS = args.includes('--no-js');
if (!SHOTS.length || SHOTS.some(f => !Number.isFinite(f) || f < 0 || f > 1) ||
    !Number.isFinite(WAIT) || WAIT < 0 || WAIT > 60000 ||
    ![VW, VH].every(v => Number.isInteger(v) && v > 0 && v <= 8192)) {
  console.error('page-proof: invalid shots, wait, or viewport');
  process.exit(2);
}

function findBrowser() {
  const explicit = opt('browser', process.env.CHROME_PATH);
  const candidates = [explicit];
  // Playwright + Puppeteer caches (newest first), then system installs
  for (const root of [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', path.join(process.env.HOME || '', '.cache/ms-playwright')]) {
    if (root && fs.existsSync(root)) {
      for (const d of fs.readdirSync(root).sort().reverse()) {
        candidates.push(path.join(root, d, 'chrome-linux', 'chrome'));
        candidates.push(path.join(root, d, 'chrome-linux64', 'chrome'));
      }
    }
  }
  const pup = path.join(process.env.HOME || '', '.cache/puppeteer/chrome');
  if (fs.existsSync(pup)) {
    for (const d of fs.readdirSync(pup).sort().reverse()) {
      candidates.push(path.join(pup, d, 'chrome-linux64', 'chrome'));
    }
  }
  candidates.push(
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  );
  return candidates.find((c) => c && fs.existsSync(c));
}

const exe = findBrowser();
if (!exe) {
  console.error('page-proof: no Chrome/Chromium found. Set $CHROME_PATH or pass --browser <path>.');
  process.exit(2);
}

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  console.error('page-proof: playwright-core not installed. Run: npm i -D playwright-core');
  process.exit(2);
}

const url = /^https?:\/\//.test(target) ? target : pathToFileURL(path.resolve(target)).href;
fs.mkdirSync(OUT, { recursive: true });

let browser;
let page;
try {
  browser = await chromium.launch({
    executablePath: exe,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox', '--disable-dev-shm-usage'],
  });
  page = await browser.newPage({
    viewport: { width: VW, height: VH }, hasTouch: MOBILE, isMobile: MOBILE,
    reducedMotion: REDUCED ? 'reduce' : 'no-preference', javaScriptEnabled: !NO_JS,
  });
  if (args.includes('--require-webgl-frame')) await page.addInitScript(() => {
    const drawn = new WeakSet();
    window.__proofDrewToScreen = canvas => drawn.has(canvas);
    for (const api of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!api) continue;
      for (const name of ['drawArrays', 'drawElements']) {
        const draw = api.prototype[name];
        api.prototype[name] = function (...args) {
          const result = draw.apply(this, args);
          const count = name === 'drawArrays' ? args[2] : args[1];
          if (count > 0 && !drawn.has(this.canvas) && !this.isContextLost() &&
              this.getParameter(this.FRAMEBUFFER_BINDING) === null) drawn.add(this.canvas);
          return result;
        };
      }
    }
  });
  // Count distinct frames in which a requestAnimationFrame callback ran, so an idle
  // reduced-motion page can show a continuous loop; batched or cancelled requests do not count.
  if (REDUCED && !NO_JS) await page.addInitScript(() => {
    const raf = window.requestAnimationFrame.bind(window);
    let last = -1;
    window.__proofRaf = 0;
    window.requestAnimationFrame = (callback) => raf((time) => {
      if (time !== last) { last = time; window.__proofRaf++; }
      return callback(time);
    });
  });
} catch (error) {
  if (browser) await browser.close();
  const report = { url, verdict: 'INCOMPLETE', errors: [{ kind: 'environment', text: error.message }], shots: [] };
  fs.writeFileSync(path.join(OUT, 'proof.json'), JSON.stringify(report, null, 2));
  console.error('page-proof: could not launch browser: ' + error.message);
  process.exit(2);
}

const errors = [];
const push = (kind, text) => {
  const entry = { kind, text: String(text).slice(0, 300) };
  // Seeking may intentionally abort a media request. Missing/failed media still fails.
  if (/\.(mp4|webm|m4v)(?:[?\s]|$)/i.test(entry.text) && /ERR_ABORTED/.test(entry.text) && kind === 'request') entry.kind = 'media';
  if (errors.some(e => e.kind === entry.kind && e.text === entry.text)) return;
  errors.push(entry);
};
// Chrome fetches /favicon.ico for a page that declares no icon, outside the page's own
// requests. A 404 there (any single-file page on a static server) is not a runtime error,
// but an icon the page declares is an authored asset: decide once the document is known.
let faviconFailure = null;
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  let source = '';
  try { source = new URL(m.location().url).pathname; } catch {}
  if (source === '/favicon.ico' && /^Failed to load resource/.test(m.text())) {
    faviconFailure = m.text();
    return;
  }
  push('console', m.text());
});
page.on('pageerror', (e) => push('pageerror', e.message));
page.on('requestfailed', (r) => {
  const errorText=r.failure()?.errorText ?? '';
  push(classifyRequestFailure({javaScriptEnabled:!NO_JS,resourceType:r.resourceType(),errorText}), `${r.url()} ${errorText}`);
});
page.on('response', (r) => { if (r.status() >= 400) push('http', `${r.status()} ${r.url()}`); });

const MEASURE_FPS = args.includes('--fps');

// Reduced motion removes parallax, smoothing, autoplay and continuous loops. With the page
// idle at one scroll position, report motion that keeps running: infinite animations,
// transform/opacity changes, a requestAnimationFrame loop and playing video. Advisory:
// a finding is evidence for review, not a failed run.
const IDLE_MS = 800;
// One synchronous snapshot per call. All waiting happens in Node, because with page
// scripts disabled in-page timers never fire; synchronous evaluation still works.
function motionSnapshot(transformsOnly) {
  const name = (el) => !el || !el.tagName ? 'element'
    : el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList.length ? '.' + el.classList[0] : '');
  // Stable identity per element across snapshots, so additions, removals and reordering
  // cannot shift which values are compared.
  const ids = window.__proofIds || (window.__proofIds = new WeakMap());
  const idOf = (el) => {
    if (!ids.has(el)) ids.set(el, (window.__proofNextId = (window.__proofNextId || 0) + 1));
    return ids.get(el);
  };
  const elements = [...document.querySelectorAll('body *')];
  // Inside small fixed or sticky chrome (progress bars, chapter rails, custom scrollbars), a
  // transform that follows scroll reports position rather than decorating content. A fixed
  // container covering a quarter of the viewport or more (a pinned hero) is content.
  // Parents precede children in document order, so one pass resolves the nearest fixed or sticky root.
  const chromeRoot = new Map();
  for (const el of elements) {
    const position = getComputedStyle(el).position;
    chromeRoot.set(el, position === 'fixed' || position === 'sticky' ? el : chromeRoot.get(el.parentElement));
  }
  const viewport = window.innerWidth * window.innerHeight;
  const indicator = (el) => {
    const root = chromeRoot.get(el);
    if (!root) return false;
    const box = root.getBoundingClientRect();
    return (box.width * box.height) / viewport < 0.25;
  };
  return {
    ids: elements.map(idOf),
    fixed: elements.map(indicator),
    text: document.body ? document.body.innerText : '',
    names: elements.map(name),
    values: elements.map((el) => {
      const style = getComputedStyle(el);
      return transformsOnly ? style.transform : style.transform + '|' + style.opacity;
    }),
    infinite: [...new Set((document.getAnimations ? document.getAnimations() : [])
      .filter((a) => a.playState === 'running' && a.effect && a.effect.getTiming().iterations === Infinity)
      .map((a) => 'infinite animation ' + (a.animationName || a.id || 'unnamed') + ' on ' + name(a.effect.target)))],
    videos: [...document.querySelectorAll('video')].filter((v) => !v.paused && !v.ended).map(name),
    raf: window.__proofRaf || 0,
    scrollY: window.scrollY,
    maxScroll: document.documentElement.scrollHeight - window.innerHeight,
  };
}
// Elements present in both snapshots whose value changed; added or removed elements are ignored.
function changedBetween(a, b, { skipFixed = false } = {}) {
  const before = new Map(a.ids.map((id, i) => [id, a.values[i]]));
  return b.ids.flatMap((id, i) => (before.has(id) && before.get(id) !== b.values[i] && !(skipFixed && b.fixed[i]) ? [b.names[i]] : []));
}

// Reduced motion removes parallax, smoothing, autoplay and continuous loops. With the page
// idle at one scroll position, report motion that keeps running: infinite animations,
// transform/opacity changes, a requestAnimationFrame loop and playing video. Advisory:
// a finding is evidence for review, not a failed run.
// Probe frames only support an advisory, so a slow font or GPU must not turn them into a failed
// run: a capture that does not finish quickly leaves visibility unknown (no pixel finding).
const probeFrame = () => args.includes('--require-webgl-frame')
  ? page.screenshot({ timeout: 30000 }) // A required scene needs both frames for the motion comparison.
  : page.screenshot({ timeout: 5000 }).catch(() => null);
async function idleMotion() {
  const before = await page.evaluate(motionSnapshot, false);
  const firstFrame = await probeFrame();
  await page.waitForTimeout(IDLE_MS);
  const lastFrame = await probeFrame();
  const after = await page.evaluate(motionSnapshot, false);
  // Libraries such as ScrollTrigger keep a no-op frame loop alive; only a loop that changes
  // pixels is motion. Pixel change also catches canvas, WebGL and animated images. When the
  // page's text changed too (a live price or clock), the pixels are not attributed to animation.
  const textChanged = before.text !== after.text;
  return { infinite: before.infinite, changed: changedBetween(before, after), raf: after.raf - before.raf,
    videos: after.videos, visible: Boolean(firstFrame && lastFrame) && !firstFrame.equals(lastFrame) && !textChanged };
}

// Under reduced motion a scroll step should move content, not transform it: report
// elements whose computed transform changes after a jump of up to 240px (parallax,
// slide-in reveals). Opacity fades remain acceptable, so only transforms are compared.
async function scrollMotion(step) {
  const before = await page.evaluate(motionSnapshot, true);
  const start = before.scrollY;
  // Jump within the reachable range, downward when possible, so short pages are probed too.
  const target = before.maxScroll - start >= 1 ? Math.min(before.maxScroll, start + step) : Math.max(0, start - step);
  if (Math.abs(target - start) < 1) return [];
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), target);
  await page.waitForTimeout(500);
  const after = await page.evaluate(motionSnapshot, true);
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), start);
  await page.waitForTimeout(300);
  return changedBetween(before, after, { skipFixed: true });
}
const motionSeen = new Set();
const pushMotion = (fraction, message) => {
  if (motionSeen.has(message)) return;
  motionSeen.add(message);
  push('reduced-motion', `scroll=${fraction}: ${message}`);
};

// Playwright's screenshot waits for every web font. A font request that never settles
// (a stalled font CDN) would otherwise fail the whole run after 30 s, so bound the
// wait, capture through CDP without it, and report the font as an advisory.
// First-load evidence for the skills' media-weight checks: encoded bytes per request
// from CDP, summed after the initial settle and before any scrolling. LCP is left to
// Lighthouse: this browser forces software rendering for repeatable CI, which delayed the
// showcase home's LCP from about 0.4 s to 3 s, so its paint timings would overstate LCP.
// Only HTTP(S) requests count (data: and blob: URLs are not network transfer). A redirect
// reuses its request ID, so its response gets its own entry. Bytes accumulate as chunks
// arrive, so a film still downloading at the cutoff counts what it has used so far.
const transfer = new Map();
const awaitingResponse = new Set();
let redirectCount = 0;
let networkActivityAt = Date.now();
const isHttp = (url) => /^https?:/i.test(url);
const network = await page.context().newCDPSession(page);
await network.send('Network.enable');
network.on('Network.requestWillBeSent', (e) => {
  networkActivityAt = Date.now();
  if (e.redirectResponse && isHttp(e.redirectResponse.url)) {
    transfer.set(`${e.requestId}#redirect${++redirectCount}`,
      { url: e.redirectResponse.url, bytes: e.redirectResponse.encodedDataLength ?? 0, done: true });
  }
  if (isHttp(e.request.url)) {
    transfer.set(e.requestId, { url: e.request.url, bytes: 0, done: false });
    awaitingResponse.add(e.requestId);
  }
});
network.on('Network.responseReceived', (e) => { networkActivityAt = Date.now(); awaitingResponse.delete(e.requestId); });
network.on('Network.dataReceived', (e) => {
  networkActivityAt = Date.now();
  const entry = transfer.get(e.requestId);
  if (entry && !entry.done) entry.bytes += e.encodedDataLength ?? 0;
});
network.on('Network.loadingFinished', (e) => {
  networkActivityAt = Date.now();
  awaitingResponse.delete(e.requestId);
  const entry = transfer.get(e.requestId);
  if (entry) { entry.bytes = e.encodedDataLength; entry.done = true; }
});
network.on('Network.loadingFailed', (e) => {
  networkActivityAt = Date.now();
  awaitingResponse.delete(e.requestId);
  const entry = transfer.get(e.requestId);
  if (entry) entry.done = true;
});
// --first-load records once the network has been quiet for 2 s: no request started, no byte
// received and no request still waiting for its first byte. It gives up at 15 s and says so
// (`capped`), because a stream may never go quiet. Without the flag nothing is recorded: a
// number taken at an arbitrary settle point would understate media-heavy pages. Media first
// requested after the quiet window is still missed; the record is bytes observed by the cutoff.
const FIRST_LOAD = args.includes('--first-load');
async function settledFirstLoad() {
  const started = Date.now();
  let capped = true;
  while (Date.now() - started < 15000) {
    if (Date.now() - networkActivityAt >= 2000 && awaitingResponse.size === 0) { capped = false; break; }
    await page.waitForTimeout(250);
  }
  return { ...firstLoadRecord(), waitedMs: Date.now() - started, capped };
}
function firstLoadRecord() {
  const entries = [...transfer.values()];
  return {
    bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
    requests: entries.length,
    inFlight: entries.filter((entry) => !entry.done).length,
    largest: entries.filter((entry) => entry.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 5)
      .map(({ url, bytes }) => ({ url, bytes })),
  };
}

const FONT_WAIT_MS = 10000;
const SHOT_TIMEOUT_MS = 90000;
let cdp;
async function capture(file, f) {
  const fontsSettled = await page.evaluate(ms => Promise.race([
    document.fonts.ready.then(() => true),
    new Promise(resolve => setTimeout(() => resolve(false), ms)),
  ]), FONT_WAIT_MS);
  // Heavy WebGL under software GL, sharing CPUs with parallel runs (showcase CI runs three
  // at a time on two cores), can take longer than Playwright's 30 s default to produce a
  // frame. A page that never renders still fails, at 90 s instead of 30.
  if (fontsSettled) return page.screenshot({ path: file, timeout: SHOT_TIMEOUT_MS });
  cdp ??= await page.context().newCDPSession(page);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  push('fonts', `scroll=${f}: web fonts still loading after ${FONT_WAIT_MS / 1000} s; captured without waiting for them`);
}

const shots = [];
let fps = null;
let sweepSamples;
let firstLoad = null;
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (args.includes('--require-webgl-frame')) {
    try {
      await page.waitForFunction(() => [...document.querySelectorAll('canvas')].some(canvas =>
        canvas.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
        canvas.getBoundingClientRect().width > 0 && canvas.getBoundingClientRect().height > 0 &&
        window.__proofDrewToScreen(canvas)), undefined, { timeout: 30000 });
    } catch (error) {
      throw new Error('No visible rendered WebGL frame: ' + error.message);
    }
    console.log('Rendered WebGL frame confirmed');
  }
  await page.waitForTimeout(Math.max(WAIT, 1200));
  // A local file transfers nothing over the network; report it as unmeasured, not zero.
  firstLoad = FIRST_LOAD && /^https?:/i.test(url) ? await settledFirstLoad() : null;

  if (args.includes('--sweep')) {
    sweepSamples = await sweep(page, OUT);
    const missing = sweepSamples.filter(sample => !sample.shot);
    if (missing.length) push('sweep-incomplete', `No frame captured at ${missing.map(s => s.percent).join(', ')}%; copy unknown.`);
    for (const run of blankRuns(sweepSamples)) {
      push('story-copy', `No readable story copy at ${run[0]}–${run.at(-1)}% (${run.length} stops); inspect sweep screenshots.`);
    }
    await page.evaluate(() => window.scrollTo({top:0, behavior:'instant'}));
  }

  if (MEASURE_FPS) {
    // Drive a steady real-time scroll for ~6s and sample rAF deltas — the
    // budget says transform/opacity-only hot paths, so frames > 34ms (two
    // missed vsyncs at 60 Hz) count as jank.
    fps = await page.evaluate(() => new Promise((resolve) => {
      const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
      const DURATION = 6000;
      const t0 = performance.now();
      let last = t0;
      const deltas = [];
      function frame(now) {
        deltas.push(now - last);
        last = now;
        const p = Math.min(1, (now - t0) / DURATION);
        window.scrollTo(0, p * max);
        if (p < 1) requestAnimationFrame(frame);
        else {
          deltas.shift(); // first delta spans setup
          const avgMs = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
          const long = deltas.filter((d) => d > 34).length;
          resolve({
            avgFps: Math.round(1000 / avgMs),
            frames: deltas.length,
            droppedPct: Math.round((long / Math.max(1, deltas.length)) * 100),
            worstMs: Math.round(Math.max(...deltas)),
          });
        }
      }
      requestAnimationFrame(frame);
    }));
    console.log(`fps: avg ${fps.avgFps} · dropped ${fps.droppedPct}% · worst frame ${fps.worstMs}ms (${fps.frames} frames)`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
  }
  for (const f of SHOTS) {
    await page.evaluate((fr) => {
      const max = document.documentElement.scrollHeight - innerHeight;
      window.scrollTo(0, fr * Math.max(0, max));
    }, f);
    await page.waitForTimeout(WAIT);
    // The probes run in Playwright's own context, so CSS motion is checked even with page scripts off.
    if (REDUCED) {
      const motion = await idleMotion();
      for (const item of motion.infinite) pushMotion(f, `${item} still running under reduced motion`);
      if (motion.changed.length) pushMotion(f, `${motion.changed.length} element(s) changed while idle: ${motion.changed.slice(0, 3).join(', ')}`);
      if (motion.raf >= 10 && motion.visible) pushMotion(f, `requestAnimationFrame callbacks ran in ${motion.raf} distinct frames in ${IDLE_MS} ms while pixels changed (continuous loop)`);
      for (const video of motion.videos) pushMotion(f, `video playing under reduced motion: ${video}`);
      const explained = motion.infinite.length || motion.changed.length || motion.videos.length || motion.raf >= 10;
      if (motion.visible && !explained) pushMotion(f, 'pixels changed while idle (animated image, SVG or canvas)');
    }
    if (args.includes('--check-layout')) {
      const findings = await page.evaluate(inspectLayout, { checkHeadings: NO_JS || REDUCED,
        showcase: args.includes('--check-showcase'), singleHeading: args.includes('--single-h1') });
      for (const finding of findings) push('layout', `scroll=${f}: ${finding}`);
    }
    const file = path.join(OUT, `shot-${String(Math.round(f * 100)).padStart(3, '0')}.png`);
    await capture(file, f);
    shots.push(file);
    if (REDUCED) {
      const moved = await scrollMotion(240);
      if (moved.length) pushMotion(f, `${moved.length} element(s) moved with scroll under reduced motion: ${moved.slice(0, 3).join(', ')}`);
    }
    console.log('shot', file);
  }
} catch (e) {
  push('navigation', e.message);
}
if (faviconFailure) {
  const declared = await page.evaluate(() => [...document.querySelectorAll('link[rel~="icon" i]')]
    .some(link => new URL(link.href, location.href).pathname === '/favicon.ico')).catch(() => false);
  if (declared) push('console', `declared icon /favicon.ico: ${faviconFailure}`);
  else push('favicon', 'no icon declared, and the browser\'s automatic /favicon.ico request failed');
}
const hard = errors.filter((e) => !['media','disabled-script','reduced-motion','story-copy','sweep-incomplete','fonts','favicon'].includes(e.kind));
const verdict = hard.length === 0 ? 'CLEAN' : 'ERRORS';
const report = { url, viewport: `${VW}x${VH}`, reducedMotion: REDUCED, mobile: MOBILE,
  javaScript: !NO_JS, verdict, errors, shots, ...(firstLoad ? { firstLoad } : {}),
  ...(sweepSamples ? {sweep:sweepSamples} : {}), ...(fps ? { fps } : {}) };
fs.writeFileSync(path.join(OUT, 'proof.json'), JSON.stringify(report, null, 2));

console.log(`\npage-proof: ${verdict} — ${hard.length} runtime error(s), ${errors.length - hard.length} advisories, ${shots.length} shot(s)`);
for (const e of hard.slice(0, 10)) console.log(`  [${e.kind}] ${e.text}`);
if (firstLoad) {
  const top = firstLoad.largest[0];
  console.log(`  first load: ${(firstLoad.bytes / 1e6).toFixed(2)} MB in ${firstLoad.requests} requests` +
    (top ? `; largest ${(top.bytes / 1e6).toFixed(2)} MB ${top.url.split('/').pop().slice(0, 60)}` : ''));
}
for (const finding of errors.filter(e => ['story-copy', 'sweep-incomplete', 'fonts', 'favicon'].includes(e.kind))) console.log(`  [${finding.kind}] ${finding.text}`);
console.log(`report → ${path.join(OUT, 'proof.json')}`);
await browser.close();
process.exit(hard.length ? 1 : 0);
