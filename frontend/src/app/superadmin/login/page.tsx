'use client';

import { useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ShieldAlert, Lock, Mail, Loader2, ArrowRight, CheckCircle2 } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

export default function SuperAdminLoginPage() {
  const { login, user } = useAuth();
  const router = useRouter();

  const [form, setForm] = useState({ email: 'superadmin@uniex.in', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) return;
    if (user.role === 'superadmin') {
      router.push('/superadmin');
    }
  }, [user, router]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      const profile = await authApi.me();
      if (profile.role === 'superadmin') {
        router.push('/superadmin');
      } else {
        setError('Restricted access. Root Superadmin credentials required.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid Superadmin Credentials');
    } finally {
      setLoading(false);
    }
  }, [form, login, router]);

  return (
    <div className="min-h-screen bg-[#070B12] text-white font-sans flex items-center justify-center relative overflow-hidden px-4">
      {/* Background Glow */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <motion.div
        variants={fadeUp}
        initial="initial"
        animate="animate"
        className="w-full max-w-md bg-[#0F172A] border border-blue-900/50 rounded-3xl p-8 shadow-2xl relative z-10 space-y-6"
      >
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-blue-600/20 border border-blue-500/30 rounded-2xl mb-2 text-blue-400">
            <ShieldAlert size={28} />
          </div>
          <span className="inline-block text-[10px] font-bold tracking-widest uppercase bg-blue-500/20 text-blue-300 px-3 py-1 rounded-full border border-blue-500/30">
            Super Admin Control Tower
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Root Platform Login</h1>
          <p className="text-xs text-blue-200/70">
            Multi-tenant control, audit logs, global feature flags & platform system status.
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
            <label className="block text-xs font-semibold text-blue-200/80 mb-1.5 uppercase tracking-wider">
              Super Admin Email
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-400" />
              <input
                type="email"
                required
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                placeholder="superadmin@uniex.in"
                className="w-full bg-[#070B12] border border-blue-900/60 rounded-xl pl-10 pr-4 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-blue-200/80 mb-1.5 uppercase tracking-wider">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-400" />
              <input
                type="password"
                required
                value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })}
                placeholder="••••••••"
                className="w-full bg-[#070B12] border border-blue-900/60 rounded-xl pl-10 pr-4 py-3 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <>Sign In to Super Admin Tower <ArrowRight size={14} /></>}
          </button>
        </form>

        <div className="pt-4 border-t border-blue-900/50 text-center text-xs text-blue-200/50">
          Demo Superadmin: <code className="text-blue-300">superadmin@uniex.in</code> / <code className="text-blue-300">admin123456</code>
        </div>
      </motion.div>
    </div>
  );
}
