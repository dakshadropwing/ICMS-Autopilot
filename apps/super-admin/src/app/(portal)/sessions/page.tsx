'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { superadminApi, SuperAdminSessionOut } from '@/lib/api';
import { Monitor, RefreshCw, ShieldOff, Loader2, Smartphone, Laptop, Tablet, Globe } from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, ConfirmModal } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';

function ago(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`;
}

export default function SessionsPage() {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState<SuperAdminSessionOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<SuperAdminSessionOut | 'others' | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      setSessions((await superadminApi.listSessions()) || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load sessions');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const others = useMemo(() => sessions.filter(s => !s.is_current), [sessions]);
  const byUser = useMemo(() => {
    const map = new Map<string, SuperAdminSessionOut[]>();
    sessions.forEach(s => map.set(s.user_email, [...(map.get(s.user_email) || []), s]));
    return [...map.entries()];
  }, [sessions]);

  const run = async (ids: string[], label: string, endsThisDevice: boolean) => {
    setBusy(label); setError('');
    try {
      const res = await superadminApi.revokeSessions(ids);
      setConfirm(null);
      if (endsThisDevice) { logout(); return; }
      setNotice(res.message || 'Session ended.');
      setTimeout(() => setNotice(''), 5000);
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to end the session');
      setConfirm(null);
    } finally { setBusy(null); }
  };

  const describe = (c: SuperAdminSessionOut | 'others' | null) =>
    c === 'others' ? `This signs out ${others.length} other device${others.length === 1 ? '' : 's'}. You stay signed in here.`
    : c ? `${c.user_email} will be signed out on this ${c.device_type || 'device'}${c.is_current ? ' — that is the device you are using now, so you will be signed out immediately' : ''}.`
    : '';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sessions"
        subtitle={`${sessions.length} signed-in device${sessions.length === 1 ? '' : 's'} across ${byUser.length} operator${byUser.length === 1 ? '' : 's'}. Repeat sign-ins from the same device are shown once.`}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {others.length > 0 && (
              <button onClick={() => setConfirm('others')} className="btn btn-secondary">
                <ShieldOff size={13} />Sign out other devices
              </button>
            )}
            <button onClick={load} className="btn btn-secondary">
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
            </button>
          </div>
        }
      />

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-medium"
          style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>{notice}</div>
      )}
      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : sessions.length === 0 ? (
        <div className="panel"><EmptyState icon={Monitor} title="No active sessions" description="Devices appear here while an operator is signed in." /></div>
      ) : byUser.map(([email, rows]) => (
        <div key={email} className="panel overflow-hidden">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontWeight: 700, color: 'var(--text-1)' }}>{rows[0].user_name || email}</span>
              <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--text-3)' }}>{email}</span>
            </div>
            <span className="badge badge-neutral">{rows.length} device{rows.length === 1 ? '' : 's'}</span>
          </div>
          {rows.map(s => {
            const Icon = s.device_type === 'mobile' ? Smartphone : s.device_type === 'tablet' ? Tablet : Laptop;
            return (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderBottom: '1px solid var(--border)', flexWrap: 'wrap' }}>
                <div style={{ width: 38, height: 38, borderRadius: 10, flexShrink: 0, background: 'var(--info-bg)', border: '1px solid var(--info-border)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Icon size={17} style={{ color: 'var(--info-text)' }} />
                </div>
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-1)' }}>{s.browser || 'Unknown browser'} on {s.operating_system || 'unknown OS'}</span>
                    {s.is_current && <span className="badge badge-success">This device</span>}
                    {s.session_count > 1 && <span className="badge badge-neutral" title="Separate sign-ins from this same device">{s.session_count} sign-ins</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Globe size={11} style={{ opacity: 0.6 }} />
                    <code style={{ fontSize: 11.5 }}>{s.ip_address || 'address unknown'}</code>
                    <span style={{ opacity: 0.5 }}>·</span>
                    <span>Signed in {new Date(s.created_at).toLocaleString()}</span>
                    <span style={{ opacity: 0.5 }}>·</span>
                    <span>Active {ago(s.last_seen_at)}</span>
                  </div>
                </div>
                <button onClick={() => setConfirm(s)} disabled={busy !== null} className="btn btn-danger btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {busy === s.id ? <Loader2 size={12} className="animate-spin" /> : <ShieldOff size={12} />}
                  {s.is_current ? 'Sign out' : 'Revoke'}
                </button>
              </div>
            );
          })}
        </div>
      ))}

      <ConfirmModal
        open={!!confirm}
        title={confirm === 'others' ? 'Sign out other devices?' : 'End this session?'}
        description={describe(confirm)}
        confirmLabel={confirm === 'others' ? 'Sign out others' : 'End session'}
        confirmVariant="danger"
        loading={busy !== null}
        onConfirm={() => {
          if (confirm === 'others') run(others.flatMap(o => o.session_ids), 'others', false);
          else if (confirm) run(confirm.session_ids, confirm.id, confirm.is_current);
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
