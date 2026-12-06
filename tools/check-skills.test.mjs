import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateSkillDir, validateCollection } from './check-skills.mjs';

const fm = (name, version = '3.0.0') => `---\nname: ${name}\ndescription: Does a thing.\nmetadata:\n  version: ${version}\n---\n\n# ${name}\n\nSee [ref](references/a.md).\n`;

function skill(root, name, { version, extra } = {}) {
  const dir = join(root, 'skills', name);
  mkdirSync(join(dir, 'references'), { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), fm(name, version));
  writeFileSync(join(dir, 'references', 'a.md'), '# a\n');
  for (const [file, body] of Object.entries(extra ?? {})) writeFileSync(join(dir, file), body);
  return dir;
}

test('a text-only, self-contained skill with matching name and version is valid', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  assert.deepEqual(validateSkillDir(skill(root, 'good'), { version: '3.0.0' }), []);
});

test('follows Markdown links transitively and rejects a disconnected cycle', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-links-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = skill(root, 'graph', { extra: {
    'references/a.md': '[next](b.md#details)',
    'references/b.md': '[back](../SKILL.md)',
    'references/c.md': '[peer](d.md)',
    'references/d.md': '[peer](c.md)',
  } });
  assert.deepEqual(validateSkillDir(dir, { version: '3.0.0' }).sort(), [
    'unreachable from SKILL.md: references/c.md',
    'unreachable from SKILL.md: references/d.md',
  ]);
});

test('rejects non-text files but allows .clawhubignore', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  const dir = skill(root, 'bin', { extra: { '.clawhubignore': '*.log\n', '.DS_Store': 'x' } });
  const errors = validateSkillDir(dir, { version: '3.0.0' });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /\.DS_Store/);
});

test('reports version mismatch, name mismatch and a broken link', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  const dir = skill(root, 'other', { version: '2.9.9' });
  writeFileSync(join(dir, 'SKILL.md'), fm('wrong-name', '2.9.9') + '[missing](references/missing.md)');
  const errors = validateSkillDir(dir, { version: '3.0.0' });
  assert.equal(errors.length, 3, errors.join('\n'));
});

test('rejects a license key and an oversized folder', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  const dir = skill(root, 'heavy', { extra: { 'big.txt': 'x'.repeat(300_001) } });
  writeFileSync(join(dir, 'SKILL.md'), fm('heavy').replace('metadata:', 'license: MIT\nmetadata:'));
  const errors = validateSkillDir(dir, { version: '3.0.0' });
  assert.equal(errors.length, 2, errors.join('\n'));
  assert.ok(errors.some((e) => /license/.test(e)));
  assert.ok(errors.some((e) => /300,?000|bytes/.test(e)));
});

test('rejects a SKILL.md over the entry-file budget', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  const dir = skill(root, 'wordy');
  writeFileSync(join(dir, 'SKILL.md'), fm('wordy') + 'x'.repeat(10_240));
  const errors = validateSkillDir(dir, { version: '3.0.0' });
  assert.equal(errors.length, 1, errors.join('\n'));
  assert.match(errors[0], /SKILL\.md is \d+ bytes; limit is 10240/);
});

test('collection fails when a root SKILL.md exists and the flag is set', () => {
  const root = mkdtempSync(join(tmpdir(), 'skills-'));
  skill(root, 'good');
  writeFileSync(join(root, 'SKILL.md'), fm('good'));
  assert.equal(validateCollection(root, { version: '3.0.0' }).errors.length, 0);
  const flagged = validateCollection(root, { version: '3.0.0', forbidRootSkill: true });
  assert.match(flagged.errors[0], /root SKILL\.md/);
  assert.deepEqual(flagged.skills, ['good']);
});

for (const decoy of ['version: 3.0.0', 'other:\n  version: 3.0.0', 'metadata:\n  other:\n    version: 3.0.0']) {
  test(`rejects a version outside metadata.version: ${JSON.stringify(decoy)}`, (t) => {
    const root = mkdtempSync(join(tmpdir(), 'skills-decoy-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const dir = skill(root, 'decoy');
    writeFileSync(join(dir, 'SKILL.md'), fm('decoy').replace('metadata:\n  version: 3.0.0', decoy));
    assert.ok(validateSkillDir(dir, { version: '3.0.0' }).some((error) => error.includes('metadata.version')));
  });
}

test('an unrelated earlier version does not override metadata.version', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-decoy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = skill(root, 'valid');
  writeFileSync(join(dir, 'SKILL.md'), fm('valid').replace('metadata:', 'other:\n  version: 0.0.0\nmetadata:'));
  assert.deepEqual(validateSkillDir(dir, { version: '3.0.0' }), []);
});

test('runs the skill checker through a bin symlink', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-bin-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const entry = join(root, 'check-skills');
  symlinkSync(fileURLToPath(new URL('./check-skills.mjs', import.meta.url)), entry);
  const result = spawnSync(process.execPath, [entry, '--forbid-root-skill'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  for (const line of result.stdout.trim().split('\n')) assert.match(line, /^PASS .*description [1-9]\d*\/1024 chars/);
});

test('name follows the skill identifier grammar and 64-character limit', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-spec-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of ['a', 'a1-b2', '設計-2', '𐐨'.repeat(63) + 'a', 'a'.repeat(64)]) {
    assert.deepEqual(validateSkillDir(skill(root, name), { version: '3.0.0' }), []);
  }
  for (const name of ['A1', 'a_b', '-a', 'b-', 'a--b', 'a'.repeat(65)]) {
    assert.match(validateSkillDir(skill(root, name), { version: '3.0.0' }).join(' '), /frontmatter name/, name);
  }
});

test('description checks the decoded YAML string in Unicode characters', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'skills-spec-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = skill(root, 'desc');
  const validate = (value) => {
    writeFileSync(join(dir, 'SKILL.md'), fm('desc').replace('Does a thing.', value));
    return validateSkillDir(dir, { version: '3.0.0' });
  };
  assert.deepEqual(validate('"🚀' + 'a'.repeat(1023) + '" # comment'), []);
  assert.deepEqual(validate('>-\n  First line\n  second line'), []);
  for (const value of ['', '"   "', '# only a comment', 'a'.repeat(1025), '>-\n  ' + 'a'.repeat(1025)]) {
    assert.match(validate(value).join(' '), /frontmatter description/);
  }
});
