'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  deliveryPartnersApi,
  DeliveryPartner,
  PartnerZone,
  PartnerRateSlab,
  PartnerRateCategory,
} from '@/lib/api';
import {
  Search, Plus, Layers, Globe, Pencil, Trash2, Check, X,
  AlertTriangle, CheckCircle2, Loader2, ChevronDown, ChevronRight,
  Info
} from 'lucide-react';
import PortalModal from '../PortalModal';

// ─────────────────────────────────────────────────────────────────────────────
// Known Countries & Aliases (Used for soft-warning validation in Country editor)
// Matches partner_rate_service.py and carrier_data.py
// ─────────────────────────────────────────────────────────────────────────────
const KNOWN_COUNTRIES = [
  'United States', 'United Kingdom', 'Canada', 'Australia', 'United Arab Emirates',
  'Germany', 'Singapore', 'India', 'France', 'Italy', 'Spain', 'Netherlands',
  'Belgium', 'Switzerland', 'Austria', 'Poland', 'Sweden', 'Norway', 'Denmark',
  'Finland', 'Ireland', 'Portugal', 'Greece', 'Czech Republic', 'Hungary',
  'Romania', 'Turkey', 'Saudi Arabia', 'Qatar', 'Kuwait', 'Oman', 'Bahrain',
  'China', 'Japan', 'South Korea', 'Hong Kong', 'Taiwan', 'Malaysia', 'Thailand',
  'Indonesia', 'Philippines', 'Vietnam', 'New Zealand', 'South Africa', 'Brazil',
  'Mexico', 'Argentina', 'Chile', 'Colombia', 'Israel', 'Egypt', 'Sri Lanka',
  'Bangladesh', 'Nepal', 'Bhutan', 'Maldives', 'Pakistan'
];

const KNOWN_ALIASES: Record<string, string> = {
  'usa': 'United States',
  'us': 'United States',
  'america': 'United States',
  'united states of america': 'United States',
  'uk': 'United Kingdom',
  'gb': 'United Kingdom',
  'great britain': 'United Kingdom',
  'britain': 'United Kingdom',
  'england': 'United Kingdom',
  'scotland': 'United Kingdom',
  'wales': 'United Kingdom',
  'uae': 'United Arab Emirates',
  'emirates': 'United Arab Emirates',
  'dubai': 'United Arab Emirates',
  'ae': 'United Arab Emirates',
  'de': 'Germany',
  'deutschland': 'Germany',
  'ca': 'Canada',
  'au': 'Australia',
  'in': 'India',
  'sg': 'Singapore',
  'my': 'Malaysia',
  'hk': 'Hong Kong',
  'cn': 'China',
  'jp': 'Japan',
  'kr': 'South Korea',
  'korea': 'South Korea',
  'nl': 'Netherlands',
  'holland': 'Netherlands',
  'fr': 'France',
  'it': 'Italy',
  'es': 'Spain',
  'ch': 'Switzerland',
  'at': 'Austria',
  'be': 'Belgium',
  'se': 'Sweden',
  'no': 'Norway',
  'dk': 'Denmark',
  'fi': 'Finland',
  'nz': 'New Zealand',
  'za': 'South Africa',
};

function isRecognizedCountry(val: string): boolean {
  if (!val) return false;
  const clean = val.trim().toLowerCase();
  if (KNOWN_ALIASES[clean]) return true;
  return KNOWN_COUNTRIES.some((c) => c.toLowerCase() === clean);
}

// ─────────────────────────────────────────────────────────────────────────────
// Categories & Types
// ─────────────────────────────────────────────────────────────────────────────
const CATEGORY_OPTIONS: { value: PartnerRateCategory; label: string }[] = [
  { value: 'PARCEL', label: 'Parcel' },
  { value: 'DOC', label: 'Documents' },
  { value: 'CLOTHING', label: 'Clothing' },
  { value: 'ELECTRONICS', label: 'Electronics' },
  { value: 'OTHER', label: 'Other' },
];

export type DisplayRateBasis = 'FLAT' | 'PER_KG' | 'INCREMENTAL_PER_KG' | 'COUNTRY';

interface RatesAndZonesPanelProps {
  partner: DeliveryPartner;
  zones: PartnerZone[];
  slabs: PartnerRateSlab[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

type MergedRow =
  | { type: 'zone'; data: PartnerZone; zoneKey: string; id: string }
  | { type: 'slab'; data: PartnerRateSlab; zoneKey: string; id: string };

// ─────────────────────────────────────────────────────────────────────────────
// §3: Helper to carry over fields when changing Rate Basis
// ─────────────────────────────────────────────────────────────────────────────
function buildSlabForBasis(
  newBasis: 'FLAT' | 'PER_KG' | 'INCREMENTAL_PER_KG',
  oldSlab: PartnerRateSlab
): Partial<PartnerRateSlab> {
  // 1. Common fields always carried over
  const carried: Partial<PartnerRateSlab> = {
    zone: oldSlab.zone,
    rate_basis: newBasis,
    category: oldSlab.category || 'PARCEL',
    rate: oldSlab.rate ?? 0,
    min_charge: oldSlab.min_charge,
    effective_from: oldSlab.effective_from,
    effective_to: oldSlab.effective_to,
    service: oldSlab.service,
  };

  // 2. Basis specific carryover & blanking
  if (newBasis === 'FLAT') {
    carried.upto_weight_kg = oldSlab.upto_weight_kg ?? 0.5;
    carried.from_weight_kg = 0;
    carried.base_rate = null as any;
    carried.base_weight_kg = null as any;
    carried.increment_step_kg = null as any;
    carried.min_weight_kg = null as any;
  } else if (newBasis === 'PER_KG') {
    carried.from_weight_kg = oldSlab.from_weight_kg ?? 0;
    carried.upto_weight_kg = oldSlab.upto_weight_kg ?? 30;
    carried.min_weight_kg = oldSlab.min_weight_kg ?? null as any;
    carried.base_rate = null as any;
    carried.base_weight_kg = null as any;
    carried.increment_step_kg = null as any;
  } else if (newBasis === 'INCREMENTAL_PER_KG') {
    carried.base_rate = oldSlab.base_rate ?? oldSlab.rate ?? 0;
    carried.base_weight_kg = oldSlab.base_weight_kg ?? oldSlab.upto_weight_kg ?? 30;
    carried.increment_step_kg = oldSlab.increment_step_kg ?? 1.0;
    carried.rate = oldSlab.rate ?? 0;
    carried.upto_weight_kg = oldSlab.upto_weight_kg ?? 30;
    carried.from_weight_kg = oldSlab.from_weight_kg ?? 0;
    carried.min_weight_kg = null as any;
  }

  return carried;
}

// ─────────────────────────────────────────────────────────────────────────────
// Toast Message Notification Helper
// ─────────────────────────────────────────────────────────────────────────────
interface ToastMsg {
  id: number;
  type: 'success' | 'error' | 'warning';
  text: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component
// ─────────────────────────────────────────────────────────────────────────────
export default function RatesAndZonesPanel({
  partner,
  zones,
  slabs,
  loading,
  onRefresh,
}: RatesAndZonesPanelProps) {
  const [search, setSearch] = useState('');
  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  // Expand state for detail drawers
  const [expandedSlabIds, setExpandedSlabIds] = useState<Set<number>>(new Set());

  // Inline Basis Selector active row ID
  const [editingBasisSlabId, setEditingBasisSlabId] = useState<number | null>(null);

  // Inline Category Selector active row ID
  const [editingCategorySlabId, setEditingCategorySlabId] = useState<number | null>(null);

  // Inline Zone Editor State
  const [editingZoneRow, setEditingZoneRow] = useState<{
    id: string; // 'zone-{id}' or 'slab-{id}'
    type: 'zone' | 'slab';
    recordId: number;
    value: string;
    error: string | null;
  } | null>(null);

  // Inline Country/Postcode 2-field Form State
  const [editingCountryRow, setEditingCountryRow] = useState<{
    zoneId: number;
    country: string;
    postcode: string;
    countryWarning: string | null;
    postcodeError: string | null;
  } | null>(null);

  // Inline Drawer Field Edit State
  const [editingDrawerField, setEditingDrawerField] = useState<{
    slabId: number;
    fieldName: keyof PartnerRateSlab;
    value: string;
  } | null>(null);

  // Add / Edit Modal Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<{
    type: 'zone' | 'slab';
    zoneId?: number;
    slabId?: number;
  } | null>(null);

  const [entryForm, setEntryForm] = useState({
    zone: '',
    service: '',
    country: '',
    match_type: 'COUNTRY' as 'COUNTRY' | 'POSTCODE_PREFIX' | 'POSTCODE_RANGE',
    match_value: '',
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

  // Show Toast
  const showToast = (type: 'success' | 'error' | 'warning', text: string) => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  };

  // Toggle expand drawer
  const toggleExpand = (slabId: number) => {
    setExpandedSlabIds((prev) => {
      const next = new Set(prev);
      if (next.has(slabId)) next.delete(slabId);
      else next.add(slabId);
      return next;
    });
  };

  // Combine and sort rows by zone
  const mergedRows = useMemo(() => {
    const combined: MergedRow[] = [
      ...zones.map((z) => ({
        type: 'zone' as const,
        data: z,
        zoneKey: z.zone || 'Unassigned',
        id: `zone-${z.id}`,
      })),
      ...slabs.map((s) => ({
        type: 'slab' as const,
        data: s,
        zoneKey: s.zone || 'Unassigned',
        id: `slab-${s.id}`,
      })),
    ];

    // Natural sort by zone name
    combined.sort((a, b) => {
      const cmp = a.zoneKey.localeCompare(b.zoneKey, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp;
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

  const existingZoneNames = useMemo(() => {
    const set = new Set<string>();
    zones.forEach((z) => z.zone && set.add(z.zone));
    slabs.forEach((s) => s.zone && set.add(s.zone));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [zones, slabs]);

  // ─────────────────────────────────────────────────────────────────────────
  // §3: Basis Change Commit
  // ─────────────────────────────────────────────────────────────────────────
  const handleBasisChange = async (slab: PartnerRateSlab, newBasis: string) => {
    setEditingBasisSlabId(null);
    if (newBasis === slab.rate_basis) return;

    try {
      if (newBasis === 'COUNTRY') {
        // Switching to COUNTRY deletes the slab row
        await deliveryPartnersApi.deleteSlab(slab.id);
        showToast('success', `Slab removed for Zone ${slab.zone} — zone mapping retained.`);
        await onRefresh();
        return;
      }

      const payload = buildSlabForBasis(newBasis as any, slab);
      await deliveryPartnersApi.updateSlab(partner.code, slab.id, payload);
      
      // Auto-open drawer
      setExpandedSlabIds((prev) => new Set(prev).add(slab.id));
      showToast('success', `Basis changed to ${newBasis} — carried over what still applies.`);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update rate basis.');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Category Change Commit
  // ─────────────────────────────────────────────────────────────────────────
  const handleCategoryChange = async (slab: PartnerRateSlab, newCategory: PartnerRateCategory) => {
    setEditingCategorySlabId(null);
    if (newCategory === slab.category) return;
    try {
      await deliveryPartnersApi.updateSlab(partner.code, slab.id, { category: newCategory });
      showToast('success', `Category updated to ${newCategory}.`);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update category.');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // §8.1: Zone In-Place Edit Commit
  // ─────────────────────────────────────────────────────────────────────────
  const handleZoneKeystroke = (val: string) => {
    if (!editingZoneRow) return;
    const trimmed = val.trim();
    let err: string | null = null;
    if (!trimmed) {
      err = 'Zone identifier is required.';
    } else if (!/^[A-Za-z0-9][A-Za-z0-9 \-]{0,9}$/.test(trimmed)) {
      err = 'Max 10 chars, letters/numbers/hyphen only (e.g. Zone 1, USA-A).';
    }
    setEditingZoneRow({ ...editingZoneRow, value: val, error: err });
  };

  const handleZoneCommit = async () => {
    if (!editingZoneRow) return;
    const trimmed = editingZoneRow.value.trim();
    if (!trimmed || editingZoneRow.error) {
      // Keep editor open on error
      return;
    }

    try {
      if (editingZoneRow.type === 'zone') {
        await deliveryPartnersApi.updateZone(editingZoneRow.recordId, { zone: trimmed });
      } else {
        await deliveryPartnersApi.updateSlab(partner.code, editingZoneRow.recordId, { zone: trimmed });
      }
      showToast('success', `Zone updated to "${trimmed}".`);
      setEditingZoneRow(null);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update zone.');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // §8.2 & §8.3: Country / Postcode 2-Field Edit Form Commit
  // ─────────────────────────────────────────────────────────────────────────
  const handleCountryChange = (cVal: string) => {
    if (!editingCountryRow) return;
    let warning: string | null = null;
    const clean = cVal.trim();
    if (clean && !isRecognizedCountry(clean)) {
      warning = `Not a recognized country name or alias — zone resolution may miss '${clean}'.`;
    }
    setEditingCountryRow({
      ...editingCountryRow,
      country: cVal,
      countryWarning: warning,
    });
  };

  const handlePostcodeChange = (pVal: string) => {
    if (!editingCountryRow) return;
    const clean = pVal.trim();
    let err: string | null = null;

    if (clean) {
      if (/^\d+$/.test(clean)) {
        // Valid prefix
        err = null;
      } else if (/^\d+-\d+$/.test(clean)) {
        // Range: check start < end
        const [start, end] = clean.split('-').map(Number);
        if (start >= end) {
          err = 'Range start must be strictly less than end (e.g. 10001-10020).';
        }
      } else {
        err = 'Postcode must be digits prefix (e.g. 90) or numeric range (e.g. 10001-10020).';
      }
    }

    setEditingCountryRow({
      ...editingCountryRow,
      postcode: pVal,
      postcodeError: err,
    });
  };

  const handleCountryPostcodeSave = async () => {
    if (!editingCountryRow) return;
    const country = editingCountryRow.country.trim();
    if (!country) {
      showToast('error', 'Country is required.');
      return;
    }
    if (editingCountryRow.postcodeError) {
      return;
    }

    const rawPostcode = editingCountryRow.postcode.trim();
    let matchType: 'COUNTRY' | 'POSTCODE_PREFIX' | 'POSTCODE_RANGE' = 'COUNTRY';
    let matchValue = country;

    if (rawPostcode) {
      if (rawPostcode.includes('-')) {
        matchType = 'POSTCODE_RANGE';
        matchValue = rawPostcode;
      } else {
        matchType = 'POSTCODE_PREFIX';
        matchValue = rawPostcode;
      }
    }

    try {
      await deliveryPartnersApi.updateZone(editingCountryRow.zoneId, {
        country,
        match_type: matchType,
        match_value: matchValue,
      });
      showToast('success', `Country & postcode mapping for Zone updated.`);
      setEditingCountryRow(null);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update mapping.');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // §5: Inline Drawer Field Commit
  // ─────────────────────────────────────────────────────────────────────────
  const handleDrawerFieldCommit = async (slab: PartnerRateSlab, fieldName: keyof PartnerRateSlab, rawVal: string) => {
    setEditingDrawerField(null);
    let parsedVal: any = rawVal.trim();

    // Numeric conversion
    if (['rate', 'upto_weight_kg', 'from_weight_kg', 'min_charge', 'min_weight_kg', 'base_rate', 'base_weight_kg', 'increment_step_kg'].includes(fieldName)) {
      if (rawVal.trim() === '') {
        parsedVal = null;
      } else {
        const num = parseFloat(rawVal);
        if (isNaN(num) || num < 0) {
          showToast('error', `Invalid value for ${fieldName}. Must be a non-negative number.`);
          return;
        }
        parsedVal = num;
      }
    }

    try {
      await deliveryPartnersApi.updateSlab(partner.code, slab.id, {
        [fieldName]: parsedVal,
      });
      showToast('success', `Field updated.`);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update field.');
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Modal Form Submission
  // ─────────────────────────────────────────────────────────────────────────
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();

    const targetZone = entryForm.zone.trim();
    if (!targetZone) {
      showToast('error', 'Zone identifier is required.');
      return;
    }

    const hasZoneData = Boolean(entryForm.country.trim());
    const hasSlabData = Boolean(entryForm.upto_weight_kg.trim() && entryForm.rate.trim());

    if (!hasZoneData && !hasSlabData) {
      showToast('error', 'Please fill in country mapping fields, weight rate slab fields, or both.');
      return;
    }

    setSavingEntry(true);
    try {
      const tasks: Promise<any>[] = [];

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
        if (entryForm.service.trim()) zonePayload.service = entryForm.service.trim();

        if (editingEntry?.type === 'zone' && editingEntry.zoneId) {
          tasks.push(deliveryPartnersApi.updateZone(editingEntry.zoneId, zonePayload));
        } else {
          tasks.push(deliveryPartnersApi.createZone(partner.code, zonePayload));
        }
      }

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
          tasks.push(deliveryPartnersApi.updateSlab(partner.code, editingEntry.slabId, slabPayload));
        } else {
          tasks.push(deliveryPartnersApi.createSlab(partner.code, slabPayload));
        }
      }

      await Promise.all(tasks);
      showToast('success', 'Entry saved successfully.');
      setIsFormOpen(false);
      setEditingEntry(null);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to save entry.');
    } finally {
      setSavingEntry(false);
    }
  };

  // Delete Slab handler
  const handleDeleteSlab = async (id: number) => {
    setIsDeleting(true);
    try {
      await deliveryPartnersApi.deleteSlab(id);
      showToast('success', 'Weight rate slab deleted.');
      setDeletingSlabId(null);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete slab.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Delete Zone handler
  const handleDeleteZone = async (id: number) => {
    setIsDeleting(true);
    try {
      await deliveryPartnersApi.deleteZone(id);
      showToast('success', 'Zone mapping removed.');
      setDeletingZoneId(null);
      await onRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to delete zone mapping.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Open Edit Modal for Zone
  const openEditForZone = (z: PartnerZone) => {
    setEditingEntry({ type: 'zone', zoneId: z.id });
    setEntryForm({
      zone: z.zone || '',
      country: z.country || '',
      match_type: (z.match_type as any) || 'COUNTRY',
      match_value: z.match_value || '',
      service: z.service || '',
      from_weight_kg: '0',
      upto_weight_kg: '',
      rate_basis: 'FLAT',
      rate: '',
      category: 'PARCEL',
      min_charge: '',
      min_weight_kg: '',
      base_rate: '',
      base_weight_kg: '',
      increment_step_kg: '1.0',
    });
    setIsFormOpen(true);
  };

  // Open Edit Modal for Slab
  const openEditForSlab = (s: PartnerRateSlab) => {
    setEditingEntry({ type: 'slab', slabId: s.id });
    setEntryForm({
      zone: s.zone || '',
      country: '',
      match_type: 'COUNTRY',
      match_value: '',
      service: s.service || '',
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
    });
    setIsFormOpen(true);
  };

  // Table scroll container ref
  const tableContainerRef = useRef<HTMLDivElement>(null);

  // Fixed pagination (strictly 25 entries per page)
  const PAGE_SIZE = 25;
  const [page, setPage] = useState(1);

  // Reset page when search or partner changes
  useEffect(() => {
    setPage(1);
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTop = 0;
    }
  }, [search, partner.code]);

  useEffect(() => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollTop = 0;
    }
  }, [page]);

  // Paginated Rows (25 rows per page)
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const paginatedRows = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredRows.slice(start, start + PAGE_SIZE);
  }, [filteredRows, page]);

  return (
    <div className="space-y-4">
      {/* Autocomplete datalist for country names */}
      <datalist id="known-country-list">
        {KNOWN_COUNTRIES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Floating Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 max-w-md pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center gap-2.5 px-4 py-3.5 rounded-xl text-xs sm:text-sm font-semibold shadow-lg border pointer-events-auto transition-all animate-in fade-in slide-in-from-bottom-2 ${
                t.type === 'success'
                  ? 'bg-emerald-900 text-white border-emerald-700'
                  : t.type === 'warning'
                  ? 'bg-amber-900 text-white border-amber-700'
                  : 'bg-rose-900 text-white border-rose-700'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : t.type === 'warning' ? (
                <AlertTriangle size={16} className="text-amber-400 shrink-0" />
              ) : (
                <AlertTriangle size={16} className="text-rose-400 shrink-0" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* Block Header & Description */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">Rates &amp; zones master</h2>
            <span className="px-2.5 py-0.5 rounded-md text-xs font-black uppercase tracking-wider bg-emerald-50 dark:bg-emerald-500/10 text-[var(--brand-hover)] border border-[var(--brand-hover)]">
              {existingZoneNames.length} {existingZoneNames.length === 1 ? 'Zone' : 'Zones'}
            </span>
            <span className="text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-slate-300">
              ({zones.length} mappings · {slabs.length} slabs)
            </span>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-1 max-w-2xl leading-relaxed">
            Every zone {partner.name} uses, its country/postcode mapping, and the weight-based rate that applies. Click cells to edit inline or expand detail drawers.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
          {/* Quick Add Button in Header */}
          <button
            onClick={() => {
              setEditingEntry(null);
              setEntryForm({
                zone: existingZoneNames[0] || '',
                country: '',
                match_type: 'COUNTRY',
                match_value: '',
                service: '',
                from_weight_kg: '0',
                upto_weight_kg: '',
                rate_basis: 'FLAT',
                rate: '',
                category: 'PARCEL',
                min_charge: '',
                min_weight_kg: '',
                base_rate: '',
                base_weight_kg: '',
                increment_step_kg: '1.0',
              });
              setIsFormOpen(true);
            }}
            className="px-3 py-1.5 text-xs font-bold rounded-xl shadow-2xs flex items-center gap-1.5 cursor-pointer bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white transition-all shrink-0"
          >
            <Plus size={14} />
            <span>+ Add entry</span>
          </button>

          {/* Search */}
          <div className="relative w-full sm:w-56 shrink-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
            <input
              type="text"
              placeholder="Search zone, country, category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="premium-bezel w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm bg-slate-50 dark:bg-white/5 focus: focus:outline-none focus:ring-2 focus:ring-[var(--brand-hover)]/20 transition-all placeholder:text-slate-500 font-medium text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* ── 7-Column Master Table Card ── */}
      <div className="table-card flex flex-col">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] sm:text-sm text-left border-collapse">
            <thead className="bg-gradient-to-b from-[#fafbff] to-[#f5f6fb] dark:from-[#161f1a] dark:to-[#131a16] text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-xs border-b border-slate-200 dark:border-white/10">
              <tr>
                <th className="px-4 py-3.5 w-[140px]">Zone</th>
                <th className="px-4 py-3.5 min-w-[240px]">Country / postcode</th>
                <th className="px-4 py-3.5 w-[160px]">Weight range</th>
                <th className="px-4 py-3.5 w-[130px]">Basis</th>
                <th className="px-4 py-3.5 w-[130px]">Category</th>
                <th className="px-4 py-3.5 text-right w-[170px]">Rate</th>
                <th className="px-4 py-3.5 text-right w-[90px]">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-white/10 font-medium">
                    <Loader2 size={22} className="animate-spin mx-auto mb-2 text-[var(--brand-hover)]" />
                    Loading rates and zone mappings...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-white/10">
                    <Layers size={26} className="mx-auto mb-2 text-slate-400 dark:text-slate-500" />
                    <p className="font-bold text-slate-700 dark:text-slate-300 text-sm">
                      {search ? 'No matching rows found.' : `No rate slabs or zone mappings configured for ${partner.name} yet.`}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
                      Use the &ldquo;+ Add zone / rate entry&rdquo; button below to add rates or map countries.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row, idx) => {
                  if (row.type === 'zone') {
                    const z = row.data;
                    const isEditingZone = editingZoneRow?.id === `zone-${z.id}`;
                    const isEditingCountry = editingCountryRow?.zoneId === z.id;

                    return (
                      <tr key={`zone-${z.id}-${idx}`} className="bg-slate-50 dark:bg-white/5 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors group">
                        {/* 1. Zone Column (Pure Zone, No Chevron) */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {isEditingZone ? (
                            <div className="flex flex-col gap-1">
                              <input
                                type="text"
                                autoFocus
                                value={editingZoneRow.value}
                                onChange={(e) => handleZoneKeystroke(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleZoneCommit();
                                  if (e.key === 'Escape') setEditingZoneRow(null);
                                }}
                                onBlur={handleZoneCommit}
                                className={`px-2 py-1 text-xs font-mono font-bold rounded border ${
                                  editingZoneRow.error ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/10 text-rose-900 dark:text-rose-300 ring-1 ring-rose-400' : 'border-emerald-500 bg-white dark:bg-[var(--bg-card)] text-slate-900 dark:text-white'
                                } outline-none shadow-xs`}
                              />
                              {editingZoneRow.error && (
                                <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold">{editingZoneRow.error}</span>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setEditingZoneRow({ id: `zone-${z.id}`, type: 'zone', recordId: z.id, value: z.zone, error: null })}
                              className="font-mono text-emerald-950 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100/90 px-2.5 py-1 rounded border border-emerald-300 dark:border-emerald-500/30 font-black text-xs sm:text-[13px] text-left transition-colors cursor-pointer"
                              title="Click to edit zone"
                            >
                              {z.zone}
                            </button>
                          )}
                        </td>

                        {/* 2. Country / Postcode Column (Validated 2-Field Form) */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-slate-800 dark:text-white font-medium">
                          {isEditingCountry ? (
                            <div className="bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-xl p-3 shadow-md space-y-2.5 my-1">
                              <div className="space-y-1">
                                <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">Country Name *</label>
                                <input
                                  type="text"
                                  autoFocus
                                  list="known-country-list"
                                  placeholder="e.g. United States, Germany"
                                  value={editingCountryRow.country}
                                  onChange={(e) => handleCountryChange(e.target.value)}
                                  className="w-full px-2.5 py-1.5 text-xs font-semibold bg-slate-50 dark:bg-white/5 border border-slate-300 dark:border-white/15 rounded-lg outline-none focus:bg-white dark:focus:bg-white/10 focus:ring-2 focus:ring-emerald-500"
                                />
                                {editingCountryRow.countryWarning && (
                                  <div className="flex items-center gap-1 text-[10.5px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 px-2 py-1 rounded border border-amber-200 dark:border-amber-500/30">
                                    <AlertTriangle size={12} className="shrink-0" />
                                    <span>{editingCountryRow.countryWarning}</span>
                                  </div>
                                )}
                              </div>

                              <div className="space-y-1">
                                <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block">Postcode Prefix / Range (optional)</label>
                                <input
                                  type="text"
                                  placeholder="e.g. 90 (prefix) or 10001-10020 (range)"
                                  value={editingCountryRow.postcode}
                                  onChange={(e) => handlePostcodeChange(e.target.value)}
                                  className={`w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-slate-50 dark:bg-white/5 border rounded-lg outline-none focus:bg-white dark:focus:bg-white/10 focus:ring-2 ${
                                    editingCountryRow.postcodeError ? 'border-rose-400 ring-1 ring-rose-400 text-rose-900 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10' : 'border-slate-300 dark:border-white/15 focus:ring-emerald-500'
                                  }`}
                                />
                                {editingCountryRow.postcodeError && (
                                  <div className="flex items-center gap-1 text-[10.5px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 rounded border border-rose-200 dark:border-rose-500/30">
                                    <AlertTriangle size={12} className="shrink-0" />
                                    <span>{editingCountryRow.postcodeError}</span>
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCountryRow(null)}
                                  className="px-2.5 py-1 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white rounded-lg"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(editingCountryRow.postcodeError) || !editingCountryRow.country.trim()}
                                  onClick={handleCountryPostcodeSave}
                                  className="px-3 py-1 text-xs font-bold bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] disabled:opacity-50 text-white rounded-lg shadow-2xs"
                                >
                                  Save Mapping
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              onClick={() => setEditingCountryRow({
                                zoneId: z.id,
                                country: z.country || z.match_value || '',
                                postcode: z.match_type !== 'COUNTRY' ? z.match_value : '',
                                countryWarning: null,
                                postcodeError: null,
                              })}
                              className="flex items-center gap-2 cursor-pointer hover:bg-slate-100/5 dark:hover:bg-white/80 p-1 rounded-lg transition-colors group/c"
                              title="Click to edit country or postcode"
                            >
                              <Globe size={14} className="text-slate-500 dark:text-slate-400 shrink-0 group-hover/c:text-emerald-700" />
                              <span className="font-semibold">{z.country || z.match_value}</span>
                              {z.match_type !== 'COUNTRY' && (
                                <span className="font-mono text-xs text-slate-600 dark:text-slate-300 font-bold bg-slate-100 dark:bg-white/5 px-1.5 py-0.5 rounded border border-slate-200 dark:border-white/10">
                                  · {z.match_value}
                                </span>
                              )}
                              <Pencil size={11} className="text-slate-400 dark:text-slate-500 opacity-0 group-hover/c:opacity-100 ml-auto transition-opacity" />
                            </div>
                          )}
                        </td>

                        {/* 3. Weight Range (Pure Zone -> "—") */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-slate-400 dark:text-slate-500 font-medium select-none">—</td>

                        {/* 4. Basis (Pure Zone -> Static Gray "COUNTRY" chip) */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10">
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 uppercase">
                            COUNTRY
                          </span>
                        </td>

                        {/* 5. Category (Pure Zone -> "—") */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-slate-400 dark:text-slate-500 font-medium select-none">—</td>

                        {/* 6. Rate (Pure Zone -> "—") */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-right text-slate-400 dark:text-slate-500 font-mono select-none">—</td>

                        {/* 7. Actions */}
                        <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-right">
                          <div className="flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100">
                            <button
                              onClick={() => openEditForZone(z)}
                              className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[var(--brand-hover)] hover:bg-slate-100/5:bg-white border border-transparent hover:border-slate-300/20 dark:hover:border-white rounded-lg cursor-pointer transition-all"
                              title="Edit in full form"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              onClick={() => setDeletingZoneId(z.id)}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg cursor-pointer transition-all"
                              title="Delete Mapping"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  } else {
                    // Slab Row
                    const s = row.data;
                    const isExpanded = expandedSlabIds.has(s.id);
                    const isEditingZone = editingZoneRow?.id === `slab-${s.id}`;
                    const isEditingBasis = editingBasisSlabId === s.id;
                    const isEditingCategory = editingCategorySlabId === s.id;

                    // Basis-aware Weight Range Formatter (§2)
                    let weightRangeText = '—';
                    if (s.rate_basis === 'FLAT') {
                      weightRangeText = s.upto_weight_kg != null ? `≤ ${s.upto_weight_kg}kg` : 'configure below';
                    } else if (s.rate_basis === 'PER_KG') {
                      const from = s.from_weight_kg ?? 0;
                      const upto = s.upto_weight_kg ?? '—';
                      weightRangeText = `${from}–${upto}kg`;
                    } else if (s.rate_basis === 'INCREMENTAL_PER_KG') {
                      const baseW = s.base_weight_kg ?? s.from_weight_kg ?? 0;
                      weightRangeText = `${baseW}kg +`;
                    }

                    // Basis-aware Rate Formatter (§2)
                    let rateText = '—';
                    if (s.rate_basis === 'FLAT') {
                      const base = s.rate != null ? `₹${s.rate.toLocaleString('en-IN')}` : '—';
                      const minC = s.min_charge != null ? ` · min ₹${s.min_charge.toLocaleString('en-IN')}` : '';
                      rateText = `${base}${minC}`;
                    } else if (s.rate_basis === 'PER_KG') {
                      const base = s.rate != null ? `₹${s.rate.toLocaleString('en-IN')}/kg` : '—';
                      const minC = s.min_charge != null ? ` · min ₹${s.min_charge.toLocaleString('en-IN')}` : '';
                      rateText = `${base}${minC}`;
                    } else if (s.rate_basis === 'INCREMENTAL_PER_KG') {
                      const bRate = s.base_rate ?? 0;
                      const step = s.increment_step_kg ?? 1.0;
                      const r = s.rate ?? 0;
                      rateText = `₹${bRate.toLocaleString('en-IN')} + ₹${r}/${step}kg`;
                    }

                    return (
                      <React.Fragment key={`slab-${s.id}-${idx}`}>
                        <tr className={`transition-colors group ${isExpanded ? 'bg-emerald-50 dark:bg-emerald-500/10' : 'hover:bg-slate-50/5 dark:hover:bg-white/90'}`}>
                          {/* 1. Zone with Chevron Toggle */}
                          <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 font-bold text-slate-900 dark:text-white whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleExpand(s.id)}
                                className="p-0.5 text-slate-500 dark:text-slate-400 hover:text-emerald-800 hover:bg-emerald-100 rounded transition-colors cursor-pointer"
                                title={isExpanded ? 'Collapse slab details' : 'Expand slab details'}
                              >
                                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                              </button>

                              {isEditingZone ? (
                                <div className="flex flex-col gap-1">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingZoneRow.value}
                                    onChange={(e) => handleZoneKeystroke(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleZoneCommit();
                                      if (e.key === 'Escape') setEditingZoneRow(null);
                                    }}
                                    onBlur={handleZoneCommit}
                                    className={`px-2 py-0.5 text-xs font-mono font-bold rounded border ${
                                      editingZoneRow.error ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/10 text-rose-900 dark:text-rose-300 ring-1 ring-rose-400' : 'border-emerald-500 bg-white dark:bg-[var(--bg-card)] text-slate-900 dark:text-white'
                                    } outline-none shadow-xs`}
                                  />
                                  {editingZoneRow.error && (
                                    <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold">{editingZoneRow.error}</span>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditingZoneRow({ id: `slab-${s.id}`, type: 'slab', recordId: s.id, value: s.zone, error: null })}
                                  className="font-mono text-emerald-950 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100/90 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-500/30 font-black text-xs sm:text-[13px] text-left transition-colors cursor-pointer"
                                  title="Click to edit zone"
                                >
                                  {s.zone}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* 2. Country / Postcode (Slab row -> "—") */}
                          <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-slate-400 dark:text-slate-500 font-medium select-none">—</td>

                          {/* 3. Basis-Aware Weight Range (Click toggles expand) */}
                          <td
                            onClick={() => toggleExpand(s.id)}
                            className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 font-mono font-bold text-slate-800 dark:text-white whitespace-nowrap cursor-pointer hover:text-emerald-800"
                            title="Click to view & edit slab fields"
                          >
                            <span className="hover:underline decoration-slate-400 underline-offset-2">{weightRangeText}</span>
                          </td>

                          {/* 4. Click-to-Edit Basis Chip (§3) */}
                          <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10">
                            {isEditingBasis ? (
                              <select
                                autoFocus
                                defaultValue={s.rate_basis}
                                onChange={(e) => handleBasisChange(s, e.target.value)}
                                onBlur={() => setEditingBasisSlabId(null)}
                                className="px-2 py-1 text-xs font-bold rounded-lg border-2 border-emerald-500 bg-white dark:bg-[var(--bg-card)] text-slate-900 dark:text-white outline-none shadow-xs"
                              >
                                <option value="FLAT">FLAT (Ceiling)</option>
                                <option value="PER_KG">PER_KG (Bracket)</option>
                                <option value="INCREMENTAL_PER_KG">INCREMENTAL_PER_KG (Step)</option>
                                <option value="COUNTRY">COUNTRY (Remove slab)</option>
                              </select>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setEditingBasisSlabId(s.id)}
                                className={`px-2.5 py-0.5 rounded text-xs font-bold uppercase transition-transform hover:scale-105 cursor-pointer border ${
                                  s.rate_basis === 'PER_KG'
                                    ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30 hover:bg-amber-100'
                                    : s.rate_basis === 'FLAT'
                                    ? 'bg-sky-50 dark:bg-sky-500/10 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30 hover:bg-sky-100'
                                    : 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100'
                                }`}
                                title="Click to change rate basis"
                              >
                                {s.rate_basis}
                              </button>
                            )}
                          </td>

                          {/* 5. Click-to-Edit Category Column */}
                          <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-slate-800 dark:text-white font-semibold">
                            {isEditingCategory ? (
                              <select
                                autoFocus
                                defaultValue={s.category || 'PARCEL'}
                                onChange={(e) => handleCategoryChange(s, e.target.value as any)}
                                onBlur={() => setEditingCategorySlabId(null)}
                                className="px-2 py-1 text-xs font-semibold rounded border border-emerald-500 bg-white dark:bg-[var(--bg-card)] outline-none"
                              >
                                {CATEGORY_OPTIONS.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setEditingCategorySlabId(s.id)}
                                className="px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                title="Click to change category"
                              >
                                {s.category || 'PARCEL'}
                              </button>
                            )}
                          </td>

                          {/* 6. Basis-Aware Rate (Click toggles expand) */}
                          <td
                            onClick={() => toggleExpand(s.id)}
                            className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap text-sm cursor-pointer hover:text-emerald-800"
                            title="Click to view & edit slab fields"
                          >
                            <span className="hover:underline decoration-slate-400 underline-offset-2">{rateText}</span>
                          </td>

                          {/* 7. Actions */}
                          <td className="px-4 py-3.5 border-b border-slate-100 dark:border-white/10 text-right">
                            <div className="flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100">
                              <button
                                onClick={() => openEditForSlab(s)}
                                className="p-1.5 text-slate-600 dark:text-slate-300 hover:text-[var(--brand-hover)] hover:bg-slate-100/5:bg-white border border-transparent hover:border-slate-300/20 dark:hover:border-white rounded-lg cursor-pointer transition-all"
                                title="Edit in full form"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                onClick={() => setDeletingSlabId(s.id)}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg cursor-pointer transition-all"
                                title="Delete Slab"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* ── §4: Expandable Detail Sub-Row ── */}
                        {isExpanded && (
                          <tr className="bg-slate-50 dark:bg-white/5 border-b-2 border-slate-300 dark:border-white/15 animate-in fade-in duration-150">
                            <td colSpan={7} className="px-4 py-3.5.5 pl-10 border-b border-slate-100 dark:border-white/10">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between gap-3 flex-wrap">
                                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                                    <span>{s.rate_basis} Slab Configuration (Zone {s.zone})</span>
                                    <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 normal-case">
                                      — click any value to edit inline or use Update
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => openEditForSlab(s)}
                                    className="px-3.5 py-1 text-xs font-bold bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-lg shadow-2xs flex items-center gap-1.5 cursor-pointer transition-all"
                                    title="Update slab configuration"
                                  >
                                    <Pencil size={12} />
                                    <span>Update Slab</span>
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                  {/* FLAT Fields (§4): Up to weight, Rate, Min charge, Effective from, Effective to */}
                                  {s.rate_basis === 'FLAT' && (
                                    <>
                                      <DrawerField
                                        label="Up to weight (kg)"
                                        value={s.upto_weight_kg != null ? `${s.upto_weight_kg}` : ''}
                                        unit="kg"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'upto_weight_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'upto_weight_kg', value: String(s.upto_weight_kg ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'upto_weight_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Rate (INR)"
                                        value={s.rate != null ? `${s.rate}` : ''}
                                        prefix="₹"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'rate'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'rate', value: String(s.rate ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'rate', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Min charge (INR)"
                                        value={s.min_charge != null ? `${s.min_charge}` : ''}
                                        prefix="₹"
                                        placeholder="None"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'min_charge'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'min_charge', value: String(s.min_charge ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'min_charge', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective from"
                                        value={s.effective_from ? s.effective_from.split('T')[0] : ''}
                                        placeholder="Always"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_from'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_from', value: s.effective_from ? s.effective_from.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_from', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective to"
                                        value={s.effective_to ? s.effective_to.split('T')[0] : ''}
                                        placeholder="Indefinite"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_to'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_to', value: s.effective_to ? s.effective_to.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_to', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                    </>
                                  )}

                                  {/* PER_KG Fields (§4): From weight, Up to weight, Min weight, Rate/kg, Min charge, Effective from, Effective to */}
                                  {s.rate_basis === 'PER_KG' && (
                                    <>
                                      <DrawerField
                                        label="From weight (kg)"
                                        value={s.from_weight_kg != null ? `${s.from_weight_kg}` : ''}
                                        unit="kg"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'from_weight_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'from_weight_kg', value: String(s.from_weight_kg ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'from_weight_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Up to weight (kg)"
                                        value={s.upto_weight_kg != null ? `${s.upto_weight_kg}` : ''}
                                        unit="kg"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'upto_weight_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'upto_weight_kg', value: String(s.upto_weight_kg ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'upto_weight_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Min weight (kg)"
                                        value={s.min_weight_kg != null ? `${s.min_weight_kg}` : ''}
                                        unit="kg"
                                        placeholder="None"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'min_weight_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'min_weight_kg', value: String(s.min_weight_kg ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'min_weight_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Rate/kg (INR)"
                                        value={s.rate != null ? `${s.rate}` : ''}
                                        prefix="₹"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'rate'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'rate', value: String(s.rate ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'rate', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Min charge (INR)"
                                        value={s.min_charge != null ? `${s.min_charge}` : ''}
                                        prefix="₹"
                                        placeholder="None"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'min_charge'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'min_charge', value: String(s.min_charge ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'min_charge', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective from"
                                        value={s.effective_from ? s.effective_from.split('T')[0] : ''}
                                        placeholder="Always"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_from'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_from', value: s.effective_from ? s.effective_from.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_from', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective to"
                                        value={s.effective_to ? s.effective_to.split('T')[0] : ''}
                                        placeholder="Indefinite"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_to'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_to', value: s.effective_to ? s.effective_to.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_to', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                    </>
                                  )}

                                  {/* INCREMENTAL_PER_KG Fields (§4): Base rate, Base weight, Step size, Rate/step, Min charge, Effective from, Effective to */}
                                  {s.rate_basis === 'INCREMENTAL_PER_KG' && (
                                    <>
                                      <DrawerField
                                        label="Base rate (INR)"
                                        value={s.base_rate != null ? `${s.base_rate}` : ''}
                                        prefix="₹"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'base_rate'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'base_rate', value: String(s.base_rate ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'base_rate', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Base weight (kg)"
                                        value={s.base_weight_kg != null ? `${s.base_weight_kg}` : ''}
                                        unit="kg"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'base_weight_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'base_weight_kg', value: String(s.base_weight_kg ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'base_weight_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Step size (kg)"
                                        value={s.increment_step_kg != null ? `${s.increment_step_kg}` : '1.0'}
                                        unit="kg"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'increment_step_kg'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'increment_step_kg', value: String(s.increment_step_kg ?? '1.0') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'increment_step_kg', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Rate/step (INR)"
                                        value={s.rate != null ? `${s.rate}` : ''}
                                        prefix="₹"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'rate'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'rate', value: String(s.rate ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'rate', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Min charge (INR)"
                                        value={s.min_charge != null ? `${s.min_charge}` : ''}
                                        prefix="₹"
                                        placeholder="None"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'min_charge'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'min_charge', value: String(s.min_charge ?? '') })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'min_charge', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective from"
                                        value={s.effective_from ? s.effective_from.split('T')[0] : ''}
                                        placeholder="Always"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_from'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_from', value: s.effective_from ? s.effective_from.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_from', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                      <DrawerField
                                        label="Effective to"
                                        value={s.effective_to ? s.effective_to.split('T')[0] : ''}
                                        placeholder="Indefinite"
                                        isEditing={editingDrawerField?.slabId === s.id && editingDrawerField.fieldName === 'effective_to'}
                                        onStartEdit={() => setEditingDrawerField({ slabId: s.id, fieldName: 'effective_to', value: s.effective_to ? s.effective_to.split('T')[0] : '' })}
                                        onCommit={(val) => handleDrawerFieldCommit(s, 'effective_to', val)}
                                        onCancel={() => setEditingDrawerField(null)}
                                      />
                                    </>
                                  )}

                                  {/* Update Button in Chips Bar */}
                                  <button
                                    type="button"
                                    onClick={() => openEditForSlab(s)}
                                    className="self-stretch px-3.5 py-2 text-xs font-bold border border-emerald-600/30 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 hover:border-emerald-600 rounded-xl flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-2xs"
                                    title="Edit and update full slab configuration"
                                  >
                                    <Pencil size={12} />
                                    <span>Update</span>
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  }
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Action Toolbar below table with full pagination & quick jump controls ── */}
        <div className="p-3.5 bg-slate-50 dark:bg-white/5 border-t-2 border-slate-300 dark:border-white/15 flex items-center justify-between gap-3 flex-wrap z-10 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => {
                setEditingEntry(null);
                setEntryForm({
                  zone: existingZoneNames[0] || '',
                  country: '',
                  match_type: 'COUNTRY',
                  match_value: '',
                  service: '',
                  from_weight_kg: '0',
                  upto_weight_kg: '',
                  rate_basis: 'FLAT',
                  rate: '',
                  category: 'PARCEL',
                  min_charge: '',
                  min_weight_kg: '',
                  base_rate: '',
                  base_weight_kg: '',
                  increment_step_kg: '1.0',
                });
                setIsFormOpen(true);
              }}
              className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl shadow-2xs flex items-center gap-2 cursor-pointer bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white transition-all shrink-0"
            >
              <Plus size={15} />
              <span>+ Add zone / rate entry</span>
            </button>
          </div>

          {/* Pagination Controls */}
          <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
            {/* Range text */}
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
              {filteredRows.length === 0 ? (
                '0 records'
              ) : (
                <>
                  Showing <span className="font-bold text-slate-900">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredRows.length)}</span> of <span className="font-bold text-slate-900 dark:text-white">{filteredRows.length}</span> entries (25 per page)
                </>
              )}
            </div>

            {/* Previous / Next Navigation */}
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[var(--bg-card)] hover:bg-slate-100/5 dark:hover:bg-white disabled:opacity-40 disabled:hover:bg-white text-slate-700 dark:text-slate-300 cursor-pointer disabled:cursor-not-allowed transition-all shadow-2xs"
                >
                  Prev
                </button>
                <div className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[var(--bg-card)] border border-slate-300 dark:border-white/15 text-xs font-mono font-bold text-slate-900 dark:text-white shadow-2xs">
                  Page {page} of {totalPages}
                </div>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[var(--bg-card)] hover:bg-slate-100/5 dark:hover:bg-white disabled:opacity-40 disabled:hover:bg-white text-slate-700 dark:text-slate-300 cursor-pointer disabled:cursor-not-allowed transition-all shadow-2xs"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Modal for Full Entry Creation / Editing ── */}
      <PortalModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={editingEntry ? `Edit ${editingEntry.type === 'zone' ? 'Zone Mapping' : 'Rate Slab'}` : `New Zone & Rate Entry (${partner.name})`}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveEntry} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="flex flex-col gap-1.5 font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-[12.5px]">
              <span>Zone identifier *</span>
              <input
                type="text"
                required
                placeholder="e.g. Zone 1, 3A"
                value={entryForm.zone}
                onChange={(e) => setEntryForm({ ...entryForm, zone: e.target.value })}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus: focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5 font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-[12.5px]">
              <span>Country Name</span>
              <input
                type="text"
                list="known-country-list"
                placeholder="e.g. United States"
                value={entryForm.country}
                onChange={(e) => setEntryForm({ ...entryForm, country: e.target.value })}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white focus: focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-slate-200 dark:border-white/10">
            <label className="flex flex-col gap-1.5 font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-[12.5px]">
              <span>Rate Basis</span>
              <select
                value={entryForm.rate_basis}
                onChange={(e) => setEntryForm({ ...entryForm, rate_basis: e.target.value as any })}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus: focus:ring-2 focus:ring-emerald-500 outline-none"
              >
                <option value="FLAT">FLAT (Ceiling)</option>
                <option value="PER_KG">PER_KG (Bracket)</option>
                <option value="INCREMENTAL_PER_KG">INCREMENTAL_PER_KG (Step)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-[12.5px]">
              <span>Up to Weight (kg)</span>
              <input
                type="number"
                step="0.1"
                placeholder="e.g. 0.5 or 30"
                value={entryForm.upto_weight_kg}
                onChange={(e) => setEntryForm({ ...entryForm, upto_weight_kg: e.target.value })}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus: focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </label>

            <label className="flex flex-col gap-1.5 font-bold text-slate-700 dark:text-slate-300 text-xs sm:text-[12.5px]">
              <span>Rate (INR)</span>
              <input
                type="number"
                step="0.01"
                placeholder="e.g. 1250"
                value={entryForm.rate}
                onChange={(e) => setEntryForm({ ...entryForm, rate: e.target.value })}
                className="premium-bezel px-3 py-2 bg-slate-50 dark:bg-white/5 text-xs sm:text-sm font-bold text-slate-900 dark:text-white focus: focus:ring-2 focus:ring-emerald-500 outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEntry}
              className="px-5 py-2 text-xs sm:text-sm font-bold bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white rounded-xl shadow-xs"
            >
              {savingEntry ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </PortalModal>

      {/* Delete Confirmation Modal */}
      <PortalModal
        isOpen={Boolean(deletingSlabId || deletingZoneId)}
        onClose={() => {
          setDeletingSlabId(null);
          setDeletingZoneId(null);
        }}
        title="Confirm Deletion"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            Are you sure you want to delete this {deletingSlabId ? 'rate slab' : 'zone mapping'}? This action cannot be undone.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setDeletingSlabId(null);
                setDeletingZoneId(null);
              }}
              className="px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100/5 dark:hover:bg-white rounded-lg"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => {
                if (deletingSlabId) handleDeleteSlab(deletingSlabId);
                else if (deletingZoneId) handleDeleteZone(deletingZoneId);
              }}
              className="px-4 py-1.5 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg"
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>
        </div>
      </PortalModal>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Drawer Click-To-Edit Field Subcomponent
// ─────────────────────────────────────────────────────────────────────────────
function DrawerField({
  label,
  value,
  prefix,
  unit,
  placeholder = '—',
  isEditing,
  onStartEdit,
  onCommit,
  onCancel,
}: {
  label: string;
  value: string;
  prefix?: string;
  unit?: string;
  placeholder?: string;
  isEditing: boolean;
  onStartEdit: () => void;
  onCommit: (val: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const displayVal = value ? `${prefix || ''}${value}${unit ? ` ${unit}` : ''}` : placeholder;

  return (
    <div className="premium-bezel flex flex-col gap-1 px-3 py-2 min-w-[125px]">
      <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</span>
      {isEditing ? (
        <div className="flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onCommit(draft);
              if (e.key === 'Escape') onCancel();
            }}
            className="w-24 px-2 py-0.5 text-xs font-mono font-bold bg-slate-50 dark:bg-white/5 border-2 border-emerald-500 rounded outline-none text-slate-900 dark:text-white"
          />
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onCommit(draft);
            }}
            className="p-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer shadow-2xs"
            title="Save changes"
          >
            <Check size={11} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onCancel();
            }}
            className="p-1 rounded bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-300 cursor-pointer"
            title="Cancel"
          >
            <X size={11} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={onStartEdit}
          className="text-left font-mono text-xs font-bold text-slate-900 dark:text-white hover:text-emerald-700 hover:bg-slate-50/5 dark:hover:bg-white px-1 py-0.5 rounded transition-colors cursor-pointer group flex items-center justify-between gap-1"
          title="Click to edit value"
        >
          <span>{displayVal}</span>
          <Pencil size={10} className="text-slate-400 dark:text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity" />
        </button>
      )}
    </div>
  );
}
