'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { superadminApi, SuperAdminSessionOut } from '@/lib/api';
import { Monitor, RefreshCw, ShieldOff, Loader2, Smartphone, Laptop, Globe } from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, ConfirmModal } from '@/components/ui';

/** Parse a raw User-Agent string into human-readable browser + OS labels. */
function parseUserAgent(ua: string | null | undefined): { browser: string; os: string; device: string } {
  if (!ua) return { browser: 'Unknown', os: 'Unknown', device: 'Desktop' };
  const s = ua;

  // Device
  const isMobile = /Mobile|Android|iPhone|iPad/.test(s);
  const isTablet = /iPad|Tablet/.test(s);
  const device = isTablet ? 'Tablet' : isMobile ? 'Mobile' : 'Desktop';

  // OS
  let os = 'Unknown';
  if (/Windows NT 10/.test(s)) os = 'Windows 10/11';
  else if (/Windows NT 6\.3/.test(s)) os = 'Windows 8.1';
  else if (/Windows/.test(s)) os = 'Windows';
  else if (/Mac OS X/.test(s)) os = 'macOS';
  else if (/Android/.test(s)) { const m = s.match(/Android ([0-9.]+)/); os = m ? `Android ${m[1]}` : 'Android'; }
  else if (/iPhone OS|iOS/.test(s)) { const m = s.match(/OS ([0-9_]+)/); os = m ? `iOS ${m[1].replace(/_/g, '.')}` : 'iOS'; }
  else if (/Linux/.test(s)) os = 'Linux';

  // Browser
  let browser = 'Unknown';
  if (/Edg\//.test(s)) { const m = s.match(/Edg\/([0-9.]+)/); browser = `Edge ${m ? m[1].split('.')[0] : ''}`; }
  else if (/OPR\/|Opera/.test(s)) browser = 'Opera';
  else if (/Chrome\/([0-9]+)/.test(s)) { const m = s.match(/Chrome\/([0-9]+)/); browser = `Chrome ${m ? m[1] : ''}`; }
  else if (/Firefox\/([0-9]+)/.test(s)) { const m = s.match(/Firefox\/([0-9]+)/); browser = `Firefox ${m ? m[1] : ''}`; }
  else if (/Safari\//.test(s) && /Version\//.test(s)) { const m = s.match(/Version\/([0-9.]+)/); browser = `Safari ${m ? m[1].split('.')[0] : ''}`; }

  return { browser, os, device };
}

export default function SessionsPage() {
  const [sessions, setSessions] = useState<SuperAdminSessionOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revoking, setRevoking] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState<SuperAdminSessionOut | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await superadminApi.listSessions();
      setSessions(data || []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load sessions');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRevoke = async (session: SuperAdminSessionOut) => {
    setRevoking(session.id); setError('');
    try {
      await superadminApi.revokeSession(session.id);
      setSessions(prev => prev.filter(s => s.id !== session.id));
      setNotice(`Session for ${session.user_email} revoked.`);
      setTimeout(() => setNotice(''), 5000);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to revoke session');
    } finally {
      setRevoking(null);
      setConfirmRevoke(null);
    }
  };

  const activeSessions = sessions.filter(s => !s.is_revoked);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Sessions"
        subtitle={`Active super admin sessions — ${activeSessions.length} active`}
        actions={
          <button onClick={load} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {notice && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg border text-sm font-medium"
          style={{ background: 'var(--success-bg)', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}>
          {notice}
        </div>
      )}
      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : activeSessions.length === 0 ? (
        <div className="panel">
          <EmptyState icon={Monitor} title="No active sessions" description="Sessions are created when operators log in." />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', background: 'var(--surface-subtle)' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Sessions</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {activeSessions.map(session => {
              const created = new Date(session.created_at);
              const lastActive = session.last_activity_at ? new Date(session.last_activity_at) : null;
              const minutesAgo = lastActive ? Math.floor((Date.now() - lastActive.getTime()) / 60000) : null;
              return (
                <div key={session.id} style={{
                  display: 'flex', alignItems: 'center', gap: 14,
                  padding: '14px 16px', borderBottom: '1px solid var(--border)',
                }}>
                  {(() => {
                    const ua = parseUserAgent(session.user_agent);
                    const DeviceIcon = ua.device === 'Mobile' ? Smartphone : ua.device === 'Tablet' ? Smartphone : Laptop;
                    return (
                      <div style={{
                        width: 36, height: 36, borderRadius: 8, flexShrink: 0,
                        background: 'var(--info-bg)', border: '1px solid var(--info-border)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        <DeviceIcon size={16} style={{ color: 'var(--info-text)' }} />
                      </div>
                    );
                  })()}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, color: 'var(--text-1)' }}>{session.user_email}</span>
                      <span className="badge badge-success">ACTIVE</span>
                    </div>
                    {(() => {
                      const ua = parseUserAgent(session.user_agent);
                      return (
                        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <Globe size={10} style={{ opacity: 0.6 }} />
                          <span>{ua.browser}</span>
                          <span style={{ opacity: 0.5 }}>·</span>
                          <span>{ua.os}</span>
                          <span style={{ opacity: 0.5 }}>·</span>
                          <span>{ua.device}</span>
                          {session.ip_address && (
                            <><span style={{ opacity: 0.5 }}>·</span><code style={{ fontSize: 11 }}>{session.ip_address}</code></>
                          )}
                        </div>
                      );
                    })()}
                    <div style={{ fontSize: 12, color: 'var(--text-4)', marginTop: 2 }}>
                      Created {created.toLocaleString()}
                      {minutesAgo !== null && ` · Last active ${minutesAgo < 1 ? 'just now' : minutesAgo < 60 ? `${minutesAgo}m ago` : `${Math.floor(minutesAgo / 60)}h ago`}`}
                    </div>
                  </div>
                  <button
                    onClick={() => setConfirmRevoke(session)}
                    disabled={revoking === session.id}
                    className="btn btn-danger btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                  >
                    {revoking === session.id ? <Loader2 size={12} className="animate-spin" /> : <ShieldOff size={12} />}
                    Revoke
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!confirmRevoke}
        title="Revoke Session"
        description={confirmRevoke ? `This will force logout the session for ${confirmRevoke.user_email}. They will need to log in again.` : ''}
        confirmLabel="Revoke Session"
        confirmVariant="danger"
        loading={revoking === confirmRevoke?.id}
        onConfirm={() => confirmRevoke && handleRevoke(confirmRevoke)}
        onCancel={() => setConfirmRevoke(null)}
      />
    </div>
  );
}
