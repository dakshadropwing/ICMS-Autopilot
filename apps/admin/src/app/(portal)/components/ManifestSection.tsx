'use client';

/**
 * Carrier Dispatch Manifest — Operations Console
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
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
} from 'lucide-react';
import PageIntro from './PageIntro';
import { manifestApi, ManifestShipmentItem } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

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
    setLoading(true);
    setError('');
    try {
      const data = await manifestApi.getShipments({
        carrier_code: carrier !== 'ALL' ? carrier : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        search: searchQuery.trim() || undefined,
      });

      const list: ManifestShipmentItem[] = data.shipments || [];
      setShipments(list);
      // Auto-select all candidate shipments by default for convenient single-click dispatch
      setSelectedIds(new Set(list.map((s) => s.id)));
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Error fetching manifest candidate shipments');
      setShipments([]);
      setSelectedIds(new Set());
    } finally {
      setLoading(false);
    }
  }, [carrier, statusFilter, fromDate, toDate, searchQuery]);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  // Handle selection toggles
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

  const handleInvertSelect = () => {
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

  // Aggregate stats
  const stats = useMemo(() => {
    const totalPcs = selectedShipments.reduce((acc, s) => acc + (s.pcs || 1), 0);
    const totalWeight = selectedShipments.reduce((acc, s) => acc + (s.chargeable_weight || s.actual_weight || 0), 0);
    const totalAmount = selectedShipments.reduce((acc, s) => acc + (s.amount || 0), 0);
    const destSet = new Set(selectedShipments.map((s) => s.destination));
    return {
      count: selectedShipments.length,
      totalPcs,
      totalWeight: Number(totalWeight.toFixed(3)),
      totalAmount: Number(totalAmount.toFixed(2)),
      uniqueDestinations: destSet.size,
    };
  }, [selectedShipments]);

  // Download official ReportLab PDF
  const handleDownloadPdf = async () => {
    if (selectedShipments.length === 0) {
      setError('Please select at least one shipment to generate the manifest PDF.');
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
      setSuccessMsg('Manifest PDF downloaded successfully!');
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
        shipment_ids: Array.from(selectedIds),
        carrier_code: carrier === 'ALL' ? 'Co-Loader / Linehaul' : carrier,
        manifest_no: manifestNo,
        remarks: manifestStaffName ? `Dispatched by ${manifestStaffName}` : undefined,
      });

      setSuccessMsg(data.message || 'Shipments successfully marked as dispatched!');
      fetchShipments();
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 print:m-0 print:p-0 print:max-w-none">
      {/* ── Screen-only Toolbar & Controls ── */}
      <div className="print:hidden flex flex-col gap-4">
        <PageIntro
          icon={FileSpreadsheet}
          title="Carrier Dispatch Manifest"
          description="Consolidate, preview, print, and export official carrier handover dispatch manifests for linehaul air & surface cargo."
          stat={`${selectedShipments.length} / ${shipments.length} Selected`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fetchShipments}
                disabled={loading}
                className="crm-btn-secondary"
                title="Refresh Candidate Shipments"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>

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
                className="crm-btn-secondary !text-blue-700 dark:!text-blue-300 !border-blue-300 dark:!border-blue-700 hover:!bg-blue-50 dark:hover:!bg-blue-950/40"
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
            </div>
          }
        />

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

        {/* ── Contiguous Executive KPI Ribbon ── */}
        <div className="crm-kpi-bar @container">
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
                  <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums font-mono">
                    {stats.totalWeight.toFixed(3)}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] font-medium">KG</span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                  Payload linehaul total
                </div>
              </div>
            </li>

            <li className="bg-[var(--bg-card)]">
              <div className="p-3.5 flex flex-col justify-between h-full">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Manifest Value
                </span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    ₹{stats.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                  Freight invoice amount
                </div>
              </div>
            </li>

            <li className="bg-[var(--bg-card)]">
              <div className="p-3.5 flex flex-col justify-between h-full">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Destinations
                </span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="text-2xl font-black text-indigo-700 dark:text-indigo-400 tabular-nums">
                    {stats.uniqueDestinations}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] font-medium">countries</span>
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-1">
                  Unique flight routes
                </div>
              </div>
            </li>
          </ul>
        </div>

        {/* ── Filter Configuration Card ── */}
        <div className="crm-card p-4 space-y-4">
          {/* Quick Date Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-default)]">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider mr-1">
                Timeline:
              </span>
              {[
                { id: 'all', label: 'All Active Candidates' },
                { id: 'today', label: 'Today' },
                { id: '7days', label: 'Last 7 Days' },
                { id: '30days', label: 'Last 30 Days' },
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyDatePreset(p.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    activeDatePreset === p.id
                      ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                      : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-card)] border border-[var(--border-default)]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={() => applyDatePreset('all')}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-rose-600 transition-colors cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset to All Candidates</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Carrier Filter */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Carrier / Co-Loader
              </label>
              <select
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="crm-input w-full text-xs"
              >
                {CARRIER_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            {/* From Date */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                From Date
              </label>
              <div className="flex items-center gap-1.5 crm-input">
                <Calendar size={13} className="text-[var(--text-muted)] shrink-0" />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setActiveDatePreset('all');
                  }}
                  className="w-full text-xs font-semibold text-[var(--text-primary)] bg-transparent outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* To Date */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                To Date
              </label>
              <div className="flex items-center gap-1.5 crm-input">
                <Calendar size={13} className="text-[var(--text-muted)] shrink-0" />
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setActiveDatePreset('all');
                  }}
                  className="w-full text-xs font-semibold text-[var(--text-primary)] bg-transparent outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* Status Filter */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="crm-input w-full text-xs"
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Input */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                Search
              </label>
              <div className="flex items-center gap-1.5 crm-input">
                <Search size={13} className="text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  placeholder="AWB, Receiver, City, Country..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs text-[var(--text-primary)] bg-transparent outline-none placeholder:text-[var(--text-muted)]"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Editable Manifest Header Settings (Drawer/Accordion) */}
        {showSettings && (
          <div className="crm-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-2">
                <UserCheck size={15} className="text-blue-600" />
                Manifest Header &amp; Sign-off Information
              </h4>
              <span className="text-[11px] text-[var(--text-muted)] italic">
                * These values format the top header boxes on the printed/downloaded dispatch manifest.
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="font-bold text-[var(--text-secondary)] block mb-1">Manifest Number:</label>
                <input
                  type="text"
                  value={manifestNo}
                  onChange={(e) => setManifestNo(e.target.value)}
                  className="crm-input w-full font-mono font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-[var(--text-secondary)] block mb-1">Manifest Date:</label>
                <input
                  type="text"
                  value={manifestDate}
                  onChange={(e) => setManifestDate(e.target.value)}
                  className="crm-input w-full font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-[var(--text-secondary)] block mb-1">Company / Hub Name:</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="crm-input w-full font-bold"
                />
              </div>
              <div>
                <label className="font-bold text-[var(--text-secondary)] block mb-1">Dispatched By Staff:</label>
                <input
                  type="text"
                  placeholder="e.g. Arun Prakash / Ops Lead"
                  value={manifestStaffName}
                  onChange={(e) => setManifestStaffName(e.target.value)}
                  className="crm-input w-full"
                />
              </div>
            </div>
            <div>
              <label className="font-bold text-[var(--text-secondary)] block mb-1 text-xs">Company / Hub Address:</label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="crm-input w-full text-xs"
              />
            </div>
          </div>
        )}

        {/* View Toggle Bar & Selection Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-2">
          <div className="flex items-center gap-1 bg-[var(--bg-surface)] p-1 rounded-xl border border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => setViewMode('both')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'both' ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Split View (Selection &amp; Sheet)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Shipment Candidates ({shipments.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'sheet' ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Official Sheet Preview
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSelectAll}
              disabled={shipments.length === 0}
              className="text-xs font-bold text-[var(--brand-primary)] hover:underline cursor-pointer disabled:opacity-40"
            >
              Select All
            </button>
            <span className="text-[var(--text-muted)] text-xs">·</span>
            <button
              type="button"
              onClick={handleDeselectAll}
              disabled={selectedIds.size === 0}
              className="text-xs font-bold text-[var(--text-secondary)] hover:underline cursor-pointer disabled:opacity-40"
            >
              Deselect All
            </button>
            <span className="text-[var(--text-muted)] text-xs">·</span>
            <button
              type="button"
              onClick={handleInvertSelect}
              disabled={shipments.length === 0}
              className="text-xs font-bold text-[var(--text-secondary)] hover:underline cursor-pointer disabled:opacity-40"
            >
              Invert
            </button>
          </div>
        </div>

        {/* Candidate Shipments Selector Table */}
        {(viewMode === 'both' || viewMode === 'table') && (
          <div className="crm-card overflow-hidden">
            <div className="p-3 bg-[var(--bg-surface)] border-b border-[var(--border-default)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectedIds.size === shipments.length ? handleDeselectAll : handleSelectAll}
                  className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)] hover:text-[var(--brand-primary)] cursor-pointer"
                >
                  {selectedIds.size === shipments.length && shipments.length > 0 ? (
                    <CheckSquare size={16} className="text-[var(--brand-primary)]" />
                  ) : (
                    <Square size={16} className="text-[var(--text-muted)]" />
                  )}
                  <span>
                    {selectedIds.size === shipments.length && shipments.length > 0
                      ? `All ${shipments.length} Selected`
                      : `${selectedIds.size} of ${shipments.length} Selected`}
                  </span>
                </button>
              </div>
              <span className="text-xs text-[var(--text-muted)] font-medium">
                Click any row to toggle inclusion in the dispatch manifest.
              </span>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)] flex flex-col items-center justify-center gap-2">
                <RefreshCw size={20} className="animate-spin text-[var(--brand-primary)]" />
                <span>Loading dispatchable shipments…</span>
              </div>
            ) : shipments.length === 0 ? (
              <div className="py-14 text-center text-xs text-[var(--text-muted)] flex flex-col items-center justify-center gap-2">
                <Package size={28} className="text-[var(--text-muted)] opacity-60" />
                <span className="font-bold text-sm text-[var(--text-primary)]">No shipments found for criteria</span>
                <span className="max-w-md">
                  Try switching the timeline filter to &ldquo;All Active Candidates&rdquo; or clearing the search query to view all available inventory.
                </span>
                <button
                  type="button"
                  onClick={() => applyDatePreset('all')}
                  className="crm-btn-secondary !text-xs mt-2"
                >
                  Reset Timeline to All Candidates
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[420px]">
                <table className="data-table">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th className="w-10 text-center"></th>
                      <th className="w-12 text-center">#</th>
                      <th className="min-w-[140px]">AWB / Booking No</th>
                      <th className="min-w-[150px]">Consignee</th>
                      <th className="min-w-[140px]">City &amp; Postal</th>
                      <th className="w-24 text-center">Destination</th>
                      <th className="min-w-[120px]">Service / Carrier</th>
                      <th className="w-24 text-right">Actual Wt</th>
                      <th className="w-28 text-center">Dimensions</th>
                      <th className="w-24 text-right">Chg Wt (kg)</th>
                      <th className="w-24 text-right">Amount (₹)</th>
                      <th className="w-28 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shipments.map((s, idx) => {
                      const isSelected = selectedIds.has(s.id);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => handleToggleSelect(s.id)}
                          className={`cursor-pointer transition-colors select-none ${
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-950/30 font-medium'
                              : 'hover:bg-[var(--bg-surface)]/60'
                          }`}
                        >
                          <td
                            className="text-center w-10"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleSelect(s.id);
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelect(s.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded cursor-pointer accent-[var(--brand-primary)] size-4"
                            />
                          </td>
                          <td className="text-center text-[var(--text-muted)] font-semibold">{idx + 1}</td>
                          <td>
                            <div className="font-mono font-bold text-blue-700 dark:text-blue-400">
                              {s.awb}
                            </div>
                            {s.carrier_awb && s.carrier_awb !== s.awb && (
                              <div className="text-[10px] text-[var(--text-muted)] font-mono">
                                3PL: {s.carrier_awb}
                              </div>
                            )}
                          </td>
                          <td className="font-semibold text-[var(--text-primary)] truncate max-w-[160px]">
                            {s.consignee}
                          </td>
                          <td className="text-[var(--text-secondary)] truncate max-w-[140px]">
                            {s.city} {s.postal_code ? `- ${s.postal_code}` : ''}
                          </td>
                          <td className="text-center">
                            <span className="px-2 py-0.5 rounded-md font-bold text-[10px] bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/20">
                              {s.destination}
                            </span>
                          </td>
                          <td className="font-medium text-[var(--text-secondary)]">{s.service}</td>
                          <td className="text-right font-medium text-[var(--text-primary)] tabular-nums font-mono">
                            {s.actual_weight.toFixed(3)}
                          </td>
                          <td className="text-center font-mono text-[11px] text-[var(--text-muted)]">
                            {s.length && s.width && s.height ? `[${s.length}x${s.width}x${s.height}]` : '—'}
                          </td>
                          <td className="text-right font-bold text-[var(--text-primary)] tabular-nums font-mono">
                            {s.chargeable_weight.toFixed(3)}
                          </td>
                          <td className="text-right font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            ₹{(s.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="text-center">
                            <span className="badge badge-green !text-[10px] uppercase font-bold">
                              {s.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════
          OFFICIAL DISPATCH MANIFEST SHEET (PIXEL-PERFECT SPECIFICATION)
      ══════════════════════════════════════════════════════════════ */}
      {(viewMode === 'both' || viewMode === 'sheet') && (
        <div
          id="uniex-dispatch-manifest-sheet"
          className="bg-white border-2 border-black rounded-xs p-6 shadow-md max-w-[1050px] mx-auto text-black font-sans print:shadow-none print:border-none print:p-0 print:max-w-none print:m-0"
          style={{ fontFamily: 'Arial, Helvetica, sans-serif' }}
        >
          {/* 1. Centered Title Banner */}
          <div className="border border-black py-1 px-4 text-center font-black text-sm tracking-wider uppercase bg-white">
            DISPATCH MANIFEST
          </div>

          {/* 2. Top Header Box (Org info on Left | Manifest Meta on Right) */}
          <div className="border-x border-b border-black grid grid-cols-[1fr_240px] p-2 gap-4 items-start">
            {/* Left Header */}
            <div>
              <h2 className="text-xl font-black uppercase tracking-tight leading-tight">{companyName}</h2>
              <p className="text-[11px] font-semibold text-slate-800 mt-1 max-w-[440px] leading-tight">
                {companyAddress}
              </p>
            </div>

            {/* Right Meta Info Box */}
            <div className="border-l border-black pl-3 text-xs space-y-1">
              <div className="grid grid-cols-[95px_1fr] items-center">
                <span className="font-black uppercase tracking-tight text-[11px]">MANIFEST NO :</span>
                <span className="font-bold font-mono text-xs">{manifestNo}</span>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-center">
                <span className="font-black uppercase tracking-tight text-[11px]">DATE :</span>
                <span className="font-semibold text-xs">{manifestDate}</span>
              </div>
              <div className="grid grid-cols-[95px_1fr] items-center">
                <span className="font-black uppercase tracking-tight text-[11px]">CUSTOMER :</span>
                <span className="font-bold text-xs uppercase">
                  {carrier === 'ALL' ? 'MIXED / CARRIER' : carrier}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Main Manifest 10-Column Table */}
          <table className="w-full border-collapse border-x border-b border-black text-[11px] leading-tight">
            <thead>
              <tr className="border-b border-black bg-slate-100 font-bold text-center text-[10px]">
                <th className="border-r border-black p-1.5 w-[30px]">
                  Sr.<br />No.
                </th>
                <th className="border-r border-black p-1.5 w-[95px]">
                  AWB No
                </th>
                <th className="border-r border-black p-1.5 min-w-[120px] text-left">
                  Consignee
                </th>
                <th className="border-r border-black p-1.5 min-w-[110px]">
                  City<br />Postal Code
                </th>
                <th className="border-r border-black p-1.5 w-[65px]">
                  Destination
                </th>
                <th className="border-r border-black p-1.5 min-w-[100px]">
                  Service
                </th>
                <th className="border-r border-black p-1.5 min-w-[110px]">
                  Act. Weight &amp;<br />Dimensions
                </th>
                <th className="border-r border-black p-1.5 w-[35px]">
                  Pcs
                </th>
                <th className="border-r border-black p-1.5 w-[65px] text-right">
                  Weight
                </th>
                <th className="p-1.5 w-[80px] text-right">
                  Amount (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              {selectedShipments.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-6 text-center text-slate-500 italic">
                    No shipments selected for this manifest. Select candidate shipments from above.
                  </td>
                </tr>
              ) : (
                selectedShipments.map((row, idx) => {
                  const dimsStr =
                    row.length && row.width && row.height
                      ? `[${row.length}x${row.width}x${row.height}]`
                      : '';
                  const cityPostal =
                    row.city && row.postal_code
                      ? `${row.city}-${row.postal_code}`.toUpperCase()
                      : (row.city || row.postal_code || '-').toUpperCase();

                  return (
                    <tr key={`manifest-row-${row.id}`} className="border-b border-black/60">
                      <td className="border-r border-black/60 p-1 text-center font-bold">
                        {idx + 1}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-mono font-bold">
                        {row.awb}
                      </td>
                      <td className="border-r border-black/60 p-1 text-left font-semibold uppercase truncate max-w-[140px]">
                        {row.consignee}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-medium uppercase truncate max-w-[120px]">
                        {cityPostal}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-bold uppercase">
                        {row.destination}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-semibold uppercase">
                        {row.service}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-medium">
                        {row.actual_weight.toFixed(3)} {dimsStr}
                      </td>
                      <td className="border-r border-black/60 p-1 text-center font-bold">
                        {row.pcs || 1}
                      </td>
                      <td className="border-r border-black/60 p-1 text-right font-bold">
                        {row.chargeable_weight.toFixed(3)}
                      </td>
                      <td className="p-1 text-right font-bold">
                        ₹{(row.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Total Footer Row */}
              <tr className="font-black border-t-2 border-black bg-slate-50">
                <td colSpan={7} className="border-r border-black p-1.5 text-right uppercase tracking-wider text-xs">
                  Total
                </td>
                <td className="border-r border-black p-1.5 text-center text-xs">
                  {stats.totalPcs}
                </td>
                <td className="border-r border-black p-1.5 text-right text-xs">
                  {stats.totalWeight.toFixed(3)}
                </td>
                <td className="p-1.5 text-right text-xs">
                  ₹{stats.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tbody>
          </table>

          {/* 4. Verification & Dual Sign-off Blocks */}
          <div className="border-x border-b border-black grid grid-cols-2 mt-0">
            <div className="border-r border-black p-2 flex flex-col justify-between h-20">
              <span className="font-black text-[11px] uppercase tracking-wider">MANIFEST BY</span>
              <span className="text-[9px] text-slate-500 border-t border-dashed border-slate-400 pt-0.5">
                Signature / Stamp / Date
              </span>
            </div>
            <div className="p-2 flex flex-col justify-between h-20">
              <span className="font-black text-[11px] uppercase tracking-wider">CHECKED BY</span>
              <span className="text-[9px] text-slate-500 border-t border-dashed border-slate-400 pt-0.5">
                Carrier Sign / Stamp / Date
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── Print Styles ── */}
      <style>{`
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
