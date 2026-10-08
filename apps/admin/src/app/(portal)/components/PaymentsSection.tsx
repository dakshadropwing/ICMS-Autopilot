'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { adminApi, getApiBaseUrl, ShipmentAdminOut } from '@/lib/api';
import { Search, Loader2, DollarSign, CheckCircle, Clock, AlertCircle, RefreshCw, XCircle, ArrowUpDown, ArrowUp, ArrowDown, X, Filter } from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { IconChip } from './crm/CrmDashboardPanels';

type PayStatus = 'all' | 'paid' | 'pending' | 'failed';
type SortKey = 'booking_number' | 'sender_name' | 'created_at' | 'payment_id' | 'payment_mode' | 'total_price' | '_payStatus';

function resolvePaymentStatus(s: ShipmentAdminOut): 'paid' | 'pending' | 'failed' {
  if (s.payment_status === 'paid' || s.payment_status === 'success') return 'paid';
  if (s.payment_status === 'failed') return 'failed';
  if (s.status === 'delivered' || s.status === 'out_for_delivery') return 'paid';
  return 'pending';
}

const STATUS_BADGE: Record<string, { icon: typeof CheckCircle; cls: string; label: string }> = {
  paid:    { icon: CheckCircle, cls: 'badge badge-green',  label: 'Paid' },
  pending: { icon: Clock,       cls: 'badge badge-amber',  label: 'Pending' },
  failed:  { icon: XCircle,     cls: 'badge badge-red',    label: 'Failed' },
};

export default function PaymentsSection() {
  const [shipments, setShipments] = useState<ShipmentAdminOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [payFilter, setPayFilter] = useState<PayStatus>('all');
  const [colFilters, setColFilters] = useState({
    booking: '',
    customer: '',
    date: '',
    ref: '',
    mode: '',
    amount: '',
    status: '',
  });
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; dir: 'asc' | 'desc' } | null>({ key: 'created_at', dir: 'desc' });
  const [markingPaid, setMarkingPaid] = useState<number | null>(null);

  const handleMarkPaid = async (shipmentId: number) => {
    if (!confirm('Are you sure you want to mark this shipment as fully paid?')) return;
    setMarkingPaid(shipmentId);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('icms_token') : null;
      const res = await fetch(`${getApiBaseUrl()}/api/payments/${shipmentId}/mark-paid`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ payment_mode: 'manual_cash' })
      });
      if (!res.ok) throw new Error('Failed to mark as paid');
      
      // Update local state
      setShipments(prev => prev.map(s => {
        if (s.id === shipmentId) return { ...s, payment_status: 'paid', payment_mode: 'manual_cash' };
        return s;
      }));
    } catch (err: any) {
      alert(err.message || 'Action failed');
    } finally {
      setMarkingPaid(null);
    }
  };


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

  const withStatus = useMemo(() => {
    return shipments.map(s => ({ ...s, _payStatus: resolvePaymentStatus(s) }));
  }, [shipments]);

  const filtered = useMemo(() => {
    return withStatus.filter(s => {
      // Global search
      if (globalSearch.trim()) {
        const q = globalSearch.toLowerCase();
        const matchesSearch =
          s.booking_number.toLowerCase().includes(q) ||
          (s.user_email && s.user_email.toLowerCase().includes(q)) ||
          (s.sender_name && s.sender_name.toLowerCase().includes(q)) ||
          (s.payment_id && s.payment_id.toLowerCase().includes(q)) ||
          (s.payment_mode && s.payment_mode.toLowerCase().includes(q));
        if (!matchesSearch) return false;
      }

      // Quick Pay Filter Pill
      if (payFilter !== 'all' && s._payStatus !== payFilter) return false;

      // Per-column filters
      if (colFilters.booking && !s.booking_number.toLowerCase().includes(colFilters.booking.toLowerCase())) return false;
      if (colFilters.customer) {
        const cQ = colFilters.customer.toLowerCase();
        const custMatch = (s.sender_name && s.sender_name.toLowerCase().includes(cQ)) || (s.user_email && s.user_email.toLowerCase().includes(cQ));
        if (!custMatch) return false;
      }
      if (colFilters.date) {
        const dStr = new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).toLowerCase();
        if (!dStr.includes(colFilters.date.toLowerCase())) return false;
      }
      if (colFilters.ref) {
        const refStr = (s.payment_id || s.razorpay_order_id || s.payment_reference || '').toLowerCase();
        if (!refStr.includes(colFilters.ref.toLowerCase())) return false;
      }
      if (colFilters.mode) {
        const modeStr = (s.payment_mode || 'online').toLowerCase();
        if (!modeStr.includes(colFilters.mode.toLowerCase())) return false;
      }
      if (colFilters.amount) {
        const amtStr = (s.total_price || 0).toString();
        if (!amtStr.includes(colFilters.amount)) return false;
      }
      if (colFilters.status && !s._payStatus.toLowerCase().includes(colFilters.status.toLowerCase())) return false;

      return true;
    });
  }, [withStatus, globalSearch, payFilter, colFilters]);

  // Sort
  const sorted = useMemo(() => {
    if (!sortConfig) return filtered;
    return [...filtered].sort((a, b) => {
      let valA: any = a[sortConfig.key];
      let valB: any = b[sortConfig.key];

      if (sortConfig.key === 'created_at') {
        valA = new Date(a.created_at).getTime();
        valB = new Date(b.created_at).getTime();
        return sortConfig.dir === 'asc' ? valA - valB : valB - valA;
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
    if (payFilter !== 'all') cnt++;
    if (colFilters.booking) cnt++;
    if (colFilters.customer) cnt++;
    if (colFilters.date) cnt++;
    if (colFilters.ref) cnt++;
    if (colFilters.mode) cnt++;
    if (colFilters.amount) cnt++;
    if (colFilters.status) cnt++;
    return cnt;
  }, [globalSearch, payFilter, colFilters]);

  const clearAllFilters = () => {
    setGlobalSearch('');
    setPayFilter('all');
    setColFilters({ booking: '', customer: '', date: '', ref: '', mode: '', amount: '', status: '' });
  };

  const totalRevenue = shipments.reduce((acc, s) => acc + (s.total_price || 0), 0);
  const paidCount    = withStatus.filter(s => s._payStatus === 'paid').length;
  const pendingCount = withStatus.filter(s => s._payStatus === 'pending').length;
  const failedCount  = withStatus.filter(s => s._payStatus === 'failed').length;

  const fmtCurr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-gray-400 dark:text-slate-500 opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-hover)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-hover)] font-bold" />;
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Payments
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Payment status, transaction references, and revenue overview.
            {failedCount > 0 && ` ${failedCount} failed.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={fetchShipments}>
            <RefreshCw size={14} aria-hidden="true" className={loading ? 'animate-spin' : ''} />
            Refresh
          </Button>
        </div>
      </header>

      {/* Stat cards */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-amber-800 to-amber-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Revenue</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <DollarSign size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : fmtCurr(totalRevenue)}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">Across all shipments</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Paid</span>
                <IconChip icon={CheckCircle} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : paidCount}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Settled transactions</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-amber-50 dark:bg-amber-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Pending</span>
                <IconChip icon={Clock} tone="amber" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : pendingCount}
              </span>
              <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Awaiting confirmation</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-rose-50 dark:bg-rose-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Failed</span>
                <IconChip icon={XCircle} tone="rose" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {loading ? '—' : failedCount}
              </span>
              <span className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">Needs follow-up</span>
            </div>
          </li>
        </ul>
      </div>

      {/* Table card */}
      <div className="table-card">
        {/* Toolbar */}
        <div className="table-card__toolbar flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Search booking, customer, ref..."
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-white dark:bg-[var(--bg-card)] border border-slate-200 dark:border-white/10 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 placeholder:text-slate-400"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'paid', 'pending', 'failed'] as PayStatus[]).map(f => (
              <button
                key={f}
                onClick={() => setPayFilter(f)}
                className={`filter-pill ${payFilter === f ? 'filter-pill--active' : ''}`}
              >
                {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="px-5 py-2.5 bg-gray-50 dark:bg-white/5 border-b border-gray-100 dark:border-white/10 flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-gray-500 dark:text-slate-400 flex items-center gap-1">
                <Filter size={12} /> Active Filters ({activeFilterCount}):
              </span>
              {globalSearch && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Search: "{globalSearch}"
                  <button onClick={() => setGlobalSearch('')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {payFilter !== 'all' && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Status: {payFilter}
                  <button onClick={() => setPayFilter('all')} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.booking && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Booking: "{colFilters.booking}"
                  <button onClick={() => setColFilters(f => ({ ...f, booking: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.customer && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Customer: "{colFilters.customer}"
                  <button onClick={() => setColFilters(f => ({ ...f, customer: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.date && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Date: "{colFilters.date}"
                  <button onClick={() => setColFilters(f => ({ ...f, date: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.ref && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Ref: "{colFilters.ref}"
                  <button onClick={() => setColFilters(f => ({ ...f, ref: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.mode && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Mode: "{colFilters.mode}"
                  <button onClick={() => setColFilters(f => ({ ...f, mode: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.amount && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Amount: "{colFilters.amount}"
                  <button onClick={() => setColFilters(f => ({ ...f, amount: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
                </span>
              )}
              {colFilters.status && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[var(--bg-card)] border border-gray-200 dark:border-white/10 rounded-full font-medium text-gray-700 dark:text-slate-300">
                  Status: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-gray-400 dark:text-slate-500 hover:text-red-500"><X size={12} /></button>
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
            <div className="flex items-center gap-2 text-sm">
              <AlertCircle size={15} className="flex-shrink-0" /> {error}
            </div>
            <button onClick={fetchShipments} className="btn-danger text-xs py-1 px-3">Retry</button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="p-10 flex justify-center text-gray-400 dark:text-slate-500"><Loader2 className="animate-spin" size={22} /></div>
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
                  <th onClick={() => handleSort('created_at')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Date</span>
                      {renderSortIcon('created_at')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('payment_id')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Txn Ref</span>
                      {renderSortIcon('payment_id')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('payment_mode')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Mode</span>
                      {renderSortIcon('payment_mode')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('total_price')} className="cursor-pointer group select-none text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>Amount</span>
                      {renderSortIcon('total_price')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('_payStatus')} className="cursor-pointer group select-none">
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {renderSortIcon('_payStatus')}
                    </div>
                  </th>
                </tr>
                {/* Column Filters Row */}
                <tr className="bg-gray-50 dark:bg-white/5 border-t border-b border-gray-200 dark:border-white/10">
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter booking..."
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter customer..."
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter date..."
                      value={colFilters.date}
                      onChange={e => setColFilters(f => ({ ...f, date: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter txn ref..."
                      value={colFilters.ref}
                      onChange={e => setColFilters(f => ({ ...f, ref: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter mode..."
                      value={colFilters.mode}
                      onChange={e => setColFilters(f => ({ ...f, mode: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5 text-right">
                    <input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1 border border-gray-200 dark:border-white/10 rounded text-xs focus:ring-1 focus:ring-[var(--brand-hover)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter status..."
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-slate-300 dark:border-white/15 rounded-md text-xs font-semibold text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-white dark:bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                </tr>
              </thead>
              <tbody>
                {sorted.map(s => {
                  const sb = STATUS_BADGE[s._payStatus];
                  const Ic = sb.icon;
                  return (
                    <tr key={s.id}>
                      <td className="cell-mono whitespace-nowrap">{s.booking_number}</td>
                      <td>
                        <div className="font-semibold text-gray-900 dark:text-white text-sm">{s.sender_name}</div>
                        <div className="cell-sub">{s.user_email || 'Guest'}</div>
                      </td>
                      <td className="text-xs text-gray-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="text-xs font-mono text-gray-500 dark:text-slate-400 max-w-[140px] truncate">
                        {s.payment_id || s.razorpay_order_id || s.payment_reference || '—'}
                      </td>
                      <td className="text-xs font-semibold uppercase text-gray-500 dark:text-slate-400">
                        {s.payment_mode ? s.payment_mode.replace('_', ' ') : 'Online'}
                      </td>
                      <td className="cell-num pr-4 font-bold">{fmtCurr(s.total_price || 0)}</td>
                      <td>
                        <span className={sb.cls}>
                          <Ic size={12} /> {sb.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-10 text-center text-gray-400 dark:text-slate-500 font-medium">
                      No payments match the selected criteria
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && sorted.length > 0 && (
          <div className="table-card__footer">
            <span>Showing {sorted.length} of {shipments.length} payment records</span>
            <span className="text-xs font-semibold text-gray-600 dark:text-slate-400">
              Filtered Revenue Total: {fmtCurr(sorted.reduce((a, s) => a + (s.total_price || 0), 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

