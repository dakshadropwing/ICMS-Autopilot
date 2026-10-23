'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui';

export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div style={{ padding: 24 }}>
      <ErrorState
        title="This page failed to load"
        message={error.message || undefined}
        onRetry={reset}
      />
    </div>
  );
}
