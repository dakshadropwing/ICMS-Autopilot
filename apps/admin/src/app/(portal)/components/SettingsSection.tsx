'use client';

/**
 * Admin settings.
 *
 * Previously every action here was an `alert('...(Mock)')` -- the profile form
 * and the password form both reported success without sending a request, and
 * the API Keys tab displayed a fabricated `sk_live_...` value. The profile and
 * password endpoints existed the whole time and were simply never called.
 *
 * `tracking_alerts` is the only notification preference the backend actually
 * stores, so it is the only one offered.
 */

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, usersApi } from '@/lib/api';
import { Save, Shield, Bell, User, Key, Loader2, CheckCircle2, AlertCircle, Settings } from 'lucide-react';
import PageIntro from './PageIntro';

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
          : 'bg-red-50 text-red-700 border-red-200'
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
  { id: 'profile', label: 'My Profile', icon: <User size={18} /> },
  { id: 'security', label: 'Security', icon: <Shield size={18} /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
  { id: 'api', label: 'API Keys', icon: <Key size={18} /> },
];

const inputCls =
  'w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] focus:border-[var(--brand-tint-border,#C6E6C9)] outline-none transition-shadow';

export default function SettingsSection() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');

  const [profile, setProfile] = useState({
    full_name: user?.full_name || '',
    phone: user?.phone || '',
  });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<Feedback>(null);

  useEffect(() => {
    if (user) setProfile({ full_name: user.full_name || '', phone: user.phone || '' });
  }, [user?.full_name, user?.phone]);

  const [password, setPassword] = useState({ current: '', new: '', confirm: '' });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<Feedback>(null);

  const [trackingAlerts, setTrackingAlerts] = useState(user?.tracking_alerts ?? true);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<Feedback>(null);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);
    try {
      await usersApi.updateMe({
        full_name: profile.full_name.trim() || null,
        phone: profile.phone.trim() || null,
      });
      await refreshUser();
      setProfileMsg({ tone: 'ok', message: 'Profile saved.' });
    } catch (err) {
      setProfileMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not save your profile.',
      });
    } finally {
      setProfileBusy(false);
    }
  };

  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.new !== password.confirm) {
      setPasswordMsg({ tone: 'error', message: 'The new passwords do not match.' });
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
      setPasswordMsg({ tone: 'ok', message: 'Password updated.' });
    } catch (err) {
      // Surfaces the server's real reason: wrong current password (400) or a
      // new password that fails the strength policy (422).
      setPasswordMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not update your password.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handlePrefsSave = async () => {
    setPrefsBusy(true);
    setPrefsMsg(null);
    try {
      await usersApi.updateMe({ tracking_alerts: trackingAlerts });
      await refreshUser();
      setPrefsMsg({ tone: 'ok', message: 'Preferences saved.' });
    } catch (err) {
      setPrefsMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not save your preferences.',
      });
    } finally {
      setPrefsBusy(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <PageIntro
        icon={Settings}
        title="Account Settings"
        description="Update your own admin profile, change your password, and manage your notification preferences."
      />

      <div className="flex flex-col md:flex-row gap-8">
      <div className="w-full md:w-64 shrink-0 space-y-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-sm transition-colors ${
              activeTab === t.id
                ? 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]'
                : 'text-gray-600 hover:bg-gray-50'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Content Area */}
      <div className="flex-1">
        {activeTab === 'profile' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">
              Profile Settings
            </h3>
            <form onSubmit={handleProfileSave} className="space-y-6 max-w-md">
              <Banner feedback={profileMsg} />
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Email Address (Read-Only)
                </label>
                <input
                  type="email"
                  value={user?.email || ''}
                  readOnly
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-gray-500 cursor-not-allowed"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Full Name</label>
                <input
                  type="text"
                  value={profile.full_name}
                  onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={profile.phone}
                  onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">Role</label>
                <div className="px-4 py-3 bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] rounded-xl font-bold capitalize inline-block">
                  {(user?.role || 'Admin').replace(/_/g, ' ')}
                </div>
              </div>
              <div className="pt-4 border-t">
                <button
                  type="submit"
                  disabled={profileBusy}
                  className="flex items-center gap-2 px-6 py-3 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-60 text-white font-bold rounded-xl transition-colors"
                >
                  {profileBusy ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Save size={18} />
                  )}
                  {profileBusy ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">
              Change Password
            </h3>
            <form onSubmit={handlePasswordSave} className="space-y-6 max-w-md">
              <Banner feedback={passwordMsg} />
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password.current}
                  onChange={(e) => setPassword({ ...password, current: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  New Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={password.new}
                  onChange={(e) => setPassword({ ...password, new: e.target.value })}
                  className={inputCls}
                />
                <p className="text-xs text-gray-500 mt-1.5 font-medium">
                  At least 8 characters, with one uppercase letter and one digit.
                </p>
              </div>
              <div>
                <label className="block text-sm font-bold text-gray-700 mb-2">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={password.confirm}
                  onChange={(e) => setPassword({ ...password, confirm: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="pt-4 border-t">
                <button
                  type="submit"
                  disabled={passwordBusy}
                  className="flex items-center gap-2 px-6 py-3 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-60 text-white font-bold rounded-xl transition-colors"
                >
                  {passwordBusy ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <Shield size={18} />
                  )}
                  {passwordBusy ? 'Updating…' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        )}

        {activeTab === 'notifications' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">
              Notification Preferences
            </h3>
            <div className="space-y-6 max-w-2xl">
              <Banner feedback={prefsMsg} />
              <div className="flex items-center justify-between gap-6">
                <div>
                  <div className="font-bold text-gray-900">Shipment tracking alerts</div>
                  <div className="text-sm text-gray-500 mt-1">
                    Email me when a shipment I am associated with changes status.
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={trackingAlerts}
                    onChange={(e) => setTrackingAlerts(e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--brand-primary,#2C6E35)]"></div>
                </label>
              </div>
              <p className="text-xs text-gray-500 font-medium bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
                This is the only notification preference currently stored per user.
                Booking-alert, daily-revenue and system-error subscriptions need
                backing fields before they can be offered here.
              </p>
            </div>
            <div className="pt-8 border-t mt-8">
              <button
                onClick={handlePrefsSave}
                disabled={prefsBusy}
                className="flex items-center gap-2 px-6 py-3 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] disabled:opacity-60 text-white font-bold rounded-xl transition-colors"
              >
                {prefsBusy ? (
                  <Loader2 size={18} className="animate-spin" />
                ) : (
                  <Save size={18} />
                )}
                {prefsBusy ? 'Saving…' : 'Save Preferences'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'api' && (
          <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
            <h3 className="text-xl font-bold text-gray-900 mb-6 border-b pb-4">
              API Configuration
            </h3>
            <div className="flex items-start gap-3 px-5 py-4 bg-[var(--brand-light,#EAF5EB)] border border-[var(--brand-tint-border,#C6E6C9)] rounded-xl">
              <AlertCircle size={18} className="text-[var(--brand-dark,#1A4A22)] mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <div className="font-bold text-[var(--brand-dark,#1A4A22)]">Not available yet</div>
                <p className="text-[var(--brand-dark,#1A4A22)] mt-1 font-medium">
                  UniEx does not issue API keys. This screen previously displayed a
                  placeholder key that was never real and could not be used or
                  revoked; it has been removed rather than left to mislead. Staff
                  access is via the JWT issued at login.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </div>
  );
}
