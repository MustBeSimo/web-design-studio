import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkAuditReport, gradeFor, evaluate } from './check-audit-report.mjs';

const example = readFileSync(new URL('../skills/scroll-audit/references/example-remediation-plan.md', import.meta.url), 'utf8');
const swap = (from, to) => {
  assert.ok(example.includes(from), `fixture text missing: ${from}`);
  return example.replace(from, to);
};

// A complete report: all four dimensions final, so an overall score is required. Emotional
// Arc becomes a four-chapter variant with two matching transition pairs (76), keeping the
// mean at 69.75 so the rounding test below still crosses the B/C boundary.
const replaceAll = (text, pairs) => pairs.reduce((out, [from, to]) => {
  assert.ok(out.includes(from), `fixture text missing: ${from}`);
  return out.replace(from, to);
}, text);
const complete = replaceAll(example, [
  ['| Pacing | 89 | B | Provisional | 25% | |', '| Pacing | 89 | B | Warning | 25% | 22.25 |'],
  ['| Performance | 85 | B | Provisional | 25% | |', '| Performance | 85 | B | Warning | 25% | 21.25 |'],
  ['| Accessibility | 29 | F | Provisional | 25% | |', '| Accessibility | 29 | F | Critical | 25% | 7.25 |'],
  ['| Emotional Arc | 84 | B | Warning | 25% | 21 |', '| Emotional Arc | 76 | B | Warning | 25% | 19 |'],
  ['| −8 (cap 16) | Adjacent transition repetition −8 | 100 − 8 − 8 = 84 |', '| 2 × −8 (cap 16) | Adjacent transition repetition −8 | 100 − 16 − 8 = 76 |'],
  ['= 89 provisional |', '= 89 |'],
  ['= 85 provisional |', '= 85 |'],
  ['= 29 provisional |', '= 29 |'],
  ['### Overall score: not assessed\n**Grade: not assessed** — incomplete device and performance evidence prevents an overall grade.',
    '### Overall score: 69.75/100\n**Grade: C**'],
]);

test('grade bands follow the rubric', () => {
  assert.deepEqual([100, 90, 89.99, 70, 69.75, 50, 49, 30, 29, 0].map(gradeFor),
    ['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D', 'F', 'F']);
});

test('evaluates ledger arithmetic with unicode minus, min and max', () => {
  assert.equal(evaluate('100 − 6 − 5'), 89);
  assert.equal(evaluate('min(100 − 25 − 25 − 15, 29)'), 29);
  assert.equal(evaluate('max(0, 100 - 2 * 60)'), 0);
  assert.throws(() => evaluate('process.exit(1)'), /unsupported/);
});

test('the shipped worked example passes', () => {
  assert.deepEqual(checkAuditReport(example), []);
});

test('a complete report with a correct unrounded overall passes', () => {
  assert.deepEqual(checkAuditReport(complete), []);
});

test('rejects a dimension grade outside its score band', () => {
  const errors = checkAuditReport(swap('| Pacing | 89 | B |', '| Pacing | 89 | A |'));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Pacing grade A does not match 89 \(B\)/);
});

test('rejects a weighted value that is not a quarter of the score', () => {
  const errors = checkAuditReport(swap('| 25% | 21 |', '| 25% | 23 |'));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /Emotional Arc weighted 23 should be 21/);
});

test('rejects a numeric overall while a dimension is provisional', () => {
  const errors = checkAuditReport(swap('### Overall score: not assessed', '### Overall score: 70/100'));
  assert.ok(errors.some((e) => /overall must be not assessed/.test(e)), errors.join('\n'));
});

test('grades the overall from the unrounded mean, not the displayed score', () => {
  const rounded = complete.replace('### Overall score: 69.75/100\n**Grade: C**', '### Overall score: 70/100\n**Grade: B**');
  const errors = checkAuditReport(rounded);
  assert.ok(errors.some((e) => /overall grade B does not match 69\.75 \(C\)/.test(e)), errors.join('\n'));
});

test('rejects an overall that is not the mean of the four dimensions', () => {
  const errors = checkAuditReport(complete.replace('Overall score: 69.75/100', 'Overall score: 72/100'));
  assert.ok(errors.some((e) => /overall 72 should be 69\.75/.test(e)), errors.join('\n'));
});

test('rejects ledger arithmetic that does not add up', () => {
  const errors = checkAuditReport(swap('100 − 6 − 5 = 89', '100 − 6 − 5 = 88'));
  assert.ok(errors.some((e) => /Pacing ledger .* is 89, not 88/.test(e)), errors.join('\n'));
});

test('rejects a ledger result that disagrees with the dimension table', () => {
  const errors = checkAuditReport(swap('100 − 8 − 8 = 84', '100 − 8 − 6 = 86'));
  assert.ok(errors.some((e) => /Emotional Arc ledger result 86 differs from table score 84/.test(e)), errors.join('\n'));
});

test('requires all seventeen taste checks', () => {
  const errors = checkAuditReport(swap('| Default easing | PASS | None in illustrative source. |\n', ''));
  assert.ok(errors.some((e) => /16 taste checks; expected 17/.test(e)), errors.join('\n'));
});

test('accepts a qualified taste heading, extra rows, bold statuses and not applicable', () => {
  const variant = swap('### Taste guardrail check', '### Taste guardrail check (all seventeen)')
    .replace('| Blur animation | PASS |', '| Blur animation | not applicable |')
    .replace('| Layout-property animation | FAIL |', '| Layout-property animation | **FAIL (critical)** |')
    .replace('| Same palette temperature across chapters | PASS | Journey shifts atmosphere with its subject. |',
      '| Same palette temperature across chapters | PASS | Journey shifts atmosphere with its subject. |\n| Project-specific: caption legibility | PASS | Extra check. |');
  assert.deepEqual(checkAuditReport(variant), []);
});

test('rejects hedged or non-rubric taste statuses', () => {
  for (const status of ['PASS (inferred)', 'not assessed (conditional pass)', 'PASS (tentative)', 'not observed']) {
    const errors = checkAuditReport(swap('| Default easing | PASS |', `| Default easing | ${status} |`));
    assert.equal(errors.length, 1, `${status}: ${errors.join('\n')}`);
    assert.match(errors[0], /Default easing/);
  }
});

test('finds the taste status column by its header', () => {
  const start = example.indexOf('### Taste guardrail check');
  const end = example.indexOf('\n\n', start);
  const indexed = example.slice(start, end).split('\n').map((line, i) => {
    if (!line.startsWith('|')) return line;
    if (i === 1) return `| # ${line}`;
    if (i === 2) return `|---${line}`;
    return `| ${i - 2} ${line}`;
  }).join('\n');
  assert.deepEqual(checkAuditReport(example.slice(0, start) + indexed + example.slice(end)), []);
});

test('accepts a provisional score whose grade is not assessed', () => {
  const variant = swap('| Accessibility | 29 | F | Provisional |', '| Accessibility | 29 | not assessed | Provisional |');
  assert.deepEqual(checkAuditReport(variant), []);
});

test('a duplicated taste rule cannot stand in for a missing one', () => {
  const errors = checkAuditReport(swap('| Default easing | PASS | None in illustrative source. |', '| Blur animation | PASS | Duplicate. |'));
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /taste table does not cover: Default easing/);
});

test('every scored dimension needs a ledger result', () => {
  const start = example.indexOf('### Deduction ledger');
  const errors = checkAuditReport(example.slice(0, start) + example.slice(example.indexOf('### Taste guardrail check')));
  for (const dim of ['Pacing', 'Performance', 'Accessibility', 'Emotional Arc']) {
    assert.ok(errors.some((e) => e === `${dim} has no deduction-ledger result`), errors.join('\n'));
  }
});

test('rejects a ledger expression that is not a finite number', () => {
  const errors = checkAuditReport(swap('100 − 6 − 5 = 89', '0 / 0 = 89'));
  assert.ok(errors.some((e) => /Pacing ledger 0 \/ 0 is not a finite number/.test(e)), errors.join('\n'));
});

test('reports an out-of-range score instead of throwing', () => {
  const errors = checkAuditReport(swap('| Pacing | 89 | B |', '| Pacing | -1 | B |'));
  assert.ok(errors.some((e) => /Pacing score -1 is outside 0-100/.test(e)), errors.join('\n'));
});

test('a dimension marked provisional in its Status column withholds the overall', () => {
  const marked = complete
    .replace('| Performance | 85 | B | Warning | 25% | 21.25 |', '| Performance | 85 | B | Provisional | 25% | 21.25 |')
    .replace('| Accessibility | 29 | F | Critical | 25% | 7.25 |', '| Accessibility | 29 | F | Provisional | 25% | 7.25 |');
  const errors = checkAuditReport(marked);
  assert.ok(errors.some((e) => /overall must be not assessed while Performance, Accessibility are provisional/.test(e)), errors.join('\n'));
});

test('rejects a missing dimension', () => {
  const errors = checkAuditReport(swap('| Emotional Arc | 84 | B | Warning | 25% | 21 |\n', ''));
  assert.ok(errors.some((e) => /missing dimension Emotional Arc/.test(e)), errors.join('\n'));
});
