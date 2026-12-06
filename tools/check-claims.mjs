#!/usr/bin/env node
/**
 * check-claims.mjs — list specific facts in a page that none of the supplied sources contain.
 *
 * The skills forbid inventing claims, testimonials, metrics, prices and history. This
 * advisory check surfaces candidates a reviewer must confirm: years, currency amounts,
 * percentages, large counts, measurements and attributed quotations that appear in the
 * page's visible text but in no source. A finding is not a verdict: a live readout
 * derived from the scene is legitimate; a founding year nobody supplied is not.
 *
 *   node tools/check-claims.mjs page.html --source brief.md [--source page-copy.md …]
 *
 * Exit 0 no candidates, 1 candidates listed, 2 invalid usage or unreadable file.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UNITS = [
  'minutes', 'minute', 'mins', 'min', 'seconds', 'second', 'secs', 'sec', 'hours', 'hour', 'hrs', 'hr',
  'days', 'day', 'weeks', 'week', 'months', 'month', 'years', 'year', 'yrs', 'ms', 'fps',
  'users', 'customers', 'teams', 'people', 'members', 'countries', 'cities', 'stars', 'reviews',
  'downloads', 'installs', 'times', 'km/h', 'mph', 'km', 'kg', 'mm', 'cm', 'ml', 'gb', 'tb', 'mb',
  'sq ft', 'm²', '°c', '°f', 'bn', 'k', 'x', 'm', 'g', 'l',
].map((unit) => unit.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');

// An attributed name: capitalised words on one line, stopping before a word that starts a sentence.
const NAME = String.raw`[A-Z][\w.'’-]*(?:[ \t ]+(?![A-Z][\w.'’-]*\s+[a-z])[A-Z][\w.'’-]*){0,3}`;
const PATTERN = new RegExp([
  String.raw`(?<currency>[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|m|bn)\b)?)`,
  String.raw`(?<count>\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b)`,
  String.raw`(?<percent>\b\d+(?:\.\d+)?\s?%)`,
  String.raw`(?<measure>\b\d+(?:\.\d+)?\s?(?:${UNITS})(?![\w²°]))`,
  String.raw`(?<year>\b(?:1[5-9]\d\d|20\d\d)\b)`,
  String.raw`(?<attribution>[“"][^”"]{12,}[”"]\s*[—–]\s*${NAME})`,
].join('|'), 'g');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', ldquo: '“', rdquo: '”', copy: '©' };

/** Text a visitor can read: no scripts, styles, SVG, comments, tags or attributes. */
export function visibleText(html) {
  return html
    .replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (code[0] === '#') return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
      return ENTITIES[code.toLowerCase()] ?? entity;
    });
}

const normal = (text) => text.toLowerCase().replace(/[\s,]/g, '');

/**
 * @param {string} text visible text of the page or copy
 * @param {string[]} sources texts the facts may come from
 * @returns {{kind: string, token: string, context: string}[]} in reading order, one per kind and token
 */
export function unsourcedSpecifics(text, sources) {
  const haystack = normal(sources.join('\n'));
  const seen = new Set();
  const found = [];
  const matches = [...text.matchAll(PATTERN)].map((match) => {
    const [kind, value] = Object.entries(match.groups).find(([, v]) => v !== undefined);
    return { match, kind, value };
  });
  // A run of three or more same-unit measures with no words between them is a scale, not a claim.
  const unit = (m) => m.kind === 'measure' && m.value.replace(/^[\d.]+\s?/, '').toLowerCase();
  const ticks = new Set();
  for (let start = 0; start < matches.length;) {
    let end = start;
    while (end + 1 < matches.length && unit(matches[start]) && unit(matches[end + 1]) === unit(matches[start]) &&
      !/[A-Za-z]/.test(text.slice(matches[end].match.index + matches[end].value.length, matches[end + 1].match.index))) end++;
    if (end - start >= 2) for (let i = start; i <= end; i++) ticks.add(matches[i]);
    start = end + 1;
  }
  for (const entry of matches) {
    if (ticks.has(entry)) continue;
    const { match, kind, value } = entry;
    let token = value.trim();
    let probe = token;
    if (kind === 'year' && /(?:©|\(c\)|copyright)\s*$/i.test(text.slice(Math.max(0, match.index - 12), match.index))) continue;
    if (kind === 'attribution') {
      token = value.slice(value.search(/[—–]\s*\S/) + 1).trim();
      probe = token.split(/\s+/)[0];
    }
    const key = `${kind}:${token}`;
    if (seen.has(key) || haystack.includes(normal(probe))) continue;
    seen.add(key);
    const context = text.slice(Math.max(0, match.index - 40), match.index + match[0].length + 30).replace(/\s+/g, ' ').trim();
    found.push({ kind, token, context });
  }
  return found;
}

function main(argv) {
  const sources = [];
  let target;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source' && argv[i + 1]) sources.push(argv[++i]);
    else if (!argv[i].startsWith('--') && !target) target = argv[i];
    else { console.error(`unexpected argument: ${argv[i]}`); return 2; }
  }
  if (!target || !sources.length) {
    console.error('usage: node tools/check-claims.mjs page.html --source brief.md [--source page-copy.md …]');
    return 2;
  }
  const missing = [target, ...sources].filter((file) => !existsSync(file));
  if (missing.length) { console.error(`cannot read: ${missing.join(', ')}`); return 2; }
  const raw = readFileSync(target, 'utf8');
  const text = /\.html?$/i.test(target) ? visibleText(raw) : raw;
  const found = unsourcedSpecifics(text, sources.map((file) => readFileSync(file, 'utf8')));
  if (!found.length) { console.log(`check-claims: no unsourced specifics in ${target}`); return 0; }
  // One line per finding, weakest signal first: verify-build keeps only the tail of a step's
  // output, so years and attributed quotations stay visible there.
  const rank = ['measure', 'percent', 'count', 'currency', 'year', 'attribution'];
  const ordered = [...found].sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind));
  for (const { kind, token, context } of ordered) console.log(`${kind.padEnd(11)} ${token}  …${context}…`);
  console.log(`check-claims: ${found.length} specific(s) appear in no source. Confirm each is supplied, derived from the scene, or visibly labelled illustrative; otherwise remove it.`);
  return 1;
}

function isMain() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) process.exit(main(process.argv.slice(2)));
