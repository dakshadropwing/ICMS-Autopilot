'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  financeApi,
  VendorProfitAnalysis,
  VendorRateComparisonRow,
} from '@/lib/api';
import {
  TrendingUp,
  Award,
  AlertTriangle,
  RefreshCw,
  Download,
  SlidersHorizontal,
  ShieldCheck,
  ShieldAlert,
  ArrowUpDown,
  DollarSign,
  Percent,
  Package,
  Info,
  CheckCircle2,
  X,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PageIntro from '../PageIntro';
import SearchableCountrySelect from '../SearchableCountrySelect';

const PRESET_WEIGHTS = [0.5, 1, 2, 5, 10, 20, 30, 50];
const DEFAULT_COUNTRIES = [
  'United States',
  'United Kingdom',
  'UAE',
  'Canada',
  'Australia',
  'Germany',
  'Singapore',
];

interface VendorProfitAnalysisPanelProps {
  embedded?: boolean;
}

function formatInr(value: number | null | undefined, digits = 0): string {
  const num = Number(value ?? 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export default function VendorProfitAnalysisPanel({
  embedded = false,
}: VendorProfitAnalysisPanelProps) {
  const [selectedCountry, setSelectedCountry] = useState<string>('');
  const [postalCode, setPostalCode] = useState<string>('');
  const [selectedWeights, setSelectedWeights] = useState<number[]>([0.5, 1, 2, 5, 10, 20]);
  const [customWeight, setCustomWeight] = useState<string>('');
  const [category, setCategory] = useState<'PARCEL' | 'DOC'>('PARCEL');
  const [discountPct, setDiscountPct] = useState<string>('0');
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [groupFilterCountry, setGroupFilterCountry] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<
    'profit' | 'margin' | 'vendor_cost' | 'customer_total' | 'weight' | 'vendor'
  >('profit');

  const requestSeqRef = useRef<number>(0);

  const [data, setData] = useState<VendorProfitAnalysis | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const inputValidationError = useMemo(() => {
    const dRaw = discountPct.trim();
    if (dRaw !== '') {
      const d = Number(dRaw);
      if (!Number.isFinite(d) || d < 0 || d >= 100) {
        return 'Simulated discount must be a finite percentage between 0 and 99.9%.';
      }
    }
    const wRaw = customWeight.trim();
    if (wRaw !== '') {
      const w = Number(wRaw);
      if (!Number.isFinite(w) || w <= 0 || w > 1000) {
        return 'Custom weight must be greater than 0 and at most 1000 kg.';
      }
    }
    return null;
  }, [discountPct, customWeight]);

  const queryParams = useMemo(() => {
    const parsedDiscount = discountPct.trim() === '' ? 0 : Number(discountPct);
    const parsedCustom = customWeight.trim() === '' ? NaN : Number(customWeight);
    const weights =
      Number.isFinite(parsedCustom) && parsedCustom > 0 && parsedCustom <= 1000
        ? Array.from(new Set([...selectedWeights, parsedCustom])).sort((a, b) => a - b)
        : selectedWeights;

    return {
      countries: selectedCountry.trim() ? [selectedCountry.trim()] : DEFAULT_COUNTRIES,
      postal_code: postalCode.trim() || undefined,
      weights_kg: weights.length ? weights : [0.5, 1, 2, 5, 10, 20],
      category,
      discount_percentage: Number.isFinite(parsedDiscount) ? parsedDiscount : 0,
      period_days: periodDays,
    };
  }, [selectedCountry, postalCode, selectedWeights, customWeight, category, discountPct, periodDays]);

  const fetchAnalysis = useCallback(
    async (isRefresh = false) => {
      if (inputValidationError) {
        setError(inputValidationError);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const seq = ++requestSeqRef.current;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await financeApi.getVendorProfitAnalysis(queryParams);
        if (seq !== requestSeqRef.current) return;
        setData(res);
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        const message = err instanceof Error ? err.message : 'Failed to load vendor profit analysis';
        setError(message);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [queryParams, inputValidationError],
  );

  useEffect(() => {
    void fetchAnalysis(false);
  }, [fetchAnalysis]);

  const toggleWeight = (w: number) => {
    setSelectedWeights((prev) => {
      if (prev.includes(w)) {
        return prev.length > 1 ? prev.filter((item) => item !== w) : prev;
      }
      return [...prev, w].sort((a, b) => a - b);
    });
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await financeApi.exportVendorProfitCsv(queryParams);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `uniex_vendor_profit_analysis_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const visibleRows = useMemo(() => {
    if (!data?.rows) return [];
    const filtered =
      groupFilterCountry === 'ALL'
        ? data.rows
        : data.rows.filter((r) => r.country === groupFilterCountry);

    const sorted = [...filtered];
    sorted.sort((a: VendorRateComparisonRow, b: VendorRateComparisonRow) => {
      if (sortBy === 'margin') return b.net_margin_pct - a.net_margin_pct;
      if (sortBy === 'vendor_cost') return a.effective_vendor_cost_inr - b.effective_vendor_cost_inr;
      if (sortBy === 'customer_total') return a.customer_total_incl_gst_inr - b.customer_total_incl_gst_inr;
      if (sortBy === 'weight') return a.weight_kg - b.weight_kg;
      if (sortBy === 'vendor') return a.courier_name.localeCompare(b.courier_name);
      return b.net_contribution_after_pickup_inr - a.net_contribution_after_pickup_inr;
    });
    return sorted;
  }, [data?.rows, groupFilterCountry, sortBy]);

  const availableCountries = useMemo(() => {
    if (!data?.rows) return [];
    return Array.from(new Set(data.rows.map((r) => r.country)));
  }, [data?.rows]);

  if (loading && !data) {
    return (
      <div className="crm-smooth w-full max-w-[1440px] mx-auto p-10 flex flex-col items-center justify-center gap-3">
        <div className="size-9 border-3 border-[var(--brand-primary)] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Comparing 3rd-Party Vendor Rate Cards & Margins
        </p>
        <p className="text-xs text-[var(--text-muted)]">
          Evaluating live pricing options, landed vendor costs, pickup payouts, and VendorBill ledgers...
        </p>
      </div>
    );
  }

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-5 pb-12">
      {!embedded && (
        <PageIntro
          icon={TrendingUp}
          title="3rd-Party Vendor Rate & Profit Analysis"
          description="Compare vendor buy rates, customer sell totals, net contribution margins, discount floors, and realized P&L across partners."
          stat="Read-Only Margin Engine"
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold"
                onClick={() => void fetchAnalysis(true)}
                disabled={refreshing}
              >
                <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
                <span>{refreshing ? 'Recalculating...' : 'Recalculate'}</span>
              </Button>
              <Button
                variant="primary"
                className="btn-compact h-9 px-3.5 gap-1.5 text-xs font-bold"
                onClick={() => void handleExportCsv()}
                disabled={exporting || !data}
              >
                <Download size={13} />
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </Button>
            </div>
          }
        />
      )}

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="outline" className="btn-compact text-xs" onClick={() => void fetchAnalysis(true)}>
            Retry
          </Button>
        </div>
      )}

      {/* ── Simulator Filters Bar ── */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal size={15} className="text-[var(--brand-primary)]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Lane, Weight & Discount Simulator
            </h3>
          </div>
          {embedded && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className="btn-compact h-8 px-3 gap-1.5 text-xs font-semibold"
                onClick={() => void fetchAnalysis(true)}
                disabled={refreshing}
              >
                <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
              </Button>
              <Button
                variant="primary"
                className="btn-compact h-8 px-3 gap-1.5 text-xs font-bold"
                onClick={() => void handleExportCsv()}
                disabled={exporting || !data}
              >
                <Download size={12} />
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Destination Country (blank = Top 7 Lanes)
            </label>
            <div className="flex items-center gap-1.5">
              <div className="flex-1">
                <SearchableCountrySelect
                  value={selectedCountry}
                  onChange={(name) => setSelectedCountry(name)}
                  placeholder="All 7 benchmark countries..."
                />
              </div>
              {selectedCountry && (
                <button
                  type="button"
                  onClick={() => setSelectedCountry('')}
                  title="Reset to benchmark lanes"
                  className="h-9 px-2 rounded-lg border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Postal Code (Remote Check)
            </label>
            <input
              type="text"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="e.g. SW1A 2AA"
              className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as 'PARCEL' | 'DOC')}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="PARCEL">Parcel / Non-Doc</option>
              <option value="DOC">Documents (DOC)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Sim. Discount %
            </label>
            <input
              type="number"
              min={0}
              max={99}
              step={0.5}
              value={discountPct}
              onChange={(e) => setDiscountPct(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs tabular-nums text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              P&L Lookback
            </label>
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(Number(e.target.value))}
              className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={90}>Last 90 Days</option>
              <option value={180}>Last 180 Days</option>
              <option value={365}>Last 365 Days</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border-default)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
              Weights (kg):
            </span>
            {PRESET_WEIGHTS.map((w) => {
              const active = selectedWeights.includes(w);
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => toggleWeight(w)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-default)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {w} kg
                </button>
              );
            })}
            <input
              type="number"
              min={0.1}
              max={1000}
              step={0.5}
              value={customWeight}
              onChange={(e) => setCustomWeight(e.target.value)}
              placeholder="+ Custom kg"
              className="w-24 h-7 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs tabular-nums text-[var(--text-primary)]"
            />
          </div>
        </div>
      </div>

      {data && (
        <>
          {/* ── 4 Executive Summary KPIs ── */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Best Net Profit Option
                </span>
                <Award size={16} className="text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                {formatInr(data.summary_kpis.best_profit_inr)}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Top vendor: <strong>{data.summary_kpis.best_profit_partner || '—'}</strong> (after pickup payout)
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Peak Net Margin %
                </span>
                <Percent size={16} className="text-indigo-500" />
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] mt-1 tabular-nums">
                {data.summary_kpis.highest_margin_pct.toFixed(1)}%
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Leader: <strong>{data.summary_kpis.highest_margin_partner || '—'}</strong> across {data.summary_kpis.simulated_options_count} quotes
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Lowest Vendor Buy Cost
                </span>
                <DollarSign size={16} className="text-sky-500" />
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] mt-1 tabular-nums">
                {formatInr(data.summary_kpis.lowest_vendor_cost_inr)}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Lowest procurement: <strong>{data.summary_kpis.lowest_cost_partner || '—'}</strong>
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Margin Floor & Re-Weight Risk
                </span>
                {data.summary_kpis.red_margin_risk_count > 0 || data.summary_kpis.total_uncollected_reweight_due_inr > 0 ? (
                  <ShieldAlert size={16} className="text-rose-500" />
                ) : (
                  <ShieldCheck size={16} className="text-emerald-500" />
                )}
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] mt-1 tabular-nums">
                {data.summary_kpis.red_margin_risk_count} Red Risk
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Uncollected re-weight due: <strong>{formatInr(data.summary_kpis.total_uncollected_reweight_due_inr)}</strong>
              </p>
            </div>
          </div>

          {/* ── Recommendations & Diagnostics Strip ── */}
          {(data.recommendations.length > 0 || data.diagnostics.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <CheckCircle2 size={15} className="text-emerald-500" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    Routing & Margin Optimization Insights
                  </h4>
                </div>
                {data.recommendations.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No comparative routing spreads found for current filters.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                    {data.recommendations.map((rec, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="text-emerald-500 font-bold">•</span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <Info size={15} className="text-amber-500" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                    Rate-Card & Accounting Diagnostics
                  </h4>
                </div>
                {data.diagnostics.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">All partner rate configurations healthy.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {data.diagnostics.map((diag, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            diag.severity === 'warning'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {diag.partner_code}
                        </span>
                        <span className="text-[var(--text-secondary)]">{diag.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {/* ── Side-by-Side Vendor Matrix Table ── */}
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Package size={15} className="text-[var(--brand-primary)]" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Vendor Rate & Unit-Profit Comparison Matrix
                </h3>
                <span className="text-xs text-[var(--text-muted)]">
                  ({visibleRows.length} rows)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={groupFilterCountry}
                  onChange={(e) => setGroupFilterCountry(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                >
                  <option value="ALL">All Simulated Countries</option>
                  {availableCountries.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
                  <ArrowUpDown size={12} />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
                  >
                    <option value="profit">Sort: Highest Net Profit</option>
                    <option value="margin">Sort: Highest Net Margin %</option>
                    <option value="vendor_cost">Sort: Lowest Vendor Cost</option>
                    <option value="customer_total">Sort: Lowest Customer Total</option>
                    <option value="weight">Sort: Weight (Low to High)</option>
                    <option value="vendor">Sort: Vendor Name (A-Z)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 px-3">Lane / Weight</th>
                    <th className="py-2.5 px-3">Vendor / Service</th>
                    <th className="py-2.5 px-3">Cost Source</th>
                    <th className="py-2.5 px-3 text-right">Vendor Cost</th>
                    <th className="py-2.5 px-3 text-right">Cust. Ex-GST</th>
                    <th className="py-2.5 px-3 text-right">Cust. Incl-GST</th>
                    <th className="py-2.5 px-3 text-right">Pickup Payout</th>
                    <th className="py-2.5 px-3 text-right">Net Profit</th>
                    <th className="py-2.5 px-3 text-right">Net Margin</th>
                    <th className="py-2.5 px-3 text-right">Max Safe Disc.</th>
                    <th className="py-2.5 px-3">Health & Winners</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-[var(--text-muted)]">
                        No vendor rates found for the selected destination and weights.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row, idx) => (
                      <tr key={`${row.country}-${row.weight_kg}-${row.partner_code}-${row.service_name}-${idx}`} className="hover:bg-[var(--bg-surface)]/70">
                        <td className="py-2.5 px-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                          <div>{row.country}</div>
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {row.weight_kg} kg · {row.category}
                            {row.is_remote_area ? ' · Remote' : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-[var(--text-primary)]">{row.courier_name}</div>
                          <div className="text-[11px] text-[var(--text-muted)]">{row.service_name}</div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              row.vendor_rate_card_available
                                ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                                : 'bg-slate-500/15 text-[var(--text-secondary)]'
                            }`}
                          >
                            {row.vendor_rate_card_available ? `Rate Card${row.zone ? ` (${row.zone})` : ''}` : 'Engine Base'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-medium text-[var(--text-primary)]">
                          {formatInr(row.effective_vendor_cost_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {formatInr(row.customer_subtotal_ex_gst_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[var(--text-primary)]">
                          {formatInr(row.customer_total_incl_gst_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-muted)]">
                          {formatInr(row.pickup_payout_inr, 2)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                            row.net_contribution_after_pickup_inr > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatInr(row.net_contribution_after_pickup_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[var(--text-primary)]">
                          {row.net_margin_pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {row.max_safe_discount_pct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap gap-1">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                row.requires_ceo_approval
                                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {row.margin_health_badge}
                            </span>
                            {row.winner_tags.includes('HIGHEST_PROFIT_INR') && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                Best Profit
                              </span>
                            )}
                            {row.winner_tags.includes('CHEAPEST_VENDOR_COST') && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-600 text-white">
                                Cheapest Buy
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Realized Shipment P&L & VendorBill Reconciliation ── */}
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Realized Shipment P&L & VendorBill Period Reconciliation
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Window: {data.filters_applied.period_start} to {data.filters_applied.period_end}
                  {!data.per_awb_reconciliation_available &&
                    ' · VendorBill totals are period-level aggregates (itemized AWB cost breakdown unavailable).'}
                </p>
              </div>
              <div className="text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                Shipments: {data.summary_kpis.realized_shipments_count} · Realized Gross Profit:{' '}
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                  {formatInr(data.summary_kpis.realized_gross_profit_inr, 2)}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3 text-right">Shipments</th>
                    <th className="py-2.5 px-3 text-right">Delivered / RTO</th>
                    <th className="py-2.5 px-3 text-right">Revenue (Ex-GST)</th>
                    <th className="py-2.5 px-3 text-right">Est. Cost</th>
                    <th className="py-2.5 px-3 text-right">Billed (Period)</th>
                    <th className="py-2.5 px-3 text-right">Paid / Due</th>
                    <th className="py-2.5 px-3 text-right">Re-Weight Due</th>
                    <th className="py-2.5 px-3 text-right">Realized Profit</th>
                    <th className="py-2.5 px-3 text-right">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {data.realized_pnl.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-[var(--text-muted)]">
                        No non-cancelled shipments or vendor bills recorded in this tenant window yet.
                      </td>
                    </tr>
                  ) : (
                    data.realized_pnl.map((pnl) => (
                      <tr key={pnl.vendor_code} className="hover:bg-[var(--bg-surface)]/70">
                        <td className="py-2.5 px-3 font-bold text-[var(--text-primary)]">
                          {pnl.vendor_name}
                          <span className="ml-1.5 text-[10px] font-normal text-[var(--text-muted)]">
                            ({pnl.vendor_code})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{pnl.shipment_count}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {pnl.delivered_count} / {pnl.rto_count}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatInr(pnl.total_customer_revenue_ex_gst_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatInr(pnl.estimated_vendor_cost_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatInr(pnl.actual_vendor_billed_inr, 2)}
                          {pnl.vendor_bill_count > 0 && (
                            <span className="ml-1 text-[10px] text-[var(--text-muted)]">
                              ({pnl.vendor_bill_count})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[var(--text-secondary)]">
                          {formatInr(pnl.actual_vendor_paid_inr)} / {formatInr(pnl.vendor_bill_balance_inr)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-amber-600 dark:text-amber-400">
                          {formatInr(pnl.uncollected_balance_due_inr, 2)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                            pnl.realized_gross_profit_inr >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatInr(pnl.realized_gross_profit_inr, 2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                          {pnl.realized_margin_pct.toFixed(1)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
