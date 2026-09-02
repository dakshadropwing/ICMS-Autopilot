'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';

const INPUT_CLASS =
  'w-full rounded-md border border-white/15 bg-white/[0.07] py-3 text-sm text-white transition-colors placeholder:text-white/45 hover:bg-white/10 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-300/50 focus:border-emerald-300/50';

export default function LoginPage() {
  const { login, loginWithPhoneOtp, user } = useAuth();
  const router = useRouter();

  const [loginMethod, setLoginMethod] = useState<'password' | 'phone_otp'>('password');

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState('');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setTimeout(() => setResendCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  const routeByRole = useCallback(
    (role: string) => {
      if (role === 'superadmin') {
        router.push('/super-admin');
      } else if (role === 'admin' || role === 'operations' || role === 'finance') {
        router.push('/admin');
      } else if (role === 'pickup_executive' || role === 'driver') {
        router.push('/delivery');
      } else {
        router.push('/customer');
      }
    },
    [router]
  );

  const handlePasswordSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setSuccessMsg('');
      setLoading(true);
      try {
        await login(form);
        const profile = await authApi.me();
        routeByRole(profile.role);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Login failed');
      } finally {
        setLoading(false);
      }
    },
    [form, login, routeByRole]
  );

  const handleSendPhoneOtp = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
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

  const isLocked =
    error.toLowerCase().includes('locked') || error.toLowerCase().includes('429');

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

  const primaryButtonClass =
    'flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand px-4 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-brand-dark active:scale-[0.99] disabled:opacity-50';

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#0A1D0D] font-sans selection:bg-brand selection:text-white">
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/about_logistics_hub.jpg"
          alt=""
          fill
          className="scale-105 object-cover object-center opacity-40 blur-[2px]"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/90 to-[#061408]/95" />
      </div>

      <div className="relative z-10 w-full max-w-md px-4 py-12 sm:px-6">
        <motion.div variants={fadeUp} initial="hidden" animate="show">
          <div className="mb-6 text-center">
            <Link
              href="/"
              className="glass-dark mb-3 inline-flex h-14 w-14 items-center justify-center rounded-2xl transition-transform hover:scale-105"
              aria-label="UniEx home"
            >
              <ShieldCheck size={28} className="text-amber-300" aria-hidden="true" />
            </Link>
            <h1 className="mb-1.5 text-3xl font-bold tracking-tight text-white">UniEx ICMS</h1>
            <p className="text-sm text-emerald-100/80">
              International Courier Management System
            </p>
          </div>

          {/* Dark glass, not light. A light panel over this hero composites to
              a flat pale slab: too opaque to refract the imagery, too washed to
              read as a card. Dark glass keeps the photograph legible through it
              and gives the white form text a high-contrast ground. */}
          <div className="glass-dark-strong rounded-2xl p-6 sm:p-8">
            <div
              className="mb-6 flex rounded-lg bg-black/20 p-1"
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
                  className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
                    loginMethod === value
                      ? 'bg-white/15 text-white shadow-sm'
                      : 'text-emerald-100/70 hover:text-white'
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
                className={`mb-4 flex items-start gap-2 rounded-md border p-3.5 text-xs font-medium ${
                  isLocked
                    ? 'border-orange-400/30 bg-orange-500/15 text-orange-100'
                    : 'border-red-400/30 bg-red-500/15 text-red-100'
                }`}
              >
                {/* Was a ShieldCheck, which reads as reassurance on a failure. */}
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2 rounded-md border border-emerald-400/30 bg-emerald-500/15 p-3.5 text-xs font-medium text-emerald-100"
              >
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            {loginMethod === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-2 block text-xs font-semibold uppercase tracking-wider text-emerald-100/70"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-100/50"
                      aria-hidden="true"
                    />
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
                  <label
                    htmlFor="login-password"
                    className="mb-2 block text-xs font-semibold uppercase tracking-wider text-emerald-100/70"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-100/50"
                      aria-hidden="true"
                    />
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
                    {/* Was tabIndex={-1}, which put this out of reach for anyone
                        navigating by keyboard. */}
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-emerald-100/60 transition-colors hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff size={18} aria-hidden="true" />
                      ) : (
                        <Eye size={18} aria-hidden="true" />
                      )}
                    </button>
                  </div>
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
                      <label
                        htmlFor="login-phone"
                        className="mb-2 block text-xs font-semibold uppercase tracking-wider text-emerald-100/70"
                      >
                        Mobile number
                      </label>
                      <div className="relative">
                        <span
                          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-medium text-emerald-100/70"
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
                      <p id="login-phone-hint" className="mt-1.5 text-[11px] text-emerald-100/60">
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
                      <div className="flex items-center justify-between rounded-md border border-emerald-400/25 bg-emerald-500/12 px-3.5 py-2.5 text-xs font-medium text-emerald-100">
                        <span>Test code</span>
                        <span className="rounded-sm border border-emerald-300/40 bg-black/30 px-2.5 py-0.5 font-mono text-sm tracking-widest text-white">
                          {devOtpHint}
                        </span>
                      </div>
                    )}

                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <label
                          htmlFor="login-otp"
                          className="block text-xs font-semibold uppercase tracking-wider text-ink-soft"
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
                          className="text-[11px] font-semibold text-emerald-300 hover:underline"
                        >
                          Change number
                        </button>
                      </div>
                      <div className="relative">
                        <KeyRound
                          size={18}
                          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-emerald-100/50"
                          aria-hidden="true"
                        />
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
                          style={{ borderColor: 'rgb(110 231 143 / 0.5)' }}
                          className={`${INPUT_CLASS} pl-12 pr-4 text-center font-mono text-xl tracking-[0.4em]`}
                          placeholder="000000"
                        />
                      </div>
                    </div>

                    <div className="text-xs">
                      {resendCountdown > 0 ? (
                        <span className="text-emerald-100/60">
                          Resend available in{' '}
                          <span className="tabular-nums">{resendCountdown}</span>s
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSendPhoneOtp}
                          className="font-semibold text-brand hover:underline"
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

            <div
              className="mt-6 border-t border-white/12 pt-5 text-center text-xs text-emerald-100/70"
            >
              Don&apos;t have an account?{' '}
              <Link href="/register" className="font-semibold text-emerald-300 hover:underline">
                Create an account
              </Link>
            </div>
          </div>

          {/*
           * A line here previously read "Protected by enterprise RBAC security
           * & 256-bit encryption." RBAC is not encryption, the bit count
           * describes nothing this page controls, and neither claim is
           * verifiable by the reader. Unsubstantiated security copy on a login
           * screen is worse than none, so it is gone.
           */}
        </motion.div>
      </div>
    </div>
  );
}
