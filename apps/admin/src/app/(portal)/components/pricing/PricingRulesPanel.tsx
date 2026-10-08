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
    <form onSubmit={handleSave} className="space-y-4">
      {/* Inline Explanatory Note */}
      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-[var(--brand-hover)] dark:border-emerald-500/30 text-[var(--brand-hover)] dark:text-emerald-300 rounded-xl p-3.5 text-xs flex items-center justify-between gap-3">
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
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {/* Grid Form */}
      <div className="premium-bezel p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Fuel surcharge %</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={draft.fuel_percentage ?? ''}
              onChange={(e) => setDraft({ ...draft, fuel_percentage: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="e.g. 22.0"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>GST % (inherits {globalGst}%)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={draft.gst_percentage ?? ''}
              onChange={(e) => setDraft({ ...draft, gst_percentage: e.target.value ? parseFloat(e.target.value) : null })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder={`Default (${globalGst}%)`}
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>AWB fee (₹)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={draft.awb_fee ?? ''}
              onChange={(e) => setDraft({ ...draft, awb_fee: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="e.g. 100"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Margin % (override)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={draft.margin_percentage ?? ''}
              onChange={(e) => setDraft({ ...draft, margin_percentage: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-bold text-emerald-800 dark:text-emerald-300 focus: outline-none"
              placeholder={`Global (${globalMargin}%)`}
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Min chargeable weight (kg)</span>
            <input
              type="number"
              step="0.1"
              min="0"
              value={draft.min_chargeable_weight_kg ?? ''}
              onChange={(e) => setDraft({ ...draft, min_chargeable_weight_kg: parseFloat(e.target.value) || 0.5 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="0.5"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Min cost gate (₹)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={draft.min_cost ?? ''}
              onChange={(e) => setDraft({ ...draft, min_cost: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="500"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Per-kg surcharge (₹)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={draft.per_kg_surcharge ?? ''}
              onChange={(e) => setDraft({ ...draft, per_kg_surcharge: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="0.00"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Emergency surcharge (₹)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={draft.emergency_surcharge ?? ''}
              onChange={(e) => setDraft({ ...draft, emergency_surcharge: parseFloat(e.target.value) || 0 })}
              className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-sm font-semibold text-slate-900 dark:text-white focus: outline-none"
              placeholder="0"
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-white/10">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Changes apply to all future quotations routed through <strong>{partner.name}</strong>.
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span>Save pricing rubric</span>
          </button>
        </div>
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
      <div className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl p-3.5 text-xs flex items-center justify-between gap-3 flex-wrap">
        <div>
          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-slate-200 dark:bg-white/10 text-slate-800 dark:text-white mr-2">
            SYSTEM-WIDE
          </span>
          <span className="text-slate-600 dark:text-slate-300">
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
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      {/* Sections Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Tax Config */}
        <div className="premium-bezel p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-white/10">
            <Percent size={14} className="text-emerald-600" />
            <span>Tax Configuration</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Baseline GST %</span>
              <input
                type="number"
                step="0.1"
                value={config.gst_percentage ?? 18}
                onChange={(e) => handleChange('gst_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-bold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">GST Mode</span>
              <select
                value={config.gst_mode || 'inclusive'}
                onChange={(e) => handleChange('gst_mode', e.target.value)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold cursor-pointer"
              >
                <option value="inclusive">inclusive (baked in)</option>
                <option value="exclusive">exclusive (on top)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 col-span-2">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Fuel Surcharge % (fallback)</span>
              <input
                type="number"
                step="0.1"
                value={config.fuel_surcharge_percentage ?? 22}
                onChange={(e) => handleChange('fuel_surcharge_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
          </div>
        </div>

        {/* Protected Price Margin */}
        <div className="premium-bezel p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-white/10">
            <Shield size={14} className="text-emerald-600" />
            <span>Protected Price (Margin)</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Baseline Margin %</span>
              <input
                id="global-baseline-margin-input"
                type="number"
                step="0.1"
                value={config.margin_percentage ?? 22}
                onChange={(e) => handleChange('margin_percentage', parseFloat(e.target.value) || 0)}
                className="premium-bezel px-3 py-1.5 bg-slate-50 dark:bg-white/5 text-xs font-bold text-emerald-800 dark:text-emerald-300 focus:ring-2 focus:ring-emerald-500 focus:"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Margin Flat (₹)</span>
              <input
                type="number"
                step="10"
                value={config.margin_flat_inr ?? 1200}
                onChange={(e) => handleChange('margin_flat_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Margin Per kg (₹)</span>
              <input
                type="number"
                step="5"
                value={config.margin_per_kg_inr ?? 150}
                onChange={(e) => handleChange('margin_per_kg_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Min Margin Floor %</span>
              <input
                type="number"
                step="0.5"
                value={config.min_margin_floor_pct ?? 3}
                onChange={(e) => handleChange('min_margin_floor_pct', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
          </div>
        </div>

        {/* Weight Rules */}
        <div className="premium-bezel p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-white/10">
            <Weight size={14} className="text-emerald-600" />
            <span>Weight Rules</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Volumetric Divisor</span>
              <input
                type="number"
                step="100"
                value={config.volumetric_divisor ?? 5000}
                onChange={(e) => handleChange('volumetric_divisor', parseFloat(e.target.value) || 5000)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Min Weight (kg)</span>
              <input
                type="number"
                step="0.1"
                value={config.min_chargeable_weight_kg ?? 0.5}
                onChange={(e) => handleChange('min_chargeable_weight_kg', parseFloat(e.target.value) || 0.5)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
          </div>
        </div>

        {/* Special Surcharges */}
        <div className="premium-bezel p-4 space-y-3">
          <div className="flex items-center gap-2 font-bold text-xs text-slate-900 dark:text-white pb-2 border-b border-slate-100 dark:border-white/10">
            <Zap size={14} className="text-emerald-600" />
            <span>Special Surcharges</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Food/Herbal Flat (₹)</span>
              <input
                type="number"
                step="50"
                value={config.food_herbal_flat_inr ?? 250}
                onChange={(e) => handleChange('food_herbal_flat_inr', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Insurance %</span>
              <input
                type="number"
                step="0.1"
                value={config.insurance_percentage ?? 1.5}
                onChange={(e) => handleChange('insurance_percentage', parseFloat(e.target.value) || 0)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-white/5 border rounded-xl text-xs font-semibold"
              />
            </label>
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
          <span className="text-slate-400 dark:text-slate-500 text-[11px]">Example: Base Cost ₹{baseCost} · {cw} kg</span>
        </div>
        <div className="grid grid-cols-3 gap-3 mb-3">
          <div className="bg-white dark:bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-slate-400 dark:text-slate-500">Base + Margin %</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + (baseCost * mp) / 100).toFixed(0)}</div>
          </div>
          <div className="bg-white dark:bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-slate-400 dark:text-slate-500">Base + Flat INR</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + mf).toFixed(0)}</div>
          </div>
          <div className="bg-white dark:bg-[var(--bg-card)]/10 p-2.5 rounded-xl text-center">
            <div className="text-[10px] text-slate-400 dark:text-slate-500">Base + Per-kg</div>
            <div className="text-sm font-bold text-emerald-300">₹{(baseCost + mpkg * cw).toFixed(0)}</div>
          </div>
        </div>
        <div className="premium-bezel flex items-center justify-between /5 px-3 py-2">
          <span className="text-slate-300 dark:text-slate-400 font-medium">Protected Price = max(all three rules):</span>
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
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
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
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {partner.name} Zone Surcharges &amp; Overrides
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
          <table className="w-full text-xs text-left border-collapse border-2 border-slate-300 dark:border-white/15">
            <thead className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-bold uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Zone</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Surcharge %</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Per-kg Surcharge</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Min Cost Gate</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Margin Override %</th>
                <th className="px-3 py-2.5 text-right border-2 border-slate-300 dark:border-white/15">Actions</th>
              </tr>
            </thead>
            <tbody>
              {zoneRules.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400 dark:text-slate-500 text-xs border-2 border-slate-300 dark:border-white/15">
                    No zone surcharges configured for {partner.name}.
                  </td>
                </tr>
              ) : (
                zoneRules.map((zr) => (
                  <tr key={zr.id} className="hover:bg-slate-50/5 dark:hover:bg-white">
                    <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-white border-2 border-slate-300 dark:border-white/15">{zr.zone}</td>
                    <td className="px-3 py-2 border-2 border-slate-300 dark:border-white/15">{zr.percentage_surcharge != null ? `${zr.percentage_surcharge}%` : '—'}</td>
                    <td className="px-3 py-2 font-mono border-2 border-slate-300 dark:border-white/15">{zr.per_kg_surcharge != null ? `+₹${zr.per_kg_surcharge}/kg` : '—'}</td>
                    <td className="px-3 py-2 font-mono border-2 border-slate-300 dark:border-white/15">{zr.min_cost != null ? `₹${zr.min_cost}` : '—'}</td>
                    <td className="px-3 py-2 font-bold text-emerald-800 dark:text-emerald-300 border-2 border-slate-300 dark:border-white/15">
                      {zr.margin_percentage != null ? `${zr.margin_percentage}%` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right border-2 border-slate-300 dark:border-white/15">
                      <button
                        onClick={() => handleDeleteRule(zr.id)}
                        className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 rounded cursor-pointer"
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
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Country Rate Overrides</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Fallback per-country rates when no vendor-specific zone matches destination.
            </p>
          </div>
          <button
            onClick={() => setShowAddCountryModal(true)}
            className="premium-bezel px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} />
            <span>Add Country Override</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl max-h-64 scrollbar-thin">
          <table className="w-full text-xs text-left border-collapse border-2 border-slate-300 dark:border-white/15">
            <thead className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-bold uppercase text-[10px] sticky top-0">
              <tr>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Country</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Per-kg Rate</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Docs Base Rate</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Estimated Transit</th>
                <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Status</th>
                <th className="px-3 py-2.5 text-right border-2 border-slate-300 dark:border-white/15">Actions</th>
              </tr>
            </thead>
            <tbody>
              {countryOverrides.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400 dark:text-slate-500 text-xs border-2 border-slate-300 dark:border-white/15">
                    No country overrides configured.
                  </td>
                </tr>
              ) : (
                countryOverrides.map((co) => (
                  <tr key={co.id} className="hover:bg-slate-50/5 dark:hover:bg-white">
                    <td className="px-3 py-2 font-bold text-slate-900 dark:text-white border-2 border-slate-300 dark:border-white/15">{co.country_name}</td>
                    <td className="px-3 py-2 font-mono font-bold text-slate-800 dark:text-white border-2 border-slate-300 dark:border-white/15">₹{co.per_kg_rate}/kg</td>
                    <td className="px-3 py-2 font-mono border-2 border-slate-300 dark:border-white/15">₹{co.documents_base_rate}</td>
                    <td className="px-3 py-2 text-slate-500 dark:text-slate-400 border-2 border-slate-300 dark:border-white/15">{co.estimated_days}</td>
                    <td className="px-3 py-2 border-2 border-slate-300 dark:border-white/15">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${co.is_active ? 'bg-emerald-100 text-emerald-800 dark:text-emerald-300' : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400'}`}>
                        {co.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right border-2 border-slate-300 dark:border-white/15">
                      <button
                        onClick={() => handleDeleteCountry(co.id)}
                        className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 rounded cursor-pointer"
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
            <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Target Zone *</span>
              <input
                type="text"
                required
                placeholder="e.g. Zone 8, US Lane"
                value={ruleForm.zone}
                onChange={(e) => setRuleForm({ ...ruleForm, zone: e.target.value })}
                className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Surcharge %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 10.0"
                  value={ruleForm.percentage_surcharge}
                  onChange={(e) => setRuleForm({ ...ruleForm, percentage_surcharge: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Per-kg Surcharge (₹)</span>
                <input
                  type="number"
                  step="1"
                  placeholder="e.g. 50"
                  value={ruleForm.per_kg_surcharge}
                  onChange={(e) => setRuleForm({ ...ruleForm, per_kg_surcharge: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Min Cost Floor (₹)</span>
                <input
                  type="number"
                  step="1"
                  placeholder="e.g. 600"
                  value={ruleForm.min_cost}
                  onChange={(e) => setRuleForm({ ...ruleForm, min_cost: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Margin Override %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 18.0"
                  value={ruleForm.margin_percentage}
                  onChange={(e) => setRuleForm({ ...ruleForm, margin_percentage: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddRuleModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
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
            <div className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Country *</span>
              <SearchableCountrySelect
                value={countryForm.country_name}
                onChange={(name) => setCountryForm({ ...countryForm, country_name: name })}
                placeholder="Search country..."
                showPopularShortcuts={true}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Per-kg Rate (₹) *</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="850"
                  value={countryForm.per_kg_rate}
                  onChange={(e) => setCountryForm({ ...countryForm, per_kg_rate: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Docs Base Rate (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  value={countryForm.documents_base_rate}
                  onChange={(e) => setCountryForm({ ...countryForm, documents_base_rate: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddCountryModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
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
    <div className="premium-bezel p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Customer Pricing Rules for {partner.name}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Specific client margins or discounts applying when {partner.name} is quoted.
          </p>
        </div>
        <button
          onClick={() => {
            setForm({ customer_id: '', customer_search: '', partner_code: partner.code, zone: '', margin_override_percentage: '', discount_percentage: '' });
            setShowAddModal(true);
          }}
          className="px-3 py-1.5 text-xs font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] rounded-xl shadow-sm flex items-center gap-1.5 cursor-pointer"
        >
          <Plus size={13} />
          <span>Add Customer Rule</span>
        </button>
      </div>

      {msg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
          msg.type === 'success' ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30' : 'bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-500/30'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">×</button>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl">
        <table className="w-full text-xs text-left border-collapse border-2 border-slate-300 dark:border-white/15">
          <thead className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 font-bold uppercase text-[10px]">
            <tr>
              <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Customer</th>
              <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Vendor</th>
              <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Zone</th>
              <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Margin Override %</th>
              <th className="px-3 py-2.5 border-2 border-slate-300 dark:border-white/15">Discount %</th>
              <th className="px-3 py-2.5 text-right border-2 border-slate-300 dark:border-white/15">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-slate-500 border-2 border-slate-300 dark:border-white/15">
                  No customer-specific rules configured for {partner.name}.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/5 dark:hover:bg-white">
                  <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white border-2 border-slate-300 dark:border-white/15">{getCustomerLabel(r.customer_id)}</td>
                  <td className="px-3 py-2 font-mono border-2 border-slate-300 dark:border-white/15">{r.partner_code || 'All Vendors'}</td>
                  <td className="px-3 py-2 border-2 border-slate-300 dark:border-white/15">{r.zone || 'All Zones'}</td>
                  <td className="px-3 py-2 font-bold text-emerald-800 dark:text-emerald-300 border-2 border-slate-300 dark:border-white/15">
                    {r.margin_override_percentage != null ? `${r.margin_override_percentage}%` : '—'}
                  </td>
                  <td className="px-3 py-2 font-bold text-sky-800 dark:text-sky-300 border-2 border-slate-300 dark:border-white/15">
                    {r.discount_percentage != null ? `${r.discount_percentage}%` : '—'}
                  </td>
                  <td className="px-3 py-2 text-right border-2 border-slate-300 dark:border-white/15">
                    <button
                      onClick={() => handleDelete(r.customer_id, r.id)}
                      className="p-1 text-slate-400 dark:text-slate-500 hover:text-rose-600 rounded cursor-pointer"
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

      {/* Add Customer Rule Modal */}
      {showAddModal && (
        <PortalModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          title="Add Customer Pricing Rule"
          maxWidth="max-w-md"
        >
          <form onSubmit={handleSaveRule} className="space-y-3 text-xs">
            <div className="relative flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <span>Customer Search *</span>
              <input
                type="text"
                value={form.customer_search}
                onChange={(e) => handleCustomerSearch(e.target.value)}
                placeholder="Type name or email to search..."
                className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                required={!form.customer_id}
              />
              {customerOptions.length > 0 && (
                <div className="premium-bezel absolute top-full left-0 right-0 z-20 mt-1 max-h-40 overflow-y-auto">
                  {customerOptions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setForm((p) => ({ ...p, customer_id: String(c.id), customer_search: `${c.full_name} (${c.email})` }));
                        setCustomerOptions([]);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50/5 dark:hover:bg-white border-b border-slate-100 dark:border-white/10 last:border-0 cursor-pointer"
                    >
                      <div className="font-bold text-slate-900 dark:text-white">{c.full_name}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">{c.email}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Vendor Code</span>
                <input
                  type="text"
                  value={form.partner_code}
                  onChange={(e) => setForm({ ...form, partner_code: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl uppercase font-mono"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Zone (leave blank = all)</span>
                <input
                  type="text"
                  placeholder="e.g. Zone 1"
                  value={form.zone}
                  onChange={(e) => setForm({ ...form, zone: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Margin Override %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 15.0"
                  value={form.margin_override_percentage}
                  onChange={(e) => setForm({ ...form, margin_override_percentage: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
              <label className="flex flex-col gap-1 font-semibold text-slate-700 dark:text-slate-300">
                <span>Discount %</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="e.g. 5.0"
                  value={form.discount_percentage}
                  onChange={(e) => setForm({ ...form, discount_percentage: e.target.value })}
                  className="px-3 py-2 bg-slate-50 dark:bg-white/5 border rounded-xl"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/10">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 font-semibold cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !form.customer_id}
                className="px-4 py-1.5 rounded-xl font-bold text-white bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] cursor-pointer transition-colors shadow-xs"
              >
                {submitting ? 'Saving...' : 'Save Rule'}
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
      <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-300 rounded-xl p-3.5 text-xs">
        <span className="font-bold">Legacy Lane Data</span> — not courier-vendor-scoped. Kept for fallback rate calculation and historical reference while remaining clients migrate.
      </div>

      <div className="premium-bezel p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Configured Destination Lanes ({lanes.length})</h3>
          <input
            type="text"
            placeholder="Filter lanes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 text-xs bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl w-48"
          />
        </div>

        <div className="space-y-2 max-h-96 overflow-y-auto scrollbar-thin">
          {filtered.map((lane) => (
            <div key={lane.id} className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden text-xs">
              <div
                onClick={() => toggleLane(lane.code)}
                className="p-3 bg-slate-50 dark:bg-white/5 hover:bg-slate-100/5 dark:hover:bg-white flex items-center justify-between cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  {expandedLane === lane.code ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span className="font-mono font-bold text-[var(--brand-hover)]">{lane.code}</span>
                  <span className="font-semibold text-slate-800 dark:text-white">{lane.name}</span>
                  {lane.carrier && <span className="px-2 py-0.5 rounded bg-slate-200 dark:bg-white/10 text-[10px]">{lane.carrier}</span>}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {lane.country_count} countries · {lane.slab_count} slabs
                </div>
              </div>

              {expandedLane === lane.code && (
                <div className="p-3 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[var(--bg-card)] space-y-3">
                  <div>
                    <div className="font-bold text-[11px] text-slate-600 dark:text-slate-300 mb-1">Mapped Countries:</div>
                    <div className="flex flex-wrap gap-1">
                      {(laneCountries[lane.code] || []).map((c) => (
                        <span key={c.id} className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 text-[11px]">
                          {c.country_name}
                        </span>
                      ))}
                      {(laneCountries[lane.code] || []).length === 0 && (
                        <span className="text-slate-400 dark:text-slate-500 italic">No countries mapped</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="font-bold text-[11px] text-slate-600 dark:text-slate-300 mb-1">Weight Slabs:</div>
                    <div className="flex flex-wrap gap-2">
                      {(laneSlabs[lane.code] || []).map((s) => (
                        <span key={s.id} className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/10 text-emerald-900 dark:text-emerald-300 border border-emerald-100 dark:border-emerald-500/20 font-mono text-[11px]">
                          Up to {s.upto_weight_kg}kg → ₹{s.rate_per_kg}/kg
                        </span>
                      ))}
                      {(laneSlabs[lane.code] || []).length === 0 && (
                        <span className="text-slate-400 dark:text-slate-500 italic">No slabs defined</span>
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
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {[
          { id: 'surcharges', label: 'Fuel, GST & Margin', scope: partner.code },
          { id: 'global', label: 'Global Defaults', scope: 'system' },
          { id: 'lane', label: 'Country/Lane', scope: partner.code },
          { id: 'customer', label: 'Customer Rules', scope: partner.code },
          { id: 'legacy', label: 'Legacy Lanes', scope: 'legacy' },
        ].map((chip) => {
          const isActive = activeChip === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => setActiveChip(chip.id as PricingRulesChip)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer border ${
                isActive
                  ? 'bg-[var(--brand-hover)] text-white border-[var(--brand-hover)] shadow-sm'
                  : 'bg-white dark:bg-[var(--bg-card)] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10 hover:bg-slate-50/5:bg-white hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{chip.label}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase tracking-wider ${
                  isActive
                    ? 'bg-white/20 dark:bg-white/10 text-white'
                    : chip.scope === 'system'
                    ? 'bg-amber-100 text-amber-800 dark:text-amber-300'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-500 dark:text-slate-400'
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
