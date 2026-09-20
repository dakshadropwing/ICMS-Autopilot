'use client';

import React, { useState, useMemo } from 'react';
import {
  deliveryPartnersApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  PartnerRateCategory,
} from '@/lib/api';
import {
  Search, Plus, Layers, Globe, Pencil, Trash2, Check, X,
  AlertTriangle, CheckCircle2, Loader2
} from 'lucide-react';
import PortalModal from '../PortalModal';
import SearchableCountrySelect from '../SearchableCountrySelect';

const CATEGORY_OPTIONS: { value: PartnerRateCategory; label: string }[] = [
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

  // Single Combined Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<{
    type: 'zone' | 'slab';
    zoneId?: number;
    slabId?: number;
  } | null>(null);

  const [entryForm, setEntryForm] = useState({
    // Shared / Zone Identifier
    zone: '',
    service: '',
    // Zone Mapping fields
    country: '',
    match_type: 'COUNTRY' as 'COUNTRY' | 'POSTCODE_PREFIX' | 'POSTCODE_RANGE',
    match_value: '',
    // Weight / Rate Slab fields
    from_weight_kg: '0',
    upto_weight_kg: '',
    rate_basis: 'FLAT' as 'FLAT' | 'PER_KG' | 'INCREMENTAL_PER_KG',
    rate: '',
    category: 'PARCEL' as PartnerRateCategory,
    min_charge: '',
    min_weight_kg: '',
    base_rate: '',
    base_weight_kg: '',
    increment_step_kg: '1.0',
  });
  const [savingEntry, setSavingEntry] = useState(false);

  // Delete states
  const [deletingSlabId, setDeletingSlabId] = useState<number | null>(null);
  const [deletingZoneId, setDeletingZoneId] = useState<number | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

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
          (r.data.country || '').toLowerCase().includes(q) ||
          (r.data.match_value || '').toLowerCase().includes(q) ||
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

  // Open New Entry (toggle)
  const handleToggleForm = () => {
    if (isFormOpen && !editingEntry) {
      setIsFormOpen(false);
      return;
    }
    setEditingEntry(null);
    if (!entryForm.zone && existingZoneNames[0]) {
      setEntryForm((prev) => ({ ...prev, zone: existingZoneNames[0] }));
    }
    setIsFormOpen(true);
  };

  // Open Edit for Zone Mapping Row
  const openEditForZone = (z: PartnerZone) => {
    setEditingEntry({ type: 'zone', zoneId: z.id });
    setEntryForm((prev) => ({
      ...prev,
      zone: z.zone || '',
      country: z.country || '',
      match_type: (z.match_type as any) || 'COUNTRY',
      match_value: z.match_value || '',
      service: z.service || '',
    }));
    setIsFormOpen(true);
  };

  // Open Edit for Slab Row
  const openEditForSlab = (s: PartnerRateSlab) => {
    setEditingEntry({ type: 'slab', slabId: s.id });
    setEntryForm((prev) => ({
      ...prev,
      zone: s.zone || '',
      from_weight_kg: String(s.from_weight_kg ?? '0'),
      upto_weight_kg: String(s.upto_weight_kg ?? ''),
      rate_basis: (s.rate_basis as any) || 'FLAT',
      rate: String(s.rate ?? ''),
      category: s.category || 'PARCEL',
      min_charge: s.min_charge != null ? String(s.min_charge) : '',
      min_weight_kg: s.min_weight_kg != null ? String(s.min_weight_kg) : '',
      base_rate: s.base_rate != null ? String(s.base_rate) : '',
      base_weight_kg: s.base_weight_kg != null ? String(s.base_weight_kg) : '',
      increment_step_kg: s.increment_step_kg != null ? String(s.increment_step_kg) : '1.0',
      service: s.service || '',
    }));
    setIsFormOpen(true);
  };

  // Combined Form Submission (Zone mapping, Rate slab, or both)
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);

    const targetZone = entryForm.zone.trim();
    if (!targetZone) {
      setMsg({ type: 'error', text: 'Zone identifier is required.' });
      return;
    }

    const hasZoneData = Boolean(entryForm.country.trim());
    const hasSlabData = Boolean(entryForm.upto_weight_kg.trim() && entryForm.rate.trim());

    if (!hasZoneData && !hasSlabData) {
      setMsg({
        type: 'error',
        text: 'Please fill in country mapping fields, weight rate slab fields, or both.',
      });
      return;
    }

    if (hasSlabData) {
      const fromWeight = parseFloat(entryForm.from_weight_kg) || 0;
      const uptoWeight = parseFloat(entryForm.upto_weight_kg);
      const rate = parseFloat(entryForm.rate);
      if (fromWeight < 0) {
        setMsg({ type: 'error', text: 'From-weight cannot be negative.' });
        return;
      }
      if (isNaN(uptoWeight) || uptoWeight <= 0) {
        setMsg({ type: 'error', text: 'Up-to-weight must be a positive number.' });
        return;
      }
      if (uptoWeight <= fromWeight) {
        setMsg({ type: 'error', text: 'Up-to-weight must be greater than from-weight.' });
        return;
      }
      if (isNaN(rate) || rate < 0) {
        setMsg({ type: 'error', text: 'Rate cannot be negative.' });
        return;
      }
      for (const [label, raw] of [
        ['Base rate', entryForm.base_rate],
        ['Min charge', entryForm.min_charge],
        ['Min weight', entryForm.min_weight_kg],
        ['Increment step', entryForm.increment_step_kg],
      ] as const) {
        if (raw && parseFloat(raw) < 0) {
          setMsg({ type: 'error', text: `${label} cannot be negative.` });
          return;
        }
      }
    }

    setSavingEntry(true);
    try {
      const tasks: Promise<any>[] = [];
      const messages: string[] = [];

      // 1. Zone mapping handling
      if (hasZoneData) {
        const zonePayload: Partial<PartnerZone> = {
          zone: targetZone,
          country: entryForm.country.trim(),
          match_type: entryForm.match_type,
          match_value:
            entryForm.match_type === 'COUNTRY'
              ? entryForm.country.trim()
              : entryForm.match_value.trim() || entryForm.country.trim(),
        };
        if (entryForm.service.trim()) {
          zonePayload.service = entryForm.service.trim();
        }

        if (editingEntry?.type === 'zone' && editingEntry.zoneId) {
          tasks.push(
            deliveryPartnersApi.updateZone(editingEntry.zoneId, zonePayload).then(() => {
              messages.push(`Zone mapping for ${targetZone} updated.`);
            })
          );
        } else {
          tasks.push(
            deliveryPartnersApi.createZone(partner.code, zonePayload).then(() => {
              messages.push(`Zone mapping for ${targetZone} created.`);
            })
          );
        }
      }

      // 2. Slab handling
      if (hasSlabData) {
        const slabPayload: Partial<PartnerRateSlab> = {
          zone: targetZone,
          from_weight_kg: parseFloat(entryForm.from_weight_kg) || 0,
          upto_weight_kg: parseFloat(entryForm.upto_weight_kg),
          rate: parseFloat(entryForm.rate),
          rate_basis: entryForm.rate_basis,
          category: entryForm.category,
        };
        if (entryForm.base_rate) slabPayload.base_rate = parseFloat(entryForm.base_rate);
        if (entryForm.base_weight_kg) slabPayload.base_weight_kg = parseFloat(entryForm.base_weight_kg);
        if (entryForm.increment_step_kg) slabPayload.increment_step_kg = parseFloat(entryForm.increment_step_kg);
        if (entryForm.min_charge) slabPayload.min_charge = parseFloat(entryForm.min_charge);
        if (entryForm.min_weight_kg) slabPayload.min_weight_kg = parseFloat(entryForm.min_weight_kg);
        if (entryForm.service.trim()) slabPayload.service = entryForm.service.trim();

        if (editingEntry?.type === 'slab' && editingEntry.slabId) {
          tasks.push(
            deliveryPartnersApi.updateSlab(partner.code, editingEntry.slabId, slabPayload).then(() => {
              messages.push(`Weight rate slab for ${targetZone} updated.`);
            })
          );
        } else {
          tasks.push(
            deliveryPartnersApi.createSlab(partner.code, slabPayload).then(() => {
              messages.push(`Weight rate slab for ${targetZone} created.`);
            })
          );
        }
      }

      await Promise.all(tasks);
      setMsg({ type: 'success', text: messages.join(' ') || 'Entry saved successfully.' });
      setIsFormOpen(false);
      setEditingEntry(null);
      await onRefresh();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to save zone/rate entry.' });
    } finally {
      setSavingEntry(false);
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
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">Zone &amp; rate master</h2>
            <span className="px-2.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wider bg-emerald-50 text-[var(--brand-dark,#1A4A22)] border border-[var(--brand-tint-border,#C6E6C9)]">
              {existingZoneNames.length} {existingZoneNames.length === 1 ? 'Zone' : 'Zones'}
            </span>
            <span className="text-xs sm:text-[13px] font-semibold text-slate-600">
              ({zones.length} mappings · {slabs.length} slabs)
            </span>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-600 font-medium mt-1 max-w-2xl leading-relaxed">
            Every zone {partner.name} uses, its country/postcode mapping, and the weight-based rate that applies — in one unified table. A &ldquo;—&rdquo; means that column doesn&rsquo;t apply to that specific row.
          </p>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64 shrink-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search zone, country, category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 transition-all placeholder:text-slate-500 font-medium text-slate-900"
          />
        </div>
      </div>

      {msg && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border ${
            msg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {msg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} className="ml-auto text-current opacity-60 hover:opacity-100 font-bold cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Merged Table Card */}
      <div className="bg-white rounded-2xl border-2 border-slate-300 shadow-sm overflow-hidden">
        <div className="overflow-x-auto max-h-[540px] scrollbar-thin scrollbar-thumb-slate-200">
          <table className="w-full text-[13px] sm:text-sm text-left border-collapse border-2 border-slate-300">
            <thead className="bg-slate-100/95 text-slate-700 font-bold uppercase tracking-wider text-xs sticky top-0 border-b-2 border-slate-300 z-10">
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
                  <td colSpan={7} className="py-16 text-center text-slate-600 border-2 border-slate-300 font-medium">
                    <Loader2 size={22} className="animate-spin mx-auto mb-2 text-[var(--brand-dark,#1A4A22)]" />
                    Loading rates and zone mappings...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-slate-600 border-2 border-slate-300">
                    <Layers size={26} className="mx-auto mb-2 text-slate-400" />
                    <p className="font-bold text-slate-700 text-sm">
                      {search ? 'No matching rows found.' : `No rate slabs or zone mappings configured for ${partner.name} yet.`}
                    </p>
                    <p className="text-xs text-slate-500 font-medium mt-1">
                      Use the &ldquo;+ Add zone / rate entry&rdquo; button below to add rates or map countries.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  if (row.type === 'zone') {
                    const z = row.data;
                    return (
                      <tr key={`zone-${z.id}-${idx}`} className="hover:bg-slate-50/90 transition-colors group">
                        <td className="px-4 py-3 border-2 border-slate-300 font-bold text-slate-900 whitespace-nowrap">
                          <span className="font-mono text-emerald-950 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-300 font-black text-xs sm:text-[13px]">
                            {z.zone}
                          </span>
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-slate-800 font-medium">
                          <div className="flex items-center gap-2">
                            <Globe size={14} className="text-slate-500 shrink-0" />
                            <span className="font-semibold">{z.country}</span>
                            {z.match_type !== 'COUNTRY' && (
                              <span className="font-mono text-xs text-slate-600 font-bold bg-slate-100 px-1.5 py-0.5 rounded">
                                · {z.match_value}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-slate-500 font-medium">—</td>
                        <td className="px-4 py-3 border-2 border-slate-300">
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 uppercase">
                            {z.match_type}
                          </span>
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-slate-500 font-medium">—</td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-right text-slate-500 font-mono">—</td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-right">
                          <div className="flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100">
                            <button
                              onClick={() => openEditForZone(z)}
                              className="p-1.5 text-slate-600 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-slate-100 border border-transparent hover:border-slate-300 rounded-lg cursor-pointer transition-all"
                              title="Edit Zone Mapping"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => setDeletingZoneId(z.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg cursor-pointer transition-all"
                              title="Delete Mapping"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  } else {
                    const s = row.data;
                    return (
                      <tr key={`slab-${s.id}-${idx}`} className="hover:bg-slate-50/90 transition-colors group">
                        <td className="px-4 py-3 border-2 border-slate-300 font-bold text-slate-900 whitespace-nowrap">
                          <span className="font-mono text-emerald-950 bg-emerald-50 px-2.5 py-1 rounded border border-emerald-300 font-black text-xs sm:text-[13px]">
                            {s.zone}
                          </span>
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-slate-500 font-medium">—</td>
                        <td className="px-4 py-3 border-2 border-slate-300 font-mono font-bold text-slate-800 whitespace-nowrap">
                          {s.from_weight_kg} – {s.upto_weight_kg} kg
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-bold uppercase ${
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
                        <td className="px-4 py-3 border-2 border-slate-300 text-slate-800 font-semibold">
                          {s.category ? (
                            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700">
                              {s.category}
                            </span>
                          ) : (
                            <span className="text-slate-500 font-medium">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-right font-mono font-bold text-slate-900 whitespace-nowrap text-sm">
                          ₹{s.rate?.toLocaleString('en-IN')}
                          {s.rate_basis === 'PER_KG' && <span className="text-xs text-slate-600 font-normal">/kg</span>}
                        </td>
                        <td className="px-4 py-3 border-2 border-slate-300 text-right">
                          <div className="flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100">
                            <button
                              onClick={() => openEditForSlab(s)}
                              className="p-1.5 text-slate-600 hover:text-[var(--brand-dark,#1A4A22)] hover:bg-slate-100 border border-transparent hover:border-slate-300 rounded-lg cursor-pointer transition-all"
                              title="Edit Rate Slab"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => setDeletingSlabId(s.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg cursor-pointer transition-all"
                              title="Delete Slab"
                            >
                              <Trash2 size={13} />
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

        {/* ── Action Toolbar below table ── */}
        <div className="p-3.5 bg-slate-50/80 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <button
            onClick={handleToggleForm}
            className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl shadow-2xs flex items-center gap-2 cursor-pointer transition-all ${
              isFormOpen && !editingEntry
                ? 'bg-slate-800 text-white'
                : 'bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] text-white'
            }`}
          >
            <Plus size={15} />
            <span>{isFormOpen && !editingEntry ? 'Close entry form' : '+ Add zone / rate entry'}</span>
          </button>

          <div className="text-xs font-semibold text-slate-600">
            Total records: <strong className="text-slate-900 font-bold">{filteredRows.length}</strong>
          </div>
        </div>

        {/* ── Combined Single Form (kept in DOM, toggled via CSS) ── */}
        <div className={`border-t-2 border-slate-300 bg-slate-50/95 p-4 sm:p-5 transition-all ${isFormOpen ? 'block' : 'hidden'}`}>
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
              <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                {editingEntry
                  ? `Edit ${editingEntry.type === 'zone' ? 'Zone Mapping' : 'Rate Slab'} (${partner.name})`
                  : `New zone & rate entry — ${partner.name}`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsFormOpen(false);
                setEditingEntry(null);
              }}
              className="text-slate-500 hover:text-slate-800 text-xs sm:text-sm font-bold cursor-pointer transition-colors"
            >
              ✕ Close
            </button>
          </div>

          <form onSubmit={handleSaveEntry} className="space-y-4">
            {/* Grid 1: Zone & Country / Match Mapping */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Zone identifier *</span>
                <input
                  type="text"
                  required
                  placeholder="e.g. Zone 1, 3A"
                  value={entryForm.zone}
                  onChange={(e) => setEntryForm({ ...entryForm, zone: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>

              <div className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Country name</span>
                <SearchableCountrySelect
                  value={entryForm.country}
                  onChange={(countryName) => {
                    setEntryForm((prev) => ({
                      ...prev,
                      country: countryName,
                      match_value: prev.match_type === 'COUNTRY' ? countryName : prev.match_value,
                    }));
                  }}
                  placeholder="e.g. United States"
                  showPopularShortcuts={false}
                />
              </div>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Match type</span>
                <select
                  value={entryForm.match_type}
                  onChange={(e) =>
                    setEntryForm({
                      ...entryForm,
                      match_type: e.target.value as any,
                      match_value: e.target.value === 'COUNTRY' ? entryForm.country : entryForm.match_value,
                    })
                  }
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer shadow-2xs"
                >
                  <option value="COUNTRY">Entire country</option>
                  <option value="POSTCODE_PREFIX">Postcode prefix (e.g. 902*)</option>
                  <option value="POSTCODE_RANGE">Postcode range (e.g. 75000-75999)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Postcode / prefix</span>
                <input
                  type="text"
                  placeholder={
                    entryForm.match_type === 'POSTCODE_PREFIX'
                      ? 'e.g. 902*'
                      : entryForm.match_type === 'POSTCODE_RANGE'
                      ? 'e.g. 90001-90200'
                      : 'Same as country'
                  }
                  value={entryForm.match_value}
                  onChange={(e) => setEntryForm({ ...entryForm, match_value: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-mono text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>
            </div>

            {/* Grid 2: Weight & Rate Parameters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>From weight (kg)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={entryForm.from_weight_kg}
                  onChange={(e) => setEntryForm({ ...entryForm, from_weight_kg: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Up to weight (kg)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="e.g. 5"
                  value={entryForm.upto_weight_kg}
                  onChange={(e) => setEntryForm({ ...entryForm, upto_weight_kg: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Rate basis</span>
                <select
                  value={entryForm.rate_basis}
                  onChange={(e) => setEntryForm({ ...entryForm, rate_basis: e.target.value as any })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer shadow-2xs"
                >
                  <option value="FLAT">FLAT (fixed cost)</option>
                  <option value="PER_KG">PER_KG (linear/kg)</option>
                  <option value="INCREMENTAL_PER_KG">INCREMENTAL (base + step)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Rate (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="e.g. 500"
                  value={entryForm.rate}
                  onChange={(e) => setEntryForm({ ...entryForm, rate: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-bold text-emerald-800 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 outline-none shadow-2xs"
                />
              </label>
            </div>

            {/* Grid 3: Category & Optional Thresholds */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Category</span>
                <select
                  value={entryForm.category}
                  onChange={(e) => setEntryForm({ ...entryForm, category: e.target.value as PartnerRateCategory })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none cursor-pointer shadow-2xs"
                >
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Min charge floor (₹)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Optional"
                  value={entryForm.min_charge}
                  onChange={(e) => setEntryForm({ ...entryForm, min_charge: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>

              <label className="flex flex-col gap-1.5 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                <span>Increment step (kg)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="If incremental"
                  value={entryForm.increment_step_kg}
                  onChange={(e) => setEntryForm({ ...entryForm, increment_step_kg: e.target.value })}
                  className="px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm font-semibold text-slate-900 focus:bg-white focus:ring-2 focus:ring-[var(--brand-dark,#1A4A22)]/20 outline-none shadow-2xs"
                />
              </label>
            </div>

            {/* Extra Incremental Rate Fields (if Incremental selected) */}
            {entryForm.rate_basis === 'INCREMENTAL_PER_KG' && (
              <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                  <span>Incremental Calculation Parameters</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="flex flex-col gap-1 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                    <span>Base Rate (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 1200"
                      value={entryForm.base_rate}
                      onChange={(e) => setEntryForm({ ...entryForm, base_rate: e.target.value })}
                      className="px-3 py-1.5 bg-white border border-purple-200 rounded-lg text-xs sm:text-sm font-semibold"
                    />
                  </label>
                  <label className="flex flex-col gap-1 font-bold text-slate-700 text-xs sm:text-[12.5px]">
                    <span>Base Weight (kg)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 0.5"
                      value={entryForm.base_weight_kg}
                      onChange={(e) => setEntryForm({ ...entryForm, base_weight_kg: e.target.value })}
                      className="px-3 py-1.5 bg-white border border-purple-200 rounded-lg text-xs sm:text-sm font-semibold"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Clear Helper Note matching reference file */}
            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              Country/postcode fields and weight/rate fields are each optional relative to the other — leave country blank to save this as a weight-only rate slab, or leave the weight/rate fields blank to save it as a zone mapping only.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsFormOpen(false);
                  setEditingEntry(null);
                }}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer transition-all shadow-2xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className="px-5 py-2 rounded-xl text-xs sm:text-sm font-bold text-white bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-dark,#1A4A22)] disabled:opacity-50 flex items-center gap-2 cursor-pointer shadow-xs transition-all"
              >
                {savingEntry ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
                <span>{editingEntry ? '✓ Update Zone & Rate Entry' : '✓ Save Zone & Rate Entry'}</span>
              </button>
            </div>
          </form>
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
          <div className="space-y-4 text-xs sm:text-sm">
            <p className="text-slate-700 leading-relaxed font-medium">
              Are you sure you want to permanently delete this rate slab? This action cannot be undone.
            </p>
            <div className="flex gap-2.5 justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingSlabId(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteSlab(deletingSlabId)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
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
          <div className="space-y-4 text-xs sm:text-sm">
            <p className="text-slate-700 leading-relaxed font-medium">
              Are you sure you want to remove this country/postcode mapping? The country will fall back to default or unzoned quoting.
            </p>
            <div className="flex gap-2.5 justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeletingZoneId(null)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => handleDeleteZone(deletingZoneId)}
                className="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors"
              >
                {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
