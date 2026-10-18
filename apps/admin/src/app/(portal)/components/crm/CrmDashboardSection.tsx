'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { crmApi, type CRMDashboardStats, type CRMFollowUp, type CRMLead } from '@/lib/api';
import { buildMonthly } from './crmMetrics';
import {
  DashboardSkeleton,
  FollowUpsPanel,
  KpiStrip,
  RecentLeadsPanel,
  TeamPanel,
} from './CrmDashboardPanels';
import { LeadSourcesPanel, PipelinePanel, TrendPanel } from './CrmInsights';

interface CrmDashboardProps {
  onNavigate: (section: string) => void;
  onOpenNewLead: () => void;
  onOpenNewFollowup: () => void;
  onOpenNewQuote: () => void;
}

/** Normalises a rejected request into a message for the inline error state. */
const errorMessage = (reason: unknown) =>
  reason instanceof Error && reason.message ? reason.message : 'Failed to load CRM dashboard';

export default function CrmDashboardSection({
  onNavigate,
  onOpenNewLead,
  onOpenNewFollowup,
  onOpenNewQuote,
}: CrmDashboardProps) {
  const [stats, setStats] = useState<CRMDashboardStats | null>(null);
  // null = the request failed (panel shows its own retry); [] = loaded, nothing to show.
  const [leads, setLeads] = useState<CRMLead[] | null>(null);
  const [followups, setFollowups] = useState<CRMFollowUp[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    // The KPI stats are essential; recent leads and follow-ups degrade per panel if they fail.
    const [statsRes, leadsRes, followupsRes] = await Promise.allSettled([
      crmApi.getDashboard(),
      crmApi.listLeads(),
      crmApi.listFollowups(),
    ]);
    if (statsRes.status === 'fulfilled') {
      setStats(statsRes.value);
    } else {
      setStats(null);
      setError(errorMessage(statsRes.reason));
    }
    setLeads(leadsRes.status === 'fulfilled' ? leadsRes.value : null);
    setFollowups(followupsRes.status === 'fulfilled' ? followupsRes.value : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  /** Checklist toggle: updates instantly, rolls back and returns false if saving fails. */
  const toggleFollowup = useCallback(
    async (id: number, completed: boolean): Promise<boolean> => {
      const previous = followups;
      setFollowups((prev) =>
        prev
          ? prev.map((f) =>
              f.id === id
                ? { ...f, status: completed ? 'completed' : 'pending', completed_at: completed ? new Date().toISOString() : null }
                : f,
            )
          : prev,
      );
      try {
        await crmApi.updateFollowup(
          id,
          completed ? { status: 'completed', outcome: 'Follow-up completed successfully.' } : { status: 'pending' },
        );
        // Keep the "Follow-ups today" / overdue KPI in step (best effort).
        crmApi.getDashboard().then(setStats).catch(() => {});
        return true;
      } catch {
        setFollowups(previous);
        return false;
      }
    },
    [followups],
  );

  const monthly = useMemo(() => (leads ? buildMonthly(leads, 6) : null), [leads]);

  return (
    // The portal shell pads <main> at 24/40/56px; pull back to a uniform 24px so the dashboard uses the workspace.
    <div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">CRM Operations</h1>
          <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">
            Manage your sales pipeline and customer activity
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="btn-compact" onClick={onOpenNewFollowup}>
            Schedule follow-up
          </Button>
          <Button variant="outline" className="btn-compact" onClick={onOpenNewQuote}>
            Create quote
          </Button>
          <Button variant="primary" className="btn-compact order-first sm:order-last" onClick={onOpenNewLead}>
            <Plus size={14} aria-hidden="true" />
            New lead
          </Button>
        </div>
      </header>

      {loading ? (
        <DashboardSkeleton />
      ) : error || !stats ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10 px-4 py-3"
        >
          <p className="text-sm text-red-800 dark:text-red-300">{error || 'Failed to load CRM dashboard'}</p>
          <Button variant="outline" className="btn-compact" onClick={() => void loadData()}>
            Retry
          </Button>
        </div>
      ) : (
        <>
          <KpiStrip stats={stats} monthly={monthly} onNavigate={onNavigate} />
          <div className="@container">
            <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-3">
              <PipelinePanel stats={stats} leads={leads} onNavigate={onNavigate} onNewLead={onOpenNewLead} />
              <FollowUpsPanel
                followups={followups}
                onNavigate={onNavigate}
                onNewFollowup={onOpenNewFollowup}
                onToggle={toggleFollowup}
                onRetry={() => void loadData()}
              />
              <TrendPanel leads={leads} onRetry={() => void loadData()} />
              <LeadSourcesPanel stats={stats} leads={leads} onNavigate={onNavigate} />
              <RecentLeadsPanel
                leads={leads}
                onNavigate={onNavigate}
                onNewLead={onOpenNewLead}
                onRetry={() => void loadData()}
              />
              <TeamPanel stats={stats} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
