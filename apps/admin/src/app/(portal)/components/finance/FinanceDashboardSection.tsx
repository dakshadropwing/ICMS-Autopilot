'use client';

import React, { useState, useEffect } from 'react';
import { financeApi, FinanceDashboard } from '@/lib/api';
import {
  TrendingUp,
  DollarSign,
  AlertTriangle,
  Receipt,
  CreditCard,
  Percent,
  Clock,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import Link from 'next/link';
import { Button } from '@uniex/shared-ui';
import { IconChip, Avatar } from '../crm/CrmDashboardPanels';
import { relativeDay } from '../crm/crmMetrics';

const inr = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function FinanceDashboardSection() {
  const [data, setData] = useState<FinanceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await financeApi.getDashboard();
        setData(res);
      } catch (err: any) {
        setError(err?.message || 'Failed to load finance dashboard');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="p-10 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-4">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-sm font-medium">Loading financial metrics...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 rounded-2xl border border-red-200 dark:border-red-500/30">
        <AlertTriangle className="w-5 h-5 mb-2" />
        <h3 className="font-bold">Dashboard Error</h3>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  const filteredInvoices = data.recent_invoices.filter(inv => {
    if (invoiceStatusFilter === 'all') return true;
    if (invoiceStatusFilter === 'pending') return inv.status === 'pending' || inv.status === 'unpaid';
    if (invoiceStatusFilter === 'paid') return inv.status === 'paid';
    return true;
  });

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Finance Overview
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            High-level financial KPIs, recent transactions, and partner margin alerts. Click KPI cards to filter transactions.
          </p>
        </div>
      </header>

      {/* KPI strip — featured revenue tile anchors the row, matching the CRM/Operations dashboard pattern */}
      <div className="@container">
        <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-4">
          <li className="bg-[var(--bg-card)] relative">
            <button
              type="button"
              onClick={() => setInvoiceStatusFilter(prev => prev === 'paid' ? 'all' : 'paid')}
              title="Filter paid invoices"
              className="flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-colors bg-gradient-to-br from-amber-800 to-amber-700 hover:brightness-110 focus-visible:relative focus-visible:z-10"
            >
              {invoiceStatusFilter === 'paid' && (
                <span className="absolute top-3 right-3 bg-white/20 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                  Filtered
                </span>
              )}
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Revenue</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <DollarSign size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                {inr(data.total_revenue)}
              </span>
              <span className="mt-2 flex items-center justify-between gap-2 text-xs font-medium text-white/80">
                <span>From delivered & transit shipments</span>
                <span className="text-[10px]">↳ filter paid</span>
              </span>
            </button>
          </li>

          <li className="bg-[var(--bg-card)] relative">
            <button
              type="button"
              onClick={() => setInvoiceStatusFilter(prev => prev === 'pending' ? 'all' : 'pending')}
              title="Filter pending receivables"
              className="flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-colors bg-sky-50 dark:bg-sky-500/10 hover:brightness-95 dark:hover:brightness-125 focus-visible:relative focus-visible:z-10"
            >
              {invoiceStatusFilter === 'pending' && (
                <span className="absolute top-3 right-3 bg-sky-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full">
                  Filtered
                </span>
              )}
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Pending Receivables</span>
                <IconChip icon={Clock} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {inr(data.pending_receivables)}
              </span>
              <span className="mt-2 flex items-center justify-between gap-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                <span>Unpaid invoices & pending cash</span>
                <span className="text-[10px] text-[var(--text-muted)]">↳ filter pending</span>
              </span>
            </button>
          </li>

          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-indigo-50 dark:bg-indigo-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Gross Margin</span>
                <IconChip icon={Percent} tone="indigo" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {data.gross_margin_percentage.toFixed(1)}%
              </span>
              <span className="mt-2 text-xs font-medium text-indigo-700 dark:text-indigo-300">Overall system profitability</span>
            </div>
          </li>

          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-rose-50 dark:bg-rose-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Carrier Cost</span>
                <IconChip icon={TrendingUp} tone="rose" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {inr(data.carrier_cost_accrued)}
              </span>
              <span className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">Base costs + surcharges accrued</span>
            </div>
          </li>
        </ul>
      </div>

      {/* Bento Grid layout */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @5xl:grid-cols-3">

          {/* Left Column: Invoices & Alerts */}
          <div className="@5xl:col-span-2 flex flex-col gap-4">
            <section className="@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
              <header className="flex min-h-[3.5rem] flex-wrap items-center justify-between gap-3 rounded-t-xl border-b px-4 bg-amber-50 dark:bg-amber-500/10 border-amber-100/15 dark:border-amber-400/30">
                <div className="flex min-w-0 items-center gap-2.5">
                  <IconChip icon={Receipt} tone="amber" />
                  <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Recent Invoices</h2>
                  {invoiceStatusFilter !== 'all' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      {invoiceStatusFilter.toUpperCase()}
                      <button onClick={() => setInvoiceStatusFilter('all')} className="hover:opacity-80" aria-label="Clear filter">✕</button>
                    </span>
                  )}
                </div>
                <Link href="/invoices" className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md text-[13px] font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300">
                  View all <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              </header>
              <div className="flex-1 px-4 pb-4">
                {filteredInvoices.length === 0 ? (
                  <div className="flex items-start gap-3 rounded-lg p-3 mt-3 bg-amber-50 dark:bg-amber-500/10">
                    <IconChip icon={Receipt} tone="amber" size="lg" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">No invoices match the selected filter</p>
                      <p className="mt-0.5 text-[13px] text-[var(--text-subtle)]">Try clearing the filter to see all recent invoices.</p>
                      <Button variant="outline" className="btn-compact mt-3" onClick={() => setInvoiceStatusFilter('all')}>
                        Show all
                      </Button>
                    </div>
                  </div>
                ) : (
                  <ul className="mt-3 divide-y divide-[var(--border-soft)]">
                    {filteredInvoices.map((inv) => (
                      <li key={inv.id} className="flex items-center gap-3 py-2.5">
                        <Avatar name={inv.customer_name} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">{inv.customer_name}</p>
                          <p className="font-mono text-xs text-[var(--text-subtle)]">{inv.invoice_number} · {relativeDay(inv.created_at)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-semibold tabular-nums text-[var(--text-primary)]">{inr(inv.amount)}</p>
                          <span className={`mt-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                            inv.status === 'paid'
                              ? 'bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 ring-emerald-200/15 dark:text-emerald-300 dark:ring-emerald-400'
                              : 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 ring-amber-200/15 dark:text-amber-300 dark:ring-amber-400'
                          }`}>
                            {inv.status}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {data.alerts.length > 0 && (
              <section className="@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
                <header className="flex min-h-[3.5rem] items-center gap-2.5 rounded-t-xl border-b px-4 bg-rose-50 dark:bg-rose-500/10 border-rose-100/15 dark:border-rose-400/30">
                  <IconChip icon={AlertTriangle} tone="rose" />
                  <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Partner Margin Alerts</h2>
                  <span className="ml-auto rounded-full bg-rose-100/20 dark:bg-rose-500/10 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    {data.alerts.length}
                  </span>
                </header>
                <div className="flex-1 px-4 pb-4">
                  <ul className="mt-3 flex flex-col gap-2">
                    {data.alerts.map((alert, idx) => (
                      <li key={idx} className="flex items-center justify-between gap-3 rounded-lg border border-rose-100/15 dark:border-rose-400/30 bg-rose-50 dark:bg-rose-500/10 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">{alert.name} <span className="text-[var(--text-muted)] font-normal">({alert.code})</span></p>
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{alert.issue}</p>
                        </div>
                        <Link
                          href="/delivery-partners"
                          className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-bold uppercase text-white hover:bg-rose-700 transition-colors"
                        >
                          Fix
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Payments */}
          <section className="@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
            <header className="flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-100 dark:border-emerald-500/20">
              <div className="flex min-w-0 items-center gap-2.5">
                <IconChip icon={CreditCard} tone="brand" />
                <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Inbound Payments</h2>
              </div>
              <Link href="/payments" className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md text-[13px] font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300">
                All <ArrowUpRight size={14} aria-hidden="true" />
              </Link>
            </header>
            <div className="flex-1 px-4 pb-4">
              {data.recent_payments.length === 0 ? (
                <div className="flex items-start gap-3 rounded-lg p-3 mt-3 bg-emerald-50 dark:bg-emerald-500/10">
                  <IconChip icon={CreditCard} tone="brand" size="lg" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)]">No recent payments</p>
                    <p className="mt-0.5 text-[13px] text-[var(--text-subtle)]">Inbound payments will appear here as they're collected.</p>
                  </div>
                </div>
              ) : (
                <ul className="mt-3 flex flex-col gap-2">
                  {data.recent_payments.map((pay) => (
                    <li key={pay.id} className="flex items-center gap-3 rounded-lg bg-[var(--bg-hover)] px-3 py-2.5">
                      <Avatar name={pay.customer_name || 'Walk-in'} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">{pay.customer_name || 'Walk-in'}</p>
                        <p className="font-mono text-[11px] text-[var(--text-subtle)]">{pay.transaction_ref} · {relativeDay(pay.collected_at)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">+{inr(pay.amount)}</p>
                        {pay.is_reconciled ? (
                          <span className="flex items-center justify-end gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase mt-0.5">
                            <CheckCircle2 className="w-3 h-3" /> Reconciled
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-[var(--brand-hover)] dark:text-emerald-300 uppercase mt-0.5 block">Pending recon</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
