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
  Sparkles,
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
}

interface ShipmentReport {
  by_country: { country: string; count: number; revenue?: number }[];
  by_courier: { courier: string; count: number; revenue?: number }[];
  by_status: { status: string; count: number }[];
  period: string;
  total_revenue?: number;
  total_count?: number;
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
        fetchJson<Overview>('/api/admin/reports/overview'),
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
    <div className="max-w-[1440px] mx-auto flex flex-col gap-6 pb-12 animate-in fade-in duration-300">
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
        <div className="p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-rose-800 dark:text-rose-300 text-xs font-semibold flex items-center gap-2.5">
          <AlertCircle size={16} className="shrink-0 text-rose-600 dark:text-rose-400" />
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
        <div className="py-24 flex flex-col items-center justify-center space-y-3 text-slate-400 dark:text-slate-500">
          <RefreshCw size={28} className="animate-spin text-[var(--brand-hover)]" />
          <p className="text-xs font-semibold">Aggregating platform intelligence & telemetry…</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── Top Macro KPI Cards (8 metrics) ── */}
          {overview && (
            <div className="@container flex flex-col gap-3">
              <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-indigo-800 to-indigo-700">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Gross Revenue</span>
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                        <DollarSign size={16} aria-hidden="true" />
                      </span>
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                      {fmtCurr(overview.total_revenue)}
                    </span>
                    <span className="mt-2 flex items-center gap-1 text-xs font-medium text-white/80">
                      <TrendingUp size={12} aria-hidden="true" />
                      {fmtCurr(overview.monthly_revenue)} this month
                    </span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Bookings</span>
                      <IconChip icon={Package} tone="sky" />
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {overview.total_shipments.toLocaleString('en-IN')}
                    </span>
                    <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                      {overview.monthly_shipments} booked this month
                    </span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-violet-50 dark:bg-violet-500/10">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">In Transit & Moving</span>
                      <IconChip icon={Truck} tone="violet" />
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {overview.in_transit_count.toLocaleString('en-IN')}
                    </span>
                    <span className="mt-2 text-xs font-medium text-violet-700 dark:text-violet-300">
                      Active in international linehaul
                    </span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-amber-50 dark:bg-amber-500/10">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Delivery Success Rate</span>
                      <IconChip icon={CheckCircle2} tone="amber" />
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {deliverySuccessRate}%
                    </span>
                    <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                      {overview.delivered_count} confirmed deliveries
                    </span>
                  </div>
                </li>
              </ul>

              {/* Secondary Row */}
              <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Pending Pickups</span>
                      <IconChip icon={Clock} tone="amber" size="md" />
                    </span>
                    <span className="mt-1.5 text-xl font-bold leading-none tabular-nums text-[var(--text-primary)]">{overview.pending_count}</span>
                    <span className="mt-1.5 text-[11px] text-[var(--text-muted)]">Awaiting rider dispatch / collection</span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Delivered Shipments</span>
                      <IconChip icon={CheckCircle2} tone="brand" size="md" />
                    </span>
                    <span className="mt-1.5 text-xl font-bold leading-none tabular-nums text-[var(--text-primary)]">{overview.delivered_count}</span>
                    <span className="mt-1.5 text-[11px] text-[var(--text-muted)]">Proof of delivery verified</span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Customer Accounts</span>
                      <IconChip icon={Users} tone="indigo" size="md" />
                    </span>
                    <span className="mt-1.5 text-xl font-bold leading-none tabular-nums text-[var(--text-primary)]">{overview.total_users}</span>
                    <span className="mt-1.5 text-[11px] text-[var(--text-muted)]">{overview.active_users} active client profiles</span>
                  </div>
                </li>
                <li className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Cancelled / Voided</span>
                      <IconChip icon={XCircle} tone="rose" size="md" />
                    </span>
                    <span className="mt-1.5 text-xl font-bold leading-none tabular-nums text-[var(--text-primary)]">{overview.cancelled_count}</span>
                    <span className="mt-1.5 text-[11px] text-[var(--text-muted)]">Auto-refunded to wallet</span>
                  </div>
                </li>
              </ul>
            </div>
          )}

          {/* ── Middle Visual Charts Grid ── */}
          {report && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Top International Destinations */}
              <div className="table-card">
                <header className="flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4 bg-sky-50 dark:bg-sky-500/10 border-sky-100/15 dark:border-sky-400/30">
                  <div className="flex items-center gap-2.5">
                    <IconChip icon={Globe} tone="sky" />
                    <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Top Destination Lanes</h3>
                  </div>
                  <span className="text-[10px] font-bold text-sky-700 dark:text-sky-300 uppercase tracking-wider">{period} window</span>
                </header>
                <div className="p-6 space-y-4">

                {report.by_country.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-8 text-center italic">No destination data in this period.</p>
                ) : (
                  <div className="space-y-3">
                    {report.by_country.slice(0, 7).map((item, idx) => {
                      const maxCount = Math.max(...report.by_country.map(c => c.count)) || 1;
                      const pct = Math.round((item.count / maxCount) * 100);
                      return (
                        <div key={item.country || idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-800 dark:text-white flex items-center gap-1.5">
                              <MapPin size={11} className="text-[var(--brand-primary)]" />
                              {item.country || 'Global'}
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {item.count} {item.count === 1 ? 'order' : 'orders'} {item.revenue ? `· ${fmtCurr(item.revenue)}` : ''}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-white/5 h-2 rounded-full overflow-hidden">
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
              </div>

              {/* Courier & 3PL Carrier Volume Distribution */}
              <div className="table-card">
                <header className="flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4 bg-indigo-50 dark:bg-indigo-500/10 border-indigo-100/15 dark:border-indigo-400/30">
                  <div className="flex items-center gap-2.5">
                    <IconChip icon={Truck} tone="indigo" />
                    <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">3PL Carrier Allocation</h3>
                  </div>
                  <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">Partner Share</span>
                </header>
                <div className="p-6 space-y-4">

                {report.by_courier.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-8 text-center italic">No carrier activity recorded.</p>
                ) : (
                  <div className="space-y-3">
                    {report.by_courier.map((item, idx) => {
                      const maxCount = Math.max(...report.by_courier.map(c => c.count)) || 1;
                      const pct = Math.round((item.count / maxCount) * 100);
                      return (
                        <div key={item.courier || idx} className="space-y-1">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-slate-800 dark:text-white">{item.courier || 'Standard Fleet'}</span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {item.count} pkgs {item.revenue ? `· ${fmtCurr(item.revenue)}` : ''}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 dark:bg-white/5 h-2 rounded-full overflow-hidden">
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
              </div>

              {/* Status Progression Distribution */}
              <div className="table-card">
                <header className="flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20">
                  <div className="flex items-center gap-2.5">
                    <IconChip icon={Activity} tone="brand" />
                    <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Lifecycle Status Health</h3>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">Network Funnel</span>
                </header>
                <div className="p-6 space-y-4">

                {report.by_status.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 py-8 text-center italic">No status data available.</p>
                ) : (
                  <div className="space-y-2.5">
                    {report.by_status.map((item, idx) => {
                      const pct = Math.round((item.count / totalStatusCount) * 100);
                      const isPositive = ['delivered', 'picked_up', 'received_hub'].includes(item.status);
                      const isNegative = ['cancelled', 'ndr'].includes(item.status);
                      const colorClass = isPositive ? 'bg-emerald-600' : isNegative ? 'bg-rose-500' : 'bg-sky-600';

                      return (
                        <div key={item.status || idx} className="p-2.5 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/10">
                          <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-white mb-1">
                            <span className="capitalize">{item.status.replace(/_/g, ' ')}</span>
                            <span className="text-slate-500 dark:text-slate-400">{item.count} ({pct}%)</span>
                          </div>
                          <div className="w-full bg-slate-200 dark:bg-white/10 h-1.5 rounded-full overflow-hidden">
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
            </div>
          )}

          {/* ── Operational Intelligence & System Purpose Guide ── */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] flex items-center justify-center text-white shadow-xs">
                <Sparkles size={20} />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">What This Analytics Dashboard is Meant For</h3>
                <p className="text-xs text-slate-400 dark:text-slate-500">Operational purpose and business intelligence insights</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                  <TrendingUp size={14} /> 1. Revenue & Velocity Tracking
                </div>
                <p className="text-slate-300 dark:text-slate-400 leading-relaxed">
                  Aggregates gross billed volume, monthly run-rates, and average order values across prepaid and COD/cash payments.
                </p>
              </div>

              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-sky-400 flex items-center gap-1.5">
                  <Globe size={14} /> 2. Lane & Destination Density
                </div>
                <p className="text-slate-300 dark:text-slate-400 leading-relaxed">
                  Identifies highest-volume trade lanes (e.g. India to USA, UK, UAE, Canada) allowing operations to negotiate optimal carrier slab rates.
                </p>
              </div>

              <div className="p-4 bg-slate-800/60 rounded-2xl border border-slate-700/50 space-y-1.5">
                <div className="font-bold text-amber-400 flex items-center gap-1.5">
                  <Truck size={14} /> 3. 3PL Routing & SLA Health
                </div>
                <p className="text-slate-300 dark:text-slate-400 leading-relaxed">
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
