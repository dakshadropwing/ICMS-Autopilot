'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { adminApi, ShipmentAdminOut, documentsApi } from '@/lib/api';
import { Search, Loader2, Download, FileText, RefreshCw, ArrowUpDown, ArrowUp, ArrowDown, X, Filter, Printer } from 'lucide-react';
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

type SortKey = 'booking_number' | 'sender_name' | 'total_price' | 'status';

export default function InvoicesSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [statusPill, setStatusPill] = useState<string>('all');
  const [colFilters, setColFilters] = useState({
    booking: '',
    customer: '',
    amount: '',
    status: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>({ key: 'booking_number', dir: 'desc' });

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

  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [downloadingProformaId, setDownloadingProformaId] = useState<number | null>(null);

  const handleDownload = async (shipmentId: number, bookingNumber: string) => {
    try {
      setDownloadingId(shipmentId);
      await documentsApi.downloadInvoice(shipmentId, bookingNumber);
    } catch (err: any) {
      setError(err.message || 'Failed to download invoice');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadProforma = async (shipmentId: number, bookingNumber: string) => {
    try {
      setDownloadingProformaId(shipmentId);
      await documentsApi.downloadProformaInvoice(shipmentId, bookingNumber);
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

  // Multi-tier filtering: Global + Status Pill + Per Column
  const filteredShipments = useMemo(() => {
    return shipments.filter(s => {
      // Global search
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        const matchesGlobal =
          s.booking_number.toLowerCase().includes(q) ||
          (s.sender_name && s.sender_name.toLowerCase().includes(q)) ||
          (s.user_email && s.user_email.toLowerCase().includes(q)) ||
          (s.status && s.status.toLowerCase().includes(q));
        if (!matchesGlobal) return false;
      }

      // Status Pill
      if (statusPill !== 'all') {
        const sKey = s.status.toLowerCase();
        if (statusPill === 'delivered' && sKey !== 'delivered') return false;
        if (statusPill === 'in_transit' && !['in_transit', 'dispatched', 'out_for_delivery'].includes(sKey)) return false;
        if (statusPill === 'booked' && !['booked', 'awb_generated', 'received_hub', 'pickup_assigned'].includes(sKey)) return false;
        if (statusPill === 'cancelled' && sKey !== 'cancelled') return false;
      }

      // Per Column Filters
      if (colFilters.booking && !s.booking_number.toLowerCase().includes(colFilters.booking.toLowerCase())) return false;
      if (colFilters.customer) {
        const cQ = colFilters.customer.toLowerCase();
        const customerMatch = (s.sender_name && s.sender_name.toLowerCase().includes(cQ)) || (s.user_email && s.user_email.toLowerCase().includes(cQ));
        if (!customerMatch) return false;
      }
      if (colFilters.amount) {
        const amtStr = (s.total_price || 0).toString();
        if (!amtStr.includes(colFilters.amount)) return false;
      }
      if (colFilters.status && !s.status.toLowerCase().includes(colFilters.status.toLowerCase())) return false;

      return true;
    });
  }, [shipments, globalSearch, statusPill, colFilters]);

  // Sorting
  const sortedShipments = useMemo(() => {
    if (!sortConfig) return filteredShipments;
    return [...filteredShipments].sort((a, b) => {
      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (sortConfig.key === 'sender_name') {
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
  }, [filteredShipments, sortConfig]);

  const activeFilterCount = useMemo(() => {
    let cnt = 0;
    if (globalSearch) cnt++;
    if (statusPill !== 'all') cnt++;
    if (colFilters.booking) cnt++;
    if (colFilters.customer) cnt++;
    if (colFilters.amount) cnt++;
    if (colFilters.status) cnt++;
    return cnt;
  }, [globalSearch, statusPill, colFilters]);

  const clearAllFilters = () => {
    setGlobalSearch('');
    setStatusPill('all');
    setColFilters({ booking: '', customer: '', amount: '', status: '' });
  };

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-dark,var(--brand-hover))] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-dark,var(--brand-hover))] font-bold" />;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <PageIntro
        icon={FileText}
        title="Invoices"
        description="Download and manage commercial invoices across all registered shipments"
        stat={!loading ? `${sortedShipments.length} invoices` : undefined}
        actions={
          <button onClick={fetchShipments} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {/* Table Card */}
      <div className="table-card">
        {/* Toolbar */}
        <div className="table-card__toolbar flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
            <input 
              type="text" 
              placeholder="Search booking # or customer email..." 
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-slate-400"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'all', label: 'All Invoices' },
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
                  Status Col: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
            </div>
            <button onClick={clearAllFilters} className="text-[var(--brand-dark,var(--brand-hover))] hover:underline font-bold text-xs">
              Clear All
            </button>
          </div>
        )}

        {/* Error */}
        {error && (
          <div className="m-3 p-3 alert alert-error flex items-center justify-between">
            <span className="text-sm">{error}</span>
            <button onClick={fetchShipments} className="btn-danger text-xs py-1 px-3">Retry</button>
          </div>
        )}

        {/* Table */}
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
                      <span>Amount</span>
                      {renderSortIcon('total_price')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('status')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {renderSortIcon('status')}
                    </div>
                  </th>
                  <th className="text-right">Invoice</th>
                </tr>
                {/* Per Column Search Row */}
                <tr className="bg-gray-50/70 border-t border-b border-gray-200">
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter booking..." 
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter customer..." 
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="p-1.5 text-right">
                    <input 
                      type="text" 
                      placeholder="Filter amount..." 
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input 
                      type="text" 
                      placeholder="Filter status..." 
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:ring-1 focus:ring-[var(--brand-tint-border,#C6E6C9)] outline-none"
                    />
                  </td>
                  <td className="p-1.5"></td>
                </tr>
              </thead>
              <tbody>
                {sortedShipments.map(s => {
                  const statusKey = s.status.toLowerCase().replace(/ /g, '_');
                  const badgeCls = STATUS_COLORS[statusKey] || 'badge-gray';
                  return (
                    <tr key={s.id}>
                      <td className="cell-mono whitespace-nowrap">{s.booking_number}</td>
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
                        <div className="flex items-center justify-end gap-1.5">
                          <button 
                            onClick={() => handleDownload(s.id, s.booking_number)}
                            disabled={downloadingId === s.id}
                            className="icon-btn"
                            title="Download Commercial Invoice"
                          >
                            {downloadingId === s.id ? (
                              <Loader2 size={14} className="animate-spin text-[var(--brand-dark,var(--brand-hover))]" />
                            ) : (
                              <Download size={14} />
                            )}
                          </button>
                          <button 
                            onClick={() => handleDownloadProforma(s.id, s.booking_number)}
                            disabled={downloadingProformaId === s.id}
                            className="icon-btn"
                            title="Print Performa Invoice"
                          >
                            {downloadingProformaId === s.id ? (
                              <Loader2 size={14} className="animate-spin text-[var(--brand-dark,var(--brand-hover))]" />
                            ) : (
                              <Printer size={14} />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {sortedShipments.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-10 text-center text-gray-400 font-medium">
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
            <span>Showing {sortedShipments.length} of {shipments.length} invoices</span>
            <span className="text-xs font-semibold text-gray-600">
              Total Amount: {fmtCurr(sortedShipments.reduce((a, s) => a + (s.total_price || 0), 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

