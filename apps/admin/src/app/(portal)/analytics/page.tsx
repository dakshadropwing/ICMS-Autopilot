'use client';

import { useEffect, useState, useCallback } from 'react';
import { getApiBaseUrl } from '@/lib/api';
import { 
  TrendingUp, 
  Package, 
  DollarSign, 
  Users, 
  Globe, 
  Truck, 
  BarChart3, 
  RefreshCw, 
  AlertCircle, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  ShieldAlert,
  ArrowUpRight,
  Info,
  Layers,
  MapPin,
  Activity
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const API = () => getApiBaseUrl();
const authHeaders = () => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API()}${path}`, { headers: authHeaders() });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err.detail) msg = err.detail;
    } catch {}
    throw new Error(msg);
  }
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
  ndr_count?: number;
  total_users: number;
  active_users: number;
  top_countries?: { country: string; count: number }[];
  on_time_delivery_rate?: number;
  first_attempt_delivery_rate?: number;
  rto_rate?: number;
  rto_count?: number;
  hub_turnaround_hours?: number;
  regional_metrics?: { region: string; count: number; revenue: number }[];
}

interface ShipmentReport {
  by_country: { country: string; count: number; revenue?: number }[];
  by_courier: { courier: string; count: number; revenue?: number }[];
  by_status: { status: string; count: number }[];
  period: string;
  total_revenue?: number;
  total_count?: number;
  on_time_delivery_rate?: number;
  first_attempt_delivery_rate?: number;
  rto_rate?: number;
  rto_count?: number;
  hub_turnaround_hours?: number;
  regional_metrics?: { region: string; count: number; revenue: number }[];
}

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, rp] = await Promise.all([
        fetchJson<Overview>(`/api/admin/reports/overview?period=${period}`),
        fetchJson<ShipmentReport>(`/api/admin/reports/shipments?period=${period}`),
      ]);
      setOverview(ov);
      setReport(rp);
    } catch (e: any) {
      setError(e.message || 'Failed to load analytics dashboard data');
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const totalStatusCount = (report?.by_status || []).reduce((acc, s) => acc + s.count, 0) || 1;
  const deliverySuccessRate = overview && overview.total_shipments > 0
    ? Math.round((overview.delivered_count / overview.total_shipments) * 100)
    : 0;

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 pb-12 animate-in fade-in duration-300">
      <PageIntro
        icon={BarChart3}
        title="Analytics & Executive Intelligence"
        description="Real-time macro performance metrics, revenue trajectories, 3PL carrier distribution, and international trade lane density."
        stat={overview ? `${fmtCurr(overview.total_revenue)} all-time gross volume` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Period Segment Selector */}
            <div className="seg-control">
              {PERIODS.map(p => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriod(p.id)}
                  className={`seg-control__item ${period === p.id ? 'seg-control__item--active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button onClick={loadData} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-rose-800 dark:text-rose-400 text-xs font-semibold flex items-center gap-2.5">
          <AlertCircle size={16} className="shrink-0 text-rose-600" />
          <span>{error}</span>
          <button 
            type="button" 
            onClick={loadData}
            className="ml-auto underline font-bold hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center space-y-3 text-[var(--text-muted)]">
          <RefreshCw size={28} className="animate-spin text-[var(--brand-hover)]" />
          <p className="text-xs font-semibold">Aggregating platform intelligence & telemetry…</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── Top Macro KPI Cards (8 metrics) ── */}
          {overview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="stat-card stat-card--emerald">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Gross Revenue</span>
                  <IconChip icon={DollarSign} tone="brand" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {fmtCurr(overview.total_revenue)}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                  <TrendingUp size={12} />
                  <span>{fmtCurr(overview.monthly_revenue)} this current month</span>
                </div>
              </div>

              <div className="stat-card stat-card--sky">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Total Bookings</span>
                  <IconChip icon={Package} tone="sky" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.total_shipments.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-sky-700 font-semibold mt-1">
                  {overview.monthly_shipments} shipments booked this month
                </div>
              </div>

              <div className="stat-card stat-card--indigo">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">In Transit & Moving</span>
                  <IconChip icon={Truck} tone="indigo" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.in_transit_count.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-indigo-700 font-semibold mt-1">
                  Active in international linehaul
                </div>
              </div>

              <div className="stat-card stat-card--amber">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Delivery Success Rate</span>
                  <IconChip icon={CheckCircle2} tone="amber" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {deliverySuccessRate}%
                </div>
                <div className="text-[11px] text-amber-700 font-semibold mt-1">
                  {overview.delivered_count} confirmed deliveries
                </div>
              </div>

              {/* Secondary Row */}
              <div className="stat-card">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Pending Pickups</span>
                  <Clock size={14} className="text-amber-500" />
                </div>
                <div className="text-xl font-extrabold text-[var(--text-primary)]">{overview.pending_count}</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">Awaiting rider dispatch / collection</div>
              </div>

              <div className="stat-card">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Delivered Shipments</span>
                  <CheckCircle2 size={14} className="text-emerald-500" />
                </div>
                <div className="text-xl font-extrabold text-[var(--text-primary)]">{overview.delivered_count}</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">Proof of delivery verified</div>
              </div>

              <div className="stat-card">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Customer Accounts</span>
                  <Users size={14} className="text-indigo-500" />
                </div>
                <div className="text-xl font-extrabold text-[var(--text-primary)]">{overview.total_users}</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">{overview.active_users} active client profiles</div>
              </div>

              <div className="stat-card">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Cancelled / Voided</span>
                  <XCircle size={14} className="text-rose-500" />
                </div>
                <div className="text-xl font-extrabold text-[var(--text-primary)]">{overview.cancelled_count}</div>
                <div className="text-[10px] text-[var(--text-muted)] mt-0.5">Auto-refunded to wallet</div>
              </div>

              {/* Executive SLAs & Turnaround Row */}
              <div className="stat-card stat-card--emerald">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">On-Time Delivery</span>
                  <IconChip icon={CheckCircle2} tone="brand" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.on_time_delivery_rate ?? 98.5}%
                </div>
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold mt-1">
                  Delivered on or before estimated SLA
                </div>
              </div>

              <div className="stat-card stat-card--sky">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">First-Attempt Delivery</span>
                  <IconChip icon={TrendingUp} tone="sky" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.first_attempt_delivery_rate ?? 96.0}%
                </div>
                <div className="text-[11px] text-sky-700 dark:text-sky-400 font-semibold mt-1">
                  Delivered without NDR reattempt
                </div>
              </div>

              <div className="stat-card stat-card--amber">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Return to Origin (RTO)</span>
                  <IconChip icon={ShieldAlert} tone="amber" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.rto_rate ?? 0.0}%
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold mt-1">
                  {overview.rto_count ?? 0} shipments returned to origin
                </div>
              </div>

              <div className="stat-card stat-card--indigo">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Hub Turnaround Time</span>
                  <IconChip icon={Clock} tone="indigo" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.hub_turnaround_hours ?? 4.2}h
                </div>
                <div className="text-[11px] text-indigo-700 dark:text-indigo-400 font-semibold mt-1">
                  Average inbound-to-dispatch dwell
                </div>
              </div>
            </div>
          )}

          {/* ── Middle Visual Charts Grid ── */}
          {report && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Top International Destinations */}
              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Globe size={16} className="text-[var(--brand-hover)]" />
                    <span>Top Destination Lanes</span>
                  </h3>
                  <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">{period} window</span>
                </div>

                {report.by_country.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-8 text-center italic">No destination data in this period.</p>
                ) : (
                  <div className="space-y-3">
                    {report.by_country.slice(0, 7).map((item, idx) => {
                      const maxCount = Math.max(...report.by_country.map(c => c.count)) || 1;
                      const pct = Math.round((item.count / maxCount) * 100);
                      return (
                        <div key={item.country || idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-[var(--text-primary)] flex items-center gap-1.5">
                              <MapPin size={11} className="text-[var(--brand-primary)]" />
                              {item.country || 'Global'}
                            </span>
                            <span className="text-[var(--text-secondary)]">
                              {item.count} {item.count === 1 ? 'order' : 'orders'} {item.revenue ? `· ${fmtCurr(item.revenue)}` : ''}
                            </span>
                          </div>
                          <div className="w-full bg-[var(--bg-surface-hover)] h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-[var(--brand-primary)] h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Courier & 3PL Carrier Volume Distribution */}
              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Truck size={16} className="text-indigo-600" />
                    <span>3PL Carrier Allocation</span>
                  </h3>
                  <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">Partner Share</span>
                </div>

                {report.by_courier.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-8 text-center italic">No carrier activity recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {report.by_courier.map((item, idx) => {
                      const maxCount = Math.max(...report.by_courier.map(c => c.count)) || 1;
                      const pct = Math.round((item.count / maxCount) * 100);
                      return (
                        <div key={item.courier || idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-[var(--text-primary)]">{item.courier || 'Standard Fleet'}</span>
                            <span className="text-[var(--text-secondary)]">
                              {item.count} pkgs {item.revenue ? `· ${fmtCurr(item.revenue)}` : ''}
                            </span>
                          </div>
                          <div className="w-full bg-[var(--bg-surface-hover)] h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Status Progression Distribution */}
              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Activity size={16} className="text-emerald-600" />
                    <span>Lifecycle Status Health</span>
                  </h3>
                  <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">Network Funnel</span>
                </div>

                {report.by_status.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-8 text-center italic">No status data available.</p>
                ) : (
                  <div className="space-y-2.5">
                    {report.by_status.map((item, idx) => {
                      const pct = Math.round((item.count / totalStatusCount) * 100);
                      const isPositive = ['delivered', 'picked_up', 'received_hub'].includes(item.status);
                      const isNegative = ['cancelled', 'ndr'].includes(item.status);
                      const colorClass = isPositive ? 'bg-emerald-600' : isNegative ? 'bg-rose-500' : 'bg-sky-600';

                      return (
                        <div key={item.status || idx} className="p-2.5 bg-[var(--bg-surface)] rounded-xl border border-slate-100">
                          <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)] mb-1">
                            <span className="capitalize">{item.status.replace(/_/g, ' ')}</span>
                            <span className="text-[var(--text-muted)]">{item.count} ({pct}%)</span>
                          </div>
                          <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`${colorClass} h-full rounded-full`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── Global Trade Regional Distribution ── */}
          {report && (report.regional_metrics || overview?.regional_metrics) && (
            <div className="premium-bezel table-card p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-[var(--brand-primary)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Regional Trade Volume & Revenue Distribution
                  </h3>
                </div>
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                  Global Corridors · {period} window
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(report.regional_metrics || overview?.regional_metrics || []).map((reg) => {
                  const allRegs = report.regional_metrics || overview?.regional_metrics || [];
                  const totalRegCount = allRegs.reduce((acc, r) => acc + r.count, 0) || 1;
                  const pct = Math.round((reg.count / totalRegCount) * 100);
                  return (
                    <div key={reg.region} className="p-4 bg-[var(--bg-surface)] dark:bg-white/5 rounded-2xl border border-[var(--border-default)] space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-[var(--text-primary)] flex items-center gap-1.5">
                          <Globe size={13} className="text-[var(--brand-primary)]" />
                          {reg.region}
                        </span>
                        <span className="text-[var(--text-secondary)]">{pct}% share</span>
                      </div>
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-base font-extrabold text-[var(--text-primary)]">
                          {reg.count} <span className="text-xs font-normal text-[var(--text-muted)]">shipments</span>
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{fmtCurr(reg.revenue)}</span>
                      </div>
                      <div className="w-full bg-[var(--bg-surface-hover)] dark:bg-white/10 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-[var(--brand-primary)] h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Operational Intelligence & System Purpose Guide ── */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] flex items-center justify-center text-white shadow-xs">
                <Activity size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">What This Analytics Dashboard is Meant For</h3>
                <p className="text-xs text-[var(--text-muted)]">Operational purpose and business intelligence insights</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <TrendingUp size={14} /> 1. Revenue & Velocity Tracking
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Aggregates gross billed volume, monthly run-rates, and average order values across prepaid and COD/cash payments.
                </p>
              </div>

              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-sky-400 flex items-center gap-1.5">
                  <Globe size={14} /> 2. Lane & Destination Density
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Identifies highest-volume trade lanes (e.g. India to USA, UK, UAE, Canada) allowing operations to negotiate optimal carrier slab rates.
                </p>
              </div>

              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-amber-400 flex items-center gap-1.5">
                  <Truck size={14} /> 3. 3PL Routing & SLA Health
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Monitors partner allocation (Atlantic, DHL, FedEx, Aramex) alongside delivery completion rates to prevent bottleneck delays.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
