import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firstLoadSummary, profiles, runMatrix } from './matrix.mjs';

function run(t, failingProfile, status) {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-matrix-test-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const calls = [];
  const report = runMatrix('https://example.com', { out, execute: (cmd, args) => {
    calls.push(args);
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    const code = dir.endsWith('/' + failingProfile) ? status : 0;
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: code ? 'ERRORS' : 'CLEAN', shots: [join(dir, 'shot.png')] }));
    return { status: code, stdout: 'proof result' };
  } });
  return { report, calls };
}

test('matrix actually requests touch, reduced-motion and disabled-JS browser contexts', t => {
  const { report, calls } = run(t);
  assert.equal(report.exitCode, 0);
  assert.equal(calls.length, 5);
  assert.ok(calls.some(a => a.includes('--mobile') && a.includes('--reduced-motion')));
  assert.ok(calls.some(a => a.includes('--no-js')));
  assert.ok(calls.every(a => a.includes('--check-layout')));
  const measured = calls.filter(a => a.includes('--first-load')).map(a => a[a.indexOf('--out') + 1].split('/').pop());
  assert.deepEqual(measured.sort(), ['desktop', 'mobile'], 'first-load weight is measured on the desktop and mobile profiles only');
});
test('focused runs execute only the requested browser profiles', t => {
  const selectedProfiles = profiles.filter(profile => ['desktop', 'mobile'].includes(profile.name));
  const out = mkdtempSync(join(tmpdir(), 'cinematic-focused-matrix-test-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const calls = [];
  const report = runMatrix('x.html', { out, selectedProfiles, execute: (cmd, args) => {
    calls.push(args);
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: 'CLEAN', shots: ['shot.png'] }));
    return { status: 0 };
  } });
  assert.equal(report.ok, true);
  assert.equal(calls.length, 2);
  assert.ok(calls.some(args => args.includes('--mobile')));
});
test('one broken mobile profile fails the whole matrix', t => {
  assert.equal(run(t, 'mobile', 1).report.exitCode, 1);
});
test('missing runtime evidence makes the matrix incomplete', t => {
  assert.equal(run(t, 'no-js', 2).report.exitCode, 2);
});
test('exit zero without a report is not evidence', t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-empty-proof-test-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  assert.equal(runMatrix('x.html', { out, execute: () => ({ status: 0 }) }).exitCode, 2);
});

test('each profile keeps its first-load record and the summary names desktop and mobile', t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-matrix-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const report = runMatrix('x.html', { out, execute: (cmd, args) => {
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    const mobile = dir.endsWith('/mobile');
    const firstLoad = { bytes: mobile ? 5380000 : 7890000, requests: 12, inFlight: 0,
      largest: [{ url: 'https://example.com/assets/' + (mobile ? 'film-mobile.mp4' : 'film.mp4'), bytes: mobile ? 780000 : 6830000 }] };
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: 'CLEAN', shots: ['shot.png'], firstLoad }));
    return { status: 0, stdout: '' };
  } });
  assert.equal(report.profiles.find(p => p.name === 'mobile').firstLoad.bytes, 5380000);
  assert.equal(firstLoadSummary(report),
    'first load: desktop 7.89 MB (largest 6.83 MB film.mp4), mobile 5.38 MB (largest 0.78 MB film-mobile.mp4)');
});

test('a local file target says first load was not measured instead of reporting zero', t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-file-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const report = runMatrix('/tmp/site/index.html', { out, execute: (cmd, args) => {
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: 'CLEAN', shots: ['shot.png'] }));
    return { status: 0, stdout: '' };
  } });
  assert.equal(firstLoadSummary(report), 'first load: not measured; transfer is measured only for pages served over HTTP(S)');
});

test('the summary says when a profile was cut off with downloads still running', t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-capped-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const report = runMatrix('https://example.com/', { out, selectedProfiles: profiles.filter(p => p.name === 'desktop'), execute: (cmd, args) => {
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    const firstLoad = { bytes: 2500000, requests: 4, inFlight: 1, capped: true, waitedMs: 15000,
      largest: [{ url: 'https://example.com/live.mp4', bytes: 2400000 }] };
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: 'CLEAN', shots: ['shot.png'], firstLoad }));
    return { status: 0, stdout: '' };
  } });
  assert.equal(firstLoadSummary(report),
    'first load: desktop 2.50 MB (largest 2.40 MB live.mp4; cut off at 15 s with 1 still downloading)');
});

test('the summary names compressed downloads whose size could not be measured', t => {
  const out = mkdtempSync(join(tmpdir(), 'cinematic-first-load-unmeasured-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const report = runMatrix('https://example.com/', { out, selectedProfiles: profiles.filter(p => p.name === 'mobile'), execute: (cmd, args) => {
    const dir = args[args.indexOf('--out') + 1];
    mkdirSync(dir, { recursive: true });
    const firstLoad = { bytes: 900000, requests: 6, inFlight: 1, unmeasured: 1, capped: false, waitedMs: 2500,
      largest: [{ url: 'https://example.com/hero.jpg', bytes: 850000 }] };
    writeFileSync(join(dir, 'proof.json'), JSON.stringify({ verdict: 'CLEAN', shots: ['shot.png'], firstLoad }));
    return { status: 0, stdout: '' };
  } });
  assert.equal(firstLoadSummary(report),
    'first load: mobile 0.90 MB (largest 0.85 MB hero.jpg; 1 compressed download unmeasured)');
});
