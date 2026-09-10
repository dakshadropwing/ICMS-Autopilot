'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { superadminApi, TenantInfo } from '@/lib/api';
import { RefreshCw, Search, Receipt } from 'lucide-react';
import { PageHeader, ErrorState, SkeletonTable, EmptyState } from '@/components/ui';

type StatusFilter = 'all' | 'active' | 'trial' | 'expiring' | 'expired' | 'suspended';

function isExpiringSoon(t: TenantInfo) {
  return t.days_until_expiration !== null && t.days_until_expiration !== undefined
    && t.days_until_expiration <= 30 && !t.is_expired;
}

function SubStatusBadge({ tenant }: { tenant: TenantInfo }) {
  if (tenant.is_expired) return <span className="badge badge-error">Expired</span>;
  if (tenant.status === 'suspended') return <span className="badge badge-error">Suspended</span>;
  if (tenant.status === 'trial') return <span className="badge badge-info">Trial</span>;
  if (isExpiringSoon(tenant)) return <span className="badge badge-warning">Expiring</span>;
  return <span className="badge badge-success">Active</span>;
}

export default function SubscriptionsPage() {
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    setLoading(true); setError('');
    superadminApi.listTenants()
      .then(setTenants)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Failed to load subscriptions'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    return tenants.filter(t => {
      const matchSearch = !search || t.company_name.toLowerCase().includes(search.toLowerCase()) || t.slug.includes(search.toLowerCase());
      const expiring = isExpiringSoon(t);
      switch (filter) {
        case 'active': return matchSearch && t.status === 'active' && !t.is_expired && !expiring;
        case 'trial': return matchSearch && t.status === 'trial';
        case 'expiring': return matchSearch && expiring;
        case 'expired': return matchSearch && t.is_expired;
        case 'suspended': return matchSearch && t.status === 'suspended';
        default: return matchSearch;
      }
    });
  }, [tenants, filter, search]);

  const counts = useMemo(() => ({
    all: tenants.length,
    active: tenants.filter(t => t.status === 'active' && !t.is_expired && !isExpiringSoon(t)).length,
    trial: tenants.filter(t => t.status === 'trial').length,
    expiring: tenants.filter(isExpiringSoon).length,
    expired: tenants.filter(t => t.is_expired).length,
    suspended: tenants.filter(t => t.status === 'suspended').length,
  }), [tenants]);

  const FILTERS: { id: StatusFilter; label: string }[] = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'active', label: `Active (${counts.active})` },
    { id: 'trial', label: `Trial (${counts.trial})` },
    { id: 'expiring', label: `Expiring Soon (${counts.expiring})` },
    { id: 'expired', label: `Expired (${counts.expired})` },
    { id: 'suspended', label: `Suspended (${counts.suspended})` },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Platform Subscriptions"
        subtitle="Lifecycle state of all tenant subscriptions across the platform"
        actions={
          <button onClick={load} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {error && <ErrorState compact message={error} onRetry={load} />}

      {/* KPI Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12 }}>
        {[
          { label: 'Total', value: counts.all },
          { label: 'Active', value: counts.active },
          { label: 'Trial', value: counts.trial },
          { label: 'Expiring', value: counts.expiring },
          { label: 'Expired', value: counts.expired },
          { label: 'Suspended', value: counts.suspended },
        ].map(({ label, value }) => (
          <div key={label} className="panel p-4" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-1)' }}>{value}</div>
            <div style={{ fontSize: 10, color: 'var(--text-4)', marginTop: 4, textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Filters + Search */}
      <div className="panel p-3" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 200px' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)' }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search tenant…"
            className="input"
            style={{ paddingLeft: 30, width: '100%' }}
          />
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {FILTERS.map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={f.id === filter ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-secondary'}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading && tenants.length === 0 ? (
        <SkeletonTable rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No subscriptions found"
          description="No subscriptions match the selected filter."
        />
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-subtle)' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subscriptions</span>
            <span style={{ fontSize: 11, color: 'var(--text-4)' }}>{filtered.length} records</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th>Start</th>
                  <th>End / Renewal</th>
                  <th>Remaining</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(t => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{t.company_name}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-3)', fontFamily: 'monospace' }}>{t.slug}</div>
                    </td>
                    <td>{t.plan_name || '—'}</td>
                    <td><SubStatusBadge tenant={t} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{t.activation_date ? new Date(t.activation_date).toLocaleDateString() : '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{t.subscription_ends_at ? new Date(t.subscription_ends_at).toLocaleDateString() : 'Continuous'}</td>
                    <td>
                      {t.is_expired
                        ? <span style={{ color: 'var(--error-text)', fontWeight: 600 }}>Expired</span>
                        : t.days_until_expiration !== null && t.days_until_expiration !== undefined
                        ? <span style={{
                            color: t.days_until_expiration <= 7 ? 'var(--error-text)' : t.days_until_expiration <= 30 ? 'var(--warning-text)' : 'var(--success-text)',
                            fontWeight: 600,
                          }}>{t.days_until_expiration}d</span>
                        : <span style={{ color: 'var(--text-4)' }}>—</span>
                      }
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link href={`/tenants/${t.id}?tab=subscription`} className="btn btn-ghost btn-sm">View →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div style={{ fontSize: 11, color: 'var(--text-4)', textAlign: 'center', padding: '8px 0' }}>
        Subscription changes take effect immediately. Contact support for billing queries.
      </div>
    </div>
  );
}
