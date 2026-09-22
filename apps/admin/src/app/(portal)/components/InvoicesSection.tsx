'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { 
  adminApi, 
  ShipmentAdminOut, 
  documentsApi, 
  adminInvoiceApi, 
  AdminInvoice 
} from '@/lib/api';
import { 
  Search, 
  Loader2, 
  Download, 
  FileText, 
  RefreshCw, 
  ArrowUpDown, 
  ArrowUp, 
  ArrowDown, 
  X, 
  Filter, 
  Printer, 
  Edit3, 
  CheckCircle2, 
  Clock, 
  Receipt,
  FileSpreadsheet,
  AlertCircle
} from 'lucide-react';
import PageIntro from './PageIntro';

const STATUS_COLORS: Record<string, string> = {
  delivered:       'badge-green',
  pickup_assigned: 'badge-blue',
  dispatched:      'badge-blue',
  in_transit:      'badge-purple',
  out_for_delivery:'badge-amber',
  awb_generated:   'badge-gray',
  booked:          'badge-gray',
  received_hub:    'badge-gray',
  ndr:             'badge-amber',
  cancelled:       'badge-red',
};

type ActiveTab = 'proforma' | 'commercial';
type SortKey = 'booking_number' | 'sender_name' | 'total_price' | 'status' | 'invoice_status';

export default function InvoicesSection() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('proforma');
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [invoicesMap, setInvoicesMap] = useState<Record<number, AdminInvoice>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  
  // Status filter pill
  const [statusPill, setStatusPill] = useState<string>('all');
  const [colFilters, setColFilters] = useState({
    booking: '',
    customer: '',
    amount: '',
    status: '',
    invoiceStatus: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>({ key: 'booking_number', dir: 'desc' });

  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [shipmentsData, invoicesList] = await Promise.all([
        adminApi.getShipments(0, 500),
        adminInvoiceApi.list({ limit: 500 }).catch(() => [] as AdminInvoice[]),
      ]);
      setShipments(shipmentsData || []);

      const map: Record<number, AdminInvoice> = {};
      (invoicesList || []).forEach(inv => {
        map[inv.shipment_id] = inv;
      });
      setInvoicesMap(map);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to server. Please check your network connection or try again.');
      setShipments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Reset filter when switching tabs
  const handleTabChange = (tab: ActiveTab) => {
    setActiveTab(tab);
    setStatusPill('all');
    setColFilters({ booking: '', customer: '', amount: '', status: '', invoiceStatus: '' });
  };

  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadingProformaId, setDownloadingProformaId] = useState<number | null>(null);

  const handleDownloadCommercial = async (shipmentId: number, bookingNumber: string) => {
    try {
      setDownloadingId(shipmentId);
      await documentsApi.downloadInvoice(shipmentId, bookingNumber);
    } catch (err: any) {
      setError(err.message || 'Failed to download commercial invoice');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadProforma = async (shipmentId: number, bookingNumber: string) => {
    const inv = invoicesMap[shipmentId];
    if (!inv || inv.status !== 'confirmed') {
      setError('Performa Invoice must be reviewed and confirmed by an admin before downloading.');
      return;
    }
    try {
      setDownloadingProformaId(shipmentId);
      await adminInvoiceApi.downloadPdf(shipmentId, `Proforma_Invoice_${bookingNumber}.pdf`);
    } catch (err: any) {
      setError(err.message || 'Failed to download proforma invoice');
    } finally {
      setDownloadingProformaId(null);
    }
  };

  const handleSort = (key: SortKey) => {
    setSortConfig(current => {
      if (!current || current.key !== key) return { key, dir: 'asc' };
      if (current.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });
  };

  // Counts for tab badges
  const draftCount = useMemo(() => {
    return shipments.filter(s => (invoicesMap[s.id]?.status || 'draft') === 'draft').length;
  }, [shipments, invoicesMap]);

  const confirmedCount = useMemo(() => {
    return shipments.filter(s => invoicesMap[s.id]?.status === 'confirmed').length;
  }, [shipments, invoicesMap]);

  // Filtering based on active tab
  const filteredShipments = useMemo(() => {
    return shipments.filter(s => {
      const inv = invoicesMap[s.id];
      const invStatus = inv?.status || 'draft';

      // Global search
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        const matchesGlobal =
          s.booking_number.toLowerCase().includes(q) ||
          (s.sender_name && s.sender_name.toLowerCase().includes(q)) ||
          (s.user_email && s.user_email.toLowerCase().includes(q)) ||
          (s.status && s.status.toLowerCase().includes(q)) ||
          invStatus.includes(q);
        if (!matchesGlobal) return false;
      }

      // Status Pill for Proforma tab
      if (activeTab === 'proforma') {
        if (statusPill === 'draft' && invStatus !== 'draft') return false;
        if (statusPill === 'confirmed' && invStatus !== 'confirmed') return false;
        if (statusPill === 'delivered' && s.status.toLowerCase() !== 'delivered') return false;
      }

      // Status Pill for Commercial tab
      if (activeTab === 'commercial') {
        if (statusPill === 'delivered' && s.status.toLowerCase() !== 'delivered') return false;
        if (statusPill === 'in_transit' && !['in_transit', 'dispatched', 'out_for_delivery'].includes(s.status.toLowerCase())) return false;
        if (statusPill === 'booked' && !['booked', 'awb_generated', 'received_hub', 'pickup_assigned'].includes(s.status.toLowerCase())) return false;
        if (statusPill === 'cancelled' && s.status.toLowerCase() !== 'cancelled') return false;
      }

      // Per Column Filters
      if (colFilters.booking && !s.booking_number.toLowerCase().includes(colFilters.booking.toLowerCase())) return false;
      if (colFilters.customer) {
        const cQ = colFilters.customer.toLowerCase();
        const customerMatch = (s.sender_name && s.sender_name.toLowerCase().includes(cQ)) || (s.user_email && s.user_email.toLowerCase().includes(cQ));
        if (!customerMatch) return false;
      }
      if (colFilters.amount) {
        const amt = activeTab === 'proforma' ? (inv?.grand_total ?? s.total_price ?? 0) : (s.total_price || 0);
        const amtStr = amt.toString();
        if (!amtStr.includes(colFilters.amount)) return false;
      }
      if (colFilters.status && !s.status.toLowerCase().includes(colFilters.status.toLowerCase())) return false;
      if (colFilters.invoiceStatus && !invStatus.toLowerCase().includes(colFilters.invoiceStatus.toLowerCase())) return false;

      return true;
    });
  }, [shipments, invoicesMap, globalSearch, statusPill, colFilters, activeTab]);

  // Sorting
  const sortedShipments = useMemo(() => {
    if (!sortConfig) return filteredShipments;
    return [...filteredShipments].sort((a, b) => {
      if (sortConfig.key === 'invoice_status') {
        const statusA = invoicesMap[a.id]?.status || 'draft';
        const statusB = invoicesMap[b.id]?.status || 'draft';
        return sortConfig.dir === 'asc' ? statusA.localeCompare(statusB) : statusB.localeCompare(statusA);
      }

      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (sortConfig.key === 'total_price') {
        valA = activeTab === 'proforma' ? (invoicesMap[a.id]?.grand_total ?? a.total_price ?? 0) : (a.total_price || 0);
        valB = activeTab === 'proforma' ? (invoicesMap[b.id]?.grand_total ?? b.total_price ?? 0) : (b.total_price || 0);
      } else if (sortConfig.key === 'sender_name') {
        valA = a.sender_name || '';
        valB = b.sender_name || '';
      }

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
      }

      const strA = String(valA || '').toLowerCase();
      const strB = String(valB || '').toLowerCase();
      return sortConfig.dir === 'asc' ? strA.localeCompare(strB) : strB.localeCompare(strA);
    });
  }, [filteredShipments, invoicesMap, sortConfig]);

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (globalSearch) cnt++;
    if (statusPill !== 'all') cnt++;
    if (colFilters.booking) cnt++;
    if (colFilters.customer) cnt++;
    if (colFilters.amount) cnt++;
    if (colFilters.status) cnt++;
    if (colFilters.invoiceStatus) cnt++;
    return cnt;
  }, [globalSearch, statusPill, colFilters]);

  const clearAllFilters = () => {
    setGlobalSearch('');
    setStatusPill('all');
    setColFilters({ booking: '', customer: '', amount: '', status: '', invoiceStatus: '' });
  };

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-hover)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-hover)] font-bold" />;
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <PageIntro
        icon={FileText}
        title="Invoices Management"
        description="Separate dedicated workflows for Customs Performa Invoices and Customer Billing Commercial Invoices"
        stat={!loading ? `${shipments.length} total shipments` : undefined}
        actions={
          <button onClick={fetchData} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {/* Primary Top Tab Switcher */}
      <div className="flex border-b border-gray-200 bg-white rounded-xl p-1.5 shadow-xs gap-2">
        <button
          onClick={() => handleTabChange('proforma')}
          className={`flex-1 flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg font-semibold text-xs transition-all ${
            activeTab === 'proforma'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
          }`}
        >
          <FileSpreadsheet size={16} className={activeTab === 'proforma' ? 'text-amber-400' : 'text-gray-400'} />
          <span>Performa Invoices (Customs Declarations)</span>
          {draftCount > 0 ? (
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
              activeTab === 'proforma' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' : 'bg-amber-100 text-amber-800'
            }`}>
              {draftCount} Needs Review
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-100 text-emerald-800 font-bold">
              {confirmedCount} Confirmed
            </span>
          )}
        </button>

        <button
          onClick={() => handleTabChange('commercial')}
          className={`flex-1 flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-lg font-semibold text-xs transition-all ${
            activeTab === 'commercial'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
          }`}
        >
          <Receipt size={16} className={activeTab === 'commercial' ? 'text-blue-400' : 'text-gray-400'} />
          <span>Commercial Invoices (Customer Billing)</span>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
            activeTab === 'commercial' ? 'bg-blue-500/20 text-blue-300' : 'bg-gray-100 text-gray-700'
          }`}>
            {shipments.length}
          </span>
        </button>
      </div>

      {/* Table Card */}
      <div className="table-card">
        {/* Toolbar */}
        <div className="table-card__toolbar flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
            <input 
              type="text" 
              placeholder={activeTab === 'proforma' ? "Search booking #, customer, or performa status..." : "Search booking # or customer email..."} 
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-slate-400"
            />
          </div>

          {/* Filter Pills tailored to tab */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {activeTab === 'proforma' ? (
              [
                { id: 'all', label: 'All Performa' },
                { id: 'draft', label: 'Needs Review (Draft)' },
                { id: 'confirmed', label: 'Confirmed' },
                { id: 'delivered', label: 'Delivered' },
              ].map(p => (
                <button
                  key={p.id}
                  onClick={() => setStatusPill(p.id)}
                  className={`filter-pill ${statusPill === p.id ? 'filter-pill--active' : ''}`}
                >
                  {p.label}
                </button>
              ))
            ) : (
              [
                { id: 'all', label: 'All Billing Invoices' },
                { id: 'delivered', label: 'Delivered' },
                { id: 'in_transit', label: 'In Transit' },
                { id: 'booked', label: 'Booked' },
                { id: 'cancelled', label: 'Cancelled' },
              ].map(p => (
                <button
                  key={p.id}
                  onClick={() => setStatusPill(p.id)}
                  className={`filter-pill ${statusPill === p.id ? 'filter-pill--active' : ''}`}
                >
                  {p.label}
                </button>
              ))
            )}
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
                  Filter: {statusPill}
                  <button onClick={() => setStatusPill('all')} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.booking && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Booking: "{colFilters.booking}"
                  <button onClick={() => setColFilters(f => ({ ...f, booking: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.customer && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Customer: "{colFilters.customer}"
                  <button onClick={() => setColFilters(f => ({ ...f, customer: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.amount && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Amount: "{colFilters.amount}"
                  <button onClick={() => setColFilters(f => ({ ...f, amount: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.status && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Status: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.invoiceStatus && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-200 rounded-full font-medium text-gray-700">
                  Performa: "{colFilters.invoiceStatus}"
                  <button onClick={() => setColFilters(f => ({ ...f, invoiceStatus: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
            </div>
            <button onClick={clearAllFilters} className="text-[var(--brand-hover)] hover:underline font-bold text-xs">
              Clear All
            </button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="m-3 p-3 alert alert-error flex items-center justify-between">
            <span className="text-sm">{error}</span>
            <button onClick={fetchData} className="btn-danger text-xs py-1 px-3">Retry</button>
          </div>
        )}

        {/* Table Content */}
        {loading ? (
          <div className="p-10 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={22} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th onClick={() => handleSort('booking_number')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Booking #</span>
                      {renderSortIcon('booking_number')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('sender_name')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Customer</span>
                      {renderSortIcon('sender_name')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('total_price')} className="cursor-pointer group select-none text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>{activeTab === 'proforma' ? 'Customer Product Value' : 'Bill Amount'}</span>
                      {renderSortIcon('total_price')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('status')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Shipment Status</span>
                      {renderSortIcon('status')}
                    </div>
                  </th>
                  {activeTab === 'proforma' ? (
                    <th onClick={() => handleSort('invoice_status')} className="cursor-pointer group select-none">
                      <div className="flex items-center gap-1.5">
                        <span>Performa Status</span>
                        {renderSortIcon('invoice_status')}
                      </div>
                    </th>
                  ) : null}
                  <th className="text-right">
                    {activeTab === 'proforma' ? 'Customs Actions' : 'Billing Invoice'}
                  </th>
                </tr>

                {/* Per Column Search Row */}
                <tr className="bg-gray-50/70 border-t border-b border-gray-200">
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter booking..." 
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter customer..." 
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none"
                    />
                  </td>
                  <td className="p-1.5 text-right">
                    <input 
                      type="text" 
                      placeholder="Filter amount..." 
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter shipment status..." 
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none"
                    />
                  </td>
                  {activeTab === 'proforma' && (
                    <td className="p-1.5">
                      <input 
                        type="text" 
                        placeholder="Filter performa (draft/confirmed)..." 
                        value={colFilters.invoiceStatus}
                        onChange={e => setColFilters(f => ({ ...f, invoiceStatus: e.target.value }))}
                        className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none"
                      />
                    </td>
                  )}
                  <td className="p-1.5"></td>
                </tr>
              </thead>

              <tbody>
                {sortedShipments.map(s => {
                  const statusKey = s.status.toLowerCase().replace(/ /g, '_');
                  const badgeCls = STATUS_COLORS[statusKey] || 'badge-gray';
                  const inv = invoicesMap[s.id];
                  const isConfirmed = inv?.status === 'confirmed';

                  if (activeTab === 'proforma') {
                    return (
                      <tr key={s.id}>
                        <td className="cell-mono whitespace-nowrap">
                          <span className="font-bold text-gray-900">{s.booking_number}</span>
                        </td>
                        <td>
                          <div className="font-semibold text-gray-900 text-sm">{s.sender_name}</div>
                          <div className="cell-sub">{s.user_email || 'Guest'}</div>
                        </td>
                        <td className="cell-num pr-4 font-bold">{fmtCurr(inv?.grand_total ?? s.total_price ?? 0)}</td>
                        <td>
                          <span className={`badge ${badgeCls}`}>
                            {s.status.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td>
                          {isConfirmed ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 size={12} className="text-emerald-600" />
                              Confirmed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                              <Clock size={12} className="text-amber-600" />
                              Draft — Needs Review
                            </span>
                          )}
                        </td>
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            {/* In-Place Performa Editor Link */}
                            <Link 
                              href={`/invoices/${s.id}`}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                                isConfirmed 
                                  ? 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200' 
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300 shadow-sm'
                              }`}
                              title={isConfirmed ? 'View / Reopen Performa Invoice' : 'Edit & Confirm Performa Invoice'}
                            >
                              <Edit3 size={13} className={isConfirmed ? 'text-slate-500' : 'text-amber-700'} />
                              <span>{isConfirmed ? 'Edit' : 'Review & Confirm'}</span>
                            </Link>

                            {/* Performa Invoice PDF (Gated) */}
                            <button 
                              onClick={() => handleDownloadProforma(s.id, s.booking_number)}
                              disabled={!isConfirmed || downloadingProformaId === s.id}
                              className={`icon-btn ${
                                !isConfirmed 
                                  ? 'opacity-40 cursor-not-allowed bg-gray-100 text-gray-400 border border-gray-200' 
                                  : 'hover:bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                              title={isConfirmed ? 'Download Confirmed Performa Invoice PDF' : 'Confirm invoice to enable download'}
                            >
                              {downloadingProformaId === s.id ? (
                                <Loader2 size={14} className="animate-spin text-emerald-600" />
                              ) : (
                                <Printer size={14} />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  // Commercial Invoices Tab
                  return (
                    <tr key={s.id}>
                      <td className="cell-mono whitespace-nowrap">
                        <span className="font-bold text-gray-900">{s.booking_number}</span>
                      </td>
                      <td>
                        <div className="font-semibold text-gray-900 text-sm">{s.sender_name}</div>
                        <div className="cell-sub">{s.user_email || 'Guest'}</div>
                      </td>
                      <td className="cell-num pr-4 font-bold">{fmtCurr(s.total_price || 0)}</td>
                      <td>
                        <span className={`badge ${badgeCls}`}>
                          {s.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button 
                            onClick={() => handleDownloadCommercial(s.id, s.booking_number)}
                            disabled={downloadingId === s.id}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 flex items-center gap-1.5 transition-colors"
                            title="Download Customer Billing Invoice PDF"
                          >
                            {downloadingId === s.id ? (
                              <Loader2 size={14} className="animate-spin text-blue-600" />
                            ) : (
                              <Download size={14} />
                            )}
                            <span>Download Invoice</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {sortedShipments.length === 0 && (
                  <tr>
                    <td colSpan={activeTab === 'proforma' ? 6 : 5} className="px-6 py-10 text-center text-gray-400 font-medium">
                      No invoices match the selected criteria
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && sortedShipments.length > 0 && (
          <div className="table-card__footer">
            <span>Showing {sortedShipments.length} of {shipments.length} records in {activeTab === 'proforma' ? 'Performa' : 'Commercial'} Invoices</span>
            <span className="text-xs font-semibold text-gray-600">
              Total Amount: {fmtCurr(sortedShipments.reduce((a, s) => a + (s.total_price || 0), 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
