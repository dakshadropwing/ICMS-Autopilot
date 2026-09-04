'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';

export default function LoginPage() {
  const { login, user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);

  useEffect(() => {
    if (!authLoading && user?.role === 'superadmin') {
      router.replace('/');
    }
  }, [user, authLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      router.replace('/');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--bg)' }}>
      {/* Left panel — branding */}
      <div
        className="hidden lg:flex lg:w-[400px] xl:w-[440px] flex-col justify-between p-12 shrink-0"
        style={{ background: 'var(--surface-subtle)', borderRight: '1px solid var(--border)' }}
      >
        <div>
          <div className="flex items-center gap-3 mb-12">
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center"
              style={{ background: 'var(--accent-light)', border: '1px solid var(--accent-border)' }}
            >
              <ShieldCheck size={18} style={{ color: 'var(--accent)' }} />
            </div>
            <div>
              <div className="text-base font-bold leading-none" style={{ color: 'var(--text-1)' }}>
                {process.env.NEXT_PUBLIC_PLATFORM_NAME || 'UNiEx'}
              </div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--text-3)' }}>Super Admin</div>
            </div>
          </div>

          <h2 className="text-2xl font-semibold mb-3 leading-tight" style={{ color: 'var(--text-1)' }}>
            Platform Administration
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--text-3)' }}>
            Centralized control for tenants, billing, features, and platform health. Restricted to authorized super administrators.
          </p>
        </div>

        <div className="space-y-3">
          {['Tenant management', 'Subscription billing', 'Feature flags', 'Audit logging'].map(f => (
            <div key={f} className="flex items-center gap-2.5">
              <div
                className="w-5 h-5 rounded flex items-center justify-center shrink-0"
                style={{ background: 'var(--border)', border: '1px solid var(--border-strong)' }}
              >
                <span className="text-xs" style={{ color: 'var(--text-2)' }}>✓</span>
              </div>
              <span className="text-sm" style={{ color: 'var(--text-3)' }}>{f}</span>
            </div>
          ))}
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
              {process.env.NEXT_PUBLIC_PLATFORM_NAME || 'UNiEx'} Super Admin
            </span>
          </div>

          <div className="mb-8">
            <h1 className="text-2xl font-bold" style={{ color: 'var(--text-1)' }}>Sign in</h1>
            <p className="text-sm mt-1" style={{ color: 'var(--text-3)' }}>
              Enter your credentials to access the admin console
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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
              <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text-2)' }}>
                Password
              </label>
              <div className="relative">
                <input
                  className="input pr-10"
                  type={showPw ? 'text' : 'password'}
                  placeholder="••••••••"
                  value={form.password}
                  onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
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

            {error && (
              <div
                className="text-sm px-3 py-2.5 rounded-md border"
                style={{
                  background: 'var(--error-bg)',
                  color: 'var(--error-text)',
                  borderColor: 'var(--error-border)',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full justify-center py-2.5 mt-2"
            >
              {loading && <Loader2 size={14} className="animate-spin" />}
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="text-xs text-center mt-8" style={{ color: 'var(--text-4)' }}>
            Restricted system. Unauthorized access is prohibited.
          </p>
        </div>
      </div>
    </div>
  );
}
