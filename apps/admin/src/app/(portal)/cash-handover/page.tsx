'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, fieldApi, CashTransaction, HubManagerOut } from '@/lib/api';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, ShieldCheck, Send,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip, Tone } from '../components/crm/CrmDashboardPanels';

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
    <div className="crm-smooth w-full max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Banknote}
          title="Cash Handover"
          description="Cash you've collected from customers — hand it over to a hub manager once you're back at the hub."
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
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      <div className="@container">
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {[
            { label: 'In My Hand', value: `₹${stats.pendingAmount.toLocaleString('en-IN')}`, note: `${stats.pendingCount} not yet handed over`, icon: Clock, tone: 'rose' as Tone },
            { label: 'Handed Over, Unreconciled', value: `₹${stats.handedOverAmount.toLocaleString('en-IN')}`, note: `${stats.handedOverCount} awaiting finance sign-off`, icon: Send, tone: 'amber' as Tone },
            { label: 'Reconciled', value: `${stats.reconciledCount}`, note: 'Confirmed by finance', icon: CheckCircle2, tone: 'brand' as Tone },
          ].map((kpi) => (
            <li key={kpi.label} className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                    {kpi.label}
                  </span>
                  <IconChip icon={kpi.icon} tone={kpi.tone} />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  {kpi.value}
                </span>
                <span className="mt-1 text-xs text-[var(--text-muted)] font-medium">
                  {kpi.note}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {handoverable.length > 0 && (
        <div className="premium-bezel p-4 sm:p-5 flex flex-col md:flex-row md:items-end gap-4">
          <div className="flex-1 min-w-0">
            <label className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Hand over to</label>
            <select
              value={hubManagerId}
              onChange={(e) => setHubManagerId(e.target.value)}
              className="w-full px-3 py-2.5 border border-[var(--border-soft)] rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
            >
              <option value="">Select a hub manager...</option>
              {hubManagers.map((m) => (
                <option key={m.id} value={m.id}>{m.full_name || m.email} ({m.role.replace(/_/g, ' ')})</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-0">
            <label className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Note (optional)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. handed over at hub counter"
              className="w-full px-3 py-2.5 border border-[var(--border-soft)] rounded-xl text-sm font-medium focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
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
        <div className="p-4 sm:p-5 border-b border-[var(--border-soft)]">
          <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider">My Collected Cash</h4>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading your cash collections...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
              <Banknote size={28} />
            </div>
            <h4 className="text-sm font-black text-[var(--text-primary)]">No Cash Collected Yet</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">Cash you collect on delivery will show up here for handover.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={selectedIds.size > 0 && selectedIds.size === handoverable.length}
                      onChange={toggleSelectAll}
                      className="rounded border-[var(--border-strong)]"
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
              <tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)] font-medium">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                    <td className="py-3.5 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(t.id)}
                        disabled={t.is_handed_over}
                        onChange={() => toggleSelect(t.id)}
                        className="rounded border-[var(--border-strong)] disabled:opacity-30"
                      />
                    </td>
                    <td className="py-3.5 px-4 font-bold text-[var(--text-primary)]">{t.booking_number || t.shipment_id}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[var(--text-muted)]">{t.transaction_ref}</td>
                    <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-slate-300 dark:text-slate-600">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-400">
                          <CheckCircle2 size={10} /> RECONCILED
                        </span>
                      ) : t.is_handed_over ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-500/10 text-amber-700 border border-amber-500/20 dark:text-amber-400">
                          <Send size={10} /> HANDED OVER
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-500/10 text-rose-700 border border-rose-500/20 dark:text-rose-400">
                          <Clock size={10} /> WITH ME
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
