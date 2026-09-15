'use client';

import { useEffect, useState } from 'react';
import { getApiBaseUrl } from '@/lib/api';
import { Loader2, TrendingUp, Package, DollarSign, Users, Globe, Truck } from 'lucide-react';

const API = () => getApiBaseUrl();
const authHeaders = () => ({
  Authorization: `Bearer ${typeof window !== 'undefined' ? localStorage.getItem('icms_token') || '' : ''}`,
});

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API()}${path}`, { headers: authHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ── Types ──────────────────────────────────────────────────────────────────

interface Overview {
  total_shipments: number;
  monthly_shipments: number;
  total_revenue: number;
  monthly_revenue: number;
  pending_count: number;
  in_transit_count: number;
  delivered_count: number;
  cancelled_count: number;
  ndr_count: number;
  total_users: number;
  active_users: number;
  top_countries: { country: string; count: number }[];
}

interface ShipmentReport {
  by_country: { country: string; count: number }[];
  by_courier: { courier: string; count: number }[];
  by_status: { status: string; count: number }[];
  period: string;
}

// ── Sub-components ─────────────────────────────────────────────────────────

function KPICard({
  label, value, sub, icon: Icon, accent,
}: { label: string; value: string | number; sub?: string; icon: typeof Package; accent?: string }) {
  return (
    <div className="panel" style={{ padding: '18px 20px', display: 'flex', alignItems: 'flex-start', gap: 14 }}>
      <div style={{
        width: 38, height: 38, borderRadius: 10, flexShrink: 0,
        background: accent ? `${accent}18` : 'var(--surface-subtle)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={18} style={{ color: accent || 'var(--text-3)' }} />
      </div>
      <div>
        <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)', lineHeight: 1.1 }}>{value}</div>
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>{label}</div>
        {sub && <div style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 2 }}>{sub}</div>}
      </div>
    </div>
  );
}

function BarChart({ data, labelKey, valueKey, color }: {
  data: Record<string, any>[];
  labelKey: string;
  valueKey: string;
  color?: string;
}) {
  if (!data.length) return <div style={{ color: 'var(--text-3)', fontSize: 12, padding: 16 }}>No data</div>;
  const max = Math.max(...data.map(d => d[valueKey]));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {data.slice(0, 8).map((row, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 100, fontSize: 12, color: 'var(--text-2)', textAlign: 'right',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 0 }}>
            {row[labelKey]}
          </div>
          <div style={{ flex: 1, height: 18, background: 'var(--surface-subtle)', borderRadius: 4, overflow: 'hidden' }}>
            <div style={{
              width: `${Math.round((row[valueKey] / max) * 100)}%`, height: '100%',
              background: color || 'var(--brand-primary, #1a56db)', borderRadius: 4,
              transition: 'width 0.4s ease',
            }} />
          </div>
          <div style={{ width: 40, fontSize: 12, fontWeight: 600, color: 'var(--text-1)', flexShrink: 0 }}>
            {row[valueKey]}
          </div>
        </div>
      ))}
    </div>
  );
}

function StatusDonut({ data }: { data: { status: string; count: number }[] }) {
  const STATUS_COLOR: Record<string, string> = {
    delivered: '#16a34a',
    in_transit: '#2563eb',
    picked_up: '#7c3aed',
    out_for_delivery: '#0891b2',
    pending: '#d97706',
    booked: '#ea580c',
    cancelled: '#dc2626',
    returned: '#9ca3af',
  };
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {data.map((d, i) => {
        const pct = Math.round((d.count / total) * 100);
        const color = STATUS_COLOR[d.status] || '#6b7280';
        return (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0 }} />
            <div style={{ width: 130, fontSize: 12, color: 'var(--text-2)', textTransform: 'capitalize' }}>
              {d.status.replace(/_/g, ' ')}
            </div>
            <div style={{ flex: 1, height: 14, background: 'var(--surface-subtle)', borderRadius: 3, overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3 }} />
            </div>
            <div style={{ width: 50, fontSize: 12, color: 'var(--text-1)', fontWeight: 600, flexShrink: 0 }}>
              {d.count} <span style={{ color: 'var(--text-4)', fontWeight: 400 }}>({pct}%)</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

const PERIODS = [
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
  { id: 'all', label: 'All time' },
];

export default function AnalyticsPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [report, setReport] = useState<ShipmentReport | null>(null);
  const [period, setPeriod] = useState('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    setError('');
    Promise.all([
      fetchJson<Overview>('/api/reports/overview'),
      fetchJson<ShipmentReport>(`/api/reports/shipments?period=${period}`),
    ])
      .then(([ov, rp]) => { setOverview(ov); setReport(rp); })
      .catch(e => setError(e.message || 'Failed to load analytics'))
      .finally(() => setLoading(false));
  }, [period]);

  const fmt = (n: number) =>
    n >= 1_00_000 ? `₹${(n / 1_00_000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1)}K` : `₹${n.toFixed(0)}`;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--text-1)', marginBottom: 4 }}>Analytics</h1>
          <p style={{ fontSize: 13, color: 'var(--text-3)' }}>Shipment performance and revenue overview</p>
        </div>
        <div style={{ display: 'flex', gap: 4, background: 'var(--surface-subtle)', borderRadius: 8, padding: 3, border: '1px solid var(--border)' }}>
          {PERIODS.map(p => (
            <button key={p.id} onClick={() => setPeriod(p.id)} style={{
              padding: '5px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer',
              background: period === p.id ? 'var(--surface)' : 'transparent',
              color: period === p.id ? 'var(--text-1)' : 'var(--text-3)',
              boxShadow: period === p.id ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              transition: 'all 0.15s',
            }}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 60 }}>
          <Loader2 size={24} className="animate-spin" style={{ color: 'var(--text-3)' }} />
        </div>
      )}

      {error && (
        <div className="alert alert-error">{error}</div>
      )}

      {!loading && overview && (
        <>
          {/* KPI grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 14, marginBottom: 24 }}>
            <KPICard label="Total Shipments" value={overview.total_shipments.toLocaleString()}
              sub={`${overview.monthly_shipments} this month`} icon={Package} accent="#2563eb" />
            <KPICard label="Total Revenue" value={fmt(overview.total_revenue)}
              sub={`${fmt(overview.monthly_revenue)} this month`} icon={DollarSign} accent="#16a34a" />
            <KPICard label="Delivered" value={overview.delivered_count.toLocaleString()}
              icon={TrendingUp} accent="#16a34a" />
            <KPICard label="In Transit" value={overview.in_transit_count.toLocaleString()}
              icon={Truck} accent="#2563eb" />
            <KPICard label="Pending" value={overview.pending_count.toLocaleString()}
              icon={Package} accent="#d97706" />
            <KPICard label="NDR" value={overview.ndr_count.toLocaleString()}
              sub="Non-Delivery Reports" icon={Package} accent="#dc2626" />
            <KPICard label="Total Users" value={overview.total_users.toLocaleString()}
              sub={`${overview.active_users} active`} icon={Users} accent="#7c3aed" />
            <KPICard label="Cancelled" value={overview.cancelled_count.toLocaleString()}
              icon={Package} accent="#6b7280" />
          </div>

          {/* Charts row */}
          {report && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 16 }}>
              <div className="panel" style={{ padding: '18px 20px' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)', marginBottom: 14,
                  display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Globe size={14} /> Top Destinations
                </div>
                <BarChart data={report.by_country} labelKey="country" valueKey="count" color="#2563eb" />
              </div>

              <div className="panel" style={{ padding: '18px 20px' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)', marginBottom: 14,
                  display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Truck size={14} /> By Courier
                </div>
                <BarChart data={report.by_courier} labelKey="courier" valueKey="count" color="#7c3aed" />
              </div>

              <div className="panel" style={{ padding: '18px 20px' }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-1)', marginBottom: 14,
                  display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Package size={14} /> Status Breakdown
                </div>
                <StatusDonut data={report.by_status} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
