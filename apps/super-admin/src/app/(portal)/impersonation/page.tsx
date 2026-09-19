'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { superadminApi, PlatformAuditLog } from '@/lib/api';
import { KeyRound, RefreshCw, ShieldAlert, Eye, Loader2 } from 'lucide-react';
import { PageHeader, ErrorState, EmptyState } from '@/components/ui';
import { auditCellText } from '@/lib/audit-format';

export default function ImpersonationPage() {
  const [logs, setLogs] = useState<PlatformAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true); setError('');
    superadminApi.listAuditLogs()
      .then(data => setLogs((data || []).filter(l => l.action && l.action.toLowerCase().includes('impersonat'))))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load impersonation history'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Impersonation History"
        subtitle="Complete audit trail of all impersonation sessions performed by platform operators"
        actions={
          <button onClick={load} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {/* Policy notice */}
      <div className="panel p-4" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', background: 'var(--warning-bg)', borderColor: 'var(--warning-border)' }}>
        <ShieldAlert size={16} style={{ color: 'var(--warning-text)', flexShrink: 0, marginTop: 1 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning-text)', marginBottom: 6 }}>Impersonation Security Policy</div>
          <ul style={{ fontSize: 12, color: 'var(--text-2)', listStyle: 'disc', paddingLeft: 16, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <li>Every impersonation session is recorded with operator identity, tenant, timestamp, and audit reference</li>
            <li>Impersonation uses a one-time exchange code — the super admin JWT is never exposed to the tenant app</li>
            <li>A visible banner is displayed throughout the session; it cannot be dismissed</li>
            <li>Actions performed during impersonation are attributed to both the operator and the tenant</li>
          </ul>
        </div>
      </div>

      {error && <ErrorState compact message={error} onRetry={load} />}

      {loading ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : logs.length === 0 ? (
        <div className="panel">
          <EmptyState icon={KeyRound} title="No impersonation sessions recorded" description="Impersonation events will appear here once operators perform sessions." />
        </div>
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th><th>Operator</th><th>Action</th><th>Tenant</th><th>Reason / Reference</th>
                  <th style={{ textAlign: 'right' }}>Audit</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{log.actor_email || 'System'}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-4)', textTransform: 'uppercase' }}>{log.actor_role}</div>
                    </td>
                    <td><span className="badge badge-warning" style={{ fontFamily: 'monospace' }}>{log.action}</span></td>
                    <td>
                      {log.tenant_id
                        ? <Link href={`/tenants/${log.tenant_id}`} style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--info-text)', textDecoration: 'none' }}>#{log.tenant_id}</Link>
                        : <span style={{ color: 'var(--text-4)' }}>—</span>
                      }
                    </td>
                    <td style={{ maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-3)', fontSize: 12 }}>{auditCellText(log.reason, log.new_value)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <Link href="/audit-logs" className="btn btn-ghost btn-sm p-1.5"><Eye size={13} /></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
