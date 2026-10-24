'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Package, Users, UserCog, BarChart3 } from 'lucide-react';
import { superadminApi, TenantInfo, TenantUsageHistory } from '@/lib/api';
import { ErrorState } from '@/components/ui';

type Level = 'ok' | 'warn' | 'over' | 'none';

const LEVEL_COLOR: Record<Level, string> = {
  ok: 'var(--info-text)',
  warn: 'var(--warning-text)',
  over: 'var(--error-text)',
  none: 'var(--text-3)',
};

function levelOf(used: number, limit: number): Level {
  if (!limit || limit <= 0) return 'none';
  if (used > limit) return 'over';
  if (used / limit >= 0.8) return 'warn';
  return 'ok';
}

function statusText(used: number, limit: number): string {
  if (!limit || limit <= 0) return 'No limit on this plan';
  if (used > limit) return `Over limit by ${(used - limit).toLocaleString()}`;
  if (used === limit) return 'At limit (100% used)';
  const pct = (used / limit) * 100;
  return `${pct < 1 && used > 0 ? '<1' : Math.round(pct)}% used`;
}

function monthLabel(key: string, long = false): string {
  const [y, m] = key.split('-').map(Number);
  if (!y || !m) return key;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC',
  }).replace(' ', long ? ' ' : " '");
}

function Ring({ used, limit, level }: { used: number; limit: number; level: Level }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const frac = limit > 0 ? Math.min(1, used / limit) : 0;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={statusText(used, limit)} style={{ flexShrink: 0 }}>
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--border)" strokeWidth="7" />
      {limit > 0 && (
        <circle cx="32" cy="32" r={r} fill="none" stroke={LEVEL_COLOR[level]} strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`} transform="rotate(-90 32 32)" />
      )}
      <text x="32" y="36" textAnchor="middle" fontSize="12" fontWeight="700" fill="var(--text-1)">
        {limit > 0 ? `${Math.min(999, Math.round((used / limit) * 100))}%` : '∞'}
      </text>
    </svg>
  );
}

function QuotaCard({ icon: Icon, title, used, limit }: { icon: React.ElementType; title: string; used: number; limit: number }) {
  const level = levelOf(used, limit);
  return (
    <div className="panel" style={{ padding: 16, display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 }}>
      <Ring used={used} limit={limit} level={level} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>
          <Icon size={13} aria-hidden /> {title}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
          <span style={{ fontSize: 26, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1.1 }}>{used.toLocaleString()}</span>
          <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{limit > 0 ? `of ${limit.toLocaleString()}` : 'Unlimited'}</span>
        </div>
        <div style={{ fontSize: 12, fontWeight: 600, color: LEVEL_COLOR[level], marginTop: 2 }}>{statusText(used, limit)}</div>
      </div>
    </div>
  );
}

function HistoryChart({ rows, limit, current }: { rows: TenantUsageHistory['history']; limit: number; current: string }) {
  const W = 560, H = 220, padL = 36, padR = 12, padT = 24, padB = 30;
  const maxVal = Math.max(1, ...rows.map(r => r.shipments));
  const showLimit = limit > 0 && limit <= maxVal * 3;
  const top = Math.max(maxVal, showLimit ? limit : 0) * 1.1;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const slot = innerW / Math.max(1, rows.length);
  const bw = Math.min(44, slot * 0.6);
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const ticks = [0, 0.5, 1].map(f => Math.round(top * f));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img"
      aria-label={`Shipments per month: ${rows.map(r => `${monthLabel(r.month, true)} ${r.shipments}`).join(', ')}`}>
      {ticks.map(t => (
        <g key={t}>
          <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth="1" />
          <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill="var(--text-4)">{t.toLocaleString()}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const x = padL + slot * i + (slot - bw) / 2;
        const isCur = r.month === current;
        const h = Math.max(r.shipments > 0 ? 2 : 0, (r.shipments / top) * innerH);
        return (
          <g key={r.month}>
            <rect x={x} y={padT + innerH - h} width={bw} height={h} rx="4"
              fill={isCur ? 'var(--info-text)' : 'var(--text-4)'} opacity={isCur ? 1 : 0.55}>
              <title>{`${monthLabel(r.month, true)}: ${r.shipments.toLocaleString()} shipments`}</title>
            </rect>
            <text x={x + bw / 2} y={padT + innerH - h - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text-1)">
              {r.shipments.toLocaleString()}
            </text>
            <text x={x + bw / 2} y={H - 10} textAnchor="middle" fontSize="11" fontWeight={isCur ? 700 : 400} fill={isCur ? 'var(--text-1)' : 'var(--text-3)'}>
              {monthLabel(r.month)}
            </text>
          </g>
        );
      })}
      {showLimit && (
        <g>
          <line x1={padL} x2={W - padR} y1={y(limit)} y2={y(limit)} stroke="var(--error-text)" strokeWidth="1.5" strokeDasharray="5 4" />
          <text x={W - padR} y={y(limit) - 4} textAnchor="end" fontSize="10" fontWeight="600" fill="var(--error-text)">
            Plan limit {limit.toLocaleString()}
          </text>
        </g>
      )}
    </svg>
  );
}

function Skeleton() {
  const box = (h: number): React.CSSProperties => ({ height: h, borderRadius: 10, background: 'var(--surface-subtle)', border: '1px solid var(--border)' });
  return (
    <div aria-busy="true" aria-label="Loading usage" style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16 }} className="animate-pulse">
      <div style={box(40)} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <div style={box(104)} /><div style={box(104)} /><div style={box(104)} />
      </div>
      <div style={box(260)} />
    </div>
  );
}

export default function UsageTab({ tenant }: { tenant: TenantInfo }) {
  const [data, setData] = useState<TenantUsageHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      setData(await superadminApi.getTenantUsage(tenant.id, 6));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not load usage.');
    } finally { setLoading(false); }
  }, [tenant.id]);

  useEffect(() => { load(); }, [load]);

  const refreshBtn = (
    <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading} aria-label="Refresh usage">
      <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
    </button>
  );

  if (loading && !data) return <Skeleton />;
  if (error && !data) {
    return <ErrorState title="Could not load usage" message={`${error} Usage for ${tenant.company_name} was not retrieved.`} onRetry={load} />;
  }
  if (!data) return null;

  const rows = [...data.history].sort((a, b) => a.month.localeCompare(b.month));
  const cur = data.current;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 16, width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-1)' }}>
            {data.plan_name ? `${data.plan_name} plan` : 'No plan assigned'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
            Usage for {monthLabel(data.month, true)}{!data.plan_name && ' · limits shown as unlimited'}
          </div>
        </div>
        {refreshBtn}
      </div>

      {error && (
        <div role="alert" style={{ padding: '10px 12px', borderRadius: 8, fontSize: 12, background: 'var(--error-bg)', color: 'var(--error-text)', border: '1px solid var(--error-border)' }}>
          Refresh failed: {error} Showing the last loaded figures.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <QuotaCard icon={Package} title="Shipments this month" used={cur.shipments} limit={data.limits.shipments} />
        <QuotaCard icon={Users} title="Customers" used={cur.customers} limit={data.limits.customers} />
        <QuotaCard icon={UserCog} title="Staff users" used={cur.users} limit={data.limits.users} />
      </div>

      <div className="panel" style={{ padding: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
        <BarChart3 size={18} style={{ color: 'var(--text-3)' }} aria-hidden />
        <div>
          <div style={{ fontSize: 12, color: 'var(--text-3)', fontWeight: 600 }}>Shipments all-time</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)' }}>{data.shipments_total.toLocaleString()}</div>
        </div>
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)', marginBottom: 8 }}>Shipments, last {rows.length || 6} months</div>
        {rows.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-3)', padding: '24px 0', textAlign: 'center' }}>
            No monthly history yet — usage appears here once this tenant has activity.
          </div>
        ) : (
          <>
            <HistoryChart rows={rows} limit={data.limits.shipments} current={data.month} />
            <div className="table-container" style={{ marginTop: 12 }}>
              <table className="data-table">
                <thead><tr><th>Month</th><th style={{ textAlign: 'right' }}>Shipments</th><th style={{ textAlign: 'right' }}>Customers</th><th style={{ textAlign: 'right' }}>Users</th></tr></thead>
                <tbody>
                  {[...rows].reverse().map(r => (
                    <tr key={r.month} style={r.month === data.month ? { fontWeight: 700 } : undefined}>
                      <td>{monthLabel(r.month, true)}{r.month === data.month && <span className="badge badge-info" style={{ marginLeft: 8 }}>Current</span>}</td>
                      <td style={{ textAlign: 'right' }}>{r.shipments.toLocaleString()}</td>
                      <td style={{ textAlign: 'right' }}>{r.customers.toLocaleString()}</td>
                      <td style={{ textAlign: 'right' }}>{r.users.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
