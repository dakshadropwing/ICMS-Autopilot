'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { 
  financeApi, 
  deliveryPartnersApi,
  FinanceDashboard, 
  InvoiceWidget, 
  PaymentWidget, 
  PartnerAlert 
} from '@/lib/api';
import { 
  TrendingUp, 
  TrendingDown,
  DollarSign, 
  AlertTriangle,
  Receipt,
  CreditCard,
  Percent,
  Clock,
  LayoutDashboard,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  Search,
  ExternalLink,
  ArrowUpRight,
  SlidersHorizontal,
  FileText,
  Building2,
  Wallet,
  Check,
  AlertCircle,
  X,
  BadgeAlert
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import PageIntro from '../PageIntro';
import PortalModal from '../PortalModal';

export default function FinanceDashboardSection() {
  const { hasFeature } = useFeatureFlags();
  const cashDeskEnabled = hasFeature('fin_cash_reconciliation') && hasFeature('branch_cod_reconciliation');
  const [data, setData] = useState<FinanceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters & Search
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'reconciled' | 'pending'>('all');
  const [paymentSearch, setPaymentSearch] = useState('');

  // Quick Margin Fix Modal State
  const [editingPartner, setEditingPartner] = useState<PartnerAlert | null>(null);
  const [marginPctInput, setMarginPctInput] = useState<string>('12.0');
  const [marginFlatInput, setMarginFlatInput] = useState<string>('0');
  const [partnerActiveInput, setPartnerActiveInput] = useState<boolean>(true);
  const [savingMargin, setSavingMargin] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await financeApi.getDashboard();
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load finance dashboard');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Handle Quick Margin Update
  const handleOpenMarginModal = (alert: PartnerAlert) => {
    setEditingPartner(alert);
    setMarginPctInput('12.0');
    setMarginFlatInput('0');
    setPartnerActiveInput(true);
    setSaveSuccessMsg(null);
  };

  const handleSaveMargin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPartner) return;
    setSavingMargin(true);
    setSaveSuccessMsg(null);
    try {
      const marginVal = parseFloat(marginPctInput) || 0;
      const flatVal = parseFloat(marginFlatInput) || 0;
      await deliveryPartnersApi.update(editingPartner.code, {
        margin_percentage: marginVal,
        margin_flat_inr: flatVal,
        is_active: partnerActiveInput,
      });
      setSaveSuccessMsg(`Margin updated to ${marginVal}% for ${editingPartner.name}. Recalculating ledger...`);
      // Re-fetch dashboard after short delay
      setTimeout(async () => {
        await fetchData(true);
        setEditingPartner(null);
        setSavingMargin(false);
      }, 900);
    } catch (err: any) {
      alert(err?.message || 'Failed to update partner margin');
      setSavingMargin(false);
    }
  };

  // Filtered recent invoices
  const filteredInvoices = useMemo(() => {
    if (!data?.recent_invoices) return [];
    return data.recent_invoices.filter((inv) => {
      // Status filter
      if (invoiceStatusFilter === 'pending' && inv.status !== 'pending' && inv.status !== 'unpaid') return false;
      if (invoiceStatusFilter === 'paid' && inv.status !== 'paid') return false;
      // Text search
      if (invoiceSearch.trim()) {
        const q = invoiceSearch.toLowerCase().trim();
        const numMatch = (inv.invoice_number || '').toLowerCase().includes(q);
        const nameMatch = (inv.customer_name || '').toLowerCase().includes(q);
        const bMatch = (inv.booking_number || '').toLowerCase().includes(q);
        if (!numMatch && !nameMatch && !bMatch) return false;
      }
      return true;
    });
  }, [data?.recent_invoices, invoiceStatusFilter, invoiceSearch]);

  // Filtered recent payments
  const filteredPayments = useMemo(() => {
    if (!data?.recent_payments) return [];
    return data.recent_payments.filter((pay) => {
      // Recon status filter
      if (paymentFilter === 'reconciled' && !pay.is_reconciled) return false;
      if (paymentFilter === 'pending' && pay.is_reconciled) return false;
      // Text search
      if (paymentSearch.trim()) {
        const q = paymentSearch.toLowerCase().trim();
        const refMatch = (pay.transaction_ref || '').toLowerCase().includes(q);
        const nameMatch = (pay.customer_name || '').toLowerCase().includes(q);
        if (!refMatch && !nameMatch) return false;
      }
      return true;
    });
  }, [data?.recent_payments, paymentFilter, paymentSearch]);

  // Calculations for KPI strip
  const netProfitSpread = useMemo(() => {
    if (!data) return 0;
    return Math.max(0, data.total_revenue - data.carrier_cost_accrued);
  }, [data]);

  const netProfitPercentage = useMemo(() => {
    if (!data || data.total_revenue <= 0) return 0;
    return ((netProfitSpread / data.total_revenue) * 100);
  }, [data, netProfitSpread]);

  const carrierCostPercentage = useMemo(() => {
    if (!data || data.total_revenue <= 0) return 0;
    return Math.min(100, (data.carrier_cost_accrued / data.total_revenue) * 100);
  }, [data]);

  const reconciledPaymentsCount = useMemo(() => {
    if (!data?.recent_payments) return 0;
    return data.recent_payments.filter((p) => p.is_reconciled).length;
  }, [data?.recent_payments]);

  const totalPaymentsCount = data?.recent_payments?.length || 0;
  const unreconciledCount = totalPaymentsCount - reconciledPaymentsCount;

  if (loading) {
    return (
      <div className="crm-smooth w-full max-w-[1440px] mx-auto p-12 flex flex-col items-center justify-center space-y-4">
        <div className="size-10 border-3 border-[var(--brand-primary)] border-t-transparent rounded-full animate-spin" />
        <div className="text-center">
          <p className="text-base font-semibold text-[var(--text-primary)]">Synchronizing Financial Ledgers</p>
          <p className="text-xs text-[var(--text-muted)] mt-1 font-mono">Aggregating freight accruals, receivables, and partner margin compliance...</p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="crm-smooth w-full max-w-[1440px] mx-auto p-6">
        <div className="p-6 bg-rose-500/10 text-rose-700 dark:text-rose-300 rounded-xl border border-rose-500/20 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="size-5 shrink-0" />
            <h3 className="font-bold text-base">Ledger Telemetry Unavailable</h3>
          </div>
          <p className="text-sm font-medium">{error || 'Could not connect to accounting aggregation service.'}</p>
          <div className="pt-2">
            <Button variant="outline" className="btn-compact" onClick={() => void fetchData()}>
              <RefreshCw size={14} className="mr-1.5" /> Retry Connection
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="crm-smooth w-full max-w-[1440px] mx-auto flex flex-col gap-6 pb-16 animate-in fade-in duration-300">
      {/* ── Unified Page Header ── */}
      <PageIntro
        icon={LayoutDashboard}
        title="Finance Overview"
        description="Executive revenue telemetry, receivables aging, carrier accruals, and partner margin compliance."
        stat="Real-Time Ledger"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)]"
              onClick={() => void fetchData(true)}
              disabled={refreshing}
            >
              <RefreshCw size={13} className={refreshing ? 'animate-spin text-[var(--brand-primary)]' : ''} />
              <span>{refreshing ? 'Syncing...' : 'Refresh'}</span>
            </Button>

            <Link href="/invoices">
              <Button
                variant="outline"
                className="btn-compact h-9 px-3 gap-1.5 text-xs font-semibold text-[var(--text-primary)] border-[var(--border-default)] hover:bg-[var(--bg-hover)]"
              >
                <FileText size={13} />
                <span>Proforma Invoices</span>
              </Button>
            </Link>

            <Link href="/payments">
              <Button
                variant="primary"
                className="btn-compact h-9 px-3.5 gap-1.5 text-xs font-bold"
              >
                <CreditCard size={13} />
                <span>Record Payment</span>
              </Button>
            </Link>
          </div>
        }
      />

      {/* ── Contiguous Executive 6-KPI Ribbon ── */}
      <div className="crm-kpi-bar @container">
        <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {/* KPI 1: Gross Billed Revenue */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setInvoiceStatusFilter((prev) => (prev === 'paid' ? 'all' : 'paid'))}
              title="Click to toggle Paid invoices filter"
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                invoiceStatusFilter === 'paid'
                  ? 'bg-emerald-500/10 dark:bg-emerald-500/15 ring-2 ring-inset ring-emerald-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Gross Revenue
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                  <DollarSign size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                ₹{data.total_revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium mt-1 truncate">
                <span className="text-[var(--text-secondary)]">Delivered & transit</span>
                <span className={`text-[10px] font-bold ${invoiceStatusFilter === 'paid' ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                  {invoiceStatusFilter === 'paid' ? '✓ Filter active' : '↳ Filter paid'}
                </span>
              </div>
              {invoiceStatusFilter === 'paid' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-emerald-500" />
              )}
            </button>
          </li>

          {/* KPI 2: Pending Receivables */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setInvoiceStatusFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))}
              title="Click to toggle Pending invoices filter"
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                invoiceStatusFilter === 'pending'
                  ? 'bg-amber-500/10 dark:bg-amber-500/15 ring-2 ring-inset ring-amber-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Receivables
                </span>
                <span className="p-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400">
                  <Clock size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight mt-1.5 tabular-nums">
                ₹{data.pending_receivables.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium mt-1 truncate">
                <span className="text-[var(--text-secondary)]">Unpaid bookings</span>
                <span className={`text-[10px] font-bold ${invoiceStatusFilter === 'pending' ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--text-muted)]'}`}>
                  {invoiceStatusFilter === 'pending' ? '✓ Filter active' : '↳ Filter pending'}
                </span>
              </div>
              {invoiceStatusFilter === 'pending' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-amber-500" />
              )}
            </button>
          </li>

          {/* KPI 3: Gross Margin % */}
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Gross Margin
                </span>
                <span className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-400">
                  <Percent size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {data.gross_margin_percentage.toFixed(1)}%
              </div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)] mt-1 truncate">
                {data.gross_margin_percentage >= 15 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Healthy target (≥ 15%)</span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">Sub-optimal threshold</span>
                )}
              </div>
            </div>
          </li>

          {/* KPI 4: Carrier Cost Accrued */}
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Carrier Costs
                </span>
                <span className="p-1.5 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-400">
                  <TrendingDown size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-rose-600 dark:text-rose-400 tracking-tight mt-1.5 tabular-nums">
                ₹{data.carrier_cost_accrued.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)] mt-1 truncate">
                Base freights & surcharges
              </div>
            </div>
          </li>

          {/* KPI 5: Net Operating Profit (Spread) */}
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-3.5 text-left bg-gradient-to-br from-emerald-50/50 to-emerald-100/30 dark:from-emerald-950/20 dark:to-emerald-900/10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Net Spread / Profit
                </span>
                <span className="p-1.5 rounded-lg bg-emerald-600 text-white shadow-xs">
                  <ShieldCheck size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 tracking-tight mt-1.5 tabular-nums">
                ₹{netProfitSpread.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <div className="text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-400 mt-1 truncate">
                {netProfitPercentage.toFixed(1)}% retained spread
              </div>
            </div>
          </li>

          {/* KPI 6: Inbound Settlement Status */}
          <li className="bg-[var(--bg-card)]">
            <button
              type="button"
              onClick={() => setPaymentFilter((prev) => (prev === 'reconciled' ? 'all' : 'reconciled'))}
              title="Click to toggle Reconciled payments"
              className={`relative flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-3.5 text-left transition-all hover:bg-[var(--bg-surface)] ${
                paymentFilter === 'reconciled'
                  ? 'bg-sky-500/10 dark:bg-sky-500/15 ring-2 ring-inset ring-sky-500'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Inbound Recon
                </span>
                <span className="p-1.5 rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-400">
                  <CheckCircle2 size={15} />
                </span>
              </div>
              <div className="text-2xl font-black text-[var(--text-primary)] tracking-tight mt-1.5 tabular-nums">
                {reconciledPaymentsCount} <span className="text-xs font-bold text-[var(--text-muted)]">/ {totalPaymentsCount}</span>
              </div>
              <div className="flex items-center justify-between text-[11px] font-medium mt-1 truncate">
                <span className="text-[var(--text-secondary)]">
                  {unreconciledCount > 0 ? `${unreconciledCount} pending audit` : '100% reconciled'}
                </span>
                <span className={`text-[10px] font-bold ${paymentFilter === 'reconciled' ? 'text-sky-600 dark:text-sky-400' : 'text-[var(--text-muted)]'}`}>
                  {paymentFilter === 'reconciled' ? '✓ Filtered' : '↳ Filter'}
                </span>
              </div>
              {paymentFilter === 'reconciled' && (
                <span className="absolute bottom-0 left-0 right-0 h-1 bg-sky-500" />
              )}
            </button>
          </li>
        </ul>
      </div>

      {/* ── Visual Telemetry & Operational Quick-Jump Bar ── */}
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
          {/* Left: Financial Allocation Progress Bar */}
          <div className="flex-1 min-w-0 pr-0 lg:pr-6 lg:border-r border-[var(--border-default)]">
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-primary)] mb-1.5">
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-[var(--brand-primary)]" />
                <span>Revenue Allocation Breakdown</span>
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                Carrier Cost ({carrierCostPercentage.toFixed(0)}%) · Retained Spread ({netProfitPercentage.toFixed(0)}%)
              </span>
            </div>
            {/* Split Bar */}
            <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex">
              <div
                style={{ width: `${carrierCostPercentage}%` }}
                className="h-full bg-rose-500 transition-all duration-500"
                title={`Carrier Cost: ₹${data.carrier_cost_accrued.toLocaleString('en-IN')}`}
              />
              <div
                style={{ width: `${Math.max(0, 100 - carrierCostPercentage)}%` }}
                className="h-full bg-emerald-500 transition-all duration-500"
                title={`Net Retained Profit: ₹${netProfitSpread.toLocaleString('en-IN')}`}
              />
            </div>
          </div>

          {/* Right: Quick Operational Jump Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mr-1">
              Quick Nav:
            </span>
            <Link
              href="/invoices"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors"
            >
              <span>Proforma Invoices</span>
              <ArrowUpRight size={12} className="text-[var(--text-muted)]" />
            </Link>
            <Link
              href="/vendor-bills"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors"
            >
              <span>Vendor Bills</span>
              <ArrowUpRight size={12} className="text-[var(--text-muted)]" />
            </Link>
            <Link
              href="/cash-handover"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors"
            >
              <span>Cash Handover</span>
              <ArrowUpRight size={12} className="text-[var(--text-muted)]" />
            </Link>
            {cashDeskEnabled && (
              <Link
                href="/cash-reconciliation"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors"
              >
                <span>Cash Recon</span>
                <ArrowUpRight size={12} className="text-[var(--text-muted)]" />
              </Link>
            )}
            <Link
              href="/pricing/lane-rates"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition-colors"
            >
              <span>Lane Rates</span>
              <ArrowUpRight size={12} className="text-[var(--text-muted)]" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── Main Operations Bento Grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Left 2 Columns: Invoices & Partner Margin Compliance ── */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Recent Invoices Ledger */}
          <section className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-[var(--brand-primary)] text-white shadow-xs">
                  <Receipt size={16} />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      Recent Invoices Ledger
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-[var(--text-secondary)] border border-[var(--border-default)]">
                      {filteredInvoices.length} {filteredInvoices.length === 1 ? 'record' : 'records'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                    Live proforma bills generated across hub desks & customer bookings
                  </p>
                </div>
              </div>

              {/* Header Right: Segmented Switcher & Search */}
              <div className="flex items-center gap-2.5 flex-wrap">
                {/* Status Segmented Switcher */}
                <div
                  role="radiogroup"
                  aria-label="Filter invoice status"
                  className="inline-flex shrink-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5"
                >
                  {(['all', 'pending', 'paid'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={invoiceStatusFilter === mode}
                      onClick={() => setInvoiceStatusFilter(mode)}
                      className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-bold transition-all uppercase ${
                        invoiceStatusFilter === mode
                          ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {mode === 'all' ? 'All' : mode === 'pending' ? 'Pending' : 'Paid'}
                    </button>
                  ))}
                </div>

                {/* Instant Search Input */}
                <div className="relative min-w-[min(160px,100%)]">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                    placeholder="Search invoice or client..."
                    className="w-full pl-8 pr-7 py-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
                  />
                  {invoiceSearch && (
                    <button
                      type="button"
                      onClick={() => setInvoiceSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <Link
                  href="/invoices"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-hover)] dark:text-emerald-400 hover:underline px-2 py-1"
                >
                  <span>Portal</span>
                  <ArrowUpRight size={13} />
                </Link>
              </div>
            </div>

            {/* Invoices Table */}
            {filteredInvoices.length === 0 ? (
              <div className="p-10 flex flex-col items-center justify-center text-center">
                <div className="size-12 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[var(--text-muted)] mb-3">
                  <Receipt size={22} />
                </div>
                <h3 className="text-sm font-bold text-[var(--text-primary)]">No invoices match selected criteria</h3>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mt-1">
                  {invoiceSearch || invoiceStatusFilter !== 'all'
                    ? 'Try clearing the search query or changing the status filter to view invoices.'
                    : 'No invoices have been issued in the current financial period yet.'}
                </p>
                <div className="flex items-center gap-2 mt-4">
                  {(invoiceSearch || invoiceStatusFilter !== 'all') && (
                    <Button
                      variant="outline"
                      className="btn-compact text-xs"
                      onClick={() => {
                        setInvoiceStatusFilter('all');
                        setInvoiceSearch('');
                      }}
                    >
                      Reset Filters
                    </Button>
                  )}
                  <Link href="/invoices">
                    <Button variant="primary" className="btn-compact text-xs font-semibold">
                      Create Proforma Invoice
                    </Button>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--bg-surface)] text-[var(--text-muted)] text-[10px] uppercase font-black tracking-wider border-b-2 border-[var(--border-default)]">
                      <th className="px-4 py-2.5">Invoice #</th>
                      <th className="px-4 py-2.5">Booking Ref</th>
                      <th className="px-4 py-2.5">Customer</th>
                      <th className="px-4 py-2.5">Date Issued</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5 text-center">Payment Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)] text-sm">
                    {filteredInvoices.map((inv) => {
                      const isPaid = inv.status === 'paid';
                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-[var(--bg-hover)] transition-colors group font-medium"
                        >
                          <td className="px-4 py-3">
                            <span className="font-mono font-bold text-xs text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                              {inv.invoice_number}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[var(--text-secondary)] border border-[var(--border-default)]">
                              {inv.booking_number || 'N/A'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-sm text-[var(--text-primary)]">
                              {inv.customer_name}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[var(--text-muted)] font-mono whitespace-nowrap">
                            {inv.created_at ? new Date(inv.created_at).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric'
                            }) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="font-black text-sm text-[var(--text-primary)] tabular-nums">
                              ₹{inv.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isPaid ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                                <span className="size-1.5 rounded-full bg-emerald-500" />
                                Paid
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                                <Clock size={11} />
                                {inv.status || 'Pending'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href="/invoices"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-hover)] dark:text-emerald-400 hover:underline"
                            >
                              <span>View</span>
                              <ExternalLink size={12} />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Card 2: Partner Margin & Rate Compliance Alerts */}
          <section className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-card)] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-400 shadow-xs">
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      Partner Margin & Rate Compliance
                    </h2>
                    {data.alerts.length > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/20">
                        {data.alerts.length} Warnings Active
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                        All Compliant
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                    Live compliance monitors detecting sub-5% markups and inactive carrier integrations
                  </p>
                </div>
              </div>

              <Link
                href="/pricing/lane-rates"
                className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-hover)] dark:text-emerald-400 hover:underline px-2 py-1"
              >
                <span>Lane Rates Master</span>
                <ArrowUpRight size={13} />
              </Link>
            </div>

            {/* Alerts Content */}
            <div className="p-5">
              {data.alerts.length === 0 ? (
                <div className="flex items-center gap-3 p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold">All Partner Rate Cards Compliant</p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      No active carrier partner has a configured margin below the recommended 5.0% enterprise baseline.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.alerts.map((alert, idx) => {
                    const isInactive = alert.issue.toLowerCase().includes('inactive');
                    return (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] transition-all"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {/* Code Avatar */}
                          <div className="size-9 shrink-0 rounded-lg bg-[var(--bg-card)] border border-[var(--border-default)] flex items-center justify-center font-mono font-bold text-xs text-[var(--text-primary)] shadow-xs">
                            {alert.code.slice(0, 3).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-[var(--text-primary)]">
                                {alert.name}
                              </h4>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-slate-800 text-[var(--text-secondary)] font-semibold">
                                {alert.code}
                              </span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                isInactive 
                                  ? 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300' 
                                  : 'bg-rose-500/10 text-rose-700 border-rose-500/20 dark:text-rose-400'
                              }`}>
                                {isInactive ? 'Inactive Route' : 'Margin < 5% Risk'}
                              </span>
                            </div>
                            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1">
                              {alert.issue}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] font-medium mt-0.5">
                              Recommended enterprise threshold: ≥ 12.0% markup on carrier base slab.
                            </p>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                          <Button
                            variant="primary"
                            className="btn-compact h-8 px-3 text-xs font-bold gap-1 shadow-xs"
                            onClick={() => handleOpenMarginModal(alert)}
                          >
                            <SlidersHorizontal size={12} />
                            <span>Fix Margin</span>
                          </Button>
                          <Link href="/pricing/lane-rates">
                            <Button
                              variant="outline"
                              className="btn-compact h-8 px-2.5 text-xs font-semibold border-[var(--border-default)] hover:bg-[var(--bg-card)]"
                              title="Inspect lane rate matrices"
                            >
                              <span>Lane Rates</span>
                              <ArrowUpRight size={12} className="ml-1" />
                            </Button>
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* ── Right Column: Inbound Payments & Operational Hub ── */}
        <div className="space-y-6">
          {/* Card 3: Inbound Collections Ledger */}
          <section className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-card)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shadow-xs">
                  <CreditCard size={16} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Inbound Collections
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                    Gateway transactions & counter receipts
                  </p>
                </div>
              </div>

              <Link
                href="/payments"
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                <span>All</span>
                <ArrowUpRight size={13} />
              </Link>
            </div>

            {/* Filter Switcher for Payments */}
            <div className="px-5 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-default)] flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] p-0.5">
                {(['all', 'reconciled', 'pending'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPaymentFilter(mode)}
                    className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-bold uppercase transition-all ${
                      paymentFilter === mode
                        ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {mode === 'all' ? 'All' : mode === 'reconciled' ? 'Recon' : 'Pending'}
                  </button>
                ))}
              </div>

              {/* Payment Search */}
              <div className="relative flex-1 max-w-[140px]">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  placeholder="Ref or client..."
                  className="w-full pl-6 pr-2 py-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-card)] text-[11px] text-[var(--text-primary)] focus:outline-none"
                />
              </div>
            </div>

            {/* Payments List */}
            <div className="p-4">
              {filteredPayments.length === 0 ? (
                <div className="py-8 px-4 flex flex-col items-center justify-center text-center">
                  <div className="size-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[var(--text-muted)] mb-2">
                    <CreditCard size={18} />
                  </div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">No recent payment events</p>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {paymentSearch || paymentFilter !== 'all'
                      ? 'No records match search parameters.'
                      : 'Collections made at counter or online checkouts will appear in this stream.'}
                  </p>
                  <div className="pt-3">
                    <Link href="/payments">
                      <Button variant="outline" className="btn-compact text-xs">
                        View Payments Ledger
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredPayments.map((pay) => (
                    <div
                      key={pay.id}
                      className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] transition-all flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {pay.customer_name || 'Walk-in Counter'}
                        </p>
                        <p className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
                          {pay.transaction_ref}
                        </p>
                        <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                          {pay.collected_at ? new Date(pay.collected_at).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                            day: 'numeric',
                            month: 'short'
                          }) : '—'}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="text-sm font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                          +₹{pay.amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                        </p>
                        {pay.is_reconciled ? (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 mt-1 uppercase">
                            <CheckCircle2 size={10} /> Reconciled
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20 mt-1 uppercase">
                            <Clock size={10} /> Pending Recon
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Card 4: Financial Operations & Compliance Hub */}
          <section className="flex flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] overflow-hidden">
            <div className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--bg-card)] flex items-center gap-2.5">
              <span className="p-2 rounded-lg bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 shadow-xs">
                <Building2 size={16} />
              </span>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Operations & Ledger Hub
                </h2>
                <p className="text-xs text-[var(--text-muted)] font-medium mt-0.5">
                  Core accounting routines and compliance workflows
                </p>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-default)] text-xs">
              <Link
                href="/invoices"
                className="flex items-center justify-between p-3.5 hover:bg-[var(--bg-surface)] transition-colors group"
              >
                <div>
                  <h4 className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                    Proforma Invoices & Billing
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Generate and issue formal GST-compliant commercial invoices
                  </p>
                </div>
                <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" />
              </Link>

              <Link
                href="/vendor-bills"
                className="flex items-center justify-between p-3.5 hover:bg-[var(--bg-surface)] transition-colors group"
              >
                <div>
                  <h4 className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                    Vendor Bills & Carrier Payables
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Verify airway bills, airline freight charges & 3PL invoices
                  </p>
                </div>
                <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" />
              </Link>

              <Link
                href="/cash-handover"
                className="flex items-center justify-between p-3.5 hover:bg-[var(--bg-surface)] transition-colors group"
              >
                <div>
                  <h4 className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                    Cash Custody & Handover
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Hub teller shift handoffs and vault custody transfers
                  </p>
                </div>
                <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" />
              </Link>

              {cashDeskEnabled && (
                <Link
                  href="/cash-reconciliation"
                  className="flex items-center justify-between p-3.5 hover:bg-[var(--bg-surface)] transition-colors group"
                >
                  <div>
                    <h4 className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                      Cash &amp; COD Reconciliation
                    </h4>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Match bank deposit slips against booking counter ledger
                    </p>
                  </div>
                  <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" />
                </Link>
              )}

              <Link
                href="/pricing/lane-rates"
                className="flex items-center justify-between p-3.5 hover:bg-[var(--bg-surface)] transition-colors group"
              >
                <div>
                  <h4 className="font-bold text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] transition-colors">
                    Lane Rates & Surcharge Matrix
                  </h4>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Configure origin-destination base rates and partner commission
                  </p>
                </div>
                <ArrowUpRight size={14} className="text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0" />
              </Link>
            </div>
          </section>
        </div>
      </div>

      {/* ── Quick Margin Adjustment Modal ── */}
      {editingPartner && (
        <PortalModal
          isOpen={true}
          onClose={() => {
            if (!savingMargin) setEditingPartner(null);
          }}
          title={
            <div className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <SlidersHorizontal size={18} className="text-[var(--brand-primary)]" />
              <span>Adjust Partner Margin: {editingPartner.name}</span>
            </div>
          }
          subtitle={
            <span className="font-mono text-xs text-[var(--text-muted)]">
              Partner Code: {editingPartner.code} · Current Alert: {editingPartner.issue}
            </span>
          }
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleSaveMargin} className="space-y-4 pt-1">
            {saveSuccessMsg ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <p className="text-xs font-semibold">{saveSuccessMsg}</p>
              </div>
            ) : (
              <>
                <div className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)]">
                  <p className="text-xs text-[var(--text-secondary)] font-medium">
                    To resolve this alert and ensure profitable courier operations, set the margin percentage to at least <strong className="text-[var(--text-primary)]">5.0%</strong> (recommended: 12.0% - 18.0%).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wide">
                    Margin Percentage (%) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      required
                      value={marginPctInput}
                      onChange={(e) => setMarginPctInput(e.target.value)}
                      placeholder="e.g. 12.5"
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-muted)]">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Applied on top of carrier base tariff for retail and standard accounts.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wide">
                    Flat Additional Margin (INR)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={marginFlatInput}
                      onChange={(e) => setMarginFlatInput(e.target.value)}
                      placeholder="0"
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-sm font-bold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-muted)]">
                      ₹
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between p-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">Partner Status</p>
                    <p className="text-[11px] text-[var(--text-muted)]">Enable carrier for automated rate estimation</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={partnerActiveInput}
                      onChange={(e) => setPartnerActiveInput(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white dark:border-white/10 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white dark:bg-[var(--bg-card)] after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--brand-primary)]"></div>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[var(--border-default)]">
                  <Button
                    type="button"
                    variant="outline"
                    className="btn-compact text-xs"
                    onClick={() => setEditingPartner(null)}
                    disabled={savingMargin}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    className="btn-compact text-xs font-bold"
                    disabled={savingMargin}
                  >
                    {savingMargin ? 'Saving & Applying...' : 'Save & Recalculate'}
                  </Button>
                </div>
              </>
            )}
          </form>
        </PortalModal>
      )}
    </div>
  );
}
