'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { incentivesApi, StaffIncentiveItem, StaffIncentiveSummary } from '@/lib/api';
import {
  Award, Search, RotateCcw, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import { IconChip, Tone } from '../components/crm/CrmDashboardPanels';

const STATUS_LABELS: Record<string, string> = {
  accrued: 'Accrued',
  approved: 'Approved',
  paid: 'Paid',
};

function getStatusBadge(status: string) {
  const s = (status || '').toLowerCase();
  if (s === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
        <CheckCircle2 size={11} /> Paid
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20">
      <Clock size={11} /> {STATUS_LABELS[s] || status || 'Pending'}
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

  const kpis: { label: string; value: string; note: string; icon: any; tone: Tone }[] = [
    {
      label: 'Total Accrued',
      value: `₹${(summary?.total_accrued ?? 0).toLocaleString('en-IN')}`,
      note: 'Earned, not yet settled',
      icon: TrendingUp,
      tone: 'indigo',
    },
    {
      label: 'Pending Approval',
      value: `₹${(summary?.total_pending ?? 0).toLocaleString('en-IN')}`,
      note: 'Awaiting manager sign-off',
      icon: Clock,
      tone: 'amber',
    },
    {
      label: 'Total Paid Out',
      value: `₹${(summary?.total_paid ?? 0).toLocaleString('en-IN')}`,
      note: 'Settled to field staff',
      icon: CheckCircle2,
      tone: 'brand',
    },
    {
      label: 'Incentive Records',
      value: `${summary?.total_incentives_count ?? 0}`,
      note: `${summary?.total_pickups ?? 0} pickups · ${summary?.total_deliveries ?? 0} deliveries`,
      icon: Award,
      tone: 'sky',
    },
  ];

  return (
    <div className="crm-smooth w-full max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Award}
          title="Staff Incentives"
          description="Pickup, delivery, and performance bonuses accrued by field staff — review and settle payouts."
          stat={summary ? `${summary.total_incentives_count} records` : undefined}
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
        <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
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
              { id: 'ALL', label: 'All Incentives' },
              { id: 'unpaid', label: 'Unpaid / Accrued' },
              { id: 'paid', label: 'Paid / Settled' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`whitespace-nowrap border-b-2 py-3 px-1 text-[13px] font-medium transition-colors ${
                  statusFilter === tab.id
                    ? 'border-[var(--brand-primary)] text-[var(--brand-primary)] font-semibold'
                    : 'border-transparent text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="relative w-full md:w-72 flex-shrink-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search staff, booking #, event..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-8 py-1.5 border border-[var(--border-strong)] rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)] focus:border-[var(--brand-primary)] bg-[var(--bg-card)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
            <p className="text-xs font-medium">Loading staff incentives...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <Award size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Incentive Records Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' ? 'No records match your active filters.' : 'No incentives have been accrued yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[13px]">
              <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Staff</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Booking #</th>
                  <th className="py-3 px-4 font-medium">Event</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                  <th className="py-3 px-4 font-medium text-center">Status</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                    <td className="py-3.5 px-4 font-medium text-[var(--text-primary)]">{item.staff_name}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-soft)]">
                        {(item.role || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[var(--text-muted)]">{item.booking_number || '—'}</td>
                    <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] capitalize">{(item.event_type || '').replace(/_/g, ' ')}</td>
                    <td className="py-3.5 px-4 text-right font-semibold tabular-nums text-[var(--text-primary)]">₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)] text-xs tabular-nums">{item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}</td>
                    <td className="py-3.5 px-4 text-right">
                      {item.status !== 'paid' ? (
                        <button
                          type="button"
                          onClick={() => handleSettle(item)}
                          disabled={settlingId === item.id}
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-[11px] font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                        >
                          {settlingId === item.id ? <Loader2 size={11} className="animate-spin" /> : null}
                          <span>Settle Payout</span>
                        </button>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[11px] font-semibold"
                          title={item.paid_at ? `Paid on ${new Date(item.paid_at).toLocaleString('en-IN')}` : 'Payout completed'}
                        >
                          <CheckCircle2 size={12} />
                          <span>Completed</span>
                          {item.paid_at && (
                            <span className="font-normal text-emerald-700/80 dark:text-emerald-400/80 tabular-nums">
                              · {new Date(item.paid_at).toLocaleDateString('en-IN')}
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Footer */}
        {!loading && filteredItems.length > 0 && (
          <div className="flex items-center justify-between border-t border-[var(--border-soft)] px-4 py-3 text-xs text-[var(--text-subtle)] tabular-nums">
            <span>Showing {filteredItems.length} of {summary?.items.length ?? 0} records</span>
            <span className="font-medium text-[var(--text-secondary)]">
              Filtered Total: ₹{filteredItems.reduce((acc, it) => acc + it.amount, 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
