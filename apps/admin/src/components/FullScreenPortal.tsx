'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Portals `position: fixed` overlay content straight to document.body.
 *
 * Rendering a `fixed inset-0` element inline inside (portal)/layout.tsx's
 * tree doesn't actually cover the viewport: <main> carries the `animate-in`
 * entrance-animation class, whose transform (even once settled) creates a
 * new containing block for `position: fixed` descendants per the CSS spec —
 * so `inset-0` resolves against <main>'s own (tall, scrollable) box instead
 * of the true viewport. Escaping to document.body sidesteps that entirely,
 * the same way the existing (portal)/components/PortalModal.tsx does.
 */
export default function FullScreenPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
