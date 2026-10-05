'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { incentivesApi, StaffIncentiveItem, StaffIncentiveSummary } from '@/lib/api';
import {
  Award, Search, RotateCcw, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';

const STATUS_LABELS: Record<string, string> = {
  accrued: 'Accrued',
  approved: 'Approved',
  paid: 'Paid',
};

function getStatusBadge(status: string) {
  const s = (status || '').toLowerCase();
  if (s === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
        <CheckCircle2 size={11} /> PAID
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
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
    <div className="crm-smooth max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Award}
          title="Staff Incentives"
          description="Pickup, delivery, and performance bonuses accrued by field staff — review and settle payouts."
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
        <div className="premium-bezel p-4 bg-rose-50 text-rose-800 text-xs font-semibold">{error}</div>
      )}

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="stat-card stat-card--indigo">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl"><TrendingUp size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Total Accrued</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">₹{summary.total_accrued.toLocaleString('en-IN')}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">Earned, not yet settled</p>
          </div>

          <div className="stat-card stat-card--amber">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-amber-100 text-amber-600 rounded-xl"><Clock size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Pending</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">₹{summary.total_pending.toLocaleString('en-IN')}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">Awaiting approval</p>
          </div>

          <div className="stat-card stat-card--emerald">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl"><CheckCircle2 size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Total Paid</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">₹{summary.total_paid.toLocaleString('en-IN')}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">Settled to staff</p>
          </div>

          <div className="stat-card stat-card--sky">
            <div className="flex items-center gap-4 mb-4">
              <div className="p-3 bg-sky-100 text-sky-600 rounded-xl"><Award size={20} /></div>
              <div>
                <p className="text-xs font-bold text-[var(--text-muted)] uppercase tracking-wider">Total Records</p>
                <h3 className="text-2xl font-black text-[var(--text-primary)]">{summary.total_incentives_count}</h3>
              </div>
            </div>
            <p className="text-xs text-[var(--text-muted)] font-medium">{summary.total_pickups} pickups · {summary.total_deliveries} deliveries</p>
          </div>
        </div>
      )}

      <div className="premium-bezel overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                  statusFilter === tab.id ? 'bg-emerald-700 text-white shadow-xs' : 'bg-[var(--bg-surface-hover)] text-[var(--text-secondary)] hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[240px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Search staff, booking #, event..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 border border-[var(--border-soft)] rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-600 bg-[var(--bg-surface)]/50"
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={32} className="animate-spin text-emerald-600" />
            <p className="text-xs font-bold">Loading incentives...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-14 h-14 bg-[var(--bg-surface-hover)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto">
              <Award size={28} />
            </div>
            <h4 className="text-sm font-black text-[var(--text-primary)]">No Incentive Records Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL' ? 'No records match your active filters.' : 'No incentives have been accrued yet.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[var(--bg-surface)] border-b-2 border-[var(--border-default)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-xs">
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
              <tbody className="divide-y divide-slate-100 text-[var(--text-secondary)] font-medium">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--bg-surface)]/60 transition-colors">
                    <td className="py-3.5 px-4 font-bold text-[var(--text-primary)]">{item.staff_name}</td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]">
                        {(item.role || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">{item.booking_number || '—'}</td>
                    <td className="py-3.5 px-4 text-[var(--text-secondary)]">{(item.event_type || '').replace(/_/g, ' ')}</td>
                    <td className="py-3.5 px-4 text-right font-black text-[var(--text-primary)]">₹{item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                    <td className="py-3.5 px-4 text-center">{getStatusBadge(item.status)}</td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)] text-[11px]">{item.created_at ? new Date(item.created_at).toLocaleDateString('en-IN') : '—'}</td>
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
