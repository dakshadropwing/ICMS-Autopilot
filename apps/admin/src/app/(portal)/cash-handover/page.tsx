'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, fieldApi, CashTransaction, HubManagerOut } from '@/lib/api';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, ShieldCheck, Send,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { IconChip } from '../components/crm/CrmDashboardPanels';

export default function CashHandoverPage() {
  const [transactions, setTransactions] = useState<CashTransaction[]>([]);
  const [hubManagers, setHubManagers] = useState<HubManagerOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [handingOver, setHandingOver] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [hubManagerId, setHubManagerId] = useState<string>('');
  const [note, setNote] = useState('');

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const [txns, managers] = await Promise.all([
        cashApi.myTransactions(),
        fieldApi.hubManagers(),
      ]);
      setTransactions(txns);
      setHubManagers(managers);
      setSelectedIds(new Set());
    } catch (err: any) {
      setError(err?.message || 'Failed to load your cash collections');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const notHandedOver = transactions.filter((t) => !t.is_handed_over);
    const handedOverPending = transactions.filter((t) => t.is_handed_over && !t.is_reconciled);
    const reconciled = transactions.filter((t) => t.is_reconciled);
    return {
      pendingCount: notHandedOver.length,
      pendingAmount: notHandedOver.reduce((s, t) => s + t.amount, 0),
      handedOverCount: handedOverPending.length,
      handedOverAmount: handedOverPending.reduce((s, t) => s + t.amount, 0),
      reconciledCount: reconciled.length,
    };
  }, [transactions]);

  const handoverable = transactions.filter((t) => !t.is_handed_over);
  const selectedTotal = transactions
    .filter((t) => selectedIds.has(t.id))
    .reduce((s, t) => s + t.amount, 0);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    const ids = handoverable.map((t) => t.id);
    setSelectedIds((prev) => (prev.size === ids.length ? new Set() : new Set(ids)));
  };

  const handleHandover = async () => {
    if (selectedIds.size === 0 || !hubManagerId) return;
    if (!confirm(`Hand over ₹${selectedTotal.toLocaleString('en-IN')} (${selectedIds.size} transaction(s)) to the selected hub manager?`)) return;
    setHandingOver(true);
    try {
      await cashApi.handover({
        transaction_ids: Array.from(selectedIds),
        hub_manager_id: Number(hubManagerId),
        note: note.trim() || undefined,
      });
      setNote('');
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to hand over cash');
    } finally {
      setHandingOver(false);
    }
  };

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Cash Handover
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Cash you&apos;ve collected from customers — hand it over to a hub manager once you&apos;re back at the hub. {transactions.length} shown.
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
                <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">In My Hand</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                  <Clock size={16} aria-hidden="true" />
                </span>
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                ₹{stats.pendingAmount.toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-white/80">{stats.pendingCount} not yet handed over</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Handed Over, Unreconciled</span>
                <IconChip icon={Send} tone="sky" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                ₹{stats.handedOverAmount.toLocaleString('en-IN')}
              </span>
              <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">{stats.handedOverCount} awaiting finance sign-off</span>
            </div>
          </li>
          <li className="bg-[var(--bg-card)]">
            <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Reconciled</span>
                <IconChip icon={CheckCircle2} tone="brand" />
              </span>
              <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {stats.reconciledCount}
              </span>
              <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Confirmed by finance</span>
            </div>
          </li>
        </ul>
      </div>

      {handoverable.length > 0 && (
        <div className="premium-bezel p-4 sm:p-5 flex flex-col md:flex-row md:items-end gap-4">
          <div className="flex-1 min-w-0">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">Hand over to</label>
            <select
              value={hubManagerId}
              onChange={(e) => setHubManagerId(e.target.value)}
              className="w-full px-3 py-2.5 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
            >
              <option value="">Select a hub manager...</option>
              {hubManagers.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name || m.email} ({m.role.replace(/_/g, ' ')})</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-0">
            <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider block mb-1.5">Note (optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. handed over at hub counter"
              className="w-full px-3 py-2.5 border border-slate-200 dark:border-white/10 rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
            />
          </div>
          <button
            type="button"
            onClick={handleHandover}
            disabled={handingOver || selectedIds.size === 0 || !hubManagerId}
            className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer shrink-0"
          >
            {handingOver ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
            <span>Hand Over {selectedIds.size > 0 ? `₹${selectedTotal.toLocaleString('en-IN')}` : 'Selected'}</span>
          </button>
        </div>
      )}

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10">
          <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider">My Collected Cash</h4>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading your cash collections...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
              <Banknote size={28} />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white">No Cash Collected Yet</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Cash you collect on delivery will show up here for handover.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.size > 0 && selectedIds.size === handoverable.length}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 dark:border-white/15"
                    />
                  </th>
                  <th className="py-3 px-4">Booking #</th>
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-center">OTP Verified</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <td className="py-3.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(t.id)}
                        disabled={t.is_handed_over}
                        onChange={() => toggleSelect(t.id)}
                        className="rounded border-slate-300 dark:border-white/15 disabled:opacity-30"
                      />
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">{t.booking_number || t.shipment_id}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400">{t.transaction_ref}</td>
                    <td className="py-3.5 px-4 text-right font-black text-slate-900 dark:text-white">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-slate-300 dark:text-slate-400">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 size={10} /> RECONCILED
                        </span>
                      ) : t.is_handed_over ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 dark:text-amber-300">
                          <Send size={10} /> HANDED OVER
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-800 dark:text-rose-300">
                          <Clock size={10} /> WITH ME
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
