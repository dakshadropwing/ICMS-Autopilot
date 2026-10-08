'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  vendorBillsApi, 
  VendorBill, 
  VendorBillSummary, 
  VendorBillCreate, 
  VendorBillPaymentCreate,
  VendorSummaryItem 
} from '@/lib/api';
import { 
  Landmark, 
  Plus, 
  Search, 
  Filter, 
  RotateCcw, 
  Download, 
  FileText, 
  CreditCard, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  Calendar, 
  DollarSign, 
  Eye, 
  Upload, 
  X, 
  Trash2, 
  Edit3, 
  ExternalLink,
  ChevronRight,
  TrendingUp,
  Building2,
  Package,
  Layers,
  ArrowUpDown,
  RefreshCw,
  Loader2,
  Check,
  Receipt
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const VENDOR_OPTIONS = [
  { code: 'FEDEX', name: 'FedEx Express', color: 'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-500/30' },
  { code: 'DHL', name: 'DHL Express', color: 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30' },
  { code: 'ARAMEX', name: 'Aramex International', color: 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30' },
  { code: 'ATLANTIC', name: 'Atlantic Courier', color: 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-500/30' },
  { code: 'SKYNET', name: 'SkyNet Worldwide', color: 'bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30' },
  { code: 'UPS', name: 'UPS Express', color: 'bg-amber-900/10 dark:bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-900/20 dark:border-amber-500/30' },
  { code: 'CUSTOM', name: 'Other Dealer / Linehaul Vendor', color: 'bg-gray-100 dark:bg-white/5 text-gray-800 dark:text-white border-gray-300 dark:border-white/15' },
];

const PAYMENT_METHODS = [
  { id: 'bank_transfer', label: 'Bank Transfer / Wire' },
  { id: 'neft_rtgs', label: 'NEFT / RTGS' },
  { id: 'upi', label: 'Direct UPI / QR' },
  { id: 'cheque', label: 'Corporate Cheque' },
  { id: 'corporate_card', label: 'Corporate Card' },
  { id: 'cash', label: 'Cash Disbursement' },
];

export default function VendorBillsPage() {
  const [bills, setBills] = useState<VendorBill[]>([]);
  const [summary, setSummary] = useState<VendorBillSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [selectedVendor, setSelectedVendor] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totalCount, setTotalCount] = useState<number>(0);

  // Modals & Drawers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [activeBill, setActiveBill] = useState<VendorBill | null>(null);
  const [showDetailDrawer, setShowDetailDrawer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Create Bill Form State
  const [newBill, setNewBill] = useState<{
    vendor_code: string;
    vendor_name: string;
    bill_number: string;
    bill_date: string;
    due_date: string;
    period_start: string;
    period_end: string;
    subtotal: number | '';
    tax_amount: number | '';
    other_charges: number | '';
    total_amount: number | '';
    initial_paid_amount: number | '';
    payment_method: string;
    payment_reference: string;
    attachment_url: string;
    attachment_name: string;
    notes: string;
    awb_count: number | '';
  }>({
    vendor_code: 'FEDEX',
    vendor_name: 'FedEx Express',
    bill_number: '',
    bill_date: new Date().toISOString().split('T')[0],
    due_date: '',
    period_start: '',
    period_end: '',
    subtotal: '',
    tax_amount: '',
    other_charges: '',
    total_amount: '',
    initial_paid_amount: '',
    payment_method: 'bank_transfer',
    payment_reference: '',
    attachment_url: '',
    attachment_name: '',
    notes: '',
    awb_count: '',
  });

  // Payment Form State
  const [paymentData, setPaymentData] = useState<{
    amount_paid: number | '';
    payment_method: string;
    transaction_reference: string;
    payment_date: string;
    receipt_attachment_url: string;
    notes: string;
  }>({
    amount_paid: '',
    payment_method: 'bank_transfer',
    transaction_reference: '',
    payment_date: new Date().toISOString().split('T')[0],
    receipt_attachment_url: '',
    notes: '',
  });

  // Fetch summary and bill list
  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      const [sumRes, listRes] = await Promise.all([
        vendorBillsApi.getSummary(),
        vendorBillsApi.list({
          vendor_code: selectedVendor !== 'ALL' ? selectedVendor : undefined,
          payment_status: selectedStatus !== 'ALL' ? selectedStatus : undefined,
          search: searchQuery.trim() || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: 25,
        }),
      ]);

      setSummary(sumRes);
      setBills(listRes.items || []);
      setTotalPages(listRes.pages || 1);
      setTotalCount(listRes.total || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to load vendor bills');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedVendor, selectedStatus, searchQuery, dateFrom, dateTo, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle vendor code change in form
  const handleVendorCodeChange = (code: string) => {
    const matched = VENDOR_OPTIONS.find(v => v.code === code);
    setNewBill(prev => ({
      ...prev,
      vendor_code: code,
      vendor_name: matched && code !== 'CUSTOM' ? matched.name : (prev.vendor_name || ''),
    }));
  };

  // Auto calculate total in new bill form
  const handleFinancialFieldChange = (field: 'subtotal' | 'tax_amount' | 'other_charges', val: string) => {
    const num = val === '' ? '' : parseFloat(val) || 0;
    setNewBill(prev => {
      const updated = { ...prev, [field]: num };
      const s = typeof updated.subtotal === 'number' ? updated.subtotal : 0;
      const t = typeof updated.tax_amount === 'number' ? updated.tax_amount : 0;
      const o = typeof updated.other_charges === 'number' ? updated.other_charges : 0;
      const calcTotal = Math.round((s + t + o) * 100) / 100;
      return {
        ...updated,
        total_amount: calcTotal > 0 ? calcTotal : prev.total_amount,
      };
    });
  };

  // Upload bill document
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isPaymentReceipt = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingFile(true);
    try {
      const res = await vendorBillsApi.uploadDocument(file);
      if (isPaymentReceipt) {
        setPaymentData(prev => ({ ...prev, receipt_attachment_url: res.file_url }));
      } else {
        setNewBill(prev => ({
          ...prev,
          attachment_url: res.file_url,
          attachment_name: res.file_name,
        }));
      }
    } catch (err: any) {
      alert(err?.message || 'File upload failed');
    } finally {
      setUploadingFile(false);
    }
  };

  // Handle Create Bill Submit
  const handleCreateBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tot = typeof newBill.total_amount === 'number' ? newBill.total_amount : parseFloat(String(newBill.total_amount));
    if (!tot || tot <= 0) {
      alert('Total amount must be greater than zero');
      return;
    }

    setSubmitting(true);
    try {
      const payload: VendorBillCreate = {
        vendor_code: newBill.vendor_code,
        vendor_name: newBill.vendor_name || newBill.vendor_code,
        bill_number: newBill.bill_number,
        bill_date: newBill.bill_date,
        due_date: newBill.due_date || null,
        period_start: newBill.period_start || null,
        period_end: newBill.period_end || null,
        subtotal: typeof newBill.subtotal === 'number' ? newBill.subtotal : 0,
        tax_amount: typeof newBill.tax_amount === 'number' ? newBill.tax_amount : 0,
        other_charges: typeof newBill.other_charges === 'number' ? newBill.other_charges : 0,
        total_amount: tot,
        initial_paid_amount: typeof newBill.initial_paid_amount === 'number' ? newBill.initial_paid_amount : 0,
        payment_method: newBill.initial_paid_amount ? newBill.payment_method : null,
        payment_reference: newBill.initial_paid_amount ? newBill.payment_reference : null,
        attachment_url: newBill.attachment_url || null,
        attachment_name: newBill.attachment_name || null,
        notes: newBill.notes || null,
        awb_count: typeof newBill.awb_count === 'number' ? newBill.awb_count : 0,
      };

      await vendorBillsApi.create(payload);
      setShowCreateModal(false);
      // Reset form
      setNewBill({
        vendor_code: 'FEDEX',
        vendor_name: 'FedEx Express',
        bill_number: '',
        bill_date: new Date().toISOString().split('T')[0],
        due_date: '',
        period_start: '',
        period_end: '',
        subtotal: '',
        tax_amount: '',
        other_charges: '',
        total_amount: '',
        initial_paid_amount: '',
        payment_method: 'bank_transfer',
        payment_reference: '',
        attachment_url: '',
        attachment_name: '',
        notes: '',
        awb_count: '',
      });
      loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to record vendor bill');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Payment Modal
  const handleOpenPayment = (bill: VendorBill) => {
    setActiveBill(bill);
    setPaymentData({
      amount_paid: bill.balance_amount > 0 ? bill.balance_amount : '',
      payment_method: 'bank_transfer',
      transaction_reference: '',
      payment_date: new Date().toISOString().split('T')[0],
      receipt_attachment_url: '',
      notes: '',
    });
    setShowPaymentModal(true);
  };

  // Handle Payment Submit
  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBill) return;

    const amt = typeof paymentData.amount_paid === 'number' ? paymentData.amount_paid : parseFloat(String(paymentData.amount_paid));
    if (!amt || amt <= 0) {
      alert('Payment amount must be greater than zero');
      return;
    }

    setSubmitting(true);
    try {
      const payload: VendorBillPaymentCreate = {
        amount_paid: amt,
        payment_method: paymentData.payment_method,
        transaction_reference: paymentData.transaction_reference || null,
        payment_date: paymentData.payment_date,
        receipt_attachment_url: paymentData.receipt_attachment_url || null,
        notes: paymentData.notes || null,
      };

      const updated = await vendorBillsApi.recordPayment(activeBill.id, payload);
      setActiveBill(updated);
      setShowPaymentModal(false);
      loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Bill Details Slide-Over
  const handleViewDetails = async (bill: VendorBill) => {
    try {
      const fullBill = await vendorBillsApi.get(bill.id);
      setActiveBill(fullBill);
      setShowDetailDrawer(true);
    } catch {
      setActiveBill(bill);
      setShowDetailDrawer(true);
    }
  };

  // Delete bill
  const handleDeleteBill = async (billId: number) => {
    if (!confirm('Are you sure you want to delete this vendor bill record? This cannot be undone.')) {
      return;
    }
    try {
      await vendorBillsApi.delete(billId);
      if (activeBill?.id === billId) {
        setShowDetailDrawer(false);
      }
      loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to delete bill');
    }
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (!bills.length) {
      alert('No bill records to export');
      return;
    }
    const headers = ['Bill Number', 'Vendor Code', 'Vendor Name', 'Bill Date', 'Due Date', 'Subtotal', 'Tax Amount', 'Other Charges', 'Total Amount', 'Paid Amount', 'Balance Due', 'Status', 'Payment Method', 'UTR Reference', 'AWB Count', 'Notes'];
    const rows = bills.map(b => [
      `"${b.bill_number}"`,
      `"${b.vendor_code}"`,
      `"${b.vendor_name}"`,
      b.bill_date,
      b.due_date || '',
      b.subtotal || 0,
      b.tax_amount || 0,
      b.other_charges || 0,
      b.total_amount,
      b.paid_amount,
      b.balance_amount,
      b.payment_status,
      `"${b.payment_method || ''}"`,
      `"${b.payment_reference || ''}"`,
      b.awb_count || 0,
      `"${(b.notes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Vendor_Bills_Report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'paid') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
          <CheckCircle2 size={12} /> PAID
        </span>
      );
    }
    if (s === 'partially_paid') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-blue-100 text-blue-800 border border-blue-300">
          <Clock size={12} /> PARTIALLY PAID
        </span>
      );
    }
    if (s === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-red-100 text-red-800 dark:text-red-300 border border-red-300 animate-pulse">
          <AlertTriangle size={12} /> OVERDUE
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-300">
        <Clock size={12} /> UNPAID
      </span>
    );
  };

  const getVendorBadge = (code: string, name: string) => {
    const opt = VENDOR_OPTIONS.find(v => v.code === code.toUpperCase());
    const colorClass = opt?.color || 'bg-slate-100 dark:bg-white/5 text-slate-800 dark:text-white border-slate-300 dark:border-white/15';
    return (
      <div className="flex items-center gap-2">
        <span className={`px-2 py-0.5 rounded-md text-[11px] font-black tracking-wider uppercase border ${colorClass}`}>
          {code}
        </span>
        <span className="text-xs font-bold text-slate-800 dark:text-white truncate max-w-[150px]">{name}</span>
      </div>
    );
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Vendor Bills
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Track dealer invoices, cost settlements, and payment proof for FedEx, DHL, Aramex, Atlantic, SkyNet and linehaul partners.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="btn-compact"
            onClick={() => loadData(true)}
            disabled={refreshing}
            title="Refresh Data"
          >
            <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </Button>

          <Button variant="outline" className="btn-compact" onClick={handleExportCSV}>
            <Download size={14} aria-hidden="true" />
            Export CSV
          </Button>

          <Button variant="primary" className="btn-compact" onClick={() => setShowCreateModal(true)}>
            <Plus size={14} aria-hidden="true" />
            Record Vendor Bill
          </Button>
        </div>
      </header>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="@container">
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-amber-800 to-amber-700">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Billed by Dealers</span>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                    <Receipt size={16} aria-hidden="true" />
                  </span>
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                  ₹{summary.total_billed_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                <span className="mt-2 text-xs font-medium text-white/80">{summary.total_bills} total dealer invoices</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Amount Paid</span>
                  <IconChip icon={CheckCircle2} tone="brand" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  ₹{summary.total_paid_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{summary.paid_count} invoices fully settled</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-amber-50 dark:bg-amber-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Outstanding Balance Due</span>
                  <IconChip icon={Clock} tone="amber" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  ₹{summary.total_outstanding_due.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">{summary.unpaid_count + summary.partially_paid_count} pending / partial bills</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-rose-50 dark:bg-rose-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Overdue Payable</span>
                  <IconChip icon={AlertTriangle} tone="rose" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  ₹{summary.total_overdue_amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                <span className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">{summary.overdue_count} invoices past due date</span>
              </div>
            </li>
          </ul>
        </div>
      )}

      {/* Vendor Cost Breakdown Strip */}
      {summary && summary.vendor_breakdown.length > 0 && (
        <div className="premium-bezel p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <Building2 size={14} className="text-emerald-700 dark:text-emerald-300" /> Carrier / Dealer Breakdown
            </span>
            <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">Click pill to filter</span>
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedVendor('ALL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                selectedVendor === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/10 dark:hover:bg-white'
              }`}
            >
              All Vendors ({summary.total_bills})
            </button>

            {summary.vendor_breakdown.map(v => (
              <button
                key={v.vendor_code}
                type="button"
                onClick={() => setSelectedVendor(v.vendor_code)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-2 cursor-pointer border ${
                  selectedVendor === v.vendor_code
                    ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                    : 'bg-white dark:bg-[var(--bg-card)] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-300/20 dark:hover:border-white'
                }`}
              >
                <span className="uppercase">{v.vendor_code}</span>
                <span className={selectedVendor === v.vendor_code ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'}>
                  ₹{v.total_billed.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                {v.total_due > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-extrabold ${
                    selectedVendor === v.vendor_code ? 'bg-red-500 text-white' : 'bg-red-100/15 text-red-800 dark:text-red-300'
                  }`}>
                    Due: ₹{v.total_due.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Ledger Section with Filters */}
      <div className="premium-bezel overflow-hidden">
        
        {/* Controls Bar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {[
              { id: 'ALL', label: 'All Status' },
              { id: 'unpaid', label: 'Unpaid' },
              { id: 'partially_paid', label: 'Partially Paid' },
              { id: 'paid', label: 'Paid' },
              { id: 'overdue', label: 'Overdue' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setSelectedStatus(tab.id); setPage(1); }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  selectedStatus === tab.id
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/10 dark:hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search and Date Range */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="text"
                placeholder="Search Bill #, UTR, Dealer..."
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); setPage(1); }}
                className="w-full pl-9 pr-3 py-1.5 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1); }}
              className="border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
              title="From Date"
            />
            <span className="text-slate-300 dark:text-slate-400 text-xs">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setPage(1); }}
              className="border border-slate-200 dark:border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
              title="To Date"
            />

            {(selectedVendor !== 'ALL' || selectedStatus !== 'ALL' || searchQuery || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedVendor('ALL');
                  setSelectedStatus('ALL');
                  setSearchQuery('');
                  setDateFrom('');
                  setDateTo('');
                  setPage(1);
                }}
                className="p-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:bg-slate-100/5 dark:hover:bg-white transition-all"
                title="Reset Filters"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading vendor bills...</p>
          </div>
        ) : bills.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
              <Landmark size={28} />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white">No Vendor Bills Found</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchQuery || selectedVendor !== 'ALL' || selectedStatus !== 'ALL'
                ? 'No bills match your active filters. Try clearing search or vendor filters.'
                : 'No vendor invoices have been recorded yet. Click "+ Record Vendor Bill" to add your first linehaul cost.'}
            </p>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-black shadow-sm hover:bg-emerald-800 transition-all cursor-pointer"
            >
              <Plus size={14} /> Record Vendor Bill
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Vendor / Dealer</th>
                  <th className="py-3 px-4">Bill # & Date</th>
                  <th className="py-3 px-4">Shipments</th>
                  <th className="py-3 px-4 text-right">Total Invoiced</th>
                  <th className="py-3 px-4 text-right">Paid Amount</th>
                  <th className="py-3 px-4 text-right">Balance Due</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Payment Ref / UTR</th>
                  <th className="py-3 px-4 text-center">Bill Doc</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                {bills.map(bill => {
                  const percentPaid = bill.total_amount > 0 ? Math.min(100, Math.round((bill.paid_amount / bill.total_amount) * 100)) : 0;
                  return (
                    <tr key={bill.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                      <td className="py-3.5 px-4">
                        {getVendorBadge(bill.vendor_code, bill.vendor_name)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900 dark:text-white">{bill.bill_number}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                          <Calendar size={11} className="text-slate-400 dark:text-slate-500" /> {bill.bill_date}
                          {bill.due_date && <span className="text-slate-400 dark:text-slate-500">· Due {bill.due_date}</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 px-2 py-0.5 rounded-md">
                          <Package size={12} className="text-slate-500 dark:text-slate-400" /> {bill.awb_count || 1} AWB{bill.awb_count !== 1 ? 's' : ''}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900 dark:text-white">
                        ₹{bill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        {(bill.tax_amount > 0 || bill.other_charges > 0) && (
                          <div className="text-[10px] font-medium text-slate-400 dark:text-slate-500">
                            Sub: ₹{bill.subtotal.toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="font-bold text-emerald-700 dark:text-emerald-300">
                          ₹{bill.paid_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="w-16 h-1.5 bg-slate-100 dark:bg-white/5 rounded-full ml-auto mt-1 overflow-hidden">
                          <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${percentPaid}%` }} />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <span className={`font-black ${bill.balance_amount > 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-400 dark:text-slate-500'}`}>
                          ₹{bill.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {getStatusBadge(bill.payment_status)}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 font-mono text-[11px]">
                        {bill.payment_reference ? (
                          <div className="font-bold text-slate-800 dark:text-white truncate max-w-[120px]" title={bill.payment_reference}>
                            {bill.payment_reference}
                          </div>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500 italic">None</span>
                        )}
                        {bill.payment_method && (
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-sans">{bill.payment_method.replace(/_/g, ' ')}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {bill.attachment_url ? (
                          <a
                            href={bill.attachment_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 transition-all"
                            title="View Invoice PDF"
                          >
                            <FileText size={13} className="text-emerald-700 dark:text-emerald-300" />
                            <ExternalLink size={10} className="text-slate-400 dark:text-slate-500" />
                          </a>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {bill.balance_amount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenPayment(bill)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer"
                              title="Record Payment"
                            >
                              Pay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleViewDetails(bill)}
                            className="p-1.5 rounded-lg bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-600 dark:text-slate-300 transition-all cursor-pointer"
                            title="View Details & Payment Ledger"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBill(bill.id)}
                            className="p-1.5 rounded-lg bg-red-50 dark:bg-red-500/10 hover:bg-red-100/20 dark:hover:bg-red-500 text-red-600 dark:text-red-400 transition-all cursor-pointer"
                            title="Delete Bill"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Showing page {page} of {totalPages} ({totalCount} total bills)</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed font-bold"
              >
                Next
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── RECORD VENDOR BILL MODAL ─────────────────────────────────────── */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="premium-bezel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-7 space-y-6">
            
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <Landmark size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Record Vendor Bill / Invoice</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Log courier invoice received from third-party dealer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100/5 dark:hover:bg-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBillSubmit} className="space-y-4">
              
              {/* Vendor & Bill Number */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Vendor / Courier Partner *
                  </label>
                  <select
                    value={newBill.vendor_code}
                    onChange={e => handleVendorCodeChange(e.target.value)}
                    className="w-full border border-slate-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-slate-50 dark:bg-white/5 focus:outline-none focus:border-emerald-600"
                    required
                  >
                    {VENDOR_OPTIONS.map(v => (
                      <option key={v.code} value={v.code}>{v.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Vendor Invoice / Bill # *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. FDX-INV-2026-8942"
                    value={newBill.bill_number}
                    onChange={e => setNewBill(prev => ({ ...prev, bill_number: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600 uppercase"
                  />
                </div>
              </div>

              {newBill.vendor_code === 'CUSTOM' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Custom Vendor / Dealer Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Apex Global Cargo Linehaul"
                    value={newBill.vendor_name}
                    onChange={e => setNewBill(prev => ({ ...prev, vendor_name: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
              )}

              {/* Dates & Cycle */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Invoice Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={newBill.bill_date}
                    onChange={e => setNewBill(prev => ({ ...prev, bill_date: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Payment Due Date
                  </label>
                  <input
                    type="date"
                    value={newBill.due_date}
                    onChange={e => setNewBill(prev => ({ ...prev, due_date: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    AWB / Shipments Count
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 24"
                    value={newBill.awb_count}
                    onChange={e => setNewBill(prev => ({ ...prev, awb_count: e.target.value === '' ? '' : parseInt(e.target.value) || 0 }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-2xl border border-slate-200 dark:border-white/10 space-y-3">
                <p className="text-[11px] font-black text-slate-700 dark:text-slate-300 uppercase tracking-wider">Financial Breakdown (₹ INR)</p>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Subtotal (Base)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={newBill.subtotal}
                      onChange={e => handleFinancialFieldChange('subtotal', e.target.value)}
                      className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">GST / Taxes</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={newBill.tax_amount}
                      onChange={e => handleFinancialFieldChange('tax_amount', e.target.value)}
                      className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Surcharges / Fuel</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={newBill.other_charges}
                      onChange={e => handleFinancialFieldChange('other_charges', e.target.value)}
                      className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800 dark:text-white">Total Invoice Amount (₹) *</span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="1"
                    placeholder="Total Amount"
                    value={newBill.total_amount}
                    onChange={e => setNewBill(prev => ({ ...prev, total_amount: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 }))}
                    className="w-40 border-2 border-emerald-600 rounded-xl px-3.5 py-1.5 text-sm font-black text-emerald-800 dark:text-emerald-300 text-right bg-white dark:bg-[var(--bg-card)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Optional Upfront Payment Entry */}
              <div className="border border-slate-200 dark:border-white/10 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">Already Paid Any Amount for this Bill?</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-bold">Optional</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Amount Paid (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={newBill.initial_paid_amount}
                      onChange={e => setNewBill(prev => ({ ...prev, initial_paid_amount: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 }))}
                      className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">Payment Method</label>
                    <select
                      value={newBill.payment_method}
                      onChange={e => setNewBill(prev => ({ ...prev, payment_method: e.target.value }))}
                      className="w-full border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-bold bg-slate-50 dark:bg-white/5 focus:outline-none"
                    >
                      {PAYMENT_METHODS.map(m => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase mb-1">UTR / Ref #</label>
                    <input
                      type="text"
                      placeholder="e.g. UTR-9821839"
                      value={newBill.payment_reference}
                      onChange={e => setNewBill(prev => ({ ...prev, payment_reference: e.target.value }))}
                      className="premium-bezel w-full px-3 py-2 text-xs font-bold focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Upload Invoice File & Notes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Upload Vendor Bill (PDF / Scan)
                  </label>
                  <div className="relative">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e, false)}
                      className="w-full border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-medium file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-emerald-100 file:text-emerald-800"
                    />
                    {uploadingFile && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1 font-bold">
                        <Loader2 size={12} className="animate-spin" /> Uploading...
                      </span>
                    )}
                  </div>
                  {newBill.attachment_name && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-1 flex items-center gap-1">
                      <Check size={12} /> {newBill.attachment_name} uploaded
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Notes / Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. September linehaul billing with fuel surcharge"
                    value={newBill.notes}
                    onChange={e => setNewBill(prev => ({ ...prev, notes: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingFile}
                  className="px-6 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>Save Vendor Bill</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ── RECORD PAYMENT MODAL ─────────────────────────────────────────── */}
      {showPaymentModal && activeBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="premium-bezel w-full max-w-lg p-6 sm:p-7 space-y-6">
            
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <CreditCard size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">Record Payment to Vendor</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Log settlement for {activeBill.vendor_name} ({activeBill.bill_number})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100/5 dark:hover:bg-white"
              >
                <X size={18} />
              </button>
            </div>

            {/* Bill Summary Alert Banner */}
            <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-2xl border border-slate-200 dark:border-white/10 grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Total Billed</span>
                <span className="font-black text-slate-900 dark:text-white">₹{activeBill.total_amount.toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Already Paid</span>
                <span className="font-black text-emerald-700 dark:text-emerald-300">₹{activeBill.paid_amount.toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Remaining Due</span>
                <span className="font-black text-red-600 dark:text-red-400">₹{activeBill.balance_amount.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <form onSubmit={handlePaymentSubmit} className="space-y-4">
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Amount Paid (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="e.g. 25000"
                    value={paymentData.amount_paid}
                    onChange={e => setPaymentData(prev => ({ ...prev, amount_paid: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 }))}
                    className="w-full border-2 border-emerald-600 rounded-xl px-3.5 py-2.5 text-sm font-black text-emerald-800 dark:text-emerald-300 bg-white dark:bg-[var(--bg-card)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentData.payment_date}
                    onChange={e => setPaymentData(prev => ({ ...prev, payment_date: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentData.payment_method}
                    onChange={e => setPaymentData(prev => ({ ...prev, payment_method: e.target.value }))}
                    className="w-full border border-slate-200 dark:border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-slate-50 dark:bg-white/5 focus:outline-none"
                  >
                    {PAYMENT_METHODS.map(m => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    Bank Ref / UTR / Cheque # *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. UTR-20260918029"
                    value={paymentData.transaction_reference}
                    onChange={e => setPaymentData(prev => ({ ...prev, transaction_reference: e.target.value }))}
                    className="premium-bezel w-full px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-emerald-600 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Upload Bank Transfer Receipt (Optional)
                </label>
                <div className="relative">
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={e => handleFileUpload(e, true)}
                    className="w-full border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-medium file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-emerald-100 file:text-emerald-800"
                  />
                  {uploadingFile && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1 font-bold">
                      <Loader2 size={12} className="animate-spin" /> Uploading...
                    </span>
                  )}
                </div>
                {paymentData.receipt_attachment_url && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold mt-1 flex items-center gap-1">
                    <Check size={12} /> Receipt document attached
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                  Payment Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Settled via HDFC Current A/C"
                  value={paymentData.notes}
                  onChange={e => setPaymentData(prev => ({ ...prev, notes: e.target.value }))}
                  className="premium-bezel w-full px-3.5 py-2 text-xs font-medium focus:outline-none"
                />
              </div>

              <div className="pt-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingFile}
                  className="px-6 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  <span>Record Payment</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ── BILL DETAILS & PAYMENT LEDGER SLIDE-OVER DRAWER ─────────────── */}
      {showDetailDrawer && activeBill && (
        <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[var(--bg-card)] w-full max-w-xl h-full shadow-2xl p-6 sm:p-8 flex flex-col justify-between overflow-y-auto space-y-6">
            
            <div className="space-y-6">
              
              {/* Header */}
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-slate-900 dark:text-white">{activeBill.bill_number}</span>
                    {getStatusBadge(activeBill.payment_status)}
                  </div>
                  <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-1">{activeBill.vendor_name} ({activeBill.vendor_code})</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDetailDrawer(false)}
                  className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-600 rounded-xl hover:bg-slate-100/5 dark:hover:bg-white"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Financial Balance Summary Card */}
              <div className="bg-slate-50 dark:bg-white/5 rounded-2xl border border-slate-200 dark:border-white/10 p-5 space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Total Billed</span>
                    <span className="text-sm font-black text-slate-900 dark:text-white">₹{activeBill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Total Paid</span>
                    <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">₹{activeBill.paid_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase block">Balance Due</span>
                    <span className="text-sm font-black text-red-600 dark:text-red-400">₹{activeBill.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200 dark:border-white/10 grid grid-cols-2 gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block">Subtotal</span>
                    <span className="font-semibold">₹{activeBill.subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block">GST / Taxes</span>
                    <span className="font-semibold">₹{activeBill.tax_amount.toLocaleString('en-IN')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block">Bill Date</span>
                    <span className="font-semibold">{activeBill.bill_date}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block">Due Date</span>
                    <span className="font-semibold">{activeBill.due_date || 'None'}</span>
                  </div>
                </div>

                {activeBill.attachment_url && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <FileText size={14} className="text-emerald-700 dark:text-emerald-300" /> Attached Invoice Document
                    </span>
                    <a
                      href={activeBill.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900 dark:text-emerald-300 text-xs font-bold flex items-center gap-1 transition-all"
                    >
                      <Download size={12} /> Download
                    </a>
                  </div>
                )}
              </div>

              {/* Payment History / Ledger */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard size={14} className="text-emerald-700 dark:text-emerald-300" /> Payment History Ledger
                  </h4>
                  {activeBill.balance_amount > 0 && (
                    <button
                      type="button"
                      onClick={() => handleOpenPayment(activeBill)}
                      className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1 shadow-xs cursor-pointer"
                    >
                      <Plus size={12} /> Add Payment
                    </button>
                  )}
                </div>

                {(!activeBill.payments || activeBill.payments.length === 0) ? (
                  <div className="p-6 bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-2xl text-center text-xs text-slate-500 dark:text-slate-400">
                    No payment transactions logged against this bill yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeBill.payments.map((p, idx) => (
                      <div key={p.id || idx} className="premium-bezel p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-xs text-emerald-700 dark:text-emerald-300">
                            + ₹{p.amount_paid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{p.payment_date}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="uppercase font-mono font-bold text-slate-800 dark:text-white">
                            {p.transaction_reference ? `UTR: ${p.transaction_reference}` : (p.payment_method || '').replace(/_/g, ' ')}
                          </span>
                          {p.receipt_attachment_url && (
                            <a
                              href={p.receipt_attachment_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-emerald-700 dark:text-emerald-300 font-bold hover:underline flex items-center gap-0.5"
                            >
                              <FileText size={11} /> Receipt
                            </a>
                          )}
                        </div>
                        {p.notes && (
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 italic mt-0.5">{p.notes}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-between">
              <button
                type="button"
                onClick={() => handleDeleteBill(activeBill.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50/10 dark:hover:bg-red-500 text-xs font-bold transition-all"
              >
                <Trash2 size={14} /> Delete Bill
              </button>
              <button
                type="button"
                onClick={() => setShowDetailDrawer(false)}
                className="px-5 py-2 rounded-xl bg-slate-100 dark:bg-white/5 hover:bg-slate-200/10 dark:hover:bg-white text-slate-700 dark:text-slate-300 text-xs font-bold transition-all"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
