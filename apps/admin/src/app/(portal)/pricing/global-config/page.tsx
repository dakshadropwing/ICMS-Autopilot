'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { pricingAdminApi } from '@/lib/api';
import { getApiBaseUrl } from '@/lib/api';
import PageIntro from '../../components/PageIntro';
import {
  Settings, Loader2, CheckCircle2, AlertTriangle, RefreshCw,
  Percent, Weight, Shield, Zap, Truck, Calculator,
} from 'lucide-react';

type AnyPricingConfig = Record<string, any>;

interface FieldDef {
  key: string;
  label: string;
  desc: string;
  step?: string;
  isMode?: boolean;
}

const SECTIONS: { title: string; icon: React.ElementType; color: string; fields: FieldDef[] }[] = [
  {
    title: 'Tax Configuration',
    icon: Percent,
    color: 'from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)]',
    fields: [
      { key: 'gst_percentage', label: 'GST %', desc: 'Applied on the final customer price', step: '0.1' },
      { key: 'gst_mode', label: 'GST Mode', desc: '"inclusive" = GST is baked in; "exclusive" = added on top', isMode: true },
      { key: 'fuel_surcharge_percentage', label: 'Fuel Surcharge %', desc: 'Percentage of base cost added as fuel levy', step: '0.1' },
    ],
  },
  {
    title: 'Weight Rules',
    icon: Weight,
    color: 'from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)]',
    fields: [
      { key: 'volumetric_divisor', label: 'Volumetric Divisor', desc: 'L × W × H ÷ divisor = vol. weight (typically 5000)', step: '100' },
      { key: 'min_chargeable_weight_kg', label: 'Min Chargeable Weight (kg)', desc: 'Floor applied before rate lookup', step: '0.1' },
      { key: 'weight_mismatch_threshold_pct', label: 'Mismatch Threshold %', desc: 'Variance before re-billing is triggered', step: '0.5' },
    ],
  },
  {
    title: 'Protected Price (Margin)',
    icon: Shield,
    color: 'from-emerald-500 to-emerald-600',
    fields: [
      { key: 'margin_percentage', label: 'Margin %', desc: 'Base + margin% floor', step: '0.1' },
      { key: 'margin_flat_inr', label: 'Margin Flat (₹)', desc: 'Base + fixed INR floor', step: '10' },
      { key: 'margin_per_kg_inr', label: 'Margin Per kg (₹)', desc: 'Base + per-kg × chargeable weight floor', step: '5' },
      { key: 'min_margin_floor_pct', label: 'Min Margin Floor %', desc: 'Below this → CEO approval required', step: '0.5' },
    ],
  },
  {
    title: 'Special Surcharges',
    icon: Zap,
    color: 'from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)]',
    fields: [
      { key: 'commercial_per_kg_inr', label: 'Commercial Per kg (₹)', desc: 'CSB-V commercial/export surcharge per kg', step: '1' },
      { key: 'commercial_cap_inr', label: 'Commercial Cap (₹)', desc: 'Max cap on commercial surcharge', step: '50' },
      { key: 'food_herbal_flat_inr', label: 'Food/Herbal Flat (₹)', desc: 'Flat surcharge for food & herbal items', step: '50' },
      { key: 'insurance_percentage', label: 'Insurance %', desc: '% of declared value charged for insurance', step: '0.1' },
    ],
  },
  {
    title: 'Pickup Executive Payout',
    icon: Truck,
    color: 'from-rose-500 to-rose-600',
    fields: [
      { key: 'pickup_payout_min_inr', label: 'Min Flat Payout (₹)', desc: 'Minimum flat payout to pickup exec', step: '5' },
      { key: 'pickup_payout_per_kg_inr', label: 'Payout Per kg (₹)', desc: 'Per-kg payout rate', step: '1' },
      { key: 'pickup_payout_pct', label: 'Payout % of Customer Price', desc: '% of total customer price as payout', step: '0.1' },
    ],
  },
];

export default function GlobalConfigPage() {
  const [config, setConfig] = useState<AnyPricingConfig>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [dirty, setDirty] = useState<AnyPricingConfig>({});
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('icms_token');
      const res = await fetch(`${getApiBaseUrl()}/api/pricing/config`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      setConfig(data);
      setUpdatedAt(data.updated_at || null);
    } catch {
      setMsg({ type: 'error', text: 'Failed to load pricing config.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleChange = (key: string, value: string | number) => {
    setConfig(prev => ({ ...prev, [key]: value }));
    setDirty(prev => ({ ...prev, [key]: value }));
  };

  const handleSave = async () => {
    if (Object.keys(dirty).length === 0) return;
    setSaving(true);
    setMsg(null);
    try {
      const token = localStorage.getItem('icms_token');
      await fetch(`${getApiBaseUrl()}/api/pricing/config`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(dirty),
      });
      setMsg({ type: 'success', text: 'Pricing config saved successfully.' });
      setDirty({});
      await load();
    } catch {
      setMsg({ type: 'error', text: 'Failed to save changes.' });
    } finally {
      setSaving(false);
    }
  };

  const hasDirty = Object.keys(dirty).length > 0;

  // Live protected-price preview
  const baseCost = 1000;
  const cw = 5;
  const mp = parseFloat(String(config.margin_percentage || 22));
  const mf = parseFloat(String(config.margin_flat_inr || 1200));
  const mpkg = parseFloat(String(config.margin_per_kg_inr || 150));
  const protectedPrice = Math.max(baseCost + (baseCost * mp / 100), baseCost + mf, baseCost + mpkg * cw);

  return (
    <div className="space-y-6">
      <PageIntro
        title="Global Pricing Config"
        description="Central rate engine parameters — GST, surcharges, margin formula, and payout rules. Changes apply to all new quotes immediately."
        icon={Settings}
      />

      {/* Header toolbar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          {updatedAt && (
            <span>Last updated: <strong className="text-slate-700">{new Date(updatedAt).toLocaleString('en-IN')}</strong></span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-all disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !hasDirty}
            className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[var(--brand-primary,#2C6E35)] rounded-lg hover:bg-[var(--brand-primary,#2C6E35)] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-sm shadow-indigo-200"
          >
            {saving ? <Loader2 size={12} className="animate-spin" /> : <CheckCircle2 size={12} />}
            {saving ? 'Saving…' : hasDirty ? `Save ${Object.keys(dirty).length} change${Object.keys(dirty).length > 1 ? 's' : ''}` : 'No changes'}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium border ${
          msg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          {msg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          {msg.text}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 size={24} className="animate-spin text-[var(--brand-dark,#1A4A22)]" />
        </div>
      ) : (
        <div className="grid gap-4">
          {SECTIONS.map(section => {
            const Icon = section.icon;
            return (
              <div key={section.title} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-100 flex items-center gap-3">
                  <div className={`w-7 h-7 rounded-lg bg-gradient-to-br ${section.color} flex items-center justify-center shadow-sm`}>
                    <Icon size={14} className="text-white" />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{section.title}</h3>
                  {section.fields.some(f => dirty[f.key] !== undefined) && (
                    <span className="ml-auto px-2 py-0.5 rounded-full bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] text-[10px] font-bold uppercase tracking-wider">
                      Modified
                    </span>
                  )}
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {section.fields.map(field => {
                    const val = config[field.key];
                    const isDirtyField = dirty[field.key] !== undefined;
                    return (
                      <label key={field.key} className="flex flex-col gap-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-xs font-semibold ${isDirtyField ? 'text-[var(--brand-dark,#1A4A22)]' : 'text-slate-700'}`}>
                            {field.label}
                          </span>
                          {isDirtyField && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-primary,#2C6E35)] flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 leading-tight">{field.desc}</p>
                        {field.isMode ? (
                          <select
                            value={String(val ?? 'inclusive')}
                            onChange={e => handleChange(field.key, e.target.value)}
                            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all cursor-pointer"
                          >
                            <option value="inclusive">inclusive (GST baked in)</option>
                            <option value="exclusive">exclusive (GST added on top)</option>
                          </select>
                        ) : (
                          <input
                            type="number"
                            step={field.step ?? '0.01'}
                            value={val ?? ''}
                            onChange={e => handleChange(field.key, parseFloat(e.target.value) || 0)}
                            className={`px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold text-slate-900 focus:bg-white focus:border-[var(--brand-tint-border,#C6E6C9)] focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/20 outline-none transition-all ${
                              isDirtyField ? 'border-[var(--brand-tint-border,#C6E6C9)] bg-[var(--brand-light,#EAF5EB)]/30' : 'border-slate-200'
                            }`}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Protected Price Preview */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-5 text-white">
            <div className="flex items-center gap-2 mb-4">
              <Calculator size={16} className="text-emerald-300" />
              <h3 className="text-sm font-bold">Protected Price Live Preview</h3>
              <span className="ml-auto text-[11px] text-slate-400">Base cost ₹{baseCost} · {cw}kg</span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: 'Base + Margin %', value: baseCost + (baseCost * mp / 100) },
                { label: 'Base + Flat ₹', value: baseCost + mf },
                { label: 'Base + Per-kg', value: baseCost + mpkg * cw },
              ].map(opt => (
                <div
                  key={opt.label}
                  className={`p-3 rounded-xl border text-center ${
                    opt.value === protectedPrice
                      ? 'bg-[var(--brand-primary,#2C6E35)]/30 border-[var(--brand-tint-border,#C6E6C9)]/50 ring-1 ring-[var(--brand-tint-border,#C6E6C9)]'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  <div className="text-[10px] text-slate-400 mb-1">{opt.label}</div>
                  <div className={`text-lg font-bold ${opt.value === protectedPrice ? 'text-emerald-300' : 'text-white/60'}`}>
                    ₹{opt.value.toFixed(0)}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between bg-white/10 rounded-xl p-3">
              <span className="text-sm text-slate-300">Protected Price = <span className="font-mono">max(three options)</span></span>
              <span className="text-xl font-black text-white">₹{protectedPrice.toFixed(0)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
