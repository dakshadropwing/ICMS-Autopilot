'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  financeApi,
  ProfitDecisionOut,
  ProfitDecisionCandidate,
} from '@/lib/api';
import {
  Sparkles,
  RefreshCw,
  Award,
  Clock,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Layers,
  AlertTriangle,
  Info,
  Send,
  Zap,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PageIntro from '../PageIntro';
import SearchableCountrySelect from '../SearchableCountrySelect';

interface ProfitDecisionSimulatorPanelProps {
  embedded?: boolean;
}

function formatInr(value: number | null | undefined, digits = 2): string {
  const num = Number(value ?? 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export default function ProfitDecisionSimulatorPanel({
  embedded = false,
}: ProfitDecisionSimulatorPanelProps) {
  const { hasFeature } = useFeatureFlags();
  const aiAgentEnabled = hasFeature('ai_agent');
  const [originCountry, setOriginCountry] = useState<string>('India');
  const [originPostalCode, setOriginPostalCode] = useState<string>('');
  const [country, setCountry] = useState<string>('United Kingdom');
  const [postalCode, setPostalCode] = useState<string>('');
  const [weightKg, setWeightKg] = useState<string>('5');
  const [category, setCategory] = useState<'PARCEL' | 'DOC'>('PARCEL');
  const [discountPct, setDiscountPct] = useState<string>('0');
  const [periodDays, setPeriodDays] = useState<number>(90);

  const [nlQuery, setNlQuery] = useState<string>('');
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [askingAi, setAskingAi] = useState<boolean>(false);

  const [data, setData] = useState<ProfitDecisionOut | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef<number>(0);

  const validationError = useMemo(() => {
    if (!originCountry.trim()) {
      return 'Origin country is required.';
    }
    if (!country.trim()) {
      return 'Destination country is required.';
    }
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w <= 0 || w > 1000) {
      return 'Weight must be greater than 0 and at most 1000 kg.';
    }
    const d = discountPct.trim() === '' ? 0 : Number(discountPct);
    if (!Number.isFinite(d) || d < 0 || d >= 100) {
      return 'Discount must be between 0 and 99.9%.';
    }
    return null;
  }, [originCountry, country, weightKg, discountPct]);

  const fetchDecision = useCallback(
    async (isRefresh = false) => {
      if (validationError) {
        setError(validationError);
        setLoading(false);
        setRefreshing(false);
        return;
      }
      const seq = ++requestSeqRef.current;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await financeApi.getProfitDecisions({
          origin_country: originCountry.trim(),
          origin_postal_code: originPostalCode.trim() || undefined,
          country: country.trim(),
          postal_code: postalCode.trim() || undefined,
          weight_kg: Number(weightKg),
          category,
          discount_percentage: discountPct.trim() === '' ? 0 : Number(discountPct),
          period_days: periodDays,
        });
        if (seq !== requestSeqRef.current) return;
        setData(res);
      } catch (err: unknown) {
        if (seq !== requestSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Failed to compute profit routing decision');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [originCountry, originPostalCode, country, postalCode, weightKg, category, discountPct, periodDays, validationError],
  );

  useEffect(() => {
    void fetchDecision(false);
  }, [fetchDecision]);

  const handleAskDecisionAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlQuery.trim() || validationError) return;
    setAskingAi(true);
    setError(null);
    try {
      const res = await financeApi.askProfitDecisionAgent({
        message: nlQuery.trim(),
        origin_country: originCountry.trim() || undefined,
        origin_postal_code: originPostalCode.trim() || undefined,
        country: country.trim() || undefined,
        postal_code: postalCode.trim() || undefined,
        weight_kg: Number(weightKg),
        category,
        discount_percentage: discountPct.trim() === '' ? 0 : Number(discountPct),
        period_days: periodDays,
      });
      setData(res.decision);
      setAiReply(res.reply);
      const applied = res.decision.filters_applied;
      if (applied.origin_country) setOriginCountry(applied.origin_country);
      if (applied.country) setCountry(applied.country);
      if (applied.weight_kg) setWeightKg(String(applied.weight_kg));
      if (applied.category === 'DOC' || applied.category === 'PARCEL') setCategory(applied.category);
      if (applied.discount_percentage !== undefined) setDiscountPct(String(applied.discount_percentage));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Decision agent query failed');
    } finally {
      setAskingAi(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="crm-smooth w-full max-w-[1440px] mx-auto p-10 flex flex-col items-center justify-center gap-3">
        <div className="size-9 border-3 border-[var(--brand-primary)] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          Running Profit-Maximization & Delivery Period Decision Model
        </p>
        <p className="text-xs text-[var(--text-muted)]">
          Evaluating expected net profit (EV), P50/P90 transit telemetry, RTO/re-weight penalties, and 7 profit levers...
        </p>
      </div>
    );
  }

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-5 pb-12">
      {!embedded && (
        <PageIntro
          icon={Sparkles}
          title="Profit & Routing Decision Agent"
          description="Predictive EV vendor selection, P50/P90 delivery window forecasting, slab-cliff sensitivity, and 7-lever profit optimization."
          stat="Deterministic EV Engine"
          actions={
            <Button
              variant="outline"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold"
              onClick={() => void fetchDecision(true)}
              disabled={refreshing}
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              <span>{refreshing ? 'Evaluating...' : 'Re-evaluate'}</span>
            </Button>
          }
        />
      )}

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
          {!validationError && (
            <Button variant="outline" className="btn-compact text-xs" onClick={() => void fetchDecision(true)}>
              Retry
            </Button>
          )}
        </div>
      )}

      {/* ── Decision Parameters & Natural-Language Executive Query ── */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 flex flex-col gap-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--text-muted)] mb-2">
            Shipping Route
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Origin Country *
              </label>
              <SearchableCountrySelect
                value={originCountry}
                onChange={(name) => setOriginCountry(name || '')}
                placeholder="Select origin country..."
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Destination Country *
              </label>
              <SearchableCountrySelect
                value={country}
                onChange={(name) => setCountry(name || '')}
                placeholder="Select destination country..."
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Origin Postal Code (Optional)
              </label>
              <input
                type="text"
                value={originPostalCode}
                onChange={(e) => setOriginPostalCode(e.target.value)}
                placeholder="e.g. 411001"
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Destination Postal Code (Optional)
              </label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="e.g. SW1A 2AA"
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>
        </div>

        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[var(--text-muted)] mb-2">
            Shipment Details
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Weight (kg)
              </label>
              <input
                type="number"
                min={0.1}
                max={1000}
                step={0.5}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs tabular-nums text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                Category / Discount %
              </label>
              <div className="flex gap-1.5">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as 'PARCEL' | 'DOC')}
                  className="flex-1 h-9 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
                >
                  <option value="PARCEL">PARCEL</option>
                  <option value="DOC">DOC</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={99}
                  step={0.5}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  title="Simulated discount %"
                  className="w-16 h-9 px-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs tabular-nums text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                SLA History Window
              </label>
              <select
                value={periodDays}
                onChange={(e) => setPeriodDays(Number(e.target.value))}
                className="w-full h-9 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value={30}>30 Days</option>
                <option value={90}>90 Days</option>
                <option value={180}>180 Days</option>
                <option value={365}>365 Days</option>
              </select>
            </div>
          </div>
        </div>

        {aiAgentEnabled && (
          <form onSubmit={handleAskDecisionAgent} className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-default)]">
            <Sparkles size={14} className="text-[var(--brand-primary)] shrink-0" />
            <input
              type="text"
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              placeholder="Ask the Decision Agent (e.g., 'Best vendor for 12 kg United States parcel and what discount cap protects margin?')"
              className="flex-1 min-w-[240px] h-9 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
            <Button
              type="submit"
              variant="primary"
              className="btn-compact h-9 px-3.5 gap-1.5 text-xs font-bold"
              disabled={askingAi || !nlQuery.trim() || Boolean(validationError)}
            >
              <Send size={12} />
              <span>{askingAi ? 'Analyzing...' : 'Run Decision Brief'}</span>
            </Button>
          </form>
        )}
      </div>

      {aiReply && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 text-xs text-[var(--text-primary)] space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/20 pb-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-indigo-700 dark:text-indigo-300">
              <Sparkles size={13} /> Decision Agent Brief
            </span>
            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              Simulated / Advisory Projection — Not Saved to Live Tariffs
            </span>
          </div>
          <div className="whitespace-pre-wrap leading-relaxed break-words">{aiReply}</div>
        </div>
      )}

      {data && (
        <>
          {/* ── Top-Line Profit Decision Call ── */}
          {data.filters_applied.route_supported === false && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 flex items-center gap-2 text-xs font-semibold">
              <AlertTriangle size={16} className="shrink-0" />
              <span>{data.filters_applied.route_message || 'This shipping corridor is unsupported.'}</span>
            </div>
          )}

          <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-[var(--bg-card)] to-[var(--bg-card)] p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Award size={18} className="text-emerald-500" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  Top-Line Profit Decision · {data.filters_applied.origin_country} ({data.filters_applied.origin_country_code || '—'}) → {data.filters_applied.country} ({data.filters_applied.destination_country_code || '—'})
                </span>
              </div>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                Confidence: {data.decision_call.confidence_level}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Recommended Vendor
                </div>
                <div className="text-lg font-black text-[var(--text-primary)] mt-0.5">
                  {data.decision_call.recommended_courier_name || 'No serviceable carrier'}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {data.decision_call.recommended_service_name || '—'}
                </div>
              </div>

              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Expected Net Profit (EV)
                </div>
                <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {formatInr(data.decision_call.expected_net_profit_inr)}
                </div>
                <div className="text-xs text-[var(--text-secondary)] tabular-nums">
                  {data.decision_call.expected_net_margin_pct.toFixed(1)}% expected net margin
                </div>
              </div>

              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Predicted Delivery Window
                </div>
                <div className="text-sm font-bold text-[var(--text-primary)] mt-1 flex items-center gap-1.5">
                  <Clock size={14} className="text-indigo-500 shrink-0" />
                  <span>{data.decision_call.predicted_delivery_summary}</span>
                </div>
              </div>

              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                  Profit Lift vs #2 Vendor
                </div>
                <div className="text-xl font-black text-[var(--text-primary)] tabular-nums mt-0.5">
                  +{formatInr(data.decision_call.profit_delta_vs_second_best_inr)}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">per shipment on this lane</div>
              </div>
            </div>

            {data.decision_call.pareto_tradeoff_note && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
                <strong>Speed vs. Profit Trade-off:</strong> {data.decision_call.pareto_tradeoff_note}
              </div>
            )}
          </div>

          {/* ── Candidate Decision Matrix Table ── */}
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-default)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp size={15} className="text-[var(--brand-primary)]" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Candidate Vendor EV Profit & SLA Decision Matrix
                </h3>
              </div>
              <span className="text-xs text-[var(--text-muted)]">
                Sorted by Risk-Adjusted Expected Net Profit
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-2.5 px-3">Vendor / Service</th>
                    <th className="py-2.5 px-3">Predicted Delivery (P50 / P90)</th>
                    <th className="py-2.5 px-3 text-right">Vendor Cost</th>
                    <th className="py-2.5 px-3 text-right">Cust. Ex-GST</th>
                    <th className="py-2.5 px-3 text-right">Raw Profit</th>
                    <th className="py-2.5 px-3 text-right">EV Risk Penalty</th>
                    <th className="py-2.5 px-3 text-right">Expected Profit</th>
                    <th className="py-2.5 px-3 text-right">Safe Disc. Cap</th>
                    <th className="py-2.5 px-3">Decision Signals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {data.candidates.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-[var(--text-muted)]">
                        No eligible active carriers cover {data.filters_applied.country} at {data.filters_applied.weight_kg} kg.
                      </td>
                    </tr>
                  ) : (
                    data.candidates.map((cand: ProfitDecisionCandidate) => {
                      const dp = cand.delivery_prediction;
                      const transitText =
                        dp.predicted_p50_days !== null
                          ? `${dp.predicted_p50_days.toFixed(1)}d / ${(dp.predicted_p90_days ?? dp.predicted_p50_days).toFixed(1)}d`
                          : dp.prior_estimated_days_text || 'No SLA data';
                      return (
                        <tr key={`${cand.partner_code}-${cand.service_name}`} className="hover:bg-[var(--bg-surface)]/70">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[var(--text-primary)]">{cand.courier_name}</div>
                            <div className="text-[11px] text-[var(--text-muted)]">{cand.service_name}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-[var(--text-primary)]">{transitText}</div>
                            <div className="text-[10px] text-[var(--text-muted)]">
                              n={dp.sample_size} · {dp.confidence_level}
                              {dp.sla_on_time_rate_pct !== null ? ` · ${dp.sla_on_time_rate_pct.toFixed(0)}% on-time` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{formatInr(cand.vendor_cost_inr)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{formatInr(cand.customer_subtotal_ex_gst_inr)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{formatInr(cand.raw_net_profit_inr)}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-amber-600 dark:text-amber-400">
                            -{formatInr(cand.risk_breakdown.total_risk_penalty_inr)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right tabular-nums font-bold ${
                              cand.expected_net_profit_inr >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatInr(cand.expected_net_profit_inr)} ({cand.expected_net_margin_pct.toFixed(1)}%)
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{cand.max_safe_discount_pct.toFixed(1)}%</td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-wrap gap-1">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-0.5 ${
                                  cand.requires_ceo_approval
                                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {cand.requires_ceo_approval ? <ShieldAlert size={10} /> : <ShieldCheck size={10} />}
                                {cand.margin_health_badge}
                              </span>
                              {cand.decision_tags.includes('RECOMMENDED_MAX_PROFIT') && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                  Best EV Profit
                                </span>
                              )}
                              {cand.decision_tags.includes('LOWEST_VENDOR_COST') && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-600 text-white">
                                  Lowest Cost
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* ── Weight Cliff Sensitivity (±1..+5 kg) ── */}
          {data.weight_sensitivity.length > 0 && (
            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center gap-2 mb-3">
                <Layers size={15} className="text-[var(--brand-primary)]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  Slab-Cliff Weight Sensitivity (±1 to +5 kg)
                </h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {data.weight_sensitivity.map((pt) => (
                  <div
                    key={pt.weight_kg}
                    className={`rounded-lg border p-3 ${
                      pt.switches_winner_from_target
                        ? 'border-amber-500/50 bg-amber-500/10'
                        : 'border-[var(--border-default)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                      <span>{pt.weight_kg} kg</span>
                      {pt.switches_winner_from_target && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-600 text-white">
                          Cliff Switch
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
                      {pt.best_courier_name || '—'}
                    </div>
                    <div className="text-sm font-black tabular-nums text-[var(--text-primary)]">
                      {formatInr(pt.best_expected_profit_inr)}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      +{formatInr(pt.profit_delta_inr)} vs {pt.runner_up_partner_code || '—'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Prioritized 7-Lever Action Plan & Telemetry Disclosures ── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center gap-2 mb-3">
                <Zap size={15} className="text-amber-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  7-Lever Profit Maximization Action Plan
                </h4>
              </div>
              {data.action_plan.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No optimization triggers flagged on this filter set.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.action_plan.map((act) => (
                    <div
                      key={`${act.rank}-${act.lever_code}`}
                      className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 flex flex-col gap-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] text-[10px] font-bold">
                            #{act.rank} · {act.lever_code}
                          </span>
                          <span className="text-xs font-bold text-[var(--text-primary)]">{act.title}</span>
                        </div>
                        {act.projected_monthly_lift_inr !== null && act.projected_monthly_lift_inr > 0 ? (
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                            +{formatInr(act.projected_monthly_lift_inr)} window lift
                          </span>
                        ) : act.projected_unit_lift_inr > 0 ? (
                          <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                            +{formatInr(act.projected_unit_lift_inr)}/ship
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        <strong>Target:</strong> {act.target_entity} · <strong>Action:</strong> {act.recommended_value}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">{act.rationale}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4">
              <div className="flex items-center gap-2 mb-3">
                <Info size={15} className="text-sky-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  Telemetry & Honesty Disclosures
                </h4>
              </div>
              <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
                {data.data_gaps.map((gap, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-amber-500 font-bold">•</span>
                    <span>{gap}</span>
                  </li>
                ))}
                {data.diagnostics.map((d, i) => (
                  <li key={`diag-${i}`} className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-slate-500/15 text-[10px] font-bold shrink-0">
                      {d.partner_code}
                    </span>
                    <span>{d.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
