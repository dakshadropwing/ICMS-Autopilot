'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { cashApi, CashTransaction } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Banknote, CheckCircle2, Clock, Loader2, RefreshCw, Truck, ShieldCheck,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip, Tone } from '../components/crm/CrmDashboardPanels';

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

  const kpis: { label: string; value: string; note: string; icon: any; tone: Tone }[] = [
    {
      label: 'Pending Reconciliation',
      value: `₹${stats.pendingAmount.toLocaleString('en-IN')}`,
      note: `${stats.pendingCount} transaction(s) pending`,
      icon: Clock,
      tone: 'amber',
    },
    {
      label: 'Handed Over, Unreconciled',
      value: `${stats.handedCount}`,
      note: 'At hub, awaiting finance sign-off',
      icon: Truck,
      tone: 'sky',
    },
    {
      label: 'Reconciled (In View)',
      value: `₹${stats.reconciledAmount.toLocaleString('en-IN')}`,
      note: `${stats.reconciledCount} transaction(s) cleared`,
      icon: CheckCircle2,
      tone: 'brand',
    },
  ];

  return (
    <div className="crm-smooth max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Banknote}
          title="Cash Reconciliation"
          description="Cash collected by pickup executives and riders, handed over to hubs, and reconciled by finance."
          stat={`${transactions.length} shown`}
          actions={
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="btn-outline"
              title="Refresh"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          }
        />
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      {/* ── CRM Contiguous KPI Ribbon ── */}
      <div className="@container">
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <li key={kpi.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                      {kpi.label}
                    </span>
                    <IconChip icon={Icon} tone={kpi.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : kpi.value}
                    </span>
                  </span>
                  <span className="mt-1 text-xs text-[var(--text-muted)] font-medium">
                    {kpi.note}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* ── Main Workspace Card ── */}
      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Tabs">
            {([
              { id: 'unreconciled', label: 'Unreconciled' },
              { id: 'reconciled', label: 'Reconciled' },
              { id: 'ALL', label: 'All Transactions' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  filter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {canReconcile && selectedIds.size > 0 && (
            <button
              type="button"
              onClick={handleReconcile}
              disabled={reconciling}
              className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {reconciling ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              <span>Reconcile Selected ({selectedIds.size})</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
            <p className="text-xs font-medium">Loading cash transactions...</p>
          </div>
        ) : transactions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <Banknote size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Cash Transactions Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">No cash-on-delivery collections match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[13px]">
              <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                <tr>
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
                  <th className="py-3 px-4 font-medium">Booking #</th>
                  <th className="py-3 px-4 font-medium">Ref</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-center">OTP Verified</th>
                  <th className="py-3 px-4 font-medium text-center">Handed Over</th>
                  <th className="py-3 px-4 font-medium text-center">Reconciled</th>
                  <th className="py-3 px-4 font-medium">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {transactions.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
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
                    <td className="py-3.5 px-4 font-mono font-medium text-[var(--text-primary)]">{t.booking_number || t.shipment_id}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[var(--text-muted)]">{t.transaction_ref}</td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-[var(--text-primary)]">₹{t.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_otp_verified ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <span className="text-[var(--text-muted)]">—</span>}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_handed_over ? <CheckCircle2 size={14} className="text-emerald-600 mx-auto" /> : <Clock size={14} className="text-amber-500 mx-auto" />}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {t.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
                          <CheckCircle2 size={11} /> Done
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20">
                          <Clock size={11} /> Pending
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)] text-xs tabular-nums">{t.collected_at ? new Date(t.collected_at).toLocaleString('en-IN') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && transactions.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {transactions.length} cash collections</span>
            <span className="font-medium text-[var(--text-secondary)]">
              Total in view: ₹{transactions.reduce((acc, t) => acc + t.amount, 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
