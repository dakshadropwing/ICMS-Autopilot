'use client';

import { useEffect, useState, useCallback } from 'react';
import {
  crmApi,
  getApiBaseUrl,
  type CrmStaffMember,
  type CRMCustomerRow,
  type SalesCrmAnalyticsSummary,
} from '@/lib/api';
import SectionCrmAIAssistant from '@/components/sales-crm/SectionCrmAIAssistant';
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
  Filter,
  Layers,
  MapPin,
  Activity,
  FileText,
  Percent,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const API = () => getApiBaseUrl();
const authHeaders = () => ({ 'Content-Type': 'application/json' });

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
  const [crmSummary, setCrmSummary] = useState<SalesCrmAnalyticsSummary | null>(null);
  const [staffList, setStaffList] = useState<CrmStaffMember[]>([]);
  const [customerList, setCustomerList] = useState<CRMCustomerRow[]>([]);

  const [period, setPeriod] = useState('30d');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [customerId, setCustomerId] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const filters = {
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        employee_id: employeeId ? Number(employeeId) : undefined,
        service: serviceFilter || undefined,
        customer_id: customerId ? Number(customerId) : undefined,
      };
      const [ov, rp, crmAnalytics, staff, custs] = await Promise.all([
        fetchJson<Overview>(`/api/admin/reports/overview?period=${period}`),
        fetchJson<ShipmentReport>(`/api/admin/reports/shipments?period=${period}`),
        crmApi.getAnalyticsSummary(period, filters).catch(() => null),
        crmApi.listStaff?.().catch(() => []),
        crmApi.listCustomers?.({ limit: 100 }).catch(() => []),
      ]);
      setOverview(ov);
      setReport(rp);
      setCrmSummary(crmAnalytics && typeof crmAnalytics.total_leads === 'number' ? crmAnalytics : null);
      setStaffList(Array.isArray(staff) ? staff : []);
      setCustomerList(Array.isArray(custs) ? (custs as CRMCustomerRow[]) : []);
    } catch (e: any) {
      setError(e.message || 'Failed to load analytics dashboard data');
    } finally {
      setLoading(false);
    }
  }, [period, fromDate, toDate, employeeId, serviceFilter, customerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fmtCurr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  const totalStatusCount = (report?.by_status || []).reduce((acc, s) => acc + s.count, 0) || 1;
  const deliverySuccessRate = overview && overview.total_shipments > 0
    ? Math.round((overview.delivered_count / overview.total_shipments) * 100)
    : 0;

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 pb-12 animate-in fade-in duration-300">
      <PageIntro
        icon={BarChart3}
        title="Analytics & Executive Intelligence"
        description="Sales & CRM conversion funnel, quotation & margin governance, customer contribution, and 3PL operational performance."
        stat={overview ? `${fmtCurr(overview.total_revenue)} realised gross volume` : undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="seg-control">
              {PERIODS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPeriod(p.id);
                    setFromDate('');
                    setToDate('');
                  }}
                  className={`seg-control__item ${period === p.id ? 'seg-control__item--active' : ''}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <button type="button" onClick={loadData} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      {/* Interactive Filter Strip (Date, Employee, Service, Customer) */}
      <div
        data-testid="analytics-filter-bar"
        className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-3.5 flex flex-wrap items-center gap-2.5 text-xs"
      >
        <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-secondary)] mr-1">
          <Filter size={13} className="text-[var(--brand-primary)]" /> Filters
        </span>
        <input
          type="date"
          aria-label="From Date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        />
        <input
          type="date"
          aria-label="To Date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        />
        <select
          aria-label="Filter by Employee"
          value={employeeId}
          onChange={(e) => setEmployeeId(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        >
          <option value="">All Employees</option>
          {staffList.map((s) => (
            <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>
          ))}
        </select>
        <input
          type="text"
          aria-label="Filter by Service"
          value={serviceFilter}
          onChange={(e) => setServiceFilter(e.target.value)}
          placeholder="Service / Carrier (e.g. DHL, Express)..."
          className="w-52 px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        />
        <select
          aria-label="Filter by Customer"
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-primary)] max-w-[14rem]"
        >
          <option value="">All Customers</option>
          {customerList.map((c) => (
            <option key={c.id} value={c.id}>{c.company_name || c.full_name || c.email}</option>
          ))}
        </select>
        {(fromDate || toDate || employeeId || serviceFilter || customerId) && (
          <button
            type="button"
            onClick={() => {
              setFromDate('');
              setToDate('');
              setEmployeeId('');
              setServiceFilter('');
              setCustomerId('');
            }}
            className="text-xs font-semibold text-[var(--brand-primary)] hover:underline ml-auto cursor-pointer"
          >
            Reset Filters
          </button>
        )}
      </div>

      <SectionCrmAIAssistant
        section="analytics"
        period={period as '7d' | '30d' | '90d' | 'all'}
      />

      {error && (
        <div className="p-4 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-rose-800 dark:text-rose-400 text-xs font-semibold flex items-center gap-2.5">
          <AlertCircle size={16} className="shrink-0 text-rose-600" />
          <span>{error}</span>
          <button type="button" onClick={loadData} className="ml-auto underline font-bold hover:no-underline">
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center space-y-3 text-[var(--text-muted)]">
          <RefreshCw size={28} className="animate-spin text-[var(--brand-hover)]" />
          <p className="text-xs font-semibold">Aggregating platform intelligence &amp; telemetry…</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* ── Top Macro Realised KPI Cards ── */}
          {overview && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="stat-card stat-card--emerald">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Realised Gross Revenue</span>
                  <IconChip icon={DollarSign} tone="brand" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {fmtCurr(overview.total_revenue)}
                </div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                  <TrendingUp size={12} />
                  <span>{fmtCurr(overview.monthly_revenue)} booked this month</span>
                </div>
              </div>

              <div className="stat-card stat-card--sky">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">Total Shipments</span>
                  <IconChip icon={Package} tone="sky" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.total_shipments.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-sky-700 font-semibold mt-1">
                  {overview.monthly_shipments} shipments in period
                </div>
              </div>

              <div className="stat-card stat-card--indigo">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[var(--text-muted)]">In Transit &amp; Moving</span>
                  <IconChip icon={Truck} tone="indigo" />
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                  {overview.in_transit_count.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-indigo-700 font-semibold mt-1">
                  {overview.delivered_count} delivered · {overview.pending_count} pending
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
                  On-time SLA {overview.on_time_delivery_rate ?? 0}% · RTO {overview.rto_rate ?? 0}%
                </div>
              </div>
            </div>
          )}

          {/* ── Sales & CRM Comprehensive Analytics Workspace ── */}
          {crmSummary && (
            <div data-testid="analytics-crm-funnel" className="space-y-6">
              {/* Primary Sales & CRM Area Strip (Estimated Pipeline vs Realised Revenue separated) */}
              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <BarChart3 size={16} className="text-[var(--brand-primary)]" />
                    <span>Sales &amp; CRM Funnel, Quotation &amp; Cost/Margin Intelligence</span>
                  </h3>
                  <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                    {crmSummary.period} window · Estimated pipeline &amp; quotes separated from realised revenue
                  </span>
                </div>

                {/* 5 Domain Metric Tiles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-1">
                    <span className="text-[var(--text-muted)] font-semibold block">Lead Conversion</span>
                    <strong className="text-lg font-black text-[var(--text-primary)]">{crmSummary.lead_conversion_rate_pct}%</strong>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      {crmSummary.won_leads} won / {crmSummary.total_leads} leads ({crmSummary.new_leads ?? 0} new · {crmSummary.qualified_leads ?? 0} qual)
                    </span>
                    <span className="block text-[11px] text-amber-600 dark:text-amber-400">
                      Avg convert {crmSummary.avg_time_to_conversion_days ?? 0}d · {crmSummary.overdue_followups ?? 0} overdue
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-1">
                    <span className="text-[var(--text-muted)] font-semibold block">Estimated Pipeline</span>
                    <strong className="text-lg font-black text-indigo-600 dark:text-indigo-400">
                      {fmtCurr(crmSummary.estimated_pipeline_value_inr ?? 0)}
                    </strong>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      {crmSummary.open_leads} open leads · avg age {crmSummary.avg_lead_age_days ?? 0}d
                    </span>
                    {crmSummary.period_comparison && (
                      <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                        MoM Leads: {(crmSummary.period_comparison.leads_delta_pct ?? 0) > 0 ? '+' : ''}{crmSummary.period_comparison.leads_delta_pct ?? 0}%
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-1">
                    <span className="text-[var(--text-muted)] font-semibold block">Quotation Acceptance</span>
                    <strong className="text-lg font-black text-[var(--text-primary)]">{crmSummary.quote_win_rate_pct}%</strong>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      {crmSummary.accepted_quotes} acc / {crmSummary.total_quotes} gen ({crmSummary.sent_quotes} sent · {crmSummary.rejected_quotes ?? 0} rej · {crmSummary.pending_quotes ?? 0} pend)
                    </span>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      Avg quote {fmtCurr(crmSummary.avg_quotation_value_inr ?? 0)} · {crmSummary.avg_time_to_generate_quote_hours ?? 0}h gen
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-1">
                    <span className="text-[var(--text-muted)] font-semibold block">Est. Quoted Cost &amp; Margin</span>
                    <strong className="text-lg font-black text-emerald-600 dark:text-emerald-400">{crmSummary.avg_gross_margin_pct}%</strong>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      Est Cost {fmtCurr(crmSummary.total_estimated_quote_cost_inr ?? 0)} vs Quote {fmtCurr(crmSummary.total_quoted_value_inr)}
                    </span>
                    <span className="block text-[11px] text-rose-600 dark:text-rose-400">
                      Est Profit {fmtCurr(crmSummary.estimated_gross_profit_inr ?? 0)} · {crmSummary.margin_approval_flagged_quotes} low · {crmSummary.quotations_requiring_verification ?? 0} unverified
                    </span>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-default)] space-y-1">
                    <span className="text-[var(--text-muted)] font-semibold block">Customers &amp; Realised Sales</span>
                    <strong className="text-lg font-black text-emerald-700 dark:text-emerald-400">
                      {fmtCurr(crmSummary.realised_revenue_inr ?? crmSummary.accepted_quote_value_inr)}
                    </strong>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      {crmSummary.active_customers ?? 0} active / {crmSummary.total_customers ?? 0} cust ({crmSummary.newly_converted_customers ?? 0} new)
                    </span>
                    <span className="block text-[11px] text-[var(--text-subtle)]">
                      Repeat retention {crmSummary.customer_retention_rate_pct ?? 0}% ({crmSummary.repeat_customers_count ?? 0} repeat)
                    </span>
                  </div>
                </div>
              </div>

              {/* Row 1 Visual Charts: Conversion Funnel | Lead Source Performance | Sales Rep Leaderboard */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">Lead Conversion Funnel &amp; Aging</h4>
                    <span className="text-[10px] text-[var(--text-muted)]">Est. Value</span>
                  </div>
                  {(crmSummary.leads_by_stage || []).length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] italic py-6 text-center">No stage data in filter window.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {crmSummary.leads_by_stage.map((s) => {
                        const maxC = Math.max(...crmSummary.leads_by_stage.map((x) => x.count), 1);
                        const w = Math.round((s.count / maxC) * 100);
                        return (
                          <div key={s.stage} className="space-y-1">
                            <div className="flex justify-between font-semibold">
                              <span>{s.stage}</span>
                              <span className="tabular-nums text-[var(--text-secondary)]">
                                {s.count} · {fmtCurr(s.estimated_value_inr ?? 0)} {s.avg_age_days != null ? `(${s.avg_age_days}d)` : ''}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-[var(--bg-surface-hover)] overflow-hidden">
                              <div className="h-full rounded-full bg-[var(--brand-primary)]" style={{ width: `${w}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">Lead Source Conversion</h4>
                    <span className="text-[10px] text-[var(--text-muted)]">Win Rate</span>
                  </div>
                  {(crmSummary.lead_source_performance || []).length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] italic py-6 text-center">No source breakdown available.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {crmSummary.lead_source_performance!.slice(0, 6).map((src) => (
                        <div key={src.source} className="space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>{src.source}</span>
                            <span className="tabular-nums">{src.won}/{src.count} ({src.conversion_rate_pct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bg-surface-hover)] overflow-hidden">
                            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, src.conversion_rate_pct)}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">Employee Conversion Performance</h4>
                    <span className="text-[10px] text-[var(--text-muted)]">Leads → Won</span>
                  </div>
                  {(crmSummary.salesperson_performance || []).length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] italic py-6 text-center">No salesperson activity in window.</p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {crmSummary.salesperson_performance.slice(0, 6).map((sp) => (
                        <div key={sp.salesperson} className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface)]">
                          <div>
                            <div className="font-bold text-[var(--text-primary)]">{sp.salesperson}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">{sp.leads} leads · {sp.won} won ({sp.conversion_rate_pct ?? 0}%)</div>
                          </div>
                          <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{fmtCurr(sp.value)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2 Charts: Quote Value & Acceptance Trends | Gross Margin Distribution & By Service | Customer Business Contribution */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                      <FileText size={13} className="text-[var(--brand-primary)]" /> Quotation Value &amp; Trend
                    </h4>
                    <span className="text-[10px] text-[var(--text-muted)]">Distribution</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    {(crmSummary.quotation_value_distribution || []).map((b) => {
                      const maxCnt = Math.max(...(crmSummary.quotation_value_distribution || []).map((x) => x.count), 1);
                      return (
                        <div key={b.band} className="space-y-1">
                          <div className="flex justify-between font-semibold">
                            <span>{b.band}</span>
                            <span className="tabular-nums">{b.count} quotes · {fmtCurr(b.total_value_inr)}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[var(--bg-surface-hover)] overflow-hidden">
                            <div className="h-full rounded-full bg-sky-500" style={{ width: `${Math.round((b.count / maxCnt) * 100)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                    {(crmSummary.quotation_acceptance_trend || []).length > 0 && (
                      <div className="pt-2 border-t border-[var(--border-soft)]">
                        <div className="text-[11px] font-bold text-[var(--text-muted)] mb-1">Recent Trend</div>
                        <div className="space-y-1">
                          {crmSummary.quotation_acceptance_trend!.slice(-4).map((t) => (
                            <div key={t.bucket} className="flex justify-between text-[11px]">
                              <span className="font-mono">{t.bucket}</span>
                              <span>{t.accepted}/{t.generated} acc · {fmtCurr(t.value_inr)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                      <Percent size={13} className="text-emerald-600" /> Gross Margin Distribution &amp; Service
                    </h4>
                  </div>
                  <div className="space-y-2 text-xs">
                    {(crmSummary.gross_margin_distribution || []).map((g) => (
                      <div key={g.band} className="flex items-center justify-between p-1.5 rounded bg-[var(--bg-surface)]">
                        <span className="font-semibold">{g.band}</span>
                        <span className="font-mono font-bold">{g.count} quote(s)</span>
                      </div>
                    ))}
                    {(crmSummary.margin_by_service || []).length > 0 && (
                      <div className="pt-2 border-t border-[var(--border-soft)] space-y-1.5">
                        <div className="text-[11px] font-bold text-[var(--text-muted)]">By Service / Carrier</div>
                        {crmSummary.margin_by_service!.slice(0, 4).map((m) => (
                          <div key={m.service} className="flex justify-between text-[11px]">
                            <span className="font-semibold">{m.service} ({m.count})</span>
                            <span className="font-mono text-emerald-700 dark:text-emerald-400">{m.avg_margin_pct}% · {fmtCurr(m.selling_value_inr)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="premium-bezel table-card p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border-soft)] pb-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                      <Users size={13} className="text-indigo-500" /> Top Customer Business Contribution
                    </h4>
                  </div>
                  {(crmSummary.customer_quoted_business || []).length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] italic py-6 text-center">No customer-linked quotations in this filter.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {crmSummary.customer_quoted_business!.slice(0, 5).map((cb) => (
                        <div key={cb.customer_id} className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface)]">
                          <div className="min-w-0">
                            <div className="font-bold truncate text-[var(--text-primary)]">{cb.customer_name}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">{cb.quotes_count} quote(s) · avg {cb.avg_margin_pct}% margin</div>
                          </div>
                          <div className="font-mono font-bold text-[var(--brand-primary)] shrink-0">{fmtCurr(cb.quoted_value_inr)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── Middle Operational Visual Charts Grid ── */}
          {report && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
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
                      const maxCount = Math.max(...report.by_country.map((c) => c.count)) || 1;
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
                            <div className="bg-[var(--brand-primary)] h-full rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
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
                      const maxCount = Math.max(...report.by_courier.map((c) => c.count)) || 1;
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
                            <div className="bg-indigo-600 h-full rounded-full" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="premium-bezel table-card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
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
                        <div key={item.status || idx} className="p-2.5 bg-[var(--bg-surface)] rounded-xl border border-slate-100 dark:border-white/10">
                          <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)] mb-1">
                            <span className="capitalize">{item.status.replace(/_/g, ' ')}</span>
                            <span className="text-[var(--text-muted)]">{item.count} ({pct}%)</span>
                          </div>
                          <div className="w-full bg-slate-200 dark:bg-white/10 h-1.5 rounded-full overflow-hidden">
                            <div className={`${colorClass} h-full rounded-full`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {report && (report.regional_metrics || overview?.regional_metrics) && (
            <div className="premium-bezel table-card p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-[var(--brand-primary)]" />
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">Regional Trade Volume &amp; Revenue Distribution</h3>
                </div>
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">Global Corridors · {period} window</span>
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
                        <span className="text-base font-extrabold text-[var(--text-primary)]">{reg.count} <span className="text-xs font-normal text-[var(--text-muted)]">shipments</span></span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">{fmtCurr(reg.revenue)}</span>
                      </div>
                      <div className="w-full bg-[var(--bg-surface-hover)] dark:bg-white/10 h-2 rounded-full overflow-hidden">
                        <div className="bg-[var(--brand-primary)] h-full rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
