'use client';

import { useEffect } from 'react';

// Restoration runs once per document: navigation.type describes the document's first
// load, so a later client-side remount must not replay it.
let restoredThisDocument = false;
let pendingRetire: number | undefined;

const storageWorks = () => {
  try {
    const probe = '__scroll_restore_probe__';
    window.sessionStorage.setItem(probe, '1');
    window.sessionStorage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
};

// One position per history entry, as the Navigation API names it: two visits to the
// same path, or a chapter link within it, keep their own places. Without it there is
// no safe key (a path would merge / and /#deploy), so the hook leaves restoration native.
const currentEntryId = () =>
  (window as Window & { navigation?: { currentEntry?: { key?: string } } }).navigation?.currentEntry?.key;
const entryKey = () => `scroll-restore:entry:${currentEntryId()}`;

/**
 * A reload or a back/forward load restores the reader's scroll position before
 * pins, split text and media add height above it, so the page lands short of where
 * the reader was. Take restoration over: remember the position when the page is
 * hidden, and on a reload or back/forward load re-apply it whenever the page height
 * changes, until the reader scrolls, taps or presses a key, the page is hidden, the
 * history entry or hash changes, or four seconds pass.
 *
 * A page restored from the back/forward cache keeps its exact state and never runs
 * this; without JavaScript, without the Navigation API, or when session storage is
 * unavailable, the browser restores natively.
 */
export function useScrollRestore() {
  useEffect(() => {
    window.clearTimeout(pendingRetire); // React's development double mount remounts at once
    if (!currentEntryId() || !storageWorks()) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';

    let saved: number | null = null;
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!restoredThisDocument && navigation && (navigation.type === 'reload' || navigation.type === 'back_forward')) {
      const value = window.sessionStorage.getItem(entryKey());
      if (value !== null && Number.isFinite(Number(value))) saved = Number(value);
    }

    let restoring = saved !== null;
    const observer = new ResizeObserver(() => land());
    const interrupts = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange', 'popstate'] as const;
    const stop = () => {
      if (!restoring) return;
      restoring = false;
      restoredThisDocument = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of interrupts) window.removeEventListener(type, stop);
    };
    const land = () => {
      if (!restoring || saved === null) return;
      if (Math.abs(window.scrollY - saved) > 1) window.scrollTo({ top: saved, behavior: 'instant' });
    };
    const write = ([key, y]: [string, number]) => {
      try {
        window.sessionStorage.setItem(key, String(y));
      } catch {
        // Storage failed after the probe: nothing to restore next time.
      }
    };
    // Each scroll captures its entry and position together, so a pair is always written
    // under the entry it belongs to: the entry can change while the page is open (a hash
    // link adds one), and after a client-side navigation the destination entry may
    // already be current. Writes are throttled to 250 ms; when the entry changes, the
    // previous entry's last pair is written at once. Nothing is saved mid-restore, when
    // the page may still be too short to reach the saved place.
    let pending: [string, number] | null = null;
    let throttle: number | undefined;
    const flush = () => {
      if (pending) write(pending);
      pending = null;
    };
    const onScroll = () => {
      if (restoring) return;
      const next: [string, number] = [entryKey(), Math.round(window.scrollY)];
      if (pending && pending[0] !== next[0]) flush();
      pending = next;
      if (throttle === undefined) throttle = window.setTimeout(() => { throttle = undefined; flush(); }, 250);
    };
    // Check the guard before stopping: a reload while the page still grows must keep
    // the original place, not the clamped one.
    const onPageHide = () => {
      const mid = restoring;
      stop();
      if (mid) return;
      flush();
      write([entryKey(), Math.round(window.scrollY)]);
    };
    // With restoration manual, the browser no longer restores same-page Back/Forward
    // (between chapter links): put the reader back at the destination entry's place.
    const onPopState = () => {
      stop();
      flush(); // the departing entry's last pair
      let value: string | null = null;
      try {
        value = window.sessionStorage.getItem(entryKey());
      } catch {
        value = null;
      }
      if (value !== null && Number.isFinite(Number(value))) window.scrollTo({ top: Number(value), behavior: 'instant' });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('popstate', onPopState);

    const timer = window.setTimeout(stop, 4000);
    if (restoring) {
      for (const type of interrupts) window.addEventListener(type, stop, { passive: true });
      observer.observe(document.body);
      land();
    } else {
      restoredThisDocument = true;
      // Seed the current entry, so Back to a place never scrolled (the top, say) still has
      // a position to return to.
      write([entryKey(), Math.round(window.scrollY)]);
    }

    return () => {
      if (restoring) {
        // Unmounted mid-restore: an immediate development remount resumes it; a real
        // unmount retires it for this document.
        observer.disconnect();
        window.clearTimeout(timer);
        for (const type of interrupts) window.removeEventListener(type, stop);
        restoring = false;
        pendingRetire = window.setTimeout(() => { restoredThisDocument = true; }, 0);
      }
      window.clearTimeout(throttle);
      flush(); // the last captured pair, under the entry it was captured in
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('popstate', onPopState);
      window.history.scrollRestoration = previous;
    };
  }, []);
}
