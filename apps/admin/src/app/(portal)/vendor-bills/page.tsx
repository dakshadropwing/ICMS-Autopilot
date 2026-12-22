'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { downloadCsv } from '@/lib/csv';
import { createPortal } from 'react-dom';
import { 
  vendorBillsApi, 
  VendorBill, 
  VendorBillAwbItem,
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
  CheckCircle2, CloudDownload, 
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
  Receipt,
  Copy,
  MapPin,
  Truck,
  FileSpreadsheet,
  ShieldCheck,
  Bell,
  Sparkles,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import CarrierOnboardingWorkspace from '../components/CarrierOnboardingWorkspace';
import { useAppTheme } from '@/contexts/AppThemeContext';

const VENDOR_OPTIONS = [
  { code: 'FEDEX', name: 'FedEx Express', color: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 border-purple-200' },
  { code: 'DHL', name: 'DHL Express', color: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 border-amber-300' },
  { code: 'ARAMEX', name: 'Aramex International', color: 'bg-red-50 dark:bg-red-500/15 text-red-700 border-red-200' },
  { code: 'ATLANTIC', name: 'Atlantic Courier', color: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 border-blue-200' },
  { code: 'SKYNET', name: 'SkyNet Worldwide', color: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 border-indigo-200' },
  { code: 'UPS', name: 'UPS Express', color: 'bg-amber-900/10 text-amber-900 border-amber-900/20' },
  { code: 'CUSTOM', name: 'Other Dealer / Linehaul Vendor', color: 'bg-gray-100 dark:bg-gray-500/15 dark:bg-white/10 text-gray-800 dark:text-slate-200 border-gray-300 dark:border-white/15' },
];

const CARRIER_SYNC_OPTIONS = [
  { code: 'ATLANTIC', name: 'Atlantic Courier (Partner)', badge: 'Cloud API', color: 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 border-blue-200', description: 'Auto-fetches partner consignments & carrier tracking AWBs via cloud.atlanticcourier.net integration' },
  { code: 'DHL', name: 'DHL Express', badge: 'MyDHL+ XML', color: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 border-amber-300', description: 'Aggregates dispatched international DHL Express shipments with carrier tracking numbers' },
  { code: 'FEDEX', name: 'FedEx Web Services', badge: 'REST API', color: 'bg-purple-50 dark:bg-purple-500/15 text-purple-700 border-purple-200', description: 'Aggregates dispatched FedEx consignments with master tracking numbers' },
  { code: 'UPS', name: 'UPS Worldwide Express', badge: 'OAuth 2.0', color: 'bg-amber-900/10 text-amber-900 border-amber-900/20', description: 'Pulls UPS tracking numbers & freight charges for reconciliation' },
  { code: 'SHIPROCKET', name: 'Shiprocket 3PL', badge: 'API Token', color: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 border-indigo-200', description: 'Fetches completed Shiprocket consignments & 3PL AWB numbers' },
  { code: 'ARAMEX', name: 'Aramex International', badge: 'REST API', color: 'bg-red-50 dark:bg-red-500/15 text-red-700 border-red-200', description: 'Aggregates Middle East / International linehaul shipments' },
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
  const [syncingCarrier, setSyncingCarrier] = useState(false);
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

  // Mounted state for portals
  const [mounted, setMounted] = useState(false);
  const appTheme = useAppTheme();
  useEffect(() => {
    setMounted(true);
  }, []);

  // Modals & Drawers
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [activeBill, setActiveBill] = useState<VendorBill | null>(null);
  const [showDetailDrawer, setShowDetailDrawer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Sync Carrier Bill State
  const [showSyncCarrierModal, setShowSyncCarrierModal] = useState(false);
  const [syncCarrierCode, setSyncCarrierCode] = useState('ATLANTIC');
  const [syncDays, setSyncDays] = useState(7);

  // Prompt 4 Workspace Tabs, Verify/Workflow Modal & OCR State
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'bills' | 'carriers' | 'automation'>('bills');
  const [automationAlertCount, setAutomationAlertCount] = useState<number>(0);
  const [parsingDoc, setParsingDoc] = useState<boolean>(false);
  const [workflowModalBill, setWorkflowModalBill] = useState<VendorBill | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; verification_status: string; flags: string[]; warnings: string[] } | null>(null);
  const [wfReason, setWfReason] = useState('');
  const [wfScheduleDate, setWfScheduleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [wfBusy, setWfBusy] = useState(false);
  const [billAuditLogs, setBillAuditLogs] = useState<Array<{ timestamp: string | null; action: string; actor: string; details: string | null }>>([]);

  // AWB Breakdown Modal State
  const [showAwbModal, setShowAwbModal] = useState(false);
  const [awbModalBill, setAwbModalBill] = useState<VendorBill | null>(null);
  const [awbListLoading, setAwbListLoading] = useState(false);
  const [awbItems, setAwbItems] = useState<VendorBillAwbItem[]>([]);
  const [copiedAwb, setCopiedAwb] = useState<string | null>(null);

  // Drawer Constituent AWBs State
  const [drawerAwbs, setDrawerAwbs] = useState<VendorBillAwbItem[]>([]);
  const [drawerTab, setDrawerTab] = useState<'awbs' | 'payments'>('awbs');
  const [drawerAwbsLoading, setDrawerAwbsLoading] = useState(false);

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
    service_reference?: string;
    workflow_status?: string;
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
        service_reference: newBill.service_reference || null,
        workflow_status: newBill.workflow_status || 'draft',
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

  // Copy AWB to clipboard
  const handleCopyAwb = (awb: string) => {
    navigator.clipboard.writeText(awb);
    setCopiedAwb(awb);
    setTimeout(() => setCopiedAwb(null), 2000);
  };

  // Open AWB Breakdown Modal
  const handleOpenAwbModal = async (bill: VendorBill) => {
    setAwbModalBill(bill);
    setShowAwbModal(true);
    setAwbItems([]);
    if (bill.awbs && bill.awbs.length > 0) {
      setAwbItems(bill.awbs);
      return;
    }
    if (bill.awb_list) {
      try {
        const parsed = JSON.parse(bill.awb_list);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAwbItems(parsed);
          return;
        }
      } catch {}
    }
    setAwbListLoading(true);
    try {
      const res = await vendorBillsApi.getBillAwbs(bill.id);
      setAwbItems(res || []);
    } catch {
      setAwbItems([]);
    } finally {
      setAwbListLoading(false);
    }
  };

  // Export Constituent AWBs to CSV
  const handleExportAwbsCSV = (items: VendorBillAwbItem[], billNo: string) => {
    if (!items.length) {
      alert('No constituent shipments to export');
      return;
    }
    const headers = ['#', 'Master AWB', '3PL Carrier AWB', 'Consignee Name', 'Destination Country', 'Chargeable Weight (kg)', 'Freight Cost (INR)', 'Service'];
    const rows = items.map((it, idx) => [
      idx + 1,
      it.awb_number,
      it.carrier_awb || '',
      it.consignee_name || '',
      it.destination || '',
      it.weight || 0,
      it.amount || 0,
      it.service || '',
    ]);
    downloadCsv(`AWBs_Bill_${billNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.csv`, [headers, ...rows]);
  };

  // Open Bill Details Slide-Over
  const handleViewDetails = async (bill: VendorBill) => {
    setDrawerAwbs([]);
    setDrawerTab('awbs');
    try {
      const fullBill = await vendorBillsApi.get(bill.id);
      setActiveBill(fullBill);
      setShowDetailDrawer(true);
      if (fullBill.awbs && fullBill.awbs.length > 0) {
        setDrawerAwbs(fullBill.awbs);
      } else if (fullBill.awb_list) {
        try {
          const parsed = JSON.parse(fullBill.awb_list);
          setDrawerAwbs(Array.isArray(parsed) ? parsed : []);
        } catch {
          setDrawerAwbs([]);
        }
      } else {
        setDrawerAwbsLoading(true);
        vendorBillsApi.getBillAwbs(bill.id)
          .then(res => setDrawerAwbs(res || []))
          .catch(() => setDrawerAwbs([]))
          .finally(() => setDrawerAwbsLoading(false));
      }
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

  // Sync Vendor Bill directly from 3PL Carrier API
  const handleExecuteCarrierSync = async () => {
    setSyncingCarrier(true);
    try {
      const res = await vendorBillsApi.syncFromCarrier(syncCarrierCode.toLowerCase(), syncDays);
      setShowSyncCarrierModal(false);
      await loadData(true);
      alert(`Successfully synced bill #${res.bill_number} for ${res.vendor_name} (${res.awb_count} constituent AWBs, ₹${res.total_amount.toLocaleString('en-IN')})!`);
    } catch (err: any) {
      alert(err?.response?.data?.detail || err?.message || `Failed to sync vendor bill from ${syncCarrierCode}`);
    } finally {
      setSyncingCarrier(false);
    }
  };

  const handleExportCSV = () => {
    if (!bills.length) {
      alert('No bill records to export');
      return;
    }
    const headers = ['Bill Number', 'Vendor Code', 'Vendor Name', 'Bill Date', 'Due Date', 'Subtotal', 'Tax Amount', 'Other Charges', 'Total Amount', 'Paid Amount', 'Balance Due', 'Status', 'Payment Method', 'UTR Reference', 'AWB Count', 'Notes'];
    const rows = bills.map(b => [
      b.bill_number,
      b.vendor_code,
      b.vendor_name,
      b.bill_date,
      b.due_date || '',
      b.subtotal || 0,
      b.tax_amount || 0,
      b.other_charges || 0,
      b.total_amount,
      b.paid_amount,
      b.balance_amount,
      b.payment_status,
      b.payment_method || '',
      b.payment_reference || '',
      b.awb_count || 0,
      b.notes || '',
    ]);

    downloadCsv(`Vendor_Bills_Report_${new Date().toISOString().split('T')[0]}.csv`, [headers, ...rows]);
  };

  const getStatusBadge = (status: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'paid') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400">
          <CheckCircle2 size={12} /> PAID
        </span>
      );
    }
    if (s === 'partially_paid') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-sky-500/10 text-sky-700 border-sky-500/20 dark:text-sky-400">
          <Clock size={12} /> PARTIALLY PAID
        </span>
      );
    }
    if (s === 'overdue') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400 animate-pulse">
          <AlertTriangle size={12} /> OVERDUE
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400">
        <Clock size={12} /> UNPAID
      </span>
    );
  };

  const getVendorBadge = (code: string, name: string) => {
    const opt = VENDOR_OPTIONS.find(v => v.code === code.toUpperCase());
    const colorClass = opt?.color || 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] border-[var(--border-strong)]';
    return (
      <div className="crm-smooth flex items-center gap-2">
        <span className={`px-2 py-0.5 rounded-md text-[11px] font-black tracking-wider uppercase border ${colorClass}`}>
          {code}
        </span>
        <span className="text-xs font-bold text-[var(--text-primary)] truncate max-w-[150px]">{name}</span>
      </div>
    );
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 pb-16 animate-in fade-in duration-300">
      
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Landmark}
          title="Vendor Bill Management"
          description="Track dealer invoices, cost settlements, and payment proof for FedEx, DHL, Aramex, Atlantic, SkyNet and linehaul partners."
          stat="Audit Ready"
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="premium-bezel p-2.5 text-[var(--text-secondary)] hover:text-emerald-700 hover:bg-[var(--bg-surface)] transition-all cursor-pointer"
            title="Refresh Data"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="border border-[var(--border-soft)] rounded-lg shadow-sm bg-[var(--bg-card)] inline-flex items-center gap-2 px-4 py-2.5 text-[var(--text-secondary)] text-xs font-bold hover:bg-[var(--bg-surface)] transition-all cursor-pointer"
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSyncCarrierModal(true)}
            disabled={syncingCarrier}
            className="border border-indigo-200 dark:border-indigo-800 rounded-lg shadow-sm bg-indigo-50 dark:bg-indigo-950/40 inline-flex items-center gap-2 px-4 py-2.5 text-indigo-700 dark:text-indigo-300 text-xs font-bold hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-900/60 transition-all cursor-pointer"
            title="Fetch and consolidate vendor bills directly from 3PL Carrier APIs"
          >
            {syncingCarrier ? <Loader2 size={15} className="animate-spin" /> : <CloudDownload size={15} />}
            <span>Sync Carrier Bill</span>
          </button>


          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md hover:shadow-lg cursor-pointer"
          >
            <Plus size={16} strokeWidth={3} />
            <span>Record Vendor Bill</span>
          </button>
        </div>
      </div>

      {/* Prompt 4 Integrated Section Switcher (Zero Extra Sidebar Routes) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-default)] pb-2">
        <button
          type="button"
          onClick={() => setActiveWorkspaceTab('bills')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeWorkspaceTab === 'bills' ? 'bg-[var(--brand-primary)] text-white shadow-xs' : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-default)]'
          }`}
        >
          <Receipt size={14} /> Vendor Bills &amp; Approvals
        </button>
        <button
          type="button"
          onClick={() => setActiveWorkspaceTab('carriers')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeWorkspaceTab === 'carriers' ? 'bg-[var(--brand-primary)] text-white shadow-xs' : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-default)]'
          }`}
        >
          <Truck size={14} /> Carriers &amp; Onboarding
        </button>
        <button
          type="button"
          onClick={() => setActiveWorkspaceTab('automation')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeWorkspaceTab === 'automation' ? 'bg-[var(--brand-primary)] text-white shadow-xs' : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-default)]'
          }`}
        >
          <Bell size={14} /> Automation &amp; Reminders {automationAlertCount > 0 ? `(${automationAlertCount})` : ''}
        </button>
      </div>

      {activeWorkspaceTab !== 'bills' ? (
        <CarrierOnboardingWorkspace mode={activeWorkspaceTab} onAlertsCountChange={setAutomationAlertCount} />
      ) : (
      <>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="premium-bezel p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider">Total Billed by Dealers</p>
              <h3 className="text-2xl font-black text-[var(--text-primary)] mt-1">₹{summary.total_billed_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</h3>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5 font-medium">{summary.total_bills} Total Dealer Invoices</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] flex items-center justify-center shrink-0">
              <Receipt size={24} />
            </div>
          </div>

          <div className="premium-bezel bg-emerald-50/20 dark:bg-emerald-500/10 p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Total Amount Paid</p>
              <h3 className="text-2xl font-black text-emerald-700 mt-1">₹{summary.total_paid_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</h3>
              <p className="text-[11px] text-emerald-600 mt-0.5 font-medium">{summary.paid_count} Invoices Fully Settled</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 size={24} />
            </div>
          </div>

          <div className="premium-bezel bg-amber-50/20 dark:bg-amber-500/10 p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Outstanding Balance Due</p>
              <h3 className="text-2xl font-black text-amber-700 mt-1">₹{summary.total_outstanding_due.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</h3>
              <p className="text-[11px] text-amber-600 mt-0.5 font-medium">{summary.unpaid_count + summary.partially_paid_count} Pending / Partial Bills</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 flex items-center justify-center shrink-0">
              <Clock size={24} />
            </div>
          </div>

          <div className="premium-bezel bg-red-50/20 dark:bg-red-500/10 p-5 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold text-red-800 uppercase tracking-wider">Overdue Payable</p>
              <h3 className="text-2xl font-black text-red-600 mt-1">₹{summary.total_overdue_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</h3>
              <p className="text-[11px] text-red-600 mt-0.5 font-medium">{summary.overdue_count} Invoices Past Due Date</p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-red-100 dark:bg-red-500/15 text-red-600 flex items-center justify-center shrink-0">
              <AlertTriangle size={24} />
            </div>
          </div>
        </div>
      )}

      {/* Workflow Stage Overview Strip (Draft -> Pending Review -> Pending Approval -> Approved -> Scheduled -> Rejected) */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: 'Draft Bills', val: summary.draft_count ?? 0 },
            { label: 'Pending Review', val: summary.pending_review_count ?? 0 },
            { label: 'Pending Approval', val: summary.pending_approval_count ?? 0 },
            { label: 'Approved Bills', val: summary.approved_count ?? 0 },
            { label: 'Scheduled Payment', val: summary.scheduled_payment_count ?? 0 },
            { label: 'Rejected Bills', val: summary.rejected_count ?? 0 },
          ].map((b) => (
            <div key={b.label} className="premium-bezel px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--text-muted)] uppercase">{b.label}</span>
              <span className="text-base font-black text-[var(--text-primary)] tabular-nums">{b.val}</span>
            </div>
          ))}
        </div>
      )}

      {/* Vendor Cost Breakdown Strip */}
      {summary && summary.vendor_breakdown.length > 0 && (
        <div className="premium-bezel p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
              <Building2 size={14} className="text-emerald-700" /> Carrier / Dealer Breakdown
            </span>
            <span className="text-[11px] font-bold text-[var(--text-muted)]">Click pill to filter</span>
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedVendor('ALL')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                selectedVendor === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:bg-slate-200 dark:bg-white/10'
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
                    : 'bg-[var(--bg-card)] border-[var(--border-soft)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span className="uppercase">{v.vendor_code}</span>
                <span className={selectedVendor === v.vendor_code ? 'text-emerald-100' : 'text-[var(--text-muted)]'}>
                  ₹{v.total_billed.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
                {v.total_due > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-extrabold ${
                    selectedVendor === v.vendor_code ? 'bg-red-500 text-white' : 'bg-red-100 dark:bg-red-500/15 text-red-800 dark:text-red-400'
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
                    : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:bg-slate-200 dark:bg-white/10'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search and Date Range */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[min(220px,100%)]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Search Bill #, UTR, Dealer..."
                value={searchQuery}
                onChange={e => { setSearchQuery(e.target.value); setPage(1); }}
                className="w-full pl-9 pr-3 py-1.5 border border-[var(--border-soft)] rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setPage(1); }}
              className="border border-[var(--border-soft)] rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
              title="From Date"
            />
            <span className="text-slate-300 dark:text-slate-600 text-xs">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setPage(1); }}
              className="border border-[var(--border-soft)] rounded-xl px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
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
                className="p-1.5 rounded-xl border border-[var(--border-soft)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] transition-all"
                title="Reset Filters"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Table Content */}
        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading vendor bills...</p>
          </div>
        ) : bills.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
              <Landmark size={28} />
            </div>
            <h4 className="text-sm font-black text-[var(--text-primary)]">No Vendor Bills Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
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
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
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
              <tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)] font-medium">
                {bills.map(bill => {
                  const percentPaid = bill.total_amount > 0 ? Math.min(100, Math.round((bill.paid_amount / bill.total_amount) * 100)) : 0;
                  return (
                    <tr key={bill.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                      <td className="py-3.5 px-4">
                        {getVendorBadge(bill.vendor_code, bill.vendor_name)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[var(--text-primary)]">{bill.bill_number}</div>
                        <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                          <Calendar size={11} className="text-[var(--text-muted)]" /> {bill.bill_date}
                          {bill.due_date && <span className="text-[var(--text-muted)]">· Due {bill.due_date}</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => handleOpenAwbModal(bill)}
                          className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-900/60 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer"
                          title="Click to inspect constituent Master AWBs and 3PL Carrier tracking numbers"
                        >
                          <Package size={12} className="text-blue-500" />
                          <span>{bill.awb_count || 1} AWB{bill.awb_count !== 1 ? 's' : ''}</span>
                          <Eye size={10} className="text-blue-400 opacity-70" />
                        </button>
                        {bill.manifest_no && (
                          <div className="text-[10px] text-[var(--text-muted)] font-mono mt-0.5 truncate max-w-[130px]" title={`Manifest: ${bill.manifest_no}`}>
                            {bill.manifest_no}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">
                        ₹{bill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        {(bill.tax_amount > 0 || bill.other_charges > 0) && (
                          <div className="text-[10px] font-medium text-[var(--text-muted)]">
                            Sub: ₹{bill.subtotal.toLocaleString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="font-bold text-emerald-700">
                          ₹{bill.paid_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="w-16 h-1.5 bg-[var(--bg-surface-hover)] rounded-full ml-auto mt-1 overflow-hidden">
                          <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${percentPaid}%` }} />
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <span className={`font-black ${bill.balance_amount > 0 ? 'text-red-600' : 'text-[var(--text-muted)]'}`}>
                          ₹{bill.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {getStatusBadge(bill.payment_status)}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-secondary)] font-mono text-[11px]">
                        {bill.payment_reference ? (
                          <div className="font-bold text-[var(--text-primary)] truncate max-w-[120px]" title={bill.payment_reference}>
                            {bill.payment_reference}
                          </div>
                        ) : (
                          <span className="text-[var(--text-muted)] italic">None</span>
                        )}
                        {bill.payment_method && (
                          <div className="text-[10px] text-[var(--text-muted)] uppercase font-sans">{bill.payment_method.replace(/_/g, ' ')}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {bill.attachment_url ? (
                          <a
                            href={bill.attachment_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] inline-flex items-center gap-1 transition-all"
                            title="View Invoice PDF"
                          >
                            <FileText size={13} className="text-emerald-700" />
                            <ExternalLink size={10} className="text-[var(--text-muted)]" />
                          </a>
                        ) : (
                          <span className="text-slate-300 dark:text-slate-600">—</span>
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
                            onClick={() => handleOpenAwbModal(bill)}
                            className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 transition-all cursor-pointer"
                            title="Inspect Constituent AWBs"
                          >
                            <Package size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setWorkflowModalBill(bill);
                              setVerifyResult(null);
                              setWfReason('');
                              try {
                                const [v, h] = await Promise.all([
                                  vendorBillsApi.verify(bill.id),
                                  vendorBillsApi.getAuditHistory(bill.id),
                                ]);
                                setVerifyResult(v);
                                setBillAuditLogs(h.items || []);
                              } catch {}
                            }}
                            className="px-2 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold transition-all cursor-pointer"
                            title="Verify, Approve & Schedule Bill"
                          >
                            Verify/Wf
                          </button>
                          <button
                            type="button"
                            onClick={() => handleViewDetails(bill)}
                            className="p-1.5 rounded-lg bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] transition-all cursor-pointer"
                            title="View Details & Payment Ledger"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBill(bill.id)}
                            className="p-1.5 rounded-lg bg-red-50 dark:bg-red-500/15 hover:bg-red-100 dark:bg-red-500/15 text-red-600 transition-all cursor-pointer"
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
          <div className="p-4 border-t border-slate-100 dark:border-white/10 flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>Showing page {page} of {totalPages} ({totalCount} total bills)</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] disabled:opacity-40 disabled:cursor-not-allowed font-bold"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-[var(--border-soft)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] disabled:opacity-40 disabled:cursor-not-allowed font-bold"
              >
                Next
              </button>
            </div>
          </div>
        )}

      </div>

      {/* ── RECORD VENDOR BILL MODAL ─────────────────────────────────────── */}
      {mounted && showCreateModal && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="premium-bezel w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 sm:p-7 space-y-6">
            
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 flex items-center justify-center shrink-0">
                  <Landmark size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-[var(--text-primary)]">Record Vendor Bill / Invoice</h3>
                  <p className="text-xs text-[var(--text-muted)] font-medium">Log courier invoice received from third-party dealer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-xl hover:bg-[var(--bg-surface-hover)]"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBillSubmit} className="space-y-4">
              
              {/* Vendor & Bill Number */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
                    Vendor / Courier Partner *
                  </label>
                  <select
                    value={newBill.vendor_code}
                    onChange={e => handleVendorCodeChange(e.target.value)}
                    className="w-full border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5 text-xs font-bold bg-[var(--bg-surface)] focus:outline-none focus:border-emerald-600"
                    required
                  >
                    {VENDOR_OPTIONS.map(v => (
                      <option key={v.code} value={v.code}>{v.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
              <div className="bg-[var(--bg-surface)] p-4 rounded-2xl border border-[var(--border-soft)] space-y-3">
                <p className="text-[11px] font-black text-[var(--text-secondary)] uppercase tracking-wider">Financial Breakdown (₹ INR)</p>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">Subtotal (Base)</label>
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
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">GST / Taxes</label>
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
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">Surcharges / Fuel</label>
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

                <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between">
                  <span className="text-xs font-black text-[var(--text-primary)]">Total Invoice Amount (₹) *</span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="1"
                    placeholder="Total Amount"
                    value={newBill.total_amount}
                    onChange={e => setNewBill(prev => ({ ...prev, total_amount: e.target.value === '' ? '' : parseFloat(e.target.value) || 0 }))}
                    className="w-40 border-2 border-emerald-600 rounded-xl px-3.5 py-1.5 text-sm font-black text-emerald-800 text-right bg-[var(--bg-card)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Optional Upfront Payment Entry */}
              <div className="border border-[var(--border-soft)] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-secondary)]">Already Paid Any Amount for this Bill?</span>
                  <span className="text-[10px] text-[var(--text-muted)] uppercase font-bold">Optional</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">Amount Paid (₹)</label>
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
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">Payment Method</label>
                    <select
                      value={newBill.payment_method}
                      onChange={e => setNewBill(prev => ({ ...prev, payment_method: e.target.value }))}
                      className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-bold bg-[var(--bg-surface)] focus:outline-none"
                    >
                      {PAYMENT_METHODS.map(m => (
                        <option key={m.id} value={m.id}>{m.label}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-[var(--text-muted)] uppercase mb-1">UTR / Ref #</label>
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
                    Upload Vendor Bill (PDF / Scan)
                  </label>
                  <div className="relative">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={e => handleFileUpload(e, false)}
                      className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-medium file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-emerald-100 dark:bg-emerald-500/15 file:text-emerald-800"
                    />
                    <label className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-[11px] font-bold cursor-pointer hover:bg-indigo-100">
                      <Sparkles size={12} /> {parsingDoc ? 'Extracting fields...' : 'OCR / Auto-Extract Invoice PDF'}
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setParsingDoc(true);
                          try {
                            const res = await vendorBillsApi.parseDocument(file);
                            const ex = res.extracted || {};
                            setNewBill(prev => ({
                              ...prev,
                              bill_number: ex.bill_number || prev.bill_number,
                              vendor_code: ex.vendor_code || prev.vendor_code,
                              vendor_name: ex.vendor_name || prev.vendor_name,
                              bill_date: ex.bill_date || prev.bill_date,
                              due_date: ex.due_date || prev.due_date,
                              subtotal: ex.subtotal ?? prev.subtotal,
                              tax_amount: ex.tax_amount ?? prev.tax_amount,
                              total_amount: ex.total_amount ?? prev.total_amount,
                              attachment_url: res.file_url,
                              attachment_name: res.file_name,
                            }));
                          } catch (err: any) {
                            alert(err?.message || 'Document extraction failed');
                          } finally {
                            setParsingDoc(false);
                          }
                        }}
                      />
                    </label>
                    {uploadingFile && (
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-700 flex items-center gap-1 font-bold">
                        <Loader2 size={12} className="animate-spin" /> Uploading...
                      </span>
                    )}
                  </div>
                  {newBill.attachment_name && (
                    <p className="text-[11px] text-emerald-700 font-bold mt-1 flex items-center gap-1">
                      <Check size={12} /> {newBill.attachment_name} uploaded
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  className="px-4 py-2.5 rounded-xl border border-[var(--border-soft)] text-[var(--text-secondary)] text-xs font-bold hover:bg-[var(--bg-surface)] cursor-pointer"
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
        </div>,
        document.body
      )}

      {/* ── RECORD PAYMENT MODAL ─────────────────────────────────────────── */}
      {mounted && showPaymentModal && activeBill && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="premium-bezel w-full max-w-lg p-6 sm:p-7 space-y-6">
            
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-500/15 text-emerald-800 flex items-center justify-center shrink-0">
                  <CreditCard size={20} />
                </div>
                <div>
                  <h3 className="text-base font-black text-[var(--text-primary)]">Record Payment to Vendor</h3>
                  <p className="text-xs text-[var(--text-muted)] font-medium">Log settlement for {activeBill.vendor_name} ({activeBill.bill_number})</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-xl hover:bg-[var(--bg-surface-hover)]"
              >
                <X size={18} />
              </button>
            </div>

            {/* Bill Summary Alert Banner */}
            <div className="bg-[var(--bg-surface)] p-4 rounded-2xl border border-[var(--border-soft)] grid grid-cols-3 gap-2 text-center text-xs">
              <div>
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Total Billed</span>
                <span className="font-black text-[var(--text-primary)]">₹{activeBill.total_amount.toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Already Paid</span>
                <span className="font-black text-emerald-700">₹{activeBill.paid_amount.toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Remaining Due</span>
                <span className="font-black text-red-600">₹{activeBill.balance_amount.toLocaleString('en-IN')}</span>
              </div>
            </div>

            <form onSubmit={handlePaymentSubmit} className="space-y-4">
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                    className="w-full border-2 border-emerald-600 rounded-xl px-3.5 py-2.5 text-sm font-black text-emerald-800 bg-[var(--bg-card)] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={paymentData.payment_method}
                    onChange={e => setPaymentData(prev => ({ ...prev, payment_method: e.target.value }))}
                    className="w-full border border-[var(--border-soft)] rounded-xl px-3.5 py-2.5 text-xs font-bold bg-[var(--bg-surface)] focus:outline-none"
                  >
                    {PAYMENT_METHODS.map(m => (
                      <option key={m.id} value={m.id}>{m.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
                  Upload Bank Transfer Receipt (Optional)
                </label>
                <div className="relative">
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={e => handleFileUpload(e, true)}
                    className="w-full border border-[var(--border-soft)] rounded-xl px-3 py-2 text-xs font-medium file:mr-3 file:py-1 file:px-2.5 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-emerald-100 dark:bg-emerald-500/15 file:text-emerald-800"
                  />
                  {uploadingFile && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-emerald-700 flex items-center gap-1 font-bold">
                      <Loader2 size={12} className="animate-spin" /> Uploading...
                    </span>
                  )}
                </div>
                {paymentData.receipt_attachment_url && (
                  <p className="text-[11px] text-emerald-700 font-bold mt-1 flex items-center gap-1">
                    <Check size={12} /> Receipt document attached
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1">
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
                  className="px-4 py-2.5 rounded-xl border border-[var(--border-soft)] text-[var(--text-secondary)] text-xs font-bold hover:bg-[var(--bg-surface)] cursor-pointer"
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
        </div>,
        document.body
      )}

      {/* ── BILL DETAILS & PAYMENT LEDGER SLIDE-OVER DRAWER ─────────────── */}
      {mounted && showDetailDrawer && activeBill && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 overflow-hidden bg-slate-900/60 backdrop-blur-xs flex justify-end animate-in fade-in duration-200">
          <div className="bg-[var(--bg-card)] w-full max-w-xl h-full shadow-2xl flex flex-col overflow-hidden">
            
            <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
              
              {/* Header */}
              <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-black text-[var(--text-primary)]">{activeBill.bill_number}</span>
                    {getStatusBadge(activeBill.payment_status)}
                  </div>
                  <p className="text-xs font-bold text-[var(--text-muted)] mt-1">{activeBill.vendor_name} ({activeBill.vendor_code})</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDetailDrawer(false)}
                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-xl hover:bg-[var(--bg-surface-hover)] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Manifest Badge if present */}
              {activeBill.manifest_no && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <Layers size={15} className="text-blue-600 dark:text-blue-400" />
                    <span>Linehaul Manifest: <b className="font-mono">{activeBill.manifest_no}</b></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyAwb(activeBill.manifest_no!)}
                    className="p-1 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-200 transition-colors cursor-pointer"
                    title="Copy manifest #"
                  >
                    {copiedAwb === activeBill.manifest_no ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                  </button>
                </div>
              )}

              {/* Financial Balance Summary Card */}
              <div className="bg-[var(--bg-surface)] rounded-2xl border border-[var(--border-soft)] p-5 space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Total Billed</span>
                    <span className="text-sm font-black text-[var(--text-primary)]">₹{activeBill.total_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Total Paid</span>
                    <span className="text-sm font-black text-emerald-700">₹{activeBill.paid_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] uppercase block">Balance Due</span>
                    <span className="text-sm font-black text-red-600">₹{activeBill.balance_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--border-soft)] grid grid-cols-2 gap-3 text-xs text-[var(--text-secondary)]">
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] block">Subtotal</span>
                    <span className="font-semibold">₹{activeBill.subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] block">GST / Taxes</span>
                    <span className="font-semibold">₹{activeBill.tax_amount.toLocaleString('en-IN')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] block">Bill Date</span>
                    <span className="font-semibold">{activeBill.bill_date}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] block">Due Date</span>
                    <span className="font-semibold">{activeBill.due_date || 'None'}</span>
                  </div>
                </div>

                {activeBill.attachment_url && (
                  <div className="pt-2 border-t border-[var(--border-soft)] flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-secondary)] flex items-center gap-1.5">
                      <FileText size={14} className="text-emerald-700" /> Attached Invoice Document
                    </span>
                    <a
                      href={activeBill.attachment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-500/15 hover:bg-emerald-200 text-emerald-900 text-xs font-bold flex items-center gap-1 transition-all"
                    >
                      <Download size={12} /> Download
                    </a>
                  </div>
                )}
              </div>

              {/* Drawer Tabs Switcher */}
              <div className="flex items-center gap-1.5 p-1 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-xl">
                <button
                  type="button"
                  onClick={() => setDrawerTab('awbs')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    drawerTab === 'awbs'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  Constituent AWBs ({drawerAwbs.length || activeBill.awb_count || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('payments')}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    drawerTab === 'payments'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
                  }`}
                >
                  Payment Ledger ({activeBill.payments?.length || 0})
                </button>
              </div>

              {/* TAB 1: CONSTITUENT AWBS */}
              {drawerTab === 'awbs' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                      <Package size={14} className="text-emerald-700" /> Itemized Shipments ({drawerAwbs.length})
                    </h4>
                    {drawerAwbs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleExportAwbsCSV(drawerAwbs, activeBill.bill_number)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                      >
                        <Download size={12} /> Export CSV
                      </button>
                    )}
                  </div>

                  {drawerAwbsLoading ? (
                    <div className="p-10 text-center text-[var(--text-muted)] space-y-2">
                      <Loader2 size={24} className="animate-spin mx-auto text-emerald-700" />
                      <p className="text-xs font-bold">Loading itemized AWBs...</p>
                    </div>
                  ) : drawerAwbs.length === 0 ? (
                    <div className="p-6 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl text-center text-xs text-[var(--text-muted)] space-y-1">
                      <p className="font-bold">No individual AWBs stored for this bill.</p>
                      <p className="text-[11px]">Directly synced carrier bills and manifest bills persist itemized consignments.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-[var(--border-soft)] rounded-xl max-h-[350px] overflow-y-auto custom-scrollbar">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-[var(--bg-surface)] border-b border-[var(--border-soft)] text-[var(--text-muted)] text-[10px] font-bold uppercase sticky top-0">
                            <th className="py-2 px-2.5">#</th>
                            <th className="py-2 px-2.5">Master AWB</th>
                            <th className="py-2 px-2.5">3PL Carrier AWB</th>
                            <th className="py-2 px-2.5">Consignee</th>
                            <th className="py-2 px-2.5 text-center">Dest</th>
                            <th className="py-2 px-2.5 text-right">Wt (kg)</th>
                            <th className="py-2 px-2.5 text-right">Cost (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-soft)] text-[11px]">
                          {drawerAwbs.map((it, idx) => (
                            <tr key={idx} className="hover:bg-[var(--bg-surface)]/60">
                              <td className="py-2 px-2.5 text-[var(--text-muted)]">{idx + 1}</td>
                              <td className="py-2 px-2.5 font-mono font-bold text-blue-600 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <span>{it.awb_number}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyAwb(it.awb_number)}
                                    className="text-slate-400 dark:text-slate-500 hover:text-blue-600 p-0.5 cursor-pointer"
                                  >
                                    {copiedAwb === it.awb_number ? <Check size={10} className="text-emerald-600" /> : <Copy size={10} />}
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                {it.carrier_awb ? (
                                  <div className="inline-flex items-center gap-1 font-mono font-bold text-indigo-700 bg-indigo-50 dark:bg-indigo-500/15 px-1.5 py-0.5 rounded border border-indigo-200">
                                    <span>{it.carrier_awb}</span>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyAwb(it.carrier_awb!)}
                                      className="text-indigo-400 hover:text-indigo-700 p-0.5 cursor-pointer"
                                    >
                                      {copiedAwb === it.carrier_awb ? <Check size={10} className="text-emerald-600" /> : <Copy size={10} />}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[var(--text-muted)] italic">Linehaul</span>
                                )}
                              </td>
                              <td className="py-2 px-2.5 font-semibold text-[var(--text-primary)] truncate max-w-[110px]" title={it.consignee_name || ''}>
                                {it.consignee_name || '—'}
                              </td>
                              <td className="py-2 px-2.5 text-center font-bold text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-500/15 dark:bg-white/10 text-slate-700 dark:text-slate-300">{it.destination || '—'}</span>
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono font-bold tabular-nums">
                                {Number(it.weight || 0).toFixed(2)}
                              </td>
                              <td className="py-2 px-2.5 text-right font-bold text-emerald-700 tabular-nums">
                                ₹{Number(it.amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: PAYMENT HISTORY LEDGER */}
              {drawerTab === 'payments' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider flex items-center gap-1.5">
                      <CreditCard size={14} className="text-emerald-700" /> Payment History Ledger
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
                    <div className="p-6 bg-[var(--bg-surface)] border border-[var(--border-soft)] rounded-2xl text-center text-xs text-[var(--text-muted)]">
                      No payment transactions logged against this bill yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activeBill.payments.map((p, idx) => (
                        <div key={p.id || idx} className="premium-bezel p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-xs text-emerald-700">
                              + ₹{p.amount_paid.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </span>
                            <span className="text-[11px] font-bold text-[var(--text-muted)]">{p.payment_date}</span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                            <span className="uppercase font-mono font-bold text-[var(--text-primary)]">
                              {p.transaction_reference ? `UTR: ${p.transaction_reference}` : (p.payment_method || '').replace(/_/g, ' ')}
                            </span>
                            {p.receipt_attachment_url && (
                              <a
                                href={p.receipt_attachment_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-700 font-bold hover:underline flex items-center gap-0.5"
                              >
                                <FileText size={11} /> Receipt
                              </a>
                            )}
                          </div>
                          {p.notes && (
                            <p className="text-[10px] text-[var(--text-muted)] italic mt-0.5">{p.notes}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

            </div>

            {/* Bottom Actions */}
            <div className="p-4 sm:px-8 border-t border-slate-100 dark:border-white/10 flex items-center justify-between bg-[var(--bg-card)] shrink-0 z-10">
              <button
                type="button"
                onClick={() => handleDeleteBill(activeBill.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-red-600 hover:bg-red-50 dark:bg-red-500/15 text-xs font-bold transition-all cursor-pointer"
              >
                <Trash2 size={14} /> Delete Bill
              </button>
              <button
                type="button"
                onClick={() => setShowDetailDrawer(false)}
                className="px-5 py-2 rounded-xl bg-[var(--bg-surface-hover)] hover:bg-slate-200 dark:bg-white/10 text-[var(--text-secondary)] text-xs font-bold transition-all cursor-pointer"
              >
                Close
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* ── SYNC CARRIER BILL MODAL ─────────────────────────────────────── */}
      {mounted && showSyncCarrierModal && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="premium-bezel w-full max-w-xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 sm:p-7 space-y-5 bg-[var(--bg-card)]">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <CloudDownload size={22} />
                </div>
                <div>
                  <h3 className="text-base font-black text-[var(--text-primary)]">Sync Carrier Vendor Bill</h3>
                  <p className="text-xs text-[var(--text-muted)] font-medium">Auto-aggregate dispatched shipments & carrier tracking AWBs</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSyncCarrierModal(false)}
                className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-xl hover:bg-[var(--bg-surface-hover)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-2">
                  Select 3PL Carrier Partner *
                </label>
                <div className="grid grid-cols-1 gap-2.5">
                  {CARRIER_SYNC_OPTIONS.map((c) => {
                    const isSelected = syncCarrierCode === c.code;
                    return (
                      <div
                        key={c.code}
                        onClick={() => setSyncCarrierCode(c.code)}
                        className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30 ring-1 ring-indigo-600'
                            : 'border-[var(--border-soft)] hover:border-indigo-300 bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs ${isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
                            {c.code.slice(0, 3)}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-[var(--text-primary)]">{c.name}</span>
                              <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                                {c.badge}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{c.description}</p>
                          </div>
                        </div>
                        <div className={`w-5 h-5 rounded-full flex items-center justify-center border ${isSelected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 dark:border-white/15'}`}>
                          {isSelected && <Check size={12} strokeWidth={3} />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[var(--text-muted)] uppercase mb-1.5">
                  Lookback Window
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { days: 7, label: 'Last 7 Days' },
                    { days: 14, label: 'Last 14 Days' },
                    { days: 30, label: 'Last 30 Days' },
                    { days: 60, label: 'Last 60 Days' },
                  ].map((p) => (
                    <button
                      key={p.days}
                      type="button"
                      onClick={() => setSyncDays(p.days)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center ${
                        syncDays === p.days
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-[var(--bg-surface)] border-[var(--border-soft)] text-[var(--text-secondary)] hover:border-indigo-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-blue-50/70 dark:bg-blue-500/20 border border-blue-200/60 rounded-xl text-xs text-blue-800 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-blue-600 shrink-0" />
                  Automatic AWB Association
                </p>
                <p className="text-[11px] text-blue-700 leading-relaxed">
                  Consignments will be linked with their Master Tracking Number and 3PL Carrier AWB. The bill will be persisted directly into PostgreSQL and available for accounting reconciliation.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowSyncCarrierModal(false)}
                className="px-4 py-2.5 rounded-xl border border-[var(--border-soft)] text-[var(--text-secondary)] text-xs font-bold hover:bg-[var(--bg-surface)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteCarrierSync}
                disabled={syncingCarrier}
                className="px-6 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {syncingCarrier ? <Loader2 size={14} className="animate-spin" /> : <CloudDownload size={14} />}
                <span>{syncingCarrier ? 'Syncing with Carrier...' : `Sync ${syncCarrierCode} Bills`}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── CONSTITUENT AWBS MODAL ─────────────────────────────────────── */}
      {mounted && showAwbModal && awbModalBill && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-[var(--bg-card)] w-full max-w-5xl max-h-[92dvh] rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-[var(--border-default)] dark:border-white/10">
            
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 border-b border-[var(--border-default)] dark:border-white/10 flex items-center justify-between gap-4 bg-[var(--bg-surface)]/60">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-600 shrink-0">
                  <Package size={20} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-sm sm:text-base text-[var(--text-primary)] font-mono tracking-tight">
                      Bill #{awbModalBill.bill_number}
                    </h3>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/10 text-emerald-700 border border-emerald-500/20">
                      {awbModalBill.vendor_name}
                    </span>
                    {awbModalBill.manifest_no && (
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-blue-500/10 text-blue-700 border border-blue-500/20">
                        Manifest: {awbModalBill.manifest_no}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Itemized constituent Master AWBs, 3PL Carrier AWBs, and linehaul cargo values
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAwbModal(false)}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* KPI Ribbon */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--border-default)] dark:bg-white/10 border-b border-[var(--border-default)]">
              <div className="p-3.5 bg-[var(--bg-card)] text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Total AWBs</div>
                <div className="text-xl font-black text-[var(--text-primary)] mt-1 tabular-nums">
                  {awbItems.length || awbModalBill.awb_count}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Total Weight</div>
                <div className="text-xl font-black text-amber-600 mt-1 font-mono tabular-nums">
                  {awbItems.reduce((acc, it) => acc + (Number(it.weight) || 0), 0).toFixed(2)} <span className="text-xs font-semibold text-[var(--text-muted)]">kg</span>
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Total Freight Billed</div>
                <div className="text-xl font-black text-emerald-600 mt-1 tabular-nums">
                  ₹{awbModalBill.total_amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="p-3.5 bg-[var(--bg-card)] text-center">
                <div className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)]">Payment Status</div>
                <div className="text-sm font-black mt-2">
                  {getStatusBadge(awbModalBill.payment_status)}
                </div>
              </div>
            </div>

            {/* Consignments Table */}
            <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 p-4 sm:p-5 custom-scrollbar">
              {awbListLoading ? (
                <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
                  <Loader2 size={32} className="animate-spin text-blue-600" />
                  <p className="text-xs font-bold">Loading itemized consignments...</p>
                </div>
              ) : awbItems.length === 0 ? (
                <div className="p-16 text-center space-y-3 text-[var(--text-muted)]">
                  <Package size={32} className="mx-auto text-[var(--text-muted)]" />
                  <p className="text-xs font-bold">No individual AWBs recorded for this vendor bill.</p>
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] font-bold uppercase text-[10px] tracking-wider bg-[var(--bg-surface)]">
                      <th className="py-2.5 px-3 w-10 text-center whitespace-nowrap">#</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Master AWB</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">3PL Carrier AWB</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Consignee</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">Destination</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Service</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Weight</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap">Freight Cost (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]/60">
                    {awbItems.map((it, idx) => (
                      <tr key={idx} className="hover:bg-[var(--bg-surface)] transition-colors">
                        <td className="py-3 px-3 text-center text-[var(--text-muted)] font-semibold whitespace-nowrap">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 font-mono font-bold text-xs text-blue-600 dark:text-blue-400">
                            <span>{it.awb_number}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyAwb(it.awb_number)}
                              className="text-blue-300 hover:text-blue-600 p-0.5 transition-colors cursor-pointer"
                              title="Copy Master AWB"
                            >
                              {copiedAwb === it.awb_number ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {it.carrier_awb ? (
                            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 rounded border border-indigo-200 dark:border-indigo-800">
                              <span>{it.carrier_awb}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyAwb(it.carrier_awb!)}
                                className="text-indigo-400 hover:text-indigo-700 p-0.5 transition-colors cursor-pointer"
                                title="Copy 3PL tracking number"
                              >
                                {copiedAwb === it.carrier_awb ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} />}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--text-muted)] font-mono whitespace-nowrap">Linehaul Direct</span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-semibold text-[var(--text-primary)]">
                          {it.consignee_name || '—'}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                            {it.destination || '—'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-xs text-[var(--text-secondary)]">
                          {it.service || 'Linehaul'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-xs tabular-nums whitespace-nowrap">
                          {Number(it.weight || 0).toFixed(2)} kg
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-xs text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          ₹{Number(it.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--border-default)] dark:border-white/10 flex items-center justify-between gap-3 bg-[var(--bg-surface)]/50 flex-wrap">
              <div className="text-xs text-[var(--text-muted)]">
                Showing <b>{awbItems.length}</b> consignment(s)
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleExportAwbsCSV(awbItems, awbModalBill.bill_number)}
                  disabled={awbItems.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border border-[var(--border-soft)] hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Download size={14} />
                  <span>Export AWBs CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAwbModal(false)}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* ── VERIFY, WORKFLOW & AUDIT HISTORY MODAL ───────────────────────── */}
      {mounted && workflowModalBill && createPortal(
        <div data-app-theme={appTheme} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="premium-bezel w-full max-w-xl p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-[var(--border-default)] pb-3">
              <div>
                <h3 className="text-base font-black text-[var(--text-primary)]">Verify &amp; Workflow · {workflowModalBill.bill_number}</h3>
                <p className="text-[11px] text-[var(--text-muted)]">{workflowModalBill.vendor_name} · Stage: <strong className="uppercase">{workflowModalBill.workflow_status || 'approved'}</strong></p>
              </div>
              <button type="button" onClick={() => setWorkflowModalBill(null)} className="p-1 text-[var(--text-muted)]"><X size={16} /></button>
            </div>

            {verifyResult && (
              <div className={`p-3 rounded-lg border ${verifyResult.valid ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-rose-500/30 bg-rose-500/5'}`}>
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  <ShieldCheck size={14} className={verifyResult.valid ? 'text-emerald-600' : 'text-rose-600'} />
                  Verification Status: {verifyResult.verification_status.toUpperCase()}
                </div>
                {verifyResult.flags.map((f, i) => <div key={i} className="text-rose-600">• {f}</div>)}
                {verifyResult.warnings.map((w, i) => <div key={i} className="text-amber-600">⚠ {w}</div>)}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Schedule Payment Date</label>
                <input type="date" value={wfScheduleDate} onChange={(e) => setWfScheduleDate(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
              <div>
                <label className="block font-bold mb-1">Rejection / Workflow Note</label>
                <input type="text" value={wfReason} onChange={(e) => setWfReason(e.target.value)} placeholder="Required when rejecting..." className="w-full px-2.5 py-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['submit_review', 'submit_approval', 'approve', 'schedule_payment', 'reject'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  disabled={wfBusy}
                  onClick={async () => {
                    setWfBusy(true);
                    try {
                      const updated = await vendorBillsApi.transitionWorkflow(workflowModalBill.id, act, wfReason || undefined, wfScheduleDate);
                      setWorkflowModalBill(updated);
                      const h = await vendorBillsApi.getAuditHistory(updated.id);
                      setBillAuditLogs(h.items || []);
                      void loadData(true);
                    } catch (err: any) {
                      alert(err?.message || `Action ${act} failed`);
                    } finally {
                      setWfBusy(false);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold capitalize border cursor-pointer ${
                    act === 'approve' || act === 'schedule_payment'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : act === 'reject'
                        ? 'text-rose-600 border-rose-300'
                        : 'bg-[var(--bg-card)] border-[var(--border-default)]'
                  }`}
                >
                  {act.replace('_', ' ')}
                </button>
              ))}
            </div>

            {billAuditLogs.length > 0 && (
              <div className="border-t border-[var(--border-default)] pt-3 max-h-40 overflow-y-auto space-y-1">
                <div className="font-bold uppercase text-[10px] text-[var(--text-muted)]">Audit Trail</div>
                {billAuditLogs.map((l, idx) => (
                  <div key={idx} className="text-[11px] flex justify-between text-[var(--text-secondary)]">
                    <span><strong>{l.action}</strong> ({l.actor})</span>
                    <span className="text-[10px] text-[var(--text-muted)]">{l.timestamp ? new Date(l.timestamp).toLocaleString('en-IN') : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      </>
      )}

    </div>
  );
}
