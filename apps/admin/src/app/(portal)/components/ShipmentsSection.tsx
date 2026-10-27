'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import PortalModal from './PortalModal';
import { useRouter } from 'next/navigation';
import { 
  AdminShipment, 
  getApiBaseUrl, 
  documentsApi 
} from '@/lib/api';
import {
  Package,
  TrendingUp,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  Filter,
  Download,
  RefreshCw,
  PlusCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  Printer,
  FileText,
  Plus,
  Trash2,
  Layers,
  ShieldCheck,
  Tag as TagIcon,
  Calendar,
  X,
  ExternalLink,
  Truck,
  CheckSquare,
  Square,
  AlertCircle,
  Upload
} from 'lucide-react';
import { cn, Button } from '@uniex/shared-ui';
import { shipmentsApi } from '@uniex/api-client';
import { TONES, IconChip, Tag, type Tone } from './crm/CrmDashboardPanels';
import PageIntro from './PageIntro';
import ShipmentDetailModal from './ShipmentDetailModal';
import BulkImportModal from './BulkImportModal';

// ── Status Constants & Label Helpers ──────────────────────────────────────────

export const SHIPMENT_STATUSES = [
  'booked',
  'confirmed',
  'pickup_assigned',
  'picked_up',
  'received_hub',
  'weight_verified',
  'awb_generated',
  'vendor_allocated',
  'dispatched',
  'in_transit',
  'customs_cleared',
  'out_for_delivery',
  'delivered',
  'ndr',
  'on_hold',
  'return_to_origin',
  'returned',
  'cancelled',
];

// Single source of truth for which KPI bucket each status rolls up into.
// Every entry in SHIPMENT_STATUSES must appear here exactly once — this is
// what the "Total Consignments" KPI is cross-checked against at runtime.
type ShipmentKpiGroup = 'pending' | 'inTransit' | 'delivered' | 'exceptions';
export const STATUS_KPI_GROUP: Record<string, ShipmentKpiGroup> = {
  booked: 'pending',
  confirmed: 'pending',
  pickup_assigned: 'pending',
  picked_up: 'pending',
  received_hub: 'pending',
  weight_verified: 'pending',
  awb_generated: 'pending',
  vendor_allocated: 'pending',
  dispatched: 'inTransit',
  in_transit: 'inTransit',
  customs_cleared: 'inTransit',
  out_for_delivery: 'inTransit',
  delivered: 'delivered',
  ndr: 'exceptions',
  on_hold: 'exceptions',
  return_to_origin: 'exceptions',
  returned: 'exceptions',
  cancelled: 'exceptions',
};

if (process.env.NODE_ENV !== 'production') {
  const missing = SHIPMENT_STATUSES.filter((s) => !STATUS_KPI_GROUP[s]);
  if (missing.length) {
    // eslint-disable-next-line no-console
    console.warn(
      `[ShipmentsSection] STATUS_KPI_GROUP is missing ${missing.join(', ')} — these shipments ` +
      `will count toward Total Consignments but disappear from every other KPI tile.`
    );
  }
}

export const formatStatusLabel = (status: string): string => {
  if (!status) return '';
  const special: Record<string, string> = {
    ndr: 'NDR',
    awb_generated: 'AWB Generated',
    return_to_origin: 'Return to Origin',
    rto: 'RTO',
    pickup_assigned: 'Pickup Assigned',
    received_hub: 'Received at Hub',
    weight_verified: 'Weight Verified',
    vendor_allocated: 'Carrier Allocated',
    customs_cleared: 'Customs Cleared',
    out_for_delivery: 'Out for Delivery',
    in_transit: 'In Transit',
  };
  const key = status.toLowerCase();
  if (special[key]) return special[key];
  return status.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
};

export const getStatusTone = (status: string): Tone => {
  const s = status?.toLowerCase() || '';
  if (s === 'delivered') return 'brand';
  if (['in_transit', 'dispatched', 'out_for_delivery', 'customs_cleared'].includes(s)) return 'sky';
  if (['booked', 'confirmed', 'pickup_assigned', 'picked_up', 'received_hub', 'weight_verified'].includes(s)) return 'amber';
  if (['awb_generated', 'vendor_allocated'].includes(s)) return 'teal';
  if (['on_hold', 'ndr'].includes(s)) return 'rose';
  if (['cancelled', 'return_to_origin', 'returned'].includes(s)) return 'red';
  return 'slate';
};

// ── API Fetch Helper ─────────────────────────────────────────────────────────

async function fetchAdminShipments(userRole: string, status?: string): Promise<AdminShipment[]> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
  const baseUrl = getApiBaseUrl();
  const isAdminRole = !userRole || ['superadmin', 'admin', 'operations', 'hub_manager', 'finance', 'crm', 'marketing'].includes(userRole);

  const candidateEndpoints = isAdminRole
    ? ['/api/admin/shipments?limit=500', '/api/operations/shipments?limit=200']
    : ['/api/operations/shipments?limit=200', '/api/admin/shipments?limit=500'];

  let lastError: Error | null = null;
  for (const endpoint of candidateEndpoints) {
    const url = status && status !== 'all' ? `${baseUrl}${endpoint}&status=${encodeURIComponent(status)}` : `${baseUrl}${endpoint}`;
    try {
      const res = await fetch(url, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (res.ok) {
        return await res.json();
      }

      const errText = await res.text();
      lastError = new Error(`Failed to load shipments (${res.status}): ${errText}`);
      // Fall through to try candidate endpoint on 403 (insufficient role), 404, or 422
      if (![401, 403, 404, 422].includes(res.status)) {
        throw lastError;
      }
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e));
      // Network or hard error, keep trying remaining candidates
    }
  }

  throw lastError || new Error('Failed to load shipments');
}

// ── Add Tracking Modal ───────────────────────────────────────────────────────

export function AddTrackingScanModal({
  shipmentId,
  bookingNumber,
  onClose,
  onDone,
}: {
  shipmentId: number;
  bookingNumber: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [form, setForm] = useState({ status: 'in_transit', location: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.status.trim()) {
      setError('Status is required');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const res = await fetch(`${getApiBaseUrl()}/api/shipments/${shipmentId}/tracking`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          status: form.status,
          location: form.location || null,
          description: form.description || null,
        }),
      });
      if (!res.ok) {
        let detail = 'Failed to append tracking milestone';
        try {
          const err = await res.json();
          if (typeof err?.detail === 'string') detail = err.detail;
        } catch { /* keep the generic message */ }
        throw new Error(detail);
      }
      const saved = await res.json().catch(() => null);
      onDone();
      if (saved && saved.status_advanced === false && saved.status_note) {
        // The milestone is on the timeline, but the shipment's own status was held back.
        setNotice(`Milestone recorded, but the shipment status stays "${String(saved.shipment_status || '').replace(/_/g, ' ')}": ${saved.status_note}`);
        return;
      }
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Failed to add tracking event');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PortalModal onClose={onClose} ariaLabel="Add Tracking Milestone">
      <div role="dialog" aria-modal="true" aria-labelledby="tracking-milestone-title" className="crm-smooth rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] max-w-lg w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border-default)]">
          <div className="flex items-center gap-2">
            <IconChip icon={Truck} tone="sky" size="md" />
            <div>
              <h3 id="tracking-milestone-title" className="text-base font-semibold text-[var(--text-primary)]">Add Tracking Milestone</h3>
              <p className="text-xs text-[var(--text-muted)] font-mono">Consignment: {bookingNumber}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Milestone Status <span className="text-rose-500 font-bold">*</span>
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm(f => ({ ...f, status: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)]"
            >
              {SHIPMENT_STATUSES.map(s => (
                <option key={s} value={s}>{formatStatusLabel(s)}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Scan Location (Hub / City)
            </label>
            <input
              type="text"
              value={form.location}
              onChange={(e) => setForm(f => ({ ...f, location: e.target.value }))}
              placeholder="e.g. Gateway Hub Mumbai, FRA Customs"
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Event Description / Notes
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
              placeholder="e.g. Shipment received at sorting hub, customs clearance in progress"
              className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)] resize-none"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertCircle size={14} /> {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3 font-medium flex items-start gap-1.5">
              <AlertCircle size={14} className="mt-0.5 shrink-0" /> <span>{notice}</span>
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-default)]">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving} className="gap-1.5">
              {saving ? <RefreshCw size={13} className="animate-spin" /> : <Plus size={13} />}
              {saving ? 'Recording Scan...' : 'Record Milestone'}
            </Button>
          </div>
        </form>
      </div>
    </PortalModal>
  );
}

// ── Document Print / Download Menu ──────────────────────────────────────────

function ShipmentPrintMenu({ shipment }: { shipment: AdminShipment }) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const downloadFile = async (url: string, filename: string) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    const fullUrl = url.startsWith('http') ? url : `${getApiBaseUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
    const res = await fetch(fullUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const blob = await res.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
  };

  const handleDownload = async (type: 'merged' | 'label' | 'awb' | 'proforma' | 'kyc') => {
    setDownloading(type);
    try {
      if (type === 'merged') {
        await downloadFile(
          `/api/shipments/${shipment.id}/all-documents?booking_number=${encodeURIComponent(shipment.booking_number)}`,
          `Complete_Pack_${shipment.booking_number}.pdf`
        );
      } else if (type === 'label') {
        await downloadFile(
          `/api/shipments/${shipment.id}/label?booking_number=${encodeURIComponent(shipment.booking_number)}`,
          `Thermal_Label_${shipment.booking_number}.pdf`
        );
      } else if (type === 'awb') {
        await downloadFile(
          `/api/shipments/${shipment.id}/awb?booking_number=${encodeURIComponent(shipment.booking_number)}`,
          `AWB_AeroBill_${shipment.booking_number}.pdf`
        );
      } else if (type === 'proforma') {
        await downloadFile(
          `/api/shipments/${shipment.id}/proforma-invoice?booking_number=${encodeURIComponent(shipment.booking_number)}`,
          `Proforma_Invoice_${shipment.booking_number}.pdf`
        );
      } else if (type === 'kyc') {
        await downloadFile(
          `/api/shipments/${shipment.id}/kyc?booking_number=${encodeURIComponent(shipment.booking_number)}`,
          `KYC_Documents_${shipment.booking_number}.pdf`
        );
      }
      setOpen(false);
    } catch (err: any) {
      alert(`Could not download document: ${err.message || 'Error'}`);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        title="Print & Download Documents"
        className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors flex items-center gap-0.5 cursor-pointer"
      >
        {downloading ? (
          <RefreshCw size={15} className="animate-spin text-[var(--brand-primary)]" />
        ) : (
          <Printer size={15} />
        )}
        <ChevronDown size={11} className={cn('opacity-60 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-60 z-[60] rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-2xl p-1.5 text-xs animate-in fade-in zoom-in-95 duration-100">
          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-default)] mb-1">
            Consignment Documents
          </div>

          <button
            type="button"
            onClick={() => handleDownload('merged')}
            disabled={downloading !== null}
            className="w-full text-left px-2.5 py-1.5 rounded-lg font-semibold flex items-center justify-between text-[var(--brand-hover)] dark:text-emerald-400 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Layers size={13} />
              <span>Full Pack (Merged PDF)</span>
            </div>
            {downloading === 'merged' && <RefreshCw size={11} className="animate-spin" />}
          </button>

          <button
            type="button"
            onClick={() => handleDownload('label')}
            disabled={downloading !== null}
            className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <TagIcon size={13} className="text-amber-500" />
              <span>Thermal Label (4x6 Sticker)</span>
            </div>
            {downloading === 'label' && <RefreshCw size={11} className="animate-spin" />}
          </button>

          <button
            type="button"
            onClick={() => handleDownload('awb')}
            disabled={downloading !== null}
            className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <FileText size={13} className="text-sky-500" />
              <span>Air Waybill (Aero-Bill)</span>
            </div>
            {downloading === 'awb' && <RefreshCw size={11} className="animate-spin" />}
          </button>

          <button
            type="button"
            onClick={() => handleDownload('proforma')}
            disabled={downloading !== null}
            className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <FileText size={13} className="text-indigo-500" />
              <span>Customs Proforma Invoice</span>
            </div>
            {downloading === 'proforma' && <RefreshCw size={11} className="animate-spin" />}
          </button>

          <button
            type="button"
            onClick={() => handleDownload('kyc')}
            disabled={downloading !== null}
            className="w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck size={13} className="text-violet-500" />
              <span>Verified Customer KYC</span>
            </div>
            {downloading === 'kyc' && <RefreshCw size={11} className="animate-spin" />}
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main Shipments Section Component ─────────────────────────────────────────

export default function ShipmentsSection({ userRole = 'admin' }: { userRole?: string }) {
  const router = useRouter();

  // Primary Data State
  const [shipments, setShipments] = useState<AdminShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filtering & Search State
  const [statusFilter, setStatusFilter] = useState('');
  const [carrierFilter, setCarrierFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [dateError, setDateError] = useState('');

  // Per-column filter state
  const [colFilters, setColFilters] = useState({
    bookingNumber: '',
    customer: '',
    route: '',
    courier: '',
    weight: '',
    date: '',
    total: '',
    status: '',
  });

  // Sorting & Pagination State
  const [sortField, setSortField] = useState<string>('created_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showColFilterRow, setShowColFilterRow] = useState(false);

  // Multi-Select & Bulk Dispatch State
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkCarrier, setBulkCarrier] = useState('dhl');
  const [bulkDispatching, setBulkDispatching] = useState(false);
  const [bulkDownloadingAWB, setBulkDownloadingAWB] = useState(false);
  const [batchPrintingLabels, setBatchPrintingLabels] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals State
  const [selectedShipmentForDetail, setSelectedShipmentForDetail] = useState<AdminShipment | null>(null);
  const [trackingModalShipment, setTrackingModalShipment] = useState<AdminShipment | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Group filters are client-side only — don't pass them to the API as a status value
  const GROUP_FILTERS = ['in_transit_group', 'pending_group', 'exceptions_group'];

  // Load Shipments Callback
  // Always fetches ALL shipments without a status filter so KPI counts remain
  // accurate when the user clicks a KPI card. Status filtering is done
  // client-side in filteredShipments, leaving the counts stable.
  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminShipments(userRole, '');
      setShipments(data || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to retrieve shipments directory');
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Deep link from an alert: /shipments?awb=<AWB>&focus=<id> filters to the shipment and opens it.
  const focusId = useRef<number | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const awb = params.get('awb');
    const focus = Number(params.get('focus'));
    if (awb) setSearchQ(awb);
    if (Number.isInteger(focus) && focus > 0) focusId.current = focus;
  }, []);
  useEffect(() => {
    if (focusId.current === null || shipments.length === 0) return;
    const target = shipments.find((s) => s.id === focusId.current);
    focusId.current = null;
    if (target) setSelectedShipmentForDetail(target);
  }, [shipments]);

  // Reset pagination when any filter changes
  useEffect(() => {
    setPage(1);
  }, [statusFilter, carrierFilter, searchQ, fromDate, toDate, colFilters, pageSize]);

  // Date Range Validation
  useEffect(() => {
    if (fromDate && toDate && new Date(fromDate) > new Date(toDate)) {
      setDateError('Start date cannot be after end date');
    } else {
      setDateError('');
    }
  }, [fromDate, toDate]);

  // KPI Calculations — every shipment is counted into exactly one group via
  // STATUS_KPI_GROUP, so total always equals the sum of the other four,
  // including for statuses (e.g. picked_up, awb_generated, vendor_allocated)
  // that don't have their own dedicated tile.
  const kpis = useMemo(() => {
    const total = shipments.length;
    let inTransit = 0;
    let delivered = 0;
    let pending = 0;
    let exceptions = 0;

    for (const s of shipments) {
      const group = STATUS_KPI_GROUP[s.status?.toLowerCase()];
      if (group === 'inTransit') inTransit++;
      else if (group === 'delivered') delivered++;
      else if (group === 'pending') pending++;
      else if (group === 'exceptions') exceptions++;
    }

    return { total, inTransit, delivered, pending, exceptions };
  }, [shipments]);

  // Unique Carriers for Filter Dropdown
  const availableCarriers = useMemo(() => {
    const set = new Set<string>();
    shipments.forEach(s => {
      if (s.courier_name?.trim()) set.add(s.courier_name.trim());
    });
    return Array.from(set).sort();
  }, [shipments]);

  // Filtered Shipments
  const filteredShipments = useMemo(() => {
    return shipments.filter((s) => {
      // 1. Status Filter
      if (statusFilter && statusFilter !== 'all') {
        const sStatus = s.status?.toLowerCase();
        const fStatus = statusFilter.toLowerCase();
        if (fStatus === 'in_transit_group') {
          if (STATUS_KPI_GROUP[sStatus] !== 'inTransit') return false;
        } else if (fStatus === 'pending_group') {
          if (STATUS_KPI_GROUP[sStatus] !== 'pending') return false;
        } else if (fStatus === 'exceptions_group') {
          if (STATUS_KPI_GROUP[sStatus] !== 'exceptions') return false;
        } else if (sStatus !== fStatus) {
          return false;
        }
      }

      // 2. Carrier Filter
      if (carrierFilter && (s.courier_name || '').toLowerCase() !== carrierFilter.toLowerCase()) {
        return false;
      }

      // 3. Date Range Filter
      if (fromDate) {
        const itemDate = new Date(s.created_at).getTime();
        const filterStart = new Date(fromDate).setHours(0, 0, 0, 0);
        if (itemDate < filterStart) return false;
      }
      if (toDate) {
        const itemDate = new Date(s.created_at).getTime();
        const filterEnd = new Date(toDate).setHours(23, 59, 59, 999);
        if (itemDate > filterEnd) return false;
      }

      // 4. Global Search Query
      if (searchQ.trim()) {
        const q = searchQ.toLowerCase().trim();
        const match =
          (s.booking_number || '').toLowerCase().includes(q) ||
          (s.awb_number || '').toLowerCase().includes(q) ||
          (s.carrier_awb || '').toLowerCase().includes(q) ||
          (s.sender_name || '').toLowerCase().includes(q) ||
          (s.receiver_name || '').toLowerCase().includes(q) ||
          (s.sender_city || '').toLowerCase().includes(q) ||
          (s.receiver_city || '').toLowerCase().includes(q) ||
          (s.receiver_country || '').toLowerCase().includes(q) ||
          (s.user_email || '').toLowerCase().includes(q) ||
          (s.courier_name || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      // 5. Per-Column Filters
      if (colFilters.bookingNumber && !(s.booking_number || '').toLowerCase().includes(colFilters.bookingNumber.toLowerCase())) return false;
      if (colFilters.customer && !((s.user_email || '') + (s.sender_name || '') + (s.receiver_name || '')).toLowerCase().includes(colFilters.customer.toLowerCase())) return false;
      if (colFilters.route && !((s.sender_city || '') + (s.receiver_city || '') + (s.receiver_country || '')).toLowerCase().includes(colFilters.route.toLowerCase())) return false;
      if (colFilters.courier && !(s.courier_name || '').toLowerCase().includes(colFilters.courier.toLowerCase())) return false;
      if (colFilters.weight && !String(s.chargeable_weight ?? s.actual_weight ?? '').toLowerCase().includes(colFilters.weight.toLowerCase())) return false;
      if (colFilters.date && !new Date(s.created_at).toLocaleDateString('en-IN').toLowerCase().includes(colFilters.date.toLowerCase())) return false;
      if (colFilters.total && !String(s.total_price ?? '').toLowerCase().includes(colFilters.total.toLowerCase())) return false;
      if (colFilters.status && s.status !== colFilters.status) return false;

      return true;
    });
  }, [shipments, statusFilter, carrierFilter, fromDate, toDate, searchQ, colFilters]);

  // Sorted Shipments
  const sortedShipments = useMemo(() => {
    return [...filteredShipments].sort((a, b) => {
      let valA: any = '';
      let valB: any = '';

      switch (sortField) {
        case 'booking_number':
          valA = a.booking_number || '';
          valB = b.booking_number || '';
          break;
        case 'customer':
          valA = a.user_email || a.sender_name || '';
          valB = b.user_email || b.sender_name || '';
          break;
        case 'route':
          valA = (a.sender_city || '') + (a.receiver_country || '');
          valB = (b.sender_city || '') + (b.receiver_country || '');
          break;
        case 'courier':
          valA = a.courier_name || '';
          valB = b.courier_name || '';
          break;
        case 'weight':
          valA = a.chargeable_weight ?? a.actual_weight ?? 0;
          valB = b.chargeable_weight ?? b.actual_weight ?? 0;
          break;
        case 'date':
          valA = new Date(a.created_at).getTime();
          valB = new Date(b.created_at).getTime();
          break;
        case 'total':
          valA = a.total_price || 0;
          valB = b.total_price || 0;
          break;
        case 'status':
          valA = a.status || '';
          valB = b.status || '';
          break;
        default:
          valA = new Date(a.created_at).getTime();
          valB = new Date(b.created_at).getTime();
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredShipments, sortField, sortOrder]);

  // Paginated View
  const totalPages = Math.max(1, Math.ceil(sortedShipments.length / pageSize));
  const startIndex = (page - 1) * pageSize;
  const paginatedShipments = sortedShipments.slice(startIndex, startIndex + pageSize);

  // Sorting Handler
  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  // Clear Filters Handler
  const handleClearFilters = () => {
    setStatusFilter('');
    setCarrierFilter('');
    setSearchQ('');
    setFromDate('');
    setToDate('');
    setDateError('');
    setColFilters({
      bookingNumber: '',
      customer: '',
      route: '',
      courier: '',
      weight: '',
      date: '',
      total: '',
      status: '',
    });
    setPage(1);
  };

  // Active Filter Count
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (statusFilter && statusFilter !== 'all') count++;
    if (carrierFilter) count++;
    if (searchQ.trim()) count++;
    if (fromDate || toDate) count++;
    count += Object.values(colFilters).filter(Boolean).length;
    return count;
  }, [statusFilter, carrierFilter, searchQ, fromDate, toDate, colFilters]);

  // Multi-Select Handlers
  const handleToggleSelectAll = () => {
    if (paginatedShipments.every(s => selectedIds.includes(s.id))) {
      const pageIds = new Set(paginatedShipments.map(s => s.id));
      setSelectedIds(prev => prev.filter(id => !pageIds.has(id)));
    } else {
      const combined = new Set([...selectedIds, ...paginatedShipments.map(s => s.id)]);
      setSelectedIds(Array.from(combined));
    }
  };

  const handleToggleSelectOne = (id: number) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Copy AWB
  const handleCopyAwb = (awb: string) => {
    navigator.clipboard.writeText(awb);
    setCopiedId(awb);
    setTimeout(() => setCopiedId(null), 1800);
  };

  // Export CSV Handler
  const handleExportCSV = (exportSelectedOnly = false) => {
    const listToExport = exportSelectedOnly
      ? sortedShipments.filter(s => selectedIds.includes(s.id))
      : sortedShipments;

    if (listToExport.length === 0) {
      alert(exportSelectedOnly ? 'Please select at least one shipment to export.' : 'No shipments available to export.');
      return;
    }

    const headers = [
      'Booking Number',
      'AWB Number',
      'Status',
      'Sender Name',
      'Sender City',
      'Sender Phone',
      'Receiver Name',
      'Destination City',
      'Destination Country',
      'Courier Name',
      'Actual Weight (Kg)',
      'Chargeable Weight (Kg)',
      'Total Price (INR)',
      'Created Date'
    ];

    const rows = listToExport.map(s => {
      const dateStr = s.created_at ? new Date(s.created_at).toLocaleDateString('en-IN') : '';
      return [
        `"${s.booking_number || ''}"`,
        `"${s.awb_number || ''}"`,
        `"${s.status || ''}"`,
        `"${(s.sender_name || '').replace(/"/g, '""')}"`,
        `"${(s.sender_city || '').replace(/"/g, '""')}"`,
        `"${(s.sender_phone || '').replace(/"/g, '""')}"`,
        `"${(s.receiver_name || '').replace(/"/g, '""')}"`,
        `"${(s.receiver_city || '').replace(/"/g, '""')}"`,
        `"${(s.receiver_country || '').replace(/"/g, '""')}"`,
        `"${(s.courier_name || '').replace(/"/g, '""')}"`,
        s.actual_weight || 0,
        s.chargeable_weight || s.actual_weight || 0,
        s.total_price || 0,
        `"${dateStr}"`
      ];
    });

    const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `uniex_shipments_${exportSelectedOnly ? 'selected_' : ''}${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Bulk Dispatch Handler
  const handleBulkDispatch = async () => {
    if (selectedIds.length === 0) {
      alert('Please select at least one shipment for bulk dispatch.');
      return;
    }
    if (!confirm(`Are you sure you want to dispatch ${selectedIds.length} shipments to ${bulkCarrier.toUpperCase()}?`)) {
      return;
    }

    setBulkDispatching(true);
    setBulkMessage(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const res = await fetch(`${getApiBaseUrl()}/api/carriers/shipments/bulk/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          shipment_ids: selectedIds,
          carrier_code: bulkCarrier,
        }),
      });

      if (!res.ok) {
        let detail = `Carrier bulk dispatch failed (HTTP ${res.status})`;
        try {
          const err = await res.json();
          if (typeof err?.detail === 'string') detail = err.detail;
        } catch { /* keep the generic message */ }
        throw new Error(detail);
      }
      const data = await res.json();
      const results: Array<{ shipment_id: number; booking_number?: string; success: boolean; error?: string; message?: string }> = data.results || [];
      const failed = results.filter((r) => !r.success);
      const successCount = results.length - failed.length;
      const label = (r: { shipment_id: number; booking_number?: string }) =>
        r.booking_number || shipments.find((s) => s.id === r.shipment_id)?.booking_number || `#${r.shipment_id}`;

      const lines = failed.slice(0, 5).map((r) => `${label(r)}: ${r.error || 'failed'}`);
      const more = failed.length > lines.length ? ` …and ${failed.length - lines.length} more.` : '';
      setBulkMessage({
        type: failed.length === 0 ? 'success' : 'error',
        text: failed.length === 0
          ? `Successfully dispatched ${successCount} of ${selectedIds.length} shipments to ${bulkCarrier.toUpperCase()}.`
          : `Dispatched ${successCount} of ${selectedIds.length} to ${bulkCarrier.toUpperCase()}. ${failed.length} could not be dispatched — ${lines.join(' | ')}${more}`,
      });
      // Leave the failed ones selected so they can be fixed and retried.
      setSelectedIds(failed.map((r) => r.shipment_id));
      void loadData();
    } catch (err: any) {
      setBulkMessage({
        type: 'error',
        text: `Bulk dispatch failed: ${err.message || 'Unknown network error'}`
      });
    } finally {
      setBulkDispatching(false);
    }
  };

  // Bulk AWB/Label download — triggers individual downloads for each selected shipment that has a booking number
  const handleBulkAWBDownload = async () => {
    if (selectedIds.length === 0) return;
    const selectedShipments = sortedShipments.filter(s => selectedIds.includes(s.id));
    setBulkDownloadingAWB(true);
    setBulkMessage(null);
    const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
    let successCount = 0;
    for (const s of selectedShipments) {
      try {
        const url = `${getApiBaseUrl()}/api/shipments/${s.id}/awb?booking_number=${encodeURIComponent(s.booking_number)}`;
        const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!res.ok) continue;
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = `AWB_${s.booking_number}.pdf`;
        a.click();
        URL.revokeObjectURL(objUrl);
        successCount++;
        await new Promise(r => setTimeout(r, 300));
      } catch { /* skip failed */ }
    }
    setBulkDownloadingAWB(false);
    setBulkMessage({ type: 'success', text: `Downloaded AWB for ${successCount} of ${selectedShipments.length} shipments.` });
  };

  // Consolidated 4x6 thermal label roll generation & download
  const handleBatchLabelsRoll = async () => {
    if (selectedIds.length === 0) return;
    setBatchPrintingLabels(true);
    setBulkMessage(null);
    try {
      const blob = await shipmentsApi.batchLabels(selectedIds);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Batch_Labels_${selectedIds.length}_shipments_${new Date().toISOString().slice(0, 10)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setBulkMessage({
        type: 'success',
        text: `Consolidated 4x6 thermal label roll generated and downloaded for ${selectedIds.length} shipments.`
      });
    } catch (err: unknown) {
      setBulkMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to generate consolidated 4x6 labels roll.'
      });
    } finally {
      setBatchPrintingLabels(false);
    }
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 pb-16">
      {/* ── Page Header (CRM Intro Pattern) ────────────────────────── */}
      <PageIntro
        icon={Package}
        title="Shipments Directory"
        description="Air Waybill manifest directory, real-time carrier telemetry, milestone tracking and dispatch operations."
        stat={`${filteredShipments.length} matching`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="outline"
              onClick={() => handleExportCSV(false)}
              className="gap-1.5 text-xs py-1.5"
            >
              <Download size={13} /> Export CSV
            </Button>
            <Button
              variant="outline"
              onClick={loadData}
              disabled={loading}
              className="gap-1.5 text-xs py-1.5"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowBulkModal(true)}
              className="gap-1.5 text-xs py-1.5"
            >
              <Upload size={13} /> Bulk CSV Booking
            </Button>
            <Button
              variant="primary"
              onClick={() => router.push('/booking')}
              className="gap-1.5 text-xs py-1.5"
            >
              <PlusCircle size={14} /> New Booking
            </Button>
          </div>
        }
      />

      {/* ── KPI Metric Strip (CRM Stage Cards) ───────────────────────── */}
      <div className="@container">
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {/* 1. Total Shipments */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'all' || !statusFilter ? '' : '')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors',
                TONES.sky.tint,
                !statusFilter && 'ring-2 ring-[var(--brand-primary)]'
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Total Consignments
                </span>
                <IconChip icon={Package} tone="sky" size="md" />
              </span>
              <span className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                {kpis.total.toLocaleString()}
              </span>
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">All registered bookings</span>
            </button>
          </li>

          {/* 2. In Transit */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'in_transit_group' ? '' : 'in_transit_group')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors',
                TONES.brand.tint,
                statusFilter === 'in_transit_group' && 'ring-2 ring-[var(--brand-primary)]'
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  In Transit
                </span>
                <IconChip icon={TrendingUp} tone="brand" size="md" />
              </span>
              <span className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                {kpis.inTransit.toLocaleString()}
              </span>
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">Moving towards destination</span>
            </button>
          </li>

          {/* 3. Delivered */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'delivered' ? '' : 'delivered')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors',
                TONES.teal.tint,
                statusFilter === 'delivered' && 'ring-2 ring-[var(--brand-primary)]'
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Delivered
                </span>
                <IconChip icon={CheckCircle2} tone="teal" size="md" />
              </span>
              <span className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)]">
                {kpis.delivered.toLocaleString()}
              </span>
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">POD confirmed</span>
            </button>
          </li>

          {/* 4. Pending Dispatch */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'pending_group' ? '' : 'pending_group')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors',
                TONES.amber.tint,
                statusFilter === 'pending_group' && 'ring-2 ring-[var(--brand-primary)]'
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Pending Dispatch
                </span>
                <IconChip icon={Clock} tone="amber" size="md" />
              </span>
              <span className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-amber-600 dark:text-amber-400">
                {kpis.pending.toLocaleString()}
              </span>
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">Booked / in hub</span>
            </button>
          </li>

          {/* 5. Exceptions & Held */}
          <li className="bg-[var(--bg-card)] col-span-2 sm:col-span-1">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'exceptions_group' ? '' : 'exceptions_group')}
              className={cn(
                'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-colors',
                TONES.rose.tint,
                statusFilter === 'exceptions_group' && 'ring-2 ring-[var(--brand-primary)]'
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                  Exceptions / Held
                </span>
                <IconChip icon={AlertTriangle} tone="rose" size="md" />
              </span>
              <span className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-rose-600 dark:text-rose-400">
                {kpis.exceptions.toLocaleString()}
              </span>
              <span className="mt-1 text-[11px] text-[var(--text-muted)]">NDR, RTO or customs hold</span>
            </button>
          </li>
        </ul>
      </div>

      {/* ── Toolbar & Multi-Filter Control Strip ─────────────────────── */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Left: Global Search & Status */}
          <div className="flex items-center gap-2 flex-1 flex-wrap">
            {/* Search Input */}
            <div className="relative min-w-[260px] flex-1 sm:flex-initial">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search AWB, customer, city, country..."
                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] pl-9 pr-8 py-2 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)]"
              />
              {searchQ && (
                <button
                  type="button"
                  onClick={() => setSearchQ('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Status Dropdown */}
            <div className="min-w-[min(160px,100%)]">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)]"
              >
                <option value="">All Statuses ({shipments.length})</option>
                <option value="in_transit_group">In Transit Group</option>
                <option value="pending_group">Pending Group</option>
                <option value="exceptions_group">Exceptions Group</option>
                {SHIPMENT_STATUSES.map(s => (
                  <option key={s} value={s}>{formatStatusLabel(s)}</option>
                ))}
              </select>
            </div>

            {/* Carrier Dropdown */}
            {availableCarriers.length > 0 && (
              <div className="min-w-[min(140px,100%)]">
                <select
                  value={carrierFilter}
                  onChange={(e) => setCarrierFilter(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/20 focus:border-[var(--brand-primary)]"
                >
                  <option value="">All Carriers</option>
                  {availableCarriers.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Right: Date Range & Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Date Range Inputs */}
            <div className="flex w-full sm:w-auto items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
              <Calendar size={13} />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
                title="Filter by start date"
              />
              <span>→</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="min-w-0 flex-1 sm:flex-none bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none cursor-pointer"
                title="Filter by end date"
              />
              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => { setFromDate(''); setToDate(''); }}
                  className="text-[var(--text-muted)] hover:text-rose-500"
                  title="Clear dates"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Column Filters Toggle */}
            <Button
              variant="outline"
              onClick={() => setShowColFilterRow(!showColFilterRow)}
              className={cn('text-xs py-1.5 gap-1.5', showColFilterRow && 'border-[var(--brand-primary)] text-[var(--brand-hover)]')}
            >
              <Filter size={13} />
              <span>Columns</span>
            </Button>

            {/* Reset All Filters Button */}
            {activeFilterCount > 0 && (
              <Button
                variant="outline"
                onClick={handleClearFilters}
                className="text-xs py-1.5 gap-1 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:bg-rose-500/15 dark:hover:bg-rose-950/30"
              >
                Reset ({activeFilterCount})
              </Button>
            )}
          </div>
        </div>

        {/* Date Validation Alert */}
        {dateError && (
          <p className="text-xs text-rose-600 font-medium flex items-center gap-1 animate-in fade-in">
            <AlertCircle size={13} /> {dateError}
          </p>
        )}
      </div>

      {/* ── Bulk Actions Floating Bar (CRM Multi-Select) ─────────────── */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/90 dark:bg-indigo-950/60 shadow-md animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-lg bg-indigo-600 text-white font-bold text-xs shadow-xs">
              {selectedIds.length}
            </div>
            <span className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
              Shipments selected for batch operations
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={bulkCarrier}
              onChange={(e) => setBulkCarrier(e.target.value)}
              className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
            >
              <option value="dhl">Dispatch via DHL Express</option>
              <option value="atlantic">Dispatch via Atlantic Courier</option>
              <option value="fedex">Dispatch via FedEx</option>
              <option value="shiprocket">Dispatch via Shiprocket</option>
            </select>

            <Button
              variant="primary"
              onClick={handleBulkDispatch}
              disabled={bulkDispatching}
              className="text-xs py-1.5 gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {bulkDispatching ? <RefreshCw size={12} className="animate-spin" /> : <Truck size={12} />}
              {bulkDispatching ? 'Dispatching...' : 'Bulk Dispatch'}
            </Button>

            <Button
              variant="outline"
              onClick={handleBatchLabelsRoll}
              disabled={batchPrintingLabels}
              className="text-xs py-1.5 gap-1.5 border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            >
              {batchPrintingLabels ? <RefreshCw size={12} className="animate-spin" /> : <Printer size={12} />}
              {batchPrintingLabels ? 'Generating Roll…' : `Print 4x6 Labels (${selectedIds.length})`}
            </Button>

            <Button
              variant="outline"
              onClick={handleBulkAWBDownload}
              disabled={bulkDownloadingAWB}
              className="text-xs py-1.5 gap-1"
            >
              {bulkDownloadingAWB ? <RefreshCw size={12} className="animate-spin" /> : <FileText size={12} />}
              {bulkDownloadingAWB ? 'Downloading...' : `AWBs (${selectedIds.length})`}
            </Button>

            <Button
              variant="outline"
              onClick={() => handleExportCSV(true)}
              className="text-xs py-1.5 gap-1"
            >
              <Download size={12} /> Export Selected ({selectedIds.length})
            </Button>

            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline px-2 py-1"
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* Bulk Result Banner */}
      {bulkMessage && (
        <div className={cn(
          'p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-2 animate-in fade-in',
          bulkMessage.type === 'success'
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
        )}>
          <div className="flex items-center gap-2">
            {bulkMessage.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{bulkMessage.text}</span>
          </div>
          <button onClick={() => setBulkMessage(null)} className="text-current hover:opacity-70">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <Button variant="outline" onClick={loadData} className="text-xs py-1">
            Retry
          </Button>
        </div>
      )}

      {/* ── CRM Data Table Container ─────────────────────────────────── */}
      <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <RefreshCw size={32} className="animate-spin text-[var(--brand-primary)]" />
            <p className="text-xs font-semibold">Loading shipment directory...</p>
          </div>
        ) : sortedShipments.length === 0 ? (
          <div className="p-16 flex flex-col items-center justify-center text-center space-y-3">
            <div className="size-14 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] flex items-center justify-center text-[var(--text-muted)]">
              <Package size={28} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--text-primary)]">No matching shipments</h3>
              <p className="text-xs text-[var(--text-subtle)] mt-1 max-w-sm">
                No consignments match your active search or filter criteria. Try clearing search keywords or resetting status filters.
              </p>
            </div>
            {activeFilterCount > 0 && (
              <Button variant="outline" onClick={handleClearFilters} className="mt-2 text-xs">
                Reset All Active Filters
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[72rem] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-20 bg-[var(--bg-surface)]">
                <tr className="bg-[var(--bg-surface)] text-[var(--text-secondary)] border-b-2 border-[var(--border-default)] text-xs font-bold uppercase tracking-wider select-none">
                  {/* Select Checkbox Column */}
                  <th className="py-3 px-3 w-12 text-center sticky left-0 z-20 bg-[var(--bg-surface)]">
                    <button
                      type="button"
                      onClick={handleToggleSelectAll}
                      className="text-[var(--text-muted)] hover:text-[var(--brand-primary)] cursor-pointer"
                      title="Select all on current page"
                    >
                      {paginatedShipments.every(s => selectedIds.includes(s.id)) ? (
                        <CheckSquare size={16} className="text-[var(--brand-primary)]" />
                      ) : (
                        <Square size={16} />
                      )}
                    </button>
                  </th>

                  {/* AWB / Booking Number */}
                  <th
                    onClick={() => handleSort('booking_number')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)] sticky left-12 z-20 bg-[var(--bg-surface)] min-w-[210px] border-r border-[var(--border-default)] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[3px_0_8px_-2px_rgba(0,0,0,0.35)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>AWB / Reference</span>
                      {sortField === 'booking_number' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Customer / Client */}
                  <th
                    onClick={() => handleSort('customer')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Customer & Shipper</span>
                      {sortField === 'customer' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Route */}
                  <th
                    onClick={() => handleSort('route')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Route</span>
                      {sortField === 'route' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Carrier */}
                  <th
                    onClick={() => handleSort('courier')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Carrier</span>
                      {sortField === 'courier' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Billable Weight */}
                  <th
                    onClick={() => handleSort('weight')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)] text-right"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Weight</span>
                      {sortField === 'weight' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Booking Date */}
                  <th
                    onClick={() => handleSort('date')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Date</span>
                      {sortField === 'date' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Total Amount */}
                  <th
                    onClick={() => handleSort('total')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)] text-right"
                  >
                    <div className="flex items-center justify-end gap-1">
                      <span>Total Tariff</span>
                      {sortField === 'total' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Status */}
                  <th
                    onClick={() => handleSort('status')}
                    className="py-3 px-3 cursor-pointer hover:text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-1">
                      <span>Lifecycle Status</span>
                      {sortField === 'status' && (
                        <span className="text-[10px]">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>

                  {/* Payment Status */}
                  <th className="py-3 px-3 whitespace-nowrap">Payment</th>

                  {/* Actions */}
                  <th className="py-3 px-3 text-right sticky right-0 z-20 bg-[var(--bg-surface)] border-l border-[var(--border-default)] shadow-[-3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-3px_0_8px_-2px_rgba(0,0,0,0.35)] min-w-[120px]">Actions</th>
                </tr>

                {/* Per-Column Input Filters (Collapsible Header Row) */}
                {showColFilterRow && (
                  <tr className="bg-[var(--bg-surface)]/70 border-b border-[var(--border-default)]">
                    <th className="p-1.5 text-center sticky left-0 z-20 bg-[var(--bg-surface)]">
                      <span className="text-[10px] text-[var(--text-muted)]">#</span>
                    </th>
                    <th className="p-1.5 sticky left-12 z-20 bg-[var(--bg-surface)] border-r border-[var(--border-default)] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[3px_0_8px_-2px_rgba(0,0,0,0.35)]">
                      <input
                        type="text"
                        placeholder="Filter AWB..."
                        value={colFilters.bookingNumber}
                        onChange={e => setColFilters(f => ({ ...f, bookingNumber: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter customer..."
                        value={colFilters.customer}
                        onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter route..."
                        value={colFilters.route}
                        onChange={e => setColFilters(f => ({ ...f, route: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter carrier..."
                        value={colFilters.courier}
                        onChange={e => setColFilters(f => ({ ...f, courier: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter weight..."
                        value={colFilters.weight}
                        onChange={e => setColFilters(f => ({ ...f, weight: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)] text-right"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter date..."
                        value={colFilters.date}
                        onChange={e => setColFilters(f => ({ ...f, date: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </th>
                    <th className="p-1.5">
                      <input
                        type="text"
                        placeholder="Filter total..."
                        value={colFilters.total}
                        onChange={e => setColFilters(f => ({ ...f, total: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)] text-right"
                      />
                    </th>
                    <th className="p-1.5">
                      <select
                        value={colFilters.status}
                        onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                        className="w-full px-2 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-md text-[11px] focus:outline-none focus:border-[var(--brand-primary)]"
                      >
                        <option value="">All</option>
                        {SHIPMENT_STATUSES.map(s => <option key={s} value={s}>{formatStatusLabel(s)}</option>)}
                      </select>
                    </th>
                    <th className="p-1.5">
                      <span className="text-[10px] text-[var(--text-muted)]">—</span>
                    </th>
                    <th className="p-1.5 text-center sticky right-0 z-20 bg-[var(--bg-surface)] border-l border-[var(--border-default)] shadow-[-3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-3px_0_8px_-2px_rgba(0,0,0,0.35)] min-w-[120px]">
                      <button
                        type="button"
                        onClick={() => setColFilters({ bookingNumber: '', customer: '', route: '', courier: '', weight: '', date: '', total: '', status: '' })}
                        className="text-[10px] text-[var(--text-muted)] hover:text-rose-500 font-bold"
                      >
                        Clear
                      </button>
                    </th>
                  </tr>
                )}
              </thead>

              <tbody>
                {paginatedShipments.map((s) => {
                  const isSelected = selectedIds.includes(s.id);
                  const tone = getStatusTone(s.status);
                  const displayAwb = s.awb_number || s.booking_number;

                  return (
                    <tr
                      key={s.id}
                      className={cn(
                        'group border-b border-[var(--border-default)] hover:bg-[var(--bg-hover)] transition-colors',
                        isSelected && 'bg-[var(--brand-light)]/40 dark:bg-emerald-950/20'
                      )}
                    >
                      {/* Checkbox */}
                      <td className={cn(
                        "py-2.5 px-3 text-center sticky left-0 z-10 w-12 transition-colors",
                        isSelected ? "bg-[var(--brand-light)]/90 dark:bg-emerald-950/80" : "bg-[var(--bg-card)] group-hover:bg-[var(--bg-hover)]"
                      )}>
                        <button
                          type="button"
                          onClick={() => handleToggleSelectOne(s.id)}
                          className="text-[var(--text-muted)] hover:text-[var(--brand-primary)] cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare size={16} className="text-[var(--brand-primary)]" />
                          ) : (
                            <Square size={16} />
                          )}
                        </button>
                      </td>

                      {/* AWB Number with Quick Copy */}
                      <td className={cn(
                        "py-2.5 px-3 font-mono font-semibold sticky left-12 z-10 min-w-[210px] border-r border-[var(--border-default)] shadow-[3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[3px_0_8px_-2px_rgba(0,0,0,0.35)] transition-colors",
                        isSelected ? "bg-[var(--brand-light)]/90 dark:bg-emerald-950/80" : "bg-[var(--bg-card)] group-hover:bg-[var(--bg-hover)]"
                      )}>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentForDetail(s)}
                            className="text-[var(--brand-hover)] dark:text-emerald-400 hover:underline cursor-pointer"
                            title="Click to view shipment dossier"
                          >
                            {displayAwb}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyAwb(displayAwb)}
                            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            title="Copy AWB number"
                          >
                            {copiedId === displayAwb ? (
                              <Check size={12} className="text-emerald-600" />
                            ) : (
                              <Copy size={12} />
                            )}
                          </button>
                        </div>
                        {s.carrier_awb && (
                          <div className="flex flex-wrap items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-400 font-mono font-medium mt-0.5 max-w-full">
                            <span className="bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold">
                              3PL: {s.carrier_awb}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyAwb(s.carrier_awb!);
                              }}
                              className="text-[var(--text-muted)] hover:text-indigo-600 cursor-pointer"
                              title="Copy 3PL tracking number"
                            >
                              {copiedId === s.carrier_awb ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                            </button>
                          </div>
                        )}
                      </td>

                      {/* Customer / Shipper */}
                      <td className="py-2.5 px-3 max-w-[170px] truncate">
                        <div>
                          <span className="font-medium text-[var(--text-primary)] block truncate">
                            {s.sender_name || s.user_email || `Customer #${s.customer_id}`}
                          </span>
                          {s.user_email && (
                            <span className="text-[10px] text-[var(--text-muted)] block truncate font-mono">
                              {s.user_email}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Route */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span>{s.sender_city || '—'}</span>
                            <span className="text-[var(--text-muted)]">→</span>
                            <span className="font-semibold text-[var(--text-primary)]">{s.receiver_country}</span>
                          </div>
                          {(s.receiver_address_pending || s.sender_address_pending || (s as any).is_address_pending) && (
                            <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded w-fit mt-0.5">
                              ⚠️ Address Pending
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Carrier */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-secondary)]">
                          {s.courier_name || 'Unassigned'}
                        </span>
                      </td>

                      {/* Billable Weight */}
                      <td className="py-2.5 px-3 text-right font-mono font-medium whitespace-nowrap tabular-nums">
                        <span>{s.chargeable_weight ?? s.actual_weight ?? 0} Kg</span>
                      </td>

                      {/* Date */}
                      <td className="py-2.5 px-3 whitespace-nowrap text-[var(--text-muted)] text-xs tabular-nums">
                        {new Date(s.created_at).toLocaleDateString('en-IN')}
                      </td>

                      {/* Total Amount */}
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--text-primary)] whitespace-nowrap tabular-nums">
                        {s.total_price != null ? `₹${Number(s.total_price).toLocaleString('en-IN')}` : '—'}
                      </td>

                      {/* Status Tag */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <Tag tone={TONES[tone]}>
                            {formatStatusLabel(s.status)}
                          </Tag>
                          {(() => {
                            const isTerminal = ['delivered', 'cancelled', 'return_to_origin', 'returned'].includes(s.status);
                            if (isTerminal) return null;

                            const anyS = s as any;
                            const addrPending = Boolean(anyS.is_address_pending || s.sender_address_pending || s.receiver_address_pending);
                            const kycPending = anyS.is_kyc_completed === false || (s.kyc_status && s.kyc_status !== 'verified' && s.kyc_status !== 'approved');
                            const isCash = ['cash_on_pickup', 'pay_on_pickup'].includes(s.payment_mode || '');
                            const payPending = typeof anyS.is_payment_pending === 'boolean'
                              ? anyS.is_payment_pending
                              : (isCash ? !['paid', 'cash_collected'].includes(s.payment_status || '') : s.payment_status !== 'paid');

                            if (!addrPending && !kycPending && !payPending) return null;

                            return (
                              <div className="flex flex-col gap-0.5 mt-0.5">
                                {addrPending && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block animate-pulse" />
                                    Address Gated
                                  </span>
                                )}
                                {kycPending && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
                                    KYC Pending
                                  </span>
                                )}
                                {payPending && (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-orange-600 dark:text-orange-400">
                                    <span className="w-1.5 h-1.5 rounded-full bg-orange-500 inline-block" />
                                    Payment Due
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </td>

                      {/* Payment Status Badge */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {['cash_on_pickup', 'pay_on_pickup'].includes(s.payment_mode || '') ? (
                          ['paid', 'cash_collected'].includes(s.payment_status || '') ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              CASH PAID
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                              CASH DUE
                            </span>
                          )
                        ) : s.payment_status === 'paid' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            PAID
                          </span>
                        ) : s.payment_status === 'pending' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            PENDING
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)]">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className={cn(
                        "py-2.5 px-3 text-right whitespace-nowrap sticky right-0 z-10 border-l border-[var(--border-default)] shadow-[-3px_0_6px_-2px_rgba(0,0,0,0.06)] dark:shadow-[-3px_0_8px_-2px_rgba(0,0,0,0.35)] min-w-[120px] transition-colors",
                        isSelected ? "bg-[var(--brand-light)]/90 dark:bg-emerald-950/80" : "bg-[var(--bg-card)] group-hover:bg-[var(--bg-hover)]"
                      )}>
                        <div className="flex items-center justify-end gap-1">
                          {/* View Detail Dossier */}
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentForDetail(s)}
                            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--brand-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                            title="View Full Shipment Dossier"
                          >
                            <FileText size={15} />
                          </button>

                          {/* Add Tracking Event */}
                          <button
                            type="button"
                            onClick={() => setTrackingModalShipment(s)}
                            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-sky-600 hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                            title="Add Tracking Milestone"
                          >
                            <Plus size={15} />
                          </button>

                          {/* Document Print Dropdown */}
                          <ShipmentPrintMenu shipment={s} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Pagination Footer (CRM Standard) ────────────────────────── */}
        {!loading && sortedShipments.length > 0 && (
          <footer className="px-4 py-3 bg-[var(--bg-surface)] border-t border-[var(--border-default)] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-[var(--text-secondary)] font-medium">
              <span>
                Showing <b>{startIndex + 1}–{Math.min(startIndex + pageSize, sortedShipments.length)}</b> of <b>{sortedShipments.length}</b> consignments
              </span>
              <div className="flex items-center gap-1.5 border-l border-[var(--border-default)] pl-3">
                <span className="text-[var(--text-muted)]">Per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] px-2 py-1 text-xs font-semibold focus:outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  className="p-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft size={14} /> Previous
                </button>

                <span className="px-2.5 py-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] font-semibold text-[var(--text-primary)]">
                  {page} / {totalPages}
                </span>

                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            )}
          </footer>
        )}
      </section>

      {/* ── Modals: Shipment Detail Dossier ─────────────────────────── */}
      {selectedShipmentForDetail && (
        <ShipmentDetailModal
          shipment={selectedShipmentForDetail}
          onClose={() => setSelectedShipmentForDetail(null)}
          onRefresh={loadData}
        />
      )}

      {/* ── Modals: Add Tracking Milestone ───────────────────────────── */}
      {trackingModalShipment && (
        <AddTrackingScanModal
          shipmentId={trackingModalShipment.id}
          bookingNumber={trackingModalShipment.booking_number}
          onClose={() => setTrackingModalShipment(null)}
          onDone={loadData}
        />
      )}

      {/* ── Modals: Bulk CSV Shipment Ingestion ───────────────────────── */}
      <BulkImportModal
        isOpen={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        onSuccess={() => loadData()}
      />
    </div>
  );
}
