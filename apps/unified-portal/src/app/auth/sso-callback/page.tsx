'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Landing point for Google OAuth2 (see backend/app/api/auth_google.py).
 * By the time the browser arrives here the backend has already set the httpOnly session cookies; the URL carries
 * no credential (only `provider` and `tenant_id`). This page just loads the session and continues.
 */
export default function SSOCallbackPage() {
  const router = useRouter();
  const { applySession, user } = useAuth();
  const [error, setError] = useState('');
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    applySession().then((ok) => {
      if (!ok) setError('Could not complete sign-in. Please try again.');
    });
  }, [applySession]);

  useEffect(() => {
    if (user) {
      router.replace('/dashboard');
    }
  }, [user, router]);

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center',
    }}>
      {error ? (
        <>
          <AlertCircle size={28} style={{ color: '#dc2626' }} />
          <p style={{ maxWidth: 360, color: '#4b5563', fontSize: 14 }}>{error}</p>
          <a href="/login" style={{ color: '#2563eb', fontSize: 14, fontWeight: 600 }}>Back to sign in</a>
        </>
      ) : (
        <>
          <Loader2 size={28} className="animate-spin" style={{ color: '#2563eb' }} />
          <p style={{ color: '#6b7280', fontSize: 14 }}>Finishing sign-in…</p>
        </>
      )}
    </div>
  );
}
