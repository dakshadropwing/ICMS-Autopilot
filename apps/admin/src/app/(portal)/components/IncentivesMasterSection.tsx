'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { incentivesApi, StaffIncentiveItem, StaffIncentiveSummary } from '@/lib/api';
import { useAuth } from '@/contexts/AuthContext';
import {
  Award, Search, RotateCcw, CheckCircle2, Clock, TrendingUp, Loader2, RefreshCw, UserCheck, User,
  Calculator, Sliders, Bot, Check, X,
} from 'lucide-react';
import PageIntro from './PageIntro';
import { IconChip, Tone } from './crm/CrmDashboardPanels';
import {
  IncentivesCalculationPanel,
  IncentivesPolicyPanel,
  IncentivesAgentPanel,
} from './IncentivesAdminSubpanels';

const STATUS_LABELS: Record<string, string> = {
  calculated: 'Calculated',
  accrued: 'Accrued',
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  scheduled_for_payment: 'Scheduled',
  paid: 'Paid',
  rejected: 'Rejected',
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

const ADMIN_ROLES = ['finance', 'admin', 'superadmin', 'hub_manager'];

interface IncentivesMasterSectionProps {
  initialTab?: 'team' | 'mine';
}

export default function IncentivesMasterSection({ initialTab = 'team' }: IncentivesMasterSectionProps) {
  const { user } = useAuth();
  const canManageTeam = !user?.role || ADMIN_ROLES.includes(user.role);

  const [viewTab, setViewTab] = useState<'team' | 'mine'>(() => {
    if (initialTab === 'mine') return 'mine';
    if (!canManageTeam) return 'mine';
    return 'team';
  });
  const [adminSubTab, setAdminSubTab] = useState<'overview' | 'calculate' | 'policies' | 'agent'>('overview');

  // Team state
  const [teamSummary, setTeamSummary] = useState<StaffIncentiveSummary | null>(null);
  const [teamLoading, setTeamLoading] = useState(true);
  const [teamRefreshing, setTeamRefreshing] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'unpaid' | 'paid'>('ALL');

  // Mine state
  const [mineSummary, setMineSummary] = useState<StaffIncentiveSummary | null>(null);
  const [mineLoading, setMineLoading] = useState(true);
  const [mineRefreshing, setMineRefreshing] = useState(false);
  const [mineError, setMineError] = useState<string | null>(null);

  const loadTeamData = useCallback(async (isSilent = false) => {
    if (!isSilent) setTeamLoading(true);
    else setTeamRefreshing(true);
    setTeamError(null);
    try {
      const res = await incentivesApi.getAdminSummary();
      setTeamSummary(res);
    } catch (err: any) {
      setTeamError(err?.message || 'Failed to load staff incentives');
    } finally {
      setTeamLoading(false);
      setTeamRefreshing(false);
    }
  }, []);

  const loadMineData = useCallback(async (isSilent = false) => {
    if (!isSilent) setMineLoading(true);
    else setMineRefreshing(true);
    setMineError(null);
    try {
      const res = await incentivesApi.getMyIncentives();
      setMineSummary(res);
    } catch (err: any) {
      setMineError(err?.message || 'Failed to load your personal incentives');
    } finally {
      setMineLoading(false);
      setMineRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (viewTab === 'team' && canManageTeam) {
      loadTeamData();
    } else {
      loadMineData();
    }
  }, [viewTab, canManageTeam, loadTeamData, loadMineData]);

  const handleSettle = async (item: StaffIncentiveItem) => {
    if (!confirm(`Mark ₹${item.amount.toLocaleString('en-IN')} for ${item.staff_name} as paid?`)) return;
    setSettlingId(item.id);
    try {
      await incentivesApi.settleIncentive(item.id);
      await loadTeamData(true);
    } catch (err: any) {
      alert(err?.message || 'Failed to settle incentive');
    } finally {
      setSettlingId(null);
    }
  };

  const handleWorkflow = async (id: number, action: string) => {
    setSettlingId(id);
    try {
      await incentivesApi.transitionWorkflow(id, action);
      await loadTeamData(true);
    } catch (err: any) {
      alert(err?.message || `Failed to ${action} incentive`);
    } finally {
      setSettlingId(null);
    }
  };

  const filteredTeamItems = useMemo(() => {
    const items = teamSummary?.items || [];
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
  }, [teamSummary, statusFilter, searchQuery]);

  const teamKpis = [
    { label: 'Total Accrued', value: `₹${(teamSummary?.total_accrued ?? 0).toLocaleString('en-IN')}`, note: `Pickups ₹${(teamSummary?.pickup_bonus_total ?? 0).toLocaleString('en-IN')} · Deliv ₹${(teamSummary?.delivery_bonus_total ?? 0).toLocaleString('en-IN')}`, icon: TrendingUp, tone: 'indigo' as Tone },
    { label: 'Pending Approval', value: `₹${(teamSummary?.total_pending ?? 0).toLocaleString('en-IN')}`, note: `Approved unpaid ₹${(teamSummary?.total_approved ?? 0).toLocaleString('en-IN')}`, icon: Clock, tone: 'amber' as Tone },
    { label: 'Total Paid Out', value: `₹${(teamSummary?.total_paid ?? 0).toLocaleString('en-IN')}`, note: 'Settled to Wallet & Payments', icon: CheckCircle2, tone: 'brand' as Tone },
    { label: 'Incentive Records', value: `${teamSummary?.total_incentives_count ?? 0}`, note: `${teamSummary?.total_pickups ?? 0} pickups · ${teamSummary?.total_deliveries ?? 0} deliveries`, icon: Award, tone: 'sky' as Tone },
  ];

  const mineKpis = [
    { label: 'Total Accrued', value: `₹${(mineSummary?.total_accrued ?? 0).toLocaleString('en-IN')}`, note: 'Earned bonuses', icon: TrendingUp, tone: 'indigo' as Tone },
    { label: 'Pending Settlement', value: `₹${(mineSummary?.total_pending ?? 0).toLocaleString('en-IN')}`, note: 'Awaiting finance approval', icon: Clock, tone: 'amber' as Tone },
    { label: 'Total Paid', value: `₹${(mineSummary?.total_paid ?? 0).toLocaleString('en-IN')}`, note: `${mineSummary?.total_pickups ?? 0} pickups · ${mineSummary?.total_deliveries ?? 0} deliveries`, icon: CheckCircle2, tone: 'brand' as Tone },
  ];

  return (
    <div className="crm-smooth w-full max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageIntro
          icon={Award}
          title={viewTab === 'team' ? 'Staff Incentives & Settlements' : 'My Incentives'}
          description={viewTab === 'team'
            ? 'Pickup, delivery, and performance bonuses accrued by field staff — review and settle payouts.'
            : "Bonuses you've earned from pickups and deliveries."}
          stat={viewTab === 'team' ? (teamSummary ? `${teamSummary.total_incentives_count} records` : undefined) : (mineSummary ? `${mineSummary.total_incentives_count} records` : undefined)}
          actions={
            <button
              type="button"
              onClick={() => (viewTab === 'team' ? loadTeamData(true) : loadMineData(true))}
              disabled={teamRefreshing || mineRefreshing}
              className="btn-outline"
              title="Refresh"
            >
              <RefreshCw size={14} className={teamRefreshing || mineRefreshing ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          }
        />
      </div>

      {/* View Switcher Tabs (if user has manage rights) */}
      {canManageTeam && (
        <div className="flex items-center gap-2 border-b border-[var(--border-default)] pb-1">
          <button
            type="button"
            onClick={() => setViewTab('team')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              viewTab === 'team'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <UserCheck size={14} />
            <span>Team Settlements (Admin)</span>
            {(teamSummary?.total_pending ?? 0) > 0 && (
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                viewTab === 'team' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
              }`}>
                Pending
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setViewTab('mine')}
            className={`px-4 py-2.5 text-xs font-bold rounded-lg transition-all cursor-pointer flex items-center gap-2 ${
              viewTab === 'mine'
                ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
            }`}
          >
            <User size={14} />
            <span>My Personal Incentives</span>
          </button>
        </div>
      )}

      {/* TAB 1: TEAM SETTLEMENT VIEW */}
      {viewTab === 'team' && canManageTeam && (
        <div className="flex flex-col gap-6">
          {/* Prompt 6 In-Page Workspace Pills */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[var(--bg-surface)] rounded-xl border border-[var(--border-soft)] self-start">
            {[
              { id: 'overview' as const, label: 'Overview & Settlements', icon: Award },
              { id: 'calculate' as const, label: 'Calculate & Metrics', icon: Calculator },
              { id: 'policies' as const, label: 'Bonus Policies', icon: Sliders },
              { id: 'agent' as const, label: 'Incentives Agent', icon: Bot },
            ].map((sub) => {
              const Icon = sub.icon;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setAdminSubTab(sub.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                    adminSubTab === sub.id
                      ? 'bg-[var(--bg-card)] text-[var(--brand-primary)] font-bold shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon size={13} />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>

          {adminSubTab === 'calculate' && (
            <IncentivesCalculationPanel onAccrued={() => loadTeamData(true)} />
          )}

          {adminSubTab === 'policies' && (
            <IncentivesPolicyPanel />
          )}

          {adminSubTab === 'agent' && (
            <IncentivesAgentPanel />
          )}

          {adminSubTab === 'overview' && teamError && (
            <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
              {teamError}
            </div>
          )}

          {adminSubTab === 'overview' && (
            <>
          <div className="@container">
            <ul className="grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
              {teamKpis.map((kpi) => (
                <li key={kpi.label} className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                        {kpi.label}
                      </span>
                      <IconChip icon={kpi.icon} tone={kpi.tone} />
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {teamLoading ? '—' : kpi.value}
                    </span>
                    <span className="mt-1 text-xs text-[var(--text-muted)] font-medium">
                      {kpi.note}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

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

            {teamLoading ? (
              <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
                <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
                <p className="text-xs font-medium">Loading staff incentives...</p>
              </div>
            ) : filteredTeamItems.length === 0 ? (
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
                    {filteredTeamItems.map((item) => (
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
                        <td className="py-3.5 px-4 text-right space-x-1">
                          {item.status === 'paid' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20 text-[11px] font-semibold">
                              <CheckCircle2 size={12} />
                              <span>Paid</span>
                            </span>
                          ) : item.status === 'rejected' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded text-[11px] font-semibold bg-rose-50 text-rose-700">Rejected</span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              {(item.status === 'accrued' || item.status === 'pending_approval') && (
                                <button
                                  type="button"
                                  onClick={() => handleWorkflow(item.id, 'approve')}
                                  disabled={settlingId === item.id}
                                  className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                                  title="Approve"
                                >
                                  <Check size={12} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSettle(item)}
                                disabled={settlingId === item.id}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-hover)] text-white text-[11px] font-semibold shadow-xs transition-all cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                {settlingId === item.id ? <Loader2 size={11} className="animate-spin" /> : null}
                                <span>Settle Payout</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleWorkflow(item.id, 'reject')}
                                disabled={settlingId === item.id}
                                className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                                title="Reject"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: MY PERSONAL INCENTIVES VIEW */}
      {viewTab === 'mine' && (
        <div className="flex flex-col gap-6">
          {mineError && (
            <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
              {mineError}
            </div>
          )}

          <div className="@container">
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
              {mineKpis.map((kpi) => (
                <li key={kpi.label} className="bg-[var(--bg-card)]">
                  <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">
                        {kpi.label}
                      </span>
                      <IconChip icon={kpi.icon} tone={kpi.tone} />
                    </span>
                    <span className="mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {mineLoading ? '—' : kpi.value}
                    </span>
                    <span className="mt-1 text-xs text-[var(--text-muted)] font-medium">
                      {kpi.note}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5">
            <div className="p-4 border-b border-[var(--border-soft)]">
              <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">My Bonus History</h4>
            </div>

            {mineLoading ? (
              <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
                <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
                <p className="text-xs font-medium">Loading your incentives...</p>
              </div>
            ) : (mineSummary?.items || []).length === 0 ? (
              <div className="p-16 text-center space-y-3">
                <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
                  <Award size={24} />
                </div>
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Incentives Yet</h4>
                <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">Complete assigned pickups and deliveries to earn performance bonuses.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[36rem] text-left text-[13px]">
                  <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Booking #</th>
                      <th className="py-3 px-4 font-medium">Event</th>
                      <th className="py-3 px-4 font-medium text-right">Amount</th>
                      <th className="py-3 px-4 font-medium text-center">Status</th>
                      <th className="py-3 px-4 font-medium">Earned At</th>
                      <th className="py-3 px-4 font-medium">Paid At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-soft)]">
                    {(mineSummary?.items || []).map((it) => (
                      <tr key={it.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors">
                        <td className="py-3.5 px-4 font-mono text-xs text-[var(--text-primary)] font-semibold">{it.booking_number || '—'}</td>
                        <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] capitalize">{(it.event_type || '').replace(/_/g, ' ')}</td>
                        <td className="py-3.5 px-4 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">₹{it.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                        <td className="py-3.5 px-4 text-center">{getStatusBadge(it.status)}</td>
                        <td className="py-3.5 px-4 text-[var(--text-muted)] text-xs tabular-nums">{it.created_at ? new Date(it.created_at).toLocaleDateString('en-IN') : '—'}</td>
                        <td className="py-3.5 px-4 text-[var(--text-muted)] text-xs tabular-nums">{it.paid_at ? new Date(it.paid_at).toLocaleDateString('en-IN') : 'Pending'}</td>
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
