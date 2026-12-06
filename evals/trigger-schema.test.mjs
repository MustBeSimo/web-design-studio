import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTriggerCases, holdoutLeaks } from './trigger-schema.mjs';

const skills = ['cinematic-scroll', 'scroll-audit', 'launch-page-strategy'];
const valid = { skill: 'scroll-audit', query: 'why does my page feel stuck?', should_trigger: true, route: 'scroll-audit' };

test('accepts skill-specific labels, including the same query routed differently', () => {
  assert.deepEqual(validateTriggerCases([
    valid,
    { ...valid, skill: 'launch-page-strategy', should_trigger: false },
  ], skills), []);
});

test('rejects absent and unknown skill names instead of silently treating them as cinematic-scroll', () => {
  for (const skill of [undefined, '', 'unknown-skill', 42]) {
    assert.equal(validateTriggerCases([{ ...valid, skill }], skills).length, 1);
  }
});

test('rejects malformed cases and empty datasets', () => {
  for (const cases of [undefined, {}, [], [null], [{ ...valid, query: ' ' }], [{ ...valid, query: 7 }], [{ ...valid, should_trigger: 'false' }]]) {
    assert.ok(validateTriggerCases(cases, skills).length > 0);
  }
});

test('requires a collection route even when the isolated skill label is valid', () => {
  for (const route of [undefined, 'skip', null]) {
    assert.match(validateTriggerCases([{ ...valid, route }], skills)[0], /explicit route/);
  }
  assert.deepEqual(validateTriggerCases([{ ...valid, route: 'none' }], skills), []);
});

test('rejects a negative label whose collection route picks that same skill', () => {
  const errors = validateTriggerCases([{ ...valid, should_trigger: false, route: 'scroll-audit' }], skills);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /case 1 .*should not fire.*routes to it/);
});

test('rejects one query carrying two different collection routes', () => {
  const errors = validateTriggerCases([
    valid,
    { ...valid, skill: 'cinematic-scroll', query: 'Why does my page feel stuck?', should_trigger: false, route: 'none' },
  ], skills);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /case 2 .*route none.*case 1 .*scroll-audit/);
});

test('flags a holdout query that repeats development or an earlier holdout', () => {
  const dev = [{ query: 'Build a pinned hero' }];
  const holdouts = [
    { name: 'trigger-holdout.json', cases: [{ query: 'Add a carousel' }, { query: ' build a PINNED hero ' }] },
    { name: 'trigger-holdout-2.json', cases: [{ query: 'add a carousel' }, { query: 'Pull to refresh' }] },
  ];
  assert.deepEqual(holdoutLeaks(dev, holdouts), [
    'trigger-holdout.json repeats a development query: build a PINNED hero',
    'trigger-holdout-2.json repeats trigger-holdout.json: add a carousel',
  ]);
  assert.deepEqual(holdoutLeaks(dev, [holdouts[1]].map((h) => ({ ...h, cases: [h.cases[1]] }))), []);
});
