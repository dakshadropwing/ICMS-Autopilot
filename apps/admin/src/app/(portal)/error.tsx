'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('[portal] render error', error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
      <h2 className="text-lg font-bold text-[var(--text-primary)]">Something went wrong on this page.</h2>
      <p className="max-w-md text-sm text-[var(--text-muted)]">
        The error has been logged. You can try again or return to the home page.
      </p>
      <div className="flex gap-3">
        <button type="button" onClick={reset} className="btn-primary">
          Try again
        </button>
        <Link href="/" className="btn-outline">
          Go to home
        </Link>
      </div>
    </div>
  );
}
