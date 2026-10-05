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
  LayoutDashboard,
  CheckCircle2
} from 'lucide-react';
import PageIntro from '../PageIntro';
import Link from 'next/link';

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
      <div className="crm-smooth p-10 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-4">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-sm font-medium">Loading financial metrics...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 text-red-700 rounded-2xl border border-red-200">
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
    <div className="crm-smooth max-w-[1440px] mx-auto flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16 animate-in fade-in duration-300">
      <PageIntro
        icon={LayoutDashboard}
        title="Finance Overview"
        description="High-level financial KPIs, recent transactions, and partner margin alerts. Click KPI cards to filter transactions."
        stat="Real-time"
      />

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <button
          type="button"
          onClick={() => setInvoiceStatusFilter(prev => prev === 'paid' ? 'all' : 'paid')}
          className={`relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer relative ${
            invoiceStatusFilter === 'paid'
              ? 'ring-2 ring-emerald-600 shadow-md bg-emerald-50/60 border-emerald-500'
              : 'hover:border-[var(--border-strong)]'
          }`}
        >
          {invoiceStatusFilter === 'paid' && (
            <div className="absolute top-3 right-3 bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
              Filtered
            </div>
          )}
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 p-3 rounded-xl shadow-sm border border-emerald-100 dark:border-emerald-500/20">
              <DollarSign size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] text-[10px] uppercase tracking-widest font-bold text-gray-500 dark:text-gray-400">Total Revenue</p>
              <h3 className="text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1">₹{data.total_revenue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</h3>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>From delivered & transit shipments</span>
            <span className="text-[10px] text-[var(--text-muted)]">↳ filter paid</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setInvoiceStatusFilter(prev => prev === 'pending' ? 'all' : 'pending')}
          className={`relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer relative ${
            invoiceStatusFilter === 'pending'
              ? 'ring-2 ring-amber-500 shadow-md bg-amber-50/60 border-amber-500'
              : 'hover:border-[var(--border-strong)]'
          }`}
        >
          {invoiceStatusFilter === 'pending' && (
            <div className="absolute top-3 right-3 bg-amber-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-xs">
              Filtered
            </div>
          )}
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 p-3 rounded-xl shadow-sm border border-amber-100 dark:border-amber-500/20">
              <Clock size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] text-[10px] uppercase tracking-widest font-bold text-gray-500 dark:text-gray-400">Pending Receivables</p>
              <h3 className="text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1">₹{data.pending_receivables.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</h3>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)] font-medium">
            <span>Unpaid invoices & pending cash</span>
            <span className="text-[10px] text-[var(--text-muted)]">↳ filter pending</span>
          </div>
        </button>

        <div className="relative p-6 rounded-2xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 transition-all duration-300 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.05)] overflow-hidden group">
          <div className="flex items-center gap-4 mb-4">
            <div className="bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 p-3 rounded-xl shadow-sm border border-indigo-100 dark:border-indigo-500/20">
              <Percent size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] text-[10px] uppercase tracking-widest font-bold text-gray-500 dark:text-gray-400">Gross Margin</p>
              <h3 className="text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1">{data.gross_margin_percentage.toFixed(1)}%</h3>
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-medium">Overall system profitability</p>
        </div>

        <div className="relative p-5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-default)] hover:border-[var(--border-hover)] transition-colors overflow-hidden group">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400 p-3 rounded-xl shadow-sm border border-rose-100 dark:border-rose-500/20">
              <TrendingUp size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] text-[10px] uppercase tracking-widest font-bold text-gray-500 dark:text-gray-400">Carrier Cost</p>
              <h3 className="text-3xl font-black tracking-tighter text-gray-900 dark:text-white tabular-nums mt-1">₹{data.carrier_cost_accrued.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</h3>
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-medium">Base costs + surcharges accrued</p>
        </div>
      </div>

      {/* Bento Grid layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Invoices & Alerts */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-3xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
            <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <Receipt className="w-5 h-5 text-[var(--brand-hover)]" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">Recent Invoices</h2>
                {invoiceStatusFilter !== 'all' && (
                  <span className="ml-2 px-2.5 py-0.5 rounded-full bg-[var(--brand-primary)] text-white text-[11px] font-bold flex items-center gap-1">
                    <span>{invoiceStatusFilter.toUpperCase()}</span>
                    <button onClick={() => setInvoiceStatusFilter('all')} className="hover:opacity-80">✕</button>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {invoiceStatusFilter !== 'all' && (
                  <button
                    onClick={() => setInvoiceStatusFilter('all')}
                    className="text-xs font-semibold text-rose-600 hover:text-rose-700 underline"
                  >
                    Clear Filter
                  </button>
                )}
                <Link href="/invoices" className="text-xs font-bold text-[var(--brand-hover)] hover:text-[var(--brand-hover)] transition-colors">
                  View All →
                </Link>
              </div>
            </div>
            
            {filteredInvoices.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] italic py-4 text-center">
                No invoices match the selected filter.
                <button onClick={() => setInvoiceStatusFilter('all')} className="ml-2 text-xs text-[var(--brand-hover)] font-bold underline">
                  Show All
                </button>
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-[#111]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50/50 dark:bg-gray-900/50 text-gray-500 dark:text-gray-400 text-[10px] uppercase font-black tracking-widest border-b border-gray-100 dark:border-gray-800">
                    <tr>
                      <th className="px-4 py-3">Invoice #</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                        <td className="px-4 py-3 font-mono font-medium text-[var(--text-secondary)]">{inv.invoice_number}</td>
                        <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">{inv.customer_name}</td>
                        <td className="px-4 py-3 font-bold text-[var(--text-primary)]">₹{inv.amount.toLocaleString('en-IN')}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${inv.status === 'paid' ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20 dark:text-emerald-400' : 'bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400'}`}>
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {data.alerts.length > 0 && (
            <div className="p-6 rounded-2xl bg-rose-500/5 border border-rose-500/20">
              <div className="flex items-center gap-2 text-rose-800 mb-4">
                <AlertTriangle className="w-5 h-5" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">Partner Margin Alerts</h2>
              </div>
              <div className="space-y-3">
                {data.alerts.map((alert, idx) => (
                  <div key={idx} className="premium-bezel flex items-center justify-between p-3">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">{alert.name} ({alert.code})</p>
                      <p className="text-xs text-rose-600 font-medium">{alert.issue}</p>
                    </div>
                    <Link href="/delivery-partners" className="text-[11px] font-semibold uppercase px-3 py-1 bg-[var(--bg-card)] border border-rose-500/20 text-rose-600 rounded-md hover:bg-rose-50 transition-colors">
                      Fix
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Payments */}
        <div className="space-y-6">
          <div className="p-6 rounded-3xl bg-white dark:bg-[#111] border border-gray-100 dark:border-gray-800 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)]">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2 text-[var(--text-primary)]">
                <CreditCard className="w-5 h-5 text-emerald-500" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">Inbound Payments</h2>
              </div>
              <Link href="/payments" className="text-xs font-bold text-emerald-600 hover:text-emerald-800 transition-colors">
                All →
              </Link>
            </div>

            {data.recent_payments.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] italic">No recent payments.</p>
            ) : (
              <div className="space-y-3">
                {data.recent_payments.map((pay) => (
                  <div key={pay.id} className="premium-bezel flex items-center justify-between p-3 bg-[var(--bg-surface)]/50 hover: hover: transition-all">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">{pay.customer_name || 'Walk-in'}</p>
                      <p className="text-[10px] font-mono text-[var(--text-muted)] mt-0.5">{pay.transaction_ref}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-emerald-600">+₹{pay.amount.toLocaleString('en-IN')}</p>
                      {pay.is_reconciled ? (
                        <span className="flex items-center justify-end gap-1 text-[9px] font-bold text-emerald-600 uppercase mt-1">
                          <CheckCircle2 className="w-3 h-3" /> Reconciled
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold text-[var(--brand-hover)] uppercase mt-1 block">Pending Recon</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
