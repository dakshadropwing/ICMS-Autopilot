'use client';
import { useSyncExternalStore } from 'react';

export type ThemeName = 'light' | 'dark' | 'glass';
export const THEME_KEY = 'sa_theme';

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}
const read = () => document.documentElement.getAttribute('data-theme') ?? '';

/** Raw data-theme attribute of <html> ('' when unset or during SSR). Updates on change. */
export function useDataTheme(): string {
  return useSyncExternalStore(subscribe, read, () => '');
}

export function useIsGlass(): boolean {
  return useDataTheme() === 'glass';
}
