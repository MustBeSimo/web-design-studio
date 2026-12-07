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

// One position per history entry where the Navigation API names it (two visits to the
// same path keep their own places); otherwise one per path.
const entryKey = () => {
  const nav = (window as Window & { navigation?: { currentEntry?: { key?: string } } }).navigation;
  const id = nav?.currentEntry?.key;
  return id ? `scroll-restore:entry:${id}` : `scroll-restore:path:${window.location.pathname}`;
};

/**
 * A reload or a back/forward load restores the reader's scroll position before
 * pins, split text and media add height above it, so the page lands short of where
 * the reader was. Take restoration over: remember the position when the page is
 * hidden, and on a reload or back/forward load re-apply it whenever the page height
 * changes, until the reader scrolls, taps or presses a key, the page is hidden, the
 * history entry or hash changes, or four seconds pass.
 *
 * A page restored from the back/forward cache keeps its exact state and never runs
 * this; without JavaScript, or when session storage is unavailable, the browser
 * restores natively.
 */
export function useScrollRestore() {
  useEffect(() => {
    window.clearTimeout(pendingRetire); // React's development double mount remounts at once
    if (!storageWorks()) return;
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
    // Never save mid-restore: the page may still be too short to reach the saved place.
    const save = () => {
      if (restoring) return;
      try {
        // The entry can change while the page is open (a hash link adds one), so key the
        // position by the entry current at save time.
        window.sessionStorage.setItem(entryKey(), String(Math.round(window.scrollY)));
      } catch {
        // Storage failed after the probe: nothing to restore next time.
      }
    };
    const onPageHide = () => { stop(); save(); };
    window.addEventListener('pagehide', onPageHide);

    const timer = window.setTimeout(stop, 4000);
    if (restoring) {
      for (const type of interrupts) window.addEventListener(type, stop, { passive: true });
      observer.observe(document.body);
      land();
    } else {
      restoredThisDocument = true;
    }

    return () => {
      const wasRestoring = restoring;
      if (wasRestoring) {
        // Unmounted mid-restore: an immediate development remount resumes it; a real
        // unmount retires it for this document. Either way, do not save a clamped place.
        observer.disconnect();
        window.clearTimeout(timer);
        for (const type of interrupts) window.removeEventListener(type, stop);
        restoring = false;
        pendingRetire = window.setTimeout(() => { restoredThisDocument = true; }, 0);
      } else {
        save();
      }
      window.removeEventListener('pagehide', onPageHide);
      window.history.scrollRestoration = previous;
    };
  }, []);
}
