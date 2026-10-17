'use client';

import { useState, useCallback, useEffect, useRef, Suspense } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, getApiBaseUrl } from '@/lib/api';
import { useRouter, useSearchParams } from 'next/navigation';

type Step = 'login' | 'otp' | 'forgot' | 'reset';

const ADMIN_ROLES = ['admin', 'superadmin', 'operations', 'finance', 'crm', 'marketing'];
const FIELD_ROLES = ['pickup_executive', 'driver'];
const HUB_ROLES = ['hub_manager'];

function landingPathFor(role: string): string | null {
  if (role === 'marketing' || role === 'crm') return '/crm';
  if (role === 'finance') return '/finance';
  if (role === 'operations' || role === 'admin' || role === 'superadmin') return '/';
  if (FIELD_ROLES.includes(role)) return '/delivery';
  if (HUB_ROLES.includes(role)) return '/hubs';
  return null;
}

/**
 * Hidden unless the backend reports Google OAuth2 is configured. Even then,
 * this only signs in an *existing* staff account matching the Google
 * email — it never creates one (see backend/app/api/auth_google.py).
 */
function GoogleSSOButton() {
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    fetch(`${getApiBaseUrl()}/api/auth/google/status`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.enabled) setGoogleEnabled(true); })
      .catch(() => {});
  }, []);

  if (!googleEnabled) return null;

  return (
    <div style={{ margin: '1.25rem 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.875rem' }}>
        <div style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
        <span style={{ fontSize: 10, color: '#9ca3af', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          or continue with
        </span>
        <div style={{ flex: 1, height: 1, background: '#e5e7eb' }} />
      </div>
      <a
        href={`${getApiBaseUrl()}/api/auth/google/login?tenant_id=1&app=admin`}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
          width: '100%', padding: '0.625rem 1rem',
          border: '1px solid #dadce0', borderRadius: '1rem',
          background: '#fff', color: '#3c4043',
          fontSize: '0.875rem', fontWeight: 500,
          textDecoration: 'none', cursor: 'pointer',
          fontFamily: "'Google Sans', Roboto, Arial, sans-serif",
          boxSizing: 'border-box',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
        </svg>
        <span>Sign in with Google</span>
      </a>
    </div>
  );
}

function AdminLoginContent() {
  const { login, applyToken, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // ── Login state ──────────────────────────────────────────────────────────
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);

  // Phone OTP state for staff/admin
  const [phone, setPhone] = useState('');
  const [phoneOtp, setPhoneOtp] = useState('');
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneDevOtp, setPhoneDevOtp] = useState('');
  const [phoneCooldown, setPhoneCooldown] = useState(0);

  useEffect(() => {
    if (phoneCooldown <= 0) return;
    const timer = setTimeout(() => setPhoneCooldown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [phoneCooldown]);

  useEffect(() => {
    const err = searchParams?.get('error');
    if (err) {
      setError(decodeURIComponent(err));
    }
  }, [searchParams]);

  // ── OTP step state ───────────────────────────────────────────────────────
  const [mfaToken, setMfaToken] = useState('');
  const [mfaEmail, setMfaEmail] = useState('');
  const [mfaDevOtp, setMfaDevOtp] = useState('');
  const [mfaMethod, setMfaMethod] = useState<'totp' | 'email_otp'>('email_otp');
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpResendCooldown, setOtpResendCooldown] = useState(0);
  const otpTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Forgot / reset state ─────────────────────────────────────────────────
  const [step, setStep] = useState<Step>('login');
  const [fpEmail, setFpEmail] = useState('');
  const [fpCode, setFpCode] = useState('');
  const [fpPw, setFpPw] = useState('');
  const [fpPwConfirm, setFpPwConfirm] = useState('');
  const [fpShowPw, setFpShowPw] = useState(false);
  const [fpLoading, setFpLoading] = useState(false);
  const [fpMessage, setFpMessage] = useState('');
  const [fpError, setFpError] = useState('');

  useEffect(() => {
    if (!user) return;
    const dest = landingPathFor(user.role);
    if (dest) router.push(dest);
  }, [user, router]);

  const startOtpCooldown = useCallback(() => {
    setOtpResendCooldown(60);
    if (otpTimerRef.current) clearInterval(otpTimerRef.current);
    otpTimerRef.current = setInterval(() => {
      setOtpResendCooldown(c => {
        if (c <= 1) { clearInterval(otpTimerRef.current!); return 0; }
        return c - 1;
      });
    }, 1000);
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      const profile = await authApi.me();
      const dest = landingPathFor(profile.role);
      if (dest) {
        router.push(dest);
      } else {
        setError('This portal is restricted to authorised staff. Contact your administrator.');
      }
    } catch (err: unknown) {
      const e = err as { mfa_required?: boolean; mfa_token?: string; mfa_method?: string; user_email?: string; dev_otp?: string };
      if (e?.mfa_required && e?.mfa_token) {
        setMfaToken(e.mfa_token);
        setMfaEmail(e.user_email ?? form.email);
        setMfaDevOtp(e.dev_otp || '');
        setMfaMethod(e.mfa_method === 'totp' ? 'totp' : 'email_otp');
        setOtpCode('');
        setOtpError('');
        setStep('otp');
        if (e.mfa_method !== 'totp') {
          startOtpCooldown();
        }
      } else {
        setError(err instanceof Error ? err.message : 'Invalid email or password.');
      }
    } finally {
      setLoading(false);
    }
  }, [form, login, router, startOtpCooldown]);

  const handlePhoneSendOtp = useCallback(async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!phone || phone.trim().length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await authApi.phoneOtpSend(phone.trim());
      setPhoneOtpSent(true);
      setPhoneCooldown(60);
      if (res.dev_otp) setPhoneDevOtp(res.dev_otp);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setLoading(false);
    }
  }, [phone]);

  const handlePhoneVerifyOtp = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneOtp || phoneOtp.trim().length < 6) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await authApi.phoneOtpVerify(phone.trim(), phoneOtp.trim());
      if (res.access_token) {
        await applyToken(res.access_token, res.refresh_token || undefined);
        const profile = await authApi.me();
        const dest = landingPathFor(profile.role);
        if (dest) {
          router.push(dest);
        } else {
          setError('This portal is restricted to authorised staff. Contact your administrator.');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid or expired OTP code.');
    } finally {
      setLoading(false);
    }
  }, [phone, phoneOtp, applyToken, router]);

  const handleOtpSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError('');
    setOtpLoading(true);
    try {
      const isTotp = mfaMethod === 'totp';
      const cleanCode = otpCode.trim();
      const res = isTotp
        ? await authApi.mfaCompleteLogin(
            mfaToken,
            cleanCode.replace(/\s+/g, ''),
            cleanCode.includes('-') || cleanCode.length > 6 ? cleanCode : undefined
          )
        : await authApi.loginOtpComplete(mfaToken, cleanCode);

      if (res.access_token) {
        await applyToken(res.access_token, res.refresh_token || undefined);
        const profile = await authApi.me();
        const dest = landingPathFor(profile.role);
        if (dest) {
          router.push(dest);
        } else {
          setOtpError('This portal is restricted to authorised staff. Contact your administrator.');
        }
      }
    } catch (err: unknown) {
      setOtpError(err instanceof Error ? err.message : 'Invalid verification code. Please try again.');
    } finally {
      setOtpLoading(false);
    }
  }, [mfaToken, otpCode, mfaMethod, applyToken, router]);

  const handleOtpResend = useCallback(async () => {
    if (otpResendCooldown > 0) return;
    try {
      const res = await authApi.loginOtpResend(mfaToken);
      if (res.dev_otp) setMfaDevOtp(res.dev_otp);
      setOtpError('');
      startOtpCooldown();
    } catch (err: unknown) {
      setOtpError(err instanceof Error ? err.message : 'Failed to resend OTP. Try again.');
    }
  }, [mfaToken, otpResendCooldown, startOtpCooldown]);

  // Step 1: send reset code
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError('');
    setFpLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFpMessage(data.message || `A reset code has been sent to ${fpEmail}. Check your inbox.`);
        setStep('reset');
      } else {
        setFpError(data.detail || 'Something went wrong. Try again.');
      }
    } catch {
      setFpError('Network error. Try again.');
    }
    setFpLoading(false);
  };

  // Step 2: submit new password
  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError('');
    if (fpPw !== fpPwConfirm) { setFpError('Passwords do not match.'); return; }
    if (fpPw.length < 8) { setFpError('Password must be at least 8 characters.'); return; }
    setFpLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail, token: fpCode, new_password: fpPw }),
      });
      if (res.ok || res.status === 204) {
        setStep('login');
        setError('');
        setFpEmail(''); setFpCode(''); setFpPw(''); setFpPwConfirm('');
        setFpMessage('');
        // Pre-fill email on login form
        setForm(f => ({ ...f, email: fpEmail }));
        // Show success
        setTimeout(() => setError('Password reset successfully. Please sign in.'), 10);
      } else {
        const data = await res.json().catch(() => ({}));
        setFpError(data.detail || 'Invalid or expired code. Request a new one.');
      }
    } catch {
      setFpError('Network error. Try again.');
    }
    setFpLoading(false);
  };

  // ── Shared input style ───────────────────────────────────────────────────
  const inputStyle: React.CSSProperties = {
    width: '100%',
    border: '1px solid #d1d5db',
    borderRadius: '1rem',
    padding: '0.75rem 1rem',
    fontSize: '0.875rem',
    color: '#0f172a',
    background: '#fff',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'all 200ms ease-out',
  };
  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: 600,
    color: '#374151',
    marginBottom: '0.375rem',
    letterSpacing: '0.02em',
    textTransform: 'uppercase',
  };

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
        padding: '3rem',
      }} className="login-left-panel">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', marginBottom: '3.5rem' }}>
            <div style={{ width: 32, height: 32, background: 'var(--brand-hover)', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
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
          {['Shipment lifecycle management', 'Multi-carrier allocation', 'CRM & sales pipeline', 'Financial reconciliation'].map(f => (
            <div key={f} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ width: 5, height: 5, background: 'var(--brand-hover)', borderRadius: '50%', flexShrink: 0 }} />
              <span style={{ color: '#6b7280', fontSize: '0.8125rem' }}>{f}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel — form */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
        <div className="p-1.5 rounded-[2.5rem] bg-black/5 w-full max-w-[420px]">
          <div className="bg-white rounded-[calc(2.5rem-0.375rem)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.8)] p-8 sm:p-10">

          {/* ── LOGIN STEP ─────────────────────────────────────────────── */}
          {step === 'login' && (
            <>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.025em', marginBottom: '0.375rem' }}>
                Sign in to your account
              </h2>
              <p style={{ fontSize: '0.8125rem', color: '#6b7280', marginBottom: '1.5rem' }}>
                Enter your admin credentials or mobile number to continue.
              </p>

              {/* Login Method Switcher */}
              <div style={{ display: 'flex', background: '#f1f5f9', padding: '4px', borderRadius: '0.75rem', marginBottom: '1.5rem' }}>
                <button
                  type="button"
                  onClick={() => { setLoginMethod('email'); setError(''); }}
                  style={{
                    flex: 1, padding: '0.5rem', fontSize: '0.8125rem', fontWeight: 600, borderRadius: '0.5rem',
                    border: 'none', cursor: 'pointer', transition: 'all 150ms',
                    background: loginMethod === 'email' ? '#ffffff' : 'transparent',
                    color: loginMethod === 'email' ? '#0f172a' : '#64748b',
                    boxShadow: loginMethod === 'email' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  }}
                >
                  Email
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginMethod('phone'); setError(''); }}
                  style={{
                    flex: 1, padding: '0.5rem', fontSize: '0.8125rem', fontWeight: 600, borderRadius: '0.5rem',
                    border: 'none', cursor: 'pointer', transition: 'all 150ms',
                    background: loginMethod === 'phone' ? '#ffffff' : 'transparent',
                    color: loginMethod === 'phone' ? '#0f172a' : '#64748b',
                    boxShadow: loginMethod === 'phone' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                  }}
                >
                  Mobile OTP
                </button>
              </div>

              {error && (
                <div style={{
                  background: error.includes('successfully') ? '#f0fdf4' : '#fef2f2',
                  border: `1px solid ${error.includes('successfully') ? '#bbf7d0' : '#fecaca'}`,
                  borderLeft: `3px solid ${error.includes('successfully') ? '#16a34a' : '#dc2626'}`,
                  borderRadius: '0.5rem',
                  padding: '0.625rem 0.875rem',
                  fontSize: '0.8125rem',
                  color: error.includes('successfully') ? '#15803d' : '#b91c1c',
                  marginBottom: '1.25rem',
                  fontWeight: 500,
                }}>
                  {error}
                </div>
              )}

              {loginMethod === 'email' && (
                <form onSubmit={handleSubmit}>
                  <div style={{ marginBottom: '1rem' }}>
                    <label style={labelStyle}>Email address</label>
                    <input
                      type="email" required autoFocus
                      value={form.email}
                      onChange={e => setForm({ ...form, email: e.target.value })}
                      placeholder="admin@company.com"
                      style={inputStyle}
                      onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                      onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                    />
                  </div>

                  <div style={{ marginBottom: '0.5rem' }}>
                    <label style={labelStyle}>Password</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showPw ? 'text' : 'password'} required
                        value={form.password}
                        onChange={e => setForm({ ...form, password: e.target.value })}
                        placeholder="Enter password"
                        style={{ ...inputStyle, paddingRight: '2.5rem' }}
                        onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                        onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                      />
                      <button type="button" onClick={() => setShowPw(v => !v)} style={{ position: 'absolute', right: '0.625rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 0, display: 'flex', alignItems: 'center' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          {showPw
                            ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></>
                            : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                          }
                        </svg>
                      </button>
                    </div>
                  </div>

                  {/* Forgot password link */}
                  <div style={{ textAlign: 'right', marginBottom: '1.5rem' }}>
                    <button
                      type="button"
                      onClick={() => { setStep('forgot'); setFpEmail(form.email); setFpError(''); setFpMessage(''); }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.8125rem', color: 'var(--brand-hover)', fontWeight: 500 }}
                    >
                      Forgot password?
                    </button>
                  </div>

                  <button
                    type="submit" disabled={loading}
                    style={{ width: '100%', background: loading ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                    onMouseEnter={e => { if (!loading) (e.currentTarget as HTMLElement).style.background = '#14501C'; }}
                    onMouseLeave={e => { if (!loading) (e.currentTarget as HTMLElement).style.background = 'var(--brand-hover)'; }}
                  >
                    {loading ? 'Signing in...' : 'Sign in'}
                  </button>
                </form>
              )}

              {loginMethod === 'phone' && (
                <div>
                  {!phoneOtpSent ? (
                    <form onSubmit={handlePhoneSendOtp}>
                      <div style={{ marginBottom: '1.25rem' }}>
                        <label style={labelStyle}>Staff Mobile Number</label>
                        <div style={{ position: 'relative' }}>
                          <span style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', fontSize: '0.875rem', color: '#64748b', fontWeight: 500 }}>
                            +91
                          </span>
                          <input
                            type="tel"
                            required
                            autoFocus
                            maxLength={10}
                            value={phone}
                            onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                            placeholder="9876543210"
                            style={{ ...inputStyle, paddingLeft: '3.25rem' }}
                            onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                            onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                          />
                        </div>
                        <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.375rem' }}>
                          We will send a 6-digit OTP to your registered phone.
                        </p>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || phone.length < 10}
                        style={{ width: '100%', background: (loading || phone.length < 10) ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: (loading || phone.length < 10) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                      >
                        {loading ? 'Sending code…' : 'Send verification code'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handlePhoneVerifyOtp}>
                      {phoneDevOtp && (
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => setPhoneOtp(phoneDevOtp)}
                          onKeyDown={(e) => { if (e.key === 'Enter') setPhoneOtp(phoneDevOtp); }}
                          style={{
                            background: '#fef3c7',
                            border: '1px solid #fde68a',
                            borderRadius: '0.5rem',
                            padding: '0.625rem 0.875rem',
                            fontSize: '0.8125rem',
                            color: '#92400e',
                            marginBottom: '1rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: 'pointer',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ background: '#d97706', color: '#fff', fontSize: '0.625rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px' }}>DEV OTP</span>
                            <span>Code: <strong style={{ fontFamily: 'monospace', letterSpacing: '0.1em' }}>{phoneDevOtp}</strong></span>
                          </div>
                          <span style={{ fontSize: '0.75rem', textDecoration: 'underline', fontWeight: 600 }}>Click to autofill</span>
                        </div>
                      )}

                      <div style={{ marginBottom: '1.25rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.375rem' }}>
                          <label style={{ ...labelStyle, marginBottom: 0 }}>6-Digit OTP</label>
                          <button
                            type="button"
                            onClick={() => { setPhoneOtpSent(false); setPhoneOtp(''); setPhoneDevOtp(''); }}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '0.75rem', color: 'var(--brand-hover)', fontWeight: 600 }}
                          >
                            Change number
                          </button>
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          required
                          autoFocus
                          value={phoneOtp}
                          onChange={e => setPhoneOtp(e.target.value.replace(/\D/g, ''))}
                          placeholder="123456"
                          style={{ ...inputStyle, fontFamily: 'monospace', letterSpacing: '0.3em', fontSize: '1.25rem', textAlign: 'center' }}
                          onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                          onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.375rem' }}>
                          <button
                            type="button"
                            onClick={handlePhoneSendOtp}
                            disabled={phoneCooldown > 0}
                            style={{ background: 'none', border: 'none', cursor: phoneCooldown > 0 ? 'default' : 'pointer', fontSize: '0.75rem', color: phoneCooldown > 0 ? '#9ca3af' : 'var(--brand-hover)', fontWeight: 500 }}
                          >
                            {phoneCooldown > 0 ? `Resend in ${phoneCooldown}s` : 'Resend code'}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={loading || phoneOtp.length < 6}
                        style={{ width: '100%', background: (loading || phoneOtp.length < 6) ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: (loading || phoneOtp.length < 6) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                      >
                        {loading ? 'Verifying…' : 'Verify & sign in'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              <GoogleSSOButton />

              <div style={{ marginTop: '2rem', padding: '0.875rem', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: '0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#6b7280', letterSpacing: '0.06em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>Demo credentials</div>
                <div style={{ fontSize: '0.8125rem', color: '#374151', lineHeight: 1.8 }}>
                  Admin — <code style={{ background: '#e5e7eb', padding: '1px 4px', borderRadius: '4px', fontSize: '0.75rem' }}>admin@uniex.in</code> / <code style={{ background: '#e5e7eb', padding: '1px 4px', borderRadius: '4px', fontSize: '0.75rem' }}>Admin@1234</code>
                </div>
              </div>
            </>
          )}

          {/* ── OTP / 2FA VERIFICATION STEP ──────────────────────────────────── */}
          {step === 'otp' && (
            <>
              <button onClick={() => { setStep('login'); setOtpCode(''); setOtpError(''); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.375rem', padding: 0 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
                Back to sign in
              </button>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.025em', marginBottom: '0.375rem' }}>
                {mfaMethod === 'totp' ? 'Two-Factor Authentication (2FA)' : 'Verify your identity'}
              </h2>
              <p style={{ fontSize: '0.8125rem', color: '#6b7280', marginBottom: '1.5rem', lineHeight: 1.5 }}>
                {mfaMethod === 'totp' ? (
                  <>
                    Enter the 6-digit code from your <strong>Authenticator app</strong> (Google Authenticator, Microsoft Authenticator, 1Password) or an 8-character emergency backup code.
                  </>
                ) : (
                  <>
                    A 6-digit code was sent to <strong>{mfaEmail}</strong>. Enter it below to complete sign-in.
                  </>
                )}
              </p>

              {mfaDevOtp && (
                <div
                  onClick={() => setOtpCode(mfaDevOtp)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.625rem 0.875rem',
                    background: '#fef3c7',
                    border: '1px solid #fde68a',
                    borderRadius: '0.5rem',
                    fontSize: '0.8125rem',
                    color: '#92400e',
                    marginBottom: '1.25rem',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ background: '#d97706', color: '#fff', fontSize: '0.625rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px' }}>
                      {mfaMethod === 'totp' ? 'DEV TOTP' : 'DEV OTP'}
                    </span>
                    <span>Code: <strong style={{ fontFamily: 'monospace', letterSpacing: '0.1em' }}>{mfaDevOtp}</strong></span>
                  </div>
                  <span style={{ fontSize: '0.75rem', textDecoration: 'underline', fontWeight: 600 }}>Click to autofill</span>
                </div>
              )}

              {otpError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderLeft: '3px solid #dc2626', borderRadius: '0.5rem', padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: '#b91c1c', marginBottom: '1.25rem', fontWeight: 500 }}>
                  {otpError}
                </div>
              )}

              <form onSubmit={handleOtpSubmit}>
                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={labelStyle}>{mfaMethod === 'totp' ? 'Authenticator code / Backup code' : 'Verification code'}</label>
                  <input
                    type="text"
                    autoComplete="one-time-code"
                    maxLength={mfaMethod === 'totp' ? 19 : 6}
                    required
                    autoFocus
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value.toUpperCase())}
                    placeholder={mfaMethod === 'totp' ? '123456 or XXXX-XXXX' : '123456'}
                    style={{ ...inputStyle, fontFamily: 'monospace', letterSpacing: '0.25em', fontSize: '1.25rem', textAlign: 'center' }}
                    onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                    onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                  />
                  {mfaMethod === 'email_otp' ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
                      <span style={{ fontSize: '0.75rem', color: '#9ca3af' }}>Valid for 10 minutes</span>
                      <button
                        type="button"
                        onClick={handleOtpResend}
                        disabled={otpResendCooldown > 0}
                        style={{ background: 'none', border: 'none', cursor: otpResendCooldown > 0 ? 'default' : 'pointer', fontSize: '0.75rem', color: otpResendCooldown > 0 ? '#9ca3af' : 'var(--brand-hover)', fontWeight: 500 }}
                      >
                        {otpResendCooldown > 0 ? `Resend in ${otpResendCooldown}s` : 'Resend code'}
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem' }}>
                      <span style={{ fontSize: '0.75rem', color: '#9ca3af' }}>Regenerates every 30 seconds on your device</span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={otpLoading || otpCode.trim().length < 6}
                  style={{ width: '100%', background: (otpLoading || otpCode.trim().length < 6) ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: (otpLoading || otpCode.trim().length < 6) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                >
                  {otpLoading ? 'Verifying…' : 'Verify & sign in'}
                </button>
              </form>
            </>
          )}

          {/* ── FORGOT PASSWORD STEP ────────────────────────────────────── */}
          {step === 'forgot' && (
            <>
              <button onClick={() => setStep('login')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.375rem', padding: 0 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
                Back to sign in
              </button>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.025em', marginBottom: '0.375rem' }}>Reset your password</h2>
              <p style={{ fontSize: '0.8125rem', color: '#6b7280', marginBottom: '1.75rem' }}>
                Enter your account email. We&apos;ll send a 12-character reset code to your inbox.
              </p>

              {fpError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderLeft: '3px solid #dc2626', borderRadius: '0.5rem', padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: '#b91c1c', marginBottom: '1.25rem', fontWeight: 500 }}>
                  {fpError}
                </div>
              )}

              <form onSubmit={handleForgotSubmit}>
                <div style={{ marginBottom: '1.25rem' }}>
                  <label style={labelStyle}>Email address</label>
                  <input
                    type="email" required autoFocus
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    placeholder="admin@company.com"
                    style={inputStyle}
                    onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                    onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                  />
                </div>
                <button
                  type="submit" disabled={fpLoading}
                  style={{ width: '100%', background: fpLoading ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: fpLoading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                >
                  {fpLoading
                    ? 'Sending...'
                    : 'Send reset code'
                  }
                </button>
              </form>

              <div style={{ marginTop: '1rem', textAlign: 'center', fontSize: '0.8125rem', color: '#6b7280' }}>
                Already have a code?{' '}
                <button onClick={() => setStep('reset')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--brand-hover)', fontWeight: 500, fontSize: '0.8125rem' }}>
                  Enter it here
                </button>
              </div>
            </>
          )}

          {/* ── RESET PASSWORD STEP ─────────────────────────────────────── */}
          {step === 'reset' && (
            <>
              <button onClick={() => setStep('forgot')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6b7280', fontSize: '0.8125rem', marginBottom: '1.25rem', display: 'flex', alignItems: 'center', gap: '0.375rem', padding: 0 }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
                Back
              </button>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.025em', marginBottom: '0.375rem' }}>Set new password</h2>

              {fpMessage && (
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderLeft: '3px solid #16a34a', borderRadius: '0.5rem', padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: '#15803d', marginBottom: '1.25rem', fontWeight: 500 }}>
                  {fpMessage}
                </div>
              )}
              {fpError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderLeft: '3px solid #dc2626', borderRadius: '0.5rem', padding: '0.625rem 0.875rem', fontSize: '0.8125rem', color: '#b91c1c', marginBottom: '1.25rem', fontWeight: 500 }}>
                  {fpError}
                </div>
              )}

              <form onSubmit={handleResetSubmit}>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={labelStyle}>Email address</label>
                  <input
                    type="email" required
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    style={inputStyle}
                    onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                    onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                  />
                </div>

                <div style={{ marginBottom: '1rem' }}>
                  <label style={labelStyle}>Reset code</label>
                  <input
                    type="text" required autoFocus
                    value={fpCode}
                    onChange={e => setFpCode(e.target.value.toUpperCase())}
                    placeholder="e.g. A3F9C1E08B2D"
                    maxLength={12}
                    style={{ ...inputStyle, fontFamily: 'monospace', letterSpacing: '0.15em', textTransform: 'uppercase' }}
                    onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                    onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                  />
                  <div style={{ fontSize: '0.75rem', color: '#9ca3af', marginTop: '0.25rem' }}>Check your email for the 12-character code.</div>
                </div>

                <div style={{ marginBottom: '1rem' }}>
                  <label style={labelStyle}>New password</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={fpShowPw ? 'text' : 'password'} required
                      value={fpPw}
                      onChange={e => setFpPw(e.target.value)}
                      placeholder="Min. 8 characters"
                      style={{ ...inputStyle, paddingRight: '2.5rem' }}
                      onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                      onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                    />
                    <button type="button" onClick={() => setFpShowPw(v => !v)} style={{ position: 'absolute', right: '0.625rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 0, display: 'flex', alignItems: 'center' }}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        {fpShowPw
                          ? <><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></>
                          : <><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>
                        }
                      </svg>
                    </button>
                  </div>
                </div>

                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={labelStyle}>Confirm new password</label>
                  <input
                    type={fpShowPw ? 'text' : 'password'} required
                    value={fpPwConfirm}
                    onChange={e => setFpPwConfirm(e.target.value)}
                    placeholder="Repeat password"
                    style={inputStyle}
                    onFocus={e => (e.target.style.borderColor = 'var(--brand-hover)')}
                    onBlur={e => (e.target.style.borderColor = '#d1d5db')}
                  />
                </div>

                <button
                  type="submit" disabled={fpLoading}
                  style={{ width: '100%', background: fpLoading ? '#93c5fd' : 'var(--brand-hover)', color: '#fff', fontWeight: 600, fontSize: '0.875rem', border: 'none', borderRadius: '1rem', padding: '0.875rem 1rem', cursor: fpLoading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', transition: 'all 200ms' }}
                >
                  {fpLoading
                    ? 'Updating...'
                    : 'Set new password'
                  }
                </button>
              </form>
            </>
          )}
          </div>
        </div>
      </div>

      <style>{`
        @media (max-width: 768px) { .login-left-panel { display: none !important; } }
      `}</style>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
          <div style={{ width: 32, height: 32, border: '3px solid var(--brand-hover)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      }
    >
      <AdminLoginContent />
    </Suspense>
  );
}
