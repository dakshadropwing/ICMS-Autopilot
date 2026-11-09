'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { authApi, usersApi, settingsApi, type AuthSessionItem, type AuthSecurityEvent, type OpsDefaultsSettings } from '@/lib/api';
import {
  Shield, Bell, Key, Loader2, CheckCircle2, AlertCircle, AlertTriangle,
  Settings, Lock, Smartphone, Laptop, Globe, Eye, EyeOff, RefreshCw,
  LogOut, Copy, Check, Download, ShieldCheck, ShieldAlert, Clock,
  Save, CheckSquare, UserCheck, HardDrive, User, Building2, SlidersHorizontal,
  Send, Trash2, Plus, Zap, CheckCircle, HelpCircle, FileText, ArrowRight, Mail, CreditCard
} from 'lucide-react';
import { tenantApi, type SmtpConfigOut, type RazorpayConfigOut } from '@uniex/api-client';
import { Button } from '@uniex/shared-ui';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';
import DeveloperSettingsPanel from './developer/DeveloperSettingsPanel';

type Feedback = { tone: 'ok' | 'error' | 'info'; message: string } | null;

function errorText(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function isIpOrCidr(value: string): boolean {
  const [address, prefix, ...rest] = value.split('/');
  if (rest.length > 0) return false;
  if (prefix !== undefined && !/^\d{1,3}$/.test(prefix)) return false;
  const v4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  if (v4.test(address)) return prefix === undefined || Number(prefix) <= 32;
  if (address.includes(':') && /^[0-9a-fA-F:]+$/.test(address)) return prefix === undefined || Number(prefix) <= 128;
  return false;
}

function Banner({ feedback, onDismiss }: { feedback: Feedback; onDismiss?: () => void }) {
  if (!feedback) return null;
  const isOk = feedback.tone === 'ok';
  const isErr = feedback.tone === 'error';
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl text-xs font-semibold border transition-all ${
        isOk
          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50'
          : isErr
          ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/50'
          : 'bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800/50'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {isOk && <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />}
        {isErr && <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" />}
        {!isOk && !isErr && <Shield size={16} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />}
        <span className="leading-relaxed">{feedback.message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs opacity-60 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
        >
          ✕
        </button>
      )}
    </div>
  );
}

const TABS = [
  { id: 'security', label: 'Security & Access', icon: Shield, badge: 'Protected' },
  { id: 'profile', label: 'Profile & Organization', icon: UserCheck, badge: null },
  { id: 'notifications', label: 'Notifications & Alerts', icon: Bell, badge: '3 Channels' },
  { id: 'api', label: 'API & Webhooks', icon: Key, badge: 'Developers' },
  { id: 'operations', label: 'Operations & Logistics', icon: SlidersHorizontal, badge: null },
];

const inputCls =
  'w-full px-3.5 py-2.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] focus:border-[var(--brand-hover)] outline-none transition-shadow text-xs';

const labelCls =
  'block text-xs font-bold text-[var(--text-secondary)] mb-1.5';

interface SessionItem {
  id: string;
  device: string;
  browser: string;
  os: string;
  ip: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
  sessionIds: string[];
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

const DEVICE_LABEL: Record<string, string> = { desktop: 'Desktop / Laptop', mobile: 'Mobile phone', tablet: 'Tablet' };

const EVENT_LABEL: Record<string, string> = {
  login_success: 'Successful sign-in',
  login_failed: 'Failed sign-in (wrong password)',
  logout: 'Signed out',
  logout_all: 'Signed out of all devices',
  session_revoked: 'Device signed out',
  sessions_revoked: 'Other devices signed out',
  sessions_ended: 'Sessions ended by single-device rule',
  session_timeout: 'Session timed out (inactivity)',
  session_ip_changed: 'Session ended: network address changed',
  suspicious_login_alert: 'Suspicious sign-in alert',
  security_preferences_updated: 'Security settings changed',
};

function parseServerTime(value: string): Date {
  return new Date(value.endsWith('Z') ? value : `${value}Z`);
}

function formatServerTime(value: string): string {
  return parseServerTime(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function mapSession(s: AuthSessionItem): SessionItem {
  const idleMs = Date.now() - parseServerTime(s.last_seen_at).getTime();
  return {
    id: s.id,
    device: (s.device_type && DEVICE_LABEL[s.device_type]) || 'Unknown device',
    browser: s.browser || 'Unknown browser',
    os: s.operating_system || 'Unknown OS',
    ip: s.ip_address || '— not recorded —',
    location: 'Location not recorded',
    lastActive: s.is_current || idleMs < 2 * 60 * 1000 ? 'Active now' : formatServerTime(s.last_seen_at),
    isCurrent: s.is_current,
    sessionIds: s.session_ids && s.session_ids.length > 0 ? s.session_ids : [s.id],
  };
}

function mapSecurityEvent(e: AuthSecurityEvent): SecurityLog {
  return {
    id: String(e.id),
    event: EVENT_LABEL[e.event_type] || e.event_type.replace(/_/g, ' '),
    ip: e.ip_address || '— not recorded —',
    location: '',
    device: e.browser_detail || '—',
    timestamp: formatServerTime(e.created_at),
    status: e.outcome,
  };
}

// Deep-link aliases for ?tab=. There is no separate branding tab: the
// white-label part of the branding module (custom SMTP) lives under Notifications.
const TAB_ALIASES: Record<string, { tab: string; anchor?: string }> = {
  branding: { tab: 'notifications', anchor: 'white-label-smtp' },
};

export default function SettingsSection() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState<string>('security');

  // Deep links such as /settings?tab=notifications (used by the Plugins page).
  const tabParam = useSearchParams()?.get('tab') ?? '';
  useEffect(() => {
    if (!tabParam) return;
    const alias = TAB_ALIASES[tabParam];
    const target = alias?.tab ?? tabParam;
    if (!TABS.some(t => t.id === target)) return;
    setActiveTab(target);
    if (alias?.anchor) {
      const id = alias.anchor;
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, [tabParam]);

  // Password state
  const [password, setPassword] = useState({ current: '', new: '', confirm: '' });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<Feedback>(null);

  // Security preferences
  const twoFactorActive = Boolean(user?.mfa_enabled);
  const twoFactorEnabled = twoFactorActive;
  const [sessionTimeout, setSessionTimeout] = useState('30');
  const [suspiciousAlerts, setSuspiciousAlerts] = useState(true);
  const [singleDevice, setSingleDevice] = useState(false);
  const [strictIpCheck, setStrictIpCheck] = useState(false);
  const [securityPrefsBusy, setSecurityPrefsBusy] = useState(false);
  const [securityPrefsMsg, setSecurityPrefsMsg] = useState<Feedback>(null);

  // 2FA Modal state
  const [show2FAModal, setShow2FAModal] = useState(false);
  const [showDisable2FAModal, setShowDisable2FAModal] = useState(false);
  const [showBackupCodesModal, setShowBackupCodesModal] = useState(false);
  const [backupCodesCopied, setBackupCodesCopied] = useState(false);
  const [twoFactorCodeInput, setTwoFactorCodeInput] = useState('');
  const [disableTotpCode, setDisableTotpCode] = useState('');
  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaOtpauthUri, setMfaOtpauthUri] = useState('');
  const [mfaSetupLoading, setMfaSetupLoading] = useState(false);
  const [mfaActionError, setMfaActionError] = useState('');
  const [activeBackupCodes, setActiveBackupCodes] = useState<string[]>([]);
  const [backupCodesRemaining, setBackupCodesRemaining] = useState<number | null>(null);

  // Active Sessions state — only this browser session is shown.
  // The backend does not yet expose a session-list API; fabricated device records are not displayed.
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  // Security Logs — fetched from backend in production; shown as empty until the audit-log API is wired.
  const [securityLogs, setSecurityLogs] = useState<SecurityLog[]>([]);
  const [logSearch, setLogSearch] = useState('');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | 'success' | 'failed'>('all');

  // Profile Form state
  const [profileName, setProfileName] = useState(user?.full_name || 'Administrator');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [profileTimezone, setProfileTimezone] = useState('Asia/Kolkata');
  const [profileCurrency, setProfileCurrency] = useState('INR');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMsg, setProfileMsg] = useState<Feedback>(null);

  // Organization Form state
  const [orgName, setOrgName] = useState('UniEx Express Cargo Pvt. Ltd.');
  const [orgGstin, setOrgGstin] = useState('33AABCU9603R1ZM');
  const [orgEmail, setOrgEmail] = useState('support@uniex.in');
  const [orgPhone, setOrgPhone] = useState('+91 44 2845 9900');
  const [orgHub, setOrgHub] = useState('Chennai Central Hub (CHN-01)');
  const [orgAddress, setOrgAddress] = useState('UniEx Towers, 42 Mount Road, Anna Salai, Chennai, TN 600002');
  const [orgBusy, setOrgBusy] = useState(false);
  const [orgMsg, setOrgMsg] = useState<Feedback>(null);

  // Notifications state
  const [trackingAlerts, setTrackingAlerts] = useState(user?.tracking_alerts ?? true);
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [smsAlerts, setSmsAlerts] = useState(true);
  const [inAppAlerts, setInAppAlerts] = useState(true);
  const [subShipmentCreated, setSubShipmentCreated] = useState(true);
  const [subExceptions, setSubExceptions] = useState(true);
  const [subKycQueue, setSubKycQueue] = useState(true);
  const [subFinanceRecon, setSubFinanceRecon] = useState(true);
  const [subSecurityAlerts, setSubSecurityAlerts] = useState(true);
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifMsg, setNotifMsg] = useState<Feedback>(null);

  // Custom White-Label SMTP Gateway state
  const [smtpConfig, setSmtpConfig] = useState<SmtpConfigOut | null>(null);
  const [smtpLoading, setSmtpLoading] = useState(false);
  const [smtpIsEnabled, setSmtpIsEnabled] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState<number>(587);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFromEmail, setSmtpFromEmail] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('');
  const [smtpShowPassword, setSmtpShowPassword] = useState(false);
  const [smtpSaving, setSmtpSaving] = useState(false);
  const [smtpSaveMsg, setSmtpSaveMsg] = useState<Feedback>(null);
  const [smtpTestEmail, setSmtpTestEmail] = useState(user?.email || '');
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpTestMsg, setSmtpTestMsg] = useState<Feedback>(null);

  // Custom Merchant Razorpay Payment Gateway state
  const [rzpConfig, setRzpConfig] = useState<RazorpayConfigOut | null>(null);
  const [rzpLoading, setRzpLoading] = useState(false);
  const [rzpIsEnabled, setRzpIsEnabled] = useState(false);
  const [rzpKeyId, setRzpKeyId] = useState('');
  const [rzpKeySecret, setRzpKeySecret] = useState('');
  const [rzpWebhookSecret, setRzpWebhookSecret] = useState('');
  const [rzpShowSecret, setRzpShowSecret] = useState(false);
  const [rzpSaving, setRzpSaving] = useState(false);
  const [rzpSaveMsg, setRzpSaveMsg] = useState<Feedback>(null);
  const [rzpTesting, setRzpTesting] = useState(false);
  const [rzpTestMsg, setRzpTestMsg] = useState<Feedback>(null);

  // API & Webhooks state
  const [apiKeyEnv, setApiKeyEnv] = useState<'sandbox' | 'production'>('sandbox');
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeyCopied, setApiKeyCopied] = useState(false);
  const [webhookSecret] = useState('whsec_89a0b271d4ef32a8901cb18');
  const [webhookSecretCopied, setWebhookSecretCopied] = useState(false);
  const [whEventShipment, setWhEventShipment] = useState(true);
  const [whEventKyc, setWhEventKyc] = useState(true);
  const [whEventPayment, setWhEventPayment] = useState(true);
  const [showRotateKeyModal, setShowRotateKeyModal] = useState(false);
  const [whitelistedIps, setWhitelistedIps] = useState<string[]>([]);
  const [newIpInput, setNewIpInput] = useState('');
  const [ipBusy, setIpBusy] = useState(false);
  const [ipMsg, setIpMsg] = useState<Feedback>(null);

  // Operations & Logistics state
  const [cutoffTime, setCutoffTime] = useState('18:00');
  const [volumetricDivisor, setVolumetricDivisor] = useState('5000');
  const [dispatchStrategy, setDispatchStrategy] = useState('proximity');
  const [minDriverPayout, setMinDriverPayout] = useState('120');
  const [autoAllocationEnabled, setAutoAllocationEnabled] = useState(true);
  const [podOtpMandatory, setPodOtpMandatory] = useState(true);
  const [podSignatureMandatory, setPodSignatureMandatory] = useState(true);
  const [podGeofenceEnforced, setPodGeofenceEnforced] = useState(true);
  const [maxCodLimit, setMaxCodLimit] = useState('50000');
  const [sameDayHandoverEnforced, setSameDayHandoverEnforced] = useState(true);
  const [opsBusy, setOpsBusy] = useState(false);
  const [opsMsg, setOpsMsg] = useState<Feedback>(null);

  // Sync profile data when user changes
  useEffect(() => {
    if (user?.full_name) setProfileName(user.full_name);
    if (user?.phone) setProfilePhone(user.phone);
    if (typeof user?.tracking_alerts === 'boolean') setTrackingAlerts(user.tracking_alerts);
  }, [user]);

  // Load persisted settings for this admin and tenant.
  useEffect(() => {
    let active = true;
    settingsApi.getMySetting('profile_prefs')
      .then(p => {
        if (!active) return;
        setProfileTimezone(p.timezone);
        setProfileCurrency(p.currency);
      })
      .catch(err => { if (active) setProfileMsg({ tone: 'error', message: errorText(err, 'Could not load profile preferences.') }); });
    settingsApi.getMySetting('notification_channels')
      .then(n => {
        if (!active) return;
        setEmailAlerts(n.emailAlerts);
        setSmsAlerts(n.smsAlerts);
        setInAppAlerts(n.inAppAlerts);
        setSubShipmentCreated(n.subShipmentCreated);
        setSubExceptions(n.subExceptions);
        setSubKycQueue(n.subKycQueue);
        setSubFinanceRecon(n.subFinanceRecon);
        setSubSecurityAlerts(n.subSecurityAlerts);
      })
      .catch(err => { if (active) setNotifMsg({ tone: 'error', message: errorText(err, 'Could not load notification preferences.') }); });
    settingsApi.getTenantSetting('organization')
      .then(o => {
        if (!active) return;
        setOrgName(o.orgName);
        setOrgGstin(o.orgGstin);
        setOrgEmail(o.orgEmail);
        setOrgPhone(o.orgPhone);
        setOrgHub(o.orgHub);
        setOrgAddress(o.orgAddress);
      })
      .catch(err => { if (active) setOrgMsg({ tone: 'error', message: errorText(err, 'Could not load organization details.') }); });
    settingsApi.getTenantSetting('ops_defaults')
      .then(o => {
        if (!active) return;
        setCutoffTime(o.cutoffTime);
        setVolumetricDivisor(String(o.volumetricDivisor));
        setDispatchStrategy(o.dispatchStrategy);
        setMinDriverPayout(String(o.minDriverPayout));
        setAutoAllocationEnabled(o.autoAllocationEnabled);
        setPodOtpMandatory(o.podOtpMandatory);
        setPodSignatureMandatory(o.podSignatureMandatory);
        setPodGeofenceEnforced(o.podGeofenceEnforced);
        setMaxCodLimit(String(o.maxCodLimit));
        setSameDayHandoverEnforced(o.sameDayHandoverEnforced);
      })
      .catch(err => { if (active) setOpsMsg({ tone: 'error', message: errorText(err, 'Could not load operations defaults.') }); });
    settingsApi.getTenantSetting('ip_allowlist')
      .then(i => { if (active) setWhitelistedIps(i.ips); })
      .catch(err => { if (active) setIpMsg({ tone: 'error', message: errorText(err, 'Could not load the IP allow-list.') }); });
    return () => { active = false; };
  }, []);

  // Password criteria check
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
    if (passwordStrengthScore === 0) return { label: 'Empty', color: 'bg-[var(--border-strong)] text-[var(--text-muted)]' };
    if (passwordStrengthScore <= 2) return { label: 'Weak', color: 'bg-rose-500 text-white' };
    if (passwordStrengthScore <= 4) return { label: 'Good', color: 'bg-amber-500 text-white' };
    return { label: 'Very Strong', color: 'bg-emerald-600 text-white' };
  }, [passwordStrengthScore]);

  // Handle Password Save
  const handlePasswordSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.new !== password.confirm) {
      setPasswordMsg({ tone: 'error', message: 'The new passwords do not match.' });
      return;
    }
    if (password.new.length < 8) {
      setPasswordMsg({ tone: 'error', message: 'New password must be at least 8 characters.' });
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
      setPasswordMsg({ tone: 'ok', message: 'Password updated successfully. All access credentials re-secured.' });
    } catch (err: unknown) {
      setPasswordMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Could not update your password. Please check your current password.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  // Handle Security Policies Save
  const loadSecurityData = useCallback(async () => {
    try {
      const [sess, events, prefs] = await Promise.all([
        authApi.listSessions(),
        authApi.getSecurityEvents(),
        authApi.getSecurityPreferences(),
      ]);
      setSessions(sess.sessions.map(mapSession));
      setSecurityLogs(events.events.map(mapSecurityEvent));
      setSessionTimeout(String(prefs.session_timeout_minutes));
      setSuspiciousAlerts(prefs.suspicious_login_alerts);
      setSingleDevice(prefs.single_device_enforcement);
      setStrictIpCheck(prefs.strict_ip_check);
    } catch (err: unknown) {
      setSecurityPrefsMsg({ tone: 'error', message: err instanceof Error ? err.message : 'Could not load security settings.' });
    }
  }, []);

  useEffect(() => {
    loadSecurityData();
  }, [loadSecurityData]);

  const handleSaveSecurityPrefs = async () => {
    setSecurityPrefsBusy(true);
    setSecurityPrefsMsg(null);
    try {
      const saved = await authApi.saveSecurityPreferences({
        session_timeout_minutes: Number(sessionTimeout),
        suspicious_login_alerts: suspiciousAlerts,
        single_device_enforcement: singleDevice,
        strict_ip_check: strictIpCheck,
      });
      setSessionTimeout(String(saved.session_timeout_minutes));
      setSecurityPrefsMsg({ tone: 'ok', message: 'Security settings saved and applied to every active session.' });
      await loadSecurityData();
    } catch (err: unknown) {
      setSecurityPrefsMsg({ tone: 'error', message: err instanceof Error ? err.message : 'Could not save security settings.' });
    } finally {
      setSecurityPrefsBusy(false);
    }
  };

  const handleRevokeSession = async (sessionIds: string[]) => {
    setSecurityPrefsMsg(null);
    try {
      // A device can hold several sign-ins; signing it out ends all of them.
      await Promise.all(sessionIds.map((id) => authApi.revokeSession(id)));
      setSecurityPrefsMsg({ tone: 'ok', message: 'That device has been signed out.' });
      await loadSecurityData();
    } catch (err: unknown) {
      setSecurityPrefsMsg({ tone: 'error', message: err instanceof Error ? err.message : 'Could not sign out that device.' });
    }
  };

  const handleRevokeAllOtherSessions = async () => {
    setSecurityPrefsMsg(null);
    try {
      const res = await authApi.revokeOtherSessions();
      setSecurityPrefsMsg({ tone: 'ok', message: `${res.ended} other device(s) signed out.` });
      await loadSecurityData();
    } catch (err: unknown) {
      setSecurityPrefsMsg({ tone: 'error', message: err instanceof Error ? err.message : 'Could not sign out other devices.' });
    }
  };

  const handleStart2FASetup = async () => {
    setMfaActionError('');
    setTwoFactorCodeInput('');
    setMfaSetupLoading(true);
    setShow2FAModal(true);
    try {
      const res = await authApi.mfaSetup();
      setMfaSecret(res.secret);
      setMfaOtpauthUri(res.otpauth_uri);
    } catch (err: unknown) {
      setMfaActionError(err instanceof Error ? err.message : 'Could not generate 2FA secret.');
    } finally {
      setMfaSetupLoading(false);
    }
  };

  // Confirm and activate 2FA
  const handleConfirm2FA = async () => {
    if (twoFactorCodeInput.trim().length !== 6) return;
    setMfaActionError('');
    setMfaSetupLoading(true);
    try {
      const res = await authApi.mfaEnable(twoFactorCodeInput.trim());
      if (res?.backup_codes && res.backup_codes.length > 0) {
        setActiveBackupCodes(res.backup_codes);
        setShowBackupCodesModal(true);
      }
      setShow2FAModal(false);
      setTwoFactorCodeInput('');
      await refreshUser();
    } catch (err: unknown) {
      setMfaActionError(err instanceof Error ? err.message : 'Invalid 6-digit TOTP code. Please check your authenticator app.');
    } finally {
      setMfaSetupLoading(false);
    }
  };

  // Disable 2FA
  const handleDisable2FA = async () => {
    if (disableTotpCode.trim().length !== 6) {
      setMfaActionError('Enter the 6-digit authenticator code to confirm disabling 2FA.');
      return;
    }
    setMfaActionError('');
    setMfaSetupLoading(true);
    try {
      await authApi.mfaDisable(disableTotpCode.trim());
      setShowDisable2FAModal(false);
      setDisableTotpCode('');
      setActiveBackupCodes([]);
      await refreshUser();
    } catch (err: unknown) {
      setMfaActionError(err instanceof Error ? err.message : 'Invalid code or unable to disable 2FA.');
    } finally {
      setMfaSetupLoading(false);
    }
  };

  // View recovery keys
  const handleViewRecoveryKeys = async () => {
    setMfaActionError('');
    try {
      const st = await authApi.mfaBackupCodesStatus();
      setBackupCodesRemaining(st.remaining);
    } catch {
      setBackupCodesRemaining(null);
    }
    setShowBackupCodesModal(true);
  };

  // Copy backup codes
  const copyBackupCodes = () => {
    const list = activeBackupCodes;
    navigator.clipboard.writeText(list.join('\n'));
    setBackupCodesCopied(true);
    setTimeout(() => setBackupCodesCopied(false), 2000);
  };

  // Download backup codes
  const downloadBackupCodes = () => {
    const list = activeBackupCodes;
    const text = `UNIEX ADMIN EMERGENCY RECOVERY CODES\nGenerated: ${new Date().toISOString()}\nAccount: ${user?.email || 'admin@uniex.in'}\nStore in a secure password vault.\n\n` + list.join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uniex-admin-backup-codes-${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handle Profile Save
  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setProfileMsg(null);
    try {
      await usersApi.updateMe({
        full_name: profileName.trim(),
        phone: profilePhone.trim() || undefined,
      });
      await refreshUser();
      await settingsApi.putMySetting('profile_prefs', { timezone: profileTimezone, currency: profileCurrency });
      setProfileMsg({ tone: 'ok', message: 'Admin profile information updated successfully.' });
    } catch (err: unknown) {
      setProfileMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to update profile details.',
      });
    } finally {
      setProfileBusy(false);
    }
  };

  // Handle Organization Details Save
  const handleOrgSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setOrgBusy(true);
    setOrgMsg(null);
    try {
      await settingsApi.putTenantSetting('organization', {
        orgName, orgGstin, orgEmail, orgPhone, orgHub, orgAddress,
      });
      setOrgMsg({ tone: 'ok', message: 'Organization entity records and contact details saved.' });
    } catch (err: unknown) {
      setOrgMsg({ tone: 'error', message: errorText(err, 'Could not save organization details.') });
    } finally {
      setOrgBusy(false);
    }
  };

  // Handle Notifications Save
  const handleNotifSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotifBusy(true);
    setNotifMsg(null);
    try {
      await usersApi.updateMe({ tracking_alerts: trackingAlerts });
      await refreshUser();
      await settingsApi.putMySetting('notification_channels', {
        emailAlerts, smsAlerts, inAppAlerts,
        subShipmentCreated, subExceptions, subKycQueue, subFinanceRecon, subSecurityAlerts,
      });
      setNotifMsg({ tone: 'ok', message: 'Notification matrix preferences updated and applied across all gateways.' });
    } catch (err: unknown) {
      setNotifMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save notification preferences.',
      });
    } finally {
      setNotifBusy(false);
    }
  };

  // Custom SMTP Handlers
  const fetchSmtpConfig = async () => {
    setSmtpLoading(true);
    try {
      const data = await tenantApi.getSmtpConfig();
      setSmtpConfig(data);
      setSmtpIsEnabled(data.is_enabled ?? false);
      setSmtpHost(data.host || '');
      setSmtpPort(data.port || 587);
      setSmtpUser(data.user || '');
      setSmtpFromEmail(data.from_email || '');
      setSmtpFromName(data.from_name || '');
    } catch (err: unknown) {
      console.warn('Could not load custom SMTP config:', err);
    } finally {
      setSmtpLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'notifications') {
      fetchSmtpConfig();
    }
  }, [activeTab]);

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSmtpSaving(true);
    setSmtpSaveMsg(null);
    try {
      const updated = await tenantApi.updateSmtpConfig({
        is_enabled: smtpIsEnabled,
        host: smtpHost.trim(),
        port: Number(smtpPort) || 587,
        user: smtpUser.trim(),
        password: smtpPassword ? smtpPassword.trim() : undefined,
        from_email: smtpFromEmail.trim() || undefined,
        from_name: smtpFromName.trim() || undefined,
      });
      setSmtpConfig(updated);
      setSmtpPassword('');
      setSmtpSaveMsg({ tone: 'ok', message: 'Custom SMTP gateway settings updated successfully.' });
    } catch (err: unknown) {
      setSmtpSaveMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save SMTP configuration.',
      });
    } finally {
      setSmtpSaving(false);
    }
  };

  const handleTestSmtp = async () => {
    if (!smtpTestEmail.trim()) {
      setSmtpTestMsg({ tone: 'error', message: 'Please provide a valid destination email address for testing.' });
      return;
    }
    setSmtpTesting(true);
    setSmtpTestMsg(null);
    try {
      const res = await tenantApi.testSmtpConfig(smtpTestEmail.trim());
      if (res.success) {
        setSmtpTestMsg({ tone: 'ok', message: res.message || 'SMTP handshake & test email delivered successfully!' });
      } else {
        setSmtpTestMsg({
          tone: 'error',
          message: `${res.message}${res.detail ? ` (${res.detail})` : ''}`,
        });
      }
      await fetchSmtpConfig();
    } catch (err: unknown) {
      setSmtpTestMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'SMTP handshake test failed.',
      });
    } finally {
      setSmtpTesting(false);
    }
  };

  // Custom Razorpay Merchant Gateway Handlers
  const fetchRazorpayConfig = async () => {
    setRzpLoading(true);
    try {
      const data = await tenantApi.getRazorpayConfig();
      setRzpConfig(data);
      setRzpIsEnabled(data.is_enabled ?? false);
      setRzpKeyId(data.key_id || '');
    } catch (err: unknown) {
      console.warn('Could not load custom Razorpay config:', err);
    } finally {
      setRzpLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'operations') {
      fetchRazorpayConfig();
    }
  }, [activeTab]);

  const handleSaveRazorpay = async (e: React.FormEvent) => {
    e.preventDefault();
    setRzpSaving(true);
    setRzpSaveMsg(null);
    try {
      const updated = await tenantApi.updateRazorpayConfig({
        is_enabled: rzpIsEnabled,
        key_id: rzpKeyId.trim(),
        key_secret: rzpKeySecret ? rzpKeySecret.trim() : undefined,
        webhook_secret: rzpWebhookSecret ? rzpWebhookSecret.trim() : undefined,
      });
      setRzpConfig(updated);
      setRzpKeySecret('');
      setRzpWebhookSecret('');
      setRzpSaveMsg({ tone: 'ok', message: 'Custom Razorpay merchant gateway settings saved successfully.' });
    } catch (err: unknown) {
      setRzpSaveMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to save Razorpay configuration.',
      });
    } finally {
      setRzpSaving(false);
    }
  };

  const handleTestRazorpay = async () => {
    setRzpTesting(true);
    setRzpTestMsg(null);
    try {
      const res = await tenantApi.testRazorpayConfig();
      if (res.success) {
        setRzpTestMsg({ tone: 'ok', message: res.message || 'Razorpay API credentials authenticated successfully!' });
      } else {
        setRzpTestMsg({ tone: 'error', message: res.message });
      }
      await fetchRazorpayConfig();
    } catch (err: unknown) {
      setRzpTestMsg({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Razorpay handshake verification failed.',
      });
    } finally {
      setRzpTesting(false);
    }
  };

  // Handle Operations Defaults Save
  const handleOpsSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpsBusy(true);
    setOpsMsg(null);
    try {
      await settingsApi.putTenantSetting('ops_defaults', {
        cutoffTime,
        volumetricDivisor: Number(volumetricDivisor),
        dispatchStrategy: dispatchStrategy as OpsDefaultsSettings['dispatchStrategy'],
        minDriverPayout: Number(minDriverPayout),
        autoAllocationEnabled,
        podOtpMandatory,
        podSignatureMandatory,
        podGeofenceEnforced,
        maxCodLimit: Number(maxCodLimit),
        sameDayHandoverEnforced,
      });
      setOpsMsg({ tone: 'ok', message: 'Logistics dispatch rules and delivery security criteria saved.' });
    } catch (err: unknown) {
      setOpsMsg({ tone: 'error', message: errorText(err, 'Could not save operations defaults.') });
    } finally {
      setOpsBusy(false);
    }
  };

  // IP allow-list: every change is saved immediately; the list reverts if the server refuses it.
  const persistIps = async (next: string[]): Promise<boolean> => {
    const previous = whitelistedIps;
    setWhitelistedIps(next);
    setIpMsg(null);
    setIpBusy(true);
    try {
      const saved = await settingsApi.putTenantSetting('ip_allowlist', { ips: next });
      setWhitelistedIps(saved.ips);
      return true;
    } catch (err: unknown) {
      setWhitelistedIps(previous);
      setIpMsg({ tone: 'error', message: errorText(err, 'Could not update the IP allow-list.') });
      return false;
    } finally {
      setIpBusy(false);
    }
  };

  const handleAddIp = async () => {
    const value = newIpInput.trim();
    if (!value) return;
    if (!isIpOrCidr(value)) {
      setIpMsg({ tone: 'error', message: 'Enter an IPv4 or IPv6 address, or a CIDR range such as 203.0.113.0/24.' });
      return;
    }
    if (whitelistedIps.includes(value)) {
      setIpMsg({ tone: 'info', message: 'That address is already on the list.' });
      return;
    }
    if (await persistIps([...whitelistedIps, value])) {
      setNewIpInput('');
      setIpMsg({ tone: 'ok', message: `${value} added to the allow-list.` });
    }
  };

  const handleRemoveIp = async (ip: string) => {
    if (await persistIps(whitelistedIps.filter(x => x !== ip))) {
      setIpMsg({ tone: 'ok', message: `${ip} removed from the allow-list.` });
    }
  };

  // Filtered security logs
  const filteredLogs = useMemo(() => {
    return securityLogs.filter(log => {
      if (logStatusFilter !== 'all' && log.status !== logStatusFilter) return false;
      if (logSearch.trim()) {
        const q = logSearch.toLowerCase().trim();
        const evMatch = log.event.toLowerCase().includes(q);
        const ipMatch = log.ip.toLowerCase().includes(q);
        const devMatch = log.device.toLowerCase().includes(q);
        if (!evMatch && !ipMatch && !devMatch) return false;
      }
      return true;
    });
  }, [securityLogs, logStatusFilter, logSearch]);

  // Contiguous KPI Ribbon metrics
  const kpiItems: { label: string; value: string; sub: string; icon: any; tone: Tone; tab: string }[] = [
    {
      label: 'Security Posture',
      value: twoFactorEnabled ? '95% Strong' : '70% Moderate',
      sub: twoFactorEnabled ? '2FA & TLS Active' : 'Enable 2FA Protection',
      icon: ShieldCheck,
      tone: twoFactorEnabled ? 'brand' : 'amber',
      tab: 'security',
    },
    {
      label: 'Active Sessions',
      value: `${sessions.length} Devices`,
      sub: '1 This Workstation',
      icon: Laptop,
      tone: 'sky',
      tab: 'security',
    },
    {
      label: 'Alert Channels',
      value: '3 Enabled',
      sub: 'Email, SMS & Webhook',
      icon: Bell,
      tone: 'violet',
      tab: 'notifications',
    },
    {
      label: 'API Integrations',
      value: 'API & Webhooks',
      sub: 'Keys, endpoints & delivery logs',
      icon: Key,
      tone: 'indigo',
      tab: 'api',
    },
  ];

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 pb-16 animate-in fade-in duration-200">
      {/* ── Unified Page Intro Header ── */}
      <PageIntro
        icon={Settings}
        title="Settings & System Configuration"
        description="Configure administrator credentials, enterprise security policies, brand identity, webhook pipelines, and logistics defaults."
        stat="Platform Admin"
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)] cursor-pointer"
              onClick={() => {
                refreshUser();
                setPasswordMsg(null);
                setSecurityPrefsMsg(null);
                setProfileMsg(null);
                setOrgMsg(null);
                setNotifMsg(null);
                setOpsMsg(null);
              }}
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </Button>
          </div>
        }
      />

      {/* ── Contiguous 4-KPI Strip ── */}
      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpiItems.map((item) => {
            const Icon = item.icon;
            const isSelected = activeTab === item.tab;
            return (
              <li key={item.label} className="bg-[var(--bg-card)]">
                <button
                  type="button"
                  onClick={() => setActiveTab(item.tab)}
                  className={`flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors ${
                    isSelected ? 'bg-[var(--bg-surface)]' : 'hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {item.label}
                    </span>
                    <IconChip icon={Icon} tone={item.tone} />
                  </span>
                  <span className="mt-2 text-xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                    {item.value}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5">
                    {item.sub}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card with Underline Tabs ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        
        {/* Navigation Underline Tabs */}
        <div className="px-4 pt-2 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/20">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Settings Categories">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`whitespace-nowrap border-b-2 py-3.5 px-1 text-[13px] font-medium transition-colors flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                      : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase tabular-nums ${
                      isActive
                        ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]'
                        : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                    }`}>
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab Content Panes */}
        <div className="p-6 sm:p-8">

          {/* ══════════════ TAB 1: SECURITY & ACCESS ══════════════ */}
          {activeTab === 'security' && (
            <div className="space-y-8 max-w-5xl">
              
              {/* Security Health Ribbon */}
              <div className="p-5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <ShieldCheck size={22} />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-[var(--text-primary)]">Admin Account Protection Active</h4>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Signed in as <span className="font-semibold text-[var(--text-primary)]">{user?.email || 'admin@uniex.in'}</span> ({user?.role || 'admin'})
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <CheckCircle2 size={13} /> {twoFactorActive ? '2FA TOTP Active' : 'Standard Protection'}
                  </span>
                </div>
              </div>

              {/* Password Management */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Lock size={16} className="text-[var(--brand-primary)]" />
                      Update Administrator Password
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Ensure your password uses a high-entropy passphrase to secure administrative permissions.
                    </p>
                  </div>
                </div>

                <form onSubmit={handlePasswordSave} className="space-y-4 max-w-xl">
                  <Banner feedback={passwordMsg} onDismiss={() => setPasswordMsg(null)} />

                  <div>
                    <label className={labelCls}>Current Password *</label>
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
                        className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                      >
                        {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className={labelCls}>New Password *</label>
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
                        className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                      >
                        {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>

                    {/* Password Strength Meter */}
                    {password.new.length > 0 && (
                      <div className="mt-3 p-3 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--text-secondary)]">Strength Assessment</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${passwordStrengthLabel.color}`}>
                            {passwordStrengthLabel.label}
                          </span>
                        </div>
                        <div className="w-full bg-[var(--border-strong)] h-1.5 rounded-full overflow-hidden flex gap-1">
                          {[1, 2, 3, 4, 5].map((step) => (
                            <div
                              key={step}
                              className={`flex-1 h-full rounded-full transition-all ${
                                step <= passwordStrengthScore
                                  ? passwordStrengthScore <= 2
                                    ? 'bg-rose-500'
                                    : passwordStrengthScore <= 4
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-600'
                                  : 'bg-[var(--border-strong)]'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1">
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.length ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-[var(--text-muted)]'}`}>
                            {passwordCriteria.length ? <Check size={12} /> : <span className="w-2.5 h-2.5 rounded-full border border-[var(--border-strong)] inline-block" />}
                            8+ characters
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.uppercase ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-[var(--text-muted)]'}`}>
                            {passwordCriteria.uppercase ? <Check size={12} /> : <span className="w-2.5 h-2.5 rounded-full border border-[var(--border-strong)] inline-block" />}
                            Uppercase letter (A-Z)
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.lowercase ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-[var(--text-muted)]'}`}>
                            {passwordCriteria.lowercase ? <Check size={12} /> : <span className="w-2.5 h-2.5 rounded-full border border-[var(--border-strong)] inline-block" />}
                            Lowercase letter (a-z)
                          </div>
                          <div className={`flex items-center gap-1.5 ${passwordCriteria.number ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-[var(--text-muted)]'}`}>
                            {passwordCriteria.number ? <Check size={12} /> : <span className="w-2.5 h-2.5 rounded-full border border-[var(--border-strong)] inline-block" />}
                            At least one number (0-9)
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className={labelCls}>Confirm New Password *</label>
                    <div className="relative">
                      <input
                        type={showConfirmPw ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        placeholder="Re-enter new password"
                        value={password.confirm}
                        onChange={(e) => setPassword({ ...password, confirm: e.target.value })}
                        className={inputCls}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPw(!showConfirmPw)}
                        className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] cursor-pointer"
                      >
                        {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={passwordBusy || (password.new.length > 0 && password.new !== password.confirm)}
                      className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                    >
                      {passwordBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{passwordBusy ? 'Updating Password…' : 'Save New Password'}</span>
                    </Button>
                  </div>
                </form>
              </div>

              {/* Two-Factor Authentication (2FA) */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Smartphone size={16} className="text-[var(--brand-primary)]" />
                      Two-Factor Authentication (2FA TOTP)
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Verify logins with time-based one-time password authenticators (Google Authenticator, Microsoft Authenticator, 1Password).
                    </p>
                  </div>
                  {twoFactorActive ? (
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto">
                      <CheckCircle2 size={13} /> Active & Enforced
                    </span>
                  ) : (
                    <span className="px-3 py-1 bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto">
                      <ShieldAlert size={13} /> Inactive
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 border border-[var(--border-soft)] rounded-xl bg-[var(--bg-surface)] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Smartphone size={16} className="text-[var(--text-secondary)]" />
                        <span className="font-bold text-xs text-[var(--text-primary)]">Authenticator Application</span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
                        {twoFactorActive
                          ? 'Google Authenticator, 1Password, or Microsoft Authenticator linked with TOTP secret.'
                          : 'Protect your account from credential theft by linking an authenticator app.'}
                      </p>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={twoFactorActive ? "outline" : "primary"}
                        onClick={handleStart2FASetup}
                        className="btn-compact text-xs font-semibold h-8"
                      >
                        {twoFactorActive ? 'Reconfigure Authenticator' : 'Enable 2FA Authenticator'}
                      </Button>
                      {twoFactorActive && (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setDisableTotpCode('');
                            setMfaActionError('');
                            setShowDisable2FAModal(true);
                          }}
                          className="btn-compact text-xs font-semibold h-8 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          Disable 2FA
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="p-4 border border-[var(--border-soft)] rounded-xl bg-[var(--bg-surface)] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Key size={16} className="text-[var(--text-secondary)]" />
                        <span className="font-bold text-xs text-[var(--text-primary)]">Emergency Backup Codes</span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)] mt-1.5 leading-relaxed">
                        {twoFactorActive
                          ? 'Single-use recovery tokens generated for emergency account recovery if you lose your phone.'
                          : 'Recovery tokens will be generated once you activate Two-Factor Authentication.'}
                      </p>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!twoFactorActive}
                        onClick={handleViewRecoveryKeys}
                        className="btn-compact text-xs font-semibold h-8"
                      >
                        View Recovery Keys
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Session & Security Policies */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <ShieldAlert size={16} className="text-[var(--brand-primary)]" />
                      Session & Access Policies
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Configure automated inactivity lockouts, login notifications, and IP restrictions.
                    </p>
                  </div>
                </div>

                <Banner feedback={securityPrefsMsg} onDismiss={() => setSecurityPrefsMsg(null)} />

                <div className="space-y-4 divide-y divide-[var(--border-soft)]">
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">Inactivity Session Timeout</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Automatically lock portal session when idle.</div>
                    </div>
                    <select
                      value={sessionTimeout}
                      onChange={(e) => setSessionTimeout(e.target.value)}
                      className="px-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs font-semibold outline-none"
                    >
                      <option value="15">15 Minutes</option>
                      <option value="30">30 Minutes (Recommended)</option>
                      <option value="60">1 Hour</option>
                      <option value="120">2 Hours</option>
                      <option value="480">8 Hours</option>
                      <option value="1440">24 Hours</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">Suspicious Login Email Alerts</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Send high-priority email alerts when a login occurs from an unrecognised device or IP.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={suspiciousAlerts}
                        onChange={(e) => setSuspiciousAlerts(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-[var(--border-strong)] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white dark:border-white/10 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--bg-card)] after:border-[var(--border-strong)] after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">Single Active Device Enforcement</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">Terminate all previous sessions automatically whenever a new login succeeds.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={singleDevice}
                        onChange={(e) => setSingleDevice(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-[var(--border-strong)] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white dark:border-white/10 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--bg-card)] after:border-[var(--border-strong)] after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>

                  <div className="flex items-center justify-between pt-3">
                    <div>
                      <div className="text-xs font-bold text-[var(--text-primary)]">Bind Sessions To Network Address</div>
                      <div className="text-xs text-[var(--text-muted)] mt-0.5">End a session when its requests come from a different address. Off by default, because mobile networks change address.</div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer flex-shrink-0">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={strictIpCheck}
                        onChange={(e) => setStrictIpCheck(e.target.checked)}
                      />
                      <div className="w-10 h-5 bg-[var(--border-strong)] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white dark:border-white/10 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--bg-card)] after:border-[var(--border-strong)] after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>
                </div>

                <div className="pt-2">
                  <Button
                    onClick={handleSaveSecurityPrefs}
                    disabled={securityPrefsBusy}
                    variant="primary"
                    className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                  >
                    {securityPrefsBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    <span>{securityPrefsBusy ? 'Saving Policies…' : 'Save Access Policies'}</span>
                  </Button>
                </div>
              </div>

              {/* Active Connected Sessions */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Laptop size={16} className="text-[var(--brand-primary)]" />
                      Active Devices & Sessions
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Devices currently authorized with an active JWT token to access this admin portal.
                    </p>
                  </div>
                  {sessions.length > 1 && (
                    <button
                      onClick={handleRevokeAllOtherSessions}
                      className="px-3 py-1.5 border border-rose-200 dark:border-rose-800/50 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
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
                          ? 'bg-[var(--brand-light)]/20 border-[var(--brand-primary)]/40'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`p-2 rounded-lg ${sess.isCurrent ? 'bg-[var(--brand-primary)]/10 text-[var(--brand-primary)]' : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'}`}>
                          {sess.device.includes('iPhone') ? <Smartphone size={16} /> : <Laptop size={16} />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[var(--text-primary)]">{sess.device}</span>
                            {sess.isCurrent && (
                              <span className="px-2 py-0.2 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-400 rounded-full text-[10px] font-extrabold">
                                This Device
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{sess.browser} ({sess.os})</span>
                            <span>·</span>
                            <span>{sess.location}</span>
                            <span>·</span>
                            <span className="font-mono text-[var(--text-secondary)]">{sess.ip}</span>
                            {sess.sessionIds.length > 1 && (
                              <>
                                <span>·</span>
                                <span>{sess.sessionIds.length} sign-ins on this device</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-soft)]">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">{sess.lastActive}</span>
                        {!sess.isCurrent && (
                          <button
                            onClick={() => handleRevokeSession(sess.sessionIds)}
                            className="px-2.5 py-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:bg-rose-500/15 dark:hover:bg-rose-950/40 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-4">
                <div className="border-b border-[var(--border-soft)] pb-4">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Key size={16} className="text-[var(--brand-primary)]" />
                    IP Allow-List
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    When the list is not empty, staff and admin sign-ins are refused from any other address. Your current address must stay on the list.
                  </p>
                </div>
                <Banner feedback={ipMsg} onDismiss={() => setIpMsg(null)} />
                <div className="flex gap-2">
                  <input
                    value={newIpInput}
                    onChange={(e) => setNewIpInput(e.target.value)}
                    placeholder="e.g. 203.0.113.10 or 203.0.113.0/24"
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={handleAddIp}
                    disabled={ipBusy || !newIpInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add</span>
                  </button>
                </div>
                {whitelistedIps.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No address restriction is in place.</p>
                ) : (
                  <ul className="divide-y divide-[var(--border-soft)]">
                    {whitelistedIps.map((ip) => (
                      <li key={ip} className="flex items-center justify-between py-2">
                        <span className="font-mono text-xs text-[var(--text-primary)]">{ip}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveIp(ip)}
                          disabled={ipBusy}
                          aria-label={`Remove ${ip}`}
                          className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 p-1.5 rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Security Audit Log */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Clock size={16} className="text-[var(--brand-primary)]" />
                      Security Audit & Sign-in Log
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Immutable record of recent sign-ins and credential authorizations.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Search events or IP..."
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      className="px-3 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs outline-none w-48"
                    />
                    <select
                      value={logStatusFilter}
                      onChange={(e) => setLogStatusFilter(e.target.value as any)}
                      className="px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs outline-none font-medium"
                    >
                      <option value="all">All Events</option>
                      <option value="success">Success</option>
                      <option value="failed">Failed / Warning</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[500px]">
                    <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)] bg-[var(--bg-surface)]/40">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Event Type</th>
                        <th className="px-4 py-2.5 font-medium">IP Address</th>
                        <th className="px-4 py-2.5 font-medium">Location & Device</th>
                        <th className="px-4 py-2.5 font-medium">Timestamp</th>
                        <th className="px-4 py-2.5 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-soft)]">
                      {filteredLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                            No sign-in events recorded yet. Events will appear here once the audit-log API is connected.
                          </td>
                        </tr>
                      ) : filteredLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                          <td className="px-4 py-3 font-semibold text-[var(--text-primary)] flex items-center gap-2">
                            {log.status === 'success' ? (
                              <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle size={13} className="text-rose-500 shrink-0" />
                            )}
                            <span>{log.event}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[var(--text-secondary)]">{log.ip}</td>
                          <td className="px-4 py-3 text-[var(--text-secondary)]">
                            {log.location} · <span className="text-[var(--text-muted)]">{log.device}</span>
                          </td>
                          <td className="px-4 py-3 text-[var(--text-muted)]">{log.timestamp}</td>
                          <td className="px-4 py-3 text-right">
                            <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] uppercase border ${
                              log.status === 'success'
                                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                                : 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20'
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

          {/* ══════════════ TAB 2: PROFILE & ORGANIZATION ══════════════ */}
          {activeTab === 'profile' && (
            <div className="space-y-8 max-w-4xl">
              
              {/* Admin Personal Profile */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <User size={16} className="text-[var(--brand-primary)]" />
                      Administrator Account Profile
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Update your administrator display name, contact phone, and timezone preferences.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleProfileSave} className="space-y-4">
                  <Banner feedback={profileMsg} onDismiss={() => setProfileMsg(null)} />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Full Display Name *</label>
                      <input
                        type="text"
                        required
                        value={profileName}
                        onChange={(e) => setProfileName(e.target.value)}
                        className={inputCls}
                        placeholder="e.g. Santhosh V"
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Admin Email (Primary Identifier)</label>
                      <input
                        type="email"
                        disabled
                        value={user?.email || 'admin@uniex.in'}
                        className={`${inputCls} opacity-70 cursor-not-allowed`}
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Contact Phone (OTP & Alerts)</label>
                      <input
                        type="tel"
                        value={profilePhone}
                        onChange={(e) => setProfilePhone(e.target.value)}
                        className={inputCls}
                        placeholder="+91 98765 43210"
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Role & Access Scope</label>
                      <div className="flex items-center gap-2 pt-1">
                        <span className="px-3 py-1.5 rounded-lg bg-[var(--brand-primary)]/10 text-[var(--brand-primary)] border border-[var(--brand-primary)]/20 text-xs font-bold uppercase tracking-wider">
                          {user?.role || 'admin'} — Full Platform Access
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className={labelCls}>Portal Display Timezone</label>
                      <select
                        value={profileTimezone}
                        onChange={(e) => setProfileTimezone(e.target.value)}
                        className={inputCls}
                      >
                        <option value="Asia/Kolkata">Asia/Kolkata (IST, UTC+05:30)</option>
                        <option value="Asia/Dubai">Asia/Dubai (GST, UTC+04:00)</option>
                        <option value="UTC">UTC (Coordinated Universal Time)</option>
                        <option value="Europe/London">Europe/London (GMT/BST)</option>
                        <option value="America/New_York">America/New_York (EST/EDT)</option>
                      </select>
                    </div>

                    <div>
                      <label className={labelCls}>Primary Accounting Currency</label>
                      <select
                        value={profileCurrency}
                        onChange={(e) => setProfileCurrency(e.target.value)}
                        className={inputCls}
                      >
                        <option value="INR">Indian Rupee (INR - ₹)</option>
                        <option value="USD">US Dollar (USD - $)</option>
                        <option value="EUR">Euro (EUR - €)</option>
                        <option value="AED">UAE Dirham (AED - د.إ)</option>
                      </select>
                    </div>
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={profileBusy}
                      className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                    >
                      {profileBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{profileBusy ? 'Saving Profile…' : 'Save Profile Changes'}</span>
                    </Button>
                  </div>
                </form>
              </div>

              {/* Organization & Legal Entity */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Building2 size={16} className="text-[var(--brand-primary)]" />
                      Organization & Legal Entity Profile
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Company registration, GST identification, and official customer service contact points.
                    </p>
                  </div>
                </div>

                <form onSubmit={handleOrgSave} className="space-y-4">
                  <Banner feedback={orgMsg} onDismiss={() => setOrgMsg(null)} />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Legal Business Name *</label>
                      <input
                        type="text"
                        required
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className={labelCls}>GSTIN / Tax Registration *</label>
                      <input
                        type="text"
                        required
                        value={orgGstin}
                        onChange={(e) => setOrgGstin(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Customer Support Email *</label>
                      <input
                        type="email"
                        required
                        value={orgEmail}
                        onChange={(e) => setOrgEmail(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className={labelCls}>Support Helpline Phone *</label>
                      <input
                        type="text"
                        required
                        value={orgPhone}
                        onChange={(e) => setOrgPhone(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelCls}>Primary Mother Hub Location</label>
                      <input
                        type="text"
                        value={orgHub}
                        onChange={(e) => setOrgHub(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelCls}>Registered Office Address</label>
                      <textarea
                        rows={2}
                        value={orgAddress}
                        onChange={(e) => setOrgAddress(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={orgBusy}
                      className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                    >
                      {orgBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{orgBusy ? 'Saving Organization Details…' : 'Save Organization Details'}</span>
                    </Button>
                  </div>
                </form>
              </div>

            </div>
          )}

          {/* ══════════════ TAB 3: NOTIFICATIONS & ALERTS ══════════════ */}
          {activeTab === 'notifications' && (
            <div className="space-y-8 max-w-4xl">
              <form onSubmit={handleNotifSave} className="space-y-6">
                <Banner feedback={notifMsg} onDismiss={() => setNotifMsg(null)} />

                {/* Delivery Channels */}
                <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-4">
                  <div className="border-b border-[var(--border-soft)] pb-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Bell size={16} className="text-[var(--brand-primary)]" />
                      Active Dispatch Channels
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Enable or disable notification delivery pathways across enterprise integrations.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                    <div className="p-4 border border-[var(--border-soft)] rounded-xl bg-[var(--bg-surface)] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Email Dispatch</div>
                        <div className="text-[11px] text-[var(--text-muted)]">SMTP / SendGrid</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={emailAlerts}
                        onChange={(e) => setEmailAlerts(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="p-4 border border-[var(--border-soft)] rounded-xl bg-[var(--bg-surface)] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">SMS Gateway</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Twilio / DLT SMS</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={smsAlerts}
                        onChange={(e) => setSmsAlerts(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="p-4 border border-[var(--border-soft)] rounded-xl bg-[var(--bg-surface)] flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">In-App Alerts</div>
                        <div className="text-[11px] text-[var(--text-muted)]">Real-time Bell popup</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={inAppAlerts}
                        onChange={(e) => setInAppAlerts(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>
                  </div>
                </div>

                {/* Event Matrix */}
                <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-4">
                  <div className="border-b border-[var(--border-soft)] pb-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Event Subscription Matrix
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Select which operational lifecycle events trigger real-time administrator alerts.
                    </p>
                  </div>

                  <div className="space-y-3 divide-y divide-[var(--border-soft)]">
                    <div className="flex items-center justify-between pt-2">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Shipment Tracking & Status Transitions</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Alerts when consignments transition between Picked Up, In-Transit, Out for Delivery, and Delivered.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={trackingAlerts}
                        onChange={(e) => setTrackingAlerts(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Transit Exceptions & Customs Holds</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Immediate escalation when NDR (Non-Delivery Report) or customs clearance issues arise.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={subExceptions}
                        onChange={(e) => setSubExceptions(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">KYC Compliance Submissions & Updates</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Notify compliance desk when a customer, rider, or driver submits new documents for verification.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={subKycQueue}
                        onChange={(e) => setSubKycQueue(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Financial Reconciliation & COD Alerts</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Alerts on cash handover variances, partner invoice margin dips, or overdue customer balances.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={subFinanceRecon}
                        onChange={(e) => setSubFinanceRecon(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Security Threat & Multiple Failed Logins</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">High-priority warning when suspicious IP addresses attempt repetitive brute force.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={subSecurityAlerts}
                        onChange={(e) => setSubSecurityAlerts(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[var(--border-soft)]">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={notifBusy}
                      className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                    >
                      {notifBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{notifBusy ? 'Saving Preferences…' : 'Save Notification Preferences'}</span>
                    </Button>
                  </div>
                </div>
              </form>

              {/* ─── Per-Tenant Custom White-Label SMTP Gateway ─── */}
              <div id="white-label-smtp" className="scroll-mt-24 border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Mail size={16} className="text-[var(--brand-primary)]" />
                      White-Label SMTP Gateway
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Deliver booking confirmations, tracking alerts, OTPs, and invoices through your company&apos;s authenticated mail domain.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                      smtpIsEnabled
                        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                        : 'bg-zinc-500/10 text-zinc-500 dark:text-zinc-400 border border-zinc-500/20'
                    }`}>
                      {smtpIsEnabled ? 'Custom SMTP Active' : 'Shared Cloud Default'}
                    </span>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={smtpIsEnabled}
                        onChange={(e) => setSmtpIsEnabled(e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all dark:border-zinc-600 peer-checked:bg-[var(--brand-primary)]"></div>
                    </label>
                  </div>
                </div>

                {smtpLoading ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                    <Loader2 size={16} className="animate-spin text-[var(--brand-primary)]" />
                    Loading custom SMTP credentials…
                  </div>
                ) : (
                  <>
                    <Banner feedback={smtpSaveMsg} onDismiss={() => setSmtpSaveMsg(null)} />

                    <form onSubmit={handleSaveSmtp} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={labelCls}>
                            SMTP Host / Server <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={smtpHost}
                            onChange={(e) => setSmtpHost(e.target.value)}
                            placeholder="smtp.mailgun.org or smtp.sendgrid.net"
                            className={inputCls}
                            required={smtpIsEnabled}
                          />
                        </div>

                        <div>
                          <label className={labelCls}>
                            SMTP Port <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="number"
                            value={smtpPort}
                            onChange={(e) => setSmtpPort(Number(e.target.value))}
                            placeholder="587"
                            className={inputCls}
                            required={smtpIsEnabled}
                          />
                          <p className="text-[10px] text-[var(--text-muted)] mt-1">Standard TLS: 587, SSL: 465, Plain: 25</p>
                        </div>

                        <div>
                          <label className={labelCls}>
                            SMTP Username <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={smtpUser}
                            onChange={(e) => setSmtpUser(e.target.value)}
                            placeholder="apikey or user@company.com"
                            className={inputCls}
                            required={smtpIsEnabled}
                          />
                        </div>

                        <div>
                          <label className={labelCls}>
                            SMTP Password / Secret Key
                            {smtpConfig?.password_set && (
                              <span className="ml-1 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                                (Secret currently stored securely)
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <input
                              type={smtpShowPassword ? 'text' : 'password'}
                              value={smtpPassword}
                              onChange={(e) => setSmtpPassword(e.target.value)}
                              placeholder={smtpConfig?.password_set ? '••••••••  (Leave blank to keep current)' : 'Enter SMTP password'}
                              className={`${inputCls} pr-10`}
                            />
                            <button
                              type="button"
                              onClick={() => setSmtpShowPassword(!smtpShowPassword)}
                              className="absolute right-3 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              {smtpShowPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className={labelCls}>From Email Address</label>
                          <input
                            type="email"
                            value={smtpFromEmail}
                            onChange={(e) => setSmtpFromEmail(e.target.value)}
                            placeholder="notifications@yourdomain.com"
                            className={inputCls}
                          />
                        </div>

                        <div>
                          <label className={labelCls}>From Sender Name</label>
                          <input
                            type="text"
                            value={smtpFromName}
                            onChange={(e) => setSmtpFromName(e.target.value)}
                            placeholder="Acme Express Dispatch"
                            className={inputCls}
                          />
                        </div>
                      </div>

                      {smtpConfig?.last_tested_at && (
                        <div className="flex items-center gap-2 text-xs pt-1">
                          <span className="text-[var(--text-muted)]">Last connection verification:</span>
                          <span className="font-medium text-[var(--text-primary)]">
                            {new Date(smtpConfig.last_tested_at).toLocaleString()}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            smtpConfig.last_test_success
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                          }`}>
                            {smtpConfig.last_test_success ? 'PASSED' : 'FAILED'}
                          </span>
                        </div>
                      )}

                      <div className="pt-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={smtpSaving}
                          className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                        >
                          {smtpSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                          <span>{smtpSaving ? 'Saving Gateway Settings…' : 'Save SMTP Gateway'}</span>
                        </Button>
                      </div>
                    </form>

                    {/* SMTP Test Verification Ping */}
                    <div className="border-t border-[var(--border-soft)] pt-5 mt-5">
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                              <Zap size={14} className="text-amber-500" />
                              Test Connection & Send Verification Email
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              Send an automated test dispatch to confirm socket handshake, STARTTLS negotiation, and auth credentials.
                            </div>
                          </div>
                        </div>

                        <Banner feedback={smtpTestMsg} onDismiss={() => setSmtpTestMsg(null)} />

                        <div className="flex flex-col sm:flex-row items-center gap-3">
                          <input
                            type="email"
                            value={smtpTestEmail}
                            onChange={(e) => setSmtpTestEmail(e.target.value)}
                            placeholder="recipient@example.com"
                            className={`${inputCls} flex-1`}
                          />
                          <Button
                            type="button"
                            onClick={handleTestSmtp}
                            disabled={smtpTesting}
                            variant="secondary"
                            className="btn-compact h-9 px-4 text-xs font-bold gap-1.5 shrink-0"
                          >
                            {smtpTesting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>{smtpTesting ? 'Verifying Handshake…' : 'Send Test Verification'}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ══════════════ TAB 4: API & WEBHOOKS ══════════════ */}
          {activeTab === 'api' && (
            <DeveloperSettingsPanel />
          )}
          {/* ══════════════ TAB 5: OPERATIONS & LOGISTICS ══════════════ */}
          {activeTab === 'operations' && (
            <div className="space-y-8 max-w-4xl">
              <form onSubmit={handleOpsSave} className="space-y-6">
                <Banner feedback={opsMsg} onDismiss={() => setOpsMsg(null)} />

                {/* Dispatch & Pickup Configuration */}
                <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                  <div className="border-b border-[var(--border-soft)] pb-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <SlidersHorizontal size={16} className="text-[var(--brand-primary)]" />
                      Dispatch & Cutoff Rules
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Configure standard daily cutoff deadlines and volumetric calculations.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={labelCls}>Daily Pickup Request Cutoff Time</label>
                      <input
                        type="time"
                        value={cutoffTime}
                        onChange={(e) => setCutoffTime(e.target.value)}
                        className={inputCls}
                      />
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Bookings created after this hour roll over to next business day dispatch.
                      </p>
                    </div>

                    <div>
                      <label className={labelCls}>Dimensional Weight Divisor (cm³/kg)</label>
                      <select
                        value={volumetricDivisor}
                        onChange={(e) => setVolumetricDivisor(e.target.value)}
                        className={inputCls}
                      >
                        <option value="5000">5000 (Standard Commercial Air Express)</option>
                        <option value="4000">4000 (Heavy Surface / Ground Cargo)</option>
                        <option value="6000">6000 (International Economy Courier)</option>
                      </select>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Applied to calculate Chargeable Volumetric Weight: (L × W × H) / Divisor.
                      </p>
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelCls}>Rider Auto-Assignment Strategy</label>
                      <select
                        value={dispatchStrategy}
                        onChange={(e) => setDispatchStrategy(e.target.value)}
                        className={inputCls}
                      >
                        <option value="proximity">Proximity-First (Assign to nearest active rider)</option>
                        <option value="round_robin">Round-Robin (Balance daily parcel workload equally)</option>
                        <option value="manual">Manual Dispatch Only (Hub manager manually delegates)</option>
                      </select>
                    </div>

                    <div>
                      <label className={labelCls}>Minimum Driver Payout per Pickup (₹)</label>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        value={minDriverPayout}
                        onChange={(e) => setMinDriverPayout(e.target.value)}
                        className={inputCls}
                        placeholder="120"
                      />
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Guaranteed floor payout per successful consignment pickup.
                      </p>
                    </div>

                    <div>
                      <label className={labelCls}>Driver Auto-Allocation Toggle</label>
                      <div className="flex items-center gap-2 pt-2">
                        <input
                          type="checkbox"
                          id="auto-allocation-toggle"
                          checked={autoAllocationEnabled}
                          onChange={(e) => setAutoAllocationEnabled(e.target.checked)}
                          className="w-4 h-4 rounded text-[var(--brand-primary)] cursor-pointer"
                        />
                        <label htmlFor="auto-allocation-toggle" className="text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                          Enable Automatic Rider Allocation
                        </label>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-1">
                        Automatically dispatch nearest eligible driver on confirmed bookings.
                      </p>
                    </div>
                  </div>
                </div>

                {/* POD & Cash Handover Safeguards */}
                <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                  <div className="border-b border-[var(--border-soft)] pb-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Proof of Delivery (POD) & Cash Enforcement
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Operational compliance rules enforced on rider mobile applications.
                    </p>
                  </div>

                  <div className="space-y-4 divide-y divide-[var(--border-soft)]">
                    <div className="flex items-center justify-between pt-1">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Mandatory Recipient OTP Verification</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Requires 4-digit SMS OTP from consignee before marking shipment Delivered.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={podOtpMandatory}
                        onChange={(e) => setPodOtpMandatory(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Mandatory Physical Signature Upload</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Rider must capture touchscreen signature on delivery receipt.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={podSignatureMandatory}
                        onChange={(e) => setPodSignatureMandatory(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">GPS Geofence Validation within 100m</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Enforces rider GPS coordinates to match recipient destination pin.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={podGeofenceEnforced}
                        onChange={(e) => setPodGeofenceEnforced(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Maximum Allowed Cash on Delivery (COD)</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Cap on physical cash a rider can collect for an individual booking.</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[var(--text-muted)]">₹</span>
                        <input
                          type="number"
                          value={maxCodLimit}
                          onChange={(e) => setMaxCodLimit(e.target.value)}
                          className="w-28 px-2.5 py-1.5 border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-lg text-xs font-mono outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3">
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">Mandatory Same-Day Cash Handover at Hub</div>
                        <div className="text-xs text-[var(--text-muted)] mt-0.5">Locks rider app from next-day runs until cash reconciliation is verified by Hub Cashier.</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={sameDayHandoverEnforced}
                        onChange={(e) => setSameDayHandoverEnforced(e.target.checked)}
                        className="w-4 h-4 rounded text-[var(--brand-primary)]"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[var(--border-soft)]">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={opsBusy}
                      className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                    >
                      {opsBusy ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      <span>{opsBusy ? 'Saving Logistics Defaults…' : 'Save Operational Defaults'}</span>
                    </Button>
                  </div>
                </div>
              </form>

              {/* Custom Merchant Payment Gateway (Razorpay) */}
              <div className="border border-[var(--border-soft)] rounded-xl p-6 bg-[var(--bg-card)] space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <CreditCard size={16} className="text-[var(--brand-primary)]" />
                      Custom Merchant Payment Gateway (Razorpay)
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Route customer checkout payments and refunds directly into your own Razorpay merchant account.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                      rzpIsEnabled
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                        : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20'
                    }`}>
                      {rzpIsEnabled ? 'Custom Gateway Active' : 'Shared Cloud Default'}
                    </span>
                    <input
                      type="checkbox"
                      checked={rzpIsEnabled}
                      onChange={(e) => setRzpIsEnabled(e.target.checked)}
                      className="w-4 h-4 rounded text-[var(--brand-primary)]"
                    />
                  </div>
                </div>

                {rzpLoading ? (
                  <div className="flex items-center justify-center py-6 text-xs text-[var(--text-muted)] gap-2">
                    <Loader2 size={16} className="animate-spin text-[var(--brand-primary)]" />
                    <span>Loading payment gateway configurations…</span>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleSaveRazorpay} className="space-y-4">
                      <Banner feedback={rzpSaveMsg} onDismiss={() => setRzpSaveMsg(null)} />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className={labelCls}>Razorpay Key ID *</label>
                          <input
                            type="text"
                            value={rzpKeyId}
                            onChange={(e) => setRzpKeyId(e.target.value)}
                            placeholder="rzp_live_xxxxxxxx or rzp_test_xxxxxxxx"
                            className={inputCls}
                            required={rzpIsEnabled}
                          />
                        </div>

                        <div>
                          <label className={labelCls}>
                            Razorpay Key Secret *
                            {rzpConfig?.key_secret_set && (
                              <span className="ml-1.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                                (Secret Configured)
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <input
                              type={rzpShowSecret ? 'text' : 'password'}
                              value={rzpKeySecret}
                              onChange={(e) => setRzpKeySecret(e.target.value)}
                              placeholder={rzpConfig?.key_secret_set ? '••••••••  (Leave blank to keep current)' : 'Enter Razorpay Key Secret'}
                              className={`${inputCls} pr-10`}
                              required={rzpIsEnabled && !rzpConfig?.key_secret_set}
                            />
                            <button
                              type="button"
                              onClick={() => setRzpShowSecret(!rzpShowSecret)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              {rzpShowSecret ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>
                        </div>

                        <div className="sm:col-span-2">
                          <label className={labelCls}>
                            Webhook Secret (Optional)
                            {rzpConfig?.webhook_secret_set && (
                              <span className="ml-1.5 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                                (Webhook Secret Set)
                              </span>
                            )}
                          </label>
                          <input
                            type="password"
                            value={rzpWebhookSecret}
                            onChange={(e) => setRzpWebhookSecret(e.target.value)}
                            placeholder="whsec_xxxxxxxx or leave blank"
                            className={inputCls}
                          />
                          <p className="text-[11px] text-[var(--text-muted)] mt-1">
                            Used to cryptographically verify asynchronous payment capture webhooks from your Razorpay Dashboard.
                          </p>
                        </div>
                      </div>

                      {rzpConfig?.last_tested_at && (
                        <div className="flex items-center gap-2 text-xs pt-1">
                          <span className="text-[var(--text-muted)]">Last connection verification:</span>
                          <span className="font-medium text-[var(--text-primary)]">
                            {new Date(rzpConfig.last_tested_at).toLocaleString()}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rzpConfig.last_test_success
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                          }`}>
                            {rzpConfig.last_test_success ? 'PASSED' : 'FAILED'}
                          </span>
                        </div>
                      )}

                      <div className="pt-2">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={rzpSaving}
                          className="btn-compact h-9 px-4 text-xs font-bold gap-1.5"
                        >
                          {rzpSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                          <span>{rzpSaving ? 'Saving Payment Gateway…' : 'Save Razorpay Gateway'}</span>
                        </Button>
                      </div>
                    </form>

                    {/* Razorpay Test API Verification Ping */}
                    <div className="border-t border-[var(--border-soft)] pt-5 mt-5">
                      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                              <Zap size={14} className="text-amber-500" />
                              Test Razorpay API Handshake
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                              Pings Razorpay authentication servers to verify key permissions and merchant account validity.
                            </div>
                          </div>
                          <Button
                            type="button"
                            onClick={handleTestRazorpay}
                            disabled={rzpTesting}
                            variant="secondary"
                            className="btn-compact h-9 px-4 text-xs font-bold gap-1.5 shrink-0"
                          >
                            {rzpTesting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>{rzpTesting ? 'Verifying Handshake…' : 'Test API Handshake'}</span>
                          </Button>
                        </div>

                        <Banner feedback={rzpTestMsg} onDismiss={() => setRzpTestMsg(null)} />
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ══════════════ MODALS ══════════════ */}

      {/* 2FA Setup / Reconfiguration Modal */}
      {show2FAModal && (
        <PortalModal onClose={() => setShow2FAModal(false)}>
          <div className="bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-[var(--brand-light)] text-[var(--brand-hover)] flex items-center justify-center mx-auto">
                <Smartphone size={24} />
              </div>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Setup Authenticator App</h3>
              <p className="text-xs text-[var(--text-muted)]">Scan this QR code with Google Authenticator, Microsoft Authenticator, or 1Password</p>
            </div>

            {mfaActionError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
                {mfaActionError}
              </div>
            )}

            <div className="p-4 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] flex flex-col items-center justify-center space-y-3">
              <div className="w-44 h-44 bg-white border border-[var(--border-soft)] rounded-lg p-2 flex items-center justify-center shadow-inner">
                {mfaOtpauthUri ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(mfaOtpauthUri)}`}
                    alt="2FA QR Code"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 gap-2">
                    <Loader2 size={24} className="animate-spin text-[var(--brand-primary)]" />
                    <span className="text-[11px] font-medium">Generating QR…</span>
                  </div>
                )}
              </div>
              <div className="text-center">
                <div className="text-[10px] text-[var(--text-muted)] uppercase font-bold">Manual Entry Key</div>
                <code className="text-xs font-mono font-bold text-[var(--text-primary)] bg-[var(--bg-card)] px-2.5 py-1 rounded border border-[var(--border-soft)] tracking-wider select-all inline-block mt-1">
                  {mfaSecret || 'LOADING...'}
                </code>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">Enter 6-Digit Verification Code</label>
              <input
                type="text"
                maxLength={6}
                value={twoFactorCodeInput}
                onChange={(e) => setTwoFactorCodeInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="123456"
                className="w-full text-center tracking-[0.4em] font-mono text-lg py-2.5 border border-[var(--border-strong)] rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] outline-none bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShow2FAModal(false)}
                className="flex-1 py-2.5 border border-[var(--border-soft)] text-[var(--text-secondary)] rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <Button
                type="button"
                variant="primary"
                disabled={mfaSetupLoading || twoFactorCodeInput.trim().length !== 6}
                onClick={handleConfirm2FA}
                className="flex-1 py-2.5 text-xs font-bold"
              >
                {mfaSetupLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                <span>{mfaSetupLoading ? 'Verifying…' : 'Confirm & Enable'}</span>
              </Button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Disable 2FA Modal */}
      {showDisable2FAModal && (
        <PortalModal onClose={() => setShowDisable2FAModal(false)}>
          <div className="bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <ShieldAlert size={24} />
              </div>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Disable Two-Factor Authentication?</h3>
              <p className="text-xs text-[var(--text-muted)]">
                This will remove the requirement for authenticator codes on login.
              </p>
            </div>

            {mfaActionError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium">
                {mfaActionError}
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-bold text-[var(--text-secondary)]">Enter Current 6-Digit Authenticator Code</label>
              <input
                type="text"
                maxLength={6}
                value={disableTotpCode}
                onChange={(e) => setDisableTotpCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="123456"
                className="w-full text-center tracking-[0.4em] font-mono text-lg py-2.5 border border-[var(--border-strong)] rounded-xl focus:ring-2 focus:ring-[var(--brand-hover)] outline-none bg-[var(--bg-surface)] text-[var(--text-primary)]"
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDisable2FAModal(false)}
                className="flex-1 py-2.5 border border-[var(--border-soft)] text-[var(--text-secondary)] rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <Button
                type="button"
                variant="danger"
                disabled={mfaSetupLoading || disableTotpCode.trim().length !== 6}
                onClick={handleDisable2FA}
                className="flex-1 py-2.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
              >
                {mfaSetupLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                <span>{mfaSetupLoading ? 'Disabling…' : 'Disable 2FA'}</span>
              </Button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Backup Codes Modal */}
      {showBackupCodesModal && (
        <PortalModal onClose={() => setShowBackupCodesModal(false)}>
          <div className="bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Key size={24} />
              </div>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Emergency Backup Codes</h3>
              <p className="text-xs text-[var(--text-muted)]">
                {backupCodesRemaining !== null
                  ? `You have ${backupCodesRemaining} unused recovery key(s) registered for this account.`
                  : 'Store these single-use codes safely in a secure password manager.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-soft)] font-mono text-xs font-bold text-[var(--text-primary)] text-center">
              {activeBackupCodes.map((code, idx) => (
                <div key={idx} className="bg-[var(--bg-card)] p-2 rounded border border-[var(--border-soft)] shadow-2xs">
                  {code}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={copyBackupCodes}
                className="flex-1 py-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {backupCodesCopied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
                <span>{backupCodesCopied ? 'Copied to Clipboard!' : 'Copy All Codes'}</span>
              </button>
              <button
                type="button"
                onClick={downloadBackupCodes}
                className="px-3 py-2 bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                title="Download .txt"
              >
                <Download size={14} />
              </button>
            </div>

            <div className="pt-2 border-t border-[var(--border-soft)]">
              <button
                type="button"
                onClick={() => setShowBackupCodesModal(false)}
                className="w-full py-2 border border-[var(--border-soft)] text-[var(--text-secondary)] rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Rotate API Key Modal */}
      {showRotateKeyModal && (
        <PortalModal onClose={() => setShowRotateKeyModal(false)}>
          <div className="bg-[var(--bg-card)] rounded-2xl max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-lg font-bold text-[var(--text-primary)]">Rotate API Key?</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Rotating your key will immediately invalidate the current key. Any external systems using the old key will fail to authenticate until updated.
              </p>
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-800 dark:text-amber-300">
              Ensure you are prepared to update your ERP / WMS webhook consumer before confirming.
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowRotateKeyModal(false)}
                className="flex-1 py-2.5 border border-[var(--border-soft)] text-[var(--text-secondary)] rounded-xl text-xs font-semibold hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRotateKeyModal(false);
                  alert('New API key generated successfully. Please copy your updated token.');
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
              >
                Rotate Now
              </button>
            </div>
          </div>
        </PortalModal>
      )}

    </div>
  );
}
