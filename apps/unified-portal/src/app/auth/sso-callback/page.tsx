'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, AlertCircle } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Landing point for Google OAuth2 (see backend/app/api/auth_google.py).
 * The backend redirects here with the JWT in the URL *fragment* (never sent
 * to a server, never logged) rather than a query param:
 *   /auth/sso-callback#token=<jwt>&tenant_id=<id>&provider=google
 */
export default function SSOCallbackPage() {
  const router = useRouter();
  const { applyToken, user } = useAuth();
  const [error, setError] = useState('');
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const hash = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
    const params = new URLSearchParams(hash);
    const token = params.get('token');

    if (!token) {
      setError('Sign-in did not complete — no token was returned. Please try again.');
      return;
    }

    applyToken(token)
      .then(() => {
        // Clear the token out of the URL/history before navigating away.
        window.history.replaceState(null, '', '/auth/sso-callback');
      })
      .catch(() => setError('Could not complete sign-in. Please try again.'));
  }, [applyToken]);

  useEffect(() => {
    if (user) {
      const role = user.role;
      if (role === 'pickup_executive' || role === 'driver') router.replace('/delivery');
      else if (role === 'admin' || role === 'operations' || role === 'finance' || role === 'crm') router.replace('/admin');
      else router.replace('/customer');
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
