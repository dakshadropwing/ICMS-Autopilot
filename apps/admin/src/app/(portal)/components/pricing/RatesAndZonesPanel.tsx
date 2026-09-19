'use client';

import React, { useState, useMemo } from 'react';
import {
  deliveryPartnersApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
} from '@/lib/api';
import {
  Search, Plus, Layers, Globe, Pencil, Trash2, Check, X,
  AlertTriangle, CheckCircle2, Loader2, ArrowRight
} from 'lucide-react';
import PortalModal from '../PortalModal';
import SearchableCountrySelect from '../SearchableCountrySelect';

const CATEGORY_OPTIONS = [
  { value: 'PARCEL', label: 'Parcel (general)' },
  { value: 'DOC', label: 'Documents' },
  { value: 'CLOTHING', label: 'Clothing' },
  { value: 'ELECTRONICS', label: 'Electronics' },
  { value: 'OTHER', label: 'Other' },
];

interface RatesAndZonesPanelProps {
  partner: DeliveryPartner;
  zones: PartnerZone[];
  slabs: PartnerRateSlab[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

type MergedRow =
  | { type: 'zone'; data: PartnerZone; zoneKey: string }
  | { type: 'slab'; data: PartnerRateSlab; zoneKey: string };

export default function RatesAndZonesPanel({
  partner,
  zones,
  slabs,
  loading,
  onRefresh,
}: RatesAndZonesPanelProps) {
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals state
  const [showAddSlabModal, setShowAddSlabModal] = useState(false);
  const [editingSlab, setEditingSlab] = useState<PartnerRateSlab | null>(null);

  const [showAddZoneModal, setShowAddZoneModal] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState<number | null>(null);
  const [editZoneVal, setEditZoneVal] = useState('');

  // Delete states
  const [deletingSlabId, setDeletingSlabId] = useState<number | null>(null);
  const [deletingZoneId, setDeletingZoneId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Slab form state
  const [slabForm, setSlabForm] = useState({
    zone: '',
    from_weight_kg: '0',
    upto_weight_kg: '',
    rate: '',
    rate_basis: 'FLAT',
    category: 'PARCEL',
    base_rate: '',
    base_weight_kg: '',
    increment_step_kg: '1.0',
    min_charge: '',
    min_weight_kg: '',
    service: '',
  });
  const [savingSlab, setSavingSlab] = useState(false);

  // Zone form state
  const [zoneForm, setZoneForm] = useState({
    country: '',
    match_type: 'COUNTRY',
    match_value: '',
    zone: '',
    service: '',
  });
  const [savingZone, setSavingZone] = useState(false);

  // Combine and sort rows by zone
  const mergedRows = useMemo(() => {
    const combined: MergedRow[] = [
      ...zones.map((z) => ({ type: 'zone' as const, data: z, zoneKey: z.zone || 'Unassigned' })),
      ...slabs.map((s) => ({ type: 'slab' as const, data: s, zoneKey: s.zone || 'Unassigned' })),
    ];

    // Natural sort by zone name
    combined.sort((a, b) => {
      const cmp = a.zoneKey.localeCompare(b.zoneKey, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      // Zone mappings first, then slabs
      if (a.type === 'zone' && b.type === 'slab') return -1;
      if (a.type === 'slab' && b.type === 'zone') return 1;
      return 0;
    });

    return combined;
  }, [zones, slabs]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    if (!search.trim()) return mergedRows;
    const q = search.toLowerCase();
    return mergedRows.filter((r) => {
      if (r.type === 'zone') {
        return (
          r.data.zone.toLowerCase().includes(q) ||
          r.data.country.toLowerCase().includes(q) ||
          r.data.match_value.toLowerCase().includes(q) ||
          r.data.match_type.toLowerCase().includes(q)
        );
      } else {
        return (
          r.data.zone.toLowerCase().includes(q) ||
          (r.data.category || '').toLowerCase().includes(q) ||
          r.data.rate_basis.toLowerCase().includes(q) ||
          String(r.data.rate).includes(q)
        );
      }
    });
  }, [mergedRows, search]);

  // Unique zone names for dropdown suggestions
  const existingZoneNames = useMemo(() => {
    const set = new Set<string>();
    zones.forEach((z) => z.zone && set.add(z.zone));
    slabs.forEach((s) => s.zone && set.add(s.zone));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [zones, slabs]);

  // Open add slab form (toggles inline form)
  const openAddSlab = () => {
    if (showAddSlabModal && !editingSlab) {
      setShowAddSlabModal(false);
      return;
    }
    setShowAddZoneModal(false);
    setEditingSlab(null);
    setSlabForm({
      zone: existingZoneNames[0] || 'Zone 1',
      from_weight_kg: '0',
      upto_weight_kg: '5',
      rate: '500',
      rate_basis: 'FLAT',
      category: 'PARCEL',
      base_rate: '',
      base_weight_kg: '',
      increment_step_kg: '1.0',
      min_charge: '',
      min_weight_kg: '',
      service: '',
    });
    setShowAddSlabModal(true);
  };

  // Open edit slab form inline
  const openEditSlab = (s: PartnerRateSlab) => {
    setShowAddZoneModal(false);
    setEditingSlab(s);
    setSlabForm({
      zone: s.zone,
      from_weight_kg: String(s.from_weight_kg ?? 0),
      upto_weight_kg: String(s.upto_weight_kg ?? ''),
      rate: String(s.rate ?? ''),
      rate_basis: s.rate_basis === 'INCREMENTAL_PER_KG' ? 'INCREMENTAL_PER_KG' : (s.rate_basis || 'FLAT'),
      category: s.category || 'PARCEL',
      base_rate: s.base_rate != null ? String(s.base_rate) : '',
      base_weight_kg: s.base_weight_kg != null ? String(s.base_weight_kg) : '',
      increment_step_kg: s.increment_step_kg != null ? String(s.increment_step_kg) : '1.0',
      min_charge: s.min_charge != null ? String(s.min_charge) : '',
      min_weight_kg: s.min_weight_kg != null ? String(s.min_weight_kg) : '',
      service: s.service || '',
    });
    setShowAddSlabModal(true);
  };

  // Save Slab handler
  const handleSaveSlab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slabForm.zone.trim() || !slabForm.upto_weight_kg || !slabForm.rate) return;

    setSavingSlab(true);
    setMsg(null);
    try {
      const rateBasis = slabForm.rate_basis === 'BASE_PLUS_INCREMENT' ? 'INCREMENTAL_PER_KG' : slabForm.rate_basis;
      const payload: any = {
        zone: slabForm.zone.trim(),
        from_weight_kg: parseFloat(slabForm.from_weight_kg) || 0,
        upto_weight_kg: parseFloat(slabForm.upto_weight_kg),
        rate: parseFloat(slabForm.rate),
        rate_basis: rateBasis,
        category: slabForm.category || 'PARCEL',
      };

      if (slabForm.base_rate !== '' && slabForm.base_rate != null) {
        payload.base_rate = parseFloat(slabForm.base_rate);
      }
      if (slabForm.base_weight_kg !== '' && slabForm.base_weight_kg != null) {
        payload.base_weight_kg = parseFloat(slabForm.base_weight_kg);
      }
      if (slabForm.increment_step_kg !== '' && slabForm.increment_step_kg != null) {
        payload.increment_step_kg = parseFloat(slabForm.increment_step_kg);
      }
      if (slabForm.min_charge !== '' && slabForm.min_charge != null) {
        payload.min_charge = parseFloat(slabForm.min_charge);
      }
      if (slabForm.min_weight_kg !== '' && slabForm.min_weight_kg != null) {
        payload.min_weight_kg = parseFloat(slabForm.min_weight_kg);
      }
      if (slabForm.service && slabForm.service.trim()) {
        payload.service = slabForm.service.trim();
      }

      if (editingSlab) {
        await deliveryPartnersApi.updateSlab(partner.code, editingSlab.id, payload);
        setMsg({ type: 'success', text: `Weight slab for ${slabForm.zone} updated successfully.` });
      } else {
        await deliveryPartnersApi.createSlab(partner.code, payload);
        setMsg({ type: 'success', text: `Weight slab for ${slabForm.zone} created successfully.` });
      }
      setShowAddSlabModal(false);
      setEditingSlab(null);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to save weight slab.' });
    } finally {
      setSavingSlab(false);
    }
  };

  // Delete Slab handler
  const handleDeleteSlab = async (id: number) => {
    setIsDeleting(true);
    try {
      await deliveryPartnersApi.deleteSlab(id);
      setMsg({ type: 'success', text: 'Weight rate slab deleted.' });
      setDeletingSlabId(null);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete slab.' });
    } finally {
      setIsDeleting(false);
    }
  };

  // Open add zone form (toggles inline form)
  const openAddZone = () => {
    if (showAddZoneModal) {
      setShowAddZoneModal(false);
      return;
    }
    setShowAddSlabModal(false);
    setZoneForm({
      country: '',
      match_type: 'COUNTRY',
      match_value: '',
      zone: existingZoneNames[0] || 'Zone 1',
      service: '',
    });
    setShowAddZoneModal(true);
  };

  // Save Zone handler
  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneForm.country.trim() || !zoneForm.zone.trim()) return;

    setSavingZone(true);
    setMsg(null);
    try {
      await deliveryPartnersApi.createZone(partner.code, {
        country: zoneForm.country.trim(),
        match_type: zoneForm.match_type,
        match_value: (zoneForm.match_value || zoneForm.country).trim(),
        zone: zoneForm.zone.trim(),
        service: zoneForm.service.trim() || undefined,
      });
      setMsg({ type: 'success', text: `Mapping for ${zoneForm.country} → ${zoneForm.zone} added.` });
      setShowAddZoneModal(false);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to map country/postcode.' });
    } finally {
      setSavingZone(false);
    }
  };

  // Update Zone inline
  const handleInlineUpdateZone = async (id: number) => {
    if (!editZoneVal.trim()) return;
    try {
      await deliveryPartnersApi.updateZone(id, { zone: editZoneVal.trim() });
      setMsg({ type: 'success', text: 'Zone identifier updated.' });
      setEditingZoneId(null);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to update zone.' });
    }
  };

  // Delete Zone handler
  const handleDeleteZone = async (id: number) => {
    setIsDeleting(true);
    try {
      await deliveryPartnersApi.deleteZone(id);
      setMsg({ type: 'success', text: 'Zone mapping removed.' });
      setDeletingZoneId(null);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to delete zone mapping.' });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Block Header & Description */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">Zone &amp; rate master</h2>
            <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-50 text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)]">
              {existingZoneNames.length} {existingZoneNames.length === 1 ? 'Zone' : 'Zones'}
            </span>
            <span className="text-xs text-slate-500">
              ({zones.length} mappings · {slabs.length} slabs)
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Every zone {partner.name} uses, its country/postcode mapping, and the weight-based rate that applies — in one unified table. A &ldquo;—&rdquo; means that column doesn&rsquo;t apply to that specific row.
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64 shrink-0">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search zone, country, category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 transition-all"
          />
        </div>
      </div>

      {msg && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border ${
            msg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {msg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Merged Table Card */}
      <div className="bg-white rounded-2xl border-2 border-slate-300 shadow-sm overflow-hidden">
        <div className="overflow-x-auto max-h-[520px] scrollbar-thin scrollbar-thumb-slate-200">
          <table className="w-full text-xs text-left border-collapse border-2 border-slate-300">
            <thead className="bg-slate-100/90 text-slate-600 font-bold uppercase tracking-wider text-[10px] sticky top-0 border-b-2 border-slate-300 z-10">
              <tr>
                <th className="px-4 py-3 border-2 border-slate-300">Zone</th>
                <th className="px-4 py-3 border-2 border-slate-300">Country / postcode</th>
                <th className="px-4 py-3 border-2 border-slate-300">Weight range</th>
                <th className="px-4 py-3 border-2 border-slate-300">Basis</th>
                <th className="px-4 py-3 border-2 border-slate-300">Category</th>
                <th className="px-4 py-3 border-2 border-slate-300 text-right">Rate</th>
                <th className="px-4 py-3 border-2 border-slate-300 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-400 border-2 border-slate-300">
                    <Loader2 size={20} className="animate-spin mx-auto mb-2 text-[var(--brand-dark,#1A4A22)]" />
                    Loading rates and zone mappings...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-slate-400 border-2 border-slate-300">
                    <Layers size={24} className="mx-auto mb-2 text-slate-300" />
                    <p className="font-semibold text-slate-600">
                      {search ? 'No matching rows found.' : `No rate slabs or zone mappings configured for ${partner.name} yet.`}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Use the buttons below to add weight slabs or map countries and postcodes.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  if (row.type === 'zone') {
                    const z = row.data;
                    const isEditingThisZone = editingZoneId === z.id;
                    return (
                      <tr key={`zone-${z.id}-${idx}`} className="hover:bg-slate-50/80 transition-colors group">
                        <td className="px-4 py-2.5 border-2 border-slate-300 font-bold text-slate-900 whitespace-nowrap">
                          {isEditingThisZone ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editZoneVal}
                                onChange={(e) => setEditZoneVal(e.target.value)}
                                className="w-20 px-2 py-0.5 text-xs font-bold border rounded bg-white"
                                autoFocus
                              />
                              <button
                                onClick={() => handleInlineUpdateZone(z.id)}
                                className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                              >
                                <Check size={12} />
                              </button>
                              <button
                                onClick={() => setEditingZoneId(null)}
                                className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60 font-black">
                              {z.zone}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-slate-800 font-medium">
                          <div className="flex items-center gap-1.5">
                            <Globe size={12} className="text-slate-400 shrink-0" />
                            <span>{z.country}</span>
                            {z.match_type !== 'COUNTRY' && (
                              <span className="font-mono text-[11px] text-slate-500 font-semibold">
                                · {z.match_value}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-slate-400">—</td>
                        <td className="px-4 py-2.5 border-2 border-slate-300">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            {z.match_type}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-slate-400">—</td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-right text-slate-400 font-mono">—</td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-right">
                          <div className="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100">
                            <button
                              onClick={() => {
                                setEditingZoneId(z.id);
                                setEditZoneVal(z.zone);
                              }}
                              className="p-1 text-slate-500 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-slate-100 rounded"
                              title="Edit Zone Identifier"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              onClick={() => setDeletingZoneId(z.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Delete Mapping"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  } else {
                    const s = row.data;
                    return (
                      <tr key={`slab-${s.id}-${idx}`} className="hover:bg-slate-50/80 transition-colors group">
                        <td className="px-4 py-2.5 border-2 border-slate-300 font-bold text-slate-900 whitespace-nowrap">
                          <span className="font-mono text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/60 font-black">
                            {s.zone}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-slate-400">—</td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 font-mono text-slate-700 whitespace-nowrap">
                          {s.from_weight_kg} – {s.upto_weight_kg} kg
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              s.rate_basis === 'PER_KG'
                                ? 'bg-emerald-100 text-emerald-800'
                                : s.rate_basis === 'FLAT'
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-purple-100 text-purple-800'
                            }`}
                          >
                            {s.rate_basis}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-slate-700 font-medium">
                          {s.category ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                              {s.category}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                          ₹{s.rate?.toLocaleString('en-IN')}
                          {s.rate_basis === 'PER_KG' && <span className="text-[10px] text-slate-400 font-normal">/kg</span>}
                        </td>
                        <td className="px-4 py-2.5 border-2 border-slate-300 text-right">
                          <div className="flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100">
                            <button
                              onClick={() => openEditSlab(s)}
                              className="p-1 text-slate-500 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-slate-100 rounded"
                              title="Edit Slab"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              onClick={() => setDeletingSlabId(s.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Delete Slab"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Inline Add / Edit Slab Form ── */}
        {showAddSlabModal && (
          <div className="border-t-2 border-slate-300 bg-slate-50/80 p-4 transition-all">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--brand-dark,#1A4A22)]" />
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  {editingSlab ? `Edit Weight Slab (ID #${editingSlab.id})` : `Add Weight Rate Slab for ${partner.name}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddSlabModal(false);
                  setEditingSlab(null);
                }}
                className="text-slate-400 hover:text-slate-700 text-xs font-semibold cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleSaveSlab} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Zone Identifier *</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Zone 1, 3A"
                    value={slabForm.zone}
                    onChange={(e) => setSlabForm({ ...slabForm, zone: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>From Weight (kg)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={slabForm.from_weight_kg}
                    onChange={(e) => setSlabForm({ ...slabForm, from_weight_kg: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Up to Weight (kg) *</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="e.g. 5.0"
                    value={slabForm.upto_weight_kg}
                    onChange={(e) => setSlabForm({ ...slabForm, upto_weight_kg: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Rate Basis *</span>
                  <select
                    value={slabForm.rate_basis}
                    onChange={(e) => setSlabForm({ ...slabForm, rate_basis: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer"
                  >
                    <option value="FLAT">FLAT (Fixed cost for slab)</option>
                    <option value="PER_KG">PER_KG (Cost per kilogram)</option>
                    <option value="INCREMENTAL_PER_KG">INCREMENTAL_PER_KG (Base + Increment)</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Rate (₹) *</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    placeholder="e.g. 850"
                    value={slabForm.rate}
                    onChange={(e) => setSlabForm({ ...slabForm, rate: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-emerald-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Category</span>
                  <select
                    value={slabForm.category}
                    onChange={(e) => setSlabForm({ ...slabForm, category: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer"
                  >
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Extra Parameters Row: Automatically visible for INCREMENTAL_PER_KG or additional parameters */}
              <div className="bg-white/90 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-700 font-bold">
                  <span>Additional Parameters &amp; Incremental Rates</span>
                  {slabForm.rate_basis === 'INCREMENTAL_PER_KG' && (
                    <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                      Active for Incremental Calculation
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Base Rate (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 1200"
                      value={slabForm.base_rate}
                      onChange={(e) => setSlabForm({ ...slabForm, base_rate: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Base Weight (kg)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 0.5"
                      value={slabForm.base_weight_kg}
                      onChange={(e) => setSlabForm({ ...slabForm, base_weight_kg: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Increment Step (kg)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="1.0"
                      value={slabForm.increment_step_kg}
                      onChange={(e) => setSlabForm({ ...slabForm, increment_step_kg: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Min Charge Floor (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 500"
                      value={slabForm.min_charge}
                      onChange={(e) => setSlabForm({ ...slabForm, min_charge: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Min Weight Floor (kg)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 0.5"
                      value={slabForm.min_weight_kg}
                      onChange={(e) => setSlabForm({ ...slabForm, min_weight_kg: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-semibold text-slate-600 text-[11px]">
                    <span>Service Mode</span>
                    <input
                      type="text"
                      placeholder="e.g. Express"
                      value={slabForm.service}
                      onChange={(e) => setSlabForm({ ...slabForm, service: e.target.value })}
                      className="px-2 py-1 bg-white border border-slate-300 rounded text-xs font-semibold"
                    />
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddSlabModal(false);
                    setEditingSlab(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSlab}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                >
                  {savingSlab ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                  <span>{editingSlab ? 'Update Slab' : 'Save Rate Slab'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ── Inline Map Country / Postcode Form ── */}
        {showAddZoneModal && (
          <div className="border-t-2 border-slate-300 bg-slate-50/80 p-4 transition-all">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[var(--brand-dark,#1A4A22)]" />
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                  Map Country or Postcode to Zone for {partner.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddZoneModal(false)}
                className="text-slate-400 hover:text-slate-700 text-xs font-semibold cursor-pointer"
              >
                ✕ Close
              </button>
            </div>

            <form onSubmit={handleSaveZone} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1 font-semibold text-slate-700 sm:col-span-2">
                  <span>Country Name *</span>
                  <SearchableCountrySelect
                    value={zoneForm.country}
                    onChange={(countryName) => {
                      setZoneForm((prev) => ({
                        ...prev,
                        country: countryName,
                        match_value: prev.match_type === 'COUNTRY' ? countryName : prev.match_value,
                      }));
                    }}
                    placeholder="Search country (e.g. United States, United Kingdom)..."
                    showPopularShortcuts={true}
                  />
                </div>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Match Type *</span>
                  <select
                    value={zoneForm.match_type}
                    onChange={(e) =>
                      setZoneForm({
                        ...zoneForm,
                        match_type: e.target.value,
                        match_value: e.target.value === 'COUNTRY' ? zoneForm.country : zoneForm.match_value,
                      })
                    }
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer"
                  >
                    <option value="COUNTRY">Entire Country</option>
                    <option value="POSTAL_PREFIX">Postal Code Prefix (e.g. 902*)</option>
                    <option value="POSTAL_RANGE">Postal Code Range (e.g. 75000-75999)</option>
                    <option value="STATE">State / Province Code</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 font-semibold text-slate-700">
                  <span>Target Zone *</span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Zone 1, Zone 3A"
                    value={zoneForm.zone}
                    onChange={(e) => setZoneForm({ ...zoneForm, zone: e.target.value })}
                    className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none"
                  />
                </label>
              </div>

              {zoneForm.match_type !== 'COUNTRY' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 font-semibold text-slate-700">
                    <span>Match Pattern / Postcode *</span>
                    <input
                      type="text"
                      required
                      placeholder={
                        zoneForm.match_type === 'POSTAL_PREFIX'
                          ? 'e.g. 902*'
                          : zoneForm.match_type === 'POSTAL_RANGE'
                          ? 'e.g. 90001-90200'
                          : 'e.g. CA'
                      }
                      value={zoneForm.match_value}
                      onChange={(e) => setZoneForm({ ...zoneForm, match_value: e.target.value })}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none"
                    />
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddZoneModal(false)}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingZone || !zoneForm.country.trim() || !zoneForm.zone.trim()}
                  className="px-4 py-1.5 rounded-lg text-xs font-bold text-white bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                >
                  {savingZone ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                  <span>Save Mapping</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Action buttons below the table */}
        <div className="p-3 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              onClick={openAddSlab}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all ${
                showAddSlabModal
                  ? 'bg-[var(--brand-dark,#1A4A22)] text-white'
                  : 'bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] text-white'
              }`}
            >
              <Plus size={13} />
              <span>{showAddSlabModal && !editingSlab ? 'Close slab form' : 'Add weight rate slab'}</span>
            </button>
            <button
              onClick={openAddZone}
              className={`px-3 py-1.5 text-xs font-bold border rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all ${
                showAddZoneModal
                  ? 'bg-slate-200 text-slate-900 border-slate-300'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
              }`}
            >
              <Plus size={13} />
              <span>{showAddZoneModal ? 'Close mapping form' : 'Map country / postcode'}</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400">
            Total records: <strong className="text-slate-700">{filteredRows.length}</strong>
          </div>
        </div>
      </div>

      {/* ── Delete Slab Confirmation Modal ── */}
      {deletingSlabId !== null && (
        <PortalModal
          isOpen={deletingSlabId !== null}
          onClose={() => setDeletingSlabId(null)}
          title="Delete Weight Rate Slab?"
          maxWidth="max-w-sm"
        >
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xl space-y-4 text-xs max-w-sm w-full">
            <h4 className="text-sm font-bold text-slate-900">Delete Weight Rate Slab?</h4>
            <p className="text-slate-600">
              Are you sure you want to permanently delete this rate slab? This action cannot be undone.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeletingSlabId(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteSlab(deletingSlabId)}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                {isDeleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* ── Delete Zone Confirmation Modal ── */}
      {deletingZoneId !== null && (
        <PortalModal
          isOpen={deletingZoneId !== null}
          onClose={() => setDeletingZoneId(null)}
          title="Delete Zone Mapping?"
          maxWidth="max-w-sm"
        >
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xl space-y-4 text-xs max-w-sm w-full">
            <h4 className="text-sm font-bold text-slate-900">Delete Zone Mapping?</h4>
            <p className="text-slate-600">
              Are you sure you want to remove this country/postcode mapping? The country will fall back to default or unzoned quoting.
            </p>
            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setDeletingZoneId(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteZone(deletingZoneId)}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs"
              >
                {isDeleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
