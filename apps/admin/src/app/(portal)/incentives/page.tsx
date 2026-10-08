'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { incentivesApi, StaffIncentiveItem, StaffIncentiveSummary } from '@/lib/api';
import {
  Award, Search, RotateCcw, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw,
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

export default function IncentivesPage() {
  const [summary, setSummary] = useState<StaffIncentiveSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<number | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'unpaid' | 'paid'>('ALL');

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await incentivesApi.getAdminSummary();
      setSummary(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load incentives');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSettle = async (item: StaffIncentiveItem) => {
    if (!confirm(`Mark ₹${item.amount.toLocaleString('en-IN')} for ${item.staff_name} as paid?`)) return;
    setSettlingId(item.id);
    try {
      await incentivesApi.settleIncentive(item.id);
      await loadData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to settle incentive');
    } finally {
      setSettlingId(null);
    }
  };

  const filteredItems = useMemo(() => {
    const items = summary?.items || [];
    return items.filter((it) => {
      if (statusFilter === 'unpaid' && it.status === 'paid') return false;
      if (statusFilter === 'paid' && it.status !== 'paid') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          it.staff_name?.toLowerCase().includes(q) ||
          it.booking_number?.toLowerCase().includes(q) ||
          it.event_type?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [summary, statusFilter, searchQuery]);

  return (
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8 pb-16">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">
            Incentives
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Pickup, delivery, and performance bonuses accrued by field staff — review and settle payouts.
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
          <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @3xl:grid-cols-4">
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
                <span className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-300">Awaiting approval</span>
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
                <span className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">Settled to staff</span>
              </div>
            </li>
            <li className="bg-[var(--bg-card)]">
              <div className="flex h-full w-full flex-col items-stretch px-4 py-4 bg-sky-50 dark:bg-sky-500/10">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Total Records</span>
                  <IconChip icon={Award} tone="sky" />
                </span>
                <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                  {summary.total_incentives_count}
                </span>
                <span className="mt-2 text-xs font-medium text-sky-700 dark:text-sky-300">{summary.total_pickups} pickups · {summary.total_deliveries} deliveries</span>
              </div>
            </li>
          </ul>
        </div>
      )}

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'ALL', label: 'All' },
              { id: 'unpaid', label: 'Unpaid' },
              { id: 'paid', label: 'Paid' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === tab.id ? 'bg-emerald-700 text-white shadow-xs' : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/10 dark:hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[240px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              placeholder="Search staff, booking #, event..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-slate-200 dark:border-white/10 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-600 bg-slate-50 dark:bg-white/5"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading incentives...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-slate-100 dark:bg-white/5 text-slate-400 dark:text-slate-500 rounded-2xl flex items-center justify-center mx-auto">
              <Award size={28} />
            </div>
            <h4 className="text-sm font-black text-slate-800 dark:text-white">No Incentive Records Found</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' ? 'No records match your active filters.' : 'No incentives have been accrued yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Staff</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Booking #</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/10 text-slate-700 dark:text-slate-300 font-medium">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white">{item.staff_name}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300">
                        {(item.role || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">{item.booking_number || '—'}</td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">{(item.event_type || '').replace(/_/g, ' ')}</td>
                    <td className="py-3.5 px-4 text-right font-black text-slate-900 dark:text-white">₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                    <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 text-[11px]">{item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}</td>
                    <td className="py-3.5 px-4 text-right">
                      {item.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => handleSettle(item)}
                          disabled={settlingId === item.id}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          {settlingId === item.id ? <Loader2 size={11} className="animate-spin" /> : null}
                          Settle
                        </button>
                      )}
                    </td>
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
