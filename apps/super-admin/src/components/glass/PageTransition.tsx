'use client';
import React, { useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useIsGlass } from './useTheme';

/**
 * Wraps {children} of the portal. In the Glass theme it replays a blur-fade entry
 * (and the card stagger inside it) whenever the pathname changes. Only the page
 * content is animated; the shell and wallpaper sit outside this wrapper.
 * Children are never remounted by this component, so Light/Dark behave as before.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const glass = useIsGlass();
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove('glass-page-in');
    if (!glass) return;
    void el.offsetWidth; // restart the CSS animation
    el.classList.add('glass-page-in');
  }, [pathname, glass]);
  return <div ref={ref}>{children}</div>;
}
