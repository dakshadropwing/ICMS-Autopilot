'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Loader2, ArrowRight, ShieldCheck, Mail, Lock, Phone, KeyRound, CheckCircle2 } from 'lucide-react';
import { fadeUp } from '@/lib/motion';

export default function LoginPage() {
  const { login, loginWithPhoneOtp, user } = useAuth();
  const router = useRouter();

  // Tab state: 'password' | 'phone_otp'
  const [loginMethod, setLoginMethod] = useState<'password' | 'phone_otp'>('password');

  // Password Form State
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);

  // Phone OTP State
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState('');

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [failCount, setFailCount] = useState(0);

  // OTP Countdown timer
  useEffect(() => {
    let timer: any;
    if (resendCountdown > 0) {
      timer = setTimeout(() => setResendCountdown(c => c - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [resendCountdown]);

  const routeByRole = useCallback((role: string) => {
    if (role === 'superadmin') {
      router.push('/super-admin');
    } else if (role === 'admin' || role === 'operations' || role === 'finance') {
      router.push('/admin');
    } else if (role === 'pickup_executive' || role === 'driver') {
      router.push('/delivery');
    } else {
      router.push('/customer');
    }
  }, [router]);

  // Standard Password Login
  const handlePasswordSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      await login(form);
      const profile = await authApi.me();
      routeByRole(profile.role);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setError(msg);
      setFailCount(prev => prev + 1);
    } finally {
      setLoading(false);
    }
  }, [form, login, routeByRole]);

  // Request SMS OTP
  const handleSendPhoneOtp = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone || phone.trim().length < 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await authApi.phoneOtpSend(phone.trim());
      setOtpSent(true);
      setResendCountdown(60);
      if (res.dev_otp) {
        setDevOtpHint(res.dev_otp);
      }
      setSuccessMsg(res.message || 'OTP sent successfully to your mobile number.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send SMS OTP';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [phone]);

  // Verify Phone OTP & Login
  const handleVerifyPhoneOtp = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp || otp.trim().length < 6) {
      setError('Please enter the 6-digit OTP received on your mobile.');
      return;
    }
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const tokenRes = await loginWithPhoneOtp(phone.trim(), otp.trim());
      setSuccessMsg('Phone verified successfully! Redirecting...');
      routeByRole(tokenRes.role);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Invalid or expired OTP code.';
      setError(msg);
      setFailCount(prev => prev + 1);
    } finally {
      setLoading(false);
    }
  }, [phone, otp, loginWithPhoneOtp, routeByRole]);

  useEffect(() => {
    if (!user) return;
    routeByRole(user.role);
  }, [user, routeByRole]);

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
          <div className="text-center mb-6">
            <Link href="/" className="inline-flex items-center justify-center w-14 h-14 bg-white/10 backdrop-blur-md rounded-2xl border border-white/20 mb-3 shadow-xl hover:scale-105 transition-transform">
              <ShieldCheck size={28} className="text-amber-300" />
            </Link>
            <h1 className="text-3xl font-extrabold text-white tracking-wide mb-1.5">UniEx ICMS</h1>
            <p className="text-emerald-100/80 text-sm font-medium">International Courier Management System</p>
          </div>

          {/* Form Card */}
          <div className="bg-white rounded-3xl shadow-2xl p-6 sm:p-8 border border-gray-100 relative">
            
            {/* Login Method Tabs */}
            <div className="flex bg-gray-100 p-1 rounded-2xl mb-6">
              <button
                type="button"
                onClick={() => { setLoginMethod('password'); setError(''); setSuccessMsg(''); }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  loginMethod === 'password'
                    ? 'bg-white text-[#171A17] shadow-sm font-extrabold'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <Mail size={14} />
                Email / Password
              </button>
              <button
                type="button"
                onClick={() => { setLoginMethod('phone_otp'); setError(''); setSuccessMsg(''); }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                  loginMethod === 'phone_otp'
                    ? 'bg-[#2C6E35] text-white shadow-sm font-extrabold'
                    : 'text-gray-500 hover:text-gray-800'
                }`}
              >
                <Phone size={14} />
                Mobile SMS OTP
              </button>
            </div>

            {/* Error banner */}
            {error && (
              <div className={`mb-4 p-3.5 rounded-xl text-xs font-bold flex items-start gap-2 ${
                isLocked
                  ? 'bg-orange-50 border border-orange-200 text-orange-800'
                  : 'bg-red-50 border border-red-200 text-red-700'
              }`}>
                <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Success banner */}
            {successMsg && (
              <div className="mb-4 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 text-emerald-600 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Tab 1: Password Login */}
            {loginMethod === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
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
                      className="w-full pl-12 pr-4 py-3 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-sm font-bold text-[#171A17] transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400"
                      placeholder="admin@uniex.in or you@example.com"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider">Password</label>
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
                      className="w-full pl-12 pr-12 py-3 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-sm font-bold text-[#171A17] transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400"
                      placeholder="••••••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(s => !s)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-3.5 px-4 bg-[#2C6E35] hover:bg-[#23582A] active:scale-[0.99] text-white font-extrabold text-sm rounded-2xl transition-all shadow-md shadow-[#2C6E35]/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Authenticating...
                    </>
                  ) : (
                    <>
                      Sign In with Password
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* Tab 2: Mobile SMS OTP Login */}
            {loginMethod === 'phone_otp' && (
              <div className="space-y-4">
                {!otpSent ? (
                  <form onSubmit={handleSendPhoneOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider mb-2">
                        Customer Mobile Number
                      </label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-bold text-sm">
                          +91
                        </span>
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          value={phone}
                          onChange={e => setPhone(e.target.value.replace(/\D/g, ''))}
                          className="w-full pl-14 pr-4 py-3 border-2 border-[#CBD2CB] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] focus:border-[#2C6E35] text-base font-extrabold text-[#171A17] transition-all bg-[#F9FBF9] hover:bg-white focus:bg-white placeholder-gray-400 tracking-wider"
                          placeholder="9876543210"
                        />
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1.5">
                        We will send a 6-digit verification code via SMS.
                      </p>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || phone.length < 10}
                      className="w-full py-3.5 px-4 bg-[#2C6E35] hover:bg-[#23582A] active:scale-[0.99] text-white font-extrabold text-sm rounded-2xl transition-all shadow-md shadow-[#2C6E35]/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 size={18} className="animate-spin" />
                          Sending SMS OTP...
                        </>
                      ) : (
                        <>
                          Get SMS Verification Code
                          <ArrowRight size={16} />
                        </>
                      )}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyPhoneOtp} className="space-y-4">
                    {devOtpHint && (
                      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-sm">
                        <span>SMS Trial Code:</span>
                        <span className="font-mono font-black text-sm bg-white px-2.5 py-0.5 rounded border border-emerald-300 tracking-widest text-emerald-900">
                          {devOtpHint}
                        </span>
                      </div>
                    )}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-semibold text-[#565C56] uppercase tracking-wider">
                          Enter 6-Digit OTP
                        </label>
                        <button
                          type="button"
                          onClick={() => { setOtpSent(false); setOtp(''); setDevOtpHint(''); }}
                          className="text-[11px] text-[#2C6E35] font-bold hover:underline"
                        >
                          Change Number (+91 {phone})
                        </button>
                      </div>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
                          <KeyRound size={18} />
                        </span>
                        <input
                          type="text"
                          required
                          maxLength={6}
                          autoFocus
                          value={otp}
                          onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
                          className="w-full pl-12 pr-4 py-3 border-2 border-[#2C6E35] rounded-2xl focus:outline-none focus:ring-4 focus:ring-[#EAF5EB] text-xl font-mono font-extrabold text-[#171A17] text-center tracking-[0.4em] transition-all bg-white"
                          placeholder="••••••"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      {resendCountdown > 0 ? (
                        <span className="text-gray-400 font-medium">Resend OTP in {resendCountdown}s</span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSendPhoneOtp}
                          className="text-[#2C6E35] font-bold hover:underline"
                        >
                          Resend OTP
                        </button>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading || otp.length < 6}
                      className="w-full py-3.5 px-4 bg-[#2C6E35] hover:bg-[#23582A] active:scale-[0.99] text-white font-extrabold text-sm rounded-2xl transition-all shadow-md shadow-[#2C6E35]/20 flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <Loader2 size={18} className="animate-spin" />
                          Verifying OTP...
                        </>
                      ) : (
                        <>
                          Verify & Sign In
                          <CheckCircle2 size={16} />
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            )}

            <div className="mt-6 pt-5 border-t border-gray-100 text-center text-xs text-[#565C56]">
              Don&apos;t have an account?{' '}
              <Link href="/register" className="font-bold text-[#2C6E35] hover:underline">
                Create an account
              </Link>
            </div>
          </div>

          <div className="mt-6 text-center text-xs text-white/60">
            Protected by enterprise RBAC security & 256-bit encryption.
          </div>
        </motion.div>
      </div>
    </div>
  );
}
