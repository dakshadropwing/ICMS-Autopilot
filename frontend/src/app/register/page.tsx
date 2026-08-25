'use client';

import { useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Loader2, ArrowRight, ShieldCheck, Mail, Lock, User, Phone } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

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
const STRENGTH_COLORS = ['', '#ef4444', '#f59e0b', '#3b82f6', '#10b981'];
const STRENGTH_BG     = ['', 'bg-red-500', 'bg-amber-400', 'bg-blue-500', 'bg-[#2C6E35]'];

function PasswordStrengthBar({ password }: { password: string }) {
  const score = scorePassword(password);
  if (!password) return null;
  return (
    <div className="mt-2">
      <div className="flex gap-1 h-1.5">
        {[1, 2, 3, 4].map(i => (
          <div
            key={i}
            className={`flex-1 rounded-full transition-all duration-300 ${
              score >= i ? STRENGTH_BG[score] : 'bg-gray-200'
            }`}
          />
        ))}
      </div>
      <p
        className="text-[10px] mt-1.5 font-semibold transition-colors uppercase tracking-wider"
        style={{ color: score > 0 ? STRENGTH_COLORS[score] : undefined }}
      >
        {STRENGTH_LABELS[score]}
        {score < 3 && password && (
          <span className="text-gray-400 font-medium normal-case tracking-normal ml-1">
            — add {score < 2 ? 'uppercase & numbers' : 'special characters'} to strengthen
          </span>
        )}
      </p>
    </div>
  );
}

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({
    email: '',
    password: '',
    confirm_password: '',
    full_name: '',
    phone: '',
  });
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);
  const [showPw, setShowPw]       = useState(false);
  const [showCPw, setShowCPw]     = useState(false);
  const [agreed, setAgreed]       = useState(false);

  const passwordScore = useMemo(() => scorePassword(form.password), [form.password]);
  const passwordsMatch = form.confirm_password
    ? form.password === form.confirm_password
    : null;

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirm_password) {
      setError('Passwords do not match.');
      return;
    }
    if (passwordScore < 2) {
      setError('Please choose a stronger password (add uppercase letters and numbers).');
      return;
    }

    setLoading(true);
    try {
      const { confirm_password, ...payload } = form;
      await register(payload);
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  }, [form, passwordScore, register, router]);

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-[#2C6E35] selection:text-white flex items-center justify-center relative overflow-hidden py-10">
      
      {/* ── BACKGROUND REAL-WORLD IMAGERY ─────────────────────────────── */}
      <div className="absolute inset-0 z-0">
        <Image
          src="https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=1600&q=85&auto=format&fit=crop"
          alt="Global Logistics Air Cargo"
          fill
          className="object-cover object-center opacity-40 scale-105 blur-[2px]"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/90 to-[#061408]/95" />
      </div>

      <div className="w-full max-w-md px-4 sm:px-6 relative z-10">
        <motion.div variants={fadeUp} initial="hidden" animate="show">

          {/* Header Title */}
          <div className="text-center mb-6">
            <Link href="/" className="inline-flex items-center justify-center w-12 h-12 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 mb-3 shadow-xl">
              <ShieldCheck size={24} className="text-amber-300" />
            </Link>
            <h1 className="text-3xl font-bold text-white tracking-wide mb-2">Create Account</h1>
            <p className="text-emerald-100/80 text-xs font-medium">Join UniEx to start shipping globally with 220+ countries.</p>
          </div>

          {/* Form Card */}
          <div className="bg-white rounded-3xl shadow-[var(--shadow-elevated)] p-6 sm:p-8 border border-gray-100 relative">
            
            {error && (
              <div className="mb-5 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-bold flex items-start gap-2">
                <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              
              {/* Full Name */}
              <div>
                <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">Full Name *</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><User size={18} /></span>
                  <input
                    type="text" required autoComplete="name"
                    value={form.full_name}
                    onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))}
                    className="w-full pl-12 pr-4 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white transition-all placeholder-gray-400"
                    placeholder="e.g. John Doe"
                  />
                </div>
              </div>

              {/* Email & Phone Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">Email *</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><Mail size={16} /></span>
                    <input
                      type="email" required autoComplete="email"
                      value={form.email}
                      onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                      className="w-full pl-11 pr-3 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white transition-all placeholder-gray-400"
                      placeholder="you@email.com"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">Phone</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><Phone size={16} /></span>
                    <input
                      type="tel" autoComplete="tel"
                      value={form.phone}
                      onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                      className="w-full pl-11 pr-3 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white transition-all placeholder-gray-400"
                      placeholder="+91 98765 43210"
                    />
                  </div>
                </div>
              </div>

              {/* Password */}
              <div>
                <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">Password *</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><Lock size={18} /></span>
                  <input
                    type={showPw ? 'text' : 'password'} required autoComplete="new-password" minLength={8}
                    value={form.password}
                    onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                    className="w-full pl-12 pr-12 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] bg-[#F9FBF9] hover:bg-white focus:bg-white transition-all placeholder-gray-400"
                    placeholder="Min. 8 characters"
                  />
                  <button type="button" onClick={() => setShowPw(s => !s)} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#2C6E35]">
                    {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <PasswordStrengthBar password={form.password} />
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">Confirm Password *</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"><Lock size={18} /></span>
                  <input
                    type={showCPw ? 'text' : 'password'} required autoComplete="new-password"
                    value={form.confirm_password}
                    onChange={e => setForm(f => ({ ...f, confirm_password: e.target.value }))}
                    className={`w-full pl-12 pr-12 py-3.5 border-2 rounded-2xl focus:outline-none focus:ring-4 text-base font-bold transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400 ${
                      passwordsMatch === false ? 'border-red-300 focus:ring-red-50 text-red-900'
                      : passwordsMatch === true ? 'border-[#C6E6C9] focus:ring-[#EAF5EB] text-[#2C6E35]'
                      : 'border-[#CBD2CB] focus:ring-[#EAF5EB] text-[#171A17]'
                    }`}
                    placeholder="Re-enter password"
                  />
                  <button type="button" onClick={() => setShowCPw(s => !s)} className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#2C6E35]">
                    {showCPw ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Terms checkbox */}
              <label className="flex items-start gap-2 cursor-pointer select-none mt-3">
                <input
                  type="checkbox" required
                  checked={agreed} onChange={e => setAgreed(e.target.checked)}
                  className="mt-1 accent-[#2C6E35] w-4 h-4 rounded"
                />
                <span className="text-xs text-[#565C56] font-medium leading-relaxed">
                  I agree to the <Link href="/terms" className="text-[#2C6E35] font-semibold hover:underline">Terms of Service</Link> and <Link href="/privacy" className="text-[#2C6E35] font-semibold hover:underline">Privacy Policy</Link>.
                </span>
              </label>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading || !agreed || passwordsMatch === false}
                className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 disabled:cursor-not-allowed text-white py-4 rounded-2xl font-bold transition-all text-base flex items-center justify-center gap-2 mt-4 shadow-lg hover:shadow-xl hover:-translate-y-1"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                {loading ? 'Creating account…' : 'Create Secure Account'}
              </button>
            </form>

            <p className="text-center text-xs text-[#565C56] mt-6 font-medium">
              Already have an account?{' '}
              <Link href="/login" className="text-[#2C6E35] font-semibold hover:underline">
                Sign in <ArrowRight size={12} className="inline -mt-0.5" />
              </Link>
            </p>
          </div>
          
        </motion.div>
      </div>
    </div>
  );
}
