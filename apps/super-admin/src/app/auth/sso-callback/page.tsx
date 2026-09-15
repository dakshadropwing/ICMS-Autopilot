'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';

/**
 * Landing point for Google OAuth2 (see backend/app/api/auth_google.py).
 * The backend redirects here with the JWT in the URL *fragment* (never sent
 * to a server, never logged): /auth/sso-callback#token=<jwt>&tenant_id=<id>
 */
export default function SSOCallbackPage() {
  const { applyToken } = useAuth();
  const router = useRouter();
  const [error, setError] = useState('');
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const hash = window.location.hash.replace(/^#/, '');
    const params = new URLSearchParams(hash);
    const token = params.get('token');

    if (!token) {
      setError('Sign-in did not complete — no token was returned. Please try again.');
      return;
    }

    applyToken(token)
      .then(() => {
        window.history.replaceState(null, '', '/auth/sso-callback');
        router.replace('/');
      })
      .catch(() => setError('Could not complete sign-in. Please try again.'));
  }, [applyToken, router]);

  if (error) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div style={{ maxWidth: 360, textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#dc2626', marginBottom: 8 }}>Sign-in error</div>
          <div style={{ fontSize: 13, color: 'var(--text-3, #6b7280)', marginBottom: 20 }}>{error}</div>
          <a href="/login" style={{ fontSize: 13, color: 'var(--accent, #2563eb)', fontWeight: 600 }}>← Back to login</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{
          width: 32, height: 32, border: '3px solid var(--accent, #2563eb)', borderTopColor: 'transparent',
          borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 12px',
        }} />
        <div style={{ fontSize: 13, color: 'var(--text-3, #6b7280)' }}>Completing sign-in…</div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </div>
  );
}
