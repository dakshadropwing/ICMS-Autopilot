'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';

export default function AdminLoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (['admin', 'superadmin', 'operations', 'finance', 'pickup_executive', 'crm'].includes(user.role)) {
      router.push('/');
    }
  }, [user, router]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      const profile = await authApi.me();
      if (['admin', 'superadmin', 'operations', 'finance', 'pickup_executive', 'crm'].includes(profile.role)) {
        router.push('/');
      } else {
        setError('This portal is restricted to authorised staff. Contact your administrator.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }, [form, login, router]);

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      background: '#f4f6f9',
      fontFamily: "'Inter', system-ui, sans-serif",
    }}>
      {/* Left panel — branding */}
      <div style={{
        flex: '0 0 420px',
        background: '#111827',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '3rem 3rem',
      }} className="login-left-panel">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', marginBottom: '3.5rem' }}>
            <div style={{
              width: 32,
              height: 32,
              background: '#1d4ed8',
              borderRadius: '2px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="square">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
              </svg>
            </div>
            <span style={{ color: '#f9fafb', fontWeight: 700, fontSize: '1rem', letterSpacing: '-0.02em' }}>UniEx</span>
          </div>

          <div style={{ color: '#9ca3af', fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
            Operations Admin Portal
          </div>
          <h1 style={{ color: '#f9fafb', fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1.2, marginBottom: '1rem' }}>
            Manage shipments,<br />carriers, and staff.
          </h1>
          <p style={{ color: '#6b7280', fontSize: '0.875rem', lineHeight: 1.7 }}>
            Full access to shipment operations, carrier allocation, pricing tables, customer KYC, and financial reports.
          </p>
        </div>

        <div style={{ borderTop: '1px solid #1f2937', paddingTop: '1.5rem' }}>
          {[
            'Shipment lifecycle management',
            'Multi-carrier allocation',
            'CRM & sales pipeline',
            'Financial reconciliation',
          ].map(f => (
            <div key={f} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ width: 4, height: 4, background: '#1d4ed8', borderRadius: '1px', flexShrink: 0 }} />
              <span style={{ color: '#6b7280', fontSize: '0.8125rem' }}>{f}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel — form */}
      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
      }}>
        <div style={{ width: '100%', maxWidth: 360 }}>
          <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.025em', marginBottom: '0.375rem' }}>
            Sign in to your account
          </h2>
          <p style={{ fontSize: '0.8125rem', color: '#6b7280', marginBottom: '2rem' }}>
            Enter your admin credentials to continue.
          </p>

          {error && (
            <div style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderLeft: '3px solid #dc2626',
              borderRadius: '3px',
              padding: '0.625rem 0.875rem',
              fontSize: '0.8125rem',
              color: '#b91c1c',
              marginBottom: '1.25rem',
              fontWeight: 500,
            }}>
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '1rem' }}>
              <label style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#374151',
                marginBottom: '0.375rem',
                letterSpacing: '0.02em',
                textTransform: 'uppercase',
              }}>
                Email address
              </label>
              <input
                type="email"
                required
                autoFocus
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                placeholder="admin@company.com"
                style={{
                  width: '100%',
                  border: '1px solid #d1d5db',
                  borderRadius: '3px',
                  padding: '0.5625rem 0.75rem',
                  fontSize: '0.875rem',
                  color: '#0f172a',
                  background: '#fff',
                  outline: 'none',
                  boxSizing: 'border-box',
                  transition: 'border-color 100ms',
                }}
                onFocus={e => (e.target.style.borderColor = '#1d4ed8')}
                onBlur={e => (e.target.style.borderColor = '#d1d5db')}
              />
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{
                display: 'block',
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#374151',
                marginBottom: '0.375rem',
                letterSpacing: '0.02em',
                textTransform: 'uppercase',
              }}>
                Password
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                  placeholder="Enter password"
                  style={{
                    width: '100%',
                    border: '1px solid #d1d5db',
                    borderRadius: '3px',
                    padding: '0.5625rem 2.5rem 0.5625rem 0.75rem',
                    fontSize: '0.875rem',
                    color: '#0f172a',
                    background: '#fff',
                    outline: 'none',
                    boxSizing: 'border-box',
                    transition: 'border-color 100ms',
                  }}
                  onFocus={e => (e.target.style.borderColor = '#1d4ed8')}
                  onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  style={{
                    position: 'absolute',
                    right: '0.625rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#9ca3af',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    {showPw
                      ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></>
                      : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                    }
                  </svg>
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{
                width: '100%',
                background: loading ? '#93c5fd' : '#1d4ed8',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.875rem',
                border: 'none',
                borderRadius: '3px',
                padding: '0.625rem 1rem',
                cursor: loading ? 'not-allowed' : 'pointer',
                transition: 'background 100ms',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
              }}
              onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLElement).style.background = '#1e40af'; }}
              onMouseLeave={e => { if (!loading) (e.currentTarget as HTMLElement).style.background = '#1d4ed8'; }}
            >
              {loading
                ? <>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ animation: 'spin 0.7s linear infinite' }}>
                      <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
                    </svg>
                    Signing in...
                  </>
                : 'Sign in'
              }
            </button>
          </form>

          <div style={{ marginTop: '2rem', padding: '0.875rem', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '3px' }}>
            <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#6b7280', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>
              Demo credentials
            </div>
            <div style={{ fontSize: '0.8125rem', color: '#374151', lineHeight: 1.8 }}>
              <div>Admin — <code style={{ background: '#e5e7eb', padding: '1px 4px', borderRadius: '2px', fontSize: '0.75rem' }}>admin@uniex.in</code> / <code style={{ background: '#e5e7eb', padding: '1px 4px', borderRadius: '2px', fontSize: '0.75rem' }}>Admin@1234</code></div>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @media (max-width: 768px) { .login-left-panel { display: none !important; } }
      `}</style>
    </div>
  );
}
