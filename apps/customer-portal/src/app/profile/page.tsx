'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, LogOut, Save } from 'lucide-react';
import { useAuth, useRequireAuth } from '@/contexts/AuthContext';
import { AppShell, ShellSkeleton } from '@/components/AppShell';
import { Button, FieldLabel, GlassCard, Notice, SectionHeading } from '@/components/ui';

const MIN_PASSWORD_LENGTH = 8;

export default function ProfilePage() {
  const { ready } = useRequireAuth();
  const { user, logout, refresh } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileResult, setProfileResult] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(
    null
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // Each field owns its own visibility, so revealing one never exposes the other.
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordResult, setPasswordResult] = useState<{
    tone: 'ok' | 'danger';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name ?? '');
      setPhone(user.phone ?? '');
    }
  }, [user]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSavingProfile(true);
    setProfileResult(null);
    try {
      const { usersApi } = await import('@uniex/api-client');
      await usersApi.updateMe({ full_name: fullName.trim(), phone: phone.trim() || null });
      await refresh();
      setProfileResult({ tone: 'ok', text: 'Your details have been saved.' });
    } catch {
      setProfileResult({ tone: 'danger', text: 'We could not save those changes. Please try again.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordResult({
        tone: 'danger',
        text: `Your new password needs at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }

    setChangingPassword(true);
    setPasswordResult(null);
    try {
      const { authApi } = await import('@uniex/api-client');
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPasswordResult({ tone: 'ok', text: 'Password changed. Signing you out now.' });
      setCurrentPassword('');
      setNewPassword('');
      setTimeout(() => {
        logout();
        router.replace('/login');
      }, 1800);
    } catch {
      setPasswordResult({
        tone: 'danger',
        text: 'That did not work. Check your current password and try again.',
      });
    } finally {
      setChangingPassword(false);
    }
  };

  if (!ready) return <ShellSkeleton />;

  const initial = (user?.full_name || user?.email || '?').charAt(0).toUpperCase();

  const inputClass =
    'focus-ring min-h-11 w-full rounded-sm border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground';

  return (
    <AppShell title="Profile">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <GlassCard index={0} className="flex items-center gap-4 p-6">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-accent/15 text-xl font-semibold text-accent">
            {initial}
          </div>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold tracking-tight text-foreground">
              {user?.full_name || 'Your account'}
            </p>
            <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
            <span className="mt-1.5 inline-block rounded-full bg-info-surface px-2.5 py-0.5 text-xs font-medium text-info">
              Customer
            </span>
          </div>
        </GlassCard>

        <GlassCard index={1} className="p-6">
          <form onSubmit={saveProfile} className="space-y-5">
            <SectionHeading>Personal details</SectionHeading>

            {profileResult ? <Notice tone={profileResult.tone}>{profileResult.text}</Notice> : null}

            <div className="space-y-2">
              <label htmlFor="full-name" className="block text-sm font-medium text-foreground">
                Full name
              </label>
              <input
                id="full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                style={{ borderColor: 'var(--glass-border)' }}
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="phone" className="block text-sm font-medium text-foreground">
                Phone
              </label>
              <input
                id="phone"
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                placeholder="Optional"
                style={{ borderColor: 'var(--glass-border)' }}
                className={inputClass}
              />
            </div>

            <div className="space-y-2">
              <FieldLabel>Email</FieldLabel>
              <p className="text-sm text-foreground">{user?.email}</p>
              <p className="text-xs text-muted-foreground">
                Contact support if you need to change the email on your account.
              </p>
            </div>

            <Button type="submit" disabled={savingProfile}>
              <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {savingProfile ? 'Saving' : 'Save changes'}
            </Button>
          </form>
        </GlassCard>

        <GlassCard index={2} className="p-6">
          <form onSubmit={changePassword} className="space-y-5">
            <SectionHeading>Change password</SectionHeading>

            {passwordResult ? (
              <Notice tone={passwordResult.tone}>{passwordResult.text}</Notice>
            ) : null}

            <div className="space-y-2">
              <label htmlFor="current-password" className="block text-sm font-medium text-foreground">
                Current password
              </label>
              <div className="relative">
                <input
                  id="current-password"
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                  style={{ borderColor: 'var(--glass-border)' }}
                  className={`${inputClass} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((visible) => !visible)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  aria-pressed={showCurrent}
                  className="focus-ring absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground"
                >
                  {showCurrent ? (
                    <EyeOff className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="new-password" className="block text-sm font-medium text-foreground">
                New password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  required
                  aria-describedby="new-password-hint"
                  style={{ borderColor: 'var(--glass-border)' }}
                  className={`${inputClass} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((visible) => !visible)}
                  aria-label={showNew ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showNew}
                  className="focus-ring absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground"
                >
                  {showNew ? (
                    <EyeOff className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
              <p id="new-password-hint" className="text-xs text-muted-foreground">
                At least {MIN_PASSWORD_LENGTH} characters. You will be signed out afterwards.
              </p>
            </div>

            <Button
              type="submit"
              variant="ghost"
              disabled={changingPassword || !currentPassword || !newPassword}
            >
              {changingPassword ? 'Updating' : 'Update password'}
            </Button>
          </form>
        </GlassCard>

        {/* Sign out sits in its own card, away from the save buttons above. */}
        <GlassCard index={3} className="flex flex-wrap items-center justify-between gap-4 p-6">
          <div>
            <p className="text-sm font-medium text-foreground">Sign out</p>
            <p className="text-sm text-muted-foreground">
              You will need your password to sign back in.
            </p>
          </div>
          <Button
            variant="danger"
            onClick={() => {
              logout();
              router.replace('/login');
            }}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Sign out
          </Button>
        </GlassCard>
      </div>
    </AppShell>
  );
}
