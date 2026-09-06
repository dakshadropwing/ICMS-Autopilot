'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  deliveryPartnersApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  ImportResult,
} from '@/lib/api';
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
        className="px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm font-medium text-[#171A17] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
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
  const [newZone, setNewZone] = useState({ match_value: '', zone: '', service: '' });
  const [newSlab, setNewSlab] = useState({
    zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT',
    service: '', category: 'PARCEL', effective_from: '', effective_to: '',
  });
  const [slabError, setSlabError] = useState('');

  useEffect(() => setDraft(partner), [partner]);

  const loadTables = useCallback(async () => {
    const [z, s] = await Promise.all([
      deliveryPartnersApi.listZones(partner.code, { q: zoneQuery || undefined, limit: 50 }),
      deliveryPartnersApi.listSlabs(partner.code, { limit: 50 }),
    ]);
    setZones(z.rows);
    setSlabs(s.rows);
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
        margin_percentage: draft.margin_percentage,
        margin_flat_inr: draft.margin_flat_inr,
        margin_per_kg_inr: draft.margin_per_kg_inr,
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
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${partner.pricing_mode === 'RATE_CARD' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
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
                <label className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold cursor-pointer flex items-center gap-2">
                  <Upload size={14} />
                  Import & Commit
                  <input type="file" className="hidden" onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0], false)} />
                </label>
                {importing && <Loader2 size={16} className="animate-spin text-gray-400" />}
              </div>
              {importResult && (
                <div className="mt-3 p-3 bg-gray-50 rounded-lg text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-[#171A17]">
                    {importResult.warnings.length === 0 ? <CheckCircle2 size={14} className="text-emerald-600" /> : <AlertTriangle size={14} className="text-amber-600" />}
                    {importResult.dry_run ? 'Preview' : 'Imported'}:{' '}
                    {importResult.zones_found ?? importResult.zones_imported ?? 0} zones,{' '}
                    {importResult.slabs_found ?? importResult.slabs_imported ?? 0} slabs
                  </div>
                  {importResult.warnings.map((w, i) => (
                    <div key={i} className="text-amber-700">⚠ {w}</div>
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
                  <span className="font-medium text-[#171A17]">{z.match_value}</span>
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
              <input placeholder="country/postcode" value={newZone.match_value} onChange={(e) => setNewZone({ ...newZone, match_value: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-36" />
              <input placeholder="zone" value={newZone.zone} onChange={(e) => setNewZone({ ...newZone, zone: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              <input placeholder="service (optional)" value={newZone.service} onChange={(e) => setNewZone({ ...newZone, service: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-32" />
              <button
                onClick={async () => {
                  if (!newZone.match_value || !newZone.zone) return;
                  await deliveryPartnersApi.createZone(partner.code, newZone as any);
                  setNewZone({ match_value: '', zone: '', service: '' });
                  loadTables();
                  onChange();
                }}
                className="px-3 py-1.5 bg-[#171A17] text-white rounded-lg text-xs font-bold flex items-center gap-1"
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
                  <span className="font-bold shrink-0">₹{s.rate} {s.rate_basis === 'PER_KG' || s.rate_basis === 'INCREMENTAL_PER_KG' ? '/kg' : ''}</span>
                  {(s.effective_from || s.effective_to) && (
                    <span className="text-[10px] text-blue-600 font-semibold shrink-0">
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
              <input placeholder="zone" value={newSlab.zone} onChange={(e) => setNewSlab({ ...newSlab, zone: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input placeholder="from kg" title="Lower bound (exclusive), defaults to 0" value={newSlab.from_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, from_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-16" />
              <input placeholder="up to kg" value={newSlab.upto_weight_kg} onChange={(e) => setNewSlab({ ...newSlab, upto_weight_kg: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              <input placeholder="rate" value={newSlab.rate} onChange={(e) => setNewSlab({ ...newSlab, rate: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-20" />
              <select value={newSlab.rate_basis} onChange={(e) => setNewSlab({ ...newSlab, rate_basis: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs">
                <option value="FLAT">FLAT (total)</option>
                <option value="PER_KG">PER_KG</option>
                <option value="INCREMENTAL_PER_KG">INCREMENTAL_PER_KG</option>
              </select>
              <select value={newSlab.category} onChange={(e) => setNewSlab({ ...newSlab, category: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs">
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              <input placeholder="service (optional)" value={newSlab.service} onChange={(e) => setNewSlab({ ...newSlab, service: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs w-28" />
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-[#565C56]">
                Effective from
                <input type="date" value={newSlab.effective_from} onChange={(e) => setNewSlab({ ...newSlab, effective_from: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs" />
              </label>
              <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-[#565C56]">
                Effective to
                <input type="date" value={newSlab.effective_to} onChange={(e) => setNewSlab({ ...newSlab, effective_to: e.target.value })} className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs" />
              </label>
              <button
                onClick={async () => {
                  setSlabError('');
                  const from = parseFloat(newSlab.from_weight_kg || '0');
                  const upto = parseFloat(newSlab.upto_weight_kg);
                  const rate = parseFloat(newSlab.rate);
                  if (!newSlab.zone || !newSlab.upto_weight_kg || !newSlab.rate) return;
                  if (upto <= from) { setSlabError('"Up to kg" must be greater than "from kg".'); return; }
                  if (newSlab.effective_from && newSlab.effective_to && newSlab.effective_to <= newSlab.effective_from) {
                    setSlabError('"Effective to" must be after "Effective from".'); return;
                  }
                  try {
                    await deliveryPartnersApi.createSlab(partner.code, {
                      zone: newSlab.zone,
                      from_weight_kg: from,
                      upto_weight_kg: upto,
                      rate,
                      rate_basis: newSlab.rate_basis,
                      service: newSlab.service,
                      category: newSlab.category,
                      effective_from: newSlab.effective_from || undefined,
                      effective_to: newSlab.effective_to || undefined,
                    } as any);
                    setNewSlab({ zone: '', from_weight_kg: '0', upto_weight_kg: '', rate: '', rate_basis: 'FLAT', service: '', category: 'PARCEL', effective_from: '', effective_to: '' });
                    loadTables();
                    onChange();
                  } catch (e: any) {
                    setSlabError(e?.message || 'Failed to add rate slab.');
                  }
                }}
                className="px-3 py-1.5 bg-[#171A17] text-white rounded-lg text-xs font-bold flex items-center gap-1"
              >
                <Plus size={13} /> Add
              </button>
            </div>
            {slabError && <p className="text-xs text-red-600 font-semibold mt-2">{slabError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DeliveryPartnersSection() {
  const [partners, setPartners] = useState<DeliveryPartner[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newMode, setNewMode] = useState<'RATE_CARD' | 'DERIVED'>('RATE_CARD');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPartners(await deliveryPartnersApi.list());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-[1200px] mx-auto space-y-6">
      <PageIntro
        icon={Truck}
        title="Delivery Partners"
        description="Manage each courier's rate cards, zones, and rate-sheet imports so quotes reflect that partner's own pricing rules."
        stat={`${partners.length} partners`}
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-[#171A17] tracking-tight flex items-center gap-2">
            <Truck size={22} /> Delivery Partners
          </h2>
          <p className="text-sm font-medium text-[#565C56] mt-1">
            Rate cards, zones, and rule-based rate-sheet import — every vendor's own pricing criteria (weight, country, zone).
          </p>
        </div>
        <button onClick={load} className="p-2.5 bg-white border border-gray-200 rounded-xl shadow-sm text-gray-500 hover:text-gray-700">
          <RefreshCw size={16} />
        </button>
      </div>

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
