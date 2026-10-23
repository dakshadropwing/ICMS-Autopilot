'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { incentivesApi, StaffIncentiveSummary } from '@/lib/api';
import {
  Award, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw,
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
    <div className="crm-smooth w-full max-w-[1200px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Award}
          title="My Incentives"
          description="Pickup, delivery, and performance bonuses you've earned. Finance settles payouts on their own schedule."
          stat={summary ? `${summary.total_incentives_count} records` : undefined}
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
        <div className="premium-bezel p-4 bg-rose-50 dark:bg-rose-500/10 text-rose-800 dark:text-rose-400 text-xs font-semibold">{error}</div>
      )}

      {summary && (
        <div className="@container">
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
            {[
              { label: 'Total Accrued', value: `₹${summary.total_accrued.toLocaleString('en-IN')}`, note: 'Earned, not yet settled', icon: TrendingUp, tone: 'indigo' as Tone },
              { label: 'Pending', value: `₹${summary.total_pending.toLocaleString('en-IN')}`, note: 'Awaiting finance approval', icon: Clock, tone: 'amber' as Tone },
              { label: 'Total Paid', value: `₹${summary.total_paid.toLocaleString('en-IN')}`, note: `${summary.total_pickups} pickups · ${summary.total_deliveries} deliveries`, icon: CheckCircle2, tone: 'brand' as Tone },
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
      )}

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 border-b border-[var(--border-soft)]">
          <h4 className="text-xs font-black text-[var(--text-primary)] uppercase tracking-wider">Incentive History</h4>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading your incentives...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
              <Award size={28} />
            </div>
            <h4 className="text-sm font-black text-[var(--text-primary)]">No Incentives Yet</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">Complete pickups and deliveries to start earning incentives.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
                  <th className="py-3 px-4">Booking #</th>
                  <th className="py-3 px-4">Event</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)] text-[var(--text-secondary)] font-medium">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[11px]">{item.booking_number || '—'}</td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)]">{(item.event_type || '').replace(/_/g, ' ')}</td>
                    <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)] text-[11px]">{item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}</td>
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
