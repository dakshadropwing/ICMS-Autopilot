'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  User, Mail, Phone, RefreshCw, AlertCircle, CheckCircle,
  Lock, Eye, EyeOff, ShieldCheck, Calendar, Hash,
  ArrowRight, ArrowLeft, Package, Headphones, ChevronRight, CheckCircle2
} from 'lucide-react';
import { getApiBaseUrl, kycApi, type KYCDoc } from '@/lib/api';
import { staggerContainer, staggerItem } from '@/lib/motion';

const BASE_URL = getApiBaseUrl();

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || JSON.stringify(err);
    } catch {}
    throw new Error(detail);
  }
  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

interface UserProfile {
  id: number;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: string;
  is_active: boolean;
  is_verified: boolean;
  created_at: string;
}

export default function ProfilePage() {
  const { loading, isLoggedIn } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [kycStatus, setKycStatus] = useState<{ all_approved: boolean; documents: KYCDoc[] } | null>(null);
  const [fetching, setFetching] = useState(true);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState(false);
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  useEffect(() => {
    Promise.all([
      apiFetch<UserProfile>('/api/auth/me').then((p) => setProfile(p)).catch(() => {}),
      kycApi.status().then((status) => setKycStatus(status)).catch(() => {}),
    ]).finally(() => setFetching(false));
  }, []);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const cur = currentPassword.trim();
    const np = newPassword.trim();
    const cp = confirmPassword.trim();

    if (!cur) {
      setPwdError('Please enter your current password');
      return;
    }
    if (np.length < 8) {
      setPwdError('New password must be at least 8 characters long');
      return;
    }
    if (np !== cp) {
      setPwdError('Passwords do not match');
      return;
    }
    setSavingPwd(true);
    setPwdError('');
    setPwdSuccess(false);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: cur, new_password: np }),
      });
      setPwdSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPwdSuccess(false), 5000);
    } catch (e: unknown) {
      setPwdError(e instanceof Error ? e.message : 'Failed to change password');
    } finally {
      setSavingPwd(false);
    }
  };

  if (loading || fetching) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <RefreshCw size={28} className="text-emerald-700 animate-spin" />
        <span className="text-xs font-medium text-slate-500">Loading your profile...</span>
      </div>
    );
  }

  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : 'September 2026';

  const initialLetter = (profile?.full_name ?? profile?.email ?? 'U')[0].toUpperCase();

  const getKycDisplay = () => {
    const docs = kycStatus?.documents || [];
    const approvedDocs = docs.filter(d => d.status === 'approved' && !d.is_superseded);
    const pendingDocs = docs.filter(d => d.status === 'pending' && !d.is_superseded);
    const rejectedDocs = docs.filter(d => d.status === 'rejected' && !d.is_superseded);

    if ((kycStatus?.all_approved && docs.length > 0) || (profile?.is_verified && docs.length > 0 && rejectedDocs.length === 0 && pendingDocs.length === 0)) {
      return {
        label: 'Verified & Approved',
        badgeText: 'Active • Verified',
        badgeClass: 'text-emerald-700 bg-emerald-100/60',
      };
    }
    if (rejectedDocs.length > 0) {
      return {
        label: 'Action Required',
        badgeText: 'Document Rejected',
        badgeClass: 'text-rose-700 bg-rose-100/60',
      };
    }
    if (pendingDocs.length > 0) {
      return {
        label: 'Under Review',
        badgeText: 'Verification Pending',
        badgeClass: 'text-amber-700 bg-amber-100/60',
      };
    }
    if (approvedDocs.length > 0) {
      return {
        label: 'Partially Verified',
        badgeText: `${approvedDocs.length} Doc(s) Approved`,
        badgeClass: 'text-emerald-700 bg-emerald-100/60',
      };
    }
    return {
      label: profile?.is_verified ? 'Verified' : 'Pending Submission',
      badgeText: profile?.is_verified ? 'Active • Verified' : 'Documents Required',
      badgeClass: profile?.is_verified ? 'text-emerald-700 bg-emerald-100/60' : 'text-slate-600 bg-slate-200/60',
    };
  };

  const kycDisplay = getKycDisplay();

  return (
    <div className="min-h-screen bg-[var(--bg-page)] py-8 sm:py-10 px-4 sm:px-6 lg:px-8">
      <motion.div
        className="max-w-6xl mx-auto space-y-6"
        variants={staggerContainer}
        initial="hidden"
        animate="show"
      >
        {/* ── Top Navigation / Breadcrumb ────────────────────────────────── */}
        <motion.div variants={staggerItem} className="flex items-center justify-between gap-4">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-gray-200 text-xs font-medium text-gray-700 hover:text-emerald-800 hover:border-emerald-300 hover:bg-emerald-50/50 shadow-2xs transition-all group"
          >
            <ArrowLeft size={15} className="group-hover:-translate-x-0.5 transition-transform text-emerald-700" />
            <span>Back to Dashboard</span>
          </Link>
          
          <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-gray-400">
            <Link href="/dashboard" className="hover:text-emerald-700 transition-colors">Dashboard</Link>
            <ChevronRight size={13} />
            <span className="text-gray-800 font-medium">My Profile</span>
          </div>
        </motion.div>

        {/* ── Top Hero Card ──────────────────────────────────────────────── */}
        <motion.div
          variants={staggerItem}
          className="bg-gradient-to-r from-[#1A4A22] via-[#245D2D] to-[#2C6E35] rounded-3xl p-6 sm:p-8 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-6"
        >
          <div className="flex items-center gap-5">
            <div className="w-18 h-18 sm:w-20 sm:h-20 bg-white/15 border-2 border-white/30 rounded-3xl flex items-center justify-center text-3xl font-semibold text-white shrink-0 shadow-inner">
              {initialLetter}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight break-words">
                  {profile?.full_name || 'Customer Account'}
                </h1>
                <span className="bg-white/20 border border-white/30 text-white text-[11px] font-medium px-3 py-0.5 rounded-full capitalize">
                  {profile?.role?.replace(/_/g, ' ') || 'Customer'}
                </span>
              </div>
              <p className="text-white/80 text-sm font-normal mt-1 break-all flex items-center gap-2">
                <Mail size={14} className="text-emerald-300 shrink-0" />
                {profile?.email}
              </p>
              <div className="flex items-center gap-4 text-xs text-white/70 mt-2 font-normal">
                <span className="flex items-center gap-1.5">
                  <Calendar size={13} className="text-emerald-300" />
                  Member since {memberSince}
                </span>
                <span className="flex items-center gap-1 text-emerald-300 font-medium">
                  <ShieldCheck size={14} />
                  Verified Account
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/dashboard"
              className="bg-white text-emerald-900 hover:bg-emerald-50 px-5 py-2.5 rounded-xl text-xs font-semibold shadow-xs transition-all flex items-center gap-2 border border-white/20"
            >
              <ArrowLeft size={14} className="text-emerald-700" />
              <span>Back to Dashboard</span>
            </Link>
          </div>
        </motion.div>

        {/* ── Main 2-Column Content Grid ─────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* Left Column (7 cols): Personal Details & Account Information */}
          <motion.div variants={staggerItem} className="lg:col-span-7 space-y-6">
            
            {/* Personal Details Card */}
            <div className="bg-[var(--bg-card)] p-6 sm:p-7 border border-[var(--border-default)] shadow-[var(--shadow-card)] space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100/60 text-emerald-700 flex items-center justify-center">
                    <User size={18} />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-gray-900">Personal Information</h2>
                    <p className="text-xs text-gray-500">Your registered account details and contact information</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full Name */}
                <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 uppercase tracking-wider">
                    <User size={12} />
                    <span>Full Name</span>
                  </div>
                  <p className="text-sm font-medium text-gray-900">
                    {profile?.full_name || 'Not specified'}
                  </p>
                </div>

                {/* Email Address */}
                <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 uppercase tracking-wider">
                    <Mail size={12} />
                    <span>Email Address</span>
                  </div>
                  <p className="text-sm font-medium text-gray-900 break-all">
                    {profile?.email}
                  </p>
                  <span className="inline-block text-[10px] font-medium text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded-md">
                    Primary Login &amp; Alerts
                  </span>
                </div>

                {/* Phone Number */}
                <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 uppercase tracking-wider">
                    <Phone size={12} />
                    <span>Phone Number</span>
                  </div>
                  <p className="text-sm font-medium text-gray-900">
                    {profile?.phone || 'Not provided'}
                  </p>
                  <span className="inline-block text-[10px] font-medium text-slate-600 bg-slate-200/60 px-2 py-0.5 rounded-md">
                    WhatsApp &amp; SMS Updates
                  </span>
                </div>

                {/* KYC Status */}
                <div className="bg-[var(--bg-alt)] border border-[var(--border-default)] p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-400 uppercase tracking-wider">
                    <ShieldCheck size={12} />
                    <span>KYC Status</span>
                  </div>
                  <p className="text-sm font-medium text-gray-900">
                    {kycDisplay.label}
                  </p>
                  <span className={`inline-block text-[10px] font-medium px-2 py-0.5 rounded-md ${kycDisplay.badgeClass}`}>
                    {kycDisplay.badgeText}
                  </span>
                </div>
              </div>
            </div>

            {/* Quick Access Shortcuts */}
            <div className="bg-[var(--bg-card)] p-6 border border-[var(--border-default)] shadow-[var(--shadow-card)] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Quick Shortcuts</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Link
                  href="/dashboard"
                  className="flex items-center justify-between p-3.5 rounded-2xl border border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Package size={16} />
                    </div>
                    <div>
                      <div className="text-xs font-medium text-gray-900 group-hover:text-emerald-900">My Shipments</div>
                      <div className="text-[11px] text-gray-500">Track and manage bookings</div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-gray-400 group-hover:text-emerald-700" />
                </Link>

                <Link
                  href="/dashboard/support"
                  className="flex items-center justify-between p-3.5 rounded-2xl border border-gray-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Headphones size={16} />
                    </div>
                    <div>
                      <div className="text-xs font-medium text-gray-900 group-hover:text-emerald-900">Support Desk</div>
                      <div className="text-[11px] text-gray-500">Tickets &amp; live staff chat</div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="text-gray-400 group-hover:text-emerald-700" />
                </Link>
              </div>
            </div>

          </motion.div>

          {/* Right Column (5 cols): Change Password Form Only */}
          <motion.div variants={staggerItem} className="lg:col-span-5">
            <div className="bg-[var(--bg-card)] p-6 sm:p-7 border border-[var(--border-default)] shadow-[var(--shadow-card)] space-y-5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-soft)]">
                <div className="w-9 h-9 rounded-xl bg-emerald-100/60 text-emerald-700 flex items-center justify-center">
                  <Lock size={18} />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-gray-900">Change Password</h2>
                  <p className="text-xs text-gray-500">Update your credentials to keep your account secure</p>
                </div>
              </div>

              <form onSubmit={handlePasswordChange} className="space-y-4">
                {/* Current Password */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="profile-current-pw" className="block text-xs font-medium text-gray-700">
                      Current Password *
                    </label>
                    <Link
                      href="/login?tab=forgot"
                      target="_blank"
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-900 hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="flex items-center border border-[var(--border-default)] px-3.5 py-2.5 focus-within:border-[var(--brand-primary)] focus-within:ring-2 focus-within:ring-[var(--brand-light)] bg-[var(--bg-alt)] transition-all">
                    <Lock size={15} className="text-gray-400 mr-2.5 shrink-0" />
                    <input
                      id="profile-current-pw"
                      type={showCurrent ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="flex-1 text-xs bg-transparent focus:outline-none text-gray-900 font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrent(!showCurrent)}
                      className="text-gray-400 hover:text-gray-600 ml-2 cursor-pointer"
                      title={showCurrent ? 'Hide password' : 'Show password'}
                    >
                      {showCurrent ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {/* New Password */}
                <div>
                  <label htmlFor="profile-new-pw" className="block text-xs font-medium text-gray-700 mb-1.5">
                    New Password *
                  </label>
                  <div className="flex items-center border border-[var(--border-default)] px-3.5 py-2.5 focus-within:border-[var(--brand-primary)] focus-within:ring-2 focus-within:ring-[var(--brand-light)] bg-[var(--bg-alt)] transition-all">
                    <Lock size={15} className="text-gray-400 mr-2.5 shrink-0" />
                    <input
                      id="profile-new-pw"
                      type={showNew ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimum 8 characters (with uppercase & number)"
                      className="flex-1 text-xs bg-transparent focus:outline-none text-gray-900 font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew(!showNew)}
                      className="text-gray-400 hover:text-gray-600 ml-2 cursor-pointer"
                      title={showNew ? 'Hide password' : 'Show password'}
                    >
                      {showNew ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div>
                  <label htmlFor="profile-confirm-pw" className="block text-xs font-medium text-gray-700 mb-1.5">
                    Confirm New Password *
                  </label>
                  <div className={`flex items-center border px-3.5 py-2.5 bg-[var(--bg-alt)] transition-all ${
                    confirmPassword && confirmPassword !== newPassword
                      ? 'border-red-300 bg-red-50/30'
                      : 'border-[var(--border-default)] focus-within:border-[var(--brand-primary)] focus-within:ring-2 focus-within:ring-[var(--brand-light)]'
                  }`}>
                    <Lock size={15} className="text-gray-400 mr-2.5 shrink-0" />
                    <input
                      id="profile-confirm-pw"
                      type={showConfirm ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat new password"
                      className="flex-1 text-xs bg-transparent focus:outline-none text-gray-900 font-normal"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="text-gray-400 hover:text-gray-600 ml-2 cursor-pointer mr-1"
                      title={showConfirm ? 'Hide password' : 'Show password'}
                    >
                      {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                    {confirmPassword && newPassword && (
                      confirmPassword === newPassword
                        ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                        : <AlertCircle size={16} className="text-red-500 shrink-0" />
                    )}
                  </div>
                </div>

                {pwdError && (
                  <div className="flex items-center gap-2 text-red-600 text-xs bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 animate-shake">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{pwdError}</span>
                  </div>
                )}

                {pwdSuccess && (
                  <div className="flex items-center gap-2 text-emerald-800 text-xs bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5">
                    <CheckCircle size={15} className="shrink-0 text-emerald-600" />
                    <span className="font-medium">Password updated successfully!</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={savingPwd || !currentPassword || !newPassword || !confirmPassword || newPassword !== confirmPassword}
                  className="w-full py-3 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:opacity-50 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer"
                >
                  {savingPwd ? <RefreshCw size={15} className="animate-spin" /> : <Lock size={14} />}
                  <span>{savingPwd ? 'Updating Password…' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          </motion.div>

        </div>
      </motion.div>
    </div>
  );
}
