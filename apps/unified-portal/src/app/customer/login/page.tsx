'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, getApiBaseUrl } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import {
  User, Lock, Mail, Loader2, ArrowRight, ArrowLeft,
  CheckCircle2, AlertCircle, Eye, EyeOff, KeyRound,
} from 'lucide-react';
import { fadeUp } from '@/lib/motion';

type View = 'login' | 'forgot' | 'reset';

const INPUT_CLASS =
  'w-full bg-[var(--ink-deep-2)] border border-white/10 rounded-xl pl-10 pr-4 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-brand';
const INPUT_CLASS_ICON_RIGHT =
  'w-full bg-[var(--ink-deep-2)] border border-white/10 rounded-xl pl-10 pr-11 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-brand';
const LABEL_CLASS = 'block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider';

export default function CustomerLoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [view, setView] = useState<View>('login');

  // ── Login state
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [successBanner, setSuccessBanner] = useState('');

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
    if (!user) return;
    if (user.role === 'customer' || user.role === 'superadmin') {
      router.push('/customer');
    }
  }, [user, router]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      await authApi.me();
      router.push('/customer');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid Credentials');
    } finally {
      setLoading(false);
    }
  }, [form, login, router]);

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
        setSuccessBanner('Password reset! Please sign in with your new password.');
      } else {
        const data = await res.json().catch(() => ({}));
        setFpError(data.detail || 'Invalid or expired code. Request a new one.');
      }
    } catch {
      setFpError('Network error. Please try again.');
    }
    setFpLoading(false);
  };

  return (
    <div className="min-h-screen bg-[var(--ink-deep-2)] text-white font-sans flex items-center justify-center relative overflow-hidden px-4">
      {/* Background glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-brand/10 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        variants={fadeUp}
        initial="initial"
        animate="animate"
        className="w-full max-w-md bg-[var(--ink-deep)] border border-white/10 rounded-3xl p-8 shadow-2xl relative z-10 space-y-6"
      >
        {/* ── FORGOT PASSWORD ─────────────────────────────────── */}
        {view === 'forgot' && (
          <>
            <button
              type="button"
              onClick={() => setView('login')}
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={14} />
              Back to sign in
            </button>

            <div className="text-center space-y-2">
              <div className="inline-flex items-center justify-center w-14 h-14 bg-emerald-600/20 border border-emerald-500/30 rounded-2xl mb-2 text-emerald-400">
                <Mail size={28} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Reset Password</h1>
              <p className="text-xs text-slate-300">
                Enter your account email. We&apos;ll send a 12-character reset code to your inbox.
              </p>
            </div>

            {fpError && (
              <div className="p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-xs font-semibold text-red-200 flex items-center gap-2">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                <span>{fpError}</span>
              </div>
            )}

            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <div>
                <label className={LABEL_CLASS}>Email Address</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    placeholder="you@example.com"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <button type="submit" disabled={fpLoading} className="btn-primary w-full shadow-lg">
                {fpLoading
                  ? <><Loader2 size={16} className="animate-spin" /> Sending…</>
                  : <>Send reset code <ArrowRight size={14} /></>
                }
              </button>
            </form>

            <p className="text-center text-xs text-slate-400">
              Already have a code?{' '}
              <button
                type="button"
                onClick={() => setView('reset')}
                className="font-semibold text-emerald-400 hover:underline"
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
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft size={14} />
              Back
            </button>

            <div className="text-center space-y-2">
              <div className="inline-flex items-center justify-center w-14 h-14 bg-emerald-600/20 border border-emerald-500/30 rounded-2xl mb-2 text-emerald-400">
                <Lock size={28} />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">Set New Password</h1>
              <p className="text-xs text-slate-300">Enter the code from your email and choose a new password.</p>
            </div>

            {fpMsg && (
              <div className="p-3 bg-emerald-900/30 border border-emerald-500/40 rounded-xl text-xs font-semibold text-emerald-200 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <span>{fpMsg}</span>
              </div>
            )}
            {fpError && (
              <div className="p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-xs font-semibold text-red-200 flex items-center gap-2">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                <span>{fpError}</span>
              </div>
            )}

            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <label className={LABEL_CLASS}>Email Address</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type="email"
                    required
                    value={fpEmail}
                    onChange={e => setFpEmail(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Reset Code</label>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type="text"
                    required
                    autoFocus
                    maxLength={12}
                    value={fpCode}
                    onChange={e => setFpCode(e.target.value.toUpperCase())}
                    placeholder="A3F9C1E08B2D"
                    className={`${INPUT_CLASS} font-mono tracking-widest`}
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">12-character code from your email.</p>
              </div>

              <div>
                <label className={LABEL_CLASS}>New Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type={fpShowPw ? 'text' : 'password'}
                    required
                    value={fpPw}
                    onChange={e => setFpPw(e.target.value)}
                    placeholder="Min. 8 characters"
                    className={INPUT_CLASS_ICON_RIGHT}
                  />
                  <button
                    type="button"
                    onClick={() => setFpShowPw(v => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {fpShowPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div>
                <label className={LABEL_CLASS}>Confirm New Password</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type={fpShowPw ? 'text' : 'password'}
                    required
                    value={fpPwConfirm}
                    onChange={e => setFpPwConfirm(e.target.value)}
                    placeholder="Repeat password"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <button type="submit" disabled={fpLoading} className="btn-primary w-full shadow-lg">
                {fpLoading
                  ? <><Loader2 size={16} className="animate-spin" /> Updating…</>
                  : <>Set new password <ArrowRight size={14} /></>
                }
              </button>
            </form>
          </>
        )}

        {/* ── LOGIN ───────────────────────────────────────────── */}
        {view === 'login' && (
          <>
            <div className="text-center space-y-2">
              <div className="inline-flex items-center justify-center w-14 h-14 bg-emerald-600/20 border border-emerald-500/30 rounded-2xl mb-2 text-emerald-400">
                <User size={28} />
              </div>
              <span className="inline-block text-[10px] font-bold tracking-widest uppercase bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full border border-emerald-500/30">
                Customer Express Portal
              </span>
              <h1 className="text-2xl font-bold tracking-tight">Customer Portal Sign In</h1>
              <p className="text-xs text-slate-300">
                Track active shipments, estimate shipping tariffs, and manage international express bookings.
              </p>
            </div>

            {successBanner && (
              <div className="p-3 bg-emerald-900/30 border border-emerald-500/40 rounded-xl text-xs font-semibold text-emerald-200 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                <span>{successBanner}</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-xs font-semibold text-red-200 flex items-center gap-2">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className={LABEL_CLASS}>Email Address</label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={e => setForm({ ...form, email: e.target.value })}
                    placeholder="customer@gmail.com"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Password</label>
                  <button
                    type="button"
                    onClick={() => { setView('forgot'); setFpEmail(form.email); setFpError(''); setFpMsg(''); setSuccessBanner(''); }}
                    className="text-[11px] font-semibold text-emerald-400 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={form.password}
                    onChange={e => setForm({ ...form, password: e.target.value })}
                    placeholder="••••••••"
                    className={INPUT_CLASS_ICON_RIGHT}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(v => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full shadow-lg">
                {loading
                  ? <><Loader2 size={16} className="animate-spin" /> Signing in…</>
                  : <>Sign In to Customer Hub <ArrowRight size={14} /></>
                }
              </button>
            </form>

            <div className="pt-4 border-t border-white/10 text-center text-xs text-slate-400">
              Demo Customer: <code className="text-emerald-300">jebakumar45@gmail.com</code> / <code className="text-emerald-300">admin123456</code>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
