'use client';

import { useHashLanding } from '@/lib/use-hash-landing';
import { useLenisSmoothScroll } from '@/lib/use-lenis';

export function SmoothScrollProvider({ children }: { children: React.ReactNode }) {
  useLenisSmoothScroll();
  useHashLanding();
  return <>{children}</>;
}
