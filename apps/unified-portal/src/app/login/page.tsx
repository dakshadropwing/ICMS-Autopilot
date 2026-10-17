'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, getApiBaseUrl } from '@/lib/api';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';
import Logo from '@/components/Logo';

/**
 * Split layout: a dark credibility panel beside a light form panel.
 *
 * The previous version floated a dark glass card on a dark hero, so the entire
 * screen sat at one green value and the card drifted in dead space. Splitting
 * it gives the form a light, high-contrast ground and puts the empty half to
 * work carrying the trust signals a courier sign-in should show.
 *
 * Pattern: Trust & Authority + Conversion. Accent is reserved for the single
 * primary action.
 */

const CARRIERS = ['DHL Express', 'FedEx', 'UPS', 'Aramex'];

const PROOF = [
  { value: '18+', label: 'Years shipping from Chennai' },
  { value: '50,000+', label: 'Shipments delivered' },
  { value: '220+', label: 'Countries served' },
];

const INPUT_CLASS =
  'w-full rounded-md border border-hairline bg-[#F9FBF9] py-3 text-sm text-ink transition-colors placeholder:text-ink-muted hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/35 focus:border-brand';

type View = 'login' | 'forgot' | 'reset' | 'email_otp';

/**
 * Hidden until the backend reports Google OAuth2 is actually configured
 * (GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI set) — so the button never shows up
 * dead on a deployment that hasn't set up a Google Cloud OAuth client yet.
 */
function GoogleSSOButton({ text = 'Sign in with Google' }: { text?: string }) {
  const [googleEnabled, setGoogleEnabled] = useState(false);

  useEffect(() => {
    fetch(`${getApiBaseUrl()}/api/auth/google/status`)
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (d?.enabled) setGoogleEnabled(true); })
      .catch(() => {});
  }, []);

  if (!googleEnabled) return null;

  return (
    <div className="my-5">
      <div className="flex items-center gap-3 mb-3.5">
        <div className="flex-1 h-px bg-hairline" />
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          or continue with
        </span>
        <div className="flex-1 h-px bg-hairline" />
      </div>
      <a
        href={`${getApiBaseUrl()}/api/auth/google/login?tenant_id=1&app=portal`}
        className="flex w-full items-center justify-center gap-3 rounded-md border border-[#dadce0] bg-white py-3 px-4 text-sm font-medium text-[#3c4043] transition-colors hover:bg-[#f8f9fa] hover:border-[#c6c8cc] focus:outline-none focus:ring-2 focus:ring-brand/35 shadow-sm"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
        </svg>
        <span>{text}</span>
      </a>
    </div>
  );
}

function LoginContent() {
  const { login, loginWithPhoneOtp, completeEmailOtp, resendEmailOtp, user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect');

  // ── View
  const [view, setView] = useState<View>('login');

  const [loginMethod, setLoginMethod] = useState<'password' | 'phone_otp'>('password');

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  // ── Email OTP MFA state
  const [emailMfaToken, setEmailMfaToken] = useState('');
  const [emailMfaTarget, setEmailMfaTarget] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [emailDevOtpHint, setEmailDevOtpHint] = useState('');
  const [emailResendCountdown, setEmailResendCountdown] = useState(0);

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState('');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // ── Forgot / reset state
  const [fpEmail, setFpEmail] = useState('');
  const [fpCode, setFpCode] = useState('');
  const [fpPw, setFpPw] = useState('');
  const [fpPwConfirm, setFpPwConfirm] = useState('');
  const [fpShowPw, setFpShowPw] = useState(false);
  const [fpLoading, setFpLoading] = useState(false);
  const [fpError, setFpError] = useState('');
  const [fpMsg, setFpMsg] = useState('');

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setTimeout(() => setResendCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    if (emailResendCountdown <= 0) return;
    const timer = setTimeout(() => setEmailResendCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [emailResendCountdown]);

  useEffect(() => {
    const err = searchParams.get('error');
    if (err) {
      setError(decodeURIComponent(err));
    }
  }, [searchParams]);

  const routeByRole = useCallback(
    (_role?: string) => {
      if (redirectUrl && redirectUrl.startsWith('/')) {
        router.push(redirectUrl);
        return;
      }
      router.push('/dashboard');
    },
    [router, redirectUrl]
  );

  const handlePasswordSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setSuccessMsg('');
      setLoading(true);
      try {
        const res = await login(form);
        if (res.mfa_required && res.mfa_token) {
          setEmailMfaToken(res.mfa_token);
          setEmailMfaTarget(res.email || form.email);
          if (res.dev_otp) setEmailDevOtpHint(res.dev_otp);
          setEmailResendCountdown(60);
          setView('email_otp');
          setSuccessMsg('A 6-digit verification code has been sent to your email.');
        } else {
          const profile = await authApi.me();
          routeByRole(profile.role);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Login failed');
      } finally {
        setLoading(false);
      }
    },
    [form, login, routeByRole]
  );

  const handleVerifyEmailOtp = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!emailOtp || emailOtp.trim().length < 6) {
        setError('Please enter the 6-digit code sent to your email.');
        return;
      }
      setError('');
      setSuccessMsg('');
      setLoading(true);
      try {
        const tokenRes = await completeEmailOtp(emailMfaToken, emailOtp.trim());
        setSuccessMsg('Email verified. Taking you through now.');
        routeByRole(tokenRes.role);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'That code is invalid or has expired.');
      } finally {
        setLoading(false);
      }
    },
    [emailMfaToken, emailOtp, completeEmailOtp, routeByRole]
  );

  const handleResendEmailOtp = useCallback(async () => {
    if (!emailMfaToken) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await resendEmailOtp(emailMfaToken);
      if (res.mfa_token) setEmailMfaToken(res.mfa_token);
      setEmailResendCountdown(60);
      if (res.dev_otp) setEmailDevOtpHint(res.dev_otp);
      setSuccessMsg(res.message || 'A new verification code has been sent to your email.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setLoading(false);
    }
  }, [emailMfaToken, resendEmailOtp]);

  const handleSendPhoneOtp = useCallback(
    async (e?: React.SyntheticEvent) => {
      if (e) e.preventDefault();
      if (!phone || phone.trim().length < 10) {
        setError('Please enter a valid 10 digit mobile number.');
        return;
      }
      setError('');
      setSuccessMsg('');
      setLoading(true);
      try {
        const res = await authApi.phoneOtpSend(phone.trim());
        setOtpSent(true);
        setResendCountdown(60);
        if (res.dev_otp) setDevOtpHint(res.dev_otp);
        setSuccessMsg(res.message || 'Verification code sent to your mobile number.');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not send the verification code.');
      } finally {
        setLoading(false);
      }
    },
    [phone]
  );

  const handleVerifyPhoneOtp = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!otp || otp.trim().length < 6) {
        setError('Please enter the 6 digit code sent to your mobile.');
        return;
      }
      setError('');
      setSuccessMsg('');
      setLoading(true);
      try {
        const tokenRes = await loginWithPhoneOtp(phone.trim(), otp.trim());
        setSuccessMsg('Phone verified. Taking you through now.');
        routeByRole(tokenRes.role);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'That code is invalid or has expired.');
      } finally {
        setLoading(false);
      }
    },
    [phone, otp, loginWithPhoneOtp, routeByRole]
  );

  useEffect(() => {
    if (!user) return;
    routeByRole(user.role);
  }, [user, routeByRole]);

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
        setSuccessMsg('Password reset successfully. Please sign in with your new password.');
      } else {
        const data = await res.json().catch(() => ({}));
        setFpError(data.detail || 'Invalid or expired code. Please request a new one.');
      }
    } catch {
      setFpError('Network error. Please try again.');
    }
    setFpLoading(false);
  };

  const isLocked =
    error.toLowerCase().includes('locked') || error.toLowerCase().includes('429');

  const labelClass = 'mb-2 block text-xs font-medium uppercase tracking-wider text-ink-soft';
  const iconClass = 'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted';
  const toggleClass =
    'absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-ink';

  const primaryButtonClass =
    'flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-brand-dark active:scale-[0.99] disabled:opacity-50';

  const submitLabel = (busy: string, idle: string, Icon: typeof ArrowRight) =>
    loading ? (
      <>
        <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        {busy}
      </>
    ) : (
      <>
        {idle}
        <Icon size={16} aria-hidden="true" />
      </>
    );

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* Credibility panel */}
      <aside className="relative isolate flex shrink-0 flex-col justify-between overflow-hidden bg-[var(--ink-deep-2)] px-6 py-8 text-white sm:px-10 lg:w-[46%] lg:py-12 xl:w-[42%]">
        {/* The photograph is the subject of this panel, so it keeps real
            presence rather than being blurred down to a flat wash. */}
        <Image
          src="/images/about_logistics_hub.jpg"
          alt=""
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 46vw"
          className="-z-10 object-cover object-center opacity-45"
        />
        <div
          className="absolute inset-0 -z-10 bg-gradient-to-b from-[var(--ink-deep-2)]/85 via-[var(--ink-deep-2)]/70 to-[var(--ink-deep-2)]/95"
          aria-hidden="true"
        />

        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center transition-opacity hover:opacity-80"
          >
            <Logo size="sm" variant="light" />
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-normal text-emerald-100/70 transition-colors hover:text-white"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            Back to site
          </Link>
        </div>

        <div className="my-10 max-w-md lg:my-0">
          <p className="eyebrow mb-3 text-emerald-300">Trusted logistics partner</p>
          <h2 className="text-3xl font-medium leading-[1.15] tracking-tight sm:text-[2.5rem]">
            Ship anywhere.
            <br />
            <span className="gradient-text-accent">Track everything.</span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-emerald-100/75">
            Live rates from four global carriers, free doorstep pickup, and customs
            paperwork handled end to end.
          </p>

          <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-white/12 pt-6">
            {PROOF.map((item) => (
              <div key={item.label}>
                <dt className="text-xl font-medium tabular-nums text-white sm:text-2xl">{item.value}</dt>
                <dd className="mt-1 text-[11px] leading-snug text-emerald-100/60">
                  {item.label}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <p className="mb-3 text-[11px] font-normal uppercase tracking-[0.18em] text-emerald-100/50">
            Carrier partners
          </p>
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {CARRIERS.map((carrier) => (
              <li key={carrier} className="text-sm font-medium text-emerald-100/80">
                {carrier}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex flex-1 items-center justify-center bg-white px-5 py-12 sm:px-8">
        <motion.div variants={fadeUp} initial="hidden" animate="show" className="w-full max-w-sm">

          {/* ── FORGOT PASSWORD ─────────────────────────────────── */}
          {view === 'forgot' && (
            <>
              <button
                type="button"
                onClick={() => setView('login')}
                className="mb-5 flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back to sign in
              </button>
              <div className="mb-7">
                <p className="eyebrow mb-2">Account recovery</p>
                <h1 className="text-3xl font-medium tracking-tight text-ink">Reset password</h1>
                <p className="mt-1.5 text-sm font-normal text-ink-soft">
                  Enter your account email. We&apos;ll send a 12-character reset code.
                </p>
              </div>

              {fpError && (
                <div role="alert" className="mb-4 flex items-start gap-2 rounded-md bg-red-50 p-3.5 text-xs font-normal text-red-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{fpError}</span>
                </div>
              )}

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label htmlFor="fp-email" className={labelClass}>Email address</label>
                  <div className="relative">
                    <Mail size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="fp-email"
                      type="email"
                      required
                      autoFocus
                      autoComplete="email"
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      className={`${INPUT_CLASS} pl-12 pr-4`}
                      placeholder="you@example.com"
                    />
                  </div>
                </div>
                <button type="submit" disabled={fpLoading} className={primaryButtonClass}>
                  {fpLoading ? (
                    <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Sending…</>
                  ) : (
                    <>Send reset code <ArrowRight size={16} aria-hidden="true" /></>
                  )}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-ink-soft">
                Already have a code?{' '}
                <button
                  type="button"
                  onClick={() => setView('reset')}
                  className="font-medium text-brand hover:underline"
                >
                  Enter it here
                </button>
              </p>
            </>
          )}

          {/* ── RESET PASSWORD ──────────────────────────────────── */}
          {view === 'reset' && (
            <>
              <button
                type="button"
                onClick={() => setView('forgot')}
                className="mb-5 flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back
              </button>
              <div className="mb-7">
                <p className="eyebrow mb-2">Account recovery</p>
                <h1 className="text-3xl font-medium tracking-tight text-ink">Set new password</h1>
              </div>

              {fpMsg && (
                <div role="status" className="mb-4 flex items-start gap-2 rounded-md bg-emerald-50 p-3.5 text-xs font-normal text-emerald-900">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{fpMsg}</span>
                </div>
              )}
              {fpError && (
                <div role="alert" className="mb-4 flex items-start gap-2 rounded-md bg-red-50 p-3.5 text-xs font-normal text-red-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{fpError}</span>
                </div>
              )}

              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div>
                  <label htmlFor="rp-email" className={labelClass}>Email address</label>
                  <div className="relative">
                    <Mail size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="rp-email"
                      type="email"
                      required
                      value={fpEmail}
                      onChange={(e) => setFpEmail(e.target.value)}
                      className={`${INPUT_CLASS} pl-12 pr-4`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="rp-code" className={labelClass}>Reset code</label>
                  <div className="relative">
                    <KeyRound size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="rp-code"
                      type="text"
                      required
                      autoFocus
                      maxLength={12}
                      value={fpCode}
                      onChange={(e) => setFpCode(e.target.value.toUpperCase())}
                      className={`${INPUT_CLASS} pl-12 pr-4 font-mono tracking-widest`}
                      placeholder="E.g. A3F9C1E08B2D"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-ink-soft">Check your email for the 12-character code.</p>
                </div>

                <div>
                  <label htmlFor="rp-pw" className={labelClass}>New password</label>
                  <div className="relative">
                    <Lock size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="rp-pw"
                      type={fpShowPw ? 'text' : 'password'}
                      required
                      value={fpPw}
                      onChange={(e) => setFpPw(e.target.value)}
                      className={`${INPUT_CLASS} pl-12 pr-14`}
                      placeholder="Min. 8 characters"
                    />
                    <button
                      type="button"
                      onClick={() => setFpShowPw((s) => !s)}
                      aria-label={fpShowPw ? 'Hide password' : 'Show password'}
                      className={toggleClass}
                    >
                      {fpShowPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="rp-pw2" className={labelClass}>Confirm new password</label>
                  <div className="relative">
                    <Lock size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="rp-pw2"
                      type={fpShowPw ? 'text' : 'password'}
                      required
                      value={fpPwConfirm}
                      onChange={(e) => setFpPwConfirm(e.target.value)}
                      className={`${INPUT_CLASS} pl-12 pr-4`}
                      placeholder="Repeat password"
                    />
                  </div>
                </div>

                <button type="submit" disabled={fpLoading} className={`${primaryButtonClass} mt-2`}>
                  {fpLoading ? (
                    <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Updating…</>
                  ) : (
                    <>Set new password <ArrowRight size={16} aria-hidden="true" /></>
                  )}
                </button>
              </form>
            </>
          )}

          {/* ── EMAIL OTP VERIFICATION ─────────────────────────── */}
          {view === 'email_otp' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setView('login');
                  setError('');
                  setSuccessMsg('');
                }}
                className="mb-5 flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Back to sign in
              </button>
              <div className="mb-7">
                <p className="eyebrow mb-2">Two-step verification</p>
                <h1 className="text-3xl font-medium tracking-tight text-ink">Verify your email</h1>
                <p className="mt-1.5 text-sm font-normal text-ink-soft">
                  We sent a 6-digit verification code to <span className="font-semibold text-ink">{emailMfaTarget}</span>. Enter it below to sign in.
                </p>
              </div>

              {error && (
                <div role="alert" className="mb-4 flex items-start gap-2 rounded-md bg-red-50 p-3.5 text-xs font-normal text-red-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {successMsg && (
                <div role="status" className="mb-4 flex items-start gap-2 rounded-md bg-emerald-50 p-3.5 text-xs font-normal text-emerald-900">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleVerifyEmailOtp} className="space-y-4">
                {emailDevOtpHint && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setEmailOtp(emailDevOtpHint)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setEmailOtp(emailDevOtpHint); }}
                    className="mb-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between cursor-pointer hover:bg-emerald-100 transition-colors"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-700 text-white uppercase">DEV OTP</span>
                      <span>Code: <strong className="font-mono tracking-widest text-emerald-950 font-bold">{emailDevOtpHint}</strong></span>
                    </div>
                    <span className="text-[11px] underline font-semibold text-emerald-800">Click to autofill</span>
                  </div>
                )}

                <div>
                  <label htmlFor="login-email-otp" className={labelClass}>
                    6-digit verification code
                  </label>
                  <div className="relative">
                    <KeyRound size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="login-email-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      autoFocus
                      value={emailOtp}
                      onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ''))}
                      className={`${INPUT_CLASS} pl-12 pr-4 text-center font-mono text-xl tracking-[0.4em]`}
                      placeholder="000000"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  {emailResendCountdown > 0 ? (
                    <span className="text-ink-muted">
                      Resend code available in{' '}
                      <span className="tabular-nums font-semibold text-ink">{emailResendCountdown}</span>s
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResendEmailOtp}
                      className="font-medium text-brand hover:underline"
                    >
                      Resend code
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading || emailOtp.length < 6}
                  className={`${primaryButtonClass} mt-2`}
                >
                  {submitLabel('Verifying', 'Verify and sign in', CheckCircle2)}
                </button>
              </form>
            </>
          )}

          {/* ── LOGIN ───────────────────────────────────────────── */}
          {view === 'login' && (
          <>
          <div className="mb-7">
            <p className="eyebrow mb-2">Welcome back</p>
            <h1 className="text-3xl font-medium tracking-tight text-ink">Sign in</h1>
            <p className="mt-1.5 text-sm font-normal text-ink-soft">
              Access your shipments, wallet and documents.
            </p>
          </div>

          <div
            className="mb-6 flex rounded-md bg-[#F1F4F1] p-1"
            role="tablist"
            aria-label="Sign in method"
          >
            {(
              [
                ['password', 'Email', Mail],
                ['phone_otp', 'Mobile OTP', Phone],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={loginMethod === value}
                onClick={() => {
                  setLoginMethod(value);
                  setError('');
                  setSuccessMsg('');
                }}
                className={`flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-sm text-xs font-medium transition-colors ${
                  loginMethod === value
                    ? 'bg-white text-ink shadow-sm'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className={`mb-4 flex flex-col gap-2 rounded-md p-3.5 text-xs font-normal ${
                isLocked ? 'bg-[var(--brand-light)] text-[var(--brand-dark)]' : 'bg-red-50 text-red-800'
              }`}
            >
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
              {error.toLowerCase().includes('create an account') && (
                <div className="mt-1 pl-6">
                  <Link
                    href={`/register?${new URLSearchParams({
                      ...(redirectUrl ? { redirect: redirectUrl } : {}),
                      ...(phone ? { phone: phone.trim() } : {}),
                    }).toString()}`}
                    className="inline-flex items-center gap-1.5 font-medium underline decoration-2 underline-offset-2 text-brand hover:text-brand-dark"
                  >
                    Click here to create your account now <ArrowRight size={13} />
                  </Link>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-md bg-emerald-50 p-3.5 text-xs font-normal text-emerald-900"
            >
              <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {loginMethod === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-email" className={labelClass}>
                  Email address
                </label>
                <div className="relative">
                  <Mail size={18} className={iconClass} aria-hidden="true" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                    className={`${INPUT_CLASS} pl-12 pr-4`}
                    placeholder="you@example.com"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className={labelClass}>
                  Password
                </label>
                <div className="relative">
                  <Lock size={18} className={iconClass} aria-hidden="true" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    className={`${INPUT_CLASS} pl-12 pr-14`}
                    placeholder="Your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className={toggleClass}
                  >
                    {showPassword ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {/* Forgot password link */}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setView('forgot');
                    setFpEmail(form.email);
                    setFpError('');
                    setFpMsg('');
                    setError('');
                    setSuccessMsg('');
                  }}
                  className="text-xs font-medium text-brand hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" disabled={loading} className={`${primaryButtonClass} mt-2`}>
                {submitLabel('Signing in', 'Sign in', ArrowRight)}
              </button>
            </form>
          )}

          {loginMethod === 'phone_otp' && (
            <div className="space-y-4">
              {!otpSent ? (
                <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                  <div>
                    <label htmlFor="login-phone" className={labelClass}>
                      Mobile number
                    </label>
                    <div className="relative">
                      <span
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-normal text-ink-soft"
                        aria-hidden="true"
                      >
                        +91
                      </span>
                      <input
                        id="login-phone"
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={10}
                        autoComplete="tel-national"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                        aria-describedby="login-phone-hint"
                        className={`${INPUT_CLASS} pl-14 pr-4 tabular-nums tracking-wider`}
                        placeholder="9876543210"
                      />
                    </div>
                    <p id="login-phone-hint" className="mt-1.5 text-[11px] text-ink-soft">
                      We will send a 6 digit verification code by SMS.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || phone.length < 10}
                    className={primaryButtonClass}
                  >
                    {submitLabel('Sending code', 'Send verification code', ArrowRight)}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                  {devOtpHint && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setOtp(devOtpHint)}
                      onKeyDown={(e) => { if (e.key === 'Enter') setOtp(devOtpHint); }}
                      className="mb-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-900 text-xs flex items-center justify-between cursor-pointer hover:bg-amber-500/20 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-600 text-white uppercase">DEV OTP</span>
                        <span>Code: <strong className="font-mono tracking-widest">{devOtpHint}</strong></span>
                      </div>
                      <span className="text-[11px] underline font-semibold">Click to autofill</span>
                    </div>
                  )}

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <label
                        htmlFor="login-otp"
                        className="block text-xs font-medium uppercase tracking-wider text-ink-soft"
                      >
                        6 digit code
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtp('');
                          setDevOtpHint('');
                        }}
                        className="text-[11px] font-medium text-brand hover:underline"
                      >
                        Change number
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound size={18} className={iconClass} aria-hidden="true" />
                      <input
                        id="login-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        maxLength={6}
                        autoFocus
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                        className={`${INPUT_CLASS} pl-12 pr-4 text-center font-mono text-xl tracking-[0.4em]`}
                        placeholder="000000"
                      />
                    </div>
                  </div>

                  <div className="text-xs">
                    {resendCountdown > 0 ? (
                      <span className="text-ink-muted">
                        Resend available in{' '}
                        <span className="tabular-nums">{resendCountdown}</span>s
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendPhoneOtp}
                        className="font-medium text-brand hover:underline"
                      >
                        Resend code
                      </button>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otp.length < 6}
                    className={primaryButtonClass}
                  >
                    {submitLabel('Verifying', 'Verify and sign in', CheckCircle2)}
                  </button>
                </form>
              )}
            </div>
          )}

          <GoogleSSOButton text="Sign in with Google" />

              <p className="mt-7 border-t border-hairline pt-5 text-center text-xs text-ink-soft">
                Don&apos;t have an account?{' '}
                <Link
                  href={redirectUrl ? `/register?redirect=${encodeURIComponent(redirectUrl)}` : "/register"}
                  className="font-medium text-brand hover:underline"
                >
                  Create an account
                </Link>
              </p>

              <div className="mt-6 flex items-center justify-center gap-5 text-[11px] text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={13} aria-hidden="true" />
                  Secure sign in
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Globe2 size={13} aria-hidden="true" />
                  220+ countries
                </span>
              </div>
          </>
          )}
        </motion.div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F9FBF9]">
          <Loader2 className="animate-spin text-brand" size={28} />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
