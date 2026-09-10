'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { adminApi, carrierApi, ShipmentAdminOut, CarrierEligibleOptionsResponse, CarrierQuoteOption } from '@/lib/api';
import { Search, Loader2, MapPin, ChevronDown, RefreshCw, Globe, ExternalLink, Download, CheckCircle, ArrowRight, ArrowUpDown, ArrowUp, ArrowDown, X, Filter } from 'lucide-react';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';

type SortKey = 'booking_number' | 'courier_name' | 'sender_city' | 'status' | 'payment_status';

export default function OpsConsoleSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [globalSearch, setGlobalSearch] = useState('');
  const [statusPill, setStatusPill] = useState<string>('all');
  const [colFilters, setColFilters] = useState({
    booking: '',
    carrier: '',
    route: '',
    status: '',
    handover: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>({ key: 'booking_number', dir: 'desc' });
  
  // Modals state
  const [awbModal, setAwbModal] = useState<number | null>(null);
  const [awbValue, setAwbValue] = useState('');
  const [eventModal, setEventModal] = useState<number | null>(null);
  const [eventStatus, setEventStatus] = useState('in_transit');
  const [eventLocation, setEventLocation] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Carrier Layer modal
  const [carrierModal, setCarrierModal] = useState<number | null>(null);
  const [carrierData, setCarrierData] = useState<CarrierEligibleOptionsResponse | null>(null);
  const [loadingCarrier, setLoadingCarrier] = useState(false);
  const [carrierActionLoading, setCarrierActionLoading] = useState(false);
  const [carrierActionMessage, setCarrierActionMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const fetchShipments = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getShipments(0, 500);
      setShipments(data || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setShipments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  const filtered = useMemo(() => {
    return shipments.filter(s => {
      // Global Search
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        const matchesGlobal =
          (s.booking_number && s.booking_number.toLowerCase().includes(q)) ||
          (s.awb_number && s.awb_number.toLowerCase().includes(q)) ||
          (s.carrier_awb && s.carrier_awb.toLowerCase().includes(q)) ||
          (s.courier_name && s.courier_name.toLowerCase().includes(q)) ||
          (s.sender_city && s.sender_city.toLowerCase().includes(q)) ||
          (s.receiver_city && s.receiver_city.toLowerCase().includes(q));
        if (!matchesGlobal) return false;
      }

      // Quick Status Pill
      if (statusPill !== 'all') {
        const st = s.status.toLowerCase();
        if (statusPill === 'in_transit' && !['in_transit', 'dispatched', 'out_for_delivery'].includes(st)) return false;
        if (statusPill === 'pending' && !['booked', 'pending', 'confirmed'].includes(st)) return false;
        if (statusPill === 'delivered' && st !== 'delivered') return false;
        if (statusPill === 'cancelled' && st !== 'cancelled') return false;
        if (statusPill === 'allocated' && !['vendor_allocated', 'awb_generated'].includes(st)) return false;
      }

      // Per Column Filters
      if (colFilters.booking) {
        const q = colFilters.booking.toLowerCase();
        const bMatch = (s.booking_number || '').toLowerCase().includes(q) || (s.awb_number || '').toLowerCase().includes(q);
        if (!bMatch) return false;
      }

      if (colFilters.carrier) {
        const q = colFilters.carrier.toLowerCase();
        const cMatch = (s.courier_name || '').toLowerCase().includes(q) || (s.carrier_awb || '').toLowerCase().includes(q);
        if (!cMatch) return false;
      }

      if (colFilters.route) {
        const q = colFilters.route.toLowerCase();
        const routeStr = `${s.sender_city || ''} -> ${s.receiver_city || s.receiver_country || ''}`.toLowerCase();
        if (!routeStr.includes(q)) return false;
      }

      if (colFilters.status && !(s.status || '').toLowerCase().includes(colFilters.status.toLowerCase())) return false;

      if (colFilters.handover) {
        const q = colFilters.handover.toLowerCase();
        const handoverStr = `${s.is_pickup_otp_verified ? 'verified' : 'otp pending'} ${s.payment_status || ''}`.toLowerCase();
        if (!handoverStr.includes(q)) return false;
      }

      return true;
    });
  }, [shipments, globalSearch, statusPill, colFilters]);

  const sorted = useMemo(() => {
    if (!sortConfig) return filtered;
    return [...filtered].sort((a, b) => {
      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (sortConfig.key === 'sender_city') {
        valA = `${a.sender_city} ${a.receiver_city}`;
        valB = `${b.sender_city} ${b.receiver_city}`;
      }

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      }

      const strA = String(valA || '').toLowerCase();
      const strB = String(valB || '').toLowerCase();
      return sortConfig.dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [filtered, sortConfig]);

  const handleSort = (key: SortKey) => {
    setSortConfig(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (globalSearch) cnt++;
    if (statusPill !== 'all') cnt++;
    if (colFilters.booking) cnt++;
    if (colFilters.carrier) cnt++;
    if (colFilters.route) cnt++;
    if (colFilters.status) cnt++;
    if (colFilters.handover) cnt++;
    return cnt;
  }, [globalSearch, statusPill, colFilters]);

  const clearAllFilters = () => {
    setGlobalSearch('');
    setStatusPill('all');
    setColFilters({ booking: '', carrier: '', route: '', status: '', handover: '' });
  };

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-dark,#1A4A22)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-dark,#1A4A22)] font-bold" />;
  };

  const handleSetAwb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awbModal || !awbValue.trim()) return;
    setSubmitting(true);
    try {
      await adminApi.setAWB(awbModal, { awb_number: awbValue });
      setAwbModal(null);
      setAwbValue('');
      fetchShipments();
    } catch (err: any) {
      setError(err?.message || 'Failed to set AWB');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventModal) return;
    setSubmitting(true);
    try {
      await adminApi.addTracking(eventModal, {
        status: eventStatus,
        location: eventLocation,
        description: eventDesc
      });
      setEventModal(null);
      setEventLocation('');
      setEventDesc('');
      fetchShipments();
    } catch (err: any) {
      setError(err?.message || 'Failed to add tracking event');
    } finally {
      setSubmitting(false);
    }
  };

  // Carrier Modal handlers
  const handleOpenCarrier = async (shipmentId: number) => {
    setCarrierModal(shipmentId);
    setLoadingCarrier(true);
    setCarrierActionMessage(null);
    try {
      const data = await carrierApi.getEligibleOptions(shipmentId);
      setCarrierData(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load carrier options');
      setCarrierModal(null);
    } finally {
      setLoadingCarrier(false);
    }
  };

  const handleAllocateCarrier = async (opt: CarrierQuoteOption) => {
    if (!carrierModal) return;
    setCarrierActionLoading(true);
    setCarrierActionMessage(null);
    try {
      await carrierApi.allocate(carrierModal, {
        carrier_code: opt.carrier_code,
        service_code: opt.service_code,
      });
      setCarrierActionMessage(`Successfully allocated to ${opt.carrier_name}`);
      const updated = await carrierApi.getEligibleOptions(carrierModal);
      setCarrierData(updated);
      fetchShipments();
    } catch (err: any) {
      alert(err.message || 'Allocation failed');
    } finally {
      setCarrierActionLoading(false);
    }
  };

  const handleCreateCarrierShipment = async () => {
    if (!carrierModal) return;
    setCarrierActionLoading(true);
    setCarrierActionMessage(null);
    try {
      const res = await carrierApi.createShipment(carrierModal);
      setCarrierActionMessage(`Carrier shipment created! AWB: ${res.carrier_awb}`);
      const updated = await carrierApi.getEligibleOptions(carrierModal);
      setCarrierData(updated);
      fetchShipments();
    } catch (err: any) {
      alert(err.message || 'Carrier shipment creation failed');
    } finally {
      setCarrierActionLoading(false);
    }
  };

  const handleSyncTracking = async () => {
    if (!carrierModal) return;
    setCarrierActionLoading(true);
    try {
      const res = await carrierApi.syncTracking(carrierModal);
      setCarrierActionMessage(`Tracking synced: ${res.new_events_added} new checkpoints ingested`);
      fetchShipments();
    } catch (err: any) {
      alert(err.message || 'Tracking sync failed');
    } finally {
      setCarrierActionLoading(false);
    }
  };

  // Batch polling state
  const [pollingBatch, setPollingBatch] = useState(false);
  const [batchResult, setBatchResult] = useState<string | null>(null);

  const handleRunAutoSyncCycle = async () => {
    setPollingBatch(true);
    setBatchResult(null);
    try {
      const res = await carrierApi.pollActiveBatch(50);
      setBatchResult(`Auto-Sync completed: ${res.total_polled} shipments checked (${res.success_count} healthy, ${res.new_events_total} new checkpoints ingested).`);
      fetchShipments();
    } catch (err: any) {
      alert(err.message || 'Auto-sync batch trigger failed');
    } finally {
      setPollingBatch(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'booked': return 'bg-[#F3E8FF] text-[#7E22CE]';
      case 'delivered': return 'bg-[#DCFCE7] text-[#166534]';
      case 'confirmed': return 'bg-[#E0F2FE] text-[#0369A1]';
      case 'picked_up': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'received_hub': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'weight_verified': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'vendor_allocated': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'dispatched': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'in_transit': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'pending': return 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]';
      case 'cancelled': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  return (
    <div className="max-w-[1400px] mx-auto space-y-6">
      <PageIntro
        icon={Globe}
        title="Operations & Linehaul"
        description="Sync carrier tracking, assign master AWBs, and push manual status milestones to keep shipments moving through the carrier network."
        stat={`${sorted.length} shipments`}
        actions={
          <div className="flex items-center gap-3">
            <button
              onClick={handleRunAutoSyncCycle}
              disabled={pollingBatch}
              className="px-4 py-2 bg-gradient-to-r from-[var(--brand-primary,#2C6E35)] to-[var(--brand-dark,#1A4A22)] hover:from-[var(--brand-primary,#2C6E35)] hover:to-[var(--brand-dark,#1A4A22)] text-white rounded-xl shadow-sm text-xs font-bold transition-all flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw size={14} className={pollingBatch ? 'animate-spin' : ''} />
              <span>{pollingBatch ? 'Syncing...' : 'Trigger Auto-Sync Batch'}</span>
            </button>
            <button onClick={fetchShipments} className="btn-outline">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        }
      />

      {batchResult && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold rounded-2xl flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle size={16} className="text-emerald-600" />
            <span>{batchResult}</span>
          </div>
          <button onClick={() => setBatchResult(null)} className="text-emerald-700 hover:text-emerald-900 font-bold">✕</button>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-[0_2px_12px_-4px_rgba(0,0,0,0.05)] border border-gray-100 overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 border-b border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input 
              type="text" 
              placeholder="Search booking / Master AWB / Carrier..." 
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-xl text-sm font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] focus:border-[var(--brand-tint-border,#C6E6C9)] transition-all placeholder:text-gray-400 placeholder:font-medium"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'All' },
              { id: 'in_transit', label: 'In Transit' },
              { id: 'pending', label: 'Pending' },
              { id: 'allocated', label: 'Allocated' },
              { id: 'delivered', label: 'Delivered' },
              { id: 'cancelled', label: 'Cancelled' },
            ].map(p => (
              <button
                key={p.id}
                onClick={() => setStatusPill(p.id)}
                className={`filter-pill ${statusPill === p.id ? 'filter-pill--active' : ''}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="px-5 py-2.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-gray-500 flex items-center gap-1">
                <Filter size={12} /> Active Filters ({activeFilterCount}):
              </span>
              {globalSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Search: "{globalSearch}"
                  <button onClick={() => setGlobalSearch('')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {statusPill !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Status: {statusPill}
                  <button onClick={() => setStatusPill('all')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.booking && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Booking: "{colFilters.booking}"
                  <button onClick={() => setColFilters(f => ({ ...f, booking: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.carrier && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Carrier: "{colFilters.carrier}"
                  <button onClick={() => setColFilters(f => ({ ...f, carrier: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.route && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Route: "{colFilters.route}"
                  <button onClick={() => setColFilters(f => ({ ...f, route: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.status && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Status Col: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.handover && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Handover: "{colFilters.handover}"
                  <button onClick={() => setColFilters(f => ({ ...f, handover: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
            </div>
            <button onClick={clearAllFilters} className="text-[var(--brand-dark,#1A4A22)] hover:underline font-bold text-xs">
              Clear All
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 m-4 bg-red-50 border border-red-200 text-red-700 rounded-lg flex items-center justify-between">
            <span className="text-sm">{error}</span>
            <button onClick={fetchShipments} className="px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs font-bold">
              Retry
            </button>
          </div>
        )}

        {loading && shipments.length === 0 ? (
          <div className="p-12 flex justify-center text-gray-400"><Loader2 className="animate-spin w-8 h-8" /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-white border-b border-gray-100">
                <tr>
                  <th onClick={() => handleSort('booking_number')} className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Booking / Master AWB</span>
                      {renderSortIcon('booking_number')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('courier_name')} className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Carrier & Tracking</span>
                      {renderSortIcon('courier_name')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('sender_city')} className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Route</span>
                      {renderSortIcon('sender_city')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('status')} className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {renderSortIcon('status')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('payment_status')} className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Handover & Cash</span>
                      {renderSortIcon('payment_status')}
                    </div>
                  </th>
                  <th className="px-6 py-4 text-[11px] font-bold text-[#565C56] uppercase tracking-wider">Actions</th>
                </tr>
                {/* Column filter row */}
                <tr className="bg-gray-50/70 border-t border-b border-gray-200">
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter booking..." 
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter carrier..." 
                      value={colFilters.carrier}
                      onChange={e => setColFilters(f => ({ ...f, carrier: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter route..." 
                      value={colFilters.route}
                      onChange={e => setColFilters(f => ({ ...f, route: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter status..." 
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter handover..." 
                      value={colFilters.handover}
                      onChange={e => setColFilters(f => ({ ...f, handover: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="px-4 py-1.5"></td>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {sorted.map(s => (
                  <tr key={s.id} className="hover:bg-gray-50/50 transition-colors">
                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-[#2C6E35]">{s.booking_number || '—'}</span>
                        <span className="text-xs text-gray-500 font-mono">Master: {s.awb_number || 'Not generated'}</span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-gray-900">{s.courier_name || 'Carrier Pending'}</span>
                        <span className="text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded w-max mt-0.5">
                          {s.carrier_awb ? `Tracking: ${s.carrier_awb}` : 'Unallocated'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#565C56]">
                        <MapPin size={14} className="text-gray-400 shrink-0" />
                        <span className="truncate max-w-[120px]">{s.sender_city}</span>
                        <span className="text-gray-300 mx-1">→</span>
                        <span className="truncate max-w-[120px]">{s.receiver_city || s.receiver_country}</span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <span className={`inline-flex px-3 py-1 text-[11px] font-bold rounded-full capitalize tracking-wide ${getStatusColor(s.status)}`}>
                        {s.status ? s.status.replace('_', ' ') : 'Unknown'}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex flex-col gap-1">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md w-max border ${
                          s.is_pickup_otp_verified
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-gray-100 text-gray-600 border-gray-200'
                        }`}>
                          {s.is_pickup_otp_verified ? '✓ Handover Verified' : 'OTP Pending'}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-md w-max border ${
                          s.payment_status === 'paid' || s.payment_status === 'cash_collected'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] border-[var(--brand-tint-border,#C6E6C9)]'
                        }`}>
                          {s.payment_status === 'cash_collected' ? 'Cash Collected' : s.payment_status === 'paid' ? 'Paid Online' : 'Payment Pending'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => handleOpenCarrier(s.id)}
                          className="px-3 py-1.5 text-xs font-bold bg-[#111827] hover:bg-black text-white rounded-lg transition-colors shadow-sm flex items-center gap-1.5"
                        >
                          <Globe size={13} className="text-emerald-300" />
                          <span>Carrier Layer</span>
                        </button>
                        <button onClick={() => setAwbModal(s.id)} className="px-2.5 py-1.5 text-xs font-bold border border-[#C6E6C9] text-[#2C6E35] rounded-lg hover:bg-[var(--brand-light,#EAF5EB)] transition-colors shadow-sm">
                          AWB
                        </button>
                        <button onClick={() => setEventModal(s.id)} className="px-2.5 py-1.5 text-xs font-bold border border-[#BBF7D0] text-[#16A34A] rounded-lg hover:bg-green-50 transition-colors shadow-sm">
                          Event
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-gray-500 font-medium">No operational records match selected filters</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {!loading && sorted.length > 0 && (
          <div className="px-6 py-3 bg-gray-50 border-t border-gray-100 flex justify-between items-center text-xs font-semibold text-gray-500">
            <span>Showing {sorted.length} of {shipments.length} operational records</span>
          </div>
        )}
      </div>

      {/* UNIVERSAL CARRIER LAYER MODAL (POST-PICKUP) */}
      {carrierModal && (
        <PortalModal onClose={() => setCarrierModal(null)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl p-6 max-h-[90vh] overflow-y-auto transform transition-all border border-gray-100">
            <div className="flex items-center justify-between border-b border-gray-100 pb-4 mb-6">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-[var(--brand-primary,#2C6E35)]/10 text-[var(--brand-dark,#1A4A22)] rounded-2xl">
                  <Globe size={22} />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Universal Carrier Integration</h3>
                  <p className="text-xs text-gray-500 font-medium">Post-Pickup Carrier Allocation & Linehaul Dispatch</p>
                </div>
              </div>
              <button 
                onClick={() => setCarrierModal(null)}
                className="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-xl transition-colors font-bold"
              >
                ✕
              </button>
            </div>

            {loadingCarrier ? (
              <div className="p-12 flex flex-col items-center justify-center text-gray-400 gap-3">
                <Loader2 className="animate-spin w-8 h-8 text-[var(--brand-dark,#1A4A22)]" />
                <span className="text-sm font-semibold">Querying Universal Carrier Registry & Live Tariffs...</span>
              </div>
            ) : carrierData ? (
              <div className="space-y-6">
                {/* Active Allocation & Carrier AWB Status */}
                <div className="bg-gray-50 rounded-2xl p-4 border border-gray-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Current Carrier Status</span>
                      <h4 className="text-base font-bold text-gray-900">
                        {carrierData.selected_carrier || 'No Carrier Selected'}
                      </h4>
                    </div>
                    <span className="px-3 py-1 bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)] text-xs font-bold rounded-full capitalize">
                      Stage: {carrierData.current_status.replace('_', ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-200 text-xs">
                    <div>
                      <span className="text-gray-500 block">UniEx Master AWB:</span>
                      <span className="font-mono font-bold text-gray-900">{carrierData.master_awb || 'ICMS Booking Internal'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Carrier Tracking AWB:</span>
                      <span className="font-mono font-bold text-emerald-600">
                        {carrierData.carrier_awb || 'Pending Linehaul Dispatch'}
                      </span>
                    </div>
                  </div>

                  {/* Actions for current carrier */}
                  {carrierData.carrier_shipment && (
                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={handleSyncTracking}
                        disabled={carrierActionLoading}
                        className="px-3 py-2 bg-white border border-gray-200 hover:bg-gray-50 text-gray-700 text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5"
                      >
                        <RefreshCw size={13} className={carrierActionLoading ? 'animate-spin' : ''} />
                        <span>Sync Live Tracking</span>
                      </button>
                      <a
                        href={`/api/carriers/shipments/${carrierModal}/label?format=pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-1.5 shadow-sm"
                      >
                        <Download size={13} />
                        <span>Download Carrier Label</span>
                      </a>
                    </div>
                  )}

                  {!carrierData.carrier_shipment && (
                    <div className="pt-2">
                      <button
                        onClick={handleCreateCarrierShipment}
                        disabled={carrierActionLoading}
                        className="w-full py-2.5 bg-[var(--brand-primary,#2C6E35)] hover:bg-[var(--brand-primary,#2C6E35)] text-white text-xs font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
                      >
                        {carrierActionLoading ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle size={16} />}
                        <span>Book Consignment with Carrier & Generate Label</span>
                      </button>
                    </div>
                  )}
                </div>

                {carrierActionMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center gap-2">
                    <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                    <span>{carrierActionMessage}</span>
                  </div>
                )}

                {/* Eligible Carrier Tariffs & Capability Comparison */}
                <div className="space-y-3">
                  <h4 className="text-xs font-black text-gray-700 uppercase tracking-wider">
                    Eligible Carrier Tariffs & Dynamic Capability Registry
                  </h4>
                  <div className="space-y-2.5">
                    {carrierData.options.map((opt) => (
                      <div 
                        key={opt.carrier_code + opt.service_code}
                        className="p-4 bg-white border border-gray-200 hover:border-[var(--brand-tint-border,#C6E6C9)] rounded-2xl transition-all flex items-center justify-between gap-4 shadow-sm"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-gray-900">{opt.carrier_name}</span>
                            <span className={`px-2 py-0.5 text-[9px] font-black rounded uppercase tracking-wider ${
                              opt.source === 'LIVE_API' 
                                ? 'bg-emerald-100 text-emerald-800' 
                                : 'bg-[var(--brand-light,#EAF5EB)] text-[var(--brand-dark,#1A4A22)]'
                            }`}>
                              {opt.source === 'LIVE_API' ? 'Carrier API Connected' : 'Rate Card Available'}
                            </span>
                            {opt.capabilities?.tracking && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold bg-gray-100 text-gray-700 rounded">
                                Auto-Tracking: Ready
                              </span>
                            )}
                            {opt.capabilities?.generate_label && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold bg-gray-100 text-gray-700 rounded">
                                Label: Ready
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500">{opt.service_name} • {opt.estimated_days}</p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <span className="text-base font-black text-gray-900">₹{opt.total_rate.toFixed(2)}</span>
                            <span className="text-[10px] text-gray-500 block">incl. fuel & GST</span>
                          </div>
                          <button
                            onClick={() => handleAllocateCarrier(opt)}
                            disabled={carrierActionLoading}
                            className="px-3 py-2 bg-gray-900 hover:bg-black text-white text-xs font-bold rounded-xl transition-colors"
                          >
                            Allocate
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="mt-8 pt-4 border-t border-gray-100 flex justify-end">
              <button 
                onClick={() => setCarrierModal(null)}
                className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </PortalModal>
      )}

      {/* Set AWB Modal */}
      {awbModal && (
        <PortalModal onClose={() => setAwbModal(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 transform transition-all">
            <h3 className="text-xl font-bold text-gray-900 mb-6">Update UniEx Master AWB</h3>
            <form onSubmit={handleSetAwb}>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Master AWB Number</label>
                  <input 
                    type="text" 
                    required 
                    value={awbValue} 
                    onChange={e => setAwbValue(e.target.value)} 
                    placeholder="e.g. UX12345678" 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] focus:border-[var(--brand-tint-border,#C6E6C9)] outline-none transition-all font-semibold" 
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-8">
                <button type="button" onClick={() => setAwbModal(null)} className="px-5 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl font-bold transition-colors">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 bg-[#2C6E35] hover:bg-[var(--brand-primary,#2C6E35)] text-white rounded-xl font-bold disabled:opacity-50 transition-colors shadow-sm">
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : 'Save Master AWB'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}

      {/* Add Event Modal */}
      {eventModal && (
        <PortalModal onClose={() => setEventModal(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 transform transition-all">
            <h3 className="text-xl font-bold text-gray-900 mb-6">Add Tracking Event</h3>
            <form onSubmit={handleAddEvent}>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Status</label>
                  <select 
                    value={eventStatus} 
                    onChange={e => setEventStatus(e.target.value)} 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] focus:border-[var(--brand-tint-border,#C6E6C9)] outline-none transition-all font-semibold bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="booked">Booked</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="picked_up">Picked Up</option>
                    <option value="received_hub">Received Hub</option>
                    <option value="weight_verified">Weight Verified</option>
                    <option value="vendor_allocated">Vendor Allocated</option>
                    <option value="dispatched">Dispatched</option>
                    <option value="in_transit">In Transit</option>
                    <option value="out_for_delivery">Out For Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Location</label>
                  <input 
                    type="text" 
                    value={eventLocation} 
                    onChange={e => setEventLocation(e.target.value)} 
                    placeholder="e.g. Dubai Hub" 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none transition-all font-semibold" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Description</label>
                  <textarea 
                    value={eventDesc} 
                    onChange={e => setEventDesc(e.target.value)} 
                    placeholder="Add details about this event..." 
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none transition-all font-medium resize-none" 
                    rows={3}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-8">
                <button type="button" onClick={() => setEventModal(null)} className="px-5 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl font-bold transition-colors">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2.5 bg-[#16A34A] hover:bg-green-700 text-white rounded-xl font-bold disabled:opacity-50 transition-colors shadow-sm">
                  {submitting ? <Loader2 size={18} className="animate-spin" /> : 'Save Event'}
                </button>
              </div>
            </form>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
