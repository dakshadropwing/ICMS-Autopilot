'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, CashTransaction } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, Truck, ShieldCheck,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const CAN_RECONCILE_ROLES = ['finance', 'admin', 'superadmin'];

export default function CashReconciliationPage() {
  const { user } = useAuth();
  const canReconcile = !!user?.role && CAN_RECONCILE_ROLES.includes(user.role);

  const [transactions, setTransactions] = useState<CashTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);

  const [filter, setFilter] = useState<'ALL' | 'unreconciled' | 'reconciled'>('unreconciled');
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const params = filter === 'ALL' ? undefined : { reconciled: filter === 'reconciled' };
      const res = await cashApi.listTransactions(params);
      setTransactions(res);
      setSelectedIds(new Set());
    } catch (err: any) {
      setError(err?.message || 'Failed to load cash transactions');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const unreconciled = transactions.filter((t) => !t.is_reconciled);
    const handedNotReconciled = transactions.filter((t) => t.is_handed_over && !t.is_reconciled);
    const reconciled = transactions.filter((t) => t.is_reconciled);
    return {
      pendingCount: unreconciled.length,
      pendingAmount: unreconciled.reduce((s, t) => s + t.amount, 0),
      handedCount: handedNotReconciled.length,
      // CashTxnOut doesn't expose reconciled_at, only collected_at — so this
      // is "total reconciled in the current view", not literally "today".
      reconciledCount: reconciled.length,
      reconciledAmount: reconciled.reduce((s, t) => s + t.amount, 0),
    };
  }, [transactions]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const selectable = transactions.filter((t) => !t.is_reconciled).map((t) => t.id);
    setSelectedIds((prev) => (prev.size === selectable.length ? new Set() : new Set(selectable)));
  };

  const handleReconcile = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Mark ${selectedIds.size} cash transaction(s) as reconciled?`)) return;
    setReconciling(true);
    try {
      await cashApi.reconcile({ transaction_ids: Array.from(selectedIds) });
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to reconcile transactions');
    } finally {
      setReconciling(false);
    }
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Cash Reconciliation
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Cash collected by pickup executives and riders, handed over to hubs, and reconciled by finance. {transactions.length} shown.
          </p>
        </div>
        <Button variant="outline" className="btn-compact" onClick={() => loadData(true)} disabled={refreshing}>
          <RefreshCw size={14} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </Button>
      </header>

      {error && (
        <div className="premium-bezel p-4 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-300 text-xs font-semibold">{error}</div>
      )}

      <div className="@container">
        <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-3">
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-amber-800 to-amber-700">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Pending Reconciliation</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Clock size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                ₹{stats.pendingAmount.toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">{stats.pendingCount} transaction(s)</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Handed Over, Unreconciled</span>
                <IconChip icon={Truck} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.handedCount}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">At hub, awaiting finance sign-off</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Reconciled (this view)</span>
                <IconChip icon={CheckCircle2} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                ₹{stats.reconciledAmount.toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{stats.reconciledCount} transaction(s) cleared</span>
            </div>
          </li>
        </ul>
      </div>

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'unreconciled', label: 'Unreconciled' },
              { id: 'reconciled', label: 'Reconciled' },
              { id: 'ALL', label: 'All' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  filter === tab.id ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/10 dark:hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {canReconcile && selectedIds.size > 0 && (
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconciling}
              className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {reconciling ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              <span>Reconcile Selected ({selectedIds.size})</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading cash transactions...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
              <Banknote size={28} />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white">No Cash Transactions Found</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">No cash-on-delivery collections match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  {canReconcile && (
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={selectedIds.size > 0 && selectedIds.size === transactions.filter((t) => !t.is_reconciled).length}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-300 dark:border-white/15"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">Booking #</th>
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-center">OTP Verified</th>
                  <th className="py-3 px-4 text-center">Handed Over</th>
                  <th className="py-3 px-4 text-center">Reconciled</th>
                  <th className="py-3 px-4">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    {canReconcile && (
                      <td className="py-3.5 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(t.id)}
                          disabled={t.is_reconciled}
                          onChange={() => toggleSelect(t.id)}
                          className="rounded border-slate-300 dark:border-white/15 disabled:opacity-30"
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">{t.booking_number || t.shipment_id}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400">{t.transaction_ref}</td>
                    <td className="py-3.5 px-4 text-right font-black text-slate-900 dark:text-white">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-slate-300 dark:text-slate-400">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_handed_over ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <Clock size={14} className="text-amber-500 mx-auto" />}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 size={10} /> DONE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300">
                          <Clock size={10} /> PENDING
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-[11px]">{t.collected_at ? new Date(t.collected_at).toLocaleString('en-IN') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
