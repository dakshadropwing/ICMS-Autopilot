'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, CashTransaction } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, Truck, ShieldCheck,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';

const CAN_RECONCILE_ROLES = ['finance', 'admin', 'superadmin', 'hub_manager'];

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
    <div className="crm-smooth max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Banknote}
          title="Cash Reconciliation"
          description="Cash collected by pickup executives and riders, handed over to hubs, and reconciled by finance."
          stat={`${transactions.length} shown`}
        />
        <button
          type="button"
          onClick={() => loadData(true)}
          disabled={refreshing}
          className="premium-bezel p-2.5 text-[var(--text-secondary)] hover:text-emerald-700 hover:bg-[var(--bg-surface)] transition-all cursor-pointer shrink-0"
          title="Refresh"
        >
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </div>

      {error && (
        <div className="premium-bezel p-4 bg-rose-50 text-rose-800 text-xs font-semibold">{error}</div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="stat-card stat-card--rose">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-rose-100 text-rose-600 rounded-xl"><Clock size={20} /></div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Pending Reconciliation</p>
              <h3 className="text-2xl font-black text-[var(--text-primary)]">₹{stats.pendingAmount.toLocaleString('en-IN')}</h3>
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-medium">{stats.pendingCount} transaction(s)</p>
        </div>

        <div className="stat-card stat-card--amber">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-amber-100 text-amber-600 rounded-xl"><Truck size={20} /></div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Handed Over, Unreconciled</p>
              <h3 className="text-2xl font-black text-[var(--text-primary)]">{stats.handedCount}</h3>
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-medium">At hub, awaiting finance sign-off</p>
        </div>

        <div className="stat-card stat-card--emerald">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl"><CheckCircle2 size={20} /></div>
            <div>
              <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Reconciled (this view)</p>
              <h3 className="text-2xl font-black text-[var(--text-primary)]">₹{stats.reconciledAmount.toLocaleString('en-IN')}</h3>
            </div>
          </div>
          <p className="text-xs text-[var(--text-muted)] font-medium">{stats.reconciledCount} transaction(s) cleared</p>
        </div>
      </div>

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                  filter === tab.id ? 'bg-emerald-700 text-white shadow-xs' : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:bg-slate-200'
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
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading cash transactions...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
              <Banknote size={28} />
            </div>
            <h4 className="text-sm font-black text-[var(--text-primary)]">No Cash Transactions Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">No cash-on-delivery collections match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                  {canReconcile && (
                    <th className="py-3 px-4 w-10">
                      <input
                        type="checkbox"
                        checked={selectedIds.size > 0 && selectedIds.size === transactions.filter((t) => !t.is_reconciled).length}
                        onChange={toggleSelectAll}
                        className="rounded border-[var(--border-strong)]"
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
              <tbody className="divide-y divide-slate-100 text-[var(--text-secondary)] font-medium">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                    {canReconcile && (
                      <td className="py-3.5 px-4">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(t.id)}
                          disabled={t.is_reconciled}
                          onChange={() => toggleSelect(t.id)}
                          className="rounded border-[var(--border-strong)] disabled:opacity-30"
                        />
                      </td>
                    )}
                    <td className="py-3.5 px-4 font-bold text-[var(--text-primary)]">{t.booking_number || t.shipment_id}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[var(--text-muted)]">{t.transaction_ref}</td>
                    <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_handed_over ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <Clock size={14} className="text-amber-500 mx-auto" />}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-400">
                          <CheckCircle2 size={10} /> DONE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-500/10 text-amber-700 border border-amber-500/20 dark:text-amber-400">
                          <Clock size={10} /> PENDING
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)] text-[11px]">{t.collected_at ? new Date(t.collected_at).toLocaleString('en-IN') : '—'}</td>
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
