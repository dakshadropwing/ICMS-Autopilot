'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, fieldApi, CashTransaction, CashSummary, HubManagerOut } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, Truck, ShieldCheck, AlertCircle, Send,
} from 'lucide-react';
import PageIntro from '../PageIntro';
import { IconChip, Tone } from '../crm/CrmDashboardPanels';

const CAN_RECONCILE_ROLES = ['finance', 'admin', 'superadmin', 'hub_manager'];

interface CashDeskSectionProps {
  initialTab?: 'reconciliation' | 'handover';
}

export default function CashDeskSection({ initialTab = 'reconciliation' }: CashDeskSectionProps) {
  const { user } = useAuth();
  const canReconcile = !user?.role || CAN_RECONCILE_ROLES.includes(user.role);
  
  // Default to handover if user is field staff and doesn't have reconcile rights
  const [activeTab, setActiveTab] = useState<'reconciliation' | 'handover'>(() => {
    if (initialTab === 'handover') return 'handover';
    if (!canReconcile) return 'handover';
    return 'reconciliation';
  });

  // --- RECONCILIATION STATE ---
  const [allTransactions, setAllTransactions] = useState<CashTransaction[]>([]);
  const [summary, setSummary] = useState<CashSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [reconLoading, setReconLoading] = useState(true);
  const [reconRefreshing, setReconRefreshing] = useState(false);
  const [reconError, setReconError] = useState<string | null>(null);
  const [reconciling, setReconciling] = useState(false);
  const [reconFilter, setReconFilter] = useState<'ALL' | 'unreconciled' | 'reconciled'>('unreconciled');
  const [reconSelectedIds, setReconSelectedIds] = useState<Set<number>>(new Set());

  // --- HANDOVER STATE ---
  const [myTransactions, setMyTransactions] = useState<CashTransaction[]>([]);
  const [hubManagers, setHubManagers] = useState<HubManagerOut[]>([]);
  const [handoverLoading, setHandoverLoading] = useState(true);
  const [handoverRefreshing, setHandoverRefreshing] = useState(false);
  const [handoverError, setHandoverError] = useState<string | null>(null);
  const [handingOver, setHandingOver] = useState(false);
  const [handoverSelectedIds, setHandoverSelectedIds] = useState<Set<number>>(new Set());
  const [hubManagerId, setHubManagerId] = useState<string>('');
  const [note, setNote] = useState('');

  // Load Reconciliation Data
  const loadReconData = useCallback(async (isSilent = false) => {
    if (!isSilent) setReconLoading(true);
    else setReconRefreshing(true);
    setReconError(null);
    try {
      const [res, sum] = await Promise.all([
        cashApi.listTransactions(),
        cashApi.summary().catch(() => null),
      ]);
      setAllTransactions(res);
      setSummary(sum);
      setReconSelectedIds(new Set());
    } catch (err: any) {
      setReconError(err?.message || 'Failed to load cash transactions');
    } finally {
      setReconLoading(false);
      setReconRefreshing(false);
    }
  }, []);

  // Load Handover Data
  const loadHandoverData = useCallback(async (isSilent = false) => {
    if (!isSilent) setHandoverLoading(true);
    else setHandoverRefreshing(true);
    setHandoverError(null);
    try {
      const [txns, managers] = await Promise.all([
        cashApi.myTransactions(),
        fieldApi.hubManagers().catch(() => []),
      ]);
      setMyTransactions(txns);
      setHubManagers(managers);
      setHandoverSelectedIds(new Set());
    } catch (err: any) {
      setHandoverError(err?.message || 'Failed to load your cash collections');
    } finally {
      setHandoverLoading(false);
      setHandoverRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'reconciliation' && canReconcile) {
      loadReconData();
    } else {
      loadHandoverData();
    }
  }, [activeTab, canReconcile, loadReconData, loadHandoverData]);

  // Reconciliation calculations
  const reconFiltered = useMemo(
    () => allTransactions.filter((t) => (reconFilter === 'ALL' ? true : reconFilter === 'reconciled' ? t.is_reconciled : !t.is_reconciled)),
    [allTransactions, reconFilter],
  );

  const reconStats = useMemo(() => {
    const unreconciled = allTransactions.filter((t) => !t.is_reconciled);
    const handedNotReconciled = allTransactions.filter((t) => t.is_handed_over && !t.is_reconciled);
    const reconciled = allTransactions.filter((t) => t.is_reconciled);
    return {
      pendingCount: unreconciled.length,
      pendingAmount: unreconciled.reduce((s, t) => s + t.amount, 0),
      handedCount: handedNotReconciled.length,
      reconciledCount: reconciled.length,
      reconciledAmount: reconciled.reduce((s, t) => s + t.amount, 0),
    };
  }, [allTransactions]);

  const toggleReconSelect = (id: number) => {
    setReconSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleReconSelectAll = () => {
    const selectable = reconFiltered.filter((t) => !t.is_reconciled).map((t) => t.id);
    setReconSelectedIds((prev) => (prev.size === selectable.length ? new Set() : new Set(selectable)));
  };

  const handleReconcile = async () => {
    if (reconSelectedIds.size === 0) return;
    if (!confirm(`Mark ${reconSelectedIds.size} cash transaction(s) as reconciled?`)) return;
    setReconciling(true);
    try {
      await cashApi.reconcile({ transaction_ids: Array.from(reconSelectedIds) });
      await loadReconData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to reconcile transactions');
    } finally {
      setReconciling(false);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    setReconError(null);
    try {
      await cashApi.backfill();
      await loadReconData(true);
    } catch (err: any) {
      setReconError(err?.message || 'Failed to import COD collections');
    } finally {
      setImporting(false);
    }
  };

  // Handover calculations
  const handoverStats = useMemo(() => {
    const notHandedOver = myTransactions.filter((t) => !t.is_handed_over);
    const handedOverPending = myTransactions.filter((t) => t.is_handed_over && !t.is_reconciled);
    const reconciled = myTransactions.filter((t) => t.is_reconciled);
    return {
      pendingCount: notHandedOver.length,
      pendingAmount: notHandedOver.reduce((s, t) => s + t.amount, 0),
      handedOverCount: handedOverPending.length,
      handedOverAmount: handedOverPending.reduce((s, t) => s + t.amount, 0),
      reconciledCount: reconciled.length,
    };
  }, [myTransactions]);

  const handoverable = myTransactions.filter((t) => !t.is_handed_over);
  const selectedHandoverTotal = myTransactions
    .filter((t) => handoverSelectedIds.has(t.id))
    .reduce((s, t) => s + t.amount, 0);

  const toggleHandoverSelect = (id: number) => {
    setHandoverSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleHandoverSelectAll = () => {
    const ids = handoverable.map((t) => t.id);
    setHandoverSelectedIds((prev) => (prev.size === ids.length ? new Set() : new Set(ids)));
  };

  const handleHandover = async () => {
    if (handoverSelectedIds.size === 0 || !hubManagerId) return;
    if (!confirm(`Hand over ₹${selectedHandoverTotal.toLocaleString('en-IN')} (${handoverSelectedIds.size} transaction(s)) to the selected hub manager?`)) return;
    setHandingOver(true);
    try {
      await cashApi.handover({
        transaction_ids: Array.from(handoverSelectedIds),
        hub_manager_id: Number(hubManagerId),
        note: note.trim() || undefined,
      });
      setNote('');
      await loadHandoverData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to hand over cash');
    } finally {
      setHandingOver(false);
    }
  };

  return (
    <div className="crm-smooth w-full max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Banknote}
          title="Cash Desk & Reconciliation"
          description="Manage daily cash lifecycle — from rider field collections to cashier handover and finance reconciliation."
          stat={activeTab === 'reconciliation' ? `${allTransactions.length} ledger records` : `${myTransactions.length} personal collections`}
        />
        <div className="flex items-center gap-2">
          {activeTab === 'reconciliation' && canReconcile && (
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || reconRefreshing}
              className="px-3.5 py-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] hover:bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] transition-all cursor-pointer flex items-center gap-2"
              title="Import missing COD cash collection records from delivered shipments"
            >
              {importing ? <Loader2 size={14} className="animate-spin text-[var(--brand-primary)]" /> : <RefreshCw size={14} />}
              <span>Sync COD Records</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => (activeTab === 'reconciliation' ? loadReconData(true) : loadHandoverData(true))}
            disabled={reconRefreshing || handoverRefreshing}
            className="premium-bezel p-2.5 text-[var(--text-secondary)] hover:text-emerald-700 hover:bg-[var(--bg-surface)] transition-all cursor-pointer shrink-0"
            title="Refresh"
          >
            <RefreshCw size={16} className={reconRefreshing || handoverRefreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--border-default)] pb-1">
        {canReconcile && (
          <button
            type="button"
            onClick={() => setActiveTab('reconciliation')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              activeTab === 'reconciliation'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <ShieldCheck size={14} />
            <span>Cash Reconciliation & Audit</span>
            {reconStats.pendingCount > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                activeTab === 'reconciliation' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
              }`}>
                {reconStats.pendingCount}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('handover')}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
            activeTab === 'handover'
              ? 'bg-[var(--brand-primary)] text-white shadow-sm'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
          }`}
        >
          <Send size={14} />
          <span>My Cash Handover</span>
          {handoverStats.pendingCount > 0 && (
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
              activeTab === 'handover' ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
            }`}>
              {handoverStats.pendingCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: RECONCILIATION */}
      {activeTab === 'reconciliation' && (
        <div className="flex flex-col gap-6">
          {reconError && (
            <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
              {reconError}
            </div>
          )}

          {/* KPI Strip */}
          <div className="@container">
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
              {[
                { label: 'Pending Reconciliation', value: `₹${reconStats.pendingAmount.toLocaleString('en-IN')}`, note: `${reconStats.pendingCount} transaction(s) pending`, icon: Clock, tone: 'amber' as Tone },
                { label: 'Handed Over, Unreconciled', value: `${reconStats.handedCount}`, note: 'At hub, awaiting finance sign-off', icon: Truck, tone: 'sky' as Tone },
                { label: 'Reconciled', value: `₹${reconStats.reconciledAmount.toLocaleString('en-IN')}`, note: `${reconStats.reconciledCount} transaction(s) cleared`, icon: CheckCircle2, tone: 'brand' as Tone },
                { label: 'COD Still Outstanding', value: `₹${(summary?.outstanding_amount ?? 0).toLocaleString('en-IN')}`, note: `${summary?.outstanding_count ?? 0} awaiting collection`, icon: Banknote, tone: 'indigo' as Tone },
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

          {/* Table Container */}
          <div className="premium-bezel overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[var(--border-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {(['unreconciled', 'reconciled', 'ALL'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setReconFilter(mode)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      reconFilter === mode
                        ? 'bg-[var(--brand-primary)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    {mode === 'unreconciled' ? 'Pending' : mode === 'reconciled' ? 'Reconciled' : 'All'}
                  </button>
                ))}
              </div>

              {canReconcile && (
                <button
                  type="button"
                  onClick={handleReconcile}
                  disabled={reconciling || reconSelectedIds.size === 0}
                  className="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer self-start sm:self-auto"
                >
                  {reconciling ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                  <span>Reconcile Selected ({reconSelectedIds.size})</span>
                </button>
              )}
            </div>

            {reconLoading ? (
              <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
                <Loader2 size={32} className="animate-spin text-emerald-600" />
                <p className="text-xs font-bold">Loading cash transactions...</p>
              </div>
            ) : reconFiltered.length === 0 ? (
              <div className="p-16 text-center space-y-3">
                <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
                  <Banknote size={28} />
                </div>
                <h4 className="text-sm font-black text-[var(--text-primary)]">No Cash Transactions Found</h4>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">Transactions will appear here as riders collect cash or submit handovers.</p>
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
                            checked={reconSelectedIds.size > 0 && reconSelectedIds.size === reconFiltered.filter((t) => !t.is_reconciled).length}
                            onChange={toggleReconSelectAll}
                            className="rounded border-[var(--border-strong)]"
                          />
                        </th>
                      )}
                      <th className="py-3 px-4">Booking #</th>
                      <th className="py-3 px-4">Ref</th>
                      <th className="py-3 px-4">Collected By</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-center">OTP Verified</th>
                      <th className="py-3 px-4 text-center">Handover</th>
                      <th className="py-3 px-4 text-center">Status</th>
                      <th className="py-3 px-4">Collected At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)] font-medium">
                    {reconFiltered.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                        {canReconcile && (
                          <td className="py-3.5 px-4">
                            <input
                              type="checkbox"
                              checked={reconSelectedIds.has(t.id)}
                              disabled={t.is_reconciled}
                              onChange={() => toggleReconSelect(t.id)}
                              className="rounded border-[var(--border-strong)] disabled:opacity-30"
                            />
                          </td>
                        )}
                        <td className="py-3.5 px-4 font-bold text-[var(--text-primary)]">{t.booking_number || t.shipment_id}</td>
                        <td className="py-3.5 px-4 font-mono text-[11px] text-[var(--text-muted)]">{t.transaction_ref}</td>
                        <td className="py-3.5 px-4 text-xs font-semibold">{t.collector_id ? `Collector #${t.collector_id}` : (t.branch || '—')}</td>
                        <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3.5 px-4 text-center">
                          {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-slate-300 dark:text-slate-600">—</span>}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {t.is_handed_over ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 dark:text-sky-400">
                              <Truck size={12} /> Yes
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs">No</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          {t.is_reconciled ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-500/10 text-emerald-700 border border-emerald-500/20 dark:text-emerald-400">
                              <CheckCircle2 size={10} /> RECONCILED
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
      )}

      {/* TAB 2: MY HANDOVER */}
      {activeTab === 'handover' && (
        <div className="flex flex-col gap-6">
          {handoverError && (
            <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
              {handoverError}
            </div>
          )}

          {/* Handover KPI Strip */}
          <div className="@container">
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
              {[
                { label: 'In My Hand', value: `₹${handoverStats.pendingAmount.toLocaleString('en-IN')}`, note: `${handoverStats.pendingCount} not yet handed over`, icon: Clock, tone: 'rose' as Tone },
                { label: 'Handed Over, Unreconciled', value: `₹${handoverStats.handedOverAmount.toLocaleString('en-IN')}`, note: `${handoverStats.handedOverCount} awaiting finance sign-off`, icon: Send, tone: 'amber' as Tone },
                { label: 'Reconciled', value: `${handoverStats.reconciledCount}`, note: 'Confirmed by finance', icon: CheckCircle2, tone: 'brand' as Tone },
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

          {/* Handover Form Action Bar */}
          {handoverable.length > 0 && (
            <div className="premium-bezel p-4 sm:p-5 flex flex-col md:flex-row md:items-end gap-4">
              <div className="flex-1 min-w-0">
                <label className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Hand over to Hub Manager</label>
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
                <label className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider block mb-1.5">Handover Note (optional)</label>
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
                disabled={handingOver || handoverSelectedIds.size === 0 || !hubManagerId}
                className="px-5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-black hover:bg-emerald-800 transition-all shadow-md disabled:opacity-50 flex items-center gap-2 cursor-pointer shrink-0"
              >
                {handingOver ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
                <span>Hand Over {handoverSelectedIds.size > 0 ? `₹${selectedHandoverTotal.toLocaleString('en-IN')}` : 'Selected'}</span>
              </button>
            </div>
          )}

          {/* Handover Table */}
          <div className="premium-bezel overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[var(--border-soft)]">
              <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider">My Collected Cash</h4>
            </div>

            {handoverLoading ? (
              <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
                <Loader2 size={32} className="animate-spin text-emerald-600" />
                <p className="text-xs font-bold">Loading your cash collections...</p>
              </div>
            ) : myTransactions.length === 0 ? (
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
                          checked={handoverSelectedIds.size > 0 && handoverSelectedIds.size === handoverable.length}
                          onChange={toggleHandoverSelectAll}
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
                    {myTransactions.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <input
                            type="checkbox"
                            checked={handoverSelectedIds.has(t.id)}
                            disabled={t.is_handed_over}
                            onChange={() => toggleHandoverSelect(t.id)}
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
      )}
    </div>
  );
}
