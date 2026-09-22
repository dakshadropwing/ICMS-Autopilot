'use client';

import { useState, useCallback, useMemo, Suspense, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Phone,
  User,
  X,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';
import Logo from '@/components/Logo';

type StrengthLevel = 0 | 1 | 2 | 3 | 4;

function scorePassword(pw: string): StrengthLevel {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(score, 4) as StrengthLevel;
}

const STRENGTH_LABELS = ['', 'Weak', 'Fair', 'Good', 'Strong'];
const STRENGTH_TEXT = ['', 'text-red-600', 'text-[var(--brand-dark)]', 'text-[var(--brand-dark)]', 'text-brand'];
const STRENGTH_BG = ['', 'bg-red-500', 'bg-[var(--brand-light)]', 'bg-[var(--brand-primary)]', 'bg-brand'];

function PasswordStrengthBar({ password }: { password: string }) {
  const score = scorePassword(password);
  if (!password) return null;

  const advice = score < 2 ? 'Add uppercase letters and numbers' : 'Add a symbol to strengthen it';

  return (
    <div className="mt-2">
      <div className="flex h-1.5 gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`flex-1 rounded-full transition-colors duration-300 ${
              score >= i ? STRENGTH_BG[score] : 'bg-[#E1E6E1]'
            }`}
          />
        ))}
      </div>
      {/* The bar is decorative; this line carries the same meaning as text so
          strength is never conveyed by colour alone. */}
      <p className="mt-1.5 text-[11px]" aria-live="polite">
        <span className={`font-semibold uppercase tracking-wider ${STRENGTH_TEXT[score]}`}>
          {STRENGTH_LABELS[score]}
        </span>
        {score < 3 && <span className="ml-1 text-ink-muted">{advice}</span>}
      </p>
    </div>
  );
}

const INPUT_CLASS =
  'w-full rounded-md border bg-[#F9FBF9] py-3.5 text-sm text-ink transition-colors placeholder:text-ink-muted hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/40';

function RegisterContent() {
  const { register } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get('redirect');

  const [form, setForm] = useState({
    email: '',
    password: '',
    confirm_password: '',
    full_name: '',
    phone: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showCPw, setShowCPw] = useState(false);
  const [agreed, setAgreed] = useState(false);

  // Restore saved form draft from sessionStorage on mount
  useEffect(() => {
    try {
      const phoneParam = searchParams.get('phone');
      const saved = sessionStorage.getItem('uniex_register_draft');
      if (saved) {
        const parsed = JSON.parse(saved);
        setForm({
          email: parsed.email || '',
          password: parsed.password || '',
          confirm_password: parsed.confirm_password || '',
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

  const passwordScore = useMemo(() => scorePassword(form.password), [form.password]);
  const passwordsMatch = form.confirm_password
    ? form.password === form.confirm_password
    : null;

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');

      if (form.password !== form.confirm_password) {
        setError('Those passwords do not match.');
        return;
      }
      if (passwordScore < 2) {
        setError('Please choose a stronger password. Add uppercase letters and numbers.');
        return;
      }

      setLoading(true);
      try {
        const { confirm_password: _confirm, ...payload } = form;
        await register(payload);
        try {
          sessionStorage.removeItem('uniex_register_draft');
        } catch {}
        if (redirectUrl && redirectUrl.startsWith('/')) {
          router.push(redirectUrl);
        } else {
          router.push('/dashboard');
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'We could not create that account.');
      } finally {
        setLoading(false);
      }
    },
    [form, passwordScore, register, router, redirectUrl]
  );

  const labelClass = 'mb-2 block text-xs font-semibold uppercase tracking-wider text-ink-soft';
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
        <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/90 to-[#061408]/95" />
      </div>

      <div className="relative z-10 w-full max-w-md px-4 sm:px-6">
        <motion.div variants={fadeUp} initial="hidden" animate="show">
          <div className="mb-6 text-center">
            <Link href="/" className="mb-4 inline-flex" aria-label="UniEx home">
              <Logo size="md" variant="light" />
            </Link>
            <p className="eyebrow mb-2 justify-center text-emerald-300">Join UniEx</p>
            <h1 className="mb-2 text-3xl font-bold tracking-tight text-white">Create account</h1>
            <p className="text-xs font-medium text-emerald-100/80">
              Ship to 220 countries with rates from DHL, FedEx, UPS and Aramex.
            </p>
          </div>

          <div className="glass-strong rounded-2xl p-6 shadow-2xl sm:p-8">
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-md bg-red-50 p-3 text-xs font-medium text-red-800"
              >
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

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

              <div>
                <label htmlFor="reg-password" className={labelClass}>
                  Password <span aria-hidden="true">*</span>
                </label>
                <div className="relative">
                  <Lock size={18} className={iconClass} aria-hidden="true" />
                  <input
                    id="reg-password"
                    type={showPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                    style={{ borderColor: 'var(--border-default)' }}
                    className={`${INPUT_CLASS} pl-12 pr-14`}
                    placeholder="At least 8 characters"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((s) => !s)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showPw}
                    className={toggleClass}
                  >
                    {showPw ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
                <PasswordStrengthBar password={form.password} />
              </div>

              <div>
                <label htmlFor="reg-confirm" className={labelClass}>
                  Confirm password <span aria-hidden="true">*</span>
                </label>
                <div className="relative">
                  <Lock size={18} className={iconClass} aria-hidden="true" />
                  <input
                    id="reg-confirm"
                    type={showCPw ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={form.confirm_password}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, confirm_password: e.target.value }))
                    }
                    aria-invalid={passwordsMatch === false ? true : undefined}
                    aria-describedby={passwordsMatch === null ? undefined : 'reg-confirm-state'}
                    style={{
                      borderColor:
                        passwordsMatch === false
                          ? '#fca5a5'
                          : passwordsMatch === true
                            ? 'var(--brand-tint-border)'
                            : 'var(--border-default)',
                    }}
                    className={`${INPUT_CLASS} pl-12 pr-14`}
                    placeholder="Re-enter password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCPw((s) => !s)}
                    aria-label={showCPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showCPw}
                    className={toggleClass}
                  >
                    {showCPw ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
                {/* Match state was communicated by border colour alone. It now
                    carries an icon and a sentence too. */}
                {passwordsMatch !== null && (
                  <p
                    id="reg-confirm-state"
                    aria-live="polite"
                    className={`mt-1.5 flex items-center gap-1 text-[11px] font-medium ${
                      passwordsMatch ? 'text-brand' : 'text-red-600'
                    }`}
                  >
                    {passwordsMatch ? (
                      <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                    ) : (
                      <X size={12} strokeWidth={2.5} aria-hidden="true" />
                    )}
                    {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
                  </p>
                )}
              </div>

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
                  <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">
                    Terms of Service
                  </Link>{' '}
                  and{' '}
                  <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={loading || !agreed || passwordsMatch === false}
                className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-brand py-4 text-sm font-semibold text-white shadow-[var(--shadow-glow-brand)] transition-[background-color,transform] duration-150 hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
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

            <p className="mt-6 text-center text-xs text-ink-soft">
              Already have an account?{' '}
              <Link
                href={redirectUrl ? `/login?redirect=${encodeURIComponent(redirectUrl)}` : "/login"}
                className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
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
