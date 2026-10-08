'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, fieldApi, CashTransaction, HubManagerOut } from '@/lib/api';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, ShieldCheck, Send,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';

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

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="stat-card stat-card--rose">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-rose-100 text-rose-600 dark:text-rose-400 rounded-xl"><Clock size={20} /></div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">In My Hand</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white">₹{stats.pendingAmount.toLocaleString('en-IN')}</h3>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{stats.pendingCount} not yet handed over</p>
        </div>

        <div className="stat-card stat-card--amber">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-amber-100 text-amber-600 dark:text-amber-400 rounded-xl"><Send size={20} /></div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Handed Over, Unreconciled</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white">₹{stats.handedOverAmount.toLocaleString('en-IN')}</h3>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{stats.handedOverCount} awaiting finance sign-off</p>
        </div>

        <div className="stat-card stat-card--emerald">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl"><CheckCircle2 size={20} /></div>
            <div>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Reconciled</p>
              <h3 className="text-2xl font-black text-slate-900 dark:text-white">{stats.reconciledCount}</h3>
            </div>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Confirmed by finance</p>
        </div>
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
                  <tr key={t.id} className="hover:bg-slate-50/5 dark:hover:bg-white/5/60 transition-colors">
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
