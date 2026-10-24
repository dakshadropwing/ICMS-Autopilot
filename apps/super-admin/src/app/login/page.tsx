'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, getApiBaseUrl } from '@/lib/api';
import Shippy from '@/components/Shippy';
import { BRAND } from '@/lib/brand';
import { Eye, EyeOff, Loader2, ShieldCheck, KeyRound, ArrowLeft, Mail, Lock, CheckCircle2, AlertCircle } from 'lucide-react';

type Step = 'credentials' | 'mfa';
type View = 'login' | 'forgot' | 'reset';

/**
 * Hidden unless the backend reports Google OAuth2 is configured. Only
 * signs in an *existing* account whose role is literally "superadmin" —
 * never creates one (see backend/app/api/auth_google.py).
 *
 * NOTE: this bypasses the TOTP step the password flow requires above.
 * Whether that's acceptable is a call for whoever operates this deployment
 * to make explicitly — Google's own account security (2FA on the Google
 * account itself) is a different, not necessarily equivalent, guarantee.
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
        <div style={{ flex: 1, height: 1, background: 'var(--border, #e5e7eb)' }} />
        <span style={{ fontSize: 12, color: 'var(--text-3, #6b7280)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          or continue with
        </span>
        <div style={{ flex: 1, height: 1, background: 'var(--border, #e5e7eb)' }} />
      </div>
      <a
        href={`${getApiBaseUrl()}/api/auth/google/login?tenant_id=1&app=superadmin`}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
          width: '100%', padding: '0.625rem 1rem',
          border: '1px solid #dadce0', borderRadius: 6,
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
      <p role="note" style={{ marginTop: 8, fontSize: 12, color: 'var(--warning-text, #92400e)', lineHeight: 1.4 }}>
        Google sign-in skips the authenticator (TOTP) step. Only use it if your Google account itself has 2-step verification enabled.
      </p>
    </div>
  );
}

function LoginContent() {
  const { applyToken, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  // ── Login state
  const [form, setForm] = useState({ email: '', password: '' });
  const [totpCode, setTotpCode] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [step, setStep] = useState<Step>('credentials');
  const [view, setView] = useState<View>('login');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [pwFocus, setPwFocus] = useState(false);

  useEffect(() => {
    const err = searchParams?.get('error');
    if (err) {
      setError(decodeURIComponent(err));
    }
  }, [searchParams]);

  // ── Forgot / reset state
  const [fpEmail, setFpEmail] = useState('');
  const [fpCode, setFpCode] = useState('');
  const [fpPw, setFpPw] = useState('');
  const [fpPwConfirm, setFpPwConfirm] = useState('');
  const [fpShowPw, setFpShowPw] = useState(false);
  const [fpLoading, setFpLoading] = useState(false);
  const [fpError, setFpError] = useState('');
  const [fpMsg, setFpMsg] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  useEffect(() => {
    if (!authLoading && user?.role === 'superadmin') {
      router.replace('/');
    }
  }, [user, authLoading, router]);

  // ── Login: step 1 — credentials
  const handleCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authApi.login(form);
      if (res.mfa_required && res.mfa_token) {
        setMfaToken(res.mfa_token);
        setStep('mfa');
      } else if (res.access_token) {
        await applyToken(res.access_token);
        router.replace('/');
      } else {
        setError('Unexpected login response. Please try again.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  // ── Login: step 2 — MFA
  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authApi.mfaCompleteLogin(mfaToken, totpCode);
      if (res.access_token) {
        await applyToken(res.access_token);
        router.replace('/');
      } else {
        setError('MFA verification failed. Please try again.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid TOTP code');
    } finally {
      setLoading(false);
    }
  };

  // ── Forgot password: step 1 — send reset code
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFpError('');
    setFpMsg('');
    setFpLoading(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setFpMsg(data.message || `A reset code has been sent to ${fpEmail}. Check your inbox.`);
        setView('reset');
      } else {
        setFpError(data.detail || 'Something went wrong. Please try again.');
      }
    } catch {
      setFpError('Network error. Please try again.');
    }
    setFpLoading(false);
  };

  // ── Forgot password: step 2 — set new password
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
        setView('login');
        setForm(f => ({ ...f, email: fpEmail }));
        setFpEmail(''); setFpCode(''); setFpPw(''); setFpPwConfirm(''); setFpMsg('');
        setSuccessBanner('Password reset successfully. Please sign in with your new password.');
      } else {
        const data = await res.json().catch(() => ({}));
        setFpError(data.detail || 'Invalid or expired code. Please request a new one.');
      }
    } catch {
      setFpError('Network error. Please try again.');
    }
    setFpLoading(false);
  };

  // ── Shared styles
  const inputClass = 'input';
  const errorBox = (msg: string) => (
    <div
      className="text-sm px-3 py-2.5 rounded-md border"
      style={{ background: 'var(--error-bg)', color: 'var(--error-text)', borderColor: 'var(--error-border)' }}
    >
      {msg}
    </div>
  );
  const successBox = (msg: string) => (
    <div
      className="text-sm px-3 py-2.5 rounded-md border flex items-start gap-2"
      style={{ background: 'var(--success-bg, #f0fdf4)', color: 'var(--success-text, #15803d)', borderColor: 'var(--success-border, #bbf7d0)' }}
    >
      <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
      <span>{msg}</span>
    </div>
  );

  return (
    <div className="login-root min-h-screen flex" style={{ background: 'var(--bg)' }}>
      {/* Left panel — ICMS branding with Shippy */}
      <div
        className="hidden lg:flex lg:w-[470px] xl:w-[520px] flex-col justify-between p-12 shrink-0 relative overflow-hidden"
        style={{
          background: 'radial-gradient(700px 520px at 50% 42%, rgba(30,94,255,.42), transparent 66%), radial-gradient(500px 300px at 100% 0%, rgba(57,224,242,.16), transparent 60%), #071127',
          borderRight: '1px solid rgba(120,160,255,.18)',
        }}
      >
        <div aria-hidden style={{ position: 'absolute', inset: 0, opacity: 0.5, pointerEvents: 'none', backgroundImage: 'linear-gradient(rgba(120,160,255,.07) 1px, transparent 1px), linear-gradient(90deg, rgba(120,160,255,.07) 1px, transparent 1px)', backgroundSize: '44px 44px', WebkitMaskImage: 'radial-gradient(ellipse at 50% 45%, #000 25%, transparent 75%)', maskImage: 'radial-gradient(ellipse at 50% 45%, #000 25%, transparent 75%)' }} />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'linear-gradient(135deg,#1E5EFF,#1544bd)', boxShadow: '0 8px 24px rgba(30,94,255,.45)' }}>
              <ShieldCheck size={20} style={{ color: '#fff' }} />
            </div>
            <div>
              <div className="text-lg font-extrabold leading-none tracking-tight" style={{ color: '#fff' }}>{BRAND.name}</div>
              <div className="text-xs mt-1" style={{ color: '#8fb1ff' }}>{BRAND.console}</div>
            </div>
          </div>
        </div>

        <div className="relative flex flex-col items-center" style={{ marginTop: -8 }}>
          <Shippy
            mood={error || fpError ? 'alert' : loading ? 'thinking' : form.email ? 'happy' : 'ready'}
            wave={!form.email && !pwFocus}
            eyesClosed={pwFocus && !showPw}
            style={{ width: 'min(100%, 330px)', filter: 'drop-shadow(0 26px 34px rgba(2,8,28,.55))' }}
          />
        </div>

        <div className="relative">
          <h2 className="text-2xl font-bold mb-2 leading-tight" style={{ color: '#fff' }}>Platform Administration</h2>
          <p className="text-sm leading-relaxed" style={{ color: '#a9bcdd' }}>
            Centralized control for tenants, billing, features, and platform health. Restricted to authorized super administrators.
          </p>
          <div className="mt-5 text-xs" style={{ color: '#6f87b4' }}>
            {BRAND.name} — {BRAND.product}<br />
            <span style={{ color: '#8fb1ff', fontWeight: 600 }}>{BRAND.company}</span>
          </div>
        </div>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: 'var(--surface-subtle)', border: '1px solid var(--border-strong)' }}
            >
              <ShieldCheck size={16} style={{ color: 'var(--text-2)' }} />
            </div>
            <span className="font-bold text-base" style={{ color: 'var(--text-1)' }}>
              {BRAND.name} {BRAND.console}
            </span>
          </div>

          {/* ── FORGOT PASSWORD ───────────────────────────────────── */}
          {view === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => setView('login')}
                className="mb-6 flex items-center gap-1.5 text-sm"
                style={{ color: 'var(--text-3)', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                <ArrowLeft size={14} />
                Back to sign in
              </button>

              <div className="mb-8">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                  style={{ background: 'var(--accent-light)', border: '1px solid var(--accent-border)' }}
                >
                  <Mail size={22} style={{ color: 'var(--accent)' }} />
                </div>
                <h1 className="text-2xl font-bold" style={{ color: 'var(--text-1)' }}>Reset password</h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-3)' }}>
                  Enter your super admin email. We&apos;ll send a 12-character reset code to your inbox.
                </p>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Email address
                  </label>
                  <input
                    className={inputClass}
                    type="email"
                    placeholder="superadmin@example.com"
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    required
                    autoFocus
                    autoComplete="email"
                  />
                </div>

                {fpError && errorBox(fpError)}

                <button
                  type="submit"
                  disabled={fpLoading}
                  className="btn btn-primary w-full justify-center py-2.5 mt-2"
                >
                  {fpLoading && <Loader2 size={14} className="animate-spin" />}
                  {fpLoading ? 'Sending…' : 'Send reset code'}
                </button>
              </form>

              <p className="text-xs text-center mt-5" style={{ color: 'var(--text-3)' }}>
                Already have a code?{' '}
                <button
                  type="button"
                  onClick={() => setView('reset')}
                  className="font-semibold"
                  style={{ color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Enter it here
                </button>
              </p>
            </>
          )}

          {/* ── RESET PASSWORD ────────────────────────────────────── */}
          {view === 'reset' && (
            <>
              <button
                type="button"
                onClick={() => setView('forgot')}
                className="mb-6 flex items-center gap-1.5 text-sm"
                style={{ color: 'var(--text-3)', background: 'none', border: 'none', cursor: 'pointer' }}
              >
                <ArrowLeft size={14} />
                Back
              </button>

              <div className="mb-8">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                  style={{ background: 'var(--accent-light)', border: '1px solid var(--accent-border)' }}
                >
                  <Lock size={22} style={{ color: 'var(--accent)' }} />
                </div>
                <h1 className="text-2xl font-bold" style={{ color: 'var(--text-1)' }}>Set new password</h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-3)' }}>
                  Enter the reset code from your email and choose a strong new password.
                </p>
              </div>

              <form onSubmit={handleResetSubmit} className="space-y-4">
                {fpMsg && successBox(fpMsg)}
                {fpError && errorBox(fpError)}

                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Email address
                  </label>
                  <input
                    className={inputClass}
                    type="email"
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Reset code
                  </label>
                  <input
                    className="input text-center font-mono text-lg tracking-[0.3em]"
                    type="text"
                    placeholder="A3F9C1E08B2D"
                    maxLength={12}
                    value={fpCode}
                    onChange={e => setFpCode(e.target.value.toUpperCase())}
                    required
                    autoFocus
                  />
                  <p className="text-xs mt-1" style={{ color: 'var(--text-4)' }}>12-character code from your email.</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    New password
                  </label>
                  <div className="relative">
                    <input
                      className="input pr-10"
                      type={fpShowPw ? 'text' : 'password'}
                      placeholder="Min. 8 characters"
                      value={fpPw}
                      onChange={e => setFpPw(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setFpShowPw(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2"
                      style={{ color: 'var(--text-4)' }}
                    >
                      {fpShowPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Confirm new password
                  </label>
                  <input
                    className="input"
                    type={fpShowPw ? 'text' : 'password'}
                    placeholder="Repeat password"
                    value={fpPwConfirm}
                    onChange={e => setFpPwConfirm(e.target.value)}
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={fpLoading}
                  className="btn btn-primary w-full justify-center py-2.5 mt-2"
                >
                  {fpLoading && <Loader2 size={14} className="animate-spin" />}
                  {fpLoading ? 'Updating…' : 'Set new password'}
                </button>
              </form>
            </>
          )}

          {/* ── LOGIN ─────────────────────────────────────────────── */}
          {view === 'login' && step === 'credentials' && (
            <>
              <div className="mb-8">
                <h1 className="text-2xl font-bold" style={{ color: 'var(--text-1)' }}>Sign in</h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-3)' }}>
                  Enter your credentials to access the admin console
                </p>
              </div>

              {successBanner && successBox(successBanner)}

              <form onSubmit={handleCredentials} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Email address
                  </label>
                  <input
                    className="input"
                    type="email"
                    placeholder="admin@example.com"
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    required
                    autoFocus
                    autoComplete="email"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold" style={{ color: 'var(--text-2)' }}>
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => { setView('forgot'); setFpEmail(form.email); setFpError(''); setFpMsg(''); setSuccessBanner(''); }}
                      className="text-xs font-semibold"
                      style={{ color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer' }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      className="input pr-10"
                      type={showPw ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={form.password}
                      onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                      onFocus={() => setPwFocus(true)}
                      onBlur={() => setPwFocus(false)}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2"
                      style={{ color: 'var(--text-4)' }}
                    >
                      {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {error && errorBox(error)}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary w-full justify-center py-2.5 mt-2"
                >
                  {loading && <Loader2 size={14} className="animate-spin" />}
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
              </form>

              <GoogleSSOButton />
            </>
          )}

          {view === 'login' && step === 'mfa' && (
            <>
              <div className="mb-8">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-4"
                  style={{ background: 'var(--accent-light)', border: '1px solid var(--accent-border)' }}
                >
                  <KeyRound size={22} style={{ color: 'var(--accent)' }} />
                </div>
                <h1 className="text-2xl font-bold" style={{ color: 'var(--text-1)' }}>
                  Two-factor authentication
                </h1>
                <p className="text-sm mt-1" style={{ color: 'var(--text-3)' }}>
                  Enter the 6-digit code from your authenticator app
                </p>
              </div>

              <form onSubmit={handleMfa} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                    Authenticator code
                  </label>
                  <input
                    className="input text-center text-xl tracking-[0.4em] font-mono"
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    placeholder="000000"
                    value={totpCode}
                    onChange={e => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                    autoFocus
                    autoComplete="one-time-code"
                  />
                </div>

                {error && errorBox(error)}

                <button
                  type="submit"
                  disabled={loading || totpCode.length !== 6}
                  className="btn btn-primary w-full justify-center py-2.5 mt-2"
                >
                  {loading && <Loader2 size={14} className="animate-spin" />}
                  {loading ? 'Verifying…' : 'Verify'}
                </button>

                <button
                  type="button"
                  onClick={() => { setStep('credentials'); setError(''); setTotpCode(''); setMfaToken(''); }}
                  className="w-full text-sm text-center py-1"
                  style={{ color: 'var(--text-3)', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Back to sign in
                </button>
              </form>
            </>
          )}

          <p className="text-xs text-center mt-8" style={{ color: 'var(--text-4)' }}>
            Restricted system. Unauthorized access is prohibited.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg, #f8fafc)' }}>
          <Loader2 size={24} className="animate-spin text-brand" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
