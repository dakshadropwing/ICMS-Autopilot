'use client';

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
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { manifestApi, ManifestShipmentItem } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';

const CARRIER_OPTIONS = [
  { value: 'ALL', label: 'All Carriers / Co-Loaders' },
  { value: 'DHL', label: 'DHL Express' },
  { value: 'FedEx', label: 'FedEx' },
  { value: 'UPS', label: 'UPS Worldwide' },
  { value: 'Aramex', label: 'Aramex' },
  { value: 'Self', label: 'UniEx Co-Loader / Self' },
];

export default function ManifestSection() {
  const { user } = useAuth();

  // Filters
  const [carrier, setCarrier] = useState('ALL');
  const [fromDate, setFromDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [toDate, setToDate] = useState(() => new Date().toISOString().split('T')[0]);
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

  // Fetch candidate shipments from backend
  const fetchShipments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await manifestApi.getShipments({
        carrier_code: carrier,
        status: statusFilter,
        from_date: fromDate,
        to_date: toDate,
        search: searchQuery,
      });

      const list: ManifestShipmentItem[] = data.shipments || [];
      setShipments(list);
      // Auto-select all by default
      setSelectedIds(new Set(list.map((s) => s.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error fetching shipments');
      setShipments([]);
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

  const handleToggleSelectAll = () => {
    if (selectedIds.size === shipments.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(shipments.map((s) => s.id)));
    }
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
      setError('Please select at least one shipment for the manifest.');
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF.');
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dispatch failed.');
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 print:m-0 print:p-0 print:max-w-none">
      {/* ── Screen-only Toolbar & Controls ── */}
      <div className="print:hidden flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
              Carrier Dispatch Manifest
            </h1>
            <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
              Consolidate, preview, print, and export official carrier handover dispatch manifests. {stats.count} selected.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="btn-compact"
              onClick={fetchShipments}
              disabled={loading}
              title="Refresh Shipments"
            >
              <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
              Refresh
            </Button>

            <Button
              variant="outline"
              className="btn-compact"
              onClick={() => setShowSettings(!showSettings)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              {showSettings ? 'Hide Meta' : 'Edit Meta'}
            </Button>

            <Button
              variant="outline"
              className="btn-compact"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf || selectedShipments.length === 0}
            >
              <Download size={14} aria-hidden="true" className={downloadingPdf ? 'animate-bounce' : ''} />
              PDF
            </Button>

            <Button
              variant="outline"
              className="btn-compact"
              onClick={handlePrint}
              disabled={selectedShipments.length === 0}
            >
              <Printer size={14} aria-hidden="true" />
              Print
            </Button>

            <Button
              variant="primary"
              className="btn-compact"
              onClick={handleMarkDispatched}
              disabled={dispatching || selectedShipments.length === 0}
            >
              <Send size={14} aria-hidden="true" className={dispatching ? 'animate-pulse' : ''} />
              Dispatch
            </Button>
          </div>
        </header>

        {/* Alerts */}
        {error && (
          <div className="bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-2xl p-4 text-red-700 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0 text-red-600 dark:text-red-400" />
            {error}
          </div>
        )}
        {successMsg && (
          <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-4 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
            {successMsg}
          </div>
        )}

        {/* Filter Configuration Card */}
        <div className="premium-bezel p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {/* Carrier Filter */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Carrier / Co-Loader
              </label>
              <select
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="w-full text-xs font-semibold bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-slate-800 dark:text-white focus:outline-none focus:border-blue-500"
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
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                From Date
              </label>
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5">
                <Calendar size={13} className="text-slate-400 dark:text-slate-500" />
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* To Date */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                To Date
              </label>
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5">
                <Calendar size={13} className="text-slate-400 dark:text-slate-500" />
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full text-xs font-bold text-slate-800 dark:text-white bg-transparent outline-none cursor-pointer"
                />
              </div>
            </div>

            {/* Status Filter */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Status
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full text-xs font-semibold bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-slate-800 dark:text-white focus:outline-none focus:border-blue-500"
              >
                <option value="ALL">All Dispatchable</option>
                <option value="booked">Booked</option>
                <option value="picked_up">Picked Up</option>
                <option value="hub_inward">Hub Inwarded</option>
                <option value="in_transit">In Transit / Dispatched</option>
              </select>
            </div>

            {/* Search Input */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Search
              </label>
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5">
                <Search size={13} className="text-slate-400 dark:text-slate-500" />
                <input
                  type="text"
                  placeholder="AWB, Receiver, City, ISO..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full text-xs text-slate-800 dark:text-white bg-transparent outline-none placeholder:text-slate-400"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Editable Manifest Header Settings (Drawer/Accordion) */}
        {showSettings && (
          <div className="premium-bezel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-blue-900 flex items-center gap-2">
                <UserCheck size={15} className="text-blue-600" />
                Manifest Header &amp; Sign-off Information
              </h4>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                * These values format the top header boxes on the printed/downloaded dispatch manifest.
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Manifest Number:</label>
                <input
                  type="text"
                  value={manifestNo}
                  onChange={(e) => setManifestNo(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 font-mono text-xs font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Manifest Date:</label>
                <input
                  type="text"
                  value={manifestDate}
                  onChange={(e) => setManifestDate(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Company / Hub Name:</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">Dispatched By Staff:</label>
                <input
                  type="text"
                  placeholder="e.g. Arun Prakash / Ops Lead"
                  value={manifestStaffName}
                  onChange={(e) => setManifestStaffName(e.target.value)}
                  className="w-full border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1 text-xs">Company / Hub Address:</label>
              <input
                type="text"
                value={companyAddress}
                onChange={(e) => setCompanyAddress(e.target.value)}
                className="w-full border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        {/* Aggregate KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="premium-bezel p-3.5">
            <span className="text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider text-[10px]">
              Selected Shipments
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-slate-900 dark:text-white">{stats.count}</span>
              <span className="text-slate-400 dark:text-slate-500 font-medium text-[11px]">/ {shipments.length} total</span>
            </div>
          </div>

          <div className="premium-bezel p-3.5">
            <span className="text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider text-[10px]">
              Total Packages / Pcs
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-blue-700">{stats.totalPcs}</span>
              <span className="text-slate-400 dark:text-slate-500 font-medium text-[11px]">boxes</span>
            </div>
          </div>

          <div className="premium-bezel p-3.5">
            <span className="text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider text-[10px]">
              Total Weight
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-emerald-700 dark:text-emerald-300">{stats.totalWeight.toFixed(3)}</span>
              <span className="text-slate-400 dark:text-slate-500 font-medium text-[11px]">kg</span>
            </div>
          </div>

          <div className="premium-bezel p-3.5">
            <span className="text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider text-[10px]">
              Total Amount
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-emerald-700 dark:text-emerald-300">₹{stats.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>

          <div className="premium-bezel p-3.5">
            <span className="text-slate-500 dark:text-slate-400 font-bold block uppercase tracking-wider text-[10px]">
              Destination Countries
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-xl font-black text-indigo-700">{stats.uniqueDestinations}</span>
              <span className="text-slate-400 dark:text-slate-500 font-medium text-[11px]">unique</span>
            </div>
          </div>
        </div>

        {/* View Toggle Bar */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
            <button
              onClick={() => setViewMode('both')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'both' ? 'bg-white dark:bg-[var(--bg-card)] text-blue-700 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900:text-white dark:hover:text-white'
              }`}
            >
              Split View (Selection &amp; Sheet)
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'table' ? 'bg-white dark:bg-[var(--bg-card)] text-blue-700 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900:text-white dark:hover:text-white'
              }`}
            >
              Shipment Candidates ({shipments.length})
            </button>
            <button
              onClick={() => setViewMode('sheet')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                viewMode === 'sheet' ? 'bg-white dark:bg-[var(--bg-card)] text-blue-700 shadow-xs' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900:text-white dark:hover:text-white'
              }`}
            >
              Official Sheet Preview
            </button>
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Showing <b className="text-slate-900 dark:text-white">{selectedShipments.length}</b> included in current manifest
          </div>
        </div>

        {/* Candidate Shipments Selector Table */}
        {(viewMode === 'both' || viewMode === 'table') && (
          <div className="premium-bezel overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  onClick={handleToggleSelectAll}
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-blue-600"
                >
                  {selectedIds.size === shipments.length && shipments.length > 0 ? (
                    <CheckSquare size={16} className="text-blue-600" />
                  ) : (
                    <Square size={16} className="text-slate-400 dark:text-slate-500" />
                  )}
                  Select All ({shipments.length})
                </button>
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Tick/untick boxes to include or exclude parcels from this carrier handover.
              </span>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500 flex flex-col items-center justify-center gap-2">
                <RefreshCw size={20} className="animate-spin text-blue-600" />
                Loading dispatchable shipments...
              </div>
            ) : shipments.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500">
                No shipments found matching the selected carrier and date criteria.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 sticky top-0 z-10 border-b border-slate-200 dark:border-white/10">
                    <tr>
                      <th className="p-2.5 w-10 text-center"></th>
                      <th className="p-2.5 w-12 text-center">#</th>
                      <th className="p-2.5 min-w-[120px]">AWB / Booking No</th>
                      <th className="p-2.5 min-w-[140px]">Consignee</th>
                      <th className="p-2.5 min-w-[130px]">City &amp; Postal</th>
                      <th className="p-2.5 w-24 text-center">Destination</th>
                      <th className="p-2.5 min-w-[110px]">Service</th>
                      <th className="p-2.5 w-24 text-right">Actual Wt</th>
                      <th className="p-2.5 w-28 text-center">Dimensions</th>
                      <th className="p-2.5 w-24 text-right">Chg Wt (kg)</th>
                      <th className="p-2.5 w-24 text-right">Amount (₹)</th>
                      <th className="p-2.5 w-28 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/10">
                    {shipments.map((s, idx) => {
                      const isSelected = selectedIds.has(s.id);
                      return (
                        <tr
                          key={s.id}
                          onClick={() => handleToggleSelect(s.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-blue-50/50 hover:bg-blue-50' : 'hover:bg-slate-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <td className="p-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelect(s.id)}
                              className="rounded cursor-pointer accent-blue-600"
                            />
                          </td>
                          <td className="p-2.5 text-center text-slate-500 dark:text-slate-400 font-semibold">{idx + 1}</td>
                          <td className="p-2.5 font-mono font-bold text-blue-700">{s.awb}</td>
                          <td className="p-2.5 font-semibold text-slate-900 dark:text-white truncate max-w-[150px]">
                            {s.consignee}
                          </td>
                          <td className="p-2.5 text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                            {s.city} {s.postal_code ? `- ${s.postal_code}` : ''}
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="px-2 py-0.5 rounded font-bold text-[10px] bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 border border-indigo-200">
                              {s.destination}
                            </span>
                          </td>
                          <td className="p-2.5 font-medium text-slate-700 dark:text-slate-300">{s.service}</td>
                          <td className="p-2.5 text-right font-medium text-slate-800 dark:text-white">
                            {s.actual_weight.toFixed(3)}
                          </td>
                          <td className="p-2.5 text-center font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {s.length && s.width && s.height ? `[${s.length}x${s.width}x${s.height}]` : '—'}
                          </td>
                          <td className="p-2.5 text-right font-bold text-slate-900 dark:text-white">
                            {s.chargeable_weight.toFixed(3)}
                          </td>
                          <td className="p-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300">
                            ₹{(s.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-2.5 text-center">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                              {s.status}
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
              <tr className="border-b border-black bg-white font-bold text-center text-[10px]">
                <th className="border-r border-black p-1.5 w-[30px]">
                  Sr.<br />No.
                </th>
                <th className="border-r border-black p-1.5 w-[90px]">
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
                  Act. Weight &amp;<br />Dimentions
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
                  <td colSpan={10} className="p-6 text-center text-slate-400 italic">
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
              <tr className="font-black border-t-2 border-black">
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
              <span className="font-black text-[11px] uppercase tracking-wider">MENIFEST BY</span>
              <span className="text-[9px] text-slate-500 border-t border-dashed border-slate-300 pt-0.5">
                Signature / Stamp / Date
              </span>
            </div>
            <div className="p-2 flex flex-col justify-between h-20">
              <span className="font-black text-[11px] uppercase tracking-wider">CHECKED BY</span>
              <span className="text-[9px] text-slate-500 border-t border-dashed border-slate-300 pt-0.5">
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
