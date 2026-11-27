'use client';

/**
 * Carrier Dispatch Manifest — Operations Console & Archive
 * 
 * Features:
 * 1. Robust Candidate Fetching:
 *    - Defaults to all active dispatchable candidates across the fleet.
 *    - Quick Timeline Presets: All Candidates, Today, Last 7 Days, Last 30 Days, or custom date range with instant reset.
 *    - Full carrier & co-loader selection.
 *    - Accurate logistics statuses matching DB stages.
 * 2. Instant & Intuitive Shipment Selection:
 *    - Click anywhere on the row or checkbox to instantly toggle selection.
 *    - Select All / Deselect All / Invert Selection controls.
 *    - Auto-selects candidate batches on load.
 * 3. Contiguous Executive KPI Ribbon:
 *    - Selected Shipments, Packages / Pcs, Total Chargeable Weight, Total Amount, Destination Count.
 * 4. Official Print & PDF Export:
 *    - Pixel-perfect A4 dispatch manifest sheet view.
 *    - Direct ReportLab PDF download & browser printing.
 *    - One-click bulk dispatch state transition.
 * 5. Manifest Archive & Historical Persistence:
 *    - Stored in Postgres database with full consignment item audit trail.
 *    - Search past manifests by Manifest #, carrier, date, and status.
 *    - 1-click re-downloading of generated official PDFs.
 *    - Detailed consignment breakdown modal with individual 3PL tracking AWBs.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  FileSpreadsheet,
  Printer,
  Download,
  RefreshCw,
  Search,
  Calendar,
  Truck,
  CheckCircle2,
  Package,
  Layers,
  Building2,
  SlidersHorizontal,
  CheckSquare,
  Square,
  AlertCircle,
  Eye,
  Send,
  UserCheck,
  ChevronDown,
  ChevronUp,
  X,
  RotateCcw,
  Plane,
  Boxes,
  Banknote,
  MapPin,
  Check,
  History,
  FileDown,
  Clock,
  ArrowUpRight,
  Copy,
  Tag,
  Receipt,
  Loader2,
} from 'lucide-react';
import PageIntro from './PageIntro';
import {
  manifestApi,
  hubsApi,
  HubOut,
  vendorBillsApi,
  ManifestShipmentItem,
  ManifestHistoryItem,
  ManifestDetailResponse,
  ManifestItemDetail,
} from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import { useAppTheme } from '@/contexts/AppThemeContext';

const CARRIER_OPTIONS = [
  { value: 'ALL', label: 'All Carriers / Co-Loaders' },
  { value: 'Universal', label: 'Universal Express Linehaul / Self' },
  { value: 'DHL', label: 'DHL Express' },
  { value: 'FedEx', label: 'FedEx' },
  { value: 'UPS', label: 'UPS Worldwide' },
  { value: 'Aramex', label: 'Aramex' },
  { value: 'Atlantic', label: 'Atlantic Courier' },
  { value: 'DPD', label: 'DPD' },
];

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All Dispatchable Candidates' },
  { value: 'received_hub', label: 'In-Hub Inventory (Ready for Linehaul)' },
  { value: 'weight_verified', label: 'Scale Weight Verified' },
  { value: 'awb_generated', label: 'AWB Generated' },
  { value: 'vendor_allocated', label: 'Vendor Allocated' },
  { value: 'picked_up', label: 'Picked Up by Rider' },
  { value: 'pickup_assigned', label: 'Pickup Assigned' },
  { value: 'booked', label: 'Booked / Confirmed' },
  { value: 'dispatched', label: 'Dispatched to Linehaul' },
  { value: 'in_transit', label: 'In Transit' },
];

export default function ManifestSection() {
  const { user } = useAuth();

  // Mode switcher: 'create' | 'history'
  const [manifestTab, setManifestTab] = useState<'create' | 'history'>('create');

  // Filters (Defaults to ALL active candidate shipments across all dates)
  const [carrier, setCarrier] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activeDatePreset, setActiveDatePreset] = useState<'all' | 'today' | '7days' | '30days'>('all');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Data & Selection
  const [shipments, setShipments] = useState<ManifestShipmentItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [dispatching, setDispatching] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Manifest Document Customizations
  const [manifestNo, setManifestNo] = useState(() => {
    const d = new Date();
    const yymmdd = `${d.getFullYear().toString().slice(-2)}${(d.getMonth() + 1).toString().padStart(2, '0')}${d.getDate().toString().padStart(2, '0')}`;
    return `UNX-MAN-${yymmdd}/1`;
  });
  const [manifestDate, setManifestDate] = useState(() => {
    const d = new Date();
    return `${d.getDate().toString().padStart(2, '0')}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getFullYear()}`;
  });
  const [companyName, setCompanyName] = useState('UNIEX COURIER');
  const [companyAddress, setCompanyAddress] = useState(
    'POOMAGAL 1ST STREET AMBAL NAGAR EKKATTUTHANGAL, Chennai, Tamil Nadu, India'
  );
  const [manifestStaffName, setManifestStaffName] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [viewMode, setViewMode] = useState<'both' | 'table' | 'sheet'>('both');
  const sheetVisible = manifestTab === 'create' && (viewMode === 'both' || viewMode === 'sheet');

  // Manifest Archive & History State
  const [historyList, setHistoryList] = useState<ManifestHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyCarrier, setHistoryCarrier] = useState('ALL');
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatus, setHistoryStatus] = useState('ALL');
  const [selectedHistoryManifest, setSelectedHistoryManifest] = useState<ManifestDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [downloadingHistoryId, setDownloadingHistoryId] = useState<number | null>(null);
  const [generatingBillId, setGeneratingBillId] = useState<number | null>(null);
  const [mounted, setMounted] = useState(false);

  // Hub selection: every manifest operation below is scoped to this hub.
  const [hubs, setHubs] = useState<HubOut[]>([]);
  const [hubsLoading, setHubsLoading] = useState(true);
  const [selectedHubId, setSelectedHubId] = useState<number | null>(null);
  const selectedHub = useMemo(() => hubs.find((h) => h.id === selectedHubId) || null, [hubs, selectedHubId]);
  const hubLocked = user?.role === 'hub_manager' || hubs.length === 1;
  const appTheme = useAppTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  // Load the hubs this user may manage; a single hub (or a hub manager's own) is selected automatically.
  useEffect(() => {
    let cancelled = false;
    hubsApi
      .list()
      .then((list) => {
        if (cancelled) return;
        const active = list.filter((h) => h.is_active !== false);
        setHubs(active);
        if (user?.role === 'hub_manager' && user.hub_id && active.some((h) => h.id === user.hub_id)) {
          setSelectedHubId(user.hub_id);
        } else if (active.length > 0) {
          setSelectedHubId((prev) => prev ?? active[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load hubs.');
      })
      .finally(() => {
        if (!cancelled) setHubsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.role, user?.hub_id]);

  // Changing hub drops everything loaded for the previous one.
  const handleHubChange = (value: string) => {
    setSelectedHubId(value ? Number(value) : null);
    setShipments([]);
    setSelectedIds(new Set());
    setHistoryList([]);
    setSelectedHistoryManifest(null);
    setError('');
  };

  useEffect(() => {
    if (!selectedHistoryManifest) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedHistoryManifest(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [selectedHistoryManifest]);

  const handleCopyAwb = (awb: string) => {
    navigator.clipboard.writeText(awb);
    setCopiedId(awb);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Quick Date Presets
  const applyDatePreset = (preset: 'all' | 'today' | '7days' | '30days') => {
    setActiveDatePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    if (preset === 'all') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'today') {
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === '7days') {
      const past7 = new Date();
      past7.setDate(past7.getDate() - 7);
      setFromDate(past7.toISOString().split('T')[0]);
      setToDate(todayStr);
    } else if (preset === '30days') {
      const past30 = new Date();
      past30.setDate(past30.getDate() - 30);
      setFromDate(past30.toISOString().split('T')[0]);
      setToDate(todayStr);
    }
  };

  // Fetch candidate shipments from backend
  const fetchShipments = useCallback(async () => {
    if (!selectedHubId) {
      setShipments([]);
      setSelectedIds(new Set());
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await manifestApi.getShipments({
        hub_id: selectedHubId,
        carrier_code: carrier !== 'ALL' ? carrier : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: searchQuery.trim() || undefined,
      });

      const list: ManifestShipmentItem[] = data.shipments || [];
      setShipments(list);
      setSelectedIds(new Set(list.map((s) => s.id)));
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Failed to fetch candidate shipments.');
    } finally {
      setLoading(false);
    }
  }, [selectedHubId, carrier, statusFilter, fromDate, toDate, searchQuery]);

  // Fetch manifest history
  const fetchHistory = useCallback(async () => {
    if (!selectedHubId) {
      setHistoryList([]);
      return;
    }
    setHistoryLoading(true);
    try {
      const data = await manifestApi.getHistory({
        hub_id: selectedHubId,
        carrier_code: historyCarrier !== 'ALL' ? historyCarrier : undefined,
        status: historyStatus !== 'ALL' ? historyStatus : undefined,
        search: historySearch.trim() || undefined,
        limit: 100,
      });
      setHistoryList(data.manifests || []);
    } catch (err: any) {
      console.warn('Could not load manifest history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedHubId, historyCarrier, historyStatus, historySearch]);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Open History Detail Modal
  const handleOpenHistoryDetail = async (manifestId: number) => {
    setDetailLoading(true);
    try {
      const detail = await manifestApi.getById(manifestId, selectedHubId ?? undefined);
      setSelectedHistoryManifest(detail);
    } catch (err: any) {
      alert(`Could not load manifest details: ${err?.message || 'Error'}`);
    } finally {
      setDetailLoading(false);
    }
  };

  // Download stored PDF from history
  const handleDownloadHistoryPdf = async (manifestId: number, no: string) => {
    setDownloadingHistoryId(manifestId);
    try {
      const blob = await manifestApi.downloadPdf(manifestId, selectedHubId ?? undefined);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `manifest_${no.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(`Download failed: ${err?.message || 'Error'}`);
    } finally {
      setDownloadingHistoryId(null);
    }
  };

  // Generate Vendor Bill directly from manifest
  const handleGenerateVendorBill = async (m: ManifestHistoryItem | ManifestDetailResponse) => {
    setGeneratingBillId(m.id);
    setError('');
    try {
      const bill = await vendorBillsApi.generateFromManifest({
        manifest_id: m.id,
        manifest_no: m.manifest_no,
      });
      setSuccessMsg(`Vendor Bill #${bill.bill_number} generated/linked for ${m.manifest_no} (${bill.awb_count} AWBs, ₹${bill.total_amount.toLocaleString('en-IN')})! Check under Vendor Bills.`);
      setTimeout(() => setSuccessMsg(''), 6000);
    } catch (err: any) {
      setError(err?.response?.data?.detail || err?.message || 'Failed to generate vendor bill from manifest');
    } finally {
      setGeneratingBillId(null);
    }
  };

  // Selection handlers
  const handleToggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelectedIds(new Set(shipments.map((s) => s.id)));
  };

  const handleDeselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleInvertSelection = () => {
    setSelectedIds((prev) => {
      const next = new Set<number>();
      for (const s of shipments) {
        if (!prev.has(s.id)) next.add(s.id);
      }
      return next;
    });
  };

  // Selected shipments list
  const selectedShipments = useMemo(() => {
    return shipments.filter((s) => selectedIds.has(s.id));
  }, [shipments, selectedIds]);

  // Aggregated Statistics
  const stats = useMemo(() => {
    let pcs = 0;
    let actualWeight = 0;
    let chargeableWeight = 0;
    let amount = 0;
    const dests = new Set<string>();

    for (const s of selectedShipments) {
      pcs += s.pcs || 1;
      actualWeight += s.actual_weight || 0;
      chargeableWeight += s.chargeable_weight || s.actual_weight || 0;
      amount += s.amount || 0;
      if (s.destination) dests.add(s.destination.trim());
    }

    return {
      count: selectedShipments.length,
      totalPcs: pcs,
      totalActualWeight: actualWeight,
      totalChargeableWeight: chargeableWeight,
      totalAmount: amount,
      destinationCount: dests.size,
    };
  }, [selectedShipments]);

  // Reset all filters to default
  const handleResetFilters = () => {
    setCarrier('ALL');
    setStatusFilter('ALL');
    setFromDate('');
    setToDate('');
    setActiveDatePreset('all');
    setSearchQuery('');
  };

  // PDF Download (ReportLab via API)
  const handleDownloadPdf = async () => {
    if (!selectedHubId) {
      setError('Select a hub before generating a manifest.');
      return;
    }
    if (selectedShipments.length === 0) {
      setError('Select at least one shipment to generate manifest PDF.');
      return;
    }

    setDownloadingPdf(true);
    setError('');
    try {
      const payload = {
        manifest_no: manifestNo,
        date: manifestDate,
        carrier_code: carrier === 'ALL' ? 'MIXED CARRIER' : carrier,
        company_name: companyName,
        company_address: companyAddress,
        hub_id: selectedHubId,
        shipment_ids: Array.from(selectedIds),
      };

      const blob = await manifestApi.generatePdf(payload);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `manifest_${manifestNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setSuccessMsg('Manifest PDF generated and saved successfully!');
      fetchHistory();
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Failed to download manifest PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  // Browser Print
  const handlePrint = () => {
    window.print();
  };

  // Mark as dispatched
  const handleMarkDispatched = async () => {
    if (!selectedHubId) {
      setError('Select a hub before dispatching a manifest.');
      return;
    }
    if (selectedShipments.length === 0) {
      setError('Select shipments to mark as dispatched.');
      return;
    }
    if (!confirm(`Mark ${selectedShipments.length} shipment(s) as Dispatched / Handed Over to Carrier under Manifest ${manifestNo}?`)) {
      return;
    }

    setDispatching(true);
    setError('');
    try {
      const data = await manifestApi.dispatch({
        hub_id: selectedHubId,
        shipment_ids: Array.from(selectedIds),
        carrier_code: carrier === 'ALL' ? 'Co-Loader / Linehaul' : carrier,
        manifest_no: manifestNo,
        remarks: manifestStaffName ? `Dispatched by ${manifestStaffName}` : undefined,
      });

      setSuccessMsg(data.message || 'Shipments successfully marked as dispatched!');
      fetchShipments();
      fetchHistory();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 print:m-0 print:p-0 print:max-w-none overflow-x-hidden print:overflow-x-visible">
      {/* ── Screen-only Toolbar & Controls ── */}
      <div className="print:hidden flex flex-col gap-4">
        <PageIntro
          icon={FileSpreadsheet}
          title="Carrier Dispatch Manifest"
          description="Consolidate, preview, print, export official carrier handover dispatch manifests, and inspect historical linehaul records."
          stat={`${selectedShipments.length} / ${shipments.length} Selected`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={manifestTab === 'create' ? fetchShipments : fetchHistory}
                disabled={loading || historyLoading}
                className="crm-btn-secondary"
                title="Refresh Records"
              >
                <RefreshCw size={14} className={loading || historyLoading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>

              {manifestTab === 'create' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowSettings(!showSettings)}
                    className="crm-btn-secondary"
                  >
                    <SlidersHorizontal size={14} />
                    <span>{showSettings ? 'Hide Header Meta' : 'Edit Header Meta'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf || selectedShipments.length === 0}
                    className="crm-btn-secondary !text-blue-700 dark:!text-blue-300 !border-blue-300 dark:!border-blue-700 hover:!bg-blue-50 dark:bg-blue-500/15 dark:hover:!bg-blue-950/40"
                  >
                    <Download size={14} className={downloadingPdf ? 'animate-bounce' : ''} />
                    <span>Download PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrint}
                    disabled={selectedShipments.length === 0}
                    className="crm-btn-secondary"
                  >
                    <Printer size={14} />
                    <span>Print Manifest</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleMarkDispatched}
                    disabled={dispatching || selectedShipments.length === 0}
                    className="crm-btn-primary"
                  >
                    <Send size={14} className={dispatching ? 'animate-pulse' : ''} />
                    <span>Mark Dispatched ({selectedShipments.length})</span>
                  </button>
                </>
              )}
            </div>
          }
        />

        {/* Primary Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setManifestTab('create')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              manifestTab === 'create'
                ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
            }`}
          >
            <FileSpreadsheet size={15} />
            <span>Create & Dispatch Manifest</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setManifestTab('history');
              fetchHistory();
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              manifestTab === 'history'
                ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
            }`}
          >
            <Layers size={15} />
            <span>Manifest Archive & History</span>
            {historyList.length > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                manifestTab === 'history' ? 'bg-white/20 text-white' : 'bg-[var(--border-default)] text-[var(--text-primary)]'
              }`}>
                {historyList.length}
              </span>
            )}
          </button>
        </div>

        {/* Hub selector: scopes candidates, PDFs, dispatch, history, details and downloads */}
        <div className="flex flex-wrap items-center gap-3 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-xl px-4 py-3">
          <label htmlFor="manifest-hub" className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <MapPin size={13} /> Manifest Hub
          </label>
          {hubLocked && selectedHub ? (
            <span className="text-sm font-bold text-[var(--text-primary)]">
              {selectedHub.name} <span className="font-mono text-xs text-[var(--text-muted)]">(ID {selectedHub.id})</span>
            </span>
          ) : (
            <select
              id="manifest-hub"
              value={selectedHubId ?? ''}
              onChange={(e) => handleHubChange(e.target.value)}
              disabled={hubsLoading}
              className="crm-input min-w-[220px] max-w-full text-xs font-semibold"
            >
              <option value="">{hubsLoading ? 'Loading hubs…' : 'Select a hub…'}</option>
              {hubs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} (ID {h.id})
                </option>
              ))}
            </select>
          )}
          {!hubsLoading && !selectedHubId && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {hubs.length === 0 ? 'No hub is assigned to your account.' : 'Select a hub to load shipments and manifests.'}
            </span>
          )}
        </div>

        {/* Alerts */}
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3.5 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={() => setError('')} className="p-1 hover:text-red-900 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}
        {successMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3.5 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={15} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
            <button onClick={() => setSuccessMsg('')} className="p-1 hover:text-emerald-950 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* VIEW 1: CREATE & DISPATCH MANIFEST                             */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {manifestTab === 'create' && (
          <>
            {/* ── Contiguous Executive KPI Ribbon ── */}
            <div className="crm-kpi-bar @container w-full min-w-0">
              <ul className="grid grid-cols-2 sm:grid-cols-5 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
                <li className="bg-[var(--bg-card)]">
                  <div className="p-3.5 flex flex-col justify-between h-full">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Selected Parcels
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-[var(--text-primary)] tabular-nums">{stats.count}</span>
                      <span className="text-xs text-[var(--text-muted)] font-medium">/ {shipments.length} total</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                      {stats.count === shipments.length && shipments.length > 0 ? '100% manifest batch' : `${Math.round((stats.count / (shipments.length || 1)) * 100)}% included`}
                    </div>
                  </div>
                </li>

                <li className="bg-[var(--bg-card)]">
                  <div className="p-3.5 flex flex-col justify-between h-full">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Total Packages / Pcs
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-blue-700 dark:text-blue-400 tabular-nums">{stats.totalPcs}</span>
                      <span className="text-xs text-[var(--text-muted)] font-medium">boxes</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                      Physical cargo items
                    </div>
                  </div>
                </li>

                <li className="bg-[var(--bg-card)]">
                  <div className="p-3.5 flex flex-col justify-between h-full">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Total Chargeable Weight
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-amber-700 dark:text-amber-400 tabular-nums font-mono">
                        {stats.totalChargeableWeight.toFixed(2)}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-medium">kg</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                      Act: {stats.totalActualWeight.toFixed(2)} kg
                    </div>
                  </div>
                </li>

                <li className="bg-[var(--bg-card)]">
                  <div className="p-3.5 flex flex-col justify-between h-full">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Consignment Value
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums font-mono">
                        ₹{stats.totalAmount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                      Declared freight base
                    </div>
                  </div>
                </li>

                <li className="bg-[var(--bg-card)] col-span-2 sm:col-span-1">
                  <div className="p-3.5 flex flex-col justify-between h-full">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Destinations
                    </span>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span className="text-2xl font-black text-indigo-700 dark:text-indigo-400 tabular-nums">
                        {stats.destinationCount}
                      </span>
                      <span className="text-xs text-[var(--text-muted)] font-medium">countries</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                      Cross-border linehaul
                    </div>
                  </div>
                </li>
              </ul>
            </div>

            {/* ── Metadata Settings Collapsible ── */}
            {showSettings && (
              <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-sm animate-in slide-in-from-top-2 duration-200">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-[var(--border-default)]">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal size={16} className="text-blue-700 dark:text-blue-400" />
                    <span className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">
                      Manifest Sheet Metadata
                    </span>
                  </div>
                  <button
                    onClick={() => setShowSettings(false)}
                    className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Manifest Number</label>
                    <input
                      type="text"
                      value={manifestNo}
                      onChange={(e) => setManifestNo(e.target.value)}
                      className="crm-input w-full font-mono text-xs"
                      placeholder="e.g. UNX-MAN-260921/1"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Manifest Date</label>
                    <input
                      type="text"
                      value={manifestDate}
                      onChange={(e) => setManifestDate(e.target.value)}
                      className="crm-input w-full font-mono text-xs"
                      placeholder="DD-MM-YYYY"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Issuer Company</label>
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="crm-input w-full text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Dispatched By (Staff Name)</label>
                    <input
                      type="text"
                      value={manifestStaffName}
                      onChange={(e) => setManifestStaffName(e.target.value)}
                      className="crm-input w-full text-xs"
                      placeholder={user?.full_name || 'Ops Executive'}
                    />
                  </div>
                  <div className="sm:col-span-2 md:col-span-4">
                    <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Company Registered Hub Address</label>
                    <input
                      type="text"
                      value={companyAddress}
                      onChange={(e) => setCompanyAddress(e.target.value)}
                      className="crm-input w-full text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ── Filters & Search Console ── */}
            <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Timeline Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
                    Timeline:
                  </span>
                  {(['all', 'today', '7days', '30days'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyDatePreset(preset)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        activeDatePreset === preset
                          ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                          : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--border-default)] border border-[var(--border-default)]'
                      }`}
                    >
                      {preset === 'all' && 'All Candidates'}
                      {preset === 'today' && 'Today'}
                      {preset === '7days' && 'Last 7 Days'}
                      {preset === '30days' && 'Last 30 Days'}
                    </button>
                  ))}
                </div>

                {/* View Mode Toggle */}
                <div className="flex items-center gap-1 p-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViewMode('both')}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                      viewMode === 'both' ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    All Panels
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                      viewMode === 'table' ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Selection Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('sheet')}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                      viewMode === 'sheet' ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    Official A4 Sheet
                  </button>
                </div>
              </div>

              {/* Filter Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-default)]">
                {/* Search */}
                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Search Consignment</label>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="AWB, 3PL, consignee, country…"
                      className="crm-input w-full pl-8 text-xs"
                    />
                  </div>
                </div>

                {/* Carrier */}
                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Linehaul Carrier Partner</label>
                  <select
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    className="crm-input w-full text-xs font-semibold"
                  >
                    {CARRIER_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Status Filter */}
                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Logistics Status</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="crm-input w-full text-xs font-semibold"
                  >
                    {STATUS_OPTIONS.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Reset and Selection Summary */}
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="crm-btn-secondary !py-2 text-xs flex-1"
                    title="Reset to all active candidate shipments"
                  >
                    <RotateCcw size={13} />
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>
            </div>

            {/* ── Selection Action Strip ── */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-3 shadow-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2.5 py-1 text-xs font-bold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:bg-blue-500/15 dark:hover:bg-blue-950/40 rounded-lg transition-colors cursor-pointer"
                >
                  Select All ({shipments.length})
                </button>
                <span className="text-[var(--text-muted)]">|</span>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] rounded-lg transition-colors cursor-pointer"
                >
                  Deselect All
                </button>
                <span className="text-[var(--text-muted)]">|</span>
                <button
                  type="button"
                  onClick={handleInvertSelection}
                  className="px-2.5 py-1 text-xs font-bold text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] rounded-lg transition-colors cursor-pointer"
                >
                  Invert Selection
                </button>
              </div>

              <div className="text-xs font-bold text-[var(--text-secondary)]">
                <span className="text-emerald-700 dark:text-emerald-400 font-mono">{selectedShipments.length}</span> of{' '}
                <span className="font-mono">{shipments.length}</span> shipments targeted for manifest
              </div>
            </div>

            {/* ── Candidate Shipments Grid ── */}
            {(viewMode === 'both' || viewMode === 'table') && (
              <div className="crm-card overflow-hidden">
                <div className="p-4 border-b border-[var(--border-default)] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Package size={16} className="text-blue-700 dark:text-blue-400" />
                    <h3 className="font-bold text-sm text-[var(--text-primary)]">
                      Dispatchable Candidate Shipments
                    </h3>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    Click any row or checkbox to include in this manifest batch
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th className="w-10 text-center whitespace-nowrap">
                          <input
                            type="checkbox"
                            checked={selectedShipments.length === shipments.length && shipments.length > 0}
                            onChange={(e) => {
                              if (e.target.checked) handleSelectAll();
                              else handleDeselectAll();
                            }}
                            className="rounded cursor-pointer accent-[var(--brand-primary)] size-4"
                          />
                        </th>
                        <th className="w-12 text-center whitespace-nowrap">#</th>
                        <th className="whitespace-nowrap">AWB / Tracking #</th>
                        <th className="whitespace-nowrap">Consignee</th>
                        <th className="whitespace-nowrap">Destination</th>
                        <th className="whitespace-nowrap">Country</th>
                        <th className="whitespace-nowrap">Service</th>
                        <th className="text-right whitespace-nowrap">Actual Wt</th>
                        <th className="text-center whitespace-nowrap">Dims (cm)</th>
                        <th className="text-right whitespace-nowrap">Chg Wt</th>
                        <th className="text-right whitespace-nowrap">Freight (INR)</th>
                        <th className="whitespace-nowrap">Logistics Stage</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loading ? (
                        <tr>
                          <td colSpan={12} className="text-center py-12 text-[var(--text-muted)]">
                            <div className="flex flex-col items-center justify-center gap-2">
                              <RefreshCw size={22} className="animate-spin text-blue-700" />
                              <span className="text-xs font-bold">Scanning candidate consignments…</span>
                            </div>
                          </td>
                        </tr>
                      ) : shipments.length === 0 ? (
                        <tr>
                          <td colSpan={12} className="text-center py-12 text-[var(--text-muted)]">
                            <div className="flex flex-col items-center justify-center gap-2">
                              <AlertCircle size={24} className="text-[var(--text-muted)]" />
                              <span className="text-xs font-bold">No candidate shipments found matching the selected filters.</span>
                              <button
                                type="button"
                                onClick={handleResetFilters}
                                className="text-xs text-blue-700 dark:text-blue-400 font-bold hover:underline mt-1"
                              >
                                Clear all filters to view all active shipments
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        shipments.map((s, idx) => {
                          const isSelected = selectedIds.has(s.id);
                          return (
                            <tr
                              key={s.id}
                              onClick={() => handleToggleSelect(s.id)}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? 'bg-blue-50/50 dark:bg-blue-950/20 font-medium' : 'hover:bg-[var(--bg-surface)]'
                              }`}
                            >
                              <td className="text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => handleToggleSelect(s.id)}
                                  onClick={(e) => e.stopPropagation()}
                                  className="rounded cursor-pointer accent-[var(--brand-primary)] size-4"
                                />
                              </td>
                              <td className="text-center text-[var(--text-muted)] font-semibold whitespace-nowrap">{idx + 1}</td>
                              <td className="whitespace-nowrap">
                                <div className="font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                                  {s.awb}
                                </div>
                                {s.carrier_awb && (
                                  <div className="flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-400 font-mono font-bold mt-0.5 whitespace-nowrap">
                                    <span className="bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-200 dark:border-indigo-800 text-[10px]">
                                      3PL: {s.carrier_awb}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleCopyAwb(s.carrier_awb!);
                                      }}
                                      className="text-[var(--text-muted)] hover:text-indigo-600 p-0.5"
                                      title="Copy 3PL tracking number"
                                    >
                                      {copiedId === s.carrier_awb ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="font-semibold text-[var(--text-primary)]">
                                <div className="max-w-[160px] truncate">{s.consignee}</div>
                              </td>
                              <td className="text-[var(--text-secondary)]">
                                <div className="max-w-[130px] truncate">{s.city}{s.postal_code ? ` - ${s.postal_code}` : ''}</div>
                              </td>
                              <td className="text-center whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/20">
                                  {s.destination}
                                </span>
                              </td>
                              <td className="font-medium text-[var(--text-secondary)]">
                                <div className="max-w-[120px] truncate">{s.service}</div>
                              </td>
                              <td className="text-right font-medium text-[var(--text-primary)] tabular-nums font-mono whitespace-nowrap">
                                {s.actual_weight.toFixed(3)}
                              </td>
                              <td className="text-center font-mono text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                                {s.length && s.width && s.height ? `[${s.length}x${s.width}x${s.height}]` : '—'}
                              </td>
                              <td className="text-right font-bold text-[var(--text-primary)] tabular-nums font-mono whitespace-nowrap">
                                {s.chargeable_weight.toFixed(3)}
                              </td>
                              <td className="text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                                ₹{(s.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </td>
                              <td className="whitespace-nowrap">
                                <span className="badge badge-gray !text-[10px] font-bold uppercase">
                                  {s.status.replace(/_/g, ' ')}
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* VIEW 2: MANIFEST ARCHIVE & HISTORY                             */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {manifestTab === 'history' && (
          <div className="space-y-4">
            {/* History Filter Bar */}
            <div className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Search Manifest #</label>
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="e.g. UNX-MAN…"
                      className="crm-input w-full pl-8 text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Carrier Partner</label>
                  <select
                    value={historyCarrier}
                    onChange={(e) => setHistoryCarrier(e.target.value)}
                    className="crm-input w-full text-xs font-semibold"
                  >
                    {CARRIER_OPTIONS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-[var(--text-muted)] block mb-1">Manifest Status</label>
                  <select
                    value={historyStatus}
                    onChange={(e) => setHistoryStatus(e.target.value)}
                    className="crm-input w-full text-xs font-semibold"
                  >
                    <option value="ALL">All Manifest Statuses</option>
                    <option value="dispatched">Dispatched to Linehaul</option>
                    <option value="generated">Generated (Draft / Ready)</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="button"
                  onClick={fetchHistory}
                  disabled={historyLoading}
                  className="crm-btn-secondary !py-2 text-xs"
                >
                  <RefreshCw size={13} className={historyLoading ? 'animate-spin' : ''} />
                  <span>Refresh Archive</span>
                </button>
              </div>
            </div>

            {/* History Table */}
            <div className="crm-card overflow-hidden">
              <div className="p-4 border-b border-[var(--border-default)] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers size={16} className="text-blue-700 dark:text-blue-400" />
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">
                    Historical Dispatched Manifests
                  </h3>
                </div>
                <span className="text-xs text-[var(--text-muted)] font-mono">
                  {historyList.length} total manifest records found
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="whitespace-nowrap">Manifest Number</th>
                      <th className="whitespace-nowrap">Carrier / Partner</th>
                      <th className="whitespace-nowrap">Hub Origin</th>
                      <th className="whitespace-nowrap">Dispatch Date</th>
                      <th className="text-center whitespace-nowrap">Parcels</th>
                      <th className="text-right whitespace-nowrap">Chargeable Wt</th>
                      <th className="text-right whitespace-nowrap">Total Value</th>
                      <th className="whitespace-nowrap">Status</th>
                      <th className="whitespace-nowrap">Dispatched By</th>
                      <th className="text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyLoading ? (
                      <tr>
                        <td colSpan={10} className="text-center py-12 text-[var(--text-muted)]">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <RefreshCw size={22} className="animate-spin text-blue-700" />
                            <span className="text-xs font-bold">Loading manifest archives…</span>
                          </div>
                        </td>
                      </tr>
                    ) : historyList.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="text-center py-12 text-[var(--text-muted)]">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <History size={26} className="text-[var(--text-muted)]" />
                            <span className="text-xs font-bold">No dispatched manifests found in this archive.</span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              Generate and dispatch a manifest batch from the "Create & Dispatch Manifest" tab to record it permanently.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      historyList.map((m) => (
                        <tr key={m.id} className="hover:bg-[var(--bg-surface)] transition-colors">
                          <td className="font-mono font-bold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                            {m.manifest_no}
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="font-bold text-xs text-[var(--text-primary)]">{m.carrier_code}</div>
                          </td>
                          <td className="text-xs text-[var(--text-secondary)] font-medium whitespace-nowrap">
                            {m.hub_name ? `${m.hub_name} (ID ${m.hub_id})` : 'Unassigned (legacy)'}
                          </td>
                          <td className="text-xs text-[var(--text-muted)] font-mono whitespace-nowrap">
                            {m.dispatch_date ? new Date(m.dispatch_date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : (m.created_at ? new Date(m.created_at).toLocaleDateString('en-IN') : '—')}
                          </td>
                          <td className="text-center font-bold text-xs tabular-nums whitespace-nowrap">
                            {m.total_shipments} <span className="text-[10px] text-[var(--text-muted)] font-normal">({m.total_pcs} pcs)</span>
                          </td>
                          <td className="text-right font-mono font-bold text-xs tabular-nums whitespace-nowrap">
                            {m.total_weight.toFixed(2)} kg
                          </td>
                          <td className="text-right font-bold text-xs text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                            ₹{m.total_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className={`badge ${m.status === 'dispatched' ? 'badge-blue' : 'badge-amber'} !text-[10px] font-bold uppercase`}>
                              {m.status}
                            </span>
                          </td>
                          <td className="text-xs text-[var(--text-muted)]">
                            <div className="max-w-[120px] truncate">{m.created_by || 'Operations'}</div>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="flex flex-wrap items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenHistoryDetail(m.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-surface)] hover:bg-[var(--border-default)] text-[var(--text-primary)] text-xs font-semibold border border-[var(--border-default)] transition-colors cursor-pointer"
                                title="View consignments in this manifest"
                              >
                                <Eye size={12} />
                                <span>Consignments</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadHistoryPdf(m.id, m.manifest_no)}
                                disabled={downloadingHistoryId === m.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300 text-xs font-bold border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer disabled:opacity-50"
                                title="Re-download generated PDF"
                              >
                                <FileDown size={12} className={downloadingHistoryId === m.id ? 'animate-bounce' : ''} />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleGenerateVendorBill(m)}
                                disabled={generatingBillId === m.id}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-200 dark:border-emerald-800 transition-colors cursor-pointer disabled:opacity-50"
                                title="Generate or link Vendor Bill from this Manifest"
                              >
                                {generatingBillId === m.id ? (
                                  <Loader2 size={12} className="animate-spin text-emerald-700" />
                                ) : (
                                  <Receipt size={12} className="text-emerald-700" />
                                )}
                                <span>Bill</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* HISTORICAL MANIFEST DETAIL MODAL (PORTALED TO BODY)            */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {mounted && selectedHistoryManifest && createPortal(
        <div
          data-app-theme={appTheme}
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          {/* Full-bleed True Viewport Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/75 dark:bg-black/85 backdrop-blur-sm transition-opacity animate-in fade-in duration-200"
            onClick={() => setSelectedHistoryManifest(null)}
          />

          {/* Dialog Container */}
          <div
            className="relative z-10 w-full max-w-5xl bg-[var(--bg-card)] dark:bg-slate-900 border border-[var(--border-default)] dark:border-white/10 rounded-2xl sm:rounded-3xl shadow-[0_25px_65px_-12px_rgba(0,0,0,0.35)] flex flex-col max-h-[90dvh] my-auto overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-default)] dark:border-white/10 flex items-center justify-between gap-4 bg-[var(--bg-surface)]/60 dark:bg-slate-800/40">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                  <FileSpreadsheet size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-sm sm:text-base text-[var(--text-primary)] dark:text-white font-mono tracking-tight whitespace-nowrap">
                      Manifest #{selectedHistoryManifest.manifest_no}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleCopyAwb(selectedHistoryManifest.manifest_no)}
                      className="text-[var(--text-muted)] hover:text-blue-600 p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                      title="Copy Manifest Number"
                    >
                      {copiedId === selectedHistoryManifest.manifest_no ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    </button>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/20 whitespace-nowrap">
                      {selectedHistoryManifest.status}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 mt-1 flex-wrap">
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] whitespace-nowrap">
                      <Truck size={12} className="text-blue-600" />
                      {selectedHistoryManifest.carrier_code}
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] whitespace-nowrap">
                      <MapPin size={12} className="text-emerald-600" />
                      {selectedHistoryManifest.hub_name ? `${selectedHistoryManifest.hub_name} (ID ${selectedHistoryManifest.hub_id})` : 'Unassigned hub (legacy)'}
                    </span>
                    {selectedHistoryManifest.dispatch_date && (
                      <>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] whitespace-nowrap">
                          <Clock size={12} className="text-amber-600" />
                          {new Date(selectedHistoryManifest.dispatch_date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHistoryManifest(null)}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--border-default)] dark:bg-white/10 border-b border-[var(--border-default)] dark:border-white/10">
              <div className="p-3.5 bg-[var(--bg-card)] dark:bg-slate-900 text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Consignments</div>
                <div className="text-lg sm:text-xl font-black text-[var(--text-primary)] dark:text-white mt-1 tabular-nums whitespace-nowrap">
                  {selectedHistoryManifest.total_shipments}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] dark:bg-slate-900 text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Packages / Pcs</div>
                <div className="text-lg sm:text-xl font-black text-blue-600 dark:text-blue-400 mt-1 tabular-nums whitespace-nowrap">
                  {selectedHistoryManifest.total_pcs}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] dark:bg-slate-900 text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Chargeable Weight</div>
                <div className="text-lg sm:text-xl font-black text-amber-600 dark:text-amber-400 mt-1 font-mono whitespace-nowrap tabular-nums">
                  {selectedHistoryManifest.total_weight.toFixed(2)}{' '}
                  <span className="text-xs font-semibold text-[var(--text-muted)]">kg</span>
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] dark:bg-slate-900 text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Freight Value</div>
                <div className="text-lg sm:text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 whitespace-nowrap tabular-nums">
                  ₹{selectedHistoryManifest.total_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Modal Consignments Table */}
            <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 p-4 sm:p-5 custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-default)] dark:border-white/10 text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
                    <th className="py-2.5 px-3 w-10 text-center whitespace-nowrap">#</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Master AWB</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">3PL Tracking AWB</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Consignee</th>
                    <th className="py-2.5 px-3 whitespace-nowrap text-center">Destination</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Service</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Weight</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Freight (INR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]/60 dark:divide-white/5">
                  {selectedHistoryManifest.items.map((it: ManifestItemDetail, idx: number) => (
                    <tr key={it.id} className="hover:bg-[var(--bg-surface)] dark:hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-3 text-center text-[var(--text-muted)] font-semibold whitespace-nowrap">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-xs text-blue-600 dark:text-blue-400">
                          {it.awb_number}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {it.carrier_awb ? (
                          <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-1 rounded-md border border-indigo-200/60 dark:border-indigo-800/60">
                            <span>{it.carrier_awb}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyAwb(it.carrier_awb!)}
                              className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 p-0.5 transition-colors cursor-pointer"
                              title="Copy 3PL tracking number"
                            >
                              {copiedId === it.carrier_awb ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[var(--text-muted)] font-mono whitespace-nowrap">Direct Linehaul</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="font-semibold text-xs text-[var(--text-primary)] dark:text-white">
                          {it.consignee_name}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                          {it.destination_country}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs text-[var(--text-secondary)]">
                        {it.service || 'Air Express'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-xs tabular-nums whitespace-nowrap">
                        {it.chargeable_weight.toFixed(3)} kg
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        ₹{(it.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-default)] dark:border-white/10 flex items-center justify-between gap-3 bg-[var(--bg-surface)]/50 dark:bg-slate-800/40 flex-wrap">
              <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 whitespace-nowrap">
                <UserCheck size={14} className="text-blue-600" />
                <span>Dispatched by: <b className="text-[var(--text-primary)] dark:text-white">{selectedHistoryManifest.created_by || 'Operations Hub Manager'}</b></span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedHistoryManifest(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] dark:hover:bg-white/10 border border-[var(--border-default)] dark:border-white/10 transition-colors cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => handleGenerateVendorBill(selectedHistoryManifest)}
                  disabled={generatingBillId === selectedHistoryManifest.id}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  title="Generate or link Vendor Bill from this Manifest"
                >
                  {generatingBillId === selectedHistoryManifest.id ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Receipt size={14} />
                  )}
                  <span>Generate Vendor Bill</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadHistoryPdf(selectedHistoryManifest.id, selectedHistoryManifest.manifest_no)}
                  disabled={downloadingHistoryId === selectedHistoryManifest.id}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Download size={14} className={downloadingHistoryId === selectedHistoryManifest.id ? 'animate-bounce' : ''} />
                  <span>Download Official PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ══════════════════════════════════════════════════════════════ */}
      {/* OFFICIAL DISPATCH MANIFEST A4 PRINT SHEET (Print & View)       */}
      {/* ══════════════════════════════════════════════════════════════ */}
      {sheetVisible && (
        <div id="uniex-sheet-frame" data-print-root className="w-full min-w-0 flex justify-center print:overflow-visible">
        <div
          id="uniex-dispatch-manifest-sheet"
          className="print-sheet box-border w-full min-w-0 bg-[var(--sheet-bg)] text-[var(--sheet-ink)] p-4 sm:p-6 lg:p-8 rounded-xl border border-[var(--sheet-frame)] shadow-lg print:shadow-none print:border-none print:p-0 font-sans text-xs"
          style={{
            maxWidth: 1050,
            margin: '0 auto',
          }}
        >
          {/* Header Grid */}
          <div className="flex items-start justify-between border-b-2 border-[var(--sheet-line)] pb-4 mb-4">
            <div>
              <div className="text-2xl font-black tracking-tight text-[var(--sheet-accent)] font-sans">
                {companyName}
              </div>
              <div className="text-[10px] text-[var(--sheet-muted)] max-w-sm mt-1 leading-tight font-medium">
                {companyAddress}
              </div>
              <div className="text-[10px] text-[var(--sheet-muted-strong)] mt-1 font-semibold">
                Tel: +91 98400 12345 / +91 44 2250 1234 • Email: ops@uniex.in
              </div>
            </div>

            <div className="text-right">
              <div className="text-base font-black tracking-wider uppercase bg-[var(--sheet-badge-bg)] text-[var(--sheet-badge-ink)] px-3 py-1 rounded inline-block">
                CARRIER DISPATCH MANIFEST
              </div>
              <div className="mt-2 text-xs font-mono font-bold">
                Manifest No: <span className="text-[var(--sheet-accent)] font-extrabold">{manifestNo}</span>
              </div>
              <div className="text-xs font-bold text-[var(--sheet-muted-strong)]">Date: {manifestDate}</div>
              {selectedHub && (
                <div className="text-xs font-bold text-[var(--sheet-muted-strong)]">
                  Hub: <span className="font-extrabold">{selectedHub.name} (ID {selectedHub.id})</span>
                </div>
              )}
              <div className="text-xs font-bold text-[var(--sheet-muted-strong)]">
                Carrier: <span className="font-extrabold">{carrier === 'ALL' ? 'UNIVERSAL / CO-LOADER' : carrier}</span>
              </div>
            </div>
          </div>

          {/* Consignments Sheet Table */}
          <table className="manifest-sheet-table w-full min-w-0 max-w-full table-fixed border-collapse border border-[var(--sheet-line)] text-[10px] mb-4" style={{ width: '100%', maxWidth: '100%', minWidth: 0, tableLayout: 'fixed', borderCollapse: 'collapse', boxSizing: 'border-box' }}>
            <colgroup>
              <col style={{ width: '4%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '20%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '8%' }} />
              <col style={{ width: '5%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10%' }} />
            </colgroup>
            <thead>
              <tr className="bg-[var(--sheet-head-bg)] text-[var(--sheet-ink)] border-b border-[var(--sheet-line)] font-bold uppercase tracking-wider">
                <th className="border border-[var(--sheet-line)] p-1 text-center">#</th>
                <th className="border border-[var(--sheet-line)] p-1 text-left break-words">Master AWB</th>
                <th className="border border-[var(--sheet-line)] p-1 text-left break-words">Consignee Name & Destination</th>
                <th className="border border-[var(--sheet-line)] p-1 text-center">Country</th>
                <th className="border border-[var(--sheet-line)] p-1 text-left break-words">Service</th>
                <th className="border border-[var(--sheet-line)] p-1 text-right">Act Wt</th>
                <th className="border border-[var(--sheet-line)] p-1 text-right">Chg Wt</th>
                <th className="border border-[var(--sheet-line)] p-1 text-center">Pcs</th>
                <th className="border border-[var(--sheet-line)] p-1 text-right">Freight</th>
                <th className="border border-[var(--sheet-line)] p-1 text-center">Sign / Stamp</th>
              </tr>
            </thead>
            <tbody>
              {selectedShipments.length === 0 ? (
                <tr>
                  <td colSpan={10} className="border border-[var(--sheet-line)] p-4 text-center text-[var(--sheet-subtle)] font-semibold">
                    No shipments currently selected for this manifest batch. Toggle checkboxes in the grid above.
                  </td>
                </tr>
              ) : (
                selectedShipments.map((s, idx) => (
                  <tr key={s.id} className="border-b border-[var(--sheet-row-line)] hover:bg-[var(--sheet-row-hover)]">
                    <td className="border border-[var(--sheet-line)] p-1 text-center font-bold">{idx + 1}</td>
                    <td className="border border-[var(--sheet-line)] p-1 font-mono font-bold text-[var(--sheet-accent)] break-all">
                      <div>{s.awb}</div>
                      {s.carrier_awb && s.carrier_awb !== s.awb && (
                        <div className="text-[9px] text-[var(--sheet-muted)] font-mono">3PL: {s.carrier_awb}</div>
                      )}
                    </td>
                    <td className="border border-[var(--sheet-line)] p-1 break-words">
                      <div className="font-bold">{s.consignee}</div>
                      <div className="text-[9px] text-[var(--sheet-muted)]">{s.city} {s.postal_code}</div>
                    </td>
                    <td className="border border-[var(--sheet-line)] p-1 text-center font-bold break-words">{s.destination}</td>
                    <td className="border border-[var(--sheet-line)] p-1 font-medium break-words">{s.service}</td>
                    <td className="border border-[var(--sheet-line)] p-1 text-right font-mono tabular-nums">{s.actual_weight.toFixed(3)}</td>
                    <td className="border border-[var(--sheet-line)] p-1 text-right font-mono font-bold tabular-nums">{s.chargeable_weight.toFixed(3)}</td>
                    <td className="border border-[var(--sheet-line)] p-1 text-center font-bold tabular-nums">{s.pcs}</td>
                    <td className="border border-[var(--sheet-line)] p-1 text-right font-mono tabular-nums">
                      ₹{(s.amount || 0).toFixed(2)}
                    </td>
                    <td className="border border-[var(--sheet-line)] p-1 text-center text-[9px] text-[var(--sheet-faint)]">
                      ____________
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="bg-[var(--sheet-total-bg)] text-[var(--sheet-total-ink)] font-extrabold border-t-2 border-[var(--border-default)]">
                <td colSpan={5} className="border border-[var(--sheet-line)] p-1 text-right uppercase tracking-wider">
                  Consolidated Totals ({selectedShipments.length} consignments):
                </td>
                <td className="border border-[var(--sheet-line)] p-1 text-right font-mono tabular-nums">
                  {stats.totalActualWeight.toFixed(3)}
                </td>
                <td className="border border-[var(--sheet-line)] p-1 text-right font-mono tabular-nums text-[var(--sheet-accent-strong)]">
                  {stats.totalChargeableWeight.toFixed(3)}
                </td>
                <td className="border border-[var(--sheet-line)] p-1 text-center tabular-nums">{stats.totalPcs}</td>
                <td className="border border-[var(--sheet-line)] p-1 text-right font-mono tabular-nums">
                  ₹{stats.totalAmount.toFixed(2)}
                </td>
                <td className="border border-[var(--sheet-line)] p-1"></td>
              </tr>
            </tfoot>
          </table>

          {/* Handover Declarations & Signatures */}
          <div className="mt-8 pt-4 border-t border-[var(--sheet-line)] grid grid-cols-2 gap-8 text-[11px]">
            <div>
              <div className="font-bold text-[var(--sheet-strong)] uppercase tracking-wider mb-1">
                Dispatching Logistics Hub Associate
              </div>
              <p className="text-[10px] text-[var(--sheet-muted)] mb-6">
                I hereby certify that the above mentioned consignments have been inspected, weighed, scale-verified, and handed over in secure condition.
              </p>
              <div className="border-t border-[var(--sheet-line)] w-48 pt-1 font-bold">
                Authorized Signature
              </div>
              <span className="text-[10px] text-[var(--sheet-muted)]">
                UniEx Logistics Operations
              </span>
            </div>

            <div className="text-right">
              <div className="font-bold text-[var(--sheet-strong)] uppercase tracking-wider mb-1">
                Receiving Carrier / Co-Loader Agent
              </div>
              <p className="text-[10px] text-[var(--sheet-muted)] mb-6">
                Received the above mentioned {stats.count} shipment(s) totaling {stats.totalPcs} piece(s) and {stats.totalChargeableWeight.toFixed(2)} kg in intact, sound, and sealed condition.
              </p>
              <div className="border-t border-[var(--sheet-line)] w-48 ml-auto pt-1 font-bold">
                Receiver Signature
              </div>
              <span className="text-[10px] text-[var(--sheet-muted)]">
                Carrier Sign / Stamp / Date
              </span>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* ── Print Styles ── */}
      <style>{`
        /* Sheet colours are theme-aware on screen and always the light palette when printed. */
        #uniex-dispatch-manifest-sheet {
          --sheet-bg: #ffffff;
          --sheet-ink: #000000;
          --sheet-strong: #1f2937;
          --sheet-muted-strong: #374151;
          --sheet-muted: #4b5563;
          --sheet-faint: #9ca3af;
          --sheet-accent: #1e3a8a;
          --sheet-accent-strong: #172554;
          --sheet-subtle: #6b7280;
          --sheet-total-ink: var(--text-primary);
          --sheet-line: #000000;
          --sheet-row-line: #9ca3af;
          --sheet-frame: #e5e7eb;
          --sheet-head-bg: #f3f4f6;
          --sheet-row-hover: #f9fafb;
          --sheet-total-bg: #f0fdf4;
          --sheet-badge-bg: #000000;
          --sheet-badge-ink: #ffffff;
        }
        [data-app-theme="dark"] #uniex-dispatch-manifest-sheet {
          --sheet-bg: var(--bg-card);
          --sheet-ink: #f8fafc;
          --sheet-strong: #e2e8f0;
          --sheet-muted-strong: #cbd5e1;
          --sheet-muted: #cbd5e1;
          --sheet-faint: #94a3b8;
          --sheet-accent: #93c5fd;
          --sheet-accent-strong: #bfdbfe;
          --sheet-subtle: #94a3b8;
          --sheet-total-ink: #f8fafc;
          --sheet-line: #64748b;
          --sheet-row-line: #3d5447;
          --sheet-frame: rgba(255, 255, 255, 0.1);
          --sheet-head-bg: rgba(255, 255, 255, 0.1);
          --sheet-row-hover: rgba(255, 255, 255, 0.05);
          --sheet-total-bg: rgba(37, 94, 45, 0.28);
          --sheet-badge-bg: #f8fafc;
          --sheet-badge-ink: #0b100d;
        }
        @media print {
          #uniex-dispatch-manifest-sheet,
          [data-app-theme="dark"] #uniex-dispatch-manifest-sheet {
            --sheet-bg: #ffffff;
            --sheet-ink: #000000;
            --sheet-strong: #1f2937;
            --sheet-muted-strong: #374151;
            --sheet-muted: #4b5563;
            --sheet-faint: #9ca3af;
            --sheet-accent: #1e3a8a;
            --sheet-accent-strong: #172554;
            --sheet-subtle: #6b7280;
            --sheet-total-ink: #0f172a;
            --sheet-line: #000000;
            --sheet-row-line: #9ca3af;
            --sheet-frame: #e5e7eb;
            --sheet-head-bg: #f3f4f6;
            --sheet-row-hover: transparent;
            --sheet-total-bg: #f0fdf4;
            --sheet-badge-bg: #000000;
            --sheet-badge-ink: #ffffff;
          }
        }
        #uniex-dispatch-manifest-sheet .manifest-sheet-table {
          display: table !important;
          width: 100% !important;
          min-width: 0 !important;
          max-width: 100% !important;
          table-layout: fixed !important;
          border-collapse: collapse !important;
          border-spacing: 0 !important;
          box-sizing: border-box !important;
        }
        #uniex-dispatch-manifest-sheet .manifest-sheet-table th,
        #uniex-dispatch-manifest-sheet .manifest-sheet-table td {
          box-sizing: border-box !important;
          min-width: 0 !important;
          max-width: 0 !important;
          white-space: normal !important;
          overflow-wrap: anywhere !important;
          word-break: break-word !important;
        }
        @media print {
          @page {
            size: A4 portrait;
            margin: 6mm 8mm;
          }
          *, *:before, *:after {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }
          html, body {
            background: #ffffff !important;
            margin: 0 !important;
            padding: 0 !important;
            font-size: 11px !important;
          }
          nav, header, aside, footer, .print\\:hidden {
            display: none !important;
          }
          main {
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
          }
          #uniex-dispatch-manifest-sheet {
            box-shadow: none !important;
            border: 1px solid #000 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
          table {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}
