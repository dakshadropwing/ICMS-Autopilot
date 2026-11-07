'use client';

import { useEffect } from 'react';
import { reportClientError } from '@uniex/api-client';

/** Last-resort boundary (errors in the root layout). It renders its own <html>/<body>, as Next requires. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    void reportClientError('render', error, process.env.NEXT_PUBLIC_RELEASE);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif' }}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center' }}>
          <div style={{ maxWidth: 420 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700 }}>Something went wrong</h2>
            <p style={{ fontSize: 14, color: '#6B7280' }}>The problem has been reported. Please try again.</p>
            {error.digest && <p style={{ fontSize: 12, color: '#9CA3AF' }}>Reference: {error.digest}</p>}
            <button type="button" onClick={() => retry()} style={{ padding: '10px 18px', borderRadius: 10, border: 'none', background: '#1F7A3D', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
