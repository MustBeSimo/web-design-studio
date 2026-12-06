import fs from 'node:fs/promises';
import path from 'node:path';

// Serialized into the page. Inspect painted text ranges, including copy split
// across inline elements. Controls, persistent navigation and figure labels
// alone do not establish a readable chapter.
export function storyCopy() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const el = node.parentElement;
    if (!el || !/\p{L}/u.test(node.textContent) ||
        el.closest('script,style,noscript,template,nav,[role=navigation],button,select,svg,figcaption,.figcap')) continue;
    const heading = el.closest('h1,h2,h3,h4,[role=heading]');
    const text = (heading || el).textContent.trim();
    if (text.length < 4 || (!heading && /^(scroll|swipe|drag|menu|next|previous)\b/i.test(text))) continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter(r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.height >= 8);
    if (!rects.length || !el.checkVisibility({ visibilityProperty: true })) continue;
    let opacity = 1;
    let left = 0, right = innerWidth, top = 0, bottom = innerHeight;
    for (let p = el; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      opacity *= Number(style.opacity);
      if (style.position === 'fixed' && (p.matches('a,aside') ||
          (p.matches('header,[role=banner]') && p.getBoundingClientRect().height < innerHeight / 4))) {
        opacity = 0;
        break;
      }
      const box = p.getBoundingClientRect();
      if (style.overflowX !== 'visible') { left = Math.max(left,box.left); right = Math.min(right,box.right); }
      if (style.overflowY !== 'visible') { top = Math.max(top,box.top); bottom = Math.min(bottom,box.bottom); }
    }
    if (opacity < 0.45) continue;
    if (rects.some(r => Math.min(r.bottom,bottom)-Math.max(r.top,top) >= r.height * 0.6 &&
        Math.min(r.right,right)-Math.max(r.left,left) >= Math.min(16,r.width))) return text.slice(0,100);
  }
  return null;
}

export function blankRuns(samples) {
  const runs = [];
  let run = [];
  for (const sample of samples) {
    if (sample.shot && !sample.copy) run.push(sample.percent);
    else { if (run.length >= 2) runs.push(run); run = []; }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

export async function sweep(page, out) {
  const samples = [];
  for (let percent = 0; percent <= 100; percent += 5) {
    const scrollable = await page.evaluate(p => {
      const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      window.scrollTo({top: max * p / 100, behavior: 'instant'});
      return max > 0;
    }, percent);
    const deadline = Date.now() + 3000;
    let previous, copy, settled = false;
    do {
      await page.waitForTimeout(150);
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      let frame;
      try {
        frame = await page.screenshot({type:'jpeg', quality:75, timeout:remaining});
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        break;
      }
      copy = await page.evaluate(storyCopy);
      settled = Boolean(previous?.equals(frame));
      previous = frame;
      // Two identical blank frames can precede a delayed title entrance. Give
      // an apparently empty stop its entire reveal window before judging it.
    } while (Date.now() < deadline && !(settled && copy));
    // Keep the last successfully sampled frame and its own observation. A
    // screenshot timeout must not add another 30s or manufacture a blank run.
    let shot = null;
    if (previous) {
      shot = path.join(out, `sweep-${String(percent).padStart(3, '0')}.jpg`);
      await fs.writeFile(shot, previous);
    }
    samples.push({percent, copy: copy ?? null, settled, shot});
    if (!scrollable) break;
  }
  return samples;
}
