'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  paymentsApi,
  PaymentLedgerItem,
  PaymentLedgerSummary,
  PaymentHistoryEntry,
  RecordPaymentPayload,
} from '@/lib/api';
import {
  Search,
  Loader2,
  DollarSign,
  CheckCircle2,
  Clock,
  AlertCircle,
  RefreshCw,
  XCircle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  Download,
  ShieldCheck,
  History,
  Edit3,
  ArrowDownLeft,
  ArrowUpRight,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';
import { IconChip, Tone } from './crm/CrmDashboardPanels';

type SortKey = 'created_at' | 'amount' | 'due_date' | 'status' | 'counterparty_name';

const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  paid:           { cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20', label: 'Paid' },
  completed:      { cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20', label: 'Paid' },
  partially_paid: { cls: 'bg-sky-50 text-sky-700 border border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20', label: 'Partially Paid' },
  pending:        { cls: 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20', label: 'Pending' },
  unpaid:         { cls: 'bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20', label: 'Unpaid' },
  failed:         { cls: 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20', label: 'Failed' },
  refunded:       { cls: 'bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-500/10 dark:text-purple-400 dark:border-purple-500/20', label: 'Refunded' },
};

const RECON_BADGE: Record<string, string> = {
  matched:      'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  unreconciled: 'bg-slate-500/10 text-[var(--text-secondary)] border-[var(--border-default)]',
  mismatch:     'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20',
  duplicate:    'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20',
  discrepancy:  'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
};

const EMPTY_SUMMARY: PaymentLedgerSummary = {
  total_payments: 0,
  paid_count: 0,
  unpaid_count: 0,
  partially_paid_count: 0,
  pending_count: 0,
  failed_count: 0,
  overdue_count: 0,
  total_collected_inr: 0,
  total_outstanding_inr: 0,
  total_outgoing_paid_inr: 0,
};

export default function PaymentsSection() {
  const [items, setItems] = useState<PaymentLedgerItem[]>([]);
  const [summary, setSummary] = useState<PaymentLedgerSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Query & Filter State
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Record Payment Modal
  const [recordOpen, setRecordOpen] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);
  const [recordForm, setRecordForm] = useState<RecordPaymentPayload>({
    direction: 'incoming',
    amount: 0,
    paid_amount: 0,
    counterparty_name: '',
    invoice_number: '',
    booking_number: '',
    payment_method: 'bank_transfer',
    transaction_reference: '',
    due_date: '',
    evidence_note: '',
    attachment_url: '',
    failure_reason: '',
    status: 'paid',
    notes: '',
  });

  // Update / Partial Payment Modal
  const [editingItem, setEditingItem] = useState<PaymentLedgerItem | null>(null);
  const [addPaidAmount, setAddPaidAmount] = useState('');
  const [editStatus, setEditStatus] = useState('');
  const [editRef, setEditRef] = useState('');
  const [editEvidence, setEditEvidence] = useState('');
  const [editAttachment, setEditAttachment] = useState('');
  const [editFailure, setEditFailure] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);

  // Mark Shipment Paid Modal
  const [markingShipment, setMarkingShipment] = useState<PaymentLedgerItem | null>(null);
  const [markMode, setMarkMode] = useState('bank_transfer');
  const [markRef, setMarkRef] = useState('');
  const [markNotes, setMarkNotes] = useState('');

  // History Drawer / Modal
  const [historyItem, setHistoryItem] = useState<PaymentLedgerItem | null>(null);
  const [historyRows, setHistoryRows] = useState<PaymentHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<number | null>(null);

  const fmtCurr = (n: number) => `₹${(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

  const fetchLedger = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await paymentsApi.getLedger({
        q: search || undefined,
        direction,
        status: statusFilter,
        method: methodFilter,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        sort_by: sortBy,
        sort_dir: sortDir,
        page: targetPage,
        page_size: 25,
      });
      setItems(res.items || []);
      setSummary(res.summary || EMPTY_SUMMARY);
      setTotal(res.total || 0);
      setPage(res.page || 1);
      setTotalPages(res.total_pages || 1);
    } catch (err: any) {
      setError(err?.message || 'Unable to fetch payments ledger.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [search, direction, statusFilter, methodFilter, fromDate, toDate, sortBy, sortDir, page]);

  useEffect(() => {
    void fetchLedger(1);
  }, [search, direction, statusFilter, methodFilter, fromDate, toDate, sortBy, sortDir]);

  const handleSort = (col: SortKey) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const renderSortIcon = (col: SortKey) => {
    if (sortBy !== col) return <ArrowUpDown size={12} className="text-[var(--text-muted)] opacity-60" />;
    return sortDir === 'asc'
      ? <ArrowUp size={12} className="text-[var(--brand-primary)]" />
      : <ArrowDown size={12} className="text-[var(--brand-primary)]" />;
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const blob = await paymentsApi.exportLedgerCsv({
        q: search || undefined,
        direction,
        status: statusFilter,
        method: methodFilter,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payments_ledger_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'CSV export failed' });
    } finally {
      setExporting(false);
    }
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recordForm.status === 'paid' && !recordForm.transaction_reference?.trim() && !recordForm.evidence_note?.trim()) {
      setBanner({ kind: 'err', text: 'Evidence required: provide Transaction Reference or Evidence Note to mark paid.' });
      return;
    }
    setSavingRecord(true);
    setBanner(null);
    try {
      const idemKey = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const res = await paymentsApi.recordPayment({
        ...recordForm,
        amount: Number(recordForm.amount),
        paid_amount: recordForm.paid_amount !== undefined ? Number(recordForm.paid_amount) : undefined,
        due_date: recordForm.due_date || undefined,
      }, idemKey);
      setRecordOpen(false);
      setBanner({ kind: 'ok', text: `Recorded payment ${res.payment_reference || `#${res.id}`} (${res.status}).` });
      await fetchLedger(1);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to record payment' });
    } finally {
      setSavingRecord(false);
    }
  };

  const openEditModal = (item: PaymentLedgerItem) => {
    setEditingItem(item);
    setAddPaidAmount('');
    setEditStatus(item.status);
    setEditRef(item.transaction_reference || '');
    setEditEvidence(item.evidence_note || '');
    setEditAttachment(item.attachment_url || '');
    setEditFailure(item.failure_reason || '');
    setEditNotes(item.notes || '');
  };

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingUpdate(true);
    try {
      await paymentsApi.updatePayment(editingItem.id, {
        add_paid_amount: addPaidAmount ? Number(addPaidAmount) : undefined,
        status: editStatus || undefined,
        transaction_reference: editRef || undefined,
        evidence_note: editEvidence || undefined,
        attachment_url: editAttachment || undefined,
        failure_reason: editFailure || undefined,
        notes: editNotes || undefined,
      });
      setEditingItem(null);
      setBanner({ kind: 'ok', text: `Updated ${editingItem.payment_id_code}.` });
      await fetchLedger(page);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Update failed' });
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleMarkShipmentPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markingShipment?.shipment_id) return;
    try {
      await paymentsApi.markShipmentPaid(markingShipment.shipment_id, {
        payment_mode: markMode,
        payment_reference: markRef || undefined,
        notes: markNotes || undefined,
      });
      setMarkingShipment(null);
      setBanner({ kind: 'ok', text: `Shipment ${markingShipment.booking_number} marked paid.` });
      await fetchLedger(page);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to mark paid' });
    }
  };

  const handleReconcile = async (item: PaymentLedgerItem) => {
    setReconcilingId(item.id);
    try {
      const res = await paymentsApi.reconcilePayment(item.id);
      if (res.is_reconciled) {
        setBanner({ kind: 'ok', text: `${item.payment_id_code} reconciled (${res.reconciliation_status}).` });
      } else {
        setBanner({ kind: 'err', text: `${item.payment_id_code}: ${res.issues.join('; ')}` });
      }
      await fetchLedger(page);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Reconciliation failed' });
    } finally {
      setReconcilingId(null);
    }
  };

  const openHistory = async (item: PaymentLedgerItem) => {
    setHistoryItem(item);
    setHistoryLoading(true);
    try {
      const res = await paymentsApi.getHistory(item.id);
      setHistoryRows(res.items || []);
    } catch {
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const kpiCards: { label: string; value: string | number; sub?: string; icon: any; tone: Tone }[] = [
    { label: 'Total Collected', value: fmtCurr(summary.total_collected_inr), sub: `Outgoing ${fmtCurr(summary.total_outgoing_paid_inr)}`, icon: DollarSign, tone: 'teal' },
    { label: 'Outstanding', value: fmtCurr(summary.total_outstanding_inr), sub: `${summary.overdue_count} overdue`, icon: AlertTriangle, tone: 'red' },
    { label: 'Total Payments', value: summary.total_payments, sub: `${summary.paid_count} paid`, icon: CheckCircle2, tone: 'brand' },
    { label: 'Partial / Unpaid', value: `${summary.partially_paid_count} / ${summary.unpaid_count}`, sub: `${summary.pending_count} pending`, icon: Clock, tone: 'amber' },
    { label: 'Failed / Blocked', value: summary.failed_count, sub: `${summary.overdue_count} overdue alerts`, icon: XCircle, tone: 'red' },
  ];

  return (
    <div className="crm-smooth flex flex-col gap-6 pb-12">
      <PageIntro
        icon={DollarSign}
        title="Payments Management & Ledger"
        description="Incoming customer collections, outgoing vendor payouts, partial settlements, evidence verification & reconciliation."
        stat={`${summary.total_payments} records · ${summary.overdue_count} overdue`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="btn-compact h-9 px-3 gap-1.5 text-xs" onClick={() => void fetchLedger(page)} disabled={loading}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </Button>
            <Button variant="outline" className="btn-compact h-9 px-3 gap-1.5 text-xs" onClick={() => void handleExportCsv()} disabled={exporting}>
              <Download size={13} /> {exporting ? 'Exporting...' : 'Export CSV'}
            </Button>
            <Button variant="primary" className="btn-compact h-9 px-3.5 gap-1.5 text-xs font-bold" onClick={() => setRecordOpen(true)}>
              <Plus size={14} /> Record Payment
            </Button>
          </div>
        }
      />

      {banner && (
        <div className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
          banner.kind === 'ok'
            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400'
            : 'bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400'
        }`}>
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline text-[11px]">Dismiss</button>
        </div>
      )}

      {/* Summary KPI Ribbon */}
      <div className="@container">
        <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)]">
          {kpiCards.map((c) => {
            const Icon = c.icon;
            return (
              <li key={c.label} className="bg-[var(--bg-card)] px-4 py-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">{c.label}</span>
                  <IconChip icon={Icon} tone={c.tone} />
                </div>
                <div className="text-2xl font-bold tracking-tight tabular-nums text-[var(--text-primary)] mt-1.5">
                  {loading ? '—' : c.value}
                </div>
                {c.sub && <span className="text-[11px] text-[var(--text-muted)] mt-1">{c.sub}</span>}
              </li>
            );
          })}
        </ul>
      </div>

      {/* Filters & Table Card */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search payment ID, invoice, customer, vendor, txn ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <select aria-label="Direction Filter" value={direction} onChange={(e) => setDirection(e.target.value as any)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
            <option value="all">All Directions</option>
            <option value="incoming">Incoming</option>
            <option value="outgoing">Outgoing</option>
          </select>
          <select aria-label="Status Filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="overdue">Overdue</option>
          </select>
          <select aria-label="Method Filter" value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
            <option value="all">All Methods</option>
            <option value="Razorpay">Razorpay</option>
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank Transfer / NEFT</option>
            <option value="cash">Cash</option>
            <option value="wallet">Wallet</option>
          </select>
          <input type="date" aria-label="Ledger From Date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]" />
          <input type="date" aria-label="Ledger To Date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]" />
        </div>

        {error && (
          <div className="p-4 bg-rose-500/10 border-b border-rose-500/20 text-rose-700 dark:text-rose-400 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-2"><AlertCircle size={14} /> {error}</span>
            <button type="button" onClick={() => void fetchLedger(page)} className="underline">Retry</button>
          </div>
        )}

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] gap-2">
            <Loader2 className="animate-spin text-[var(--brand-primary)]" size={24} />
            <span className="text-xs">Loading ledger transactions...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[72rem] text-left text-xs">
              <thead className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px] uppercase tracking-wider text-[var(--text-subtle)]">
                <tr>
                  <th className="px-3 py-3">Payment ID</th>
                  <th className="px-3 py-3">Invoice / Ref</th>
                  <th onClick={() => handleSort('counterparty_name')} className="px-3 py-3 cursor-pointer">
                    <span className="inline-flex items-center gap-1">Party {renderSortIcon('counterparty_name')}</span>
                  </th>
                  <th className="px-3 py-3">Dir</th>
                  <th onClick={() => handleSort('amount')} className="px-3 py-3 text-right cursor-pointer">
                    <span className="inline-flex items-center gap-1">Amount {renderSortIcon('amount')}</span>
                  </th>
                  <th className="px-3 py-3">Method &amp; Txn ID</th>
                  <th onClick={() => handleSort('created_at')} className="px-3 py-3 cursor-pointer">
                    <span className="inline-flex items-center gap-1">Dates {renderSortIcon('created_at')}</span>
                  </th>
                  <th onClick={() => handleSort('status')} className="px-3 py-3 cursor-pointer">
                    <span className="inline-flex items-center gap-1">Status {renderSortIcon('status')}</span>
                  </th>
                  <th className="px-3 py-3">Recorded By</th>
                  <th className="px-3 py-3">Recon</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {items.map((item) => {
                  const badge = STATUS_BADGE[item.status] || { cls: 'bg-slate-100 text-slate-700', label: item.status };
                  const reconCls = RECON_BADGE[item.reconciliation_status] || RECON_BADGE.unreconciled;
                  return (
                    <tr key={`${item.source_type}-${item.id}`} className="hover:bg-[var(--bg-surface)] transition-colors">
                      <td className="px-3 py-3 font-mono font-bold text-[var(--text-primary)] whitespace-nowrap">{item.payment_id_code}</td>
                      <td className="px-3 py-3">
                        <div className="font-mono text-[var(--text-primary)]">{item.invoice_number || '—'}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{item.booking_number}</div>
                      </td>
                      <td className="px-3 py-3 font-medium text-[var(--text-primary)]">{item.counterparty_name}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {item.direction === 'outgoing' ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold"><ArrowUpRight size={12} /> Out</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold"><ArrowDownLeft size={12} /> In</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-[var(--text-primary)]">{item.currency} {item.amount.toLocaleString('en-IN')}</div>
                        {item.outstanding_amount > 0 && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">Due ₹{item.outstanding_amount.toLocaleString('en-IN')}</div>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="uppercase font-medium text-[var(--text-secondary)]">{item.payment_method.replace('_', ' ')}</div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)] max-w-[140px] truncate">{item.transaction_reference || '—'}</div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-[11px] tabular-nums">
                        <div className="text-[var(--text-primary)]">Paid: {item.payment_date ? new Date(item.payment_date).toLocaleDateString('en-IN') : '—'}</div>
                        <div className={item.is_overdue ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-[var(--text-muted)]'}>
                          Due: {item.due_date ? new Date(item.due_date).toLocaleDateString('en-IN') : '—'}{item.is_overdue ? ' (Overdue)' : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {item.failure_reason && <div className="text-[10px] text-rose-500 mt-0.5 max-w-[120px] truncate">{item.failure_reason}</div>}
                      </td>
                      <td className="px-3 py-3 text-[var(--text-secondary)] whitespace-nowrap">{item.recorded_by_name}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${reconCls}`}>
                          {item.reconciliation_status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {item.can_mutate && (
                            <>
                              <button type="button" title="Update / Add Partial Payment" onClick={() => openEditModal(item)} className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]">
                                <Edit3 size={13} />
                              </button>
                              <button type="button" title="Reconcile Payment" onClick={() => void handleReconcile(item)} disabled={reconcilingId === item.id} className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-emerald-600">
                                <ShieldCheck size={13} />
                              </button>
                              <button type="button" title="Audit History" onClick={() => void openHistory(item)} className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]">
                                <History size={13} />
                              </button>
                            </>
                          )}
                          {!item.can_mutate && item.source_type === 'shipment_receivable' && item.shipment_id && item.status !== 'paid' && (
                            <Button
                              variant="outline"
                              className="btn-compact h-7 px-2 text-[11px]"
                              onClick={() => {
                                setMarkingShipment(item);
                                setMarkMode('bank_transfer');
                                setMarkRef('');
                                setMarkNotes('');
                              }}
                            >
                              Mark Paid
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={11} className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">No payment records match selected filters.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        <div className="px-4 py-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs text-[var(--text-subtle)]">
          <span>Showing {items.length} of {total} ledger entries · Page {page} of {totalPages}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" className="btn-compact h-7 px-2.5 text-xs" disabled={page <= 1} onClick={() => void fetchLedger(page - 1)}>Prev</Button>
            <Button variant="outline" className="btn-compact h-7 px-2.5 text-xs" disabled={page >= totalPages} onClick={() => void fetchLedger(page + 1)}>Next</Button>
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      {recordOpen && (
        <PortalModal isOpen={true} onClose={() => setRecordOpen(false)} title="Record Payment">
          <form onSubmit={handleCreatePayment} className="space-y-3 p-1 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Direction</label>
                <select value={recordForm.direction} onChange={(e) => setRecordForm((f) => ({ ...f, direction: e.target.value as any }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="incoming">Incoming (Customer Receipt)</option>
                  <option value="outgoing">Outgoing (Vendor Bill Payment)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Status</label>
                <select value={recordForm.status} onChange={(e) => setRecordForm((f) => ({ ...f, status: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="paid">Paid</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="pending">Pending</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Billed Amount (INR)</label>
                <input type="number" min="1" step="0.01" required value={recordForm.amount || ''} onChange={(e) => setRecordForm((f) => ({ ...f, amount: Number(e.target.value) }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Paid Amount Now (INR)</label>
                <input type="number" min="0" step="0.01" value={recordForm.paid_amount ?? ''} onChange={(e) => setRecordForm((f) => ({ ...f, paid_amount: Number(e.target.value) }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Counterparty (Customer / Vendor)</label>
                <input type="text" required value={recordForm.counterparty_name || ''} onChange={(e) => setRecordForm((f) => ({ ...f, counterparty_name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Invoice / Proforma Ref</label>
                <input type="text" value={recordForm.invoice_number || ''} onChange={(e) => setRecordForm((f) => ({ ...f, invoice_number: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Payment Method</label>
                <select value={recordForm.payment_method} onChange={(e) => setRecordForm((f) => ({ ...f, payment_method: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="bank_transfer">Bank Transfer / NEFT / RTGS</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="Razorpay">Razorpay Gateway</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Due Date</label>
                <input type="date" value={recordForm.due_date || ''} onChange={(e) => setRecordForm((f) => ({ ...f, due_date: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Transaction Reference / UTR (Required when marking Paid)</label>
              <input type="text" value={recordForm.transaction_reference || ''} onChange={(e) => setRecordForm((f) => ({ ...f, transaction_reference: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div>
              <label className="block font-bold mb-1">Verification Evidence Note / Attachment URL</label>
              <input type="text" placeholder="UTR verification or bank slip URL" value={recordForm.evidence_note || ''} onChange={(e) => setRecordForm((f) => ({ ...f, evidence_note: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            {recordForm.status === 'failed' && (
              <div>
                <label className="block font-bold mb-1 text-rose-600">Failure Reason</label>
                <input type="text" required value={recordForm.failure_reason || ''} onChange={(e) => setRecordForm((f) => ({ ...f, failure_reason: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-rose-300 bg-[var(--bg-surface)]" />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setRecordOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingRecord}>{savingRecord ? 'Saving...' : 'Save Payment'}</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Update / Partial Payment Modal */}
      {editingItem && (
        <PortalModal isOpen={true} onClose={() => setEditingItem(null)} title={`Update ${editingItem.payment_id_code}`}>
          <form onSubmit={handleSaveUpdate} className="space-y-3 p-1 text-xs">
            <div className="p-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] flex justify-between">
              <span>Billed: <strong>₹{editingItem.amount.toLocaleString('en-IN')}</strong></span>
              <span>Paid: <strong>₹{editingItem.paid_amount.toLocaleString('en-IN')}</strong></span>
              <span>Due: <strong className="text-amber-600">₹{editingItem.outstanding_amount.toLocaleString('en-IN')}</strong></span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Add Partial Payment (INR)</label>
                <input type="number" min="0" step="0.01" max={editingItem.outstanding_amount} value={addPaidAmount} onChange={(e) => setAddPaidAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Target Status</label>
                <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="paid">Paid</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="pending">Pending</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="failed">Failed</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Transaction Reference</label>
              <input type="text" value={editRef} onChange={(e) => setEditRef(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div>
              <label className="block font-bold mb-1">Supporting Evidence / Attachment URL</label>
              <input type="text" value={editEvidence} onChange={(e) => setEditEvidence(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] mb-2" placeholder="Verification note..." />
              <input type="url" value={editAttachment} onChange={(e) => setEditAttachment(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" placeholder="https://... receipt attachment URL" />
            </div>
            <div>
              <label className="block font-bold mb-1">Failure Reason / Notes</label>
              <input type="text" value={editFailure} onChange={(e) => setEditFailure(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] mb-2" placeholder="Failure reason if failed" />
              <input type="text" value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" placeholder="Internal notes" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingUpdate}>{savingUpdate ? 'Updating...' : 'Apply Changes'}</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Mark Shipment Paid Modal */}
      {markingShipment && (
        <PortalModal isOpen={true} onClose={() => setMarkingShipment(null)} title={`Mark ${markingShipment.booking_number} Paid`}>
          <form onSubmit={handleMarkShipmentPaid} className="space-y-3 p-1 text-xs">
            <div>
              <label className="block font-bold mb-1">Payment Mode</label>
              <select value={markMode} onChange={(e) => setMarkMode(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                <option value="bank_transfer">Bank Transfer / NEFT</option>
                <option value="upi">UPI</option>
                <option value="manual_cash">Manual Cash</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Transaction Reference {markMode !== 'manual_cash' ? '(Required)' : ''}</label>
              <input type="text" required={markMode !== 'manual_cash'} value={markRef} onChange={(e) => setMarkRef(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div>
              <label className="block font-bold mb-1">Evidence Note</label>
              <input type="text" value={markNotes} onChange={(e) => setMarkNotes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setMarkingShipment(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Verify &amp; Mark Paid</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Payment History Modal */}
      {historyItem && (
        <PortalModal isOpen={true} onClose={() => setHistoryItem(null)} title={`Audit Trail · ${historyItem.payment_id_code}`}>
          <div className="p-1 space-y-2.5 text-xs max-h-80 overflow-y-auto">
            {historyLoading ? (
              <p className="text-[var(--text-muted)]">Loading audit trail...</p>
            ) : historyRows.length === 0 ? (
              <p className="text-[var(--text-muted)]">No audit events recorded.</p>
            ) : (
              historyRows.map((h, i) => (
                <div key={i} className="p-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <div className="flex justify-between font-bold text-[var(--text-primary)]">
                    <span>{h.action}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">{h.timestamp ? new Date(h.timestamp).toLocaleString('en-IN') : '—'}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">Actor: {h.actor}</p>
                  {h.details && <p className="text-[10px] font-mono text-[var(--text-muted)] mt-1 break-all">{h.details}</p>}
                </div>
              ))
            )}
          </div>
        </PortalModal>
      )}
    </div>
  );
}
