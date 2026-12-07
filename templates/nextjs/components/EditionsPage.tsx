'use client';

import React from 'react';
import { ScrollBackgroundMorph } from 'choreo-3d';
import { editionChapters, editionThemes } from '@/lib/editions-manifest';
import { ChapterScene } from '@/components/ChapterScene';
import { useHashLanding } from '@/lib/use-hash-landing';
import { useScrollRestore } from '@/lib/use-scroll-restore';

/**
 * Editions release page orchestrator.
 *
 * Each chapter is a self-contained <ChapterScene> with 7 parallax layers,
 * a perspective camera, word-stagger title reveal, and a mobile fallback.
 * This file stays small on purpose — extend chapters in `editions-manifest.ts`.
 */
// Without JavaScript the scroll layers keep their server-rendered pre-entrance state
// (inline opacity:0 and offset transforms), so every chapter would stay invisible, and
// a long title or summary would be clipped by the one-viewport chapter box. This style
// applies only when scripts are off: it shows the settled composition and lets the text
// layer size its chapter in normal flow, so nothing is cut off.
const NO_SCRIPT_CSS =
  '<style>[data-editions] [style*="opacity:0"]{opacity:1!important}' +
  '[data-editions] [style*="transform"]{transform:none!important}' +
  '[data-editions] .editions-clip{height:auto!important;min-height:100vh;overflow:visible!important}' +
  '[data-editions] .editions-clip>:has(>.editions-text){position:relative!important;inset:auto!important}' +
  '[data-editions] .editions-text{height:auto!important;min-height:100vh;padding-bottom:4rem}' +
  // Narrow screens get the desktop markup without scripts, so display titles scale with the viewport.
  '@media (max-width:480px){[data-editions] .editions-text :is(h1,h2){font-size:11vw!important;overflow-wrap:anywhere}}</style>';

const CHAPTER_IDS = editionChapters.map((chapter) => chapter.id);

export function EditionsPage() {
  const [activeId, setActiveId] = React.useState(editionChapters[0]?.id ?? null);
  // The rail marks a chapter current only once the observer reports a visible chapter:
  // without JavaScript, or on a deep link before the first report, none should claim it.
  const [observing, setObserving] = React.useState(false);

  React.useEffect(() => {
    const nodes = editionChapters
      .map((chapter) => document.getElementById(chapter.id))
      .filter(Boolean) as HTMLElement[];

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) {
          setActiveId(visible.target.id);
          setObserving(true);
        }
      },
      { threshold: [0.25, 0.5, 0.75], rootMargin: '-10% 0px -10% 0px' },
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  useHashLanding(CHAPTER_IDS);
  useScrollRestore();

  return (
    <main
      data-editions=""
      className="relative min-h-screen overflow-x-hidden bg-[#0b0907] text-white selection:bg-white selection:text-black"
    >
      <noscript dangerouslySetInnerHTML={{ __html: NO_SCRIPT_CSS }} />
      <ScrollBackgroundMorph activeId={activeId} themes={editionThemes} />
      <TopNav />
      <ChapterIndex activeId={observing ? activeId : null} />

      {editionChapters.map((chapter, i) => (
        <ChapterScene key={chapter.id} chapter={chapter} eager={i === 0} primary={i === 0} />
      ))}
    </main>
  );
}

// ─── Persistent top nav with safe-area + 44px tap targets ─────────────────

function TopNav() {
  return (
    <nav
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-between bg-black/30 px-[max(env(safe-area-inset-left),1.25rem)] backdrop-blur-sm md:px-8"
      style={{ paddingTop: 'max(env(safe-area-inset-top), 0.75rem)', paddingBottom: '0.75rem' }}
    >
      <a
        href="#prologue"
        className="grid h-11 min-w-[44px] place-items-center font-mono text-xs uppercase tracking-[0.22em] text-white"
      >
        Editions Demo
      </a>
      <div className="hidden items-center gap-2 md:flex">
        {editionChapters.slice(1, 5).map((chapter) => (
          <a
            key={chapter.id}
            href={`#${chapter.id}`}
            className="grid h-11 min-w-[44px] place-items-center px-3 text-xs uppercase tracking-[0.18em] text-white/75 hover:text-white"
          >
            {chapter.eyebrow}
          </a>
        ))}
        <a
          href="#prologue"
          className="ml-2 grid h-11 min-w-[88px] place-items-center rounded-full bg-white px-5 text-xs font-semibold uppercase tracking-[0.16em] text-black"
        >
          Start
        </a>
      </div>
    </nav>
  );
}

// ─── Persistent chapter index — hidden on mobile, hidden on iPad portrait ─

function ChapterIndex({ activeId }: { activeId: string | null }) {
  return (
    <aside
      aria-label="Chapter index"
      className="fixed bottom-6 left-5 z-50 hidden w-[var(--editions-rail-width)] text-white/70 lg:block"
      style={{
        paddingLeft: 'env(safe-area-inset-left)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.24em]">Chapters</p>
      <div className="space-y-1">
        {editionChapters.map((chapter) => {
          const isActive = activeId === chapter.id;
          return (
            <a
              key={chapter.id}
              href={`#${chapter.id}`}
              className="grid min-h-[36px] grid-cols-[2.25rem_1fr] items-baseline gap-2 font-mono text-[11px] uppercase tracking-[0.16em]"
              aria-current={isActive ? 'true' : undefined}
            >
              <span className={isActive ? 'text-white' : 'text-white/60'}>{chapter.roman}</span>
              <span className={isActive ? 'text-white' : 'text-white/60'}>{chapter.eyebrow}</span>
            </a>
          );
        })}
      </div>
    </aside>
  );
}
