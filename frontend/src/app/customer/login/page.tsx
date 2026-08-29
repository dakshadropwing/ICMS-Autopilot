'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { User, Lock, Mail, Loader2, ArrowRight, CheckCircle2 } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

export default function CustomerLoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({ email: 'jebakumar45@gmail.com', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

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
      const profile = await authApi.me();
      router.push('/customer');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid Credentials');
    } finally {
      setLoading(false);
    }
  }, [form, login, router]);

  return (
    <div className="min-h-screen bg-slate-900 text-white font-sans flex items-center justify-center relative overflow-hidden px-4">
      {/* Background Glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        variants={fadeUp}
        initial="initial"
        animate="animate"
        className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-3xl p-8 shadow-2xl relative z-10 space-y-6"
      >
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

        {error && (
          <div className="p-3 bg-red-900/30 border border-red-500/40 rounded-xl text-xs font-semibold text-red-200 flex items-center gap-2">
            <CheckCircle2 size={16} className="text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
              Email Address
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
              <input
                type="email"
                required
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                placeholder="customer@gmail.com"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-10 pr-4 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5 uppercase tracking-wider">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-400" />
              <input
                type="password"
                required
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-10 pr-4 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <>Sign In to Customer Hub <ArrowRight size={14} /></>}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-700/50 text-center text-xs text-slate-400">
          Demo Customer: <code className="text-emerald-300">jebakumar45@gmail.com</code> / <code className="text-emerald-300">admin123456</code>
        </div>
      </motion.div>
    </div>
  );
}
