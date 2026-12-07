'use client';

import { useEffect } from 'react';

// Set once a landing has run its course or its page has really unmounted, so a later
// remount in the same document (client-side navigation back) keeps the restored position.
let landedThisDocument = false;
let pendingRetire: number | undefined;

/**
 * A fresh load at #chapter is scrolled there by the browser before pins, split
 * text and media add height above the target, so it lands on an earlier chapter.
 * Re-land on the target whenever the page height changes, until the reader
 * scrolls, taps or presses a key, the hash changes, or four seconds pass.
 *
 * Only the given ids are handled: other anchors (a skip link to #main, say) keep
 * the browser's own scroll and focus behaviour. History and reload navigations
 * are left alone because the browser restores the reader's own position.
 */
export function useHashLanding(ids: readonly string[]) {
  useEffect(() => {
    window.clearTimeout(pendingRetire); // React's development double mount remounts at once
    if (landedThisDocument) return;
    // Only a fresh load of this route at this hash: history, reload, a hash followed
    // later in the page, or a client-side arrival from another route is not a deep link.
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (!navigation || navigation.type !== 'navigate') return;
    const loaded = new URL(navigation.name);
    const hash = window.location.hash;
    if (loaded.pathname !== window.location.pathname || loaded.hash !== hash) return;
    let id = '';
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return; // malformed escape such as #100%: leave it to the browser
    }
    if (!id || !ids.includes(id)) return;

    let stopped = false;
    const observer = new ResizeObserver(() => land());
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'hashchange', 'popstate'] as const;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer.disconnect();
      window.clearTimeout(timer);
      for (const type of inputs) window.removeEventListener(type, finish);
    };
    const finish = () => {
      landedThisDocument = true;
      stop();
    };
    const land = () => {
      if (stopped) return;
      if (window.location.hash !== hash) return finish();
      const target = document.getElementById(id);
      if (!target) return;
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const top = Math.round(target.getBoundingClientRect().top + window.scrollY - margin);
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: 'instant' });
    };
    const timer = window.setTimeout(finish, 4000);

    for (const type of inputs) window.addEventListener(type, finish, { passive: true });
    observer.observe(document.body);
    land();
    return () => {
      stop();
      // A real unmount retires the landing; an immediate development remount cancels this.
      pendingRetire = window.setTimeout(() => { landedThisDocument = true; }, 0);
    };
  }, [ids]);
}
