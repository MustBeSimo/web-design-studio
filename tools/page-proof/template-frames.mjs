// Run against the served Next.js template. Pass --wide to include mobile and both v3 studies.
// Sample story headings and body copy. Navigation, controls and decorative labels do not count.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

function readableChapters(selector) {
  const navBottom = document.querySelector('[data-editions] nav')?.getBoundingClientRect().bottom ?? 0;
  return [...document.querySelectorAll('main section')].filter(section => {
    return [...section.querySelectorAll(selector)].some(el => {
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
          if (y < navBottom || !node.parentElement.checkVisibility({ visibilityProperty: true })) continue;
          let clipped = false;
          for (let p = node.parentElement; p; p = p.parentElement) {
            const style = getComputedStyle(p);
            const box = p.getBoundingClientRect();
            if ((style.overflowX !== 'visible' && (x < box.left || x >= box.right)) ||
                (style.overflowY !== 'visible' && (y < box.top || y >= box.bottom))) {
              clipped = true;
              break;
            }
          }
          if (!clipped) return true;
        }
      }
      return false;
    });
  }).map(section => section.id || section.className);
}

const homeCopy = ':is(.editions-text, .editions-chapter-copy) :is(h1, h2, p:last-of-type)';
const studyCopy = 'h1, h2, h3, p:not(.v3-eyebrow)';
const wide = process.argv.includes('--wide');
const failures = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
try {
  for (const route of (wide ? ['/', '/effects-lab', '/v3-flagship'] : ['/'])) {
    for (const mobile of (wide ? [false, true] : [false])) {
      const home = route === '/';
      const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
      const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile });
      await page.goto(new URL(route, process.argv[2]).href);
      if (home) {
        const ready = mobile ? '#horizon .editions-chapter-copy' : '#horizon .pin-spacer';
        await page.locator(ready).waitFor({ state: 'attached' });
      }
      await page.evaluate(() => document.fonts.ready);
      const blanks = [];
      for (let percent = 0; percent <= 100; percent += 5) {
        const target = await page.evaluate(p => {
          const y = Math.round((document.documentElement.scrollHeight - innerHeight) * p / 100);
          window.scrollTo({ top: y, behavior: 'instant' });
          return y;
        }, percent);
        await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, target);
        await page.waitForTimeout(home && !mobile ? 250 : 1200);
        const chapters = await page.evaluate(readableChapters, home ? homeCopy : studyCopy);
        console.log(`${route} ${viewport.width}px ${percent}%: ${chapters.join(', ') || 'no readable story copy'}`);
        if (!chapters.length) blanks.push(percent);
      }
      // Desktop home retains its original every-stop gate. On the wider sweep
      // allow an isolated image beat, but surface every consecutive gap.
      const gaps = home && !mobile ? blanks : blanks.filter(p => blanks.includes(p - 5) || blanks.includes(p + 5));
      if (gaps.length) failures.push(`${route} ${viewport.width}px: ${gaps.join(', ')}%`);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(failures, [], 'scroll samples without readable story copy');
