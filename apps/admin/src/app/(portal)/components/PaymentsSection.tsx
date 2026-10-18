'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { adminApi, ShipmentAdminOut, getApiBaseUrl } from '@/lib/api';
import { Search, Loader2, DollarSign, CheckCircle2, Clock, AlertCircle, RefreshCw, XCircle, ArrowUpDown, ArrowUp, ArrowDown, X, Filter } from 'lucide-react';
import PageIntro from './PageIntro';
import { IconChip, Tone } from './crm/CrmDashboardPanels';

type PayStatus = 'all' | 'paid' | 'pending' | 'failed';
type SortKey = 'booking_number' | 'sender_name' | 'created_at' | 'payment_id' | 'payment_mode' | 'total_price' | '_payStatus';

function resolvePaymentStatus(s: ShipmentAdminOut): 'paid' | 'pending' | 'failed' {
  if (s.payment_status === 'paid' || s.payment_status === 'success') return 'paid';
  if (s.payment_status === 'failed') return 'failed';
  if (s.status === 'delivered' || s.status === 'out_for_delivery') return 'paid';
  return 'pending';
}

const STATUS_BADGE: Record<string, { icon: typeof CheckCircle2; cls: string; label: string }> = {
  paid:    { icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20', label: 'Paid' },
  pending: { icon: Clock,        cls: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',     label: 'Pending' },
  failed:  { icon: XCircle,      cls: 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',         label: 'Failed' },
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

  const fetchShipments = useCallback(async () => {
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

      if (payFilter !== 'all' && s._payStatus !== payFilter) return false;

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

  const stats: { label: string; value: string | number; icon: any; tone: Tone }[] = [
    { label: 'Total Revenue', value: fmtCurr(totalRevenue), icon: DollarSign,   tone: 'brand' },
    { label: 'Paid',          value: paidCount,             icon: CheckCircle2, tone: 'teal' },
    { label: 'Pending',       value: pendingCount,          icon: Clock,        tone: 'amber' },
    { label: 'Failed',        value: failedCount,           icon: XCircle,      tone: 'red' },
  ];

  const renderSortIcon = (key: SortKey) => {
    if (!sortConfig || sortConfig.key !== key) return <ArrowUpDown size={12} className="text-[var(--text-muted)] opacity-60 group-hover:opacity-100" />;
    return sortConfig.dir === 'asc' ? <ArrowUp size={12} className="text-[var(--brand-primary)] font-bold" /> : <ArrowDown size={12} className="text-[var(--brand-primary)] font-bold" />;
  };

  return (
    <div className="crm-smooth flex flex-col gap-6">
      {/* Header */}
      <PageIntro
        icon={DollarSign}
        title="Payments Ledger"
        description="Payment status verification, transaction reference audits, and revenue collection overview."
        stat={failedCount > 0 ? `${failedCount} failed` : `${shipments.length} transactions`}
        actions={
          <button onClick={fetchShipments} className="btn-outline">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {stats.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {c.label}
                    </span>
                    <IconChip icon={Icon} tone={c.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : c.value}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card (CRM Design) ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        
        {/* Search & CRM Tabs */}
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="relative w-full md:w-80 flex-shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Search booking, customer, ref..."
              value={globalSearch}
              onChange={e => setGlobalSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] placeholder:text-[var(--text-muted)] text-[var(--text-primary)]"
            />
          </div>

          {/* Underline Tabs */}
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Tabs">
            {(['all', 'paid', 'pending', 'failed'] as PayStatus[]).map(f => (
              <button
                key={f}
                type="button"
                onClick={() => setPayFilter(f)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  payFilter === f
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {f === 'all' ? 'All Payments' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </nav>
        </div>

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <div className="px-5 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-soft)] flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-[var(--text-muted)] flex items-center gap-1">
                <Filter size={12} /> Active Filters ({activeFilterCount}):
              </span>
              {globalSearch && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Search: "{globalSearch}"
                  <button onClick={() => setGlobalSearch('')} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {payFilter !== 'all' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Status: {payFilter}
                  <button onClick={() => setPayFilter('all')} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.booking && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Booking: "{colFilters.booking}"
                  <button onClick={() => setColFilters(f => ({ ...f, booking: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.customer && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Customer: "{colFilters.customer}"
                  <button onClick={() => setColFilters(f => ({ ...f, customer: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.date && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Date: "{colFilters.date}"
                  <button onClick={() => setColFilters(f => ({ ...f, date: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.ref && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Ref: "{colFilters.ref}"
                  <button onClick={() => setColFilters(f => ({ ...f, ref: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.mode && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Mode: "{colFilters.mode}"
                  <button onClick={() => setColFilters(f => ({ ...f, mode: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.amount && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Amount: "{colFilters.amount}"
                  <button onClick={() => setColFilters(f => ({ ...f, amount: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
              {colFilters.status && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-md text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
                  Status: "{colFilters.status}"
                  <button onClick={() => setColFilters(f => ({ ...f, status: '' }))} className="text-[var(--text-muted)] hover:text-rose-500 transition-colors"><X size={12} /></button>
                </span>
              )}
            </div>
            <button onClick={clearAllFilters} className="text-[var(--text-secondary)] hover:text-[var(--brand-primary)] font-semibold transition-colors">
              Clear All
            </button>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="p-4 bg-rose-500/10 border-b border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
            <button onClick={fetchShipments} className="btn-danger text-xs py-1 px-3">Retry</button>
          </div>
        )}

        {/* Table */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 className="animate-spin text-[var(--brand-primary)]" size={26} />
            <span className="text-xs font-medium">Loading payments ledger...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[13px]">
              <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                <tr>
                  <th onClick={() => handleSort('booking_number')} className="px-4 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Booking #</span>
                      {renderSortIcon('booking_number')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('sender_name')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Customer</span>
                      {renderSortIcon('sender_name')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('created_at')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Date</span>
                      {renderSortIcon('created_at')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('payment_id')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Txn Ref</span>
                      {renderSortIcon('payment_id')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('payment_mode')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Mode</span>
                      {renderSortIcon('payment_mode')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('total_price')} className="px-3 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <span>Amount</span>
                      {renderSortIcon('total_price')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('_payStatus')} className="px-4 py-3 font-medium cursor-pointer group select-none hover:text-[var(--text-primary)] transition-colors">
                    <div className="flex items-center gap-1.5">
                      <span>Status</span>
                      {renderSortIcon('_payStatus')}
                    </div>
                  </th>
                </tr>

                {/* Column Filters Row */}
                <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)]">
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter booking..."
                      value={colFilters.booking}
                      onChange={e => setColFilters(f => ({ ...f, booking: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter customer..."
                      value={colFilters.customer}
                      onChange={e => setColFilters(f => ({ ...f, customer: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter date..."
                      value={colFilters.date}
                      onChange={e => setColFilters(f => ({ ...f, date: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter txn ref..."
                      value={colFilters.ref}
                      onChange={e => setColFilters(f => ({ ...f, ref: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter mode..."
                      value={colFilters.mode}
                      onChange={e => setColFilters(f => ({ ...f, mode: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                  <td className="p-1.5 text-right">
                    <input
                      type="text"
                      placeholder="Filter amount..."
                      value={colFilters.amount}
                      onChange={e => setColFilters(f => ({ ...f, amount: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none text-right"
                    />
                  </td>
                  <td className="p-1.5">
                    <input
                      type="text"
                      placeholder="Filter status..."
                      value={colFilters.status}
                      onChange={e => setColFilters(f => ({ ...f, status: e.target.value }))}
                      className="w-full px-2 py-1.5 border border-[var(--border-strong)] rounded-md text-[11px] font-semibold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] outline-none"
                    />
                  </td>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {sorted.map(s => {
                  const sb = STATUS_BADGE[s._payStatus];
                  const Ic = sb.icon;
                  return (
                    <tr key={s.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-[var(--text-primary)] whitespace-nowrap">{s.booking_number}</td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[var(--text-primary)]">{s.sender_name}</div>
                        <div className="text-xs text-[var(--text-muted)]">{s.user_email || 'Guest'}</div>
                      </td>
                      <td className="px-3 py-3 text-xs text-[var(--text-secondary)] whitespace-nowrap tabular-nums">
                        {new Date(s.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </td>
                      <td className="px-3 py-3 text-xs font-mono text-[var(--text-muted)] max-w-[140px] truncate">
                        {s.payment_id || s.razorpay_order_id || s.payment_reference || '—'}
                      </td>
                      <td className="px-3 py-3 text-xs font-medium uppercase text-[var(--text-secondary)]">
                        {s.payment_mode ? s.payment_mode.replace('_', ' ') : 'Online'}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-[var(--text-primary)]">{fmtCurr(s.total_price || 0)}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ${sb.cls}`}>
                          <Ic size={12} /> {sb.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-xs text-[var(--text-muted)] font-medium">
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
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {sorted.length} of {shipments.length} payment records</span>
            <span className="font-medium text-[var(--text-secondary)]">
              Filtered Revenue: {fmtCurr(sorted.reduce((a, s) => a + (s.total_price || 0), 0))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
