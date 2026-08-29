'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Loader2, ArrowRight, ShieldCheck, Mail, Lock } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

// Field staff have no place in /dashboard (customer view) or /admin (which
// gates them out), so they land on the rider portal instead.
const FIELD_ROLES = ['pickup_executive', 'driver'];

export default function LoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();
  // Only redirect off the back of THIS page's submit -- an already-signed-in
  // visitor should still see the form, as before.
  const justLoggedIn = useRef(false);

  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [failCount, setFailCount] = useState(0);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      const profile = await authApi.me();
      if (profile.role === 'superadmin') {
        router.push('/superadmin');
      } else if (profile.role === 'admin') {
        router.push('/admin');
      } else if (profile.role === 'pickup_executive' || profile.role === 'driver') {
        router.push('/pickup-executive');
      } else {
        router.push('/customer');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setError(msg);
      setFailCount(prev => prev + 1);
    } finally {
      setLoading(false);
    }
  }, [form, login, router]);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'superadmin') {
      router.push('/superadmin');
    } else if (user.role === 'admin') {
      router.push('/admin');
    } else if (user.role === 'pickup_executive' || user.role === 'driver') {
      router.push('/pickup-executive');
    } else {
      router.push('/customer');
    }
  }, [user, router]);

  const isLocked = error.toLowerCase().includes('locked') || error.toLowerCase().includes('429');

  return (
    <div className="min-h-screen bg-white font-sans selection:bg-[#2C6E35] selection:text-white flex items-center justify-center relative overflow-hidden">
      
      {/* ── BACKGROUND REAL-WORLD IMAGERY ─────────────────────────────── */}
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/about_logistics_hub.jpg"
          alt="Global Logistics Air Cargo"
          fill
          className="object-cover object-center opacity-40 scale-105 blur-[2px]"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#071709]/95 via-[#0C2510]/90 to-[#061408]/95" />
      </div>

      <div className="w-full max-w-md px-4 sm:px-6 relative z-10 py-12">
        <motion.div variants={fadeUp} initial="hidden" animate="show">

          {/* Header Title */}
          <div className="text-center mb-8">
            <Link href="/" className="inline-flex items-center justify-center w-14 h-14 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 mb-4 shadow-xl">
              <ShieldCheck size={28} className="text-amber-300" />
            </Link>
            <h1 className="text-3xl font-bold text-white tracking-wide mb-2">Welcome Back</h1>
            <p className="text-emerald-100/80 text-sm font-medium">Access your UniEx dashboard to manage shipments, track AWBs, and view invoices.</p>
          </div>

          {/* Form Card */}
          <div className="bg-white rounded-3xl shadow-[var(--shadow-elevated)] p-6 sm:p-8 border border-gray-100 relative">
            
            {/* Error banner */}
            {error && (
              <div className={`mb-5 p-3 rounded-xl text-xs font-bold flex items-start gap-2 ${
                isLocked
                  ? 'bg-orange-50 border border-orange-200 text-orange-800'
                  : 'bg-red-50 border border-red-200 text-red-700'
              }`}>
                <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Warning after multiple failures */}
            {failCount >= 3 && !isLocked && (
              <div className="mb-4 p-3 bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-xl text-xs font-bold flex items-start gap-2">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                {5 - failCount} attempt{5 - failCount !== 1 ? 's' : ''} remaining before account lock.
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email */}
              <div>
                <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">
                  Email Address
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                    <Mail size={18} />
                  </span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full pl-12 pr-4 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400"
                    placeholder="you@example.com"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider">Password</label>
                  <span className="text-[11px] text-gray-400 font-bold uppercase tracking-wider cursor-not-allowed select-none" title="Coming soon">
                    Forgot?
                  </span>
                </div>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                    <Lock size={18} />
                  </span>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={form.password}
                    onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                    className="w-full pl-12 pr-12 py-3.5 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-bold text-[#171A17] transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(s => !s)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#2C6E35] transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading || isLocked}
                className="w-full bg-[#2C6E35] hover:bg-[#1A4A22] disabled:opacity-60 disabled:cursor-not-allowed text-white py-4 rounded-2xl font-bold transition-all text-base flex items-center justify-center gap-2 mt-4 shadow-lg hover:shadow-xl hover:-translate-y-1"
              >
                {loading ? <Loader2 size={16} className="animate-spin" /> : null}
                {isLocked ? 'Account Locked' : (loading ? 'Authenticating…' : 'Sign In securely')}
              </button>
            </form>

            <p className="text-center text-xs text-[#565C56] mt-6 font-medium">
              New to UniEx?{' '}
              <Link href="/register" className="text-[#2C6E35] font-semibold hover:underline">
                Create an account <ArrowRight size={12} className="inline -mt-0.5" />
              </Link>
            </p>
          </div>

          <p className="text-center text-xs text-white/50 mt-6 font-medium flex items-center justify-center gap-1.5">
            <ShieldCheck size={14} /> 256-bit encrypted secure login
          </p>

        </motion.div>
      </div>
    </div>
  );
}
