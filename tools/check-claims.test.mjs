import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unsourcedSpecifics, visibleText } from './check-claims.mjs';

const CLI = fileURLToPath(new URL('./check-claims.mjs', import.meta.url));
const tokens = (found) => found.map(({ kind, token }) => `${kind}:${token}`);

test('flags invented history and an invented attributed quotation', () => {
  const page = 'The recorder has kept its diary since 1911. “Nothing is owed and nothing is late.” — A.H. It was decommissioned in 1994.';
  const brief = 'Build an editorial story of a tide recorder titled Between two tides.';
  assert.deepEqual(tokens(unsourcedSpecifics(page, [brief])), ['year:1911', 'attribution:A.H.', 'year:1994']);
});

test('flags figures by kind and accepts the ones the sources supply', () => {
  const page = 'From $29 a month. Trusted by 12,000 teams, 40% faster, ships in 14 days, weighs 2.3 kg.';
  assert.deepEqual(tokens(unsourcedSpecifics(page, [])),
    ['currency:$29', 'measure:12,000 teams', 'percent:40%', 'measure:14 days', 'measure:2.3 kg']);
  const sources = ['Price: $29/month. 12000 teams use it.', 'Speed: 40 % faster; delivery 14 days; 2.3kg'];
  assert.deepEqual(unsourcedSpecifics(page, sources), []);
});

test('matches whole numbers, never a number inside a larger one', () => {
  assert.deepEqual(tokens(unsourcedSpecifics('Only $29. Save 5%.', ['Price $299. Save 15%.'])), ['currency:$29', 'percent:5%']);
  assert.deepEqual(unsourcedSpecifics('Only $29. Save 5%.', ['Price $29. Save 5 percent: 5%.']), []);
});

test('an attributed quotation needs its full name and its words in a source', () => {
  const page = '“This changed how our week runs.” — Alice Jones';
  assert.deepEqual(tokens(unsourcedSpecifics(page, ['Contact Alice Smith for details.'])), ['attribution:Alice Jones']);
  assert.deepEqual(tokens(unsourcedSpecifics(page, ['Testimonial from Alice Jones (no wording supplied).'])), ['attribution:Alice Jones']);
  assert.deepEqual(unsourcedSpecifics(page, ['Approved quote: "This changed how our week runs." Alice Jones, ops lead.']), []);
});

test('currency keeps its magnitude and a measure keeps its unit', () => {
  assert.deepEqual(tokens(unsourcedSpecifics('Raised $29m.', ['Raised $29.'])), ['currency:$29m']);
  assert.deepEqual(unsourcedSpecifics('Raised $29m.', ['We raised $29 million.']), []);
  assert.deepEqual(tokens(unsourcedSpecifics('Ships in 14 days.', ['Weighs 14 kg.'])), ['measure:14 days']);
  assert.deepEqual(unsourcedSpecifics('Ships in 14 days, set up in 3 hrs.', ['Delivery: 14 days. Setup: 3 hours.']), []);
});

test('a quotation must match its speaker as a pair', () => {
  const source = 'Approved quote from Bob Smith: "It changed our workflow." Project lead: Alice Jones.';
  assert.deepEqual(tokens(unsourcedSpecifics('“It changed our workflow.” — Alice Jones', [source])), ['attribution:Alice Jones']);
  assert.deepEqual(unsourcedSpecifics('“It changed our workflow.” — Bob Smith', [source]), []);
  assert.deepEqual(unsourcedSpecifics('“Between two tides, nothing is late.” — A.H.', ['A.H. wrote: "Between two tides, nothing is late."']), []);
  const interview = 'Alice Jones interviewed Bob Smith, who said “It changed our workflow.”';
  assert.deepEqual(tokens(unsourcedSpecifics('“It changed our workflow.” — Alice Jones', [interview])), ['attribution:Alice Jones']);
  assert.deepEqual(unsourcedSpecifics('“It changed our workflow.” — Bob Smith', [interview]), []);
});

test('magnitudes ignore case and a large count keeps its unit', () => {
  assert.deepEqual(tokens(unsourcedSpecifics('Raised $29M.', ['Raised $29.'])), ['currency:$29M']);
  assert.deepEqual(unsourcedSpecifics('Raised $29M.', ['Raised $29m.']), []);
  assert.deepEqual(tokens(unsourcedSpecifics('Over 12,000 days.', ['Weighs 12,000 kg.'])), ['measure:12,000 days']);
});

test('flags a bare large number such as a coordinate', () => {
  assert.deepEqual(tokens(unsourcedSpecifics('Station at 187654 east.', [])), ['count:187654']);
});

test('ignores chapter numerals, small plain numbers and copyright years', () => {
  const page = 'Chapter 01 · 02 / 05. Step 3 of 5. © 2026 Studio. Read the log.';
  assert.deepEqual(unsourcedSpecifics(page, ['Build a story']), []);
});

test('a quoted question answered after a dash is not an attribution', () => {
  const brief = '"Does it cost anything?" — Not supplied; do not publish an answer until pricing is confirmed.\n' +
    '"Is there a warranty on this information?" — No warranty is supplied.';
  assert.deepEqual(unsourcedSpecifics(brief, []), []);
  assert.deepEqual(unsourcedSpecifics('“Does it cost anything?” — Yes, shipping is included.', []), []);
  assert.deepEqual(unsourcedSpecifics('“Does it cost anything?” — Not supplied.', []), []);
  assert.deepEqual(tokens(unsourcedSpecifics('“This changed how our week runs.” — Alice Jones, ops lead', [])), ['attribution:Alice Jones']);
});

test('an attributed name stops at the end of its line', () => {
  const page = '“Nothing is owed and nothing is late.” — A.H.\n\n  Afterword\nThe instrument.';
  assert.deepEqual(tokens(unsourcedSpecifics(page, [])), ['attribution:A.H.']);
});

test('ignores a scale of three or more ticks in one unit but keeps a lone figure', () => {
  const page = 'Gauge 0 m · 1 m · 2 m · 3 m. The frame weighs 2.3 kg and the bay is 6 m deep.';
  assert.deepEqual(tokens(unsourcedSpecifics(page, [])), ['measure:2.3 kg', 'measure:6 m']);
});

test('reads only visible HTML text', () => {
  const html = '<style>.a{width:1200px}</style><script>const year = 1999;</script><svg><text>1888</text></svg>' +
    '<!-- 1777 --><p hidden>Since 1911</p><div hidden="">1922</div><p data-year="1666">Founded in <b>1955</b> &amp; still going</p>';
  assert.equal(visibleText(html).replace(/\s+/g, ' ').trim(), 'Founded in 1955 & still going');
  assert.deepEqual(tokens(unsourcedSpecifics(visibleText(html), [])), ['year:1955']);
});

test('the CLI exits 0 when clean, 1 with findings and 2 on bad usage', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'claims-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'page.html'), '<h1>Between two tides</h1><p>Kept since 1911.</p>');
  writeFileSync(join(dir, 'brief.md'), 'Title: Between two tides.');
  writeFileSync(join(dir, 'facts.md'), 'The recorder was installed in 1911.');
  const run = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  const found = run(join(dir, 'page.html'), '--source', join(dir, 'brief.md'));
  assert.equal(found.status, 1);
  assert.match(found.stdout, /year\s+1911/);
  assert.equal(run(join(dir, 'page.html'), '--source', join(dir, 'brief.md'), '--source', join(dir, 'facts.md')).status, 0);
  assert.equal(run(join(dir, 'page.html')).status, 2);
  assert.equal(run(join(dir, 'missing.html'), '--source', join(dir, 'brief.md')).status, 2);
  // A source that cannot be read is invalid usage, never a list of findings.
  assert.equal(run(join(dir, 'page.html'), '--source', dir).status, 2);
});

test('large percentages require percentage evidence, including grouped and decimal forms', () => {
  for (const token of ['12,000%', '12000.5%']) {
    assert.deepEqual(tokens(unsourcedSpecifics(token, ['12,000 visitors and 12000.5 kg'])), ['percent:' + token]);
    assert.deepEqual(unsourcedSpecifics(token, ['12,000 percent and 12,000.5%']), []);
  }
});

test('sources match established uppercase storage units on the page', () => {
  assert.deepEqual(tokens(unsourcedSpecifics('Includes 20 GB.', ['20 hours'])), ['measure:20 GB']);
  assert.deepEqual(unsourcedSpecifics('Includes 20 GB.', ['Includes 20 gb.']), []);
});

test('scale ticks with grouped values use the same unit throughout', () => {
  assert.deepEqual(unsourcedSpecifics('Gauge: 1,000 m · 2,000 m · 3,000 m.', []), []);
  assert.deepEqual(tokens(unsourcedSpecifics('Gauge: 1,000 m · 2,100 m · 3,200 m.', [])), []);
});
