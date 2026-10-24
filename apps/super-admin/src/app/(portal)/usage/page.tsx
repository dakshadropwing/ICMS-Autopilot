'use client';

import React, { useEffect, useState } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { usageApi, TenantUsageRow } from '@/lib/api';
import { PageHeader, ErrorState } from '@/components/ui';

function pct(used: number, limit: number) {
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function UsageBar({ used, limit, note }: { used: number; limit: number; note?: string }) {
  const p = pct(used, limit);
  const over = limit > 0 && used > limit;
  const warn = !over && p >= 80;
  const color = over ? 'var(--error-border)' : warn ? '#f59e0b' : 'var(--brand-primary, #1a56db)';
  if (limit === 0) return <span style={{ fontSize: 12, color: 'var(--text-3)' }}>∞ unlimited</span>;
  return (
    <div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 6, background: 'var(--surface-subtle)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${p}%`, background: color, borderRadius: 3, transition: 'width 0.3s' }} />
      </div>
      <span style={{ fontSize: 12, color: over ? 'var(--error-text)' : 'var(--text-3)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {used.toLocaleString()} / {limit.toLocaleString()}
      </span>
    </div>
    {note && <div style={{ fontSize: 11.5, color: 'var(--text-3)', marginTop: 3 }}>{note}</div>}
    </div>
  );
}

export default function UsageDashboardPage() {
  const [rows, setRows] = useState<TenantUsageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));

  useEffect(() => {
    setLoading(true); setError('');
    usageApi.listAll(monthKey)
      .then(data => setRows(data || []))
      .catch(e => setError(e.message || 'Failed to load usage'))
      .finally(() => setLoading(false));
  }, [monthKey]);

  const monthLabel = (() => {
    const [y, m] = monthKey.split('-').map(Number);
    return y && m ? new Date(y, m - 1, 1).toLocaleString('en', { month: 'short', year: 'numeric' }) : monthKey;
  })();

  const overLimit = rows.filter(r =>
    (r.shipments_limit > 0 && r.shipments_used > r.shipments_limit) ||
    (r.customers_limit > 0 && r.customers_used > r.customers_limit) ||
    (r.users_limit > 0 && r.users_used > r.users_limit)
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Usage & Quota"
        subtitle="Plan quota is counted per calendar month; each tenant's all-time total is shown underneath"
        actions={
          <input
            type="month"
            className="input"
            style={{ width: 160 }}
            value={monthKey}
            onChange={e => setMonthKey(e.target.value)}
          />
        }
      />

      {overLimit.length > 0 && (
        <div className="panel alert-banner p-4" style={{ background: 'var(--error-bg)', borderColor: 'var(--error-border)', color: 'var(--error-text)', display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <AlertTriangle size={16} style={{ flexShrink: 0 }} />
          <span><strong>{overLimit.length} tenant{overLimit.length > 1 ? 's' : ''} exceeded their plan quota</strong> this month.</span>
        </div>
      )}

      {loading ? (
        <div style={{ padding: '60px 0', textAlign: 'center' }}>
          <Loader2 size={20} className="animate-spin" style={{ color: 'var(--text-4)' }} />
        </div>
      ) : error ? (
        <ErrorState message={error} />
      ) : (
        <div className="panel overflow-hidden">
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>Plan</th>
                  <th style={{ minWidth: 180 }}>Shipments</th>
                  <th style={{ minWidth: 180 }}>Customers</th>
                  <th style={{ minWidth: 140 }}>Users</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-4)', padding: 24 }}>No usage data for this period</td></tr>
                ) : rows.map(r => {
                  const over =
                    (r.shipments_limit > 0 && r.shipments_used > r.shipments_limit) ||
                    (r.customers_limit > 0 && r.customers_used > r.customers_limit) ||
                    (r.users_limit > 0 && r.users_used > r.users_limit);
                  return (
                    <tr key={r.tenant_id} style={over ? { background: 'var(--error-surface, #fef2f2)' } : undefined}>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-1)' }}>
                          {over && <AlertTriangle size={13} style={{ color: 'var(--error-text)', display: 'inline', marginRight: 4 }} />}
                          {r.company_name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-3)', fontFamily: 'monospace' }}>#{r.tenant_id}</div>
                      </td>
                      <td style={{ color: 'var(--text-2)', fontSize: 13 }}>{r.plan_name}</td>
                      <td><UsageBar used={r.shipments_used} limit={r.shipments_limit} note={`${monthLabel} · ${(r.shipments_total ?? 0).toLocaleString()} all-time`} /></td>
                      <td><UsageBar used={r.customers_used} limit={r.customers_limit} /></td>
                      <td><UsageBar used={r.users_used} limit={r.users_limit} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
