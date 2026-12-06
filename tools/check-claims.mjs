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
 *   node tools/check-claims.mjs page.html --source brief.md [--source page-copy.md …] [--json]
 *
 * Exit 0 no candidates, 1 candidates listed, 2 invalid usage or unreadable file.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const UNITS = [
  'minutes', 'minute', 'mins', 'min', 'seconds', 'second', 'secs', 'sec', 'hours', 'hour', 'hrs', 'hr',
  'days', 'day', 'weeks', 'week', 'months', 'month', 'years', 'year', 'yrs', 'ms', 'fps',
  'users', 'customers', 'teams', 'people', 'members', 'countries', 'cities', 'stars', 'reviews',
  'downloads', 'installs', 'times', 'km/h', 'mph', 'km', 'kg', 'mm', 'cm', 'ml', 'gb', 'tb', 'mb', 'GB', 'TB', 'MB',
  'sq ft', 'm²', '°c', '°f', 'bn', 'k', 'x', 'm', 'g', 'l',
].map((unit) => unit.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|');

// An attributed name: capitalised words on one line, stopping before a word that starts a sentence.
const NAME = String.raw`[A-Z][\w.'’-]*(?:[ \t ]+(?![A-Z][\w.'’-]*\s+[a-z])[A-Z][\w.'’-]*){0,3}`;
const QUANTITY = String.raw`\b(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const PATTERN = new RegExp([
  String.raw`(?<currency>[$€£¥]\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:[kKmM]|[bB][nN]|[tT]housand|[mM]illion|[bB]illion)\b)?)`,
  // Match the unit or percent sign before considering a bare count.
  String.raw`(?<measure>${QUANTITY}\s?(?:${UNITS})(?![\w²°]))`,
  String.raw`(?<percent>${QUANTITY}\s?%)`,
  String.raw`(?<count>\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d{5,}(?:\.\d+)?\b)`,
  String.raw`(?<year>\b(?:1[5-9]\d\d|20\d\d)\b)`,
  // A whole name, not an answer word, not followed by lowercase prose:
  // '"Does it cost?" — Not supplied' and '— Yes, shipping is included' are answers, not speakers.
  String.raw`(?<attribution>[“"][^”"]{12,}[”"]\s*[—–]\s*(?!(?:Yes|No|Not|None|Unknown|TBD|Pending|Maybe|N\/A)(?![\w'’-]))${NAME}(?![\w.'’-])(?![ \t ]+[a-z]))`,
].join('|'), 'g');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', ldquo: '“', rdquo: '”', copy: '©' };

/** Text a visitor can read: no scripts, styles, SVG, comments, tags or attributes. */
export function visibleText(html) {
  return html
    .replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(\w+)\b[^>]*\shidden(?=[\s=>/])[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (code[0] === '#') return String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
      return ENTITIES[code.toLowerCase()] ?? entity;
    });
}

const canonical = (digits) => String(parseFloat(digits.replace(/,/g, '')));
const words = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const MAGNITUDE = { k: 'k', thousand: 'k', m: 'm', million: 'm', bn: 'bn', billion: 'bn' };
const UNIT_ALIASES = { hrs: 'hour', hr: 'hour', hours: 'hour', mins: 'min', minute: 'min', minutes: 'min',
  secs: 'sec', second: 'sec', seconds: 'sec', yrs: 'year', years: 'year', days: 'day', weeks: 'week', months: 'month' };
const unitKey = (unit) => {
  const u = unit.trim().toLowerCase().replace(/\s+/g, ' ');
  return UNIT_ALIASES[u] ?? (/^[a-z]{4,}s$/.test(u) ? u.slice(0, -1) : u);
};
const UNIT_AFTER = new RegExp(String.raw`^\s?(${UNITS})(?![\w²°])`, 'i');
const MAGNITUDE_AFTER = /^\s?(k|m|bn|thousand|million|billion)\b/i;
const SENTENCE_BREAK = /[.!?]\s+(?=[A-Z“"])|\n/g;

/** Whole numbers in the sources, with the currency, percent and unit forms they appear in. */
function sourceIndex(sources) {
  const text = sources.join('\n');
  const index = { text, numbers: new Set(), money: new Set(), percents: new Set(), measures: new Set() };
  for (const match of text.matchAll(/(?<![\d.,])\d[\d,]*(?:\.\d+)?(?!\d)/g)) {
    const value = canonical(match[0]);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 12);
    index.numbers.add(value);
    const symbol = text.slice(Math.max(0, match.index - 2), match.index).match(/([$€£¥])\s?$/)?.[1];
    if (symbol) index.money.add(symbol + value + (MAGNITUDE[after.match(MAGNITUDE_AFTER)?.[1].toLowerCase()] ?? ''));
    if (/^\s?(?:%|per ?cent)/i.test(after)) index.percents.add(value);
    const unit = after.match(UNIT_AFTER)?.[1];
    if (unit) index.measures.add(`${value}|${unitKey(unit)}`);
  }
  return index;
}

/** True when a source quotes these words and credits them to this speaker, before or right after the quotation. */
function quoteCredited(text, quote, name) {
  const said = ` ${words(quote)} `;
  const who = ` ${words(name)} `;
  for (const match of text.matchAll(/[“"]([^”"]+)[”"]/g)) {
    if (!` ${words(match[1])} `.includes(said)) continue;
    // Before the quotation, the speaker is the nearest name in its sentence, not any name there.
    const before = text.slice(0, match.index);
    const start = Math.max(0, ...[...before.matchAll(SENTENCE_BREAK)].map((b) => b.index + b[0].length));
    const nearest = before.slice(start).match(/[A-Z][\w.'’-]*(?:[ \t]+[A-Z][\w.'’-]*)*/g)?.at(-1);
    if (nearest && ` ${words(nearest)} ` === who) return true;
    const lead = text.slice(match.index + match[0].length)
      .match(/^\s*[,;:]?\s*(?:[—–-]\s*)?(?:(?:said|says|wrote)\s+)?([^\n.,;:()]*)/i)?.[1] ?? '';
    if (` ${words(lead)} `.startsWith(who)) return true;
  }
  return false;
}

function sourced(kind, value, index) {
  if (kind === 'attribution') {
    const quote = value.match(/[“"]([^”"]+)[”"]/)[1];
    const name = value.slice(value.search(/[—–]\s*\S/) + 1);
    return quoteCredited(index.text, quote, name);
  }
  const digits = value.match(/\d[\d,]*(?:\.\d+)?/)[0];
  const rest = value.slice(value.indexOf(digits) + digits.length);
  if (kind === 'currency') return index.money.has(value.trim()[0] + canonical(digits) + (MAGNITUDE[rest.match(MAGNITUDE_AFTER)?.[1].toLowerCase()] ?? ''));
  if (kind === 'percent') return index.percents.has(canonical(digits));
  if (kind === 'measure') return index.measures.has(`${canonical(digits)}|${unitKey(rest)}`);
  return index.numbers.has(canonical(digits));
}

/**
 * @param {string} text visible text of the page or copy
 * @param {string[]} sources texts the facts may come from
 * @returns {{kind: string, token: string, context: string}[]} in reading order, one per kind and token
 */
export function unsourcedSpecifics(text, sources) {
  const index = sourceIndex(sources);
  const seen = new Set();
  const found = [];
  const matches = [...text.matchAll(PATTERN)].map((match) => {
    const [kind, value] = Object.entries(match.groups).find(([, v]) => v !== undefined);
    return { match, kind, value };
  });
  // A run of three or more same-unit measures with no words between them is a scale, not a claim.
  const unit = (m) => m.kind === 'measure' && m.value.replace(/^[\d,.]+\s?/, '').toLowerCase();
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
    if (kind === 'year' && /(?:©|\(c\)|copyright)\s*$/i.test(text.slice(Math.max(0, match.index - 12), match.index))) continue;
    const token = kind === 'attribution' ? value.slice(value.search(/[—–]\s*\S/) + 1).trim() : value.trim();
    const key = `${kind}:${token}`;
    if (seen.has(key) || sourced(kind, value, index)) continue;
    seen.add(key);
    const context = text.slice(Math.max(0, match.index - 40), match.index + match[0].length + 30).replace(/\s+/g, ' ').trim();
    found.push({ kind, token, context });
  }
  return found;
}

function main(argv) {
  const sources = [];
  let target;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--source' && argv[i + 1]) sources.push(argv[++i]);
    else if (argv[i] === '--json') json = true;
    else if (!argv[i].startsWith('--') && !target) target = argv[i];
    else { console.error(`unexpected argument: ${argv[i]}`); return 2; }
  }
  if (!target || !sources.length) {
    console.error('usage: node tools/check-claims.mjs page.html --source brief.md [--source page-copy.md …] [--json]');
    return 2;
  }
  // Exit 1 means "findings"; anything that stops a full read must be 2 so a verifier
  // records the check as incomplete instead of an advisory pass.
  const unreadable = [target, ...sources].filter((file) => !existsSync(file) || !statSync(file).isFile());
  if (unreadable.length) { console.error(`cannot read: ${unreadable.join(', ')}`); return 2; }
  const raw = readFileSync(target, 'utf8');
  const text = /\.html?$/i.test(target) ? visibleText(raw) : raw;
  const found = unsourcedSpecifics(text, sources.map((file) => readFileSync(file, 'utf8')));
  if (json) {
    console.log(JSON.stringify({ candidates: found }, null, 2));
    return found.length ? 1 : 0;
  }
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

if (isMain()) {
  let code;
  try { code = main(process.argv.slice(2)); } catch (error) { console.error(`check-claims: ${error.message}`); code = 2; }
  process.exit(code);
}
