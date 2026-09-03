'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { superadminApi, BillingSummaryOut } from '@/lib/api';
import { CreditCard, RefreshCw, TrendingUp, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { PageHeader, ErrorState, SkeletonTable } from '@/components/ui';

function statusBadge(status: string) {
  const map: Record<string, string> = {
    active: 'badge badge-success',
    trialing: 'badge badge-info',
    cancelled: 'badge badge-error',
    expired: 'badge badge-error',
    past_due: 'badge badge-warning',
  };
  return map[status] ?? 'badge badge-neutral';
}

export default function BillingPage() {
  const [data, setData] = useState<BillingSummaryOut | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const res = await superadminApi.getBillingSummary();
      setData(res);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load billing data');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rows = data?.subscription_rows ?? [];
  const filtered = rows.filter(r => {
    const matchSearch = !search ||
      r.company_name.toLowerCase().includes(search.toLowerCase()) ||
      (r.plan_name || '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || r.status === statusFilter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing"
        subtitle="Platform subscription revenue and billing records"
        actions={
          <button onClick={load} className="btn btn-secondary">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />Refresh
          </button>
        }
      />

      {error && <ErrorState compact message={error} onRetry={load} />}

      {data && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          {[
            { label: 'Revenue',   value: `₹${data.total_subscription_revenue_inr.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`, icon: TrendingUp, cls: 'badge-success' },
            { label: 'Active',    value: data.active_subscriptions,   icon: CheckCircle2, cls: 'badge-success' },
            { label: 'Trial',     value: data.trial_subscriptions,    icon: CreditCard,   cls: 'badge-warning' },
            { label: 'Cancelled', value: data.cancelled_subscriptions, icon: AlertCircle, cls: 'badge-error' },
            { label: 'Expired',   value: data.expired_subscriptions,  icon: AlertCircle,  cls: 'badge-error' },
          ].map(({ label, value, icon: Icon, cls }) => (
            <div key={label} className="panel p-4">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: 'var(--text-3)', fontWeight: 500 }}>{label}</span>
                <span className={`badge ${cls}`}><Icon size={10} /></span>
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text-1)' }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      {loading && !data && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, padding: '60px 0' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
          <span style={{ fontSize: 13, color: 'var(--text-3)' }}>Loading billing data…</span>
        </div>
      )}

      {data && (
        <>
          <div className="panel p-3" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search tenant or plan…"
              className="input"
              style={{ flex: '1 1 200px' }}
            />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="input"
              style={{ flex: '0 0 160px' }}
            >
              <option value="">All Statuses</option>
              {['active', 'trialing', 'cancelled', 'expired', 'past_due'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {loading ? <SkeletonTable rows={5} /> : (
            <div className="panel overflow-hidden">
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-subtle)' }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subscription Records</span>
                <span style={{ fontSize: 11, color: 'var(--text-4)' }}>{filtered.length} records</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tenant</th><th>Plan</th><th>Status</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      <th>Cycle</th><th>Start</th><th>Renewal</th><th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr><td colSpan={8} style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-4)' }}>No records match the current filters.</td></tr>
                    ) : filtered.map((row, i) => (
                      <tr key={i}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{row.company_name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-3)', fontFamily: 'monospace' }}>{row.slug}</div>
                        </td>
                        <td>{row.plan_name || '—'}</td>
                        <td><span className={statusBadge(row.status)}>{row.status}</span></td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {row.currency} {row.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ textTransform: 'capitalize' }}>{row.billing_cycle?.replace(/_/g, ' ') || '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{row.start_date ? new Date(row.start_date).toLocaleDateString() : '—'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>{row.renewal_date ? new Date(row.renewal_date).toLocaleDateString() : '—'}</td>
                        <td>
                          <Link href={`/tenants/${row.tenant_id}`} className="btn btn-ghost btn-sm">View →</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
