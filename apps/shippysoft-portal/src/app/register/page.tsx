'use client';

import { useState, useCallback, Suspense, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';
import Logo from '@/components/Logo';
import { getApiBaseUrl } from '@/lib/api';
import OTPVerification from '@/components/OTPVerification';

function GoogleSSOButton({ text = 'Sign up with Google' }: { text?: string }) {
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
          or sign up with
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

const INPUT_CLASS =
  'w-full min-h-11 rounded-xl border bg-[#F9FBF9] py-3.5 text-sm text-ink transition-colors placeholder:text-ink-muted hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/40';

function RegisterContent() {
  const { register, completeEmailOtp, resendEmailOtp } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect');

  const [form, setForm] = useState({
    email: '',
    full_name: '',
    phone: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // ── Email OTP verification step
  const [step, setStep] = useState<'form' | 'verify_otp'>('form');
  const [mfaToken, setMfaToken] = useState('');
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setTimeout(() => setResendCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  useEffect(() => {
    const err = searchParams.get('error');
    if (err) {
      setError(decodeURIComponent(err));
    }
  }, [searchParams]);

  // Restore saved form draft from sessionStorage on mount
  useEffect(() => {
    try {
      const phoneParam = searchParams.get('phone');
      const saved = sessionStorage.getItem('uniex_register_draft');
      if (saved) {
        const parsed = JSON.parse(saved);
        setForm({
          email: parsed.email || '',
          full_name: parsed.full_name || '',
          phone: phoneParam || parsed.phone || '',
        });
        if (typeof parsed.agreed === 'boolean') {
          setAgreed(parsed.agreed);
        }
      } else if (phoneParam) {
        setForm((f) => ({ ...f, phone: phoneParam }));
      }
    } catch {}
  }, [searchParams]);

  // Save form draft to sessionStorage on every change
  useEffect(() => {
    try {
      sessionStorage.setItem(
        'uniex_register_draft',
        JSON.stringify({ ...form, agreed })
      );
    } catch {}
  }, [form, agreed]);


  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');

      setLoading(true);
      try {
        const res = await register(form);
        if (res.mfa_required && res.mfa_token) {
          setMfaToken(res.mfa_token);
          setRegisteredEmail(res.email || form.email);
          if (res.dev_otp) setDevOtpHint(res.dev_otp);
          setResendCountdown(60);
          setStep('verify_otp');
        } else {
          try {
            sessionStorage.removeItem('uniex_register_draft');
          } catch {}
          if (redirectUrl && redirectUrl.startsWith('/')) {
            router.push(redirectUrl);
          } else {
            router.push('/dashboard');
          }
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'We could not create that account.');
      } finally {
        setLoading(false);
      }
    },
    [form, register, router, redirectUrl]
  );

  const verifyCode = useCallback(
    async (code: string) => {
      try {
        await completeEmailOtp(mfaToken, code.trim());
      } catch (err) {
        throw err instanceof Error ? err : new Error('Invalid or expired code.');
      }
    },
    [mfaToken, completeEmailOtp]
  );

  // Runs after the card's success animation has played.
  const finishRegistration = useCallback(() => {
    try {
      sessionStorage.removeItem('uniex_register_draft');
    } catch {}
    if (redirectUrl && redirectUrl.startsWith('/')) {
      router.push(redirectUrl);
    } else {
      router.push('/dashboard');
    }
  }, [redirectUrl, router]);

  const handleResendOtp = useCallback(async () => {
    if (!mfaToken) return;
    setError('');
    setLoading(true);
    try {
      const res = await resendEmailOtp(mfaToken);
      setResendCountdown(60);
      if (res.dev_otp) setDevOtpHint(res.dev_otp);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not resend verification code.');
    } finally {
      setLoading(false);
    }
  }, [mfaToken, resendEmailOtp]);

  const labelClass = 'mb-2 block text-xs font-medium uppercase tracking-wider text-ink-soft';
  const iconClass =
    'pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted';
  const toggleClass =
    'absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted transition-colors hover:text-brand';

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-white py-10 font-sans selection:bg-brand selection:text-white">
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/tungart7-truck-8656658_1920.jpg"
          alt=""
          fill
          sizes="100vw"
          className="scale-105 object-cover object-center opacity-40 blur-[2px]"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071328]/95 via-[#0B192C]/90 to-[#071328]/95" />
      </div>

      <div className="relative z-10 w-full max-w-md px-4 sm:px-6">
        <motion.div variants={fadeUp} initial="hidden" animate="show">
          <div className="mb-6 text-center">
            <Link href="/" className="mb-4 inline-flex" aria-label="Shippy Soft home">
              <Logo size="md" variant="light" />
            </Link>
            <p className="text-xs uppercase tracking-wider font-bold text-amber-400 mb-2">
              {step === 'verify_otp' ? 'Step 2 of 2' : 'Join Shippy Soft'}
            </p>
            <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-white font-display">
              {step === 'verify_otp' ? 'Verify your account' : 'Create account'}
            </h1>
            <p className="text-xs font-normal text-blue-100/80">
              {step === 'verify_otp'
                ? form.phone.trim()
                  ? 'We sent the same code to your email and your mobile. Enter it once to activate your account.'
                  : 'Confirm your email address to activate your account.'
                : 'Instant multi-carrier rate arbitrage across DHL, FedEx, UPS and Aramex.'}
            </p>
          </div>

          <div className="glass-strong rounded-2xl p-6 shadow-2xl sm:p-8">
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-md bg-red-50 p-3 text-xs font-normal text-red-800"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {step === 'verify_otp' ? (
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink transition-colors"
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  Back to edit details
                </button>

                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-ink">Enter confirmation code</h2>
                  <p className="mt-1 text-xs font-normal text-ink-soft">
                    We sent a 6-digit code to <span className="font-semibold text-ink">{registeredEmail}</span>. Enter it below to activate your account.
                  </p>
                </div>

                {process.env.NODE_ENV === 'development' && devOtpHint && (
                  <div className="flex items-center justify-between rounded-xl bg-blue-50 px-3.5 py-2.5 text-xs font-normal text-blue-900 border border-blue-200">
                    <span className="font-bold">Dev Test Code:</span>
                    <span className="rounded-lg bg-white px-2.5 py-0.5 font-mono text-sm font-bold tracking-widest text-amber-600 shadow-sm border border-amber-300">
                      {devOtpHint}
                    </span>
                  </div>
                )}

                <OTPVerification
                  id="reg-otp"
                  length={6}
                  title={form.phone.trim() ? 'Verify your email or mobile' : 'Verify your email'}
                  subtitle={
                    form.phone.trim()
                      ? 'We sent the same 6-digit code to your email and mobile. Your account is created as soon as it is entered.'
                      : 'We sent a 6-digit code to your email. Your account is created as soon as it is entered.'
                  }
                  successSubtitle="Your account is ready."
                  resendIn={resendCountdown}
                  onResend={handleResendOtp}
                  onVerify={verifyCode}
                  onVerified={finishRegistration}
                />
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className={labelClass}>
                    Full name <span aria-hidden="true">*</span>
                  </label>
                  <div className="relative">
                    <User size={18} className={iconClass} aria-hidden="true" />
                    <input
                      id="reg-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={form.full_name}
                      onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                      style={{ borderColor: 'var(--border-default)' }}
                      className={`${INPUT_CLASS} pl-12 pr-4`}
                      placeholder="As it appears on your ID"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="reg-email" className={labelClass}>
                      Email <span aria-hidden="true">*</span>
                    </label>
                    <div className="relative">
                      <Mail size={16} className={iconClass} aria-hidden="true" />
                      <input
                        id="reg-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                        style={{ borderColor: 'var(--border-default)' }}
                        className={`${INPUT_CLASS} pl-11 pr-3`}
                        placeholder="you@email.com"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="reg-phone" className={labelClass}>
                      Phone
                    </label>
                    <div className="relative">
                      <Phone size={16} className={iconClass} aria-hidden="true" />
                      <input
                        id="reg-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={form.phone}
                        onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                        style={{ borderColor: 'var(--border-default)' }}
                        className={`${INPUT_CLASS} pl-11 pr-3`}
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>
                </div>

                <p className="rounded-md bg-[#F1F4F1] px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
                  No password to remember. We will email you a one-time code to verify your address, and you can sign in the same way any time.
                </p>

                <label className="mt-3 flex cursor-pointer select-none items-start gap-2.5">
                  <input
                    type="checkbox"
                    required
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-brand"
                  />
                  <span className="text-xs leading-relaxed text-ink-soft">
                    I agree to the{' '}
                    <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-brand hover:underline">
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading || !agreed}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand py-4 text-sm font-medium text-white shadow-[var(--shadow-glow-brand)] transition-[background-color,transform] duration-150 hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                      Creating account
                    </>
                  ) : (
                    'Create account'
                  )}
                </button>
              </form>
            )}

            {step === 'form' && <GoogleSSOButton text="Sign up with Google" />}

            <p className="mt-6 text-center text-xs text-ink-soft">
              Already have an account?{' '}
              <Link
                href={redirectUrl ? `/login?redirect=${encodeURIComponent(redirectUrl)}` : "/login"}
                className="inline-flex items-center gap-1 font-medium text-brand hover:underline"
              >
                Sign in
                <ArrowRight size={12} aria-hidden="true" />
              </Link>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-white">
          <Loader2 className="animate-spin text-brand" size={28} />
        </div>
      }
    >
      <RegisterContent />
    </Suspense>
  );
}
