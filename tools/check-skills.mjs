#!/usr/bin/env node
/**
 * check-skills.mjs — validate every installable skill folder under skills/.
 *
 * Each folder is what `npx skills add`, ClawHub and the npm installer copy to a
 * user's machine, so it must be small, text-only and self-contained:
 *   - SKILL.md with frontmatter name == folder, a description, metadata.version == package.json
 *   - no `license:` frontmatter key (registries assign the license)
 *   - only .md .json .yaml .yml .toml .txt files (plus .clawhubignore), no symlinks
 *   - under 300,000 bytes
 *   - SKILL.md at most 10,240 bytes: agents load it on every activation, so
 *     detail belongs in references/ that a route opens only when needed
 *   - every relative markdown link resolves inside the folder
 *   - every Markdown file is reachable by relative links from SKILL.md
 *
 *   node tools/check-skills.mjs                      # validate skills/*
 *   node tools/check-skills.mjs --forbid-root-skill  # also fail when a root SKILL.md exists
 */
import { existsSync, readdirSync, readFileSync, statSync, realpathSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

export const TEXT_EXTENSIONS = new Set(['.md', '.json', '.yaml', '.yml', '.toml', '.txt']);
export const MAX_BYTES = 300_000;
export const MAX_SKILL_MD_BYTES = 10_240;
export const ROOT_SKILL_ERROR = 'root SKILL.md must not exist (installer would treat the whole repo as one skill)';

function walk(dir, errors, base = dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      errors.push(`symbolic link is not allowed: ${relative(base, file)}`);
      return [];
    }
    return entry.isDirectory() ? walk(file, errors, base) : [file];
  });
}

// Agent Skills field limits: https://agentskills.io/specification#frontmatter-required
// The spec's reference validator normalizes names with NFKC and accepts Unicode alphanumerics.
const NAME_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;
const DESCRIPTION_LIMIT = 1024;

function inspectSkill(dir, { version }) {
  const errors = [];
  const folder = basename(dir);
  const skillPath = join(dir, 'SKILL.md');
  if (!existsSync(skillPath)) return { errors: ['SKILL.md is missing'] };

  const source = readFileSync(skillPath, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u)?.[1];
  let fields;
  try {
    fields = parse(source ?? '', { schema: 'failsafe' });
  } catch (error) {
    return { errors: [`invalid YAML frontmatter: ${error.message}`] };
  }
  const name = typeof fields?.name === 'string' ? fields.name.normalize('NFKC') : '';
  if ([...name].length > 64 || name !== name.toLowerCase() || !NAME_PATTERN.test(name)) {
    errors.push('frontmatter name must be 1–64 lowercase alphanumeric characters with optional single hyphens between groups');
  }
  if (name !== folder.normalize('NFKC')) errors.push(`frontmatter name ${JSON.stringify(name)} must match folder ${folder}`);
  const description = fields?.description;
  const descriptionLength = typeof description === 'string' ? [...description].length : 0;
  if (!descriptionLength || !description.trim() || descriptionLength > DESCRIPTION_LIMIT) {
    errors.push(`frontmatter description must be non-empty and at most ${DESCRIPTION_LIMIT} characters (found ${descriptionLength})`);
  }
  const found = fields?.metadata?.version;
  if (found !== version) errors.push(`frontmatter metadata.version ${JSON.stringify(found)} must match package.json ${version}`);
  if (fields && Object.hasOwn(fields, 'license')) errors.push('remove the license: frontmatter key (ClawHub assigns MIT-0; the repository LICENSE governs)');
  const entryBytes = statSync(skillPath).size;
  if (entryBytes > MAX_SKILL_MD_BYTES) errors.push(`SKILL.md is ${entryBytes} bytes; limit is ${MAX_SKILL_MD_BYTES} (move detail into references/)`);

  const files = walk(dir, errors);
  let bytes = 0;
  for (const file of files) {
    bytes += statSync(file).size;
    if (!TEXT_EXTENSIONS.has(extname(file).toLowerCase()) && basename(file) !== '.clawhubignore') {
      errors.push(`non-text file: ${relative(dir, file)}`);
    }
  }
  if (bytes > MAX_BYTES) errors.push(`folder is ${bytes} bytes; limit is ${MAX_BYTES} bytes`);

  const folderRoot = resolve(dir);
  const markdownLinks = new Map();
  for (const file of files.filter((f) => extname(f).toLowerCase() === '.md')) {
    const links = [];
    markdownLinks.set(resolve(file), links);
    for (const match of readFileSync(file, 'utf8').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/gu)) {
      const target = match[1].split('#')[0];
      if (!target || /^(?:https?:|mailto:)/u.test(target)) continue;
      const resolved = resolve(dirname(file), target);
      if (!(resolved === folderRoot || resolved.startsWith(`${folderRoot}/`))) {
        errors.push(`link leaves the skill folder: ${target} (in ${relative(dir, file)})`);
      } else if (!existsSync(resolved)) {
        errors.push(`missing local reference: ${target} (in ${relative(dir, file)})`);
      } else if (!isAbsolute(target) && extname(resolved).toLowerCase() === '.md') {
        links.push(resolved);
      }
    }
  }
  const reachable = new Set([resolve(skillPath)]);
  // Set iteration visits newly added links once, including in cyclic graphs.
  for (const file of reachable) {
    for (const target of markdownLinks.get(file) ?? []) reachable.add(target);
  }
  for (const file of markdownLinks.keys()) {
    if (!reachable.has(file)) errors.push(`unreachable from SKILL.md: ${relative(dir, file)}`);
  }
  return { errors, descriptionLength, fileCount: files.length, bytes };
}

export function validateSkillDir(dir, options) {
  return inspectSkill(dir, options).errors;
}

/**
 * @param {string} root repository root
 * @param {{version: string, forbidRootSkill?: boolean}} options
 */
export function validateCollection(root, { version, forbidRootSkill = false }) {
  const errors = [];
  const skills = [];
  const passed = [];
  if (forbidRootSkill && existsSync(join(root, 'SKILL.md'))) errors.push(ROOT_SKILL_ERROR);
  const skillsDir = join(root, 'skills');
  const entries = existsSync(skillsDir) ? readdirSync(skillsDir, { withFileTypes: true }) : [];
  for (const entry of entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    skills.push(entry.name);
    const report = inspectSkill(join(skillsDir, entry.name), { version });
    for (const error of report.errors) errors.push(`${entry.name}: ${error}`);
    if (!report.errors.length) passed.push({ name: entry.name, ...report });
  }
  return { skills, passed, errors };
}

function main(argv) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const { passed, errors } = validateCollection(root, { version, forbidRootSkill: argv.includes('--forbid-root-skill') });
  for (const { name, fileCount, bytes, descriptionLength } of passed) {
    console.log(`PASS ${name}: ${fileCount} text files, ${(bytes / 1024).toFixed(1)} KiB, version ${version}, description ${descriptionLength}/${DESCRIPTION_LIMIT} chars`);
  }
  if (errors.length) {
    console.error(`FAIL skills\n- ${errors.join('\n- ')}`);
    return 1;
  }
  return 0;
}

/** True when invoked directly or through a bin symlink. */
function isMain() {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  process.exit(main(process.argv.slice(2)));
}
