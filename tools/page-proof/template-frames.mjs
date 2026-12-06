// Sample settled desktop scroll positions. Only the chapter title, summary and
// technical detail count as copy; the fixed index and decorative labels do not.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

function readableChapters() {
  return [...document.querySelectorAll('section[id]')].filter(section => {
    const copy = section.querySelectorAll('.editions-text :is(h1, h2), .editions-text p:last-of-type');
    return [...copy].some(el => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent.trim()) continue;
        let opacity = 1;
        for (let p = node.parentElement; p; p = p.parentElement) {
          opacity *= Number(getComputedStyle(p).opacity);
        }
        if (opacity < 0.5) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
          if (x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) continue;
          // Decorative layers can receive pointer hits even when transparent.
          const clip = el.closest('.editions-clip').getBoundingClientRect();
          const nav = document.querySelector('nav').getBoundingClientRect();
          if (x >= clip.left && x < clip.right && y >= Math.max(nav.bottom, clip.top) && y < clip.bottom &&
              node.parentElement.checkVisibility({ visibilityProperty: true })) return true;
        }
      }
      return false;
    });
  }).map(section => section.id);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(process.argv[2]);
  await page.locator('#horizon .pin-spacer').waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  const blanks = [];
  for (let percent = 0; percent <= 100; percent += 5) {
    const target = await page.evaluate(p => {
      const y = Math.round((document.documentElement.scrollHeight - innerHeight) * p / 100);
      window.scrollTo({ top: y, behavior: 'instant' });
      return y;
    }, percent);
    await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, target);
    await page.waitForTimeout(250);
    const chapters = await page.evaluate(readableChapters);
    console.log(`${percent}%: ${chapters.join(', ') || 'no readable chapter copy'}`);
    if (!chapters.length) blanks.push(percent);
  }
  assert.deepEqual(blanks, [], 'desktop scroll samples without readable chapter copy');
} finally {
  await browser.close();
}
