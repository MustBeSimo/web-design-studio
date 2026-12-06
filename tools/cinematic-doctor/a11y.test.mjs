import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from './checks/a11y.mjs';
import { buildDoc } from './lib/doc.mjs';

const score = (snippet) => analyze(buildDoc(
  '<main>Article</main><style>:focus-visible{outline:solid}</style>' + snippet
)).score;

test('static content and incidental styling retain all accessibility points', () => {
  for (const snippet of [
    '', '<script>document.title = "Article"</script>',
    '<style>a{transition:color .2s, background-color .3s;transform:scale(1)} b{animation:none}</style>',
    '<style>/* transition:transform .2s */ @keyframes unused{to{opacity:0}}</style>',
    '<style>a{transition:200ms color ease}</style>',
    '<main>GSAP and requestAnimationFrame notes</main>',
  ]) assert.equal(score(snippet), 100, snippet);
});

test('motion evidence costs exactly 35 points without a reduced-motion path', () => {
  for (const snippet of [
    '<style>b{animation:fade 1s}</style>', '<style>b{animation-name:reveal}</style>',
    '<style>b{transition:color .2s, transform .3s}</style>',
    '<b style="transition: opacity 200ms"></b>', '<style>b{transition:all 1s}</style>',
    '<style>b{transition-property:opacity;transition-duration:.3s}</style>',
    '<script>addEventListener("scroll", update)</script>', '<script>requestAnimationFrame(draw)</script>',
    '<style>b{transition:200ms ease}</style>',
    '<script src="/vendor/motion.min.js"></script>',
    '<script>gsap.to(card,{x:20})</script>', '<script src="/vendor/gsap.min.js"></script>',
    '<script type="module">import { animate } from "motion"; animate(card, frames)</script>',
  ]) assert.equal(score(snippet), 65, snippet);
});

test('motion enabled only under no-preference satisfies the rule', () => {
  assert.equal(score('<style>@media (prefers-reduced-motion: no-preference){b{animation:fade 1s}}</style>'), 100);
});
