'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  deliveryPartnersApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  PartnerZoneRule,
  ImportResult,
} from '@/lib/api';
import { CANONICAL_COUNTRIES, resolveCanonicalCountry } from '@/lib/countries';
import SearchableCountrySelect from './SearchableCountrySelect';
import {
  Truck, Upload, Loader2, RefreshCw, Trash2, Plus, ChevronDown, ChevronRight,
  AlertTriangle, CheckCircle2,
} from 'lucide-react';
import PageIntro from './PageIntro';

// Alphabetical by label so the dropdown doesn't force an admin to scan for
// the right option — DOC/PARCEL still drive the live quote engine's
// document-vs-parcel split; the rest let a rate card that genuinely prices
// by item type be entered and tracked without inventing a new column.
const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'CLOTHING', label: 'Clothing' },
  { value: 'DOC', label: 'Documents' },
  { value: 'ELECTRONICS', label: 'Electronics' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PARCEL', label: 'Parcel (general)' },
].sort((a, b) => a.label.localeCompare(b.label));

function NumberField({
  label, value, onChange, step = '0.01',
}: { label: string; value: number | null | undefined; onChange: (v: number) => void; step?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold text-[#565C56]">
      {label}
      <input
        type="number"
        step={step}
        value={value ?? ''}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm font-medium text-[#171A17] focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)]/30"
      />
    </label>
  );
}

function PartnerCard({ partner, onChange }: { partner: DeliveryPartner; onChange: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(partner);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [zones, setZones] = useState<PartnerZone[]>([]);
  const [slabs, setSlabs] = useState<PartnerRateSlab[]>([]);
  const [zoneQuery, setZoneQuery] = useState('');
  const [newZone, setNewZone] = useState({ match_type: 'COUNTRY', match_value: '', country: '', zone: '', service: '' });
  const [newSlab, setNewSlab] = useState({
    zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
    base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
    service: '', category: 'PARCEL', effective_from: '', effective_to: '',
  });
  const [slabError, setSlabError] = useState('');
  
  const [zoneRules, setZoneRules] = useState<PartnerZoneRule[]>([]);
  const [newZoneRule, setNewZoneRule] = useState({
    zone: '',
    percentage_surcharge: '',
    per_kg_surcharge: '',
    min_cost: '',
    margin_percentage: '',
  });
  const [zoneRuleError, setZoneRuleError] = useState('');

  useEffect(() => setDraft(partner), [partner]);

  const loadTables = useCallback(async () => {
    const [z, s, zr] = await Promise.all([
      deliveryPartnersApi.listZones(partner.code, { q: zoneQuery || undefined, limit: 50 }),
      deliveryPartnersApi.listSlabs(partner.code, { limit: 50 }),
      deliveryPartnersApi.listZoneRules(partner.code),
    ]);
    setZones(z.rows);
    setSlabs(s.rows);
    setZoneRules(zr);
  }, [partner.code, zoneQuery]);

  useEffect(() => {
    if (expanded) loadTables();
  }, [expanded, loadTables]);

  const save = async () => {
    setSaving(true);
    try {
      await deliveryPartnersApi.update(partner.code, {
        is_active: draft.is_active,
        fuel_percentage: draft.fuel_percentage,
        gst_percentage: draft.gst_percentage,
        awb_fee: draft.awb_fee,
        covid_surcharge: draft.covid_surcharge,
        percentage_surcharge: draft.percentage_surcharge,
        per_kg_surcharge: draft.per_kg_surcharge,
        margin_percentage: draft.margin_percentage,
        margin_flat_inr: draft.margin_flat_inr,
        margin_per_kg_inr: draft.margin_per_kg_inr,
        min_chargeable_weight_kg: draft.min_chargeable_weight_kg,
        min_cost: draft.min_cost,
        derived_multiplier: draft.derived_multiplier,
        estimated_days: draft.estimated_days,
      });
      onChange();
    } finally {
      setSaving(false);
    }
  };

  const handleFile = async (file: File, dryRun: boolean) => {
    setImporting(true);
    setImportResult(null);
    try {
      const result = await deliveryPartnersApi.importRateCard(partner.code, file, dryRun);
      setImportResult(result);
      if (!dryRun) {
        onChange();
        loadTables();
      }
    } catch (e: any) {
      setImportResult({ dry_run: dryRun, warnings: [e?.message || 'Import failed'] });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-[0_2px_12px_-4px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between p-5 text-left"
      >
        <div className="flex items-center gap-3">
          {expanded ? <ChevronDown size={18} className="text-gray-400" /> : <ChevronRight size={18} className="text-gray-400" />}
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#171A17]">{partner.name}</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">{partner.code}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${partner.pricing_mode === 'RATE_CARD' ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]'}`}>
                {partner.pricing_mode === 'RATE_CARD' ? 'Rate Card' : `Derived off ${partner.derived_reference}`}
              </span>
              {!partner.is_active && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">Inactive</span>}
            </div>
            <p className="text-xs font-medium text-[#565C56] mt-0.5">
              {partner.zone_count} zones · {partner.slab_count} rate slabs
            </p>
          </div>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-gray-100 p-5 space-y-6">
          {/* Config */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56] mb-3">Pricing Rubric</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <NumberField label="Fuel %" value={draft.fuel_percentage} onChange={(v) => setDraft({ ...draft, fuel_percentage: v })} />
              <NumberField label="GST % (blank = global)" value={draft.gst_percentage} onChange={(v) => setDraft({ ...draft, gst_percentage: v })} />
              <NumberField label="AWB Fee (INR)" value={draft.awb_fee} onChange={(v) => setDraft({ ...draft, awb_fee: v })} />
              <NumberField label="COVID/Emergency (INR)" value={draft.covid_surcharge} onChange={(v) => setDraft({ ...draft, covid_surcharge: v })} />
              <NumberField label="Percentage Surcharge %" value={draft.percentage_surcharge} onChange={(v) => setDraft({ ...draft, percentage_surcharge: v })} />
              <NumberField label="Per-KG Surcharge (INR)" value={draft.per_kg_surcharge} onChange={(v) => setDraft({ ...draft, per_kg_surcharge: v })} />
              <NumberField label="Min Weight Gate (KG)" value={draft.min_chargeable_weight_kg} onChange={(v) => setDraft({ ...draft, min_chargeable_weight_kg: v })} />
              <NumberField label="Min Cost Gate (INR)" value={draft.min_cost} onChange={(v) => setDraft({ ...draft, min_cost: v })} />
              <NumberField label="Margin % (blank = global)" value={draft.margin_percentage} onChange={(v) => setDraft({ ...draft, margin_percentage: v })} />
              <NumberField label="Margin flat (INR)" value={draft.margin_flat_inr} onChange={(v) => setDraft({ ...draft, margin_flat_inr: v })} />
              <NumberField label="Margin per kg (INR)" value={draft.margin_per_kg_inr} onChange={(v) => setDraft({ ...draft, margin_per_kg_inr: v })} />
              {partner.pricing_mode === 'DERIVED' && (
                <NumberField label="Multiplier vs reference" value={draft.derived_multiplier} onChange={(v) => setDraft({ ...draft, derived_multiplier: v })} />
              )}
            </div>
            <div className="flex items-center gap-3 mt-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-[#565C56]">
                <input type="checkbox" checked={draft.is_active} onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })} />
                Active (shown in customer quotes)
              </label>
              <button
                onClick={save}
                disabled={saving}
                className="ml-auto px-4 py-2 bg-[#171A17] hover:bg-black text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {saving && <Loader2 size={14} className="animate-spin" />}
                Save Rubric
              </button>
            </div>
          </div>

          {/* Import */}
          {partner.pricing_mode === 'RATE_CARD' && (
            <div className="border-t border-gray-100 pt-5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56] mb-3">Rule-Based Import</h4>
              <p className="text-xs text-[#565C56] mb-3">
                Upload {partner.code}'s own rate sheet (xlsx/pdf). It's parsed by weight, country and zone —
                dry-run first to preview, then commit.
              </p>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="px-4 py-2 bg-white border border-gray-200 rounded-lg text-xs font-bold text-[#171A17] cursor-pointer hover:bg-gray-50 flex items-center gap-2">
                  <Upload size={14} />
                  Dry-run preview
                  <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0], true)} />
                </label>
                <label className="px-4 py-2 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] text-white rounded-lg text-xs font-bold cursor-pointer flex items-center gap-2">
                  <Upload size={14} />
                  Import & Commit
                  <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0], false)} />
                </label>
                {importing && <Loader2 size={16} className="animate-spin text-gray-400" />}
              </div>
              {importResult && (
                <div className="mt-3 p-3 bg-gray-50 rounded-lg text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#171A17]">
                    {importResult.warnings.length === 0 ? <CheckCircle2 size={14} className="text-emerald-600" /> : <AlertTriangle size={14} className="text-[var(--brand-dark,#1A4A22)]" />}
                    {importResult.dry_run ? 'Preview' : 'Imported'}:{' '}
                    {importResult.zones_found ?? importResult.zones_imported ?? 0} zones,{' '}
                    {importResult.slabs_found ?? importResult.slabs_imported ?? 0} slabs
                  </div>
                  {importResult.warnings.map((w, i) => (
                    <div key={i} className="text-[var(--brand-dark,#1A4A22)]">⚠ {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Zones */}
          <div className="border-t border-gray-100 pt-5">
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56]">Country / Zone Map ({zones.length}+)</h4>
              <div className="flex items-center gap-2">
                <input
                  placeholder="search country..."
                  value={zoneQuery}
                  onChange={(e) => setZoneQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && loadTables()}
                  className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs w-40"
                />
                <button onClick={loadTables} className="p-1.5 border border-gray-200 rounded-lg hover:bg-gray-50">
                  <RefreshCw size={13} />
                </button>
              </div>
            </div>
            <div className="max-h-52 overflow-y-auto border border-gray-100 rounded-lg divide-y divide-gray-50">
              {zones.map((z) => (
                <div key={z.id} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span className="font-medium text-[#171A17]">{z.country || z.match_value} {z.match_type !== 'COUNTRY' ? `(${z.match_value})` : ''}</span>
                  <span className="text-[#565C56]">{z.match_type} · {z.service || '—'}</span>
                  <span className="font-bold text-[#171A17]">Zone {z.zone}</span>
                  <button onClick={() => deliveryPartnersApi.deleteZone(z.id).then(loadTables)} className="text-red-500 hover:text-red-700">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {zones.length === 0 && <div className="p-3 text-xs text-gray-400">No zones yet.</div>}
            </div>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <select
                value={newZone.match_type}
                onChange={(e) => setNewZone({ ...newZone, match_type: e.target.value })}
                className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs bg-white"
              >
                <option value="COUNTRY">Country</option>
                <option value="POSTCODE_PREFIX">Postcode Prefix</option>
                <option value="POSTCODE_RANGE">Postcode Range</option>
              </select>
              {newZone.match_type !== 'COUNTRY' && (
                <div className="w-48">
                  <SearchableCountrySelect
                    value={newZone.country}
                    onChange={(name) => setNewZone({ ...newZone, country: name })}
                    placeholder="Target Country..."
                  />
                </div>
              )}
              {newZone.match_type === 'COUNTRY' ? (
                <div className="w-56">
                  <SearchableCountrySelect
                    value={newZone.match_value}
                    onChange={(name) => setNewZone({ ...newZone, match_value: name })}
                    placeholder="Select Country..."
                  />
                </div>
              ) : (
                <input
                  placeholder="postcode prefix/range"
                  value={newZone.match_value}
                  onChange={(e) => setNewZone({ ...newZone, match_value: e.target.value })}
                  className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-36 font-mono"
                />
              )}
              <input placeholder="zone" value={newZone.zone} onChange={(e) => setNewZone({ ...newZone, zone: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input placeholder="service (opt)" value={newZone.service} onChange={(e) => setNewZone({ ...newZone, service: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-28" />
              <button
                onClick={async () => {
                  if (!newZone.match_value || !newZone.zone) return;
                  const rawCountry = newZone.match_type === 'COUNTRY' ? newZone.match_value.trim() : newZone.country.trim();
                  const canonical = resolveCanonicalCountry(rawCountry);
                  const canonicalName = canonical ? canonical.name : rawCountry;
                  await deliveryPartnersApi.createZone(partner.code, {
                    match_type: newZone.match_type,
                    match_value: newZone.match_type === 'COUNTRY' ? canonicalName : newZone.match_value.trim(),
                    country: canonicalName,
                    zone: newZone.zone.trim(),
                    service: newZone.service?.trim() || undefined,
                  } as any);
                  setNewZone({ match_type: 'COUNTRY', match_value: '', country: '', zone: '', service: '' });
                  loadTables();
                  onChange();
                }}
                className="px-3 py-1.5 bg-[#171A17] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add
              </button>
            </div>
          </div>

          {/* Slabs */}
          <div className="border-t border-gray-100 pt-5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56] mb-3">Weight Slabs (vendor cost)</h4>
            <div className="max-h-52 overflow-y-auto border border-gray-100 rounded-lg divide-y divide-gray-50">
              {slabs.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-3 py-1.5 text-xs gap-2">
                  <span className="font-bold text-[#171A17] shrink-0">Zone {s.zone}</span>
                  <span className="text-[#565C56] shrink-0">{s.category} · {s.service || 'any'}</span>
                  <span className="shrink-0">{s.from_weight_kg > 0 ? `${s.from_weight_kg}–` : 'up to '}{s.upto_weight_kg}kg</span>
                  <span className="font-bold shrink-0">
                    {s.rate_basis === 'FLAT' ? `₹${s.rate}` : s.rate_basis === 'PER_KG' ? `₹${s.rate}/kg` : `+₹${s.rate}/step`}
                  </span>
                  <span className="px-1.5 py-0.5 bg-gray-100 rounded text-[9px] font-bold uppercase text-gray-700">{s.rate_basis}</span>
                  {s.min_charge && <span className="text-[10px] text-amber-700 font-semibold">min ₹{s.min_charge}</span>}
                  {(s.effective_from || s.effective_to) && (
                    <span className="text-[10px] text-[var(--brand-dark,#1A4A22)] font-semibold shrink-0">
                      {s.effective_from ? new Date(s.effective_from).toLocaleDateString() : '…'}
                      {' → '}
                      {s.effective_to ? new Date(s.effective_to).toLocaleDateString() : '…'}
                    </span>
                  )}
                  <button onClick={() => deliveryPartnersApi.deleteSlab(s.id).then(loadTables)} className="text-red-500 hover:text-red-700 ml-auto shrink-0">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {slabs.length === 0 && <div className="p-3 text-xs text-gray-400">No slabs yet.</div>}
            </div>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <input placeholder="zone *" value={newSlab.zone} onChange={(e) => setNewSlab({ ...newSlab, zone: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input type="number" min="0" step="0.1" placeholder="from kg" title="Lower bound (exclusive), defaults to 0" value={newSlab.from_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, from_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input type="number" min="0.001" step="0.1" placeholder="up to kg *" value={newSlab.upto_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, upto_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              <input type="number" min="0" step="0.01" placeholder={newSlab.rate_basis === 'FLAT' ? 'rate ₹ *' : newSlab.rate_basis === 'PER_KG' ? '₹/kg *' : '+₹/step *'} value={newSlab.rate} onChange={(e) => setNewSlab({ ...newSlab, rate: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              <select value={newSlab.rate_basis} onChange={(e) => setNewSlab({ ...newSlab, rate_basis: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs font-semibold">
                <option value="FLAT">FLAT (total)</option>
                <option value="PER_KG">PER_KG</option>
                <option value="INCREMENTAL_PER_KG">INCREMENTAL_PER_KG</option>
              </select>
              {newSlab.rate_basis === 'INCREMENTAL_PER_KG' && (
                <>
                  <input type="number" min="0" step="0.01" placeholder="base charge ₹" value={newSlab.base_rate} onChange={(e) => setNewSlab({ ...newSlab, base_rate: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-24" />
                  <input type="number" min="0" step="0.1" placeholder="base wt kg" value={newSlab.base_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, base_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
                  <input type="number" min="0.001" step="0.1" placeholder="step kg (1.0)" value={newSlab.increment_step_kg} onChange={(e) => setNewSlab({ ...newSlab, increment_step_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
                </>
              )}
              {newSlab.rate_basis === 'PER_KG' && (
                <input type="number" min="0" step="0.1" placeholder="min wt kg" value={newSlab.min_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, min_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              )}
              <input type="number" min="0" step="0.01" placeholder="min charge ₹" value={newSlab.min_charge} onChange={(e) => setNewSlab({ ...newSlab, min_charge: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-24" />
              <select value={newSlab.category} onChange={(e) => setNewSlab({ ...newSlab, category: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs">
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              <input placeholder="service (optional)" value={newSlab.service} onChange={(e) => setNewSlab({ ...newSlab, service: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-28" />
              <button
                onClick={async () => {
                  setSlabError('');
                  const from = parseFloat(newSlab.from_weight_kg || '0');
                  const upto = parseFloat(newSlab.upto_weight_kg);
                  const rate = parseFloat(newSlab.rate);
                  if (!newSlab.zone || !newSlab.upto_weight_kg || newSlab.rate === '' || isNaN(rate)) return;
                  if (from < 0 || upto <= 0 || rate < 0) {
                    setSlabError('Weights and rates cannot be negative.');
                    return;
                  }
                  if (newSlab.base_rate !== '' && parseFloat(newSlab.base_rate) < 0) {
                    setSlabError('Base charge cannot be negative.');
                    return;
                  }
                  if (newSlab.min_charge !== '' && parseFloat(newSlab.min_charge) < 0) {
                    setSlabError('Min charge cannot be negative.');
                    return;
                  }
                  if (newSlab.min_weight_kg !== '' && parseFloat(newSlab.min_weight_kg) < 0) {
                    setSlabError('Min weight cannot be negative.');
                    return;
                  }
                  if (newSlab.increment_step_kg !== '' && parseFloat(newSlab.increment_step_kg) <= 0) {
                    setSlabError('Increment step must be greater than 0.');
                    return;
                  }
                  if (upto <= from) { setSlabError('"Up to kg" must be greater than "from kg".'); return; }
                  try {
                    await deliveryPartnersApi.createSlab(partner.code, {
                      zone: newSlab.zone,
                      from_weight_kg: from,
                      upto_weight_kg: upto,
                      rate,
                      rate_basis: newSlab.rate_basis,
                      base_rate: newSlab.base_rate !== '' && !isNaN(parseFloat(newSlab.base_rate)) ? parseFloat(newSlab.base_rate) : null,
                      base_weight_kg: newSlab.base_weight_kg !== '' && !isNaN(parseFloat(newSlab.base_weight_kg)) ? parseFloat(newSlab.base_weight_kg) : null,
                      increment_step_kg: newSlab.increment_step_kg !== '' && !isNaN(parseFloat(newSlab.increment_step_kg)) ? parseFloat(newSlab.increment_step_kg) : 1.0,
                      min_charge: newSlab.min_charge !== '' && !isNaN(parseFloat(newSlab.min_charge)) ? parseFloat(newSlab.min_charge) : null,
                      min_weight_kg: newSlab.min_weight_kg !== '' && !isNaN(parseFloat(newSlab.min_weight_kg)) ? parseFloat(newSlab.min_weight_kg) : null,
                      service: newSlab.service,
                      category: newSlab.category,
                      effective_from: newSlab.effective_from || undefined,
                      effective_to: newSlab.effective_to || undefined,
                    } as any);
                    setNewSlab({
                      zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
                      base_rate: '', base_weight_kg: '', increment_step_kg: '1.0', min_charge: '', min_weight_kg: '',
                      service: '', category: 'PARCEL', effective_from: '', effective_to: '',
                    });
                    loadTables();
                    onChange();
                  } catch (e: any) {
                    setSlabError(e?.message || 'Failed to add rate slab.');
                  }
                }}
                className="px-3 py-1.5 bg-[#171A17] text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus size={13} /> Add Slab
              </button>
            </div>
            {slabError && <p className="text-xs text-red-600 font-semibold mt-2">{slabError}</p>}
          </div>

          {/* Zone Rules */}
          <div className="border-t border-gray-100 pt-5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56] mb-3">Zone-Specific Surcharges & Margins</h4>
            <div className="max-h-52 overflow-y-auto border border-gray-100 rounded-lg divide-y divide-gray-50">
              {zoneRules.map((zr) => (
                <div key={zr.id} className="flex items-center justify-between px-3 py-2 text-xs gap-4">
                  <span className="font-bold text-[#171A17] w-16">Zone {zr.zone}</span>
                  <div className="flex-1 flex flex-wrap gap-x-4 gap-y-1">
                    {zr.percentage_surcharge !== null && <span><span className="text-gray-500">Pct Surcharge:</span> {zr.percentage_surcharge}%</span>}
                    {zr.per_kg_surcharge !== null && <span><span className="text-gray-500">Per-KG Surcharge:</span> ₹{zr.per_kg_surcharge}</span>}
                    {zr.min_cost !== null && <span><span className="text-gray-500">Min Cost:</span> ₹{zr.min_cost}</span>}
                    {zr.margin_percentage !== null && <span><span className="text-gray-500">Margin:</span> {zr.margin_percentage}%</span>}
                  </div>
                  <button onClick={() => deliveryPartnersApi.deleteZoneRule(zr.id).then(loadTables)} className="text-red-500 hover:text-red-700 ml-auto shrink-0">
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {zoneRules.length === 0 && <div className="p-3 text-xs text-gray-400">No zone-specific rules yet.</div>}
            </div>
            
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <input placeholder="Zone" value={newZoneRule.zone} onChange={(e) => setNewZoneRule({ ...newZoneRule, zone: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input placeholder="Pct Surcharge %" type="number" value={newZoneRule.percentage_surcharge} onChange={(e) => setNewZoneRule({ ...newZoneRule, percentage_surcharge: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-28" />
              <input placeholder="Per-KG Surcharge ₹" type="number" value={newZoneRule.per_kg_surcharge} onChange={(e) => setNewZoneRule({ ...newZoneRule, per_kg_surcharge: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-32" />
              <input placeholder="Min Cost Gate ₹" type="number" value={newZoneRule.min_cost} onChange={(e) => setNewZoneRule({ ...newZoneRule, min_cost: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-28" />
              <input placeholder="Margin %" type="number" value={newZoneRule.margin_percentage} onChange={(e) => setNewZoneRule({ ...newZoneRule, margin_percentage: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-24" />
              
              <button
                onClick={async () => {
                  setZoneRuleError('');
                  if (!newZoneRule.zone) return;
                  try {
                    await deliveryPartnersApi.createZoneRule(partner.code, {
                      zone: newZoneRule.zone,
                      percentage_surcharge: newZoneRule.percentage_surcharge ? parseFloat(newZoneRule.percentage_surcharge) : null,
                      per_kg_surcharge: newZoneRule.per_kg_surcharge ? parseFloat(newZoneRule.per_kg_surcharge) : null,
                      min_cost: newZoneRule.min_cost ? parseFloat(newZoneRule.min_cost) : null,
                      margin_percentage: newZoneRule.margin_percentage ? parseFloat(newZoneRule.margin_percentage) : null,
                    } as any);
                    setNewZoneRule({ zone: '', percentage_surcharge: '', per_kg_surcharge: '', min_cost: '', margin_percentage: '' });
                    loadTables();
                  } catch (e: any) {
                    setZoneRuleError(e?.message || 'Failed to add zone rule.');
                  }
                }}
                className="px-3 py-1.5 bg-[#171A17] text-white rounded-lg text-xs font-bold flex items-center gap-1 ml-auto"
              >
                <Plus size={13} /> Add Rule
              </button>
            </div>
            {zoneRuleError && <p className="text-xs text-red-600 font-semibold mt-2">{zoneRuleError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DeliveryPartnersSection() {
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');

  const [seedingDoc, setSeedingDoc] = useState(false);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPartners(await deliveryPartnersApi.list());
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setPartners([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSeedFromDoc = async () => {
    setSeedingDoc(true);
    setSeedMsg(null);
    try {
      const res = await deliveryPartnersApi.seedFromDoc();
      setSeedMsg(res.message || 'Successfully seeded rate sheets from /doc');
      load();
    } catch (err: any) {
      setSeedMsg(`Seeding failed: ${err?.message || 'Error parsing files'}`);
    } finally {
      setSeedingDoc(false);
    }
  };

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      <PageIntro
        icon={Truck}
        title="Delivery Partners"
        description="Manage each courier's rate cards, zones, and rate-sheet imports so quotes reflect that partner's own pricing rules."
        stat={`${partners.length} partners`}
        actions={
          <div className="flex items-center gap-2">
            <button
              onClick={handleSeedFromDoc}
              disabled={seedingDoc}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {seedingDoc ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              <span>Seed Rate Cards from /doc</span>
            </button>
            <button onClick={load} className="btn-outline">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        }
      />

      {seedMsg && (
        <div className={`p-4 rounded-xl text-xs font-bold animate-in ${seedMsg.includes('failed') ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
          {seedMsg}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-[0_2px_12px_-4px_rgba(0,0,0,0.05)] border border-gray-100 p-5">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[#565C56] mb-3">Add Partner</h4>
        <div className="flex items-center gap-3 flex-wrap">
          <input placeholder="Code (e.g. SKYNET)" value={newCode} onChange={(e) => setNewCode(e.target.value.toUpperCase())} className="px-3 py-2 border border-gray-200 rounded-lg text-sm w-40" />
          <input placeholder="Display name" value={newName} onChange={(e) => setNewName(e.target.value)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm w-56" />
          <select value={newMode} onChange={(e) => setNewMode(e.target.value as any)} className="px-3 py-2 border border-gray-200 rounded-lg text-sm">
            <option value="RATE_CARD">Rate Card (own sheet)</option>
            <option value="DERIVED">Derived (multiplier off another partner)</option>
          </select>
          <button
            disabled={creating || !newCode || !newName}
            onClick={async () => {
              setCreating(true);
              try {
                await deliveryPartnersApi.create(newCode, newName, newMode);
                setNewCode(''); setNewName('');
                load();
              } finally { setCreating(false); }
            }}
            className="px-4 py-2 bg-[#171A17] hover:bg-black text-white rounded-lg text-xs font-bold disabled:opacity-50 flex items-center gap-2"
          >
            {creating && <Loader2 size={14} className="animate-spin" />}
            <Plus size={14} /> Add Partner
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-10 flex items-center justify-center text-gray-400"><Loader2 className="animate-spin" /></div>
      ) : (
        <div className="space-y-4">
          {partners.map((p) => (
            <PartnerCard key={p.code} partner={p} onChange={load} />
          ))}
        </div>
      )}
    </div>
  );
}
