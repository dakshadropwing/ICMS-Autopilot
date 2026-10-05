'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  adminApi,
  ShipmentAdminOut,
  adminInvoiceApi,
  AdminInvoice
} from '@/lib/api';
import {
  Search,
  Loader2,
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
} from 'lucide-react';
import PageIntro from './PageIntro';

const STATUS_COLORS: Record<string, string> = {
  delivered:       'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400',
  pickup_assigned: 'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400',
  dispatched:      'bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400',
  in_transit:      'bg-purple-500/10 text-purple-700 border-purple-500/20 dark:text-purple-400',
  out_for_delivery:'bg-amber-500/10 text-white border-amber-500/20 dark:text-amber-400',
  awb_generated:   'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  booked:          'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  received_hub:    'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400',
  ndr:             'bg-amber-500/10 text-white border-amber-500/20 dark:text-amber-400',
  cancelled:       'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400',
};

type SortKey = 'booking_number' | 'sender_name' | 'total_price' | 'status' | 'invoice_status';

export default function InvoicesSection() {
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

  const [downloadingProformaId, setDownloadingProformaId] = useState<number | null>(null);

  const handleDownloadProforma = async (shipmentId: number, bookingNumber: string) => {
    const inv = invoicesMap[shipmentId];
    if (!inv) {
      setError('Invoice not found.');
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

  // Filtering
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

      // Status Pill
      if (statusPill === 'draft' && invStatus !== 'draft') return false;
      if (statusPill === 'confirmed' && invStatus !== 'confirmed') return false;
      if (statusPill === 'delivered' && s.status.toLowerCase() !== 'delivered') return false;

      // Per Column Filters
      if (colFilters.booking && !s.booking_number.toLowerCase().includes(colFilters.booking.toLowerCase())) return false;
      if (colFilters.customer) {
        const cQ = colFilters.customer.toLowerCase();
        const customerMatch = (s.sender_name && s.sender_name.toLowerCase().includes(cQ)) || (s.user_email && s.user_email.toLowerCase().includes(cQ));
        if (!customerMatch) return false;
      }
      if (colFilters.amount) {
        const amt = inv?.grand_total ?? s.total_price ?? 0;
        const amtStr = amt.toString();
        if (!amtStr.includes(colFilters.amount)) return false;
      }
      if (colFilters.status && !s.status.toLowerCase().includes(colFilters.status.toLowerCase())) return false;
      if (colFilters.invoiceStatus && !invStatus.toLowerCase().includes(colFilters.invoiceStatus.toLowerCase())) return false;

      return true;
    });
  }, [shipments, invoicesMap, globalSearch, statusPill, colFilters]);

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
        valA = invoicesMap[a.id]?.grand_total ?? a.total_price ?? 0;
        valB = invoicesMap[b.id]?.grand_total ?? b.total_price ?? 0;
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
    <div className="crm-smooth flex flex-col gap-5">
      {/* Header */}
      <PageIntro
        icon={FileText}
        title="Invoices Management"
        description="Review and confirm Customs Performa Invoices before they can be downloaded."
        stat={!loading ? (draftCount > 0 ? `${draftCount} needs review` : `${confirmedCount} confirmed`) : undefined}
        actions={
          <button onClick={fetchData} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {/* Table Card */}
      <div className="table-card">
        {/* Toolbar */}
        <div className="table-card__toolbar flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Search booking #, customer, or performa status..."
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-[var(--bg-card)] border border-[var(--border-soft)] rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[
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
            ))}
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="px-5 py-2.5 bg-gray-50 border-b border-[var(--border-default)] flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-gray-500 flex items-center gap-1">
                <Filter size={12} /> Active Filters ({activeFilterCount}):
              </span>
              {globalSearch && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Search: "{globalSearch}"
                  <button onClick={() => setGlobalSearch('')} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {statusPill !== 'all' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Filter: {statusPill}
                  <button onClick={() => setStatusPill('all')} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.booking && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Booking: "{colFilters.booking}"
                  <button onClick={() => setColFilters(f => ({ ...f, booking: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.customer && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Customer: "{colFilters.customer}"
                  <button onClick={() => setColFilters(f => ({ ...f, customer: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.amount && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Amount: "{colFilters.amount}"
                  <button onClick={() => setColFilters(f => ({ ...f, amount: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.status && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Status: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.invoiceStatus && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-[#111] border border-[var(--border-default)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Performa: "{colFilters.invoiceStatus}"
                  <button onClick={() => setColFilters(f => ({ ...f, invoiceStatus: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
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
          <div className="m-3 p-3 p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 font-semibold text-sm flex items-center justify-between">
            <span className="text-sm">{error}</span>
            <button onClick={fetchData} className="btn-danger text-xs py-1 px-3">Retry</button>
          </div>
        )}

        {/* Table Content */}
        {loading ? (
          <div className="p-10 flex justify-center text-gray-400"><Loader2 className="animate-spin" size={22} /></div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-sm">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-white dark:bg-[#111]/80 text-[var(--text-muted)] text-[11px] uppercase font-bold tracking-wider">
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
                      <span>Customer Product Value</span>
                      {renderSortIcon('total_price')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('status')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Shipment Status</span>
                      {renderSortIcon('status')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('invoice_status')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Performa Status</span>
                      {renderSortIcon('invoice_status')}
                    </div>
                  </th>
                  <th className="text-right">Customs Actions</th>
                </tr>

                {/* Per Column Search Row */}
                <tr className="bg-gray-50/50 dark:bg-gray-900/50 border-y border-gray-100 dark:border-gray-800">
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter booking..."
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter customer..."
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5 text-right">
                    <input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter shipment status..."
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter performa (draft/confirmed)..."
                      value={colFilters.invoiceStatus}
                      onChange={e => setColFilters(f => ({ ...f, invoiceStatus: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-xs font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5"></td>
                </tr>
              </thead>

              <tbody>
                {sortedShipments.map(s => {
                  const statusKey = s.status.toLowerCase().replace(/ /g, '_');
                  const badgeCls = STATUS_COLORS[statusKey] || 'bg-gray-500/10 text-gray-700 border-gray-500/20 dark:text-gray-400';
                  const inv = invoicesMap[s.id];
                  const isConfirmed = inv?.status === 'confirmed';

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
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border ${badgeCls}`}>
                          {s.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        {isConfirmed ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400">
                            <CheckCircle2 size={12} className="text-emerald-600" />
                            Confirmed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-amber-500/10 text-white border-amber-500/20 dark:text-amber-400">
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
                                ? 'bg-white dark:bg-[#111] hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] border-[var(--border-soft)]'
                                : 'bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white border-[var(--brand-primary)] shadow-sm'
                            }`}
                            title={isConfirmed ? 'View / Reopen Performa Invoice' : 'Edit & Confirm Performa Invoice'}
                          >
                            <Edit3 size={13} className={isConfirmed ? 'text-[var(--text-muted)]' : 'text-white'} />
                            <span>{isConfirmed ? 'Edit' : 'Review & Confirm'}</span>
                          </Link>

                          {/* Performa Invoice PDF (Gated) */}
                          <button
                            onClick={() => handleDownloadProforma(s.id, s.booking_number)}
                            disabled={!isConfirmed || downloadingProformaId === s.id}
                            className={`icon-btn ${
                              !isConfirmed
                                ? 'opacity-40 cursor-not-allowed bg-gray-100 text-gray-400 border border-gray-200'
                                : 'hover:bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400'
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
                })}
                {sortedShipments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center text-gray-400 font-medium">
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
            <span>Showing {sortedShipments.length} of {shipments.length} records in Performa Invoices</span>
            <span className="text-xs font-semibold text-gray-600">
              Total Amount: {fmtCurr(sortedShipments.reduce((a, s) => a + (s.total_price || 0), 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
