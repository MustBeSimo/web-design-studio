// Produce controlled browser observations for the audit rubric.
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
  for (const fixture of ['control', 'motion-leak', 'wheel-trap']) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await page.setContent(`<style>body{height:300vh} #wheel{position:fixed}</style>
      <main><h1>Press study</h1><div id="wheel">Registration mark</div></main>
      <script>
      const fixture = ${JSON.stringify(fixture)};
      if (fixture === 'wheel-trap') addEventListener('wheel', e => e.preventDefault(), {passive:false});
      if (fixture === 'motion-leak') addEventListener('scroll', () => {
        document.querySelector('#wheel').style.transform = 'translateX(' + Math.min(scrollY, 200) + 'px)';
      });
      </script>`);
    const measure = () => page.evaluate(() => ({
      scroll: scrollY, x: document.querySelector('#wheel').getBoundingClientRect().x,
    }));
    const start = await measure();
    await page.mouse.wheel(0, 400);
    // An independent keyboard check distinguishes cancellation of wheel input from a page that cannot scroll.
    if (fixture !== 'wheel-trap') await page.waitForFunction(() => scrollY >= 300);
    else await page.waitForTimeout(250);
    const wheel = await measure();
    await page.keyboard.press('End');
    await page.waitForFunction(() => scrollY >= document.documentElement.scrollHeight - innerHeight - 2);
    const keyboard = await measure();
    const wheelBlocked = wheel.scroll === start.scroll && keyboard.scroll > start.scroll;
    const reducedMotionLeak = Math.abs(keyboard.x - start.x) > 1;
    console.log(JSON.stringify({ fixture, start, wheel, keyboard, wheelBlocked, reducedMotionLeak }));
    if (wheelBlocked !== (fixture === 'wheel-trap') || reducedMotionLeak !== (fixture === 'motion-leak')) {
      throw new Error('Unexpected observation for ' + fixture);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
