'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { incentivesApi, StaffIncentiveSummary } from '@/lib/api';
import {
  Award, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw,
} from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { IconChip } from '../components/crm/CrmDashboardPanels';

const STATUS_LABELS: Record<string, string> = {
  accrued: 'Accrued',
  approved: 'Approved',
  paid: 'Paid',
};

function getStatusBadge(status: string) {
  const s = (status || '').toLowerCase();
  if (s === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30">
        <CheckCircle2 size={11} /> PAID
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30">
      <Clock size={11} /> {(STATUS_LABELS[s] || status || '').toUpperCase()}
    </span>
  );
}

export default function MyIncentivesPage() {
  const [summary, setSummary] = useState<StaffIncentiveSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await incentivesApi.getMyIncentives();
      setSummary(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load your incentives');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const items = summary?.items || [];

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            My Incentives
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Pickup, delivery, and performance bonuses you&apos;ve earned. Finance settles payouts on their own schedule.
            {summary && ` ${summary.total_incentives_count} records.`}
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

      {summary && (
        <div className="@container">
          <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-3">
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-gradient-to-br from-amber-800 to-amber-700">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-white/80">Total Accrued</span>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                    <TrendingUp size={16} aria-hidden="true" />
                  </span>
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-white">
                  ₹{summary.total_accrued.toLocaleString('en-IN')}
                </span>
                <span className="mt-2 text-xs font-medium text-white/80">Earned, not yet settled</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-amber-50 dark:bg-amber-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Pending</span>
                  <IconChip icon={Clock} tone="amber" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  ₹{summary.total_pending.toLocaleString('en-IN')}
                </span>
                <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Awaiting finance approval</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-emerald-50 dark:bg-emerald-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Paid</span>
                  <IconChip icon={CheckCircle2} tone="brand" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  ₹{summary.total_paid.toLocaleString('en-IN')}
                </span>
                <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{summary.total_pickups} pickups · {summary.total_deliveries} deliveries</span>
              </div>
            </li>
          </ul>
        </div>
      )}

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-white/10">
          <h4 className="text-xs font-black text-slate-800 dark:text-white uppercase tracking-wider">Incentive History</h4>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading your incentives...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
              <Award size={28} />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white">No Incentives Yet</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">Complete pickups and deliveries to start earning incentives.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Booking #</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[11px]">{item.booking_number || '—'}</td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{(item.event_type || '').replace(/_/g, ' ')}</td>
                    <td className="py-3.5 px-4 text-right font-black text-slate-900 dark:text-white">₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-[11px]">{item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}</td>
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
