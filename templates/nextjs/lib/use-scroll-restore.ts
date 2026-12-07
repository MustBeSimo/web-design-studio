'use client';

import { useEffect } from 'react';

/**
 * A reload or a back/forward load restores the reader's scroll position before
 * pins, split text and media add height above it, so the page lands short of where
 * the reader was. Take restoration over: remember the position when the page is
 * hidden, and on a reload or back/forward load re-apply it whenever the page height
 * changes, until the reader scrolls, taps or presses a key, or four seconds pass.
 *
 * A page restored from the back/forward cache keeps its exact state and never runs
 * this; without JavaScript the browser restores natively.
 */
export function useScrollRestore() {
  useEffect(() => {
    const key = `scroll-restore:${window.location.pathname}`;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const save = () => {
      try {
        window.sessionStorage.setItem(key, String(Math.round(window.scrollY)));
      } catch {
        // Storage can be unavailable (private mode, blocked site data): nothing to restore then.
      }
    };
    window.addEventListener('pagehide', save);

    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    let saved: number | null = null;
    if (navigation && (navigation.type === 'reload' || navigation.type === 'back_forward')) {
      try {
        const value = window.sessionStorage.getItem(key);
        if (value !== null && Number.isFinite(Number(value))) saved = Number(value);
      } catch {
        saved = null;
      }
    }

    let stopped = saved === null;
    const observer = new ResizeObserver(() => land());
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of inputs) window.removeEventListener(type, stop);
    };
    const land = () => {
      if (stopped || saved === null) return;
      if (Math.abs(window.scrollY - saved) > 1) window.scrollTo({ top: saved, behavior: 'instant' });
    };
    const timer = window.setTimeout(stop, 4000);
    if (!stopped) {
      for (const type of inputs) window.addEventListener(type, stop, { passive: true });
      observer.observe(document.body);
      land();
    }

    return () => {
      stop();
      save();
      window.removeEventListener('pagehide', save);
      window.history.scrollRestoration = previous;
    };
  }, []);
}
