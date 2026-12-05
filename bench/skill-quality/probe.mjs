// Usage: CHROME_PATH=/path/to/chrome node probe.mjs /path/to/blinded-review
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = path.resolve(process.argv[2]);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const item of await fs.readdir(root)) {
    const directory = path.join(root, item);
    const html = path.join(directory, 'index.html');
    if (!(await fs.stat(html).catch(() => null))?.isFile()) continue;
    const evidence = [];
    for (const [name, width, reducedMotion, javaScriptEnabled] of [
      ['desktop', 1440, 'no-preference', true],
      ['mobile', 390, 'no-preference', true],
      ['reduced', 390, 'reduce', true],
      ['static', 390, 'reduce', false],
    ]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion, javaScriptEnabled });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route(/^https?:/, route => route.abort());
      await page.goto(pathToFileURL(html).href);
      const frames = [];
      for (const [i, progress] of [0, 0.5, 1, 0].entries()) {
        await page.evaluate(p => window.scrollTo({top: p * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant'}), progress);
        await page.waitForTimeout(300);
        const shot = name + '-' + i + '.png';
        await page.screenshot({ path: path.join(directory, shot) });
        frames.push({ shot, scrollY: await page.evaluate(() => scrollY) });
      }
      const anchors = await page.locator('a[href^="#"]').evaluateAll(links => links.map(a => ({
        text: a.innerText, href: a.hash, target: document.getElementById(a.hash.slice(1))?.innerText ?? null,
      })));
      const actions = [];
      const links = page.locator('a[href^="#"]');
      for (let i = 0; i < await links.count(); i++) {
        const link = links.nth(i);
        if (!await link.isVisible()) continue;
        await link.focus();
        const expectedHash = await link.evaluate(a => a.hash);
        await page.keyboard.press('Enter');
        // Native smooth scrolling may take longer than one sampling interval.
        await page.waitForFunction(hash => {
          const rect = document.getElementById(hash.slice(1))?.getBoundingClientRect();
          return location.hash === hash && rect && rect.height > 0 &&
            rect.top < innerHeight && rect.bottom > 0;
        }, expectedHash, { timeout: 3000 }).catch(error => {
          if (error.name !== 'TimeoutError') throw error;
        });
        const state = await page.evaluate(hash => {
          const target = document.getElementById(hash.slice(1));
          const rect = target?.getBoundingClientRect();
          return { actualHash: location.hash, reached: Boolean(rect && rect.height > 0 &&
            rect.top < innerHeight && rect.bottom > 0), targetText: target?.innerText ?? null };
        }, expectedHash);
        actions.push({ expectedHash, ...state });
      }
      evidence.push({ name, frames, errors, anchors, actions, visibleText: await page.locator('body').innerText(),
        overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
      await page.close();
    }
    await fs.writeFile(path.join(directory, 'browser.json'), JSON.stringify(evidence, null, 2));
  }
} finally {
  await browser.close();
}
