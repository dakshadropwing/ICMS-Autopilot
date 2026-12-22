'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  adminInvoiceApi,
  paymentsApi,
  ProformaInvoiceItem,
  ProformaManagementSummary,
  ProformaValidationResult,
  ProformaReferences,
  ProformaHistoryResponse,
  ProformaCreatePayload,
} from '@/lib/api';
import {
  Search,
  Loader2,
  FileText,
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Plus,
  Download,
  Printer,
  Edit3,
  CheckCircle2,
  Clock,
  XCircle,
  Send,
  History,
  ShieldCheck,
  AlertTriangle,
  DollarSign,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import PageIntro from './PageIntro';
import PortalModal from './PortalModal';

type SortKey = 'created_at' | 'invoice_number' | 'customer_name' | 'due_date' | 'grand_total' | 'workflow_status';

const WF_BADGE: Record<string, string> = {
  draft:                 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  pending_review:        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
  pending_approval:      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-400 dark:border-indigo-500/20',
  corrections_requested: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/10 dark:text-orange-400 dark:border-orange-500/20',
  approved:              'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
  sent:                  'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-400 dark:border-sky-500/20',
  rejected:              'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
  cancelled:             'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700',
  expired:               'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
};

const PAY_BADGE: Record<string, string> = {
  paid:           'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  partially_paid: 'bg-sky-500/10 text-sky-700 dark:text-sky-400',
  unpaid:         'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  overdue:        'bg-rose-500/10 text-rose-700 dark:text-rose-400',
};

const EMPTY_BUCKET = { count: 0, amount_inr: 0 };
const EMPTY_SUMMARY: ProformaManagementSummary = {
  total_invoices: 0,
  total_amount_inr: 0,
  draft: EMPTY_BUCKET,
  pending_review: EMPTY_BUCKET,
  pending_approval: EMPTY_BUCKET,
  approved: EMPTY_BUCKET,
  sent: EMPTY_BUCKET,
  partially_paid: EMPTY_BUCKET,
  paid: EMPTY_BUCKET,
  rejected: EMPTY_BUCKET,
  expired: EMPTY_BUCKET,
  overdue: EMPTY_BUCKET,
};

export default function InvoicesSection() {
  const [items, setItems] = useState<ProformaInvoiceItem[]>([]);
  const [summary, setSummary] = useState<ProformaManagementSummary>(EMPTY_SUMMARY);
  const [refs, setRefs] = useState<ProformaReferences>({ customers: [], quotations: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Filters, sorting, pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [sortBy, setSortBy] = useState<SortKey>('created_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Create / Edit Commercial Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<ProformaInvoiceItem | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formState, setFormState] = useState<ProformaCreatePayload>({
    customer_id: undefined,
    quotation_id: undefined,
    invoice_number: '',
    due_date: '',
    customer_name: '',
    customer_email: '',
    origin: 'India',
    destination: 'United Kingdom',
    service_description: 'Express Air Freight',
    items: [{ description: 'Express Freight Service', hsn_code: '996812', quantity: 1, unit: 'SHPT', unit_value: 2500 }],
    additional_charges: 0,
    discount_amount: 0,
    tax_rate: 18,
    currency: 'INR',
    payment_terms: 'Net 15 Days',
    bank_details: '',
    commercial_conditions: '',
  });
  const [lookupWeight, setLookupWeight] = useState('2.0');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [pricingOptions, setPricingOptions] = useState<Array<{
    courier_name: string; carrier_code: string; service_name: string; base_rate: number; fuel_surcharge: number; gst: number; total: number;
  }>>([]);

  // Review / Validation / Workflow / Payment / History Modals
  const [reviewItem, setReviewItem] = useState<ProformaInvoiceItem | null>(null);
  const [validationRes, setValidationRes] = useState<ProformaValidationResult | null>(null);
  const [workflowReason, setWorkflowReason] = useState('');
  const [workflowBusy, setWorkflowBusy] = useState(false);

  const [payModalItem, setPayModalItem] = useState<ProformaInvoiceItem | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [payEvidence, setPayEvidence] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const [historyData, setHistoryData] = useState<ProformaHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const fmtCurr = (n: number, cur = 'INR') => `${cur === 'INR' ? '₹' : `${cur} `}${(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  const fetchManagement = useCallback(async (targetPage = page) => {
    setLoading(true);
    setError(null);
    try {
      const res = await adminInvoiceApi.getManagement({
        search: search || undefined,
        workflow_status: statusFilter,
        payment_status: paymentFilter,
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
      setError(err?.message || 'Unable to load proforma invoices.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, paymentFilter, sortBy, sortDir, page]);

  useEffect(() => {
    void fetchManagement(1);
  }, [search, statusFilter, paymentFilter, sortBy, sortDir]);

  useEffect(() => {
    adminInvoiceApi.getReferences().then(setRefs).catch(() => {});
  }, []);

  const handleSort = (col: SortKey) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const renderSort = (col: SortKey) => {
    if (sortBy !== col) return <ArrowUpDown size={11} className="opacity-50" />;
    return sortDir === 'asc' ? <ArrowUp size={11} className="text-[var(--brand-primary)]" /> : <ArrowDown size={11} className="text-[var(--brand-primary)]" />;
  };

  const openCreateModal = () => {
    setEditingDraft(null);
    setPricingOptions([]);
    setFormState({
      customer_id: undefined,
      quotation_id: undefined,
      invoice_number: '',
      due_date: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
      customer_name: '',
      customer_email: '',
      origin: 'India',
      destination: 'United Kingdom',
      service_description: 'Express Air Freight',
      items: [{ description: 'Express Freight Service', hsn_code: '996812', quantity: 1, unit: 'SHPT', unit_value: 2500 }],
      additional_charges: 0,
      discount_amount: 0,
      tax_rate: 18,
      currency: 'INR',
      payment_terms: 'Net 15 Days',
      bank_details: '',
      commercial_conditions: '',
    });
    setCreateOpen(true);
  };

  const openEditDraft = (item: ProformaInvoiceItem) => {
    setEditingDraft(item);
    setPricingOptions([]);
    setFormState({
      customer_id: item.customer_id || undefined,
      quotation_id: item.quotation_id || undefined,
      invoice_number: item.invoice_number,
      due_date: item.due_date || '',
      customer_name: item.customer_name,
      customer_email: item.customer_email || '',
      origin: item.origin,
      destination: item.destination,
      service_description: item.service_description,
      items: item.items?.length
        ? item.items.map((x) => ({ description: x.description, hsn_code: x.hsn_code, quantity: x.quantity || 1, unit: x.unit || 'SHPT', unit_value: x.unit_value || 0 }))
        : [{ description: item.service_description, hsn_code: '996812', quantity: 1, unit: 'SHPT', unit_value: item.subtotal || item.grand_total }],
      additional_charges: item.additional_charges || 0,
      discount_amount: item.discount_amount || 0,
      tax_rate: item.tax_rate || 18,
      currency: item.currency || 'INR',
      payment_terms: item.payment_terms || 'Net 15 Days',
      bank_details: item.bank_details || '',
      commercial_conditions: item.commercial_conditions || '',
    });
    setCreateOpen(true);
  };

  const handleSelectCustomer = (cidStr: string) => {
    const cid = Number(cidStr) || undefined;
    const c = refs.customers.find((x) => x.id === cid);
    setFormState((f) => ({
      ...f,
      customer_id: cid,
      customer_name: c ? (c.company || c.name) : f.customer_name,
      customer_email: c ? c.email : f.customer_email,
    }));
  };

  const handleSelectQuotation = (qidStr: string) => {
    const qid = Number(qidStr) || undefined;
    const q = refs.quotations.find((x) => x.id === qid);
    if (!q) {
      setFormState((f) => ({ ...f, quotation_id: undefined }));
      return;
    }
    const cust = refs.customers.find((c) => c.id === q.customer_id);
    setFormState((f) => ({
      ...f,
      quotation_id: q.id,
      customer_id: q.customer_id || f.customer_id,
      customer_name: cust ? (cust.company || cust.name) : f.customer_name,
      customer_email: cust ? cust.email : f.customer_email,
      origin: q.origin_country,
      destination: q.destination_country,
      service_description: `${q.courier_name || 'Carrier'} ${q.service_name || 'Express'} (${q.chargeable_weight}kg)`,
      items: [{
        description: `${q.courier_name || 'Carrier'} ${q.service_name || 'Express'} (${q.origin_country} -> ${q.destination_country})`,
        hsn_code: '996812',
        quantity: 1,
        unit: 'SHPT',
        unit_value: q.base_rate,
      }],
      additional_charges: Number(((q.fuel_surcharge || 0) + (q.insurance_amount || 0)).toFixed(2)),
      discount_amount: q.discount_amount || 0,
      tax_amount: q.gst_amount,
      currency: q.currency || 'INR',
      commercial_conditions: q.commercial_terms || f.commercial_conditions,
    }));
  };

  const handlePricingLookup = async () => {
    setLookupLoading(true);
    try {
      const res = await adminInvoiceApi.pricingLookup({
        origin_country: formState.origin || 'India',
        destination_country: formState.destination || 'United Kingdom',
        actual_weight: Number(lookupWeight) || 2.0,
      });
      setPricingOptions(res.options || []);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Pricing Console lookup failed' });
    } finally {
      setLookupLoading(false);
    }
  };

  const applyPricingOption = (opt: { courier_name: string; carrier_code: string; service_name: string; base_rate: number; fuel_surcharge: number; gst: number; total: number }) => {
    setFormState((f) => ({
      ...f,
      carrier_code: opt.carrier_code,
      carrier_service: opt.service_name,
      service_description: `${opt.courier_name} ${opt.service_name} (${f.origin} -> ${f.destination})`,
      items: [{
        description: `${opt.courier_name} ${opt.service_name} Freight (${lookupWeight} kg)`,
        hsn_code: '996812',
        quantity: 1,
        unit: 'SHPT',
        unit_value: opt.base_rate,
      }],
      additional_charges: opt.fuel_surcharge,
      tax_amount: opt.gst,
    }));
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    setBanner(null);
    try {
      if (editingDraft) {
        await adminInvoiceApi.updateCommercial(editingDraft.id, formState);
        setBanner({ kind: 'ok', text: `Updated draft ${editingDraft.invoice_number}.` });
      } else {
        const created = await adminInvoiceApi.createCommercial(formState);
        setBanner({ kind: 'ok', text: `Created Proforma Invoice ${created.invoice_number} (Draft).` });
      }
      setCreateOpen(false);
      await fetchManagement(1);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to save proforma invoice' });
    } finally {
      setSavingForm(false);
    }
  };

  const openReviewDrawer = async (item: ProformaInvoiceItem) => {
    setReviewItem(item);
    setWorkflowReason('');
    setValidationRes(null);
    if (item.invoice_id) {
      try {
        const res = await adminInvoiceApi.validate(item.invoice_id);
        setValidationRes(res);
      } catch {}
    }
  };

  const runWorkflow = async (
    action: 'submit_review' | 'submit_approval' | 'approve' | 'request_corrections' | 'reject' | 'mark_sent' | 'revise' | 'cancel',
  ) => {
    if (!reviewItem?.invoice_id) return;
    setWorkflowBusy(true);
    try {
      const updated = await adminInvoiceApi.transitionWorkflow(reviewItem.invoice_id, action, workflowReason || undefined);
      setReviewItem(updated);
      setBanner({ kind: 'ok', text: `${updated.invoice_number}: ${updated.workflow_status}` });
      await fetchManagement(page);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || `Action ${action} failed` });
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleDownloadPdf = async (item: ProformaInvoiceItem) => {
    setDownloadingId(item.id);
    try {
      if (item.invoice_type === 'commercial_proforma' || !item.shipment_id) {
        await adminInvoiceApi.downloadCommercialPdf(item.id, `Proforma_Invoice_${item.invoice_number}.pdf`);
      } else {
        await adminInvoiceApi.downloadPdf(item.shipment_id, `Proforma_Invoice_${item.booking_number || item.invoice_number}.pdf`);
      }
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to download PDF' });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleExportCsv = async () => {
    try {
      const blob = await adminInvoiceApi.exportCsv({
        search: search || undefined,
        workflow_status: statusFilter,
        payment_status: paymentFilter,
        sort_by: sortBy,
        sort_dir: sortDir,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `proforma_invoices_${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'CSV export failed' });
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalItem?.invoice_id) return;
    setSavingPay(true);
    try {
      const amt = Number(payAmount);
      const key = `inv-pay-${payModalItem.invoice_id}-${Date.now()}`;
      await paymentsApi.recordPayment({
        direction: 'incoming',
        amount: amt,
        paid_amount: amt,
        invoice_id: payModalItem.invoice_id,
        invoice_number: payModalItem.invoice_number,
        customer_id: payModalItem.customer_id || undefined,
        counterparty_name: payModalItem.customer_name,
        payment_method: payMethod,
        transaction_reference: payRef || undefined,
        evidence_note: payEvidence || 'Recorded from Proforma Invoice Console',
        status: 'paid',
      }, key);
      setPayModalItem(null);
      setBanner({ kind: 'ok', text: `Payment INR ${amt.toLocaleString('en-IN')} recorded against ${payModalItem.invoice_number}.` });
      await fetchManagement(page);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Failed to record invoice payment' });
    } finally {
      setSavingPay(false);
    }
  };

  const openHistory = async (item: ProformaInvoiceItem) => {
    if (!item.invoice_id) return;
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const res = await adminInvoiceApi.getHistory(item.invoice_id);
      setHistoryData(res);
    } catch (err: any) {
      setBanner({ kind: 'err', text: err?.message || 'Could not load invoice history' });
    } finally {
      setHistoryLoading(false);
    }
  };

  const summaryTiles: Array<{ key: string; label: string; count: number; total: number }> = [
    { key: 'all', label: 'Total Invoices', count: summary.total_invoices, total: summary.total_amount_inr },
    { key: 'draft', label: 'Draft', count: summary.draft.count, total: summary.draft.amount_inr },
    { key: 'pending_review', label: 'Pending Review', count: summary.pending_review.count, total: summary.pending_review.amount_inr },
    { key: 'pending_approval', label: 'Pending Approval', count: summary.pending_approval.count, total: summary.pending_approval.amount_inr },
    { key: 'approved', label: 'Approved', count: summary.approved.count, total: summary.approved.amount_inr },
    { key: 'sent', label: 'Sent', count: summary.sent.count, total: summary.sent.amount_inr },
    { key: 'partially_paid', label: 'Partially Paid', count: summary.partially_paid.count, total: summary.partially_paid.amount_inr },
    { key: 'paid', label: 'Paid', count: summary.paid.count, total: summary.paid.amount_inr },
    { key: 'rejected', label: 'Rejected', count: summary.rejected.count, total: summary.rejected.amount_inr },
    { key: 'expired', label: 'Expired', count: summary.expired.count, total: summary.expired.amount_inr },
  ];

  return (
    <div className="crm-smooth flex flex-col gap-6 pb-14">
      <PageIntro
        icon={FileText}
        title="Proforma Invoices & Billing Lifecycle"
        description="Create from Pricing Console or quotations, validate, approve, generate PDFs, and track synchronized settlements."
        stat={`${summary.total_invoices} invoices · ${summary.overdue.count} overdue`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="btn-compact h-9 px-3 gap-1.5 text-xs" onClick={() => void fetchManagement(page)} disabled={loading}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
            </Button>
            <Button variant="outline" className="btn-compact h-9 px-3 gap-1.5 text-xs" onClick={() => void handleExportCsv()}>
              <Download size={13} /> Export CSV
            </Button>
            <Button variant="primary" className="btn-compact h-9 px-3.5 gap-1.5 text-xs font-bold" onClick={openCreateModal}>
              <Plus size={14} /> Create Proforma Invoice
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

      {/* 10 Status Dashboard Strip (Counts + Totals) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)]">
        {summaryTiles.map((t) => {
          const active = statusFilter === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusFilter(t.key)}
              className={`bg-[var(--bg-card)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface)] ${active ? 'ring-2 ring-inset ring-[var(--brand-primary)]' : ''}`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)] truncate">{t.label}</div>
              <div className="text-lg font-black text-[var(--text-primary)] tabular-nums mt-0.5">{t.count}</div>
              <div className="text-[10px] font-mono text-[var(--text-secondary)] truncate">{fmtCurr(t.total)}</div>
            </button>
          );
        })}
      </div>

      {/* Filters & Table Card */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] overflow-hidden">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search invoice #, customer, AWB, booking, service..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]"
            />
          </div>
          <select aria-label="Invoice Status Filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs">
            <option value="all">All Lifecycle Stages</option>
            <option value="draft">Draft</option>
            <option value="pending_review">Pending Review</option>
            <option value="pending_approval">Pending Approval</option>
            <option value="corrections_requested">Corrections Requested</option>
            <option value="approved">Approved</option>
            <option value="sent">Sent</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="paid">Paid</option>
            <option value="rejected">Rejected</option>
            <option value="expired">Expired</option>
            <option value="overdue">Overdue</option>
          </select>
          <select aria-label="Invoice Payment Filter" value={paymentFilter} onChange={(e) => setPaymentFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-xs">
            <option value="all">All Payment Statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="paid">Paid</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>

        {error && (
          <div className="p-4 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs flex justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => void fetchManagement(page)} className="underline">Retry</button>
          </div>
        )}

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] gap-2">
            <Loader2 className="animate-spin text-[var(--brand-primary)]" size={24} />
            <span className="text-xs">Loading Proforma Invoices...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[82rem] text-left text-xs">
              <thead className="border-b border-[var(--border-soft)] bg-[var(--bg-surface)] text-[11px] uppercase tracking-wider text-[var(--text-subtle)]">
                <tr>
                  <th onClick={() => handleSort('invoice_number')} className="px-3 py-3 cursor-pointer"><span className="inline-flex items-center gap-1">Invoice # {renderSort('invoice_number')}</span></th>
                  <th onClick={() => handleSort('customer_name')} className="px-3 py-3 cursor-pointer"><span className="inline-flex items-center gap-1">Customer (ID) {renderSort('customer_name')}</span></th>
                  <th className="px-3 py-3">Quote / Lead / BK</th>
                  <th onClick={() => handleSort('due_date')} className="px-3 py-3 cursor-pointer"><span className="inline-flex items-center gap-1">Dates {renderSort('due_date')}</span></th>
                  <th className="px-3 py-3">Service Details</th>
                  <th className="px-3 py-3 text-right">Sub / Add / Tax</th>
                  <th onClick={() => handleSort('grand_total')} className="px-3 py-3 text-right cursor-pointer"><span className="inline-flex items-center gap-1">Total / Paid / Due {renderSort('grand_total')}</span></th>
                  <th className="px-3 py-3">Cur</th>
                  <th onClick={() => handleSort('workflow_status')} className="px-3 py-3 cursor-pointer"><span className="inline-flex items-center gap-1">Status &amp; Approval {renderSort('workflow_status')}</span></th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {items.map((item) => {
                  const wfCls = WF_BADGE[item.workflow_status] || WF_BADGE.draft;
                  const payCls = PAY_BADGE[item.payment_status] || PAY_BADGE.unpaid;
                  const isPdfReady = item.status === 'confirmed' || item.workflow_status === 'approved' || item.workflow_status === 'sent';
                  return (
                    <tr key={`${item.invoice_type}-${item.id}`} className="hover:bg-[var(--bg-surface)] transition-colors">
                      <td className="px-3 py-3 font-mono font-bold text-[var(--text-primary)] whitespace-nowrap">
                        <div>{item.invoice_number}</div>
                        <div className="text-[10px] font-normal text-[var(--text-muted)]">v{item.version} · {item.invoice_type === 'commercial_proforma' ? 'Commercial' : 'Customs'}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{item.customer_name}</div>
                        <div className="text-[10px] font-mono text-[var(--text-muted)]">{item.customer_id ? `CUST-${item.customer_id}` : 'Walk-in'}</div>
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
                        {item.quotation_id ? `Quote #${item.quotation_id}` : item.lead_id ? `Lead #${item.lead_id}` : (item.booking_number || 'Direct')}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-[11px] tabular-nums">
                        <div>Inv: {item.invoice_date}</div>
                        <div className={item.is_overdue ? 'text-rose-600 font-bold' : 'text-[var(--text-muted)]'}>
                          Due: {item.due_date || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-3 max-w-[180px]">
                        <div className="truncate font-medium text-[var(--text-primary)]">{item.service_description}</div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">{item.origin} → {item.destination}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-[11px] whitespace-nowrap">
                        <div>Sub: {item.subtotal.toLocaleString('en-IN')}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">+{item.additional_charges.toLocaleString('en-IN')} · Tax {item.tax_amount.toLocaleString('en-IN')}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-[var(--text-primary)]">{fmtCurr(item.grand_total, item.currency)}</div>
                        <div className="text-[10px] text-emerald-600">Paid: {item.paid_amount.toLocaleString('en-IN')}</div>
                        {item.outstanding_amount > 0 && <div className="text-[10px] text-amber-600 font-semibold">Due: {item.outstanding_amount.toLocaleString('en-IN')}</div>}
                      </td>
                      <td className="px-3 py-3 font-mono text-[11px]">{item.currency}</td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${wfCls}`}>
                            {item.workflow_status.replace('_', ' ')}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-[var(--text-muted)] capitalize">Appr: {item.approval_status}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${payCls}`}>{item.payment_status.replace('_', ' ')}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {item.invoice_id && (
                            <>
                              <button type="button" title="Review, Validate & Approve" onClick={() => void openReviewDrawer(item)} className="px-2 py-1 rounded border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px] font-semibold">
                                Manage
                              </button>
                              {item.invoice_type === 'commercial_proforma' && ['draft', 'pending_review', 'corrections_requested'].includes(item.workflow_status) && (
                                <button type="button" title="Edit Draft" onClick={() => openEditDraft(item)} className="p-1.5 rounded hover:bg-[var(--bg-hover)]">
                                  <Edit3 size={13} />
                                </button>
                              )}
                              {item.outstanding_amount > 0 && !['rejected', 'cancelled'].includes(item.workflow_status) && (
                                <button type="button" title="Record Payment" onClick={() => { setPayModalItem(item); setPayAmount(String(item.outstanding_amount)); setPayRef(''); setPayEvidence(''); }} className="p-1.5 rounded hover:bg-[var(--bg-hover)] text-emerald-600">
                                  <DollarSign size={13} />
                                </button>
                              )}
                              <button type="button" title="Revision & Audit History" onClick={() => void openHistory(item)} className="p-1.5 rounded hover:bg-[var(--bg-hover)]">
                                <History size={13} />
                              </button>
                            </>
                          )}
                          {item.shipment_id && (
                            <Link href={`/invoices/${item.shipment_id}`} title="Edit Customs Proforma" className="px-2 py-1 rounded border border-[var(--border-default)] hover:bg-[var(--bg-hover)] text-[11px]">
                              Customs
                            </Link>
                          )}
                          <button
                            type="button"
                            disabled={!isPdfReady || downloadingId === item.id}
                            onClick={() => void handleDownloadPdf(item)}
                            title={isPdfReady ? 'Download / Print Proforma PDF' : 'Approve invoice to unlock PDF'}
                            className={`p-1.5 rounded border ${isPdfReady ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50' : 'opacity-40 cursor-not-allowed border-[var(--border-default)]'}`}
                          >
                            {downloadingId === item.id ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-xs text-[var(--text-muted)]">No proforma invoices match selected criteria.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <div className="px-4 py-3 border-t border-[var(--border-soft)] flex items-center justify-between text-xs text-[var(--text-subtle)]">
          <span>Showing {items.length} of {total} invoices · Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <Button variant="outline" className="btn-compact h-7 px-2.5 text-xs" disabled={page <= 1} onClick={() => void fetchManagement(page - 1)}>Prev</Button>
            <Button variant="outline" className="btn-compact h-7 px-2.5 text-xs" disabled={page >= totalPages} onClick={() => void fetchManagement(page + 1)}>Next</Button>
          </div>
        </div>
      </div>

      {/* Create / Edit Commercial Proforma Modal */}
      {createOpen && (
        <PortalModal isOpen={true} onClose={() => setCreateOpen(false)} title={editingDraft ? `Edit Draft · ${editingDraft.invoice_number}` : 'Create Proforma Invoice'} maxWidth="max-w-3xl">
          <form onSubmit={handleSaveInvoice} className="space-y-4 p-1 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Existing Customer</label>
                <select value={formState.customer_id || ''} onChange={(e) => handleSelectCustomer(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="">-- Custom / Select Customer --</option>
                  {refs.customers.map((c) => <option key={c.id} value={c.id}>{c.company || c.name} ({c.email})</option>)}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Approved / Active Quotation (Optional)</label>
                <select value={formState.quotation_id || ''} onChange={(e) => handleSelectQuotation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="">-- Manual / Pricing Console --</option>
                  {refs.quotations.map((q) => <option key={q.id} value={q.id}>{q.quote_number} · {q.destination_country} ({q.currency} {q.final_total})</option>)}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-bold mb-1">Customer Name *</label>
                <input type="text" required value={formState.customer_name || ''} onChange={(e) => setFormState((f) => ({ ...f, customer_name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Origin</label>
                <input type="text" value={formState.origin || ''} onChange={(e) => setFormState((f) => ({ ...f, origin: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Destination *</label>
                <input type="text" required value={formState.destination || ''} onChange={(e) => setFormState((f) => ({ ...f, destination: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>

            {/* Live Pricing Console Lookup Strip */}
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-primary)]">Pricing Console Authoritative Tariff Lookup</span>
                <div className="flex items-center gap-2">
                  <input type="number" step="0.5" min="0.5" value={lookupWeight} onChange={(e) => setLookupWeight(e.target.value)} className="w-20 px-2 py-1 rounded border border-[var(--border-default)] bg-[var(--bg-card)]" placeholder="kg" />
                  <Button type="button" variant="outline" className="btn-compact h-7 px-2.5 text-[11px]" onClick={() => void handlePricingLookup()} disabled={lookupLoading}>
                    {lookupLoading ? 'Fetching...' : 'Fetch Pricing Console Rates'}
                  </Button>
                </div>
              </div>
              {pricingOptions.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {pricingOptions.slice(0, 4).map((o, idx) => (
                    <button key={idx} type="button" onClick={() => applyPricingOption(o)} className="px-2.5 py-1 rounded border border-[var(--border-strong)] bg-[var(--bg-card)] hover:border-[var(--brand-primary)] text-[11px]">
                      <strong>{o.courier_name}</strong> ({o.service_name}): ₹{o.total.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold mb-1">Service Description *</label>
              <input type="text" required value={formState.service_description || ''} onChange={(e) => setFormState((f) => ({ ...f, service_description: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold">Itemised Charges</span>
                <button type="button" onClick={() => setFormState((f) => ({ ...f, items: [...f.items, { description: 'Handling / Documentation', hsn_code: '996812', quantity: 1, unit: 'SHPT', unit_value: 0 }] }))} className="text-[11px] font-bold text-[var(--brand-primary)] hover:underline">+ Add Line</button>
              </div>
              {formState.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input type="text" required placeholder="Description" value={it.description} onChange={(e) => setFormState((f) => ({ ...f, items: f.items.map((x, j) => j === idx ? { ...x, description: e.target.value } : x) }))} className="col-span-6 px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
                  <input type="number" min="1" step="0.1" required value={it.quantity} onChange={(e) => setFormState((f) => ({ ...f, items: f.items.map((x, j) => j === idx ? { ...x, quantity: Number(e.target.value) } : x) }))} className="col-span-2 px-2 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
                  <input type="number" min="0" step="0.01" required value={it.unit_value} onChange={(e) => setFormState((f) => ({ ...f, items: f.items.map((x, j) => j === idx ? { ...x, unit_value: Number(e.target.value) } : x) }))} className="col-span-3 px-2 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
                  {formState.items.length > 1 && (
                    <button type="button" onClick={() => setFormState((f) => ({ ...f, items: f.items.filter((_, j) => j !== idx) }))} className="col-span-1 text-rose-500"><Trash2 size={13} /></button>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div>
                <label className="block font-bold mb-1">Additional Charges</label>
                <input type="number" min="0" step="0.01" value={formState.additional_charges ?? 0} onChange={(e) => setFormState((f) => ({ ...f, additional_charges: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Discount</label>
                <input type="number" min="0" step="0.01" value={formState.discount_amount ?? 0} onChange={(e) => setFormState((f) => ({ ...f, discount_amount: Number(e.target.value) }))} className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Tax Rate (%)</label>
                <input type="number" min="0" step="0.1" value={formState.tax_rate ?? 18} onChange={(e) => setFormState((f) => ({ ...f, tax_rate: Number(e.target.value), tax_amount: undefined }))} className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Currency / Due Date</label>
                <input type="date" value={formState.due_date || ''} onChange={(e) => setFormState((f) => ({ ...f, due_date: e.target.value }))} className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Bank / Payment Details</label>
                <input type="text" value={formState.bank_details || ''} onChange={(e) => setFormState((f) => ({ ...f, bank_details: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" placeholder="Bank name, A/C, IFSC, UPI" />
              </div>
              <div>
                <label className="block font-bold mb-1">Commercial Terms &amp; Payment Terms</label>
                <input type="text" value={formState.commercial_conditions || ''} onChange={(e) => setFormState((f) => ({ ...f, commercial_conditions: e.target.value }))} className="w-full px-3 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" placeholder="Net 15 Days, freight subject to..." />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingForm}>{savingForm ? 'Saving...' : editingDraft ? 'Update Draft' : 'Create Draft Invoice'}</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Review, Validation & Workflow Modal */}
      {reviewItem && (
        <PortalModal isOpen={true} onClose={() => setReviewItem(null)} title={`Manage Proforma · ${reviewItem.invoice_number}`} maxWidth="max-w-xl">
          <div className="space-y-4 p-1 text-xs">
            <div className="p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] flex justify-between items-center">
              <div>
                <div className="font-bold text-[var(--text-primary)]">{reviewItem.customer_name}</div>
                <div className="text-[11px] text-[var(--text-muted)]">Stage: <strong className="uppercase">{reviewItem.workflow_status}</strong> · v{reviewItem.version}</div>
              </div>
              <div className="text-right font-mono">
                <div className="font-bold text-sm">{fmtCurr(reviewItem.grand_total, reviewItem.currency)}</div>
                <div className="text-[10px] text-[var(--text-muted)]">Outstanding: {fmtCurr(reviewItem.outstanding_amount, reviewItem.currency)}</div>
              </div>
            </div>

            {validationRes && (
              <div className={`p-3 rounded-lg border ${validationRes.valid ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-rose-500/30 bg-rose-500/5'}`}>
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  <ShieldCheck size={14} className={validationRes.valid ? 'text-emerald-600' : 'text-rose-600'} />
                  {validationRes.valid ? 'Validation Passed (Math, Tax & Duplicates Verified)' : 'Validation Blocked Submission/Approval'}
                </div>
                {validationRes.errors.map((e, i) => <div key={i} className="text-rose-600 text-[11px]">• {e}</div>)}
                {validationRes.warnings.map((w, i) => <div key={i} className="text-amber-600 text-[11px]">⚠ {w}</div>)}
              </div>
            )}

            <div>
              <label className="block font-bold mb-1">Correction / Rejection / Workflow Note</label>
              <input type="text" value={workflowReason} onChange={(e) => setWorkflowReason(e.target.value)} placeholder="Required when requesting corrections or rejecting..." className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>

            <div className="flex flex-wrap gap-2">
              {['draft', 'corrections_requested'].includes(reviewItem.workflow_status) && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('submit_review')}>Submit Review</Button>
              )}
              {['draft', 'pending_review', 'corrections_requested'].includes(reviewItem.workflow_status) && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('submit_approval')}>Send for Approval</Button>
              )}
              {['draft', 'pending_review', 'pending_approval'].includes(reviewItem.workflow_status) && (
                <Button variant="primary" disabled={workflowBusy} onClick={() => void runWorkflow('approve')}>
                  <CheckCircle2 size={13} className="mr-1" /> Approve
                </Button>
              )}
              {['pending_review', 'pending_approval'].includes(reviewItem.workflow_status) && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('request_corrections')}>Request Corrections</Button>
              )}
              {!['rejected', 'cancelled'].includes(reviewItem.workflow_status) && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('reject')} className="text-rose-600">
                  <XCircle size={13} className="mr-1" /> Reject
                </Button>
              )}
              {reviewItem.workflow_status === 'approved' && (
                <Button variant="primary" disabled={workflowBusy} onClick={() => void runWorkflow('mark_sent')}>
                  <Send size={13} className="mr-1" /> Mark Sent
                </Button>
              )}
              {['approved', 'sent', 'rejected'].includes(reviewItem.workflow_status) && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('revise')}>
                  <RotateCcw size={13} className="mr-1" /> Revise Draft
                </Button>
              )}
              {reviewItem.paid_amount <= 0 && reviewItem.workflow_status !== 'cancelled' && (
                <Button variant="outline" disabled={workflowBusy} onClick={() => void runWorkflow('cancel')} className="text-zinc-600">Cancel Invoice</Button>
              )}
            </div>
          </div>
        </PortalModal>
      )}

      {/* Record Payment Sync Modal */}
      {payModalItem && (
        <PortalModal isOpen={true} onClose={() => setPayModalItem(null)} title={`Record Payment · ${payModalItem.invoice_number}`}>
          <form onSubmit={handleRecordPayment} className="space-y-3 p-1 text-xs">
            <div className="p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] flex justify-between">
              <span>Total: <strong>{fmtCurr(payModalItem.grand_total, payModalItem.currency)}</strong></span>
              <span>Outstanding: <strong className="text-amber-600">{fmtCurr(payModalItem.outstanding_amount, payModalItem.currency)}</strong></span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Amount Paid (INR)</label>
                <input type="number" min="1" step="0.01" max={payModalItem.outstanding_amount} required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full px-3 py-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Method</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <option value="bank_transfer">Bank Transfer / NEFT</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold mb-1">Transaction Reference / UTR *</label>
              <input type="text" required value={payRef} onChange={(e) => setPayRef(e.target.value)} className="w-full px-3 py-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div>
              <label className="block font-bold mb-1">Verification Evidence Note</label>
              <input type="text" value={payEvidence} onChange={(e) => setPayEvidence(e.target.value)} className="w-full px-3 py-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPayModalItem(null)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={savingPay}>{savingPay ? 'Recording...' : 'Record & Sync Balance'}</Button>
            </div>
          </form>
        </PortalModal>
      )}

      {/* Revisions & Audit History Modal */}
      {(historyLoading || historyData) && (
        <PortalModal isOpen={true} onClose={() => { setHistoryData(null); setHistoryLoading(false); }} title={historyData ? `History & Payments · ${historyData.invoice.invoice_number}` : 'Loading History...'} maxWidth="max-w-2xl">
          <div className="space-y-4 p-1 text-xs max-h-96 overflow-y-auto">
            {historyLoading ? (
              <p className="text-[var(--text-muted)]">Loading revisions, payments &amp; audit trail...</p>
            ) : historyData && (
              <>
                <div>
                  <h4 className="font-bold uppercase tracking-wider text-[11px] mb-2">Linked Payments ({historyData.payments.length})</h4>
                  {historyData.payments.length === 0 ? <p className="text-[var(--text-muted)]">No payments recorded yet.</p> : (
                    <div className="space-y-1.5">
                      {historyData.payments.map((p) => (
                        <div key={p.id} className="p-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] flex justify-between">
                          <span><strong>{p.payment_reference}</strong> ({p.payment_method}) · Ref: {p.transaction_id || '—'}</span>
                          <span className="font-bold text-emerald-600">₹{p.paid_amount.toLocaleString('en-IN')} ({p.status})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h4 className="font-bold uppercase tracking-wider text-[11px] mb-2">Revision History ({historyData.revisions.length})</h4>
                  <div className="space-y-1.5">
                    {historyData.revisions.map((r) => (
                      <div key={r.id} className="p-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]">
                        <div className="flex justify-between font-bold">
                          <span>v{r.version} · {r.workflow_status}</span>
                          <span className="text-[10px] text-[var(--text-muted)]">{r.created_at ? new Date(r.created_at).toLocaleString('en-IN') : ''}</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">{r.actor_email}: {r.change_summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </PortalModal>
      )}
    </div>
  );
}
