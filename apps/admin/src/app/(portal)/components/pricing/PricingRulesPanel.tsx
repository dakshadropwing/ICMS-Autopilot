'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  deliveryPartnersApi,
  pricingAdminApi,
  DeliveryPartner,
  PartnerZoneRule,
  DestinationLaneRow,
  LaneCountryRow,
  LaneRateRow,
} from '@/lib/api';
import { getApiBaseUrl } from '@/lib/api';
import {
  Percent, Settings, Globe, Users, Map, Plus, Trash2, Search,
  Loader2, CheckCircle2, AlertTriangle, Check, X, Edit2, ChevronDown,
  ChevronRight, ToggleLeft, ToggleRight, Layers, Sliders, Shield, Weight, Zap, Truck, Calculator
} from 'lucide-react';
import PortalModal from '../PortalModal';
import SearchableCountrySelect from '../SearchableCountrySelect';

export type PricingRulesChip = 'surcharges' | 'global' | 'lane' | 'customer' | 'legacy';

interface PricingRulesPanelProps {
  partner: DeliveryPartner;
  globalConfig: Record<string, any>;
  onGlobalConfigUpdated: (newConfig: Record<string, any>) => void;
  onPartnerUpdated: () => Promise<void>;
  initialChip?: PricingRulesChip;
}

// ─────────────────────────────────────────────────────────────────────────────
// Subpanel 1: Fuel, GST & Margin (Per-Vendor Rubric)
// ─────────────────────────────────────────────────────────────────────────────
function FuelGstMarginSubpanel({
  partner,
  globalConfig,
  onPartnerUpdated,
}: {
  partner: DeliveryPartner;
  globalConfig: Record<string, any>;
  onPartnerUpdated: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<DeliveryPartner>({ ...partner });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraft({ ...partner });
  }, [partner]);

  const globalGst = globalConfig.gst_percentage ?? 18;
  const globalMargin = globalConfig.margin_percentage ?? 22;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    const percentFields: [string, number | null | undefined][] = [
      ['Fuel %', draft.fuel_percentage],
      ['GST %', draft.gst_percentage],
      ['Margin %', draft.margin_percentage],
      ['Percentage surcharge', draft.percentage_surcharge],
    ];
    for (const [label, val] of percentFields) {
      if (val != null && (val < 0 || val > 100)) {
        setMsg({ type: 'error', text: `${label} must be between 0 and 100.` });
        return;
      }
    }
    const nonNegativeFields: [string, number | null | undefined][] = [
      ['AWB fee', draft.awb_fee],
      ['Minimum chargeable weight', draft.min_chargeable_weight_kg],
      ['Minimum cost', draft.min_cost],
      ['Per-kg surcharge', draft.per_kg_surcharge],
      ['Emergency surcharge', draft.emergency_surcharge],
      ['Flat margin (INR)', draft.margin_flat_inr],
      ['Per-kg margin (INR)', draft.margin_per_kg_inr],
    ];
    for (const [label, val] of nonNegativeFields) {
      if (val != null && val < 0) {
        setMsg({ type: 'error', text: `${label} cannot be negative.` });
        return;
      }
    }

    setSaving(true);
    try {
      await deliveryPartnersApi.update(partner.code, {
        fuel_percentage: draft.fuel_percentage,
        gst_percentage: draft.gst_percentage,
        margin_percentage: draft.margin_percentage,
        awb_fee: draft.awb_fee,
        min_chargeable_weight_kg: draft.min_chargeable_weight_kg,
        min_cost: draft.min_cost,
        per_kg_surcharge: draft.per_kg_surcharge,
        emergency_surcharge: draft.emergency_surcharge,
        percentage_surcharge: draft.percentage_surcharge,
        margin_flat_inr: draft.margin_flat_inr,
        margin_per_kg_inr: draft.margin_per_kg_inr,
        is_active: draft.is_active,
      });
      setMsg({ type: 'success', text: `Pricing rubric for ${partner.name} saved successfully.` });
      await onPartnerUpdated();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to save pricing rubric.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="crm-smooth space-y-4">
      {/* Inline Explanatory Note */}
      <div className="bg-emerald-50/60 dark:bg-emerald-500/15 border border-[var(--brand-hover)] text-[var(--brand-hover)] rounded-xl p-3.5 text-xs flex items-center justify-between gap-3">
        <div>
          <span className="font-bold">Vendor Override Status:</span>{' '}
          {draft.margin_percentage != null && draft.margin_percentage > 0 ? (
            <span>Margin overridden to <strong>{draft.margin_percentage}%</strong> (global baseline is {globalMargin}%).</span>
          ) : (
            <span>Margin inherits global baseline (<strong>{globalMargin}%</strong>).</span>
          )}{' '}
          {draft.gst_percentage != null && draft.gst_percentage > 0 ? (
            <span>GST overridden to <strong>{draft.gst_percentage}%</strong>.</span>
          ) : (
            <span>GST left blank → inherits <strong>{globalGst}%</strong> default.</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
              className="rounded text-[var(--brand-hover)] focus:ring-[var(--brand-hover)]"
            />
            <span className="font-bold text-[11px]">Active in engine</span>
          </label>
        </div>
      </div>

      {msg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border-emerald-200' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 border-rose-200'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {/* Form Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: Commercial Margins & Tax Index */}
        <div className="rounded-2xl border border-[var(--border-soft)]/90 dark:border-white/10 bg-[var(--bg-card)] dark:bg-slate-900/80 p-6 shadow-xs hover:shadow-sm transition-all space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 text-[var(--brand-primary)] dark:bg-emerald-500/15 dark:text-emerald-300">
              <Percent size={16} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Commercial Margin &amp; Tax Index</h3>
              <p className="text-[11px] text-[var(--text-subtle)]">Carrier-level dynamic markup and aviation surcharges</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Fuel Surcharge %</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={draft.fuel_percentage ?? ''}
                onChange={(e) => setDraft({ ...draft, fuel_percentage: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="e.g. 22.0"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>GST % (default: {globalGst}%)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={draft.gst_percentage ?? ''}
                onChange={(e) => setDraft({ ...draft, gst_percentage: e.target.value ? parseFloat(e.target.value) : null })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder={`Default (${globalGst}%)`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Margin % (override)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={draft.margin_percentage ?? ''}
                onChange={(e) => setDraft({ ...draft, margin_percentage: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 rounded-lg text-sm font-bold text-emerald-800 dark:text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                placeholder={`Global (${globalMargin}%)`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>AWB Documentation Fee (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.awb_fee ?? ''}
                onChange={(e) => setDraft({ ...draft, awb_fee: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="e.g. 100"
              />
            </label>
          </div>
        </div>

        {/* Card 2: Operational Safety Gates & Weight Rules */}
        <div className="rounded-2xl border border-[var(--border-soft)]/90 dark:border-white/10 bg-[var(--bg-card)] dark:bg-slate-900/80 p-6 shadow-xs hover:shadow-sm transition-all space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
              <Shield size={16} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">Operational Safety Gates &amp; Cost Floors</h3>
              <p className="text-[11px] text-[var(--text-subtle)]">Weight minimums, emergency fees &amp; revenue guardrails</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Min Chargeable Weight (kg)</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={draft.min_chargeable_weight_kg ?? ''}
                onChange={(e) => setDraft({ ...draft, min_chargeable_weight_kg: parseFloat(e.target.value) || 0.5 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="0.5"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Min Cost Floor Gate (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.min_cost ?? ''}
                onChange={(e) => setDraft({ ...draft, min_cost: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="500"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Per-kg Surcharge (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.per_kg_surcharge ?? ''}
                onChange={(e) => setDraft({ ...draft, per_kg_surcharge: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="0.00"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--text-secondary)] dark:text-slate-300">
              <span>Emergency Surcharge (₹)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.emergency_surcharge ?? ''}
                onChange={(e) => setDraft({ ...draft, emergency_surcharge: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 bg-[var(--bg-surface)] dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-lg text-sm font-semibold text-[var(--text-primary)] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20"
                placeholder="0"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Save Action Bar */}
      <div className="flex items-center justify-between p-4 rounded-2xl border border-[var(--border-soft)]/90 dark:border-white/10 bg-[var(--bg-card)] dark:bg-slate-900/80 shadow-xs">
        <div className="text-xs text-[var(--text-subtle)]">
          Changes apply to all future quotations routed through <strong>{partner.name}</strong>.
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-all active:scale-[0.98]"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          <span>Save Pricing Rubric</span>
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Subpanel 2: Global Defaults (System-Wide Config)
// ─────────────────────────────────────────────────────────────────────────────
function GlobalDefaultsSubpanel({
  globalConfig,
  onGlobalConfigUpdated,
}: {
  globalConfig: Record<string, any>;
  onGlobalConfigUpdated: (newConfig: Record<string, any>) => void;
}) {
  const [config, setConfig] = useState<Record<string, any>>({ ...globalConfig });
  const [dirty, setDirty] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setConfig({ ...globalConfig });
    setDirty({});
  }, [globalConfig]);

  const handleChange = (key: string, value: any) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setDirty((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    if (Object.keys(dirty).length === 0) return;
    setSaving(true);
    setMsg(null);
    try {
      await pricingAdminApi.updateConfig(dirty);
      setMsg({ type: 'success', text: `Saved ${Object.keys(dirty).length} global pricing parameter(s).` });
      setDirty({});
      const updated = await pricingAdminApi.getConfig();
      onGlobalConfigUpdated(updated);
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to update global pricing parameters.' });
    } finally {
      setSaving(false);
    }
  };

  // Live protected price preview
  const baseCost = 1000;
  const cw = 5;
  const mp = parseFloat(String(config.margin_percentage || 22));
  const mf = parseFloat(String(config.margin_flat_inr || 1200));
  const mpkg = parseFloat(String(config.margin_per_kg_inr || 150));
  const protectedPrice = Math.max(baseCost + (baseCost * mp) / 100, baseCost + mf, baseCost + mpkg * cw);

  return (
    <div className="space-y-4">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl p-3.5 text-xs flex items-center justify-between gap-3 flex-wrap">
        <div>
          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-200 dark:bg-white/10 text-[var(--text-primary)] mr-2">
            SYSTEM-WIDE
          </span>
          <span className="text-[var(--text-secondary)]">
            These global defaults apply across every courier vendor unless overridden in their specific Fuel, GST &amp; Margin rubric.
          </span>
        </div>
        <button
          onClick={handleSave}
          disabled={saving || Object.keys(dirty).length === 0}
          className="px-3.5 py-1.5 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          <span>{Object.keys(dirty).length > 0 ? `Save ${Object.keys(dirty).length} changes` : 'Save global defaults'}</span>
        </button>
      </div>

      {msg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border-emerald-200' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 border-rose-200'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {/* Sections Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Tax Config */}
        <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-xs text-[var(--text-primary)] dark:text-white pb-2.5 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Percent size={14} />
            </span>
            <span>Tax Configuration</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Baseline GST %</span>
              <input
                type="number"
                step="0.1"
                value={config.gst_percentage ?? 18}
                onChange={(e) => handleChange('gst_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-bold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">GST Mode</span>
              <select
                value={config.gst_mode || 'inclusive'}
                onChange={(e) => handleChange('gst_mode', e.target.value)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none cursor-pointer transition-all"
              >
                <option value="inclusive">inclusive (baked in)</option>
                <option value="exclusive">exclusive (on top)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1.5 col-span-2">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Fuel Surcharge % (fallback)</span>
              <input
                type="number"
                step="0.1"
                value={config.fuel_surcharge_percentage ?? 22}
                onChange={(e) => handleChange('fuel_surcharge_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
          </div>
        </div>

        {/* Protected Price Margin */}
        <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-xs text-[var(--text-primary)] dark:text-white pb-2.5 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Shield size={14} />
            </span>
            <span>Protected Price (Margin)</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Baseline Margin %</span>
              <input
                id="global-baseline-margin-input"
                type="number"
                step="0.1"
                value={config.margin_percentage ?? 22}
                onChange={(e) => handleChange('margin_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700/60 rounded-xl text-xs font-bold text-emerald-900 dark:text-emerald-300 focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Margin Flat (₹)</span>
              <input
                type="number"
                step="10"
                value={config.margin_flat_inr ?? 1200}
                onChange={(e) => handleChange('margin_flat_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Margin Per kg (₹)</span>
              <input
                type="number"
                step="5"
                value={config.margin_per_kg_inr ?? 150}
                onChange={(e) => handleChange('margin_per_kg_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Min Margin Floor %</span>
              <input
                type="number"
                step="0.5"
                value={config.min_margin_floor_pct ?? 3}
                onChange={(e) => handleChange('min_margin_floor_pct', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
          </div>
        </div>

        {/* Weight Rules */}
        <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-xs text-[var(--text-primary)] dark:text-white pb-2.5 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Weight size={14} />
            </span>
            <span>Weight Rules</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Volumetric Divisor</span>
              <input
                type="number"
                step="100"
                value={config.volumetric_divisor ?? 5000}
                onChange={(e) => handleChange('volumetric_divisor', parseFloat(e.target.value) || 5000)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Min Weight (kg)</span>
              <input
                type="number"
                step="0.1"
                value={config.min_chargeable_weight_kg ?? 0.5}
                onChange={(e) => handleChange('min_chargeable_weight_kg', parseFloat(e.target.value) || 0.5)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
          </div>
        </div>

        {/* Special Surcharges */}
        <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-xs text-[var(--text-primary)] dark:text-white pb-2.5 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Zap size={14} />
            </span>
            <span>Special Surcharges</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Food/Herbal Flat (₹)</span>
              <input
                type="number"
                step="50"
                value={config.food_herbal_flat_inr ?? 250}
                onChange={(e) => handleChange('food_herbal_flat_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Insurance %</span>
              <input
                type="number"
                step="0.1"
                value={config.insurance_percentage ?? 1.5}
                onChange={(e) => handleChange('insurance_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
              />
            </label>
          </div>
        </div>

        {/* 3PL Carrier Routing & Assignment Policy */}
        <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl shadow-xs p-5 space-y-3.5">
          <div className="flex items-center gap-2 font-bold text-xs text-[var(--text-primary)] dark:text-white pb-2.5 border-b border-slate-100 dark:border-white/10">
            <span className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
              <Truck size={14} />
            </span>
            <span>3PL Carrier Assignment Policy</span>
          </div>
          <div className="space-y-2 text-xs">
            <label className="flex flex-col gap-1.5">
              <span className="font-bold text-[var(--text-secondary)] dark:text-slate-300">Carrier Routing Mode</span>
              <select
                value={config.carrier_assignment_mode || 'auto'}
                onChange={(e) => handleChange('carrier_assignment_mode', e.target.value)}
                className="px-3 py-2 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-xs font-semibold text-[var(--text-primary)] dark:text-white focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none cursor-pointer transition-all"
              >
                <option value="auto">Auto-Assign (Auto bind least-cost vendor for chosen tier)</option>
                <option value="manual">Manual Admin Review (Keep pending with recommendation)</option>
              </select>
            </label>
            <p className="text-[11px] text-[var(--text-muted)] dark:text-slate-400 leading-relaxed">
              {(config.carrier_assignment_mode || 'auto') === 'auto'
                ? 'When a customer books a service tier, the system automatically assigns the lowest-cost 3PL vendor. Admins can still override.'
                : 'When a customer books, carrier assignment is held in "Pending Admin Approval" with the lowest-cost vendor recommended for 1-click approval.'}
            </p>
          </div>
        </div>
      </div>

      {/* Protected Price Live Preview */}
      <div className="bg-slate-900 rounded-2xl p-4 text-white text-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2 font-bold">
            <Calculator size={15} className="text-emerald-400" />
            <span>Protected Margin Live Engine Formula</span>
          </div>
          <span className="text-[var(--text-muted)] text-[11px]">Example: Base Cost ₹{baseCost} · {cw} kg</span>
        </div>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div className="bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-[var(--text-muted)]">Base + Margin %</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + (baseCost * mp) / 100).toFixed(0)}</div>
          </div>
          <div className="bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-[var(--text-muted)]">Base + Flat INR</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + mf).toFixed(0)}</div>
          </div>
          <div className="bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-[var(--text-muted)]">Base + Per-kg</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + mpkg * cw).toFixed(0)}</div>
          </div>
        </div>
        <div className="premium-bezel flex items-center justify-between /5 px-3 py-2">
          <span className="text-slate-300 font-medium">Protected Price = max(all three rules):</span>
          <span className="text-base font-black text-emerald-400">₹{protectedPrice.toFixed(0)}</span>
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Subpanel 3: Country / Lane Overrides (Vendor Zone Surcharges + Country Overrides)
// ─────────────────────────────────────────────────────────────────────────────
function CountryLaneOverridesSubpanel({
  partner,
  onRefresh,
}: {
  partner: DeliveryPartner;
  onRefresh: () => Promise<void>;
}) {
  // Vendor Zone Rules
  const [zoneRules, setZoneRules] = useState<PartnerZoneRule[]>([]);
  const [loadingRules, setLoadingRules] = useState(true);
  const [showAddRuleModal, setShowAddRuleModal] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    zone: '',
    percentage_surcharge: '',
    per_kg_surcharge: '',
    min_cost: '',
    margin_percentage: '',
  });
  const [savingRule, setSavingRule] = useState(false);

  // Country Overrides
  const [countryOverrides, setCountryOverrides] = useState<any[]>([]);
  const [loadingCountry, setLoadingCountry] = useState(true);
  const [showAddCountryModal, setShowAddCountryModal] = useState(false);
  const [countryForm, setCountryForm] = useState({
    country_name: '',
    per_kg_rate: '',
    documents_base_rate: '850',
    estimated_days: '3-5 Business Days',
    is_active: true,
  });
  const [savingCountry, setSavingCountry] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoadingRules(true);
    setLoadingCountry(true);
    try {
      const [zr, co] = await Promise.all([
        deliveryPartnersApi.listZoneRules(partner.code),
        pricingAdminApi.listCountryOverrides({ include_inactive: true }),
      ]);
      setZoneRules(zr || []);
      setCountryOverrides(co || []);
    } catch {
      // silent
    } finally {
      setLoadingRules(false);
      setLoadingCountry(false);
    }
  }, [partner.code]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Add Zone Rule
  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.zone.trim()) return;
    setSavingRule(true);
    setMsg(null);
    try {
      await deliveryPartnersApi.createZoneRule(partner.code, {
        partner_code: partner.code,
        zone: ruleForm.zone.trim(),
        percentage_surcharge: ruleForm.percentage_surcharge ? parseFloat(ruleForm.percentage_surcharge) : undefined,
        per_kg_surcharge: ruleForm.per_kg_surcharge ? parseFloat(ruleForm.per_kg_surcharge) : undefined,
        min_cost: ruleForm.min_cost ? parseFloat(ruleForm.min_cost) : undefined,
        margin_percentage: ruleForm.margin_percentage ? parseFloat(ruleForm.margin_percentage) : undefined,
      });
      setMsg({ type: 'success', text: `Zone rule for ${ruleForm.zone} created.` });
      setShowAddRuleModal(false);
      setRuleForm({ zone: '', percentage_surcharge: '', per_kg_surcharge: '', min_cost: '', margin_percentage: '' });
      await loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to create zone rule.' });
    } finally {
      setSavingRule(false);
    }
  };

  // Delete Zone Rule
  const handleDeleteRule = async (id: number) => {
    try {
      await deliveryPartnersApi.deleteZoneRule(id);
      setMsg({ type: 'success', text: 'Zone surcharge deleted.' });
      await loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete.' });
    }
  };

  // Add Country Override
  const handleSaveCountry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!countryForm.country_name.trim() || !countryForm.per_kg_rate) return;
    const perKgRate = parseFloat(countryForm.per_kg_rate);
    const docsBaseRate = countryForm.documents_base_rate ? parseFloat(countryForm.documents_base_rate) : 850;
    if (isNaN(perKgRate) || perKgRate < 0) {
      setMsg({ type: 'error', text: 'Per-kg rate must be a non-negative number.' });
      return;
    }
    if (isNaN(docsBaseRate) || docsBaseRate < 0) {
      setMsg({ type: 'error', text: 'Documents base rate must be a non-negative number.' });
      return;
    }
    setSavingCountry(true);
    setMsg(null);
    try {
      await pricingAdminApi.createOverride({
        country_name: countryForm.country_name.trim(),
        per_kg_rate: perKgRate,
        documents_base_rate: docsBaseRate,
        estimated_days: countryForm.estimated_days || '3-5 Business Days',
        is_active: countryForm.is_active,
      });
      setMsg({ type: 'success', text: `Country override for ${countryForm.country_name} created.` });
      setShowAddCountryModal(false);
      setCountryForm({ country_name: '', per_kg_rate: '', documents_base_rate: '850', estimated_days: '3-5 Business Days', is_active: true });
      await loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to create country override.' });
    } finally {
      setSavingCountry(false);
    }
  };

  // Delete Country Override
  const handleDeleteCountry = async (id: number) => {
    if (!window.confirm('Delete this country override? This cannot be undone.')) return;
    try {
      await pricingAdminApi.deleteOverride(id);
      setMsg({ type: 'success', text: 'Country override deleted.' });
      await loadData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete override.' });
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 border-emerald-200' : 'bg-rose-50 dark:bg-rose-500/15 text-rose-800 border-rose-200'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {/* Part 1: Vendor Zone Surcharges & Margin Overrides */}
      <div className="premium-bezel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              {partner.name} Zone Surcharges &amp; Overrides
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Apply differential surcharges or margin adjustments to specific {partner.name} zones.
            </p>
          </div>
          <button
            onClick={() => setShowAddRuleModal(true)}
            className="px-3 py-1.5 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} />
            <span>Add Zone Surcharge</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl">
          <table className="w-full text-xs text-left border-collapse border-2 border-[var(--border-strong)]">
            <thead className="bg-[var(--bg-surface-hover)]/90 text-[var(--text-secondary)] font-bold uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Zone</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Surcharge %</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Per-kg Surcharge</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Min Cost Gate</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Margin Override %</th>
                <th className="px-3 py-2.5 text-right border-2 border-[var(--border-strong)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {zoneRules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[var(--text-muted)] text-xs border-2 border-[var(--border-strong)]">
                    No zone surcharges configured for {partner.name}.
                  </td>
                </tr>
              ) : (
                zoneRules.map((zr) => (
                  <tr key={zr.id} className="hover:bg-[var(--bg-surface)]">
                    <td className="px-3 py-2 font-mono font-bold text-[var(--text-primary)] border-2 border-[var(--border-strong)]">{zr.zone}</td>
                    <td className="px-3 py-2 border-2 border-[var(--border-strong)]">{zr.percentage_surcharge != null ? `${zr.percentage_surcharge}%` : '—'}</td>
                    <td className="px-3 py-2 font-mono border-2 border-[var(--border-strong)]">{zr.per_kg_surcharge != null ? `+₹${zr.per_kg_surcharge}/kg` : '—'}</td>
                    <td className="px-3 py-2 font-mono border-2 border-[var(--border-strong)]">{zr.min_cost != null ? `₹${zr.min_cost}` : '—'}</td>
                    <td className="px-3 py-2 font-bold text-emerald-800 border-2 border-[var(--border-strong)]">
                      {zr.margin_percentage != null ? `${zr.margin_percentage}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right border-2 border-[var(--border-strong)]">
                      <button
                        onClick={() => handleDeleteRule(zr.id)}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-600 rounded cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Part 2: Country Rate Overrides (Fallback Engine) */}
      <div className="premium-bezel p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Country Rate Overrides</h3>
            <p className="text-xs text-[var(--text-muted)]">
              Fallback per-country rates when no vendor-specific zone matches destination.
            </p>
          </div>
          <button
            onClick={() => setShowAddCountryModal(true)}
            className="premium-bezel px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} />
            <span>Add Country Override</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl max-h-64 scrollbar-thin">
          <table className="w-full text-xs text-left border-collapse border-2 border-[var(--border-strong)]">
            <thead className="bg-[var(--bg-surface-hover)]/90 text-[var(--text-secondary)] font-bold uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Country</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Per-kg Rate</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Docs Base Rate</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Estimated Transit</th>
                <th className="px-3 py-2.5 border-2 border-[var(--border-strong)]">Status</th>
                <th className="px-3 py-2.5 text-right border-2 border-[var(--border-strong)]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {countryOverrides.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[var(--text-muted)] text-xs border-2 border-[var(--border-strong)]">
                    No country overrides configured.
                  </td>
                </tr>
              ) : (
                countryOverrides.map((co) => (
                  <tr key={co.id} className="hover:bg-[var(--bg-surface)]">
                    <td className="px-3 py-2 font-bold text-[var(--text-primary)] border-2 border-[var(--border-strong)]">{co.country_name}</td>
                    <td className="px-3 py-2 font-mono font-bold text-[var(--text-primary)] border-2 border-[var(--border-strong)]">₹{co.per_kg_rate}/kg</td>
                    <td className="px-3 py-2 font-mono border-2 border-[var(--border-strong)]">₹{co.documents_base_rate}</td>
                    <td className="px-3 py-2 text-[var(--text-muted)] border-2 border-[var(--border-strong)]">{co.estimated_days}</td>
                    <td className="px-3 py-2 border-2 border-[var(--border-strong)]">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${co.is_active ? 'bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800' : 'bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'}`}>
                        {co.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right border-2 border-[var(--border-strong)]">
                      <button
                        onClick={() => handleDeleteCountry(co.id)}
                        className="p-1 text-[var(--text-muted)] hover:text-rose-600 rounded cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Zone Rule Modal */}
      {showAddRuleModal && (
        <PortalModal
          isOpen={showAddRuleModal}
          onClose={() => setShowAddRuleModal(false)}
          title={`Add Zone Surcharge for ${partner.name}`}
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSaveRule} className="space-y-3 text-xs">
            <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Target Zone *</span>
              <input
                type="text"
                required
                placeholder="e.g. Zone 8, US Lane"
                value={ruleForm.zone}
                onChange={(e) => setRuleForm({ ...ruleForm, zone: e.target.value })}
                className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Surcharge %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 10.0"
                  value={ruleForm.percentage_surcharge}
                  onChange={(e) => setRuleForm({ ...ruleForm, percentage_surcharge: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Per-kg Surcharge (₹)</span>
                <input
                  type="number"
                  step="1"
                  placeholder="e.g. 50"
                  value={ruleForm.per_kg_surcharge}
                  onChange={(e) => setRuleForm({ ...ruleForm, per_kg_surcharge: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Min Cost Floor (₹)</span>
                <input
                  type="number"
                  step="1"
                  placeholder="e.g. 600"
                  value={ruleForm.min_cost}
                  onChange={(e) => setRuleForm({ ...ruleForm, min_cost: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Margin Override %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 18.0"
                  value={ruleForm.margin_percentage}
                  onChange={(e) => setRuleForm({ ...ruleForm, margin_percentage: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddRuleModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingRule}
                className="px-4 py-1.5 rounded-xl font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] cursor-pointer transition-colors shadow-xs"
              >
                {savingRule ? 'Saving...' : 'Save Rule'}
              </button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Add Country Override Modal */}
      {showAddCountryModal && (
        <PortalModal
          isOpen={showAddCountryModal}
          onClose={() => setShowAddCountryModal(false)}
          title="Add Country Rate Override"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSaveCountry} className="space-y-3 text-xs">
            <div className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
              <span>Country *</span>
              <SearchableCountrySelect
                value={countryForm.country_name}
                onChange={(name) => setCountryForm({ ...countryForm, country_name: name })}
                placeholder="Search country..."
                showPopularShortcuts={true}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Per-kg Rate (₹) *</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="850"
                  value={countryForm.per_kg_rate}
                  onChange={(e) => setCountryForm({ ...countryForm, per_kg_rate: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-[var(--text-secondary)]">
                <span>Docs Base Rate (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  value={countryForm.documents_base_rate}
                  onChange={(e) => setCountryForm({ ...countryForm, documents_base_rate: e.target.value })}
                  className="px-3 py-2 bg-[var(--bg-surface)] border rounded-xl"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddCountryModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCountry || !countryForm.country_name || !countryForm.per_kg_rate}
                className="px-4 py-1.5 rounded-xl font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] cursor-pointer transition-colors shadow-xs"
              >
                {savingCountry ? 'Saving...' : 'Save Override'}
              </button>
            </div>
          </form>
        </PortalModal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Subpanel 4: Customer Rules (Customer-Specific Discounts & Margins)
// ─────────────────────────────────────────────────────────────────────────────
function CustomerRulesSubpanel({
  partner,
}: {
  partner: DeliveryPartner;
}) {
  const [allRules, setAllRules] = useState<any[]>([]);
  const [customers, setCustomers] = useState<{ id: number; full_name: string; email: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState({
    customer_id: '',
    customer_search: '',
    partner_code: partner.code,
    zone: '',
    margin_override_percentage: '',
    discount_percentage: '',
  });
  const [customerOptions, setCustomerOptions] = useState<{ id: number; full_name: string; email: string }[]>([]);
  const [searchingCustomer, setSearchingCustomer] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/admin/users?limit=100&role=customer`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const users = await res.json();
        setCustomers(users.map((u: any) => ({ id: u.id, full_name: u.full_name || u.email, email: u.email })));

        const rules: any[] = [];
        await Promise.all(
          users.map(async (u: any) => {
            try {
              const r = await fetch(`${getApiBaseUrl()}/api/admin/users/${u.id}/pricing-rules`, {
                headers: { Authorization: `Bearer ${token}` },
              });
              if (r.ok) {
                const ur = await r.json();
                rules.push(...ur);
              }
            } catch {
              // skip
            }
          })
        );
        setAllRules(rules);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const handleCustomerSearch = async (q: string) => {
    setForm((p) => ({ ...p, customer_search: q }));
    if (!q || q.length < 2) {
      setCustomerOptions([]);
      return;
    }
    setSearchingCustomer(true);
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/admin/users?search=${encodeURIComponent(q)}&limit=10`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setCustomerOptions(data.map((u: any) => ({ id: u.id, full_name: u.full_name || u.email, email: u.email })));
      }
    } catch {
      // silent
    } finally {
      setSearchingCustomer(false);
    }
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.customer_id) return;
    const discountPct = form.discount_percentage ? parseFloat(form.discount_percentage) : null;
    if (discountPct != null && (isNaN(discountPct) || discountPct < 0 || discountPct > 100)) {
      setMsg({ type: 'error', text: 'Discount % must be between 0 and 100.' });
      return;
    }
    const marginOverride = form.margin_override_percentage ? parseFloat(form.margin_override_percentage) : null;
    if (marginOverride != null && (isNaN(marginOverride) || marginOverride < 0 || marginOverride > 100)) {
      setMsg({ type: 'error', text: 'Margin override % must be between 0 and 100.' });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      await pricingAdminApi.createCustomerPricingRule(parseInt(form.customer_id), {
        partner_code: form.partner_code ? form.partner_code.toUpperCase() : null,
        zone: form.zone || null,
        margin_override_percentage: marginOverride,
        discount_percentage: discountPct,
      });
      setMsg({ type: 'success', text: 'Customer pricing rule created.' });
      setShowAddModal(false);
      setForm({ customer_id: '', customer_search: '', partner_code: partner.code, zone: '', margin_override_percentage: '', discount_percentage: '' });
      await loadRules();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to save customer rule.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (cid: number, id: number) => {
    if (!window.confirm('Delete this customer pricing rule? This cannot be undone.')) return;
    try {
      await pricingAdminApi.deleteCustomerPricingRule(cid, id);
      setMsg({ type: 'success', text: 'Customer rule deleted.' });
      await loadRules();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete rule.' });
    }
  };

  const getCustomerLabel = (id: number) => {
    const c = customers.find((c) => c.id === id);
    return c ? `${c.full_name} (${c.email})` : `Customer #${id}`;
  };

  const filtered = allRules.filter((r) => {
    const isVendorMatch = !r.partner_code || r.partner_code.toUpperCase() === partner.code.toUpperCase();
    if (!isVendorMatch) return false;
    if (!search) return true;
    const label = getCustomerLabel(r.customer_id).toLowerCase();
    return label.includes(search.toLowerCase()) || (r.zone && r.zone.toLowerCase().includes(search.toLowerCase()));
  });

  return (
    <div className="bg-[var(--bg-card)] dark:bg-slate-900/80 border border-[var(--border-soft)]/80 dark:border-white/10 rounded-2xl sm:rounded-3xl shadow-sm p-5 sm:p-6 space-y-5 transition-all">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/40 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
            <Users size={18} />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] dark:text-white tracking-tight">
              Customer Pricing Rules for {partner.name}
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-muted)] mt-0.5">
              Specific client margins or discounts applying when {partner.name} is quoted.
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            setForm({ customer_id: '', customer_search: '', partner_code: partner.code, zone: '', margin_override_percentage: '', discount_percentage: '' });
            setShowAddModal(true);
          }}
          className="px-4 py-2 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0 transition-all active:scale-[0.98]"
        >
          <Plus size={14} />
          <span>Add Customer Rule</span>
        </button>
      </div>

      {msg && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/40' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/40'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[var(--border-soft)]/80 dark:border-white/10 shadow-2xs">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-[var(--bg-surface)]/80 dark:bg-slate-800/60 text-[var(--text-muted)] dark:text-[var(--text-muted)] font-bold uppercase tracking-wider text-[11px] border-b border-[var(--border-soft)] dark:border-white/10">
            <tr>
              <th className="px-4 py-3.5">Customer</th>
              <th className="px-4 py-3.5">Vendor</th>
              <th className="px-4 py-3.5">Zone Scope</th>
              <th className="px-4 py-3.5">Margin Override</th>
              <th className="px-4 py-3.5">Discount</th>
              <th className="px-4 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-[var(--text-muted)] dark:text-[var(--text-muted)]">
                  <Users size={24} className="mx-auto mb-2 text-slate-300 dark:text-[var(--text-secondary)]" />
                  <p className="font-semibold text-[var(--text-secondary)] dark:text-slate-300 text-sm">No customer-specific rules configured for {partner.name}.</p>
                  <p className="text-xs text-[var(--text-muted)] dark:text-[var(--text-muted)] mt-0.5">Standard global tariffs and vendor margins apply automatically.</p>
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="hover:bg-[var(--bg-surface)]/70 dark:hover:bg-[var(--bg-card)]/[0.03] transition-colors">
                  <td className="px-4 py-3 font-bold text-[var(--text-primary)] dark:text-white">{getCustomerLabel(r.customer_id)}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-[var(--text-secondary)] dark:text-slate-300">{r.partner_code || 'All Vendors'}</td>
                  <td className="px-4 py-3 text-[var(--text-secondary)] dark:text-slate-300">
                    {r.zone ? (
                      <span className="font-mono bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/10 px-2 py-0.5 rounded text-xs font-bold text-[var(--text-primary)] dark:text-slate-200">
                        {r.zone}
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)] dark:text-[var(--text-muted)] italic">All Zones</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {r.margin_override_percentage != null ? (
                      <span className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/40 px-2 py-0.5 rounded-md">
                        {r.margin_override_percentage}%
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)] dark:text-[var(--text-muted)] select-none">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-sky-700 dark:text-sky-400">
                    {r.discount_percentage != null ? (
                      <span className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/40 px-2 py-0.5 rounded-md">
                        {r.discount_percentage}%
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)] dark:text-[var(--text-muted)] select-none">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleDelete(r.customer_id, r.id)}
                      className="p-1.5 text-[var(--text-muted)] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:bg-rose-500/15 dark:hover:bg-rose-950/30 rounded-lg cursor-pointer transition-colors"
                      title="Delete Rule"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Customer Rule Modal */}
      {showAddModal && (
        <PortalModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          title="Add Customer Pricing Rule"
          subtitle={`Configure margin override or discount tier for ${partner.name}`}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleSaveRule} className="space-y-4 text-xs">
            {/* Customer Search Field */}
            <div className="relative flex flex-col gap-1.5 font-bold text-[var(--text-secondary)] dark:text-slate-300">
              <label className="flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Users size={13} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Customer Account *</span>
                </span>
                {searchingCustomer && (
                  <span className="text-[11px] font-normal text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Loader2 size={11} className="animate-spin" />
                    Searching directory...
                  </span>
                )}
              </label>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[var(--text-muted)]">
                  <Search size={14} />
                </div>
                <input
                  type="text"
                  value={form.customer_search}
                  onChange={(e) => handleCustomerSearch(e.target.value)}
                  placeholder="Type customer name, company, or email address..."
                  className="w-full pl-9 pr-3.5 py-2.5 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl text-[var(--text-primary)] dark:text-white placeholder:text-[var(--text-muted)] dark:placeholder:text-[var(--text-muted)] font-medium text-xs focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
                  required={!form.customer_id}
                />
              </div>

              {/* Floating Customer Options Dropdown */}
              {customerOptions.length > 0 && (
                <div className="absolute top-full left-0 right-0 z-30 mt-1.5 max-h-52 overflow-y-auto bg-[var(--bg-card)] dark:bg-slate-900 border border-[var(--border-soft)]/90 dark:border-white/10 rounded-2xl shadow-xl divide-y divide-slate-100 dark:divide-white/5 backdrop-blur-md">
                  {customerOptions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setForm((p) => ({ ...p, customer_id: String(c.id), customer_search: `${c.full_name} (${c.email})` }));
                        setCustomerOptions([]);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-[var(--bg-surface)] dark:hover:bg-[var(--bg-card)]/5 transition-colors cursor-pointer flex items-center gap-3 group"
                    >
                      <div className="w-8 h-8 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/40 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0">
                        {c.full_name?.charAt(0)?.toUpperCase() || 'U'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[var(--text-primary)] dark:text-white truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                          {c.full_name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] dark:text-[var(--text-muted)] truncate">{c.email}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Grid 2x2: Vendor, Zone, Margin, Discount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              {/* Vendor Code */}
              <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)] dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Truck size={13} className="text-[var(--text-muted)]" />
                  <span>Vendor Code</span>
                </span>
                <input
                  type="text"
                  value={form.partner_code}
                  onChange={(e) => setForm({ ...form, partner_code: e.target.value })}
                  placeholder="e.g. FEDEX"
                  className="px-3.5 py-2.5 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl uppercase font-mono font-bold text-[var(--text-primary)] dark:text-white text-xs focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all"
                />
              </label>

              {/* Zone Scope */}
              <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)] dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Globe size={13} className="text-[var(--text-muted)]" />
                  <span>Zone (blank = all)</span>
                </span>
                <input
                  type="text"
                  placeholder="e.g. Zone 1 or blank"
                  value={form.zone}
                  onChange={(e) => setForm({ ...form, zone: e.target.value })}
                  className="px-3.5 py-2.5 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl font-medium text-[var(--text-primary)] dark:text-white text-xs focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all placeholder:text-[var(--text-muted)]"
                />
              </label>

              {/* Margin Override % */}
              <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)] dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Percent size={13} className="text-emerald-600 dark:text-emerald-400" />
                  <span>Margin Override %</span>
                </span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 15.0"
                  value={form.margin_override_percentage}
                  onChange={(e) => setForm({ ...form, margin_override_percentage: e.target.value })}
                  className="px-3.5 py-2.5 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl font-mono font-bold text-[var(--text-primary)] dark:text-white text-xs focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all placeholder:text-[var(--text-muted)]"
                />
              </label>

              {/* Discount % */}
              <label className="flex flex-col gap-1.5 font-bold text-[var(--text-secondary)] dark:text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Percent size={13} className="text-sky-600 dark:text-sky-400" />
                  <span>Discount %</span>
                </span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 5.0"
                  value={form.discount_percentage}
                  onChange={(e) => setForm({ ...form, discount_percentage: e.target.value })}
                  className="px-3.5 py-2.5 bg-[var(--bg-surface)]/80 dark:bg-[var(--bg-card)]/5 border border-[var(--border-soft)] dark:border-white/10 rounded-xl font-mono font-bold text-[var(--text-primary)] dark:text-white text-xs focus:bg-[var(--bg-card)] dark:focus:bg-slate-900 focus:border-emerald-600 dark:focus:border-emerald-400 focus:ring-4 focus:ring-emerald-500/15 outline-none transition-all placeholder:text-[var(--text-muted)]"
                />
              </label>
            </div>

            {/* Modal Footer Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-white/10 mt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/10 hover:bg-slate-200 dark:hover:bg-[var(--bg-card)]/15 text-[var(--text-secondary)] dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !form.customer_id}
                className="px-5 py-2 rounded-xl font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:opacity-50 cursor-pointer transition-all shadow-sm active:scale-[0.98] flex items-center gap-1.5"
              >
                {submitting ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Check size={14} />
                    <span>Save Rule</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </PortalModal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Subpanel 5: Legacy Lanes
// ─────────────────────────────────────────────────────────────────────────────
function LegacyLanesSubpanel() {
  const [lanes, setLanes] = useState<DestinationLaneRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expandedLane, setExpandedLane] = useState<string | null>(null);
  const [laneCountries, setLaneCountries] = useState<Record<string, LaneCountryRow[]>>({});
  const [laneSlabs, setLaneSlabs] = useState<Record<string, LaneRateRow[]>>({});

  const loadLanes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await deliveryPartnersApi.listLanes({ limit: 100 });
      setLanes(res.rows || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLanes();
  }, [loadLanes]);

  const toggleLane = async (code: string) => {
    if (expandedLane === code) {
      setExpandedLane(null);
      return;
    }
    setExpandedLane(code);
    if (!laneCountries[code]) {
      try {
        const [countries, slabs] = await Promise.all([
          deliveryPartnersApi.listLaneCountries(code),
          deliveryPartnersApi.listLaneSlabs(code),
        ]);
        setLaneCountries((p) => ({ ...p, [code]: countries }));
        setLaneSlabs((p) => ({ ...p, [code]: slabs }));
      } catch {
        // silent
      }
    }
  };

  const filtered = lanes.filter(
    (l) =>
      !search ||
      l.code.toLowerCase().includes(search.toLowerCase()) ||
      l.name.toLowerCase().includes(search.toLowerCase()) ||
      (l.carrier || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4">
      {/* Amber Legacy Disclaimer */}
      <div className="bg-amber-50 dark:bg-amber-500/15 border border-amber-200 text-amber-900 rounded-xl p-3.5 text-xs">
        <span className="font-bold">Legacy Lane Data</span> — not courier-vendor-scoped. Kept for fallback rate calculation and historical reference while remaining clients migrate.
      </div>

      <div className="premium-bezel p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">Configured Destination Lanes ({lanes.length})</h3>
          <input
            type="text"
            placeholder="Filter lanes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl w-48"
          />
        </div>

        <div className="space-y-2 max-h-96 overflow-y-auto scrollbar-thin">
          {filtered.map((lane) => (
            <div key={lane.id} className="border border-[var(--border-soft)] rounded-xl overflow-hidden text-xs">
              <div
                onClick={() => toggleLane(lane.code)}
                className="p-3 bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-surface-hover)] flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  {expandedLane === lane.code ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span className="font-mono font-bold text-[var(--brand-hover)]">{lane.code}</span>
                  <span className="font-semibold text-[var(--text-primary)]">{lane.name}</span>
                  {lane.carrier && <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-[10px]">{lane.carrier}</span>}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {lane.country_count} countries · {lane.slab_count} slabs
                </div>
              </div>

              {expandedLane === lane.code && (
                <div className="p-3 border-t border-[var(--border-soft)] bg-[var(--bg-card)] space-y-3">
                  <div>
                    <div className="font-bold text-[11px] text-[var(--text-secondary)] mb-1">Mapped Countries:</div>
                    <div className="flex flex-wrap gap-1">
                      {(laneCountries[lane.code] || []).map((c) => (
                        <span key={c.id} className="px-2 py-0.5 rounded-md bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] text-[11px]">
                          {c.country_name}
                        </span>
                      ))}
                      {(laneCountries[lane.code] || []).length === 0 && (
                        <span className="text-[var(--text-muted)] italic">No countries mapped</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="font-bold text-[11px] text-[var(--text-secondary)] mb-1">Weight Slabs:</div>
                    <div className="flex flex-wrap gap-2">
                      {(laneSlabs[lane.code] || []).map((s) => (
                        <span key={s.id} className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 text-emerald-900 border border-emerald-100 font-mono text-[11px]">
                          Up to {s.upto_weight_kg}kg → ₹{s.rate_per_kg}/kg
                        </span>
                      ))}
                      {(laneSlabs[lane.code] || []).length === 0 && (
                        <span className="text-[var(--text-muted)] italic">No slabs defined</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main PricingRulesPanel Component
// ─────────────────────────────────────────────────────────────────────────────
export default function PricingRulesPanel({
  partner,
  globalConfig,
  onGlobalConfigUpdated,
  onPartnerUpdated,
  initialChip = 'surcharges',
}: PricingRulesPanelProps) {
  const [activeChip, setActiveChip] = useState<PricingRulesChip>(initialChip);

  useEffect(() => {
    if (initialChip) {
      setActiveChip(initialChip);
    }
  }, [initialChip]);

  return (
    <div className="space-y-4">
      {/* Chip / Segmented Row */}
      <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface-hover)] dark:bg-[var(--bg-card)]/5 rounded-xl border border-[var(--border-default)] overflow-x-auto shadow-2xs">
        {[
          { id: 'surcharges', label: 'Fuel, GST & Margin', icon: Percent, scope: partner.code },
          { id: 'global', label: 'Global Defaults', icon: Sliders, scope: 'system' },
          { id: 'lane', label: 'Country/Lane', icon: Globe, scope: partner.code },
          { id: 'customer', label: 'Customer Rules', icon: Users, scope: partner.code },
          { id: 'legacy', label: 'Legacy Lanes', icon: Layers, scope: 'legacy' },
        ].map((chip) => {
          const isActive = activeChip === chip.id;
          const Icon = chip.icon;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveChip(chip.id as PricingRulesChip)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
                isActive
                  ? 'bg-[var(--bg-card)] dark:bg-slate-900 text-[var(--brand-hover)] dark:text-emerald-300 font-bold shadow-xs ring-1 ring-black/5 dark:ring-white/10'
                  : 'text-[var(--text-secondary)] dark:text-[var(--text-muted)] hover:text-[var(--text-primary)] dark:hover:text-white hover:bg-[var(--bg-card)]/50'
              }`}
            >
              <Icon size={13} className={isActive ? 'text-[var(--brand-primary)]' : 'text-[var(--text-muted)]'} />
              <span>{chip.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono font-bold uppercase tracking-wider ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : chip.scope === 'system'
                    ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800'
                    : 'bg-slate-200/80 text-[var(--text-secondary)] dark:bg-[var(--bg-card)]/10'
                }`}
              >
                {chip.scope}
              </span>
            </button>
          );
        })}
      </div>

      {/* Subpanels */}
      {activeChip === 'surcharges' && (
        <FuelGstMarginSubpanel
          partner={partner}
          globalConfig={globalConfig}
          onPartnerUpdated={onPartnerUpdated}
        />
      )}

      {activeChip === 'global' && (
        <GlobalDefaultsSubpanel
          globalConfig={globalConfig}
          onGlobalConfigUpdated={onGlobalConfigUpdated}
        />
      )}

      {activeChip === 'lane' && (
        <CountryLaneOverridesSubpanel
          partner={partner}
          onRefresh={onPartnerUpdated}
        />
      )}

      {activeChip === 'customer' && (
        <CustomerRulesSubpanel partner={partner} />
      )}

      {activeChip === 'legacy' && (
        <LegacyLanesSubpanel />
      )}
    </div>
  );
}
