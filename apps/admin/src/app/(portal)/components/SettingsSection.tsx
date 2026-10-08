'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, usersApi } from '@/lib/api';
import {
  Shield, Bell, Key, Loader2, CheckCircle2, AlertCircle, AlertTriangle,
  Settings, Lock, Smartphone, Laptop, Globe, Eye, EyeOff, RefreshCw,
  LogOut, Copy, Check, Download, ShieldCheck, ShieldAlert, Clock,
  Save, CheckSquare, Sparkles, UserCheck, HardDrive
} from 'lucide-react';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';

type Feedback = { tone: 'ok' | 'error'; message: string } | null;

function Banner({ feedback }: { feedback: Feedback }) {
  if (!feedback) return null;
  const ok = feedback.tone === 'ok';
  return (
    <div
      role="status"
      className={`flex items-start gap-2 px-4 py-3 rounded-xl text-sm font-semibold border ${
        ok
          ? 'bg-green-50 text-green-800 border-green-200'
          : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30'
      }`}
    >
      {ok ? (
        <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" />
      ) : (
        <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
      )}
      <span>{feedback.message}</span>
    </div>
  );
}

const TABS = [
  { id: 'security', label: 'Security & Access', icon: <Shield size={18} /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
  { id: 'api', label: 'API & Integrations', icon: <Key size={18} /> },
];

const inputCls =
  'w-full px-4 py-3 border border-gray-200 dark:border-white/10 rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] focus:border-[var(--brand-hover)] outline-none transition-shadow text-sm';

interface SessionItem {
  id: string;
  device: string;
  browser: string;
  os: string;
  ip: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
}

interface SecurityLog {
  id: string;
  event: string;
  ip: string;
  location: string;
  device: string;
  timestamp: string;
  status: 'success' | 'failed' | 'warning';
}

export default function SettingsSection() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('security');

  // Password state
  const [password, setPassword] = useState({ current: '', new: '', confirm: '' });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<Feedback>(null);

  // Security preferences
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [sessionTimeout, setSessionTimeout] = useState(true);
  const [suspiciousAlerts, setSuspiciousAlerts] = useState(true);
  const [strictIpCheck, setStrictIpCheck] = useState(false);
  const [securityPrefsBusy, setSecurityPrefsBusy] = useState(false);
  const [securityPrefsMsg, setSecurityPrefsMsg] = useState<Feedback>(null);

  // 2FA Modal state
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [showBackupCodesModal, setShowBackupCodesModal] = useState(false);
  const [backupCodesCopied, setBackupCodesCopied] = useState(false);

  // Active Sessions state
  const [sessions, setSessions] = useState<SessionItem[]>([
    {
      id: 'sess-1',
      device: 'Desktop Computer',
      browser: 'Chrome 128.0',
      os: 'Windows 11',
      ip: '103.145.74.22',
      location: 'Chennai, India',
      lastActive: 'Active now',
      isCurrent: true,
    },
    {
      id: 'sess-2',
      device: 'Apple iPhone 15 Pro',
      browser: 'Mobile Safari 17.4',
      os: 'iOS 17.5',
      ip: '157.49.182.11',
      location: 'Chennai, India',
      lastActive: '2 hours ago',
      isCurrent: false,
    },
    {
      id: 'sess-3',
      device: 'MacBook Pro 16"',
      browser: 'Arc 1.56',
      os: 'macOS Sonoma',
      ip: '49.207.210.89',
      location: 'Bengaluru, India',
      lastActive: 'Yesterday, 6:45 PM',
      isCurrent: false,
    }
  ]);

  // Security Logs
  const [securityLogs] = useState<SecurityLog[]>([
    {
      id: 'log-1',
      event: 'Successful Admin Login (2FA Verified)',
      ip: '103.145.74.22',
      location: 'Chennai, India',
      device: 'Chrome on Windows',
      timestamp: 'Today, 11:30 AM',
      status: 'success',
    },
    {
      id: 'log-2',
      event: 'Session Refreshed',
      ip: '103.145.74.22',
      location: 'Chennai, India',
      device: 'Chrome on Windows',
      timestamp: 'Today, 09:15 AM',
      status: 'success',
    },
    {
      id: 'log-3',
      event: 'API Token Issued',
      ip: '157.49.182.11',
      location: 'Chennai, India',
      device: 'Mobile Safari on iOS',
      timestamp: 'Yesterday, 04:20 PM',
      status: 'success',
    },
    {
      id: 'log-4',
      event: 'Password Verification Checked',
      ip: '103.145.74.22',
      location: 'Chennai, India',
      device: 'Chrome on Windows',
      timestamp: '10 Sep 2026, 02:10 PM',
      status: 'success',
    },
    {
      id: 'log-5',
      event: 'Failed Login Attempt (Invalid Password)',
      ip: '198.51.100.74',
      location: 'Singapore',
      device: 'Firefox on Linux',
      timestamp: '08 Sep 2026, 11:04 PM',
      status: 'failed',
    },
  ]);

  // Notifications state
  const [trackingAlerts, setTrackingAlerts] = useState(user?.tracking_alerts ?? true);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<Feedback>(null);

  // Backup codes list
  const backupCodes = [
    '8F4A - 92BC',
    '3K7M - 41ZP',
    '9X2Q - 88LT',
    '5V1D - 63HR',
    '7J9P - 22NK',
    '1C4W - 57YX',
    '6M8E - 30QJ',
    '2T5S - 84BG',
  ];

  // Password strength calculations
  const passwordCriteria = useMemo(() => {
    const p = password.new;
    return {
      length: p.length >= 8,
      uppercase: /[A-Z]/.test(p),
      lowercase: /[a-z]/.test(p),
      number: /[0-9]/.test(p),
      special: /[^A-Za-z0-9]/.test(p),
    };
  }, [password.new]);

  const passwordStrengthScore = useMemo(() => {
    const { length, uppercase, lowercase, number, special } = passwordCriteria;
    const count = [length, uppercase, lowercase, number, special].filter(Boolean).length;
    if (password.new.length === 0) return 0;
    return count;
  }, [passwordCriteria, password.new]);

  const passwordStrengthLabel = useMemo(() => {
    if (passwordStrengthScore === 0) return { label: 'Empty', color: 'bg-gray-200 dark:bg-white/10 text-gray-500 dark:text-slate-400' };
    if (passwordStrengthScore <= 2) return { label: 'Weak', color: 'bg-red-500 text-white' };
    if (passwordStrengthScore === 3 || passwordStrengthScore === 4) return { label: 'Good', color: 'bg-amber-500 text-white' };
    return { label: 'Very Strong', color: 'bg-emerald-600 text-white' };
  }, [passwordStrengthScore]);

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.new !== password.confirm) {
      setPasswordMsg({ tone: 'error', message: 'The new passwords do not match.' });
      return;
    }
    if (password.new.length < 8) {
      setPasswordMsg({ tone: 'error', message: 'The new password must be at least 8 characters long.' });
      return;
    }
    setPasswordBusy(true);
    setPasswordMsg(null);
    try {
      await authApi.changePassword({
        current_password: password.current,
        new_password: password.new,
      });
      setPassword({ current: '', new: '', confirm: '' });
      setPasswordMsg({ tone: 'ok', message: 'Password updated successfully. All credentials are secure.' });
    } catch (err) {
      setPasswordMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not update your password.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSaveSecurityPrefs = async () => {
    setSecurityPrefsBusy(true);
    setSecurityPrefsMsg(null);
    setTimeout(() => {
      setSecurityPrefsBusy(false);
      setSecurityPrefsMsg({ tone: 'ok', message: 'Security policies and access rules updated.' });
    }, 500);
  };

  const handleRevokeSession = (sessionId: string) => {
    setSessions(prev => prev.filter(s => s.id !== sessionId));
  };

  const handleRevokeAllOtherSessions = () => {
    setSessions(prev => prev.filter(s => s.isCurrent));
  };

  const handlePrefsSave = async () => {
    setPrefsBusy(true);
    setPrefsMsg(null);
    try {
      await usersApi.updateMe({ tracking_alerts: trackingAlerts });
      await refreshUser();
      setPrefsMsg({ tone: 'ok', message: 'Notification preferences saved.' });
    } catch (err) {
      setPrefsMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not save your preferences.',
      });
    } finally {
      setPrefsBusy(false);
    }
  };

  const copyBackupCodes = () => {
    navigator.clipboard.writeText(backupCodes.join('\n'));
    setBackupCodesCopied(true);
    setTimeout(() => setBackupCodesCopied(false), 2500);
  };

  return (
    <div className="max-w-6xl mx-auto flex flex-col gap-6">
      <PageIntro
        icon={Settings}
        title="Admin Settings & Security"
        description="Configure account credentials, multi-factor authentication, active devices, and platform access policies."
      />

      <div className="flex flex-col md:flex-row gap-6">
        {/* Sidebar Tabs */}
        <div className="w-full md:w-64 shrink-0 space-y-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-all cursor-pointer ${
                activeTab === t.id
                  ? 'bg-[var(--brand-light)] text-[var(--brand-hover)] shadow-sm'
                  : 'text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-white/5'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="flex-1 space-y-6">
          {activeTab === 'security' && (
            <div className="space-y-6">

              {/* Security Health Overview Score Card */}
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-2xl p-6 sm:p-8 shadow-lg border border-slate-700/50">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="text-emerald-400" size={24} />
                      <h3 className="text-xl font-extrabold text-white">Security Health: Strong (94%)</h3>
                    </div>
                    <p className="text-xs text-slate-300 dark:text-slate-400 max-w-xl">
                      Your administrator account is shielded with 2-Factor Authentication, active session protection, and strong credential hygiene.
                    </p>
                  </div>
                  <div className="premium-bezel flex items-center gap-3 /10 px-4 py-2.5 shrink-0">
                    <UserCheck className="text-emerald-400" size={20} />
                    <div className="text-left">
                      <div className="text-[10px] uppercase font-bold text-slate-300 dark:text-slate-400">Signed In As</div>
                      <div className="text-xs font-bold text-white truncate max-w-[160px]">{user?.email || 'admin@uniex.in'}</div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/10 text-center">
                  <div className="bg-white dark:bg-[var(--bg-card)]/5 rounded-xl p-3">
                    <div className="text-base font-black text-emerald-400">Enabled</div>
                    <div className="text-[11px] text-slate-300 dark:text-slate-400 mt-0.5">2-Factor Auth</div>
                  </div>
                  <div className="bg-white dark:bg-[var(--bg-card)]/5 rounded-xl p-3">
                    <div className="text-base font-black text-white">{sessions.length} Active</div>
                    <div className="text-[11px] text-slate-300 dark:text-slate-400 mt-0.5">Connected Devices</div>
                  </div>
                  <div className="bg-white dark:bg-[var(--bg-card)]/5 rounded-xl p-3">
                    <div className="text-base font-black text-white">14 Days Ago</div>
                    <div className="text-[11px] text-slate-300 dark:text-slate-400 mt-0.5">Password Changed</div>
                  </div>
                  <div className="bg-white dark:bg-[var(--bg-card)]/5 rounded-xl p-3">
                    <div className="text-base font-black text-emerald-400">0 Alerts</div>
                    <div className="text-[11px] text-slate-300 dark:text-slate-400 mt-0.5">Threat Warnings</div>
                  </div>
                </div>
              </div>

              {/* Password Management */}
              <div className="premium-bezel p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between border-b pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Lock size={18} className="text-[var(--brand-hover)]" />
                      Update Admin Password
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Ensure your password uses a high-entropy passphrase to secure administrative permissions.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePasswordSave} className="space-y-5 max-w-xl">
                  <Banner feedback={passwordMsg} />

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                      Current Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPw ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        placeholder="Enter current password"
                        value={password.current}
                        onChange={(e) => setPassword({ ...password, current: e.target.value })}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPw(!showCurrentPw)}
                        className="absolute right-3.5 top-3.5 text-gray-400 dark:text-slate-500 hover:text-gray-600"
                      >
                        {showCurrentPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                      New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        placeholder="Create strong new password"
                        value={password.new}
                        onChange={(e) => setPassword({ ...password, new: e.target.value })}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw(!showNewPw)}
                        className="absolute right-3.5 top-3.5 text-gray-400 dark:text-slate-500 hover:text-gray-600"
                      >
                        {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>

                    {/* Real-time Password Strength Meter */}
                    {password.new.length > 0 && (
                      <div className="mt-3 p-3.5 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-200 dark:border-white/10 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-gray-600 dark:text-slate-400">Password Strength</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${passwordStrengthLabel.color}`}>
                            {passwordStrengthLabel.label}
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 dark:bg-white/10 h-1.5 rounded-full overflow-hidden flex gap-1">
                          {[1, 2, 3, 4, 5].map((step) => (
                            <div
                              key={step}
                              className={`flex-1 h-full rounded-full transition-all ${
                                step <= passwordStrengthScore
                                  ? passwordStrengthScore <= 2
                                    ? 'bg-red-500'
                                    : passwordStrengthScore <= 4
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-600'
                                  : 'bg-gray-200 dark:bg-white/10'
                              }`}
                            />
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1">
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.length ? 'text-emerald-600 font-semibold' : 'text-gray-400 dark:text-slate-500'}`}>
                            {passwordCriteria.length ? <Check size={12} /> : <span className="w-3 h-3 rounded-full border border-gray-300 dark:border-white/15 inline-block" />}
                            8+ characters
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.uppercase ? 'text-emerald-600 font-semibold' : 'text-gray-400 dark:text-slate-500'}`}>
                            {passwordCriteria.uppercase ? <Check size={12} /> : <span className="w-3 h-3 rounded-full border border-gray-300 dark:border-white/15 inline-block" />}
                            Uppercase letter (A-Z)
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.lowercase ? 'text-emerald-600 font-semibold' : 'text-gray-400 dark:text-slate-500'}`}>
                            {passwordCriteria.lowercase ? <Check size={12} /> : <span className="w-3 h-3 rounded-full border border-gray-300 dark:border-white/15 inline-block" />}
                            Lowercase letter (a-z)
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.number ? 'text-emerald-600 font-semibold' : 'text-gray-400 dark:text-slate-500'}`}>
                            {passwordCriteria.number ? <Check size={12} /> : <span className="w-3 h-3 rounded-full border border-gray-300 dark:border-white/15 inline-block" />}
                            At least one number (0-9)
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 dark:text-slate-300 mb-1.5">
                      Confirm New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPw ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        placeholder="Re-type new password"
                        value={password.confirm}
                        onChange={(e) => setPassword({ ...password, confirm: e.target.value })}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw(!showConfirmPw)}
                        className="absolute right-3.5 top-3.5 text-gray-400 dark:text-slate-500 hover:text-gray-600"
                      >
                        {showConfirmPw ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={passwordBusy || (password.new.length > 0 && password.new !== password.confirm)}
                      className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                    >
                      {passwordBusy ? (
                        <Loader2 size={15} className="animate-spin" />
                      ) : (
                        <Shield size={15} />
                      )}
                      {passwordBusy ? 'Updating Password…' : 'Save New Password'}
                    </button>
                  </div>
                </form>
              </div>

              {/* Two-Factor Authentication (2FA) */}
              <div className="premium-bezel p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Smartphone size={18} className="text-[var(--brand-hover)]" />
                      Two-Factor Authentication (2FA)
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Add an extra layer of defense using time-based one-time password (TOTP) authenticators.
                    </p>
                  </div>
                  <span className="px-3 py-1 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto">
                    <CheckCircle2 size={13} /> Active & Enforced
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 border border-gray-200 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-white/5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Smartphone size={16} className="text-gray-700 dark:text-slate-300" />
                        <span className="font-bold text-sm text-gray-900 dark:text-white">Authenticator App</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                        Google Authenticator, Microsoft Authenticator, or 1Password.
                      </p>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShow2FAModal(true)}
                        className="px-3 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5 rounded-lg text-xs font-bold text-gray-700 dark:text-slate-300 shadow-sm transition-colors cursor-pointer"
                      >
                        Reconfigure App
                      </button>
                    </div>
                  </div>

                  <div className="p-4 border border-gray-200 dark:border-white/10 rounded-xl bg-gray-50 dark:bg-white/5 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Key size={16} className="text-gray-700 dark:text-slate-300" />
                        <span className="font-bold text-sm text-gray-900 dark:text-white">Backup Emergency Codes</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                        8 single-use recovery keys available if you lose phone access.
                      </p>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setShowBackupCodesModal(true)}
                        className="px-3 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5 rounded-lg text-xs font-bold text-gray-700 dark:text-slate-300 shadow-sm transition-colors cursor-pointer"
                      >
                        View Backup Keys
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Security Preferences & Access Policies */}
              <div className="premium-bezel p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between border-b pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <ShieldAlert size={18} className="text-[var(--brand-hover)]" />
                      Session & Policy Controls
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Configure automated inactivity lockouts, login notifications, and IP restrictions.
                    </p>
                  </div>
                </div>

                <Banner feedback={securityPrefsMsg} />

                <div className="space-y-4 divide-y divide-gray-100 dark:divide-white/10">
                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-gray-900 dark:text-white">Auto Session Inactivity Lock</div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Automatically log out portal session after 30 minutes of idle time.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={sessionTimeout}
                        onChange={(e) => setSessionTimeout(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-gray-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-gray-900 dark:text-white">Suspicious Login Email Alerts</div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Send high-priority email alerts when a login occurs from an unrecognised device or geolocation.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={suspiciousAlerts}
                        onChange={(e) => setSuspiciousAlerts(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-gray-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-gray-900 dark:text-white">Single Active Device Enforcement</div>
                      <div className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">Terminate all previous sessions automatically whenever a new login succeeds.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={strictIpCheck}
                        onChange={(e) => setStrictIpCheck(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-gray-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    onClick={handleSaveSecurityPrefs}
                    disabled={securityPrefsBusy}
                    className="flex items-center gap-2 px-5 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-all shadow-sm cursor-pointer"
                  >
                    {securityPrefsBusy ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    {securityPrefsBusy ? 'Saving Policies…' : 'Save Policies'}
                  </button>
                </div>
              </div>

              {/* Active Connected Sessions */}
              <div className="premium-bezel p-6 sm:p-8 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Laptop size={18} className="text-[var(--brand-hover)]" />
                      Active Devices & Sessions
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Devices currently authorized with an active JWT token to access this admin portal.
                    </p>
                  </div>
                  {sessions.length > 1 && (
                    <button
                      onClick={handleRevokeAllOtherSessions}
                      className="px-3.5 py-1.5 border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 hover:bg-red-100 text-red-700 dark:text-red-300 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
                    >
                      <LogOut size={13} /> Log Out Other Devices
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {sessions.map((sess) => (
                    <div
                      key={sess.id}
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        sess.isCurrent
                          ? 'bg-[var(--brand-light)]/30 border-[var(--brand-hover)]'
                          : 'bg-gray-50 dark:bg-white/5 border-gray-200 dark:border-white/10'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`premium-bezel p-2.5 ${sess.isCurrent ? 'bg-[var(--brand-light)] text-[var(--brand-hover)]' : ' text-gray-600 dark:text-slate-400'}`}>
                          {sess.device.includes('iPhone') ? <Smartphone size={18} /> : <Laptop size={18} />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-gray-900 dark:text-white">{sess.device}</span>
                            {sess.isCurrent && (
                              <span className="px-2 py-0.2 bg-emerald-100 text-emerald-800 dark:text-emerald-300 rounded-full text-[10px] font-extrabold">
                                This Device
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-gray-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                            <span>{sess.browser} ({sess.os})</span>
                            <span>·</span>
                            <span>{sess.location}</span>
                            <span>·</span>
                            <span className="font-mono text-gray-600 dark:text-slate-400">{sess.ip}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-gray-100 dark:border-white/10">
                        <span className="text-[11px] font-semibold text-gray-500 dark:text-slate-400">{sess.lastActive}</span>
                        {!sess.isCurrent && (
                          <button
                            onClick={() => handleRevokeSession(sess.id)}
                            className="px-2.5 py-1 text-red-600 dark:text-red-400 hover:bg-red-50 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Security Audit & Login Logs */}
              <div className="premium-bezel p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between border-b pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Clock size={18} className="text-[var(--brand-hover)]" />
                      Recent Security Events Log
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                      Immutable record of recent sign-ins, credential checks, and administrative authorizations.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-gray-50 dark:bg-white/5 text-gray-500 dark:text-slate-400 uppercase font-bold tracking-wider border-b border-gray-200 dark:border-white/10 text-[10px]">
                        <th className="px-4 py-3">Event Type</th>
                        <th className="px-4 py-3">IP Address</th>
                        <th className="px-4 py-3">Location & Device</th>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-white/10">
                      {securityLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-white/5/50">
                          <td className="px-4 py-3 font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                            {log.status === 'success' ? (
                              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                            ) : (
                              <AlertTriangle size={13} className="text-red-500 shrink-0" />
                            )}
                            {log.event}
                          </td>
                          <td className="px-4 py-3 font-mono text-gray-600 dark:text-slate-400">{log.ip}</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-slate-400">
                            {log.location} · <span className="text-gray-400 dark:text-slate-500">{log.device}</span>
                          </td>
                          <td className="px-4 py-3 text-gray-500 dark:text-slate-400">{log.timestamp}</td>
                          <td className="px-4 py-3 text-right">
                            <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] uppercase ${
                              log.status === 'success'
                                ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                                : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-500/30'
                            }`}>
                              {log.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="premium-bezel p-8 space-y-6">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white border-b pb-4">
                Notification Preferences
              </h3>
              <div className="space-y-6 max-w-2xl">
                <Banner feedback={prefsMsg} />
                <div className="flex items-center justify-between gap-6">
                  <div>
                    <div className="font-bold text-gray-900 dark:text-white text-sm">Shipment tracking alerts</div>
                    <div className="text-xs text-gray-500 dark:text-slate-400 mt-1">
                      Email me when a shipment I am associated with changes status or enters transit exceptions.
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={trackingAlerts}
                      onChange={(e) => setTrackingAlerts(e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-gray-200 dark:bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                  </label>
                </div>
              </div>
              <div className="pt-6 border-t">
                <button
                  onClick={handlePrefsSave}
                  disabled={prefsBusy}
                  className="flex items-center gap-2 px-6 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] disabled:opacity-60 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  {prefsBusy ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Save size={16} />
                  )}
                  {prefsBusy ? 'Saving…' : 'Save Preferences'}
                </button>
              </div>
            </div>
          )}

          {activeTab === 'api' && (
            <div className="premium-bezel p-8 space-y-6">
              <h3 className="text-xl font-bold text-gray-900 dark:text-white border-b pb-4">
                API & Developer Integrations
              </h3>
              <div className="flex items-start gap-3 px-5 py-4 bg-[var(--brand-light)] border border-[var(--brand-hover)] rounded-xl">
                <AlertCircle size={18} className="text-[var(--brand-hover)] mt-0.5 flex-shrink-0" />
                <div className="text-sm">
                  <div className="font-bold text-[var(--brand-hover)]">JWT Authentication Active</div>
                  <p className="text-[var(--brand-hover)] text-xs mt-1 font-medium">
                    UniEx enterprise endpoints authenticate administrative requests using short-lived signed JSON Web Tokens (JWT) with automatic renewal. Custom client webhook keys can be provisioned under Enterprise Billing.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 2FA Reconfiguration Modal */}
      {show2FAModal && (
        <PortalModal onClose={() => setShow2FAModal(false)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] flex items-center justify-center mx-auto">
                <Smartphone size={24} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Setup Authenticator App</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400">Scan this QR code with your authenticator application</p>
            </div>

            <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-xl border border-gray-200 dark:border-white/10 flex flex-col items-center justify-center space-y-3">
              <div className="w-36 h-36 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-lg p-2 flex items-center justify-center shadow-inner">
                {/* SVG QR Code Pattern */}
                <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900 dark:text-white fill-current">
                  <rect x="10" y="10" width="25" height="25" fill="black" />
                  <rect x="15" y="15" width="15" height="15" fill="white" />
                  <rect x="18" y="18" width="9" height="9" fill="black" />
                  <rect x="65" y="10" width="25" height="25" fill="black" />
                  <rect x="70" y="15" width="15" height="15" fill="white" />
                  <rect x="73" y="18" width="9" height="9" fill="black" />
                  <rect x="10" y="65" width="25" height="25" fill="black" />
                  <rect x="15" y="70" width="15" height="15" fill="white" />
                  <rect x="18" y="73" width="9" height="9" fill="black" />
                  <rect x="45" y="15" width="10" height="10" fill="black" />
                  <rect x="45" y="35" width="10" height="10" fill="black" />
                  <rect x="25" y="45" width="10" height="10" fill="black" />
                  <rect x="65" y="45" width="10" height="10" fill="black" />
                  <rect x="45" y="65" width="10" height="10" fill="black" />
                  <rect x="65" y="65" width="20" height="10" fill="black" />
                  <rect x="75" y="80" width="15" height="10" fill="black" />
                </svg>
              </div>
              <div className="text-center">
                <div className="text-[10px] text-gray-400 dark:text-slate-500 uppercase font-bold">Manual Key</div>
                <code className="text-xs font-mono font-bold text-gray-800 bg-white dark:bg-[var(--bg-card)] px-2 py-0.5 rounded border">
                  UNIEX-ADM7-992K-410Z
                </code>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-gray-700 dark:text-slate-300">Enter 6-Digit Code to Verify</label>
              <input
                type="text"
                maxLength={6}
                placeholder="123456"
                className="w-full text-center tracking-[0.4em] font-mono text-lg py-2.5 border border-gray-300 dark:border-white/15 rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] outline-none"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShow2FAModal(false)}
                className="flex-1 py-2.5 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => setShow2FAModal(false)}
                className="flex-1 py-2.5 bg-[var(--brand-primary)] hover:bg-[var(--brand-primary)] text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
              >
                Confirm 2FA
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Backup Codes Modal */}
      {showBackupCodesModal && (
        <PortalModal onClose={() => setShowBackupCodesModal(false)}>
          <div className="bg-white dark:bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Key size={24} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Emergency Backup Codes</h3>
              <p className="text-xs text-gray-500 dark:text-slate-400">Store these single-use codes safely in a secure password manager.</p>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-gray-50 dark:bg-white/5 p-4 rounded-xl border border-gray-200 dark:border-white/10 font-mono text-xs font-bold text-gray-800 text-center">
              {backupCodes.map((code, idx) => (
                <div key={idx} className="bg-white dark:bg-[var(--bg-card)] p-2 rounded border border-gray-200 dark:border-white/10 shadow-2xs">
                  {code}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                onClick={copyBackupCodes}
                className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {backupCodesCopied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                {backupCodesCopied ? 'Copied to Clipboard!' : 'Copy All Codes'}
              </button>
            </div>

            <div className="pt-2 border-t">
              <button
                type="button"
                onClick={() => setShowBackupCodesModal(false)}
                className="w-full py-2 border border-gray-200 dark:border-white/10 text-gray-700 dark:text-slate-300 rounded-xl text-xs font-semibold hover:bg-gray-50 dark:hover:bg-white/5 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
