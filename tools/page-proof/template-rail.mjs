// The rail stays fixed while each title travels vertically. Disjoint horizontal
// bounds guarantee clearance at every scroll position, including between chapters.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
});
try {
  for (const width of [1280, 1440, 1920]) {
    for (const profile of ['desktop', 'no-js', 'reduced-motion']) {
      const page = await browser.newPage({
        viewport: { width, height: 900 }, javaScriptEnabled: profile !== 'no-js',
        reducedMotion: profile === 'reduced-motion' ? 'reduce' : 'no-preference',
      });
      await page.goto(process.argv[2]);
      if (profile === 'reduced-motion') {
        await page.locator('#prologue > .editions-chapter-copy').waitFor({ state: 'attached' });
      }
      await page.evaluate(() => document.fonts.ready);
      const rail = page.getByRole('complementary', { name: 'Chapter index' });
      const box = await rail.boundingBox();
      assert.ok(box && box.width > 0, 'desktop chapter rail must be visible');
      const ids = await rail.getByRole('link').evaluateAll(links => links.map(link => link.hash));
      assert.ok(ids.length > 0, 'chapter rail must link to headings');
      for (const id of ids) {
        const title = page.locator(id).locator('h1, h2');
        const left = await title.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect().left;
        });
        assert.ok(left >= box.x + box.width,
          `${width}px ${profile} ${id}: headline at ${left}, rail ends at ${box.x + box.width}`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
