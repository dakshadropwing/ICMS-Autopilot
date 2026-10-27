'use client';

import { useEffect } from 'react';
import { reportClientError } from '@uniex/api-client';

/**
 * Error boundary for every route of this app: reports the (sanitized, rate-limited) error to the backend and offers a retry.
 * The reference below is Next's own digest of the error: it lets support find the matching server log without the user
 * seeing any technical detail.
 */
export default function AppError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    void reportClientError('render', error, process.env.NEXT_PUBLIC_RELEASE);
  }, [error]);

  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ maxWidth: 420, textAlign: 'center' }}>
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px' }}>Something went wrong</h2>
        <p style={{ fontSize: 14, margin: '0 0 16px', color: '#6B7280' }}>
          The problem has been reported. Please try again; if it keeps happening, contact support.
        </p>
        {error.digest && <p style={{ fontSize: 12, margin: '0 0 16px', color: '#9CA3AF' }}>Reference: {error.digest}</p>}
        <button
          type="button"
          onClick={() => retry()}
          style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: '#1F7A3D', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
        >
          Try again
        </button>
      </div>
    </div>
  );
}
