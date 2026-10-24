'use client';

import React, { useState, useEffect } from 'react';
import { superadminApi, MaintenanceSchedule, MaintenanceIpBypass } from '@/lib/api';
import { Wrench, Play, CheckCircle2, AlertCircle, ShieldAlert, Loader2, Power, AlertTriangle, Calendar, Shield, X, Plus } from 'lucide-react';
import { PageHeader } from '@/components/ui';

type Action = {
  id: string;
  title: string;
  description: string;
  consequences: string;
  danger: boolean;
  run: () => Promise<string>;
};

function MaintenanceModeToggle() {
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState('System is currently undergoing scheduled maintenance. Please check back shortly.');
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [updatedBy, setUpdatedBy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError: boolean } | null>(null);

  const fetchStatus = async () => {
    try {
      const res = await superadminApi.getMaintenanceStatus();
      setEnabled(Boolean(res.enabled));
      if (res.message) setMessage(res.message);
      setUpdatedAt(res.updated_at || null);
      setUpdatedBy(res.updated_by || null);
    } catch {
      // Fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const trimmedMessage = message.trim();
  const messageError = trimmedMessage.length === 0 ? 'Enter the message users should see.' : trimmedMessage.length > 500 ? 'Keep the message under 500 characters.' : null;

  const handleSaveMessage = async () => {
    if (messageError) { setStatusMsg({ text: messageError, isError: true }); return; }
    setToggling(true); setStatusMsg(null);
    try {
      const res = await superadminApi.toggleMaintenanceMode(enabled, trimmedMessage);
      setUpdatedAt(res.updated_at || null); setUpdatedBy(res.updated_by || null);
      setStatusMsg({ text: enabled ? 'Message updated — visitors see it immediately.' : 'Message saved. It will be shown when maintenance starts.', isError: false });
    } catch (err: unknown) {
      setStatusMsg({ text: err instanceof Error ? err.message : 'Failed to save the message', isError: true });
    } finally { setToggling(false); }
  };

  const handleToggle = async () => {
    if (messageError) { setShowConfirm(false); setStatusMsg({ text: messageError, isError: true }); return; }
    setToggling(true);
    setStatusMsg(null);
    setShowConfirm(false);
    try {
      const targetState = !enabled;
      const res = await superadminApi.toggleMaintenanceMode(targetState, trimmedMessage);
      setEnabled(Boolean(res.enabled));
      setUpdatedAt(res.updated_at || null);
      setUpdatedBy(res.updated_by || null);
      setStatusMsg({
        text: targetState
          ? 'Maintenance Mode ACTIVATED. All customer and operations traffic is now intercepted with HTTP 503.'
          : 'Maintenance Mode DEACTIVATED. Normal platform operations resumed.',
        isError: false,
      });
    } catch (err: unknown) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Failed to update maintenance mode',
        isError: true,
      });
    } finally {
      setToggling(false);
    }
  };

  if (loading) {
    return (
      <div className="panel p-5 flex items-center justify-center">
        <Loader2 size={18} className="animate-spin text-brand" />
        <span className="ml-2 text-xs text-muted">Checking maintenance mode status…</span>
      </div>
    );
  }

  return (
    <div
      className="panel p-5 space-y-4"
      style={{
        borderLeft: enabled ? '4px solid var(--error-text)' : '4px solid var(--success-text)',
        background: enabled ? 'var(--error-bg)' : undefined,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, minWidth: 260, flex: 1 }}>
          {enabled ? (
            <AlertTriangle size={22} style={{ color: 'var(--error-text)', flexShrink: 0, marginTop: 2 }} />
          ) : (
            <Power size={22} style={{ color: 'var(--success-text)', flexShrink: 0, marginTop: 2 }} />
          )}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-1)' }}>
                Global Platform Maintenance Mode
              </h3>
              <span className={`badge ${enabled ? 'badge-danger' : 'badge-success'}`}>
                {enabled ? 'MAINTENANCE ACTIVE' : 'NORMAL OPERATIONS'}
              </span>
            </div>
            <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>
              {enabled
                ? 'Customer and operations portals receive HTTP 503 Service Unavailable. Super Admin control tower remains operational.'
                : 'All portals and customer endpoints are fully online and accepting live bookings.'}
            </p>
            {updatedAt && (
              <p style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 4 }}>
                Last changed: {new Date(updatedAt).toLocaleString()} {updatedBy ? `by ${updatedBy}` : ''}
              </p>
            )}
          </div>
        </div>

        <div style={{ flexShrink: 0 }}>
          {!showConfirm ? (
            <button
              onClick={() => setShowConfirm(true)}
              disabled={toggling}
              className={`btn btn-sm ${enabled ? 'btn-success' : 'btn-danger'}`}
              style={{ minWidth: 140, justifyContent: 'center' }}
            >
              {toggling ? <Loader2 size={13} className="animate-spin" /> : null}
              {enabled ? 'Deactivate (Go Live)' : 'Enable Maintenance'}
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-end' }}>
              <span style={{ fontSize: 12, color: 'var(--warning-text)', fontWeight: 600 }}>
                {enabled ? 'Resume normal traffic?' : 'Intercept all customer traffic?'}
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={handleToggle}
                  disabled={toggling}
                  className={`btn btn-sm ${enabled ? 'btn-success' : 'btn-danger'}`}
                >
                  {toggling && <Loader2 size={12} className="animate-spin" />}
                  Confirm
                </button>
                <button
                  onClick={() => setShowConfirm(false)}
                  disabled={toggling}
                  className="btn btn-secondary btn-sm"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>
          Public Maintenance Message (Shown to users):
        </label>
        <input
          type="text"
          className="input"
          value={message}
          onChange={e => setMessage(e.target.value)}
          placeholder="System is currently undergoing scheduled maintenance. Please check back shortly."
          disabled={toggling}
          maxLength={500}
          aria-invalid={!!messageError}
          style={{ fontSize: 12 }}
        />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 6 }}>
          <span style={{ fontSize: 11.5, color: messageError ? 'var(--error-text)' : 'var(--text-4)' }}>
            {messageError || `${trimmedMessage.length}/500 · shown on sign-in screens and to anyone with a page open`}
          </span>
          <button type="button" onClick={handleSaveMessage} disabled={toggling || !!messageError} className="btn btn-secondary btn-sm">
            {enabled ? 'Update message now' : 'Save message'}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          className="panel p-3"
          style={{
            background: statusMsg.isError ? 'var(--error-bg)' : 'var(--success-bg)',
            borderColor: statusMsg.isError ? 'var(--error-border)' : 'var(--success-border)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {statusMsg.isError ? (
            <AlertCircle size={14} style={{ color: 'var(--error-text)' }} />
          ) : (
            <CheckCircle2 size={14} style={{ color: 'var(--success-text)' }} />
          )}
          <span style={{ fontSize: 12, color: statusMsg.isError ? 'var(--error-text)' : 'var(--success-text)', fontWeight: 600 }}>
            {statusMsg.text}
          </span>
        </div>
      )}
    </div>
  );
}

function ScheduledMaintenancePanel() {
  const [schedule, setSchedule] = useState<MaintenanceSchedule>({ start: null, end: null, note: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  useEffect(() => {
    superadminApi.getMaintenanceSchedule()
      .then(s => setSchedule(s))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // The window is stored in UTC; the inputs work in the browser's local time.
  const toLocalInput = (iso: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p2 = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  };
  const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
  const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const windowError = (() => {
    if (!schedule.start && !schedule.end) return null;
    if (!schedule.start || !schedule.end) return 'Set both a start and an end, or clear the window.';
    const s = new Date(schedule.start).getTime(), e = new Date(schedule.end).getTime();
    if (e <= s) return 'The end must be after the start.';
    if (e <= Date.now()) return 'That window is already over — pick a future end time.';
    if (e - s > 14 * 86400000) return 'A window can be at most 14 days long.';
    return null;
  })();

  const handleSave = async () => {
    if (windowError) { setMsg({ text: windowError, err: true }); return; }
    setSaving(true); setMsg(null);
    try {
      const updated = await superadminApi.setMaintenanceSchedule({ ...schedule, note: schedule.note.trim() });
      setSchedule(updated);
      setMsg({ text: 'Scheduled maintenance window saved.', err: false });
    } catch (e: unknown) {
      setMsg({ text: e instanceof Error ? e.message : 'Save failed', err: true });
    } finally { setSaving(false); }
  };

  const handleClear = async () => {
    setSaving(true); setMsg(null);
    try {
      const updated = await superadminApi.setMaintenanceSchedule({ start: null, end: null, note: '' });
      setSchedule(updated);
      setMsg({ text: 'Schedule cleared.', err: false });
    } catch (e: unknown) {
      setMsg({ text: e instanceof Error ? e.message : 'Clear failed', err: true });
    } finally { setSaving(false); }
  };

  if (loading) return (
    <div className="panel p-5 flex items-center justify-center">
      <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-4)' }} />
      <span style={{ fontSize: 12, color: 'var(--text-4)', marginLeft: 8 }}>Loading schedule…</span>
    </div>
  );

  return (
    <div className="panel p-5 space-y-4">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Calendar size={18} style={{ color: 'var(--text-3)' }} />
        <div>
          <h3 style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>Scheduled Maintenance Window</h3>
          <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Maintenance switches on by itself for this window and ends on time. Customers see a heads-up banner beforehand.</p>
        </div>
      </div>

      {schedule.active && (
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--error-text)' }}>This window is in force right now — the platform is in maintenance until it ends.</div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <label htmlFor="mw-start" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>Start ({tzName})</label>
          <input
            id="mw-start"
            type="datetime-local"
            className="input"
            value={toLocalInput(schedule.start)}
            onChange={e => { setMsg(null); setSchedule((s: MaintenanceSchedule) => ({ ...s, start: fromLocalInput(e.target.value) })); }}
            style={{ fontSize: 12, width: '100%', minWidth: 0, boxSizing: 'border-box' }}
          />
        </div>
        <div style={{ minWidth: 0 }}>
          <label htmlFor="mw-end" style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>End ({tzName})</label>
          <input
            id="mw-end"
            type="datetime-local"
            className="input"
            value={toLocalInput(schedule.end)}
            onChange={e => { setMsg(null); setSchedule((s: MaintenanceSchedule) => ({ ...s, end: fromLocalInput(e.target.value) })); }}
            style={{ fontSize: 12, width: '100%', minWidth: 0, boxSizing: 'border-box' }}
          />
        </div>
      </div>
      {windowError && <div style={{ fontSize: 12, color: 'var(--error-text)' }}>{windowError}</div>}
      <div>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', marginBottom: 4 }}>Announcement Note</label>
        <input
          type="text"
          className="input"
          value={schedule.note}
          maxLength={300}
          onChange={e => setSchedule((s: MaintenanceSchedule) => ({ ...s, note: e.target.value }))}
          placeholder="e.g. Database migration — customer portals will be unavailable."
          style={{ fontSize: 12 }}
        />
      </div>

      {msg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, background: msg.err ? 'var(--error-bg)' : 'var(--success-bg)', border: `1px solid ${msg.err ? 'var(--error-border)' : 'var(--success-border)'}` }}>
          {msg.err ? <AlertCircle size={13} style={{ color: 'var(--error-text)' }} /> : <CheckCircle2 size={13} style={{ color: 'var(--success-text)' }} />}
          <span style={{ fontSize: 12, color: msg.err ? 'var(--error-text)' : 'var(--success-text)', fontWeight: 600 }}>{msg.text}</span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={handleSave} disabled={saving || !!windowError} className="btn btn-primary btn-sm">
          {saving && <Loader2 size={12} className="animate-spin" />}Save Schedule
        </button>
        {(schedule.start || schedule.end) && (
          <button onClick={handleClear} disabled={saving} className="btn btn-ghost btn-sm" style={{ color: 'var(--error-text)' }}>
            <X size={12} />Clear
          </button>
        )}
      </div>
    </div>
  );
}

function IpBypassPanel() {
  const [ips, setIps] = useState<string[]>([]);
  const [newIp, setNewIp] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);

  useEffect(() => {
    superadminApi.getMaintenanceIpBypass()
      .then(r => setIps(r.ip_list || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async (updated: string[]) => {
    setSaving(true); setMsg(null);
    try {
      const r = await superadminApi.setMaintenanceIpBypass(updated);
      setIps(r.ip_list || []);
      setMsg({ text: 'Bypass list saved.', err: false });
    } catch (e: unknown) {
      setMsg({ text: e instanceof Error ? e.message : 'Save failed', err: true });
    } finally { setSaving(false); }
  };

  const handleAdd = () => {
    const ip = newIp.trim();
    if (!ip || ips.includes(ip)) return;
    setNewIp('');
    save([...ips, ip]);
  };

  const handleRemove = (ip: string) => save(ips.filter(x => x !== ip));

  if (loading) return (
    <div className="panel p-5 flex items-center justify-center">
      <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-4)' }} />
      <span style={{ fontSize: 12, color: 'var(--text-4)', marginLeft: 8 }}>Loading bypass list…</span>
    </div>
  );

  return (
    <div className="panel p-5 space-y-4">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Shield size={18} style={{ color: 'var(--text-3)' }} />
        <div>
          <h3 style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>Maintenance IP Bypass</h3>
          <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>IPs listed here bypass the maintenance 503 page — useful for QA and internal teams.</p>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          className="input"
          value={newIp}
          onChange={e => setNewIp(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          placeholder="e.g. 192.168.1.1 or 203.0.113.0/24"
          style={{ flex: 1, fontSize: 12, fontFamily: 'monospace' }}
        />
        <button onClick={handleAdd} disabled={saving || !newIp.trim()} className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Plus size={12} />Add
        </button>
      </div>

      {ips.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-4)', textAlign: 'center', padding: '12px 0' }}>No bypass IPs configured — all traffic sees maintenance page.</div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {ips.map(ip => (
            <div key={ip} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 6, background: 'var(--surface-subtle)', border: '1px solid var(--border)', fontSize: 12, fontFamily: 'monospace' }}>
              {ip}
              <button onClick={() => handleRemove(ip)} disabled={saving} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'var(--text-4)', display: 'flex', alignItems: 'center' }}>
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {msg && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, background: msg.err ? 'var(--error-bg)' : 'var(--success-bg)', border: `1px solid ${msg.err ? 'var(--error-border)' : 'var(--success-border)'}` }}>
          {msg.err ? <AlertCircle size={13} style={{ color: 'var(--error-text)' }} /> : <CheckCircle2 size={13} style={{ color: 'var(--success-text)' }} />}
          <span style={{ fontSize: 12, color: msg.err ? 'var(--error-text)' : 'var(--success-text)', fontWeight: 600 }}>{msg.text}</span>
        </div>
      )}
    </div>
  );
}

function ActionCard({ action }: { action: Action }) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  const handleRun = async () => {
    setRunning(true); setResult(''); setError(''); setConfirm(false);
    try {
      const msg = await action.run();
      setResult(msg);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Action failed'); }
    finally { setRunning(false); }
  };

  return (
    <div className="panel p-5 space-y-4" style={action.danger ? { borderColor: 'var(--warning-border)' } : {}}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
        {action.danger
          ? <ShieldAlert size={18} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
          : <Wrench size={18} style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 1 }} />}
        <div>
          <h3 style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)' }}>{action.title}</h3>
          <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{action.description}</p>
          <p style={{ fontSize: 12, color: 'var(--warning-text)', marginTop: 6, fontWeight: 500 }}>
            {action.consequences}
          </p>
        </div>
      </div>

      {result && (
        <div className="panel p-3" style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={14} style={{ color: 'var(--success-text)' }} />
          <span style={{ fontSize: 12, color: 'var(--success-text)', fontWeight: 600 }}>{result}</span>
        </div>
      )}
      {error && (
        <div className="panel p-3" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={14} style={{ color: 'var(--error-text)' }} />
          <span style={{ fontSize: 12, color: 'var(--error-text)' }}>{error}</span>
        </div>
      )}

      {!confirm ? (
        <button
          onClick={() => setConfirm(true)}
          disabled={running}
          className={`btn btn-sm ${action.danger ? 'btn-secondary' : 'btn-secondary'}`}
          style={action.danger ? { color: 'var(--warning-text)', borderColor: 'var(--warning-border)', background: 'var(--warning-bg)' } : {}}
        >
          <Play size={12} />
          {running ? 'Running…' : `Run: ${action.title}`}
        </button>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--warning-text)', fontWeight: 600 }}>Confirm execution?</span>
          <button onClick={handleRun} disabled={running} className="btn btn-danger btn-sm">
            {running ? <Loader2 size={12} className="animate-spin" /> : null}
            {running ? 'Running…' : 'Execute'}
          </button>
          <button onClick={() => setConfirm(false)} className="btn btn-secondary btn-sm">Cancel</button>
        </div>
      )}
    </div>
  );
}

export default function MaintenancePage() {
  const ACTIONS: Action[] = [
    {
      id: 'expiration-scan',
      title: 'Subscription Expiration Scan',
      description: 'Scans all tenants for expired subscriptions and auto-locks accounts that are past the grace period without a valid payment.',
      consequences: 'Expired tenants without payment will be locked immediately. Active tenants are unaffected.',
      danger: true,
      run: async () => {
        const res = await superadminApi.triggerExpirationScan();
        return `Scan complete. ${res.locked_count} expired tenant account(s) locked. ${res.message}`;
      },
    },
    {
      id: 'ai-reminder-scan',
      title: 'Send AI Renewal Reminders (All Expiring)',
      description: 'Queries all tenants expiring in the next 30 days and sends AI-generated renewal reminders via Email, WhatsApp, and In-App notifications.',
      consequences: 'Sends renewal notifications to all expiring tenants that have not yet received a reminder in this cycle.',
      danger: false,
      run: async () => {
        const expiring = await superadminApi.getExpiringTenants();
        if (!expiring || expiring.length === 0) {
          return 'No expiring tenants found. No reminders sent.';
        }
        const results = await Promise.allSettled(
          expiring.map(t => superadminApi.sendAIReminder({ tenant_id: t.tenant_id, channel: 'all' }))
        );
        const succeeded = results.filter(r => r.status === 'fulfilled').length;
        const failed = results.length - succeeded;
        return `Sent ${succeeded} reminders successfully (${failed} failed).`;
      },
    },
  ];

  return (
    <div className="space-y-5" style={{ maxWidth: 800 }}>
      <PageHeader
        title="Maintenance & System Operations"
        subtitle="Operational maintenance controls, scheduled downtime, and background maintenance jobs."
      />

      {/* Interactive Maintenance Mode Control */}
      <MaintenanceModeToggle />

      {/* Scheduled window + IP bypass */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
        <ScheduledMaintenancePanel />
        <IpBypassPanel />
      </div>

      <div className="panel p-4" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' }}>
        <ShieldAlert size={16} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: 12, color: 'var(--warning-text)' }}>
          <strong>Operator Warning:</strong> Maintenance actions affect live tenant accounts. Each action displays its consequences before execution. A confirmation step is required for all operations. All executions are recorded in the Audit Log.
        </p>
      </div>

      <div className="space-y-4">
        {ACTIONS.map(action => <ActionCard key={action.id} action={action} />)}
      </div>

      <div className="panel p-4" style={{ background: 'var(--surface-subtle)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>Automated Scheduled Operations</div>
        {[
          'Background Subscription Expiration Scan (Every 4 hours)',
          'Impersonation Code Auto-Purge (Every 30 minutes)',
          'Automated Carrier Tracking Ingestion (Universal Poller)',
        ].map(ep => (
          <div key={ep} style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--text-4)', marginTop: 4 }}>• {ep}</div>
        ))}
      </div>
    </div>
  );
}
