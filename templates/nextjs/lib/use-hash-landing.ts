'use client';

import { useEffect } from 'react';

/**
 * A page opened at #chapter is scrolled there by the browser before pins, split
 * text and media add height above the target, so it lands on an earlier chapter.
 * Re-land on the target whenever the page height changes, until the reader
 * scrolls, taps or presses a key, or four seconds pass.
 */
export function useHashLanding() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;

    let stopped = false;
    const land = () => {
      if (stopped) return;
      const target = document.getElementById(id);
      if (!target) return;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const top = Math.round(target.getBoundingClientRect().top + window.scrollY - margin);
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: 'instant' });
    };

    const observer = new ResizeObserver(land);
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of inputs) window.removeEventListener(type, stop);
    };
    const timer = window.setTimeout(stop, 4000);

    for (const type of inputs) window.addEventListener(type, stop, { passive: true });
    observer.observe(document.body);
    land();
    return stop;
  }, []);
}
