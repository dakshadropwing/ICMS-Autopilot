'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@uniex/shared-ui';
import { crmApi, type CRMDashboardStats, type CRMFollowUp, type CRMLead, type PipelineHealth } from '@/lib/api';
import SectionCrmAIAssistant from '@/components/sales-crm/SectionCrmAIAssistant';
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
  const [pipelineHealth, setPipelineHealth] = useState<PipelineHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    // The KPI stats are essential; recent leads and follow-ups degrade per panel if they fail.
    const [statsRes, leadsRes, followupsRes, healthRes] = await Promise.allSettled([
      crmApi.getDashboard(),
      crmApi.listLeads(),
      crmApi.listFollowups(),
      crmApi.getPipelineHealth(7),
    ]);
    if (statsRes.status === 'fulfilled') {
      setStats(statsRes.value);
    } else {
      setStats(null);
      setError(errorMessage(statsRes.reason));
    }
    setLeads(leadsRes.status === 'fulfilled' ? leadsRes.value : null);
    setFollowups(followupsRes.status === 'fulfilled' ? followupsRes.value : null);
    setPipelineHealth(healthRes.status === 'fulfilled' ? healthRes.value : null);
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
    <div className="crm-smooth flex flex-col gap-6 mb-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">CRM Operations</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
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
          {pipelineHealth && (
            <div
              data-testid="crm-pipeline-health-bar"
              className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-4 py-3.5 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    <span className="text-[var(--text-muted)]">Open deals:</span>{' '}
                    <strong className="text-[var(--text-primary)]">{pipelineHealth.open_leads}</strong>
                  </span>
                  <span>
                    <span className="text-[var(--text-muted)]">Total pipeline value:</span>{' '}
                    <strong className="text-[var(--text-primary)]">
                      ₹{pipelineHealth.open_pipeline_value_inr.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  <span>
                    <span className="text-[var(--text-muted)]">Weighted forecast:</span>{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      ₹{pipelineHealth.weighted_forecast_inr.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  <span>
                    <span className="text-[var(--text-muted)]">Requiring follow-up:</span>{' '}
                    <strong className={pipelineHealth.due_or_overdue_followups > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--text-primary)]'}>
                      {pipelineHealth.due_or_overdue_followups}
                    </strong>
                  </span>
                  <span>
                    <span className="text-[var(--text-muted)]">Stuck &gt;{pipelineHealth.stuck_threshold_days}d:</span>{' '}
                    <strong className={pipelineHealth.stuck_leads_count > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-[var(--text-primary)]'}>
                      {pipelineHealth.stuck_leads_count}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('pipeline')}
                  className="text-xs font-bold text-[var(--brand-primary)] hover:underline cursor-pointer"
                >
                  Open Kanban Board →
                </button>
              </div>
              {pipelineHealth.stage_summary && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 border-t border-[var(--border-soft)] pt-2.5">
                  {[
                    ['New', pipelineHealth.stage_summary.new ?? 0, 'New'],
                    ['Contacted', pipelineHealth.stage_summary.contacted ?? 0, 'Contacted'],
                    ['Qualified', pipelineHealth.stage_summary.qualified ?? 0, 'Qualified'],
                    ['Proposal Req.', pipelineHealth.stage_summary.proposal_required ?? 0, 'Proposal Required'],
                    ['Converted', pipelineHealth.stage_summary.converted ?? 0, 'Won'],
                    ['Lost', pipelineHealth.stage_summary.lost ?? 0, 'Lost'],
                  ].map(([label, cnt, stg]) => (
                    <button
                      key={String(label)}
                      type="button"
                      onClick={() => onNavigate(`leads?stage=${encodeURIComponent(String(stg))}`)}
                      className="rounded-lg bg-[var(--bg-hover)] px-2.5 py-1.5 text-left hover:brightness-95 dark:hover:brightness-110 cursor-pointer"
                    >
                      <span className="block text-[10px] font-semibold text-[var(--text-muted)]">{label}</span>
                      <strong className="text-sm font-bold text-[var(--text-primary)] tabular-nums">{cnt}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <SectionCrmAIAssistant section="pipeline" onActionCompleted={() => void loadData()} />
          {pipelineHealth && (pipelineHealth.leads_by_priority || pipelineHealth.leads_by_assignee || pipelineHealth.overdue_followup_items || pipelineHealth.recent_updated_leads) && (
            <div data-testid="crm-pipeline-breakdowns" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4 text-xs">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-2">
                <h4 className="font-bold text-[var(--text-primary)]">Leads by Priority</h4>
                <div className="grid grid-cols-2 gap-2">
                  {(['urgent', 'high', 'medium', 'low'] as const).map((p) => (
                    <div key={p} className="rounded-lg bg-[var(--bg-hover)] px-2.5 py-1.5">
                      <span className="block text-[10px] uppercase font-semibold text-[var(--text-muted)]">{p}</span>
                      <strong className="text-sm text-[var(--text-primary)]">{pipelineHealth.leads_by_priority?.[p] ?? 0}</strong>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-2">
                <h4 className="font-bold text-[var(--text-primary)]">Leads by Assignee</h4>
                <ul className="space-y-1.5 max-h-32 overflow-y-auto">
                  {(pipelineHealth.leads_by_assignee ?? []).slice(0, 5).map((row) => (
                    <li key={row.name} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[var(--text-secondary)]">{row.name}</span>
                      <span className="shrink-0 font-semibold text-[var(--text-primary)] tabular-nums">
                        {row.count} · ₹{Number(row.open_value_inr || 0).toLocaleString('en-IN')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-2">
                <h4 className="font-bold text-[var(--text-primary)]">Overdue Follow-ups</h4>
                {(pipelineHealth.overdue_followup_items ?? []).length === 0 ? (
                  <p className="text-[var(--text-muted)] italic">No overdue follow-ups.</p>
                ) : (
                  <ul className="space-y-1.5 max-h-32 overflow-y-auto">
                    {(pipelineHealth.overdue_followup_items ?? []).slice(0, 5).map((fu) => (
                      <li key={fu.id}>
                        <button
                          type="button"
                          onClick={() => fu.lead_id && onNavigate(`leads?leadId=${fu.lead_id}`)}
                          className="w-full text-left hover:underline cursor-pointer truncate text-[var(--text-secondary)]"
                        >
                          <strong className="text-amber-600 dark:text-amber-400">{fu.lead_name || `Lead #${fu.lead_id}`}</strong>: {fu.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-2">
                <h4 className="font-bold text-[var(--text-primary)]">Recently Updated Leads</h4>
                <ul className="space-y-1.5 max-h-32 overflow-y-auto">
                  {(pipelineHealth.recent_updated_leads ?? []).slice(0, 5).map((rl) => (
                    <li key={rl.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate(`leads?leadId=${rl.id}`)}
                        className="truncate text-left font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer"
                      >
                        {rl.full_name}
                      </button>
                      <span className="shrink-0 text-[10px] font-medium text-[var(--text-muted)]">{rl.pipeline_stage}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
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
