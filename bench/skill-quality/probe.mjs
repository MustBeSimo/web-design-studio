// Usage: CHROME_PATH=/path/to/chrome node probe.mjs /path/to/blinded-review
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

// Run inside the page so the wait and the recorded verdict use identical criteria.
function fragmentState({ href, returnsToTop }) {
  const hash = new URL(href, location.href).hash;
  let id = hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* Keep the literal fragment. */ }
  const target = document.getElementById(id) ?? document.getElementsByName(id)[0];
  const rect = target?.getBoundingClientRect();
  const atTop = returnsToTop || !id || (!target && id.toLowerCase() === 'top');
  const available = rect && rect.top < innerHeight &&
    (rect.height > 0 ? rect.bottom > 0 : rect.top >= 0 && target.getClientRects().length > 0);
  const reached = location.hash === hash && (atTop ? scrollY <= 1 : Boolean(available));
  return { actualHash: location.hash, reached, scrollY, targetTop: rect?.top ?? null,
    targetText: target?.innerText ?? null };
}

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
      ['no-js', 390, 'no-preference', false],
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
      // Inspect destinations and accessible link labels without following external URLs.
      const linkInventory = [];
      for (const link of await page.locator('a[href]').all()) {
        linkInventory.push({
          href: await link.getAttribute('href'),
          visibleText: await link.innerText(),
          accessibility: await link.ariaSnapshot(),
        });
      }
      const anchors = [];
      const actions = [];
      const links = page.locator('a[href^="#"]');
      for (let i = 0; i < await links.count(); i++) {
        const link = links.nth(i);
        const href = await link.getAttribute('href');
        const text = await link.innerText();
        const expectedHash = await link.evaluate(a => a.hash);
        const returnsToTop = /^(back|return) to (the )?top$/i.test(text.trim());
        const destination = { href, returnsToTop };
        const { targetText } = await page.evaluate(fragmentState, destination);
        anchors.push({ text, href: expectedHash, target: targetText });
        if (!await link.isVisible()) continue;
        // Programmatic focus can initiate its own smooth scroll from the previous
        // fragment. Position the link first, then focus without a competing scroll.
        await link.evaluate(a => {
          a.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          a.focus({ preventScroll: true });
        });
        await page.keyboard.press('Enter');
        // Poll the same state we record, allowing time for native smooth scrolling.
        const deadline = Date.now() + 3000;
        let state = await page.evaluate(fragmentState, destination);
        while (Date.now() < deadline) {
          const previous = state;
          await page.waitForTimeout(100);
          state = await page.evaluate(fragmentState, destination);
          if (previous.reached && state.reached && previous.scrollY === state.scrollY &&
              previous.targetTop === state.targetTop) break;
        }
        actions.push({ expectedHash, ...state });
      }
      evidence.push({ name, width, reducedMotion, javaScriptEnabled, frames, errors, anchors, actions, linkInventory, visibleText: await page.locator('body').innerText(),
        overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) });
      await page.close();
    }
    await fs.writeFile(path.join(directory, 'browser.json'), JSON.stringify(evidence, null, 2));
  }
} finally {
  await browser.close();
}
