#!/usr/bin/env node
/**
 * check-audit-report.mjs — verify the arithmetic and completeness of a scroll-audit
 * remediation plan written from skills/scroll-audit/references/report-template.md.
 *
 * Checks what the rubric fixes exactly, and nothing it leaves to judgment:
 *   - each dimension grade matches its score band (A 90-100 … F 0-29);
 *   - each final dimension has weight 25% and weighted = score / 4;
 *   - the overall is "not assessed" while any dimension is provisional or missing,
 *     otherwise it equals the mean of the four scores and is graded from the
 *     unrounded mean;
 *   - every deduction-ledger result recomputes and matches the table score;
 *   - the taste table lists all seventeen checks with PASS, FAIL or not assessed.
 *
 *   node tools/check-audit-report.mjs remediation-plan.md [more.md …]
 */
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DIMENSIONS = ['Pacing', 'Performance', 'Accessibility', 'Emotional Arc'];
export const TASTE_CHECKS = 17;
const BANDS = [[90, 'A'], [70, 'B'], [50, 'C'], [30, 'D'], [0, 'F']];
// The rubric: "Unavailable evidence does not earn a pass."
const HEDGES = /\b(inferred|tentative|leaning|conditional|likely|probably|presumed|assumed)\b/i;
const fmt = (n) => String(Math.round(n * 100) / 100);

/** Letter for a 0-100 score; undefined outside that range so callers report it. */
export function gradeFor(score) {
  if (!Number.isFinite(score) || score < 0 || score > 100) return undefined;
  return BANDS.find(([floor]) => score >= floor)[1];
}

// The seventeen taste rules of references/scoring.md, most specific pattern first.
// Each table row counts for the first rule its text matches, so a duplicated row
// cannot cover a missing rule.
export const TASTE_RULES = [
  ['Repeated depth multipliers', /multiplier|depth ratio/],
  ['Default easing', /default easing/],
  ['Same easing for all chapter animations', /same easing|easing for all|varied easing|easing within/],
  ['setState in scroll handler', /setstate/],
  ['Blur animation', /blur/],
  ['Scroll-jacking on narrow screens', /jack/],
  ['Consecutive pins without breathing room', /consecutive pins|breathing/],
  ['Parallax on small text', /parallax on (small )?text|small text|text\s*<\s*18/],
  ['Layout-property animation', /layout|width|top\/left|margin|padding/],
  ['Excess depth layers', /layers/],
  ['Raw scroll listener without rAF', /raf\b|requestanimationframe|raw scroll/],
  ['3D on touch / reduced motion', /3d|rotation/],
  ['Auto-playing scroll motion', /auto-?play/],
  ['All text centre-aligned', /cent(re|er)[- ]align/],
  ['Repeated adjacent transitions', /transition/],
  ['Repeated adjacent titles', /title/],
  ['Same palette temperature across chapters', /palette|colou?r temperature/],
];

/** Evaluate + - * / min() max() over numbers; anything else is rejected, never executed. */
export function evaluate(source) {
  const text = source.replace(/[−–]/g, '-').replace(/×/g, '*');
  const tokens = text.match(/\d+(?:\.\d+)?|[A-Za-z_][\w.]*|\S/g) ?? [];
  let i = 0;
  const peek = () => tokens[i];
  const take = (expected) => {
    const token = tokens[i++];
    if (expected && token !== expected) throw new Error(`unsupported expression: ${source}`);
    return token;
  };
  const primary = () => {
    const token = take();
    if (token === undefined) throw new Error(`unsupported expression: ${source}`);
    if (/^\d/.test(token)) return Number(token);
    if (token === '(') { const value = expr(); take(')'); return value; }
    if (token === 'min' || token === 'max') {
      take('(');
      const args = [expr()];
      while (peek() === ',') { take(); args.push(expr()); }
      take(')');
      return Math[token](...args);
    }
    throw new Error(`unsupported expression: ${source}`);
  };
  const unary = () => (peek() === '-' ? (take(), -unary()) : primary());
  const term = () => {
    let value = unary();
    while (peek() === '*' || peek() === '/') value = take() === '*' ? value * unary() : value / unary();
    return value;
  };
  const expr = () => {
    let value = term();
    while (peek() === '+' || peek() === '-') value = take() === '+' ? value + term() : value - term();
    return value;
  };
  const value = expr();
  if (i !== tokens.length) throw new Error(`unsupported expression: ${source}`);
  return value;
}

/** Data rows of the first table under a heading, as trimmed cells. */
function tableAfter(lines, heading) {
  // Reports often qualify a heading, e.g. "### Taste guardrail check (all seventeen)".
  const start = lines.findIndex((line) => line.trim().toLowerCase().startsWith(heading.toLowerCase()));
  if (start === -1) return null;
  let i = start + 1;
  while (i < lines.length && !lines[i].trim().startsWith('|') && !lines[i].startsWith('#')) i++;
  const rows = [];
  for (; i < lines.length && lines[i].trim().startsWith('|'); i++) {
    const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
    if (cells.every((cell) => /^:?-+:?$/.test(cell))) continue;
    rows.push(cells);
  }
  const data = rows.slice(1);
  data.header = (rows[0] ?? []).map((cell) => cell.toLowerCase());
  return data;
}

const canonical = (name) => DIMENSIONS.find((d) => d.toLowerCase() === name.replace(/\s+/g, ' ').trim().toLowerCase());
const number = (cell) => cell.match(/^(-?\d+(?:\.\d+)?)(?:\s|$)/)?.[1];

/** @param {string} markdown  @returns {string[]} errors; empty when the report is consistent */
export function checkAuditReport(markdown) {
  const lines = markdown.split('\n');
  const errors = [];

  const dimensionRows = tableAfter(lines, '### Dimension scores');
  if (!dimensionRows) return ['missing "### Dimension scores" table'];
  const dims = new Map();
  for (const [name = '', scoreCell = '', gradeCell = '', statusCell = '', weightCell = '', weightedCell = ''] of dimensionRows) {
    const dim = canonical(name);
    if (!dim) { errors.push(`unknown dimension ${JSON.stringify(name)}`); continue; }
    const raw = number(scoreCell);
    const score = raw === undefined ? undefined : Number(raw);
    // Provisional may be stated in the score, grade or Status cell.
    const provisional = score === undefined || /provisional|not assessed/i.test(`${scoreCell} ${gradeCell} ${statusCell}`);
    dims.set(dim, { score, provisional });
    if (score === undefined) continue;
    if (gradeFor(score) === undefined) { errors.push(`${dim} score ${fmt(score)} is outside 0-100`); continue; }
    const grade = gradeCell.match(/^[A-F]\b/)?.[0];
    if (!grade) { if (!provisional) errors.push(`${dim} has score ${fmt(score)} but no letter grade`); }
    else if (grade !== gradeFor(score)) errors.push(`${dim} grade ${grade} does not match ${fmt(score)} (${gradeFor(score)})`);
    if (!provisional && !/^25\s*%$/.test(weightCell)) errors.push(`${dim} weight ${JSON.stringify(weightCell)} should be 25%`);
    const weighted = number(weightedCell);
    if (weighted !== undefined && Math.abs(Number(weighted) - score / 4) > 0.005) {
      errors.push(`${dim} weighted ${weighted} should be ${fmt(score / 4)}`);
    } else if (weighted === undefined && !provisional) {
      errors.push(`${dim} weighted value missing; expected ${fmt(score / 4)}`);
    }
  }
  for (const dim of DIMENSIONS) if (!dims.has(dim)) errors.push(`missing dimension ${dim}`);

  const overallLine = markdown.match(/^###\s*Overall score:\s*(.+)$/m)?.[1]?.trim();
  const gradeLine = markdown.match(/^\*\*Grade:\s*([^*]+)\*\*/m)?.[1]?.trim();
  if (overallLine === undefined || gradeLine === undefined) errors.push('missing overall score or grade line');
  else {
    const pending = DIMENSIONS.filter((dim) => !dims.has(dim) || dims.get(dim).provisional);
    const overallNumber = overallLine.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*100/)?.[1];
    if (pending.length) {
      if (!/^not assessed/i.test(overallLine) || !/^not assessed/i.test(gradeLine)) {
        errors.push(`overall must be not assessed while ${pending.join(', ')} ${pending.length > 1 ? 'are' : 'is'} provisional, not assessed or missing`);
      }
    } else {
      const mean = DIMENSIONS.reduce((sum, dim) => sum + dims.get(dim).score, 0) / DIMENSIONS.length;
      if (overallNumber === undefined) errors.push(`overall should be ${fmt(mean)}/100; all four dimensions are final`);
      else if (Math.abs(Number(overallNumber) - mean) > 0.5) errors.push(`overall ${overallNumber} should be ${fmt(mean)}`);
      const grade = gradeLine.match(/^[A-F]\b/)?.[0];
      if (grade !== gradeFor(mean)) errors.push(`overall grade ${grade ?? gradeLine} does not match ${fmt(mean)} (${gradeFor(mean)})`);
    }
  }

  const ledgered = new Set();
  for (const cells of tableAfter(lines, '### Deduction ledger') ?? []) {
    const dim = canonical(cells[0] ?? '');
    const result = cells.at(-1) ?? '';
    const at = result.lastIndexOf('=');
    if (!dim || at === -1) continue;
    const stated = number(result.slice(at + 1).trim());
    if (stated === undefined) continue;
    ledgered.add(dim);
    const expression = result.slice(0, at).trim();
    let value;
    try { value = evaluate(expression); } catch (error) { errors.push(`${dim} ledger: ${error.message}`); continue; }
    if (!Number.isFinite(value)) { errors.push(`${dim} ledger ${expression} is not a finite number`); continue; }
    if (Math.abs(value - Number(stated)) > 0.005) errors.push(`${dim} ledger ${expression} is ${fmt(value)}, not ${stated}`);
    const score = dims.get(dim)?.score;
    if (score !== undefined && Math.abs(score - Number(stated)) > 0.005) {
      errors.push(`${dim} ledger result ${stated} differs from table score ${fmt(score)}`);
    }
  }
  for (const dim of DIMENSIONS) {
    if (gradeFor(dims.get(dim)?.score) !== undefined && !ledgered.has(dim)) errors.push(`${dim} has no deduction-ledger result`);
  }

  const taste = tableAfter(lines, '### Taste guardrail check');
  if (!taste) errors.push('missing "### Taste guardrail check" table');
  else {
    if (taste.length < TASTE_CHECKS) errors.push(`${taste.length} taste checks; expected ${TASTE_CHECKS}`);
    const statusAt = Math.max(taste.header.indexOf('status'), 1);
    const ruleAt = Math.max(taste.header.indexOf('rule'), statusAt - 1);
    const covered = new Set();
    for (const cells of taste) {
      const rule = cells[ruleAt] ?? '';
      const status = cells[statusAt] ?? '';
      const text = rule.replace(/[`*_]/g, '').toLowerCase();
      const match = TASTE_RULES.find(([, pattern]) => pattern.test(text));
      if (match) covered.add(match[0]);
      const plain = status.replace(/[*_`]/g, '').trim();
      if (!/^(pass|fail|not assessed|not applicable)\b/i.test(plain)) {
        errors.push(`taste check ${JSON.stringify(rule)} has status ${JSON.stringify(status)}; use PASS, FAIL, not assessed or not applicable`);
      } else if (HEDGES.test(plain)) {
        errors.push(`taste check ${JSON.stringify(rule)} hedges with ${JSON.stringify(status)}; unavailable evidence does not earn a pass`);
      }
    }
    const uncovered = TASTE_RULES.map(([name]) => name).filter((name) => !covered.has(name));
    if (uncovered.length) errors.push(`taste table does not cover: ${uncovered.join(', ')}`);
  }
  return errors;
}

function main(paths) {
  if (!paths.length) { console.error('usage: node tools/check-audit-report.mjs remediation-plan.md [more.md …]'); return 2; }
  let failed = 0;
  for (const path of paths) {
    const errors = checkAuditReport(readFileSync(path, 'utf8'));
    if (errors.length) { failed++; console.error(`FAIL ${path}\n- ${errors.join('\n- ')}`); }
    else console.log(`PASS ${path}: grades, weights, overall, ledger arithmetic and ${TASTE_CHECKS} taste checks consistent`);
  }
  return failed ? 1 : 0;
}

function isMain() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) process.exit(main(process.argv.slice(2)));
