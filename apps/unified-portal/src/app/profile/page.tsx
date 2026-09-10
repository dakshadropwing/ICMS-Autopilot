'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { User, Mail, Phone, Save, RefreshCw, AlertCircle, CheckCircle, Lock, Eye, EyeOff } from 'lucide-react';
import { getApiBaseUrl } from '@/lib/api';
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
    try { const err = await res.json(); detail = err.detail || JSON.stringify(err); } catch {}
    throw new Error(detail);
  }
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
  const { user, loading, isLoggedIn } = useAuth();
  const router = useRouter();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [fetching, setFetching] = useState(true);

  // Profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdSuccess, setPwdSuccess] = useState(false);
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (!loading && !isLoggedIn) router.replace('/login');
  }, [loading, isLoggedIn, router]);

  useEffect(() => {
    apiFetch<UserProfile>('/api/auth/me')
      .then((p) => {
        setProfile(p);
        setFullName(p.full_name ?? '');
        setPhone(p.phone ?? '');
      })
      .catch(() => {})
      .finally(() => setFetching(false));
  }, []);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError('');
    setProfileSuccess(false);
    try {
      // Use the admin users PATCH endpoint if superadmin, else a general profile update endpoint
      // For now we'll call /api/users/me (to be added) or fallback
      await apiFetch(`/api/users/me`, {
        method: 'PATCH',
        body: JSON.stringify({ full_name: fullName || null, phone: phone || null }),
      });
      setProfileSuccess(true);
      setTimeout(() => setProfileSuccess(false), 3000);
    } catch (e: unknown) {
      // Try admin endpoint as fallback for superadmin
      if (profile?.role === 'superadmin' || profile?.role === 'admin') {
        try {
          await apiFetch(`/api/admin/users/${profile?.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ full_name: fullName || null, phone: phone || null }),
          });
          setProfileSuccess(true);
          setTimeout(() => setProfileSuccess(false), 3000);
          return;
        } catch {}
      }
      setProfileError(e instanceof Error ? e.message : 'Failed to save profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) { setPwdError('New password must be at least 6 characters'); return; }
    if (newPassword !== confirmPassword) { setPwdError('Passwords do not match'); return; }
    setSavingPwd(true); setPwdError(''); setPwdSuccess(false);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setPwdSuccess(true);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setTimeout(() => setPwdSuccess(false), 3000);
    } catch (e: unknown) {
      setPwdError(e instanceof Error ? e.message : 'Failed to change password');
    } finally {
      setSavingPwd(false);
    }
  };

  if (loading || fetching) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-canvas">
        <RefreshCw size={28} className="text-brand animate-spin" />
      </div>
    );
  }

  const memberSince = profile ? new Date(profile.created_at).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '';

  return (
    <div className="min-h-dvh py-12 px-4">
      <motion.div
        className="max-w-2xl mx-auto"
        variants={staggerContainer}
        initial="hidden"
        animate="show"
      >
        {/* Header card */}
        <motion.div variants={staggerItem} className="bg-brand rounded-2xl p-6 text-white mb-6 flex items-center space-x-5">
          <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center text-3xl font-bold flex-shrink-0">
            {(profile?.full_name ?? profile?.email ?? 'U')[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold break-words">{profile?.full_name ?? 'Your Account'}</h1>
            <p className="text-white/70 text-sm break-all">{profile?.email}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
              <span className="text-xs bg-white/20 rounded-full px-3 py-0.5 capitalize font-medium">
                {profile?.role?.replace(/_/g, ' ')}
              </span>
              <span className="text-xs text-white/50">Member since {memberSince}</span>
            </div>
          </div>
        </motion.div>

        {/* Profile form */}
        <motion.div variants={staggerItem} className="card rounded-xl p-6 mb-5">
          <h2 className="text-lg font-bold text-ink mb-5 flex items-center space-x-2">
            <User size={18} className="text-brand" />
            <span>Personal Information</span>
          </h2>
          <form onSubmit={handleProfileSave} className="space-y-4">
            <div>
              <p className="block text-sm font-medium text-ink mb-1.5">Email address</p>
              <div className="flex flex-wrap items-center gap-y-1 border border-[#E5E8E5] rounded-xl px-4 py-3 bg-[#F8FAF8]">
                <Mail size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <span className="min-w-0 break-all text-sm text-ink-soft">{profile?.email}</span>
                <span className="ml-auto shrink-0 text-xs text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">Cannot change</span>
              </div>
            </div>
            <div>
              <label htmlFor="profile-fullname" className="block text-sm font-medium text-ink mb-1.5">Full name</label>
              <div className="flex items-center border border-[#E5E8E5] rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-brand/30 focus-within:border-brand transition-all">
                <User size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <input
                  id="profile-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="flex-1 text-sm bg-transparent focus:outline-none text-ink"
                />
              </div>
            </div>
            <div>
              <label htmlFor="profile-phone" className="block text-sm font-medium text-ink mb-1.5">Phone number</label>
              <div className="flex items-center border border-[#E5E8E5] rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-brand/30 focus-within:border-brand transition-all">
                <Phone size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <input
                  id="profile-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="flex-1 text-sm bg-transparent focus:outline-none text-ink"
                />
              </div>
            </div>
            {profileError && (
              <div className="flex items-center space-x-2 text-red-600 text-sm bg-red-50 rounded-lg px-4 py-3">
                <AlertCircle size={15} />
                <span>{profileError}</span>
              </div>
            )}
            {profileSuccess && (
              <div className="flex items-center space-x-2 text-green-700 text-sm bg-green-50 rounded-lg px-4 py-3">
                <CheckCircle size={15} />
                <span>Profile updated successfully!</span>
              </div>
            )}
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full btn-primary disabled:opacity-60"
            >
              {savingProfile ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
              <span>{savingProfile ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </form>
        </motion.div>

        {/* Password form */}
        <motion.div variants={staggerItem} className="card rounded-xl p-6 mb-5">
          <h2 className="text-lg font-bold text-ink mb-5 flex items-center space-x-2">
            <Lock size={18} className="text-brand" />
            <span>Change Password</span>
          </h2>
          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label htmlFor="profile-current-pw" className="block text-sm font-medium text-ink mb-1.5">Current password</label>
              <div className="flex items-center border border-[#E5E8E5] rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-brand/30 focus-within:border-brand transition-all">
                <Lock size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <input id="profile-current-pw" type={showCurrent ? 'text' : 'password'} value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="flex-1 text-sm bg-transparent focus:outline-none text-ink" />
                <button type="button" onClick={() => setShowCurrent(!showCurrent)} aria-label={showCurrent ? 'Hide current password' : 'Show current password'} aria-pressed={showCurrent} className="-my-3 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center text-gray-400 hover:text-gray-600">
                  {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="profile-new-pw" className="block text-sm font-medium text-ink mb-1.5">New password</label>
              <div className="flex items-center border border-[#E5E8E5] rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-brand/30 focus-within:border-brand transition-all">
                <Lock size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <input id="profile-new-pw" type={showNew ? 'text' : 'password'} value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="flex-1 text-sm bg-transparent focus:outline-none text-ink" />
                <button type="button" onClick={() => setShowNew(!showNew)} aria-label={showNew ? 'Hide new password' : 'Show new password'} aria-pressed={showNew} className="-my-3 -mr-2 flex h-10 w-10 shrink-0 items-center justify-center text-gray-400 hover:text-gray-600">
                  {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="profile-confirm-pw" className="block text-sm font-medium text-ink mb-1.5">Confirm new password</label>
              <div className={`flex items-center border rounded-xl px-4 py-3 focus-within:ring-2 focus-within:ring-brand/30 transition-all ${
                confirmPassword && confirmPassword !== newPassword ? 'border-red-300 bg-red-50/30' : 'border-[#E5E8E5] focus-within:border-brand'}`}>
                <Lock size={16} className="text-gray-400 mr-3 flex-shrink-0" />
                <input id="profile-confirm-pw" type="password" value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat new password"
                  className="flex-1 text-sm bg-transparent focus:outline-none text-ink" />
                {confirmPassword && newPassword && (
                  confirmPassword === newPassword
                    ? <CheckCircle size={16} className="text-green-500" />
                    : <AlertCircle size={16} className="text-red-400" />
                )}
              </div>
            </div>
            {pwdError && (
              <div className="flex items-center space-x-2 text-red-600 text-sm bg-red-50 rounded-lg px-4 py-3">
                <AlertCircle size={15} /><span>{pwdError}</span>
              </div>
            )}
            {pwdSuccess && (
              <div className="flex items-center space-x-2 text-green-700 text-sm bg-green-50 rounded-lg px-4 py-3">
                <CheckCircle size={15} /><span>Password changed successfully!</span>
              </div>
            )}
            <button type="submit" disabled={savingPwd}
              className="w-full bg-gray-900 hover:bg-gray-700 text-white py-3 rounded-xl font-semibold text-sm transition-colors disabled:opacity-60 flex items-center justify-center space-x-2">
              {savingPwd ? <RefreshCw size={16} className="animate-spin" /> : <Lock size={16} />}
              <span>{savingPwd ? 'Updating…' : 'Update Password'}</span>
            </button>
          </form>
        </motion.div>

        {/* Account info card */}
        <motion.div variants={staggerItem} className="card rounded-xl p-6">
          <h2 className="text-base font-bold text-ink mb-4">Account Details</h2>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-gray-400 text-xs mb-0.5">Account ID</div>
              <div className="font-medium text-gray-700">#{profile?.id}</div>
            </div>
            <div>
              <div className="text-gray-400 text-xs mb-0.5">Role</div>
              <div className="font-medium text-gray-700 capitalize">{profile?.role?.replace(/_/g, ' ')}</div>
            </div>
            <div>
              <div className="text-gray-400 text-xs mb-0.5">Status</div>
              <div className={`font-medium ${profile?.is_active ? 'text-green-600' : 'text-red-500'}`}>
                {profile?.is_active ? '● Active' : '● Inactive'}
              </div>
            </div>
            <div>
              <div className="text-gray-400 text-xs mb-0.5">Member since</div>
              <div className="font-medium text-gray-700">{memberSince}</div>
            </div>
          </div>
        </motion.div>
      </motion.div>

      {/* Floating WhatsApp */}
      <a href="https://wa.me/919600879666" target="_blank" rel="noopener noreferrer"
        className="fixed bottom-6 right-6 w-14 h-14 bg-[#25D366] hover:bg-[#1ebe5d] rounded-full flex items-center justify-center shadow-lg transition-colors z-40">
        <svg viewBox="0 0 24 24" className="w-7 h-7 fill-white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </a>
    </div>
  );
}
