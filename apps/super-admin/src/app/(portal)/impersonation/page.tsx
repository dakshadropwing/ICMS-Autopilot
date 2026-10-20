'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { superadminApi, PlatformAuditLog, TenantInfo } from '@/lib/api';
import {
  KeyRound, RefreshCw, ShieldAlert, Eye, Loader2, Search,
  ExternalLink, Building2, Globe, Shield, ArrowUpRight, LogOut,
} from 'lucide-react';
import { PageHeader, ErrorState, EmptyState, ConfirmModal, useToast } from '@/components/ui';
import { auditCellText } from '@/lib/audit-format';

function statusBadge(status: string) {
  const map: Record<string, string> = {
    active: 'badge badge-success',
    trial: 'badge badge-warning',
    expired: 'badge badge-error',
    suspended: 'badge badge-error',
  };
  return map[status] ?? 'badge badge-neutral';
}

export default function ImpersonationPage() {
  const toast = useToast();
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingTenants, setLoadingTenants] = useState(true);
  const [error, setError] = useState('');
  const [tenantSearch, setTenantSearch] = useState('');

  const [targetTenant, setTargetTenant] = useState<TenantInfo | null>(null);
  const [impersonating, setImpersonating] = useState(false);
  const [endingSession, setEndingSession] = useState<number | null>(null);

  const loadLogs = () => {
    setLoading(true);
    superadminApi.listAuditLogs()
      .then(data => setLogs((data || []).filter(l => l.action && l.action.toLowerCase().includes('impersonat'))))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load impersonation history'))
      .finally(() => setLoading(false));
  };

  const loadTenants = () => {
    setLoadingTenants(true);
    superadminApi.listTenants()
      .then(data => setTenants(data || []))
      .catch(() => {})
      .finally(() => setLoadingTenants(false));
  };

  useEffect(() => {
    loadLogs();
    loadTenants();
  }, []);

  const handleRefresh = () => {
    loadLogs();
    loadTenants();
  };

  const handleLogSessionEnd = async (log: PlatformAuditLog) => {
    setEndingSession(log.id);
    try {
      await superadminApi.logImpersonationEnd(log.tenant_id ?? 0, `audit-ref-${log.id}`);
      toast.success('Session end recorded', 'Impersonation session end logged in audit trail.');
      loadLogs();
    } catch (err: unknown) {
      toast.error('Failed to log session end', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setEndingSession(null);
    }
  };

  const handleStartImpersonate = async () => {
    if (!targetTenant) return;
    setImpersonating(true);
    try {
      const res = await superadminApi.impersonateTenant(targetTenant.id);
      localStorage.setItem('icms_impersonating_tenant', targetTenant.company_name);
      const adminBase = process.env.NEXT_PUBLIC_ADMIN_URL || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:3001` : 'http://localhost:3001');
      window.location.href = `${adminBase}?imp=${res.exchange_code}`;
    } catch (err: unknown) {
      toast.error('Impersonation failed', err instanceof Error ? err.message : 'Unknown error');
      setImpersonating(false);
      setTargetTenant(null);
    }
  };

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return tenants.slice(0, 10);
    return tenants.filter(t =>
      t.company_name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      String(t.id).includes(q)
    );
  }, [tenants, tenantSearch]);

  const customerPortalBase = typeof window !== 'undefined'
    ? `${window.location.protocol}//${window.location.hostname}:3000`
    : 'http://localhost:3000';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Impersonation Command Center"
        subtitle="Secure tenant support access, one-time delegation tokens, and cryptographic audit log"
        actions={
          <button onClick={handleRefresh} className="btn btn-secondary">
            <RefreshCw size={13} className={loading || loadingTenants ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {/* Confirmation Modal */}
      <ConfirmModal
        open={!!targetTenant}
        title={`Impersonate ${targetTenant?.company_name}?`}
        description={targetTenant ? `You will be authenticated as the tenant administrator for ${targetTenant.company_name} (/${targetTenant.slug}). A short-lived, single-use exchange code will be minted and all actions in the session will be logged under your superadmin identity.` : ''}
        confirmLabel={impersonating ? 'Connecting…' : 'Launch Tenant Admin'}
        confirmVariant="warning"
        loading={impersonating}
        onConfirm={handleStartImpersonate}
        onCancel={() => { if (!impersonating) setTargetTenant(null); }}
      />

      {/* Policy Notice Banner */}
      <div className="panel p-4" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' }}>
        <ShieldAlert size={18} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--warning-text)', marginBottom: 4 }}>
            Strict Impersonation Protocol Active
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.5 }}>
            Impersonation uses secure, single-use exchange codes with 5-minute expiry. Your master JWT is never shared with tenant portals. All operations in the tenant portal display an active impersonation banner with an exit button that returns back here.
          </div>
        </div>
      </div>

      {error && <ErrorState compact message={error} onRetry={handleRefresh} />}

      {/* Quick Launch Panel */}
      <div className="panel p-5 space-y-4">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Quick Launch Impersonation</h3>
            <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Select any tenant to enter their operations admin portal directly</p>
          </div>
          <div style={{ position: 'relative', width: 260 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
            <input
              type="text"
              placeholder="Filter tenants by name or slug…"
              value={tenantSearch}
              onChange={e => setTenantSearch(e.target.value)}
              className="input text-xs"
              style={{ paddingLeft: 32, width: '100%' }}
            />
          </div>
        </div>

        {loadingTenants ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '30px 0', gap: 8 }}>
            <Loader2 size={16} className="animate-spin" style={{ color: 'var(--text-4)' }} />
            <span style={{ fontSize: 12, color: 'var(--text-4)' }}>Loading active tenants…</span>
          </div>
        ) : filteredTenants.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-4)', fontSize: 12 }}>
            No tenants matching &quot;{tenantSearch}&quot;
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Slug</th>
                  <th>Status</th>
                  <th>Shipments</th>
                  <th>Team Users</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTenants.map(t => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 26, height: 26, borderRadius: 6, background: 'var(--surface-subtle)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>
                          {t.company_name.charAt(0)}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 12 }}>{t.company_name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-4)' }}>ID #{t.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code style={{ fontSize: 12, background: 'var(--surface-subtle)', padding: '2px 6px', borderRadius: 4 }}>
                        /{t.slug}
                      </code>
                    </td>
                    <td>
                      <span className={statusBadge(t.status)}>{t.status}</span>
                    </td>
                    <td style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                      {t.shipments_count ?? 0}
                    </td>
                    <td style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                      {t.users_count ?? 0}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <a
                          href={`${customerPortalBase}?tenant=${t.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                          title="Open Customer Portal (Port 3000)"
                          style={{ padding: '4px 8px' }}
                        >
                          <Globe size={12} /> Portal
                        </a>
                        <button
                          onClick={() => setTargetTenant(t)}
                          className="btn btn-primary btn-sm"
                          title="Impersonate into Tenant Admin (Port 3001)"
                          style={{ padding: '4px 10px', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                        >
                          <KeyRound size={12} /> Impersonate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Impersonation Audit Trail */}
      <div className="space-y-3">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-1)' }}>Impersonation Audit History</h3>
            <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 2 }}>Complete audit trail of all previous operator impersonations</p>
          </div>
        </div>

        {loading ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '40px 0' }}>
            <Loader2 size={18} className="animate-spin" style={{ color: 'var(--text-4)' }} />
            <span style={{ fontSize: 12, color: 'var(--text-4)' }}>Loading audit trail…</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="panel">
            <EmptyState icon={KeyRound} title="No impersonation sessions recorded yet" description="Impersonation events will appear here once operators access tenant portals." />
          </div>
        ) : (
          <div className="panel overflow-hidden">
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Operator</th>
                    <th>Action</th>
                    <th>Tenant</th>
                    <th>Reason / Reference</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map(log => {
                    const isStart = log.action?.toLowerCase().includes('start') || log.action?.toLowerCase().includes('initiated');
                    return (
                    <tr key={log.id}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{log.actor_email || 'System'}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-4)', textTransform: 'uppercase' }}>{log.actor_role}</div>
                      </td>
                      <td>
                        <span className="badge badge-warning" style={{ fontFamily: 'monospace' }}>{log.action}</span>
                      </td>
                      <td>
                        {log.tenant_id ? (
                          <Link href={`/tenants/${log.tenant_id}`} style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--info-text)', textDecoration: 'none' }}>
                            #{log.tenant_id}
                          </Link>
                        ) : (
                          <span style={{ color: 'var(--text-4)' }}>—</span>
                        )}
                      </td>
                      <td style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>
                        {auditCellText(log.reason, log.new_value)}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                          {isStart && (
                            <button
                              className="btn btn-ghost btn-sm"
                              style={{ fontSize: 11, padding: '2px 8px', display: 'flex', alignItems: 'center', gap: 4 }}
                              disabled={endingSession === log.id}
                              onClick={() => handleLogSessionEnd(log)}
                              title="Log impersonation session end"
                            >
                              {endingSession === log.id ? <Loader2 size={11} className="animate-spin" /> : <LogOut size={11} />}
                              Log End
                            </button>
                          )}
                          <Link href="/audit-logs" className="btn btn-ghost btn-sm p-1.5" title="View Full Audit Log">
                            <Eye size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
