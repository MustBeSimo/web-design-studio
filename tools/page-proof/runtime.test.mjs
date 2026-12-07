// Explicit browser regression tier: node --test tools/page-proof/runtime.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

const execute = promisify(execFile);
const tool = join(dirname(fileURLToPath(import.meta.url)), 'proof.mjs');

test('browser proof fails HTTP errors, overflow and hidden no-JS heading, while clean HTML passes', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-browser-regression-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const server = createServer((req, res) => {
    if (req.url === '/missing.png') { res.writeHead(404); res.end('missing'); return; }
    res.setHeader('Content-Type', 'text/html');
    const extra = req.url === '/http' ? '<img src="/missing.png" alt="test">' :
      req.url === '/overflow' ? '<div style="width:3000px">overflow</div>' : '';
    const title = req.url === '/hidden' ? '<h1><span style="opacity:0">Invisible title</span></h1>' : '<h1>Readable title</h1>';
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Proof test</title>' + title + extra);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const [route, code, kind] of [['clean', 0], ['http', 1, 'http'], ['overflow', 1, 'layout'], ['hidden', 1, 'layout']]) {
    const dir = join(out, route);
    let actual = 0;
    try {
      await execute(process.execPath, [tool, base + '/' + route, '--out', dir, '--wait', '0', '--shots', '0', '--check-layout', '--no-js'], { timeout: 90000 });
    } catch (error) { actual = error.code; }
    assert.equal(actual, code, route + ' exit status');
    const report = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
    if (kind) assert.ok(report.errors.some(e => e.kind === kind), route);
    else assert.equal(report.verdict, 'CLEAN');
  }
});

test('reduced-motion proof reports motion that keeps running while the page is idle', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-reduced-motion-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const spin = '@keyframes spin{to{transform:rotate(1turn)}} .dial{width:40px;height:40px;background:#333;animation:spin 2s linear infinite}';
  const parallax = (guard) => '<div style="height:300vh"><div id="layer" style="width:40px;height:40px;background:#333"></div></div><script>' +
    (guard ? 'if(!matchMedia("(prefers-reduced-motion: reduce)").matches)' : '') +
    'addEventListener("scroll",()=>{document.getElementById("layer").style.transform="translateY("+scrollY*0.4+"px)"})</script>';
  const pages = {
    '/batched': '<p>Still</p><script>setInterval(()=>{for(let i=0;i<12;i++)requestAnimationFrame(()=>{})},400)</script>',
    // A library loop that runs every frame but changes nothing, like ScrollTrigger's _rafBugFix.
    '/noop-loop': '<p>Still</p><script>(function f(){requestAnimationFrame(f)})()</script>',
    // A canvas repainted every frame: pixels move although no DOM style changes.
    '/canvas-loop': '<canvas id="c" width="200" height="100"></canvas><script>const x=document.getElementById("c").getContext("2d");' +
      'let t=0;(function f(){t++;x.fillStyle="hsl("+(t*7%360)+",80%,50%)";x.fillRect(0,0,200,100);requestAnimationFrame(f)})()</script>',
    // A full-viewport fixed hero whose headline slides with scroll is parallax, not an indicator.
    '/fixed-hero': '<div style="height:300vh"></div><section style="position:fixed;inset:0"><h2 id="headline" style="font-size:80px;margin:20vh 0 0">Product</h2></section><script>' +
      'addEventListener("scroll",()=>{document.getElementById("headline").style.transform="translateX("+scrollY*0.5+"px)"})</script>',
    // Text updating beside an empty frame loop: the pixels change because the text does.
    '/ticker': '<p>Price <output id="price">100</output></p><script>let p=100;setInterval(()=>{document.getElementById("price").textContent=++p},350);' +
      '(function f(){requestAnimationFrame(f)})()</script>',
    // Fixed chrome that reports scroll position: a progress bar is an indicator, not parallax.
    '/sticky-progress': '<header style="position:sticky;top:0;height:60px"><div id="bar" style="height:2px;background:red"></div></header><main style="height:300vh"></main><script>' +
      'addEventListener("scroll",()=>bar.style.transform="scaleX("+scrollY/1000+")")</script>',
    '/progress': '<div style="height:300vh"><p>Long read</p></div><div id="bar" style="position:fixed;top:0;left:0;width:100%;height:4px;background:#333;transform-origin:0 0"></div><script>' +
      'addEventListener("scroll",()=>{document.getElementById("bar").style.transform="scaleX("+(scrollY/(document.documentElement.scrollHeight-innerHeight))+")"})</script>',
    '/append': '<div style="height:300vh"><div id="mover" style="width:40px;height:40px;background:#333"></div></div><script>' +
      'addEventListener("scroll",()=>{document.getElementById("mover").style.transform="translateY(120px)";document.body.prepend(document.createElement("aside"))},{once:true})</script>',
    '/swap': '<div style="height:300vh"><div id="list"><i class="item" style="visibility:hidden;transform:scale(2)"></i>' +
      '<i class="item" style="visibility:hidden;transform:rotate(45deg)"></i></div></div><script>' +
      'addEventListener("scroll",()=>{const l=document.getElementById("list");l.append(l.firstElementChild)},{once:true})</script>',
    '/short-parallax': '<div style="height:calc(100vh + 100px)"><div id="near" style="width:40px;height:40px;background:#333"></div></div><script>' +
      'addEventListener("scroll",()=>{document.getElementById("near").style.transform="translateY("+scrollY*0.5+"px)"})</script>',
    '/parallax': parallax(false),
    '/parallax-guarded': parallax(true),
    '/loop': `<style>${spin}</style><div class="dial"></div>`,
    '/raf': '<div id="drift" style="width:40px;height:40px;background:#333"></div><script>' +
      'let t=0;(function f(){t++;document.getElementById("drift").style.transform="translateX("+(t%200)+"px)";requestAnimationFrame(f)})()</script>',
    '/guarded': `<style>@media (prefers-reduced-motion: no-preference){${spin}} .dial{width:40px;height:40px;background:#333}</style><div class="dial"></div>`,
  };
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Motion test</title><h1>Motion</h1>' + (pages[req.url] ?? ''));
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const run = async (route, extra = []) => {
    const dir = join(out, route.slice(1) + (extra.length ? '-rm' : ''));
    await execute(process.execPath, [tool, base + route, '--out', dir, '--wait', '300', '--shots', '0', ...extra], { timeout: 90000 });
    return JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  };
  const motion = report => report.errors.filter(e => e.kind === 'reduced-motion').map(e => e.text).join('\n');
  const loop = await run('/loop', ['--reduced-motion']);
  assert.equal(loop.verdict, 'CLEAN', 'reduced-motion findings are advisory');
  assert.match(motion(loop), /infinite animation spin on div\.dial/);
  assert.match(motion(await run('/raf', ['--reduced-motion'])), /changed while idle: div#drift[\s\S]*requestAnimationFrame/);
  assert.equal(motion(await run('/guarded', ['--reduced-motion'])), '');
  assert.match(motion(await run('/parallax', ['--reduced-motion'])), /moved with scroll under reduced motion: div#layer/);
  assert.equal(motion(await run('/parallax-guarded', ['--reduced-motion'])), '');
  assert.doesNotMatch(motion(await run('/batched', ['--reduced-motion'])), /continuous loop/, 'batched one-shot callbacks are not a loop');
  assert.equal(motion(await run('/noop-loop', ['--reduced-motion'])), '', 'a frame loop that changes nothing visible is not motion');
  assert.match(motion(await run('/canvas-loop', ['--reduced-motion'])), /continuous loop/, 'a canvas repainted every frame is motion');
  assert.equal(motion(await run('/progress', ['--reduced-motion'])), '', 'fixed progress chrome is an indicator, not parallax');
  assert.equal(motion(await run('/sticky-progress', ['--reduced-motion'])), '', 'a bar in a small sticky header is an indicator');
  assert.match(motion(await run('/fixed-hero', ['--reduced-motion'])), /moved with scroll under reduced motion: h2#headline/, 'a full-viewport fixed hero is not an indicator');
  assert.doesNotMatch(motion(await run('/ticker', ['--reduced-motion'])), /continuous loop|pixels changed/, 'a text update is not animation');
  assert.match(motion(await run('/append', ['--reduced-motion'])), /moved with scroll under reduced motion: div#mover/, 'an added element cannot hide motion');
  assert.equal(motion(await run('/swap', ['--reduced-motion'])), '', 'reordering static elements is not motion');
  assert.match(motion(await run('/short-parallax', ['--reduced-motion'])), /moved with scroll under reduced motion: div#near/);
  const dir = join(out, 'loop-nojs');
  await execute(process.execPath, [tool, base + '/loop', '--out', dir, '--wait', '300', '--shots', '0', '--reduced-motion', '--no-js'], { timeout: 90000 });
  const noJs = motion(JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8')));
  assert.match(noJs, /infinite animation spin on div\.dial/, 'CSS motion is probed without page scripts');
  assert.match(noJs, /changed while idle: div\.dial/, 'element identity persists across snapshots without page scripts');
  assert.equal(motion(await run('/loop')), '', 'only the reduced-motion profile is checked');
});

test('a web font that never finishes loading is an advisory, not a failed capture', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-font-hang-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const hanging = new Set();
  const server = createServer((req, res) => {
    if (req.url === '/hang.woff2') { hanging.add(res); return; } // never answers, like a stalled font CDN
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Font hang</title>' +
      '<style>@font-face{font-family:Hang;src:url(/hang.woff2)} h1{font-family:Hang,serif}</style><h1>Stalled font</h1>');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => { for (const res of hanging) res.destroy(); server.close(resolve); }));
  const dir = join(out, 'hang');
  await execute(process.execPath, [tool, 'http://127.0.0.1:' + server.address().port + '/', '--out', dir,
    '--wait', '0', '--shots', '0'], { timeout: 90000 }).catch(() => {});
  const report = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  assert.equal(report.verdict, 'CLEAN', 'a stalled font must not fail the run');
  assert.equal(report.shots.length, 1, 'the shot is still captured');
  assert.ok(report.errors.some(e => e.kind === 'fonts' && /still loading/.test(e.text)), 'the stalled font is reported');
});

test("the browser's own /favicon.ico request is an advisory, not a page error", async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-favicon-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  // Like `python3 -m http.server` serving a single self-contained page: everything else is 404.
  const server = createServer((req, res) => {
    if (req.url !== '/') { res.writeHead(404); res.end('missing'); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>No icon</title><h1>Standalone page</h1>');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const dir = join(out, 'favicon');
  await execute(process.execPath, [tool, 'http://127.0.0.1:' + server.address().port + '/', '--out', dir,
    '--wait', '300', '--shots', '0'], { timeout: 90000 }).catch(() => {});
  const report = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  assert.equal(report.verdict, 'CLEAN', 'an undeclared favicon must not fail a standalone page');
  assert.ok(report.errors.some(e => e.kind === 'favicon'), 'the missing icon is still reported');

  // An icon the page itself declares is an authored asset: when it is missing, the run fails.
  const declared = createServer((req, res) => {
    if (req.url !== '/') { res.writeHead(404); res.end('missing'); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Declared icon</title>' +
      '<link rel="icon" href="/favicon.ico"><h1>Standalone page</h1>');
  });
  await new Promise((resolve, reject) => { declared.once('error', reject); declared.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => declared.close(resolve)));
  const declaredDir = join(out, 'declared');
  await execute(process.execPath, [tool, 'http://127.0.0.1:' + declared.address().port + '/', '--out', declaredDir,
    '--wait', '300', '--shots', '0'], { timeout: 90000 }).catch(() => {});
  const declaredReport = JSON.parse(readFileSync(join(declaredDir, 'proof.json'), 'utf8'));
  assert.equal(declaredReport.verdict, 'ERRORS', 'a declared icon that is missing still fails');
});

test('story sweep recognises plain text, a delayed reveal and consecutive ghosted chapters', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'page-proof-sweep-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const markup = `<!doctype html><title>Story sweep</title>
    <style>
      body { margin: 0; font: 24px sans-serif; }
      section { height: 100vh; display: grid; place-content: center; }
      #intro { opacity: 0; }
      .ghost { opacity: .07; }
      nav { position: fixed; }
    </style>
    <nav>Always-visible chapter links</nav>
    <header style="height:100vh"><div style="position:fixed;top:0" id="pin"><h1 id="intro">The delayed hero</h1></div></header>
    <section><div>Benchmark results <span>for the collection</span></div></section>
    <section class="ghost"><h2>The faint chapter</h2></section>
    <section class="ghost"><p>Still too faint to read</p></section>
    <section><div><b>The ritual is patience</b><span>Nothing here was hurried</span></div></section>
    <script>
      addEventListener('scroll', () => { document.querySelector('#pin').hidden = scrollY >= innerHeight; });
      setTimeout(() => document.querySelector('#intro').style.opacity = 1, 2600);
    </script>`;
  const server = createServer((req, res) => {
    res.writeHead(200, {'Content-Type': 'text/html'});
    res.end(markup);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  await execute(process.execPath, [tool, 'http://127.0.0.1:' + server.address().port,
    '--out', dir, '--sweep', '--wait', '0', '--shots', '0'], {timeout: 150000});
  const report = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  assert.equal(report.verdict, 'CLEAN');
  assert.deepEqual(report.sweep.map(s => s.percent), Array.from({length:21}, (_,i) => i * 5));
  const copyAt = percent => report.sweep.find(s => s.percent === percent).copy;
  assert.match(copyAt(0), /delayed hero/);
  assert.match(copyAt(25), /Benchmark/);
  assert.match(copyAt(100), /ritual/);
  assert.equal(copyAt(50), null);
  assert.equal(report.errors.filter(e => e.kind === 'story-copy').length, 1);
});

test('page-proof records first-load transfer and its largest requests', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const padding = '/*' + 'x'.repeat(60000) + '*/';
  const server = createServer((req, res) => {
    if (req.url === '/big.css') { res.setHeader('Content-Type', 'text/css'); res.end(padding + 'h1{color:#222}'); return; }
    // Like a hero film whose source is set after load: it must still count as first-load weight.
    if (req.url === '/late.bin') { res.setHeader('Content-Type', 'application/octet-stream'); res.end(Buffer.alloc(50000, 1)); return; }
    if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Weight</title>' +
      '<link rel="stylesheet" href="/big.css"><h1>First load</h1>' +
      '<script>setTimeout(() => fetch("/late.bin").then(r => r.arrayBuffer()), 2000)</script>');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const dir = join(out, 'plain');
  await execute(process.execPath, [tool, base, '--out', dir, '--wait', '300', '--shots', '0', '--first-load'], { timeout: 90000 });
  const firstLoad = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8')).firstLoad;
  assert.ok(firstLoad, 'proof.json has a firstLoad record');
  assert.ok(firstLoad.bytes >= 110000, `transfer waits for the network to go quiet and counts the late 50 KB (got ${firstLoad.bytes})`);
  assert.ok(firstLoad.requests >= 3, 'the document, stylesheet and late request are counted');
  assert.match(firstLoad.largest[0].url, /\/big\.css$/, 'the largest request is named');
  const plainDir = join(out, 'no-flag');
  await execute(process.execPath, [tool, base, '--out', plainDir, '--wait', '300', '--shots', '0'], { timeout: 90000 });
  assert.equal(JSON.parse(readFileSync(join(plainDir, 'proof.json'), 'utf8')).firstLoad, undefined,
    'without --first-load nothing is recorded, so no timing-dependent number appears');
});

test('first-load transfer counts redirects and requests still in flight, not data URLs', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-edges-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const hanging = new Set();
  const server = createServer((req, res) => {
    if (req.url === '/moved.css') { res.writeHead(302, { Location: '/style.css' }); res.end(); return; }
    if (req.url === '/style.css') { res.setHeader('Content-Type', 'text/css'); res.end('h1{color:#222}'); return; }
    if (req.url === '/stream.bin') {
      // Like a film still downloading at the cutoff: 40 KB arrive, the response never ends.
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      res.write(Buffer.alloc(40000, 1));
      hanging.add(res);
      return;
    }
    if (req.url === '/zipped.bin') {
      // 200 KB that compresses to a few hundred bytes, also still downloading: wire bytes count, not decoded size.
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip' });
      const gzip = createGzip();
      gzip.pipe(res);
      gzip.write(Buffer.alloc(200000, 0));
      gzip.flush();
      hanging.add(res);
      return;
    }
    if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Edges</title>' +
      '<link rel="stylesheet" href="/moved.css"><h1>Edges</h1>' +
      '<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">' +
      '<script>fetch("/stream.bin").then(r => r.body.getReader().read());' +
      'fetch("/zipped.bin").then(r => r.body.getReader().read())</script>');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => { for (const res of hanging) res.destroy(); server.close(resolve); }));
  const dir = join(out, 'edges');
  await execute(process.execPath, [tool, 'http://127.0.0.1:' + server.address().port + '/', '--out', dir,
    '--wait', '300', '--shots', '0', '--first-load'], { timeout: 90000 }).catch(() => {});
  const firstLoad = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8')).firstLoad;
  const urls = firstLoad.largest.map(entry => entry.url);
  assert.ok(firstLoad.bytes >= 40000, `bytes received so far for an unfinished response count (got ${firstLoad.bytes})`);
  assert.ok(firstLoad.inFlight >= 1, 'the unfinished request is reported as in flight');
  assert.ok(urls.some(url => /\/moved\.css$/.test(url)), 'the redirect response keeps its own entry');
  assert.ok(urls.some(url => /\/style\.css$/.test(url)), 'the redirect target is counted too');
  assert.ok(!urls.some(url => url.startsWith('data:')), 'data URLs are not network transfer');
  assert.ok(firstLoad.bytes < 150000, `compressed bytes count as sent, not as decoded (got ${firstLoad.bytes})`);
});

test('a local file target records no first-load transfer rather than zero', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-local-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const page = join(out, 'index.html');
  writeFileSync(page, '<!doctype html><meta name="viewport" content="width=device-width"><title>Local</title><h1>Local file</h1>');
  const dir = join(out, 'proof');
  await execute(process.execPath, [tool, page, '--out', dir, '--wait', '300', '--shots', '0', '--first-load'], { timeout: 90000 });
  const report = JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8'));
  assert.equal(report.verdict, 'CLEAN');
  assert.equal(report.firstLoad, undefined, 'nothing crossed the network, so transfer is not measured');
});

test('first-load waits for a request that starts late with a slow first byte, and flags a stream it had to cut off', async t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-late-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const hanging = new Set();
  const timers = new Set();
  const server = createServer((req, res) => {
    if (req.url === '/late-slow.bin') {
      // Requested 1.5 s after load, first byte 2.5 s later: a request waiting for its first byte keeps the wait open.
      const timer = setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); res.end(Buffer.alloc(50000, 1)); }, 2500);
      timers.add(timer);
      return;
    }
    if (req.url === '/ticker.bin') {
      // A stream that never goes quiet: the record must say it was cut off.
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      const timer = setInterval(() => res.write(Buffer.alloc(1000, 1)), 200);
      timers.add(timer);
      hanging.add(res);
      return;
    }
    if (req.url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    res.setHeader('Content-Type', 'text/html');
    const stream = req.url === '/stream' ? 'fetch("/ticker.bin").then(r => { const read = r.body.getReader(); const pump = () => read.read().then(pump); pump(); });' : '';
    res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Late</title><h1>Late media</h1>' +
      '<script>setTimeout(() => fetch("/late-slow.bin").then(r => r.arrayBuffer()), 1500);' + stream + '</script>');
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise(resolve => { for (const timer of timers) clearTimeout(timer); for (const res of hanging) res.destroy(); server.close(resolve); }));
  const base = 'http://127.0.0.1:' + server.address().port;
  const read = async (route, name) => {
    const dir = join(out, name);
    await execute(process.execPath, [tool, base + route, '--out', dir, '--wait', '300', '--shots', '0', '--first-load'],
      { timeout: 120000 }).catch(() => {});
    return JSON.parse(readFileSync(join(dir, 'proof.json'), 'utf8')).firstLoad;
  };
  const late = await read('/', 'late');
  assert.ok(late.bytes >= 50000, `a late request with a slow first byte is waited for (got ${late.bytes})`);
  assert.equal(late.capped, false, 'a page that goes quiet is not reported as cut off');
  const stream = await read('/stream', 'stream');
  assert.equal(stream.capped, true, 'a stream that never goes quiet is reported as cut off at the cap');
  assert.ok(stream.inFlight >= 1);
});
