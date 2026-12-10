'use client';

/**
 * Operational Exceptions workspace — real, persisted Exception_ lifecycle
 * (backend/app/models/cash.py::Exception_, backend/app/api/exceptions.py).
 * List/filter, inspect, assign, escalate, and resolve. Every mutation here
 * goes through backend/app/services/exception_service.py — the SAME service
 * the QA/Exception Agent's chat tools call (see the "QA & Exceptions" mode
 * in the AI Conversation Console for AI-assisted triage recommendations;
 * this page performs the actual, authorized mutations).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { exceptionsApi, type ExceptionRecord } from '@uniex/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertTriangle, CheckCircle2, Clock, Loader2, RefreshCw, UserPlus, ArrowUpCircle, ShieldCheck,
} from 'lucide-react';
import PageIntro from '../components/PageIntro';
import PortalModal from '../components/PortalModal';
import { IconChip, TONES, type Tone } from '../components/crm/CrmDashboardPanels';

const EXCEPTION_STAFF_ROLES = ['operations', 'finance', 'hub_manager', 'admin', 'superadmin'];
const HIGH_IMPACT_RESOLVE_ROLES = ['hub_manager', 'finance', 'admin', 'superadmin'];
const HIGH_IMPACT_SEVERITIES = ['high', 'critical'];

const SEVERITY_TONE: Record<string, Tone> = {
  low: 'slate',
  medium: 'amber',
  high: 'orange',
  critical: 'rose',
};

type ActionMode = 'assign' | 'escalate' | 'resolve' | null;

export default function ExceptionsPage() {
  const { user } = useAuth();
  const canManage = !!user?.role && EXCEPTION_STAFF_ROLES.includes(user.role);

  const [exceptions, setExceptions] = useState<ExceptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'open' | 'resolved' | 'ALL'>('open');
  const [severityFilter, setSeverityFilter] = useState<string>('');

  const [actionTarget, setActionTarget] = useState<ExceptionRecord | null>(null);
  const [actionMode, setActionMode] = useState<ActionMode>(null);
  const [actionReference, setActionReference] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);
    try {
      const res = await exceptionsApi.list({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        severity: severityFilter || undefined,
        limit: 200,
      });
      setExceptions(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load exceptions');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, severityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const open = exceptions.filter((e) => e.status === 'open');
    const highImpactOpen = open.filter((e) => HIGH_IMPACT_SEVERITIES.includes(e.severity || ''));
    const escalated = open.filter((e) => e.escalated_to_id != null);
    const unassigned = open.filter((e) => e.assigned_to_id == null);
    return {
      openCount: open.length,
      highImpactCount: highImpactOpen.length,
      escalatedCount: escalated.length,
      unassignedCount: unassigned.length,
    };
  }, [exceptions]);

  const kpis: { label: string; value: string; note: string; icon: any; tone: Tone }[] = [
    { label: 'Open Exceptions', value: `${stats.openCount}`, note: 'Currently unresolved', icon: AlertTriangle, tone: 'amber' },
    { label: 'High / Critical', value: `${stats.highImpactCount}`, note: 'Needs senior approval to resolve', icon: ShieldCheck, tone: 'rose' },
    { label: 'Escalated', value: `${stats.escalatedCount}`, note: 'Awaiting senior attention', icon: ArrowUpCircle, tone: 'orange' },
    { label: 'Unassigned', value: `${stats.unassignedCount}`, note: 'No handler assigned yet', icon: UserPlus, tone: 'sky' },
  ];

  const openAction = (mode: ActionMode, exc: ExceptionRecord) => {
    setActionTarget(exc);
    setActionMode(mode);
    setActionReference('');
    setActionReason('');
    setActionError(null);
  };

  const closeAction = () => {
    setActionTarget(null);
    setActionMode(null);
    setActionError(null);
  };

  const submitAction = async () => {
    if (!actionTarget || !actionMode) return;
    setActionError(null);
    if (actionMode === 'assign' && !actionReference.trim()) {
      setActionError('Enter a staff member (id, email, or name) to assign to.');
      return;
    }
    if (actionMode === 'escalate' && (!actionReference.trim() || !actionReason.trim())) {
      setActionError('Enter both who to escalate to and a reason.');
      return;
    }
    if (actionMode === 'resolve' && !actionReason.trim()) {
      setActionError('Enter a resolution note describing what was done.');
      return;
    }

    setSubmitting(true);
    try {
      if (actionMode === 'assign') {
        await exceptionsApi.assign(actionTarget.id, actionReference.trim());
      } else if (actionMode === 'escalate') {
        await exceptionsApi.escalate(actionTarget.id, actionReference.trim(), actionReason.trim());
      } else {
        const result = await exceptionsApi.resolve(actionTarget.id, actionReason.trim());
        if (result.already_resolved) {
          setActionError('This exception was already resolved — no change made.');
          setSubmitting(false);
          return;
        }
      }
      closeAction();
      await loadData(true);
    } catch (err: any) {
      setActionError(err?.message || 'That action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) return null;

  if (!canManage) {
    return (
      <div className="crm-smooth max-w-2xl mx-auto mt-16 flex flex-col items-center text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/10 flex items-center justify-center">
          <AlertTriangle size={26} className="text-rose-600" />
        </div>
        <h2 className="text-base font-bold text-[var(--text-primary)]">Access restricted</h2>
        <p className="text-sm text-[var(--text-muted)] max-w-sm">
          Your role doesn&apos;t have permission to view operational exceptions.
        </p>
      </div>
    );
  }

  const canResolveHighImpact = HIGH_IMPACT_RESOLVE_ROLES.includes(user.role);

  return (
    <div className="crm-smooth max-w-[1400px] mx-auto flex flex-col gap-6 pb-16">
      <PageIntro
        icon={AlertTriangle}
        title="Operational Exceptions"
        description="Real exceptions raised by NDR failures, unreconciled cash, and weight mismatches — triage, assign, escalate, and resolve. Resolving one always re-checks the linked shipment's full release gate."
        stat={`${exceptions.length} shown`}
        actions={
          <button type="button" onClick={() => loadData(true)} disabled={refreshing} className="btn-outline" title="Refresh">
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        }
      />

      {error && (
        <div className="p-4 rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 text-xs font-semibold">
          {error}
        </div>
      )}

      <div className="@container">
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
          {kpis.map((kpi) => {
            const Icon = kpi.icon;
            return (
              <li key={kpi.label} className="bg-[var(--bg-card)]">
                <div className="flex h-full w-full flex-col items-stretch px-4 py-4 text-left">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">{kpi.label}</span>
                    <IconChip icon={Icon} tone={kpi.tone} />
                  </span>
                  <span className="mt-2 flex items-end justify-between gap-2">
                    <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                      {loading ? '—' : kpi.value}
                    </span>
                  </span>
                  <span className="mt-1 text-xs text-[var(--text-muted)] font-medium">{kpi.note}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-card)] shadow-[0_2px_12px_rgba(0,0,0,0.02)] ring-1 ring-black/5 dark:ring-white/5 @container">
        <div className="p-4 border-b border-[var(--border-soft)] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Tabs">
            {([
              { id: 'open', label: 'Open' },
              { id: 'resolved', label: 'Resolved' },
              { id: 'ALL', label: 'All' },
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

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="text-xs rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-[var(--text-primary)]"
          >
            <option value="">All severities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>

        {loading ? (
          <div className="p-16 flex flex-col items-center justify-center text-[var(--text-muted)] space-y-3">
            <Loader2 size={28} className="animate-spin text-[var(--brand-primary)]" />
            <p className="text-xs font-medium">Loading exceptions...</p>
          </div>
        ) : exceptions.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <div className="w-12 h-12 bg-[var(--bg-surface)] text-[var(--text-muted)] rounded-2xl flex items-center justify-center mx-auto border border-[var(--border-soft)]">
              <AlertTriangle size={24} />
            </div>
            <h4 className="text-sm font-semibold text-[var(--text-primary)]">No Exceptions Found</h4>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">No operational exceptions match this filter.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[48rem] text-left text-[13px]">
              <thead className="border-b border-[var(--border-soft)] text-xs text-[var(--text-subtle)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Exception</th>
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Shipment</th>
                  <th className="py-3 px-4 font-medium">Assigned</th>
                  <th className="py-3 px-4 font-medium">Escalated</th>
                  <th className="py-3 px-4 font-medium">Created</th>
                  {canManage && <th className="py-3 px-4 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-soft)]">
                {exceptions.map((exc) => {
                  const sevTone = TONES[SEVERITY_TONE[exc.severity || ''] || 'slate'];
                  const isOpen = exc.status === 'open';
                  const highImpact = HIGH_IMPACT_SEVERITIES.includes(exc.severity || '');
                  const canResolveThis = isOpen && (!highImpact || canResolveHighImpact);
                  return (
                    <tr key={exc.id} className="hover:bg-[var(--bg-surface-hover)] transition-colors align-top">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[var(--text-primary)]">#{exc.id} {exc.title}</div>
                        <div className="text-xs text-[var(--text-muted)]">{exc.exception_type}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ring-1 ${sevTone.badge}`}>
                          {exc.severity || 'unknown'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {isOpen ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20">
                            <Clock size={11} /> Open
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20">
                            <CheckCircle2 size={11} /> Resolved
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[var(--text-muted)]">{exc.shipment_id ?? '—'}</td>
                      <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)]">{exc.assigned_to_id ?? '—'}</td>
                      <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)]">
                        {exc.escalated_to_id ?? '—'}
                        {exc.escalation_reason && <div className="text-[var(--text-muted)] max-w-[12rem] truncate" title={exc.escalation_reason}>{exc.escalation_reason}</div>}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] tabular-nums">
                        {exc.created_at ? new Date(exc.created_at).toLocaleString('en-IN') : '—'}
                      </td>
                      {canManage && (
                        <td className="py-3.5 px-4 text-right">
                          {isOpen ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button type="button" onClick={() => openAction('assign', exc)} className="btn-outline !px-2 !py-1 text-[11px]" title="Assign">
                                <UserPlus size={12} />
                              </button>
                              <button type="button" onClick={() => openAction('escalate', exc)} className="btn-outline !px-2 !py-1 text-[11px]" title="Escalate">
                                <ArrowUpCircle size={12} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openAction('resolve', exc)}
                                disabled={!canResolveThis}
                                title={canResolveThis ? 'Resolve' : 'Requires a senior role (hub manager, finance, admin, superadmin) for this severity'}
                                className="px-2 py-1 rounded-lg bg-[var(--brand-primary)] text-white text-[11px] font-semibold hover:bg-[var(--brand-hover)] transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1"
                              >
                                <CheckCircle2 size={12} /> Resolve
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">
                              {exc.resolution_note ? `“${exc.resolution_note}”` : 'Resolved'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {actionTarget && actionMode && (
        <PortalModal
          isOpen
          onClose={submitting ? undefined : closeAction}
          title={
            actionMode === 'assign' ? `Assign Exception #${actionTarget.id}`
            : actionMode === 'escalate' ? `Escalate Exception #${actionTarget.id}`
            : `Resolve Exception #${actionTarget.id}`
          }
          subtitle={actionTarget.title}
        >
          <div className="flex flex-col gap-4 p-1">
            {(actionMode === 'assign' || actionMode === 'escalate') && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  {actionMode === 'assign' ? 'Assign to (staff id, email, or name)' : 'Escalate to (senior staff id, email, or name)'}
                </label>
                <input
                  type="text"
                  value={actionReference}
                  onChange={(e) => setActionReference(e.target.value)}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  placeholder="e.g. ops.manager@uniex.in"
                  autoFocus
                />
              </div>
            )}
            {(actionMode === 'escalate' || actionMode === 'resolve') && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  {actionMode === 'escalate' ? 'Reason for escalation' : 'Resolution note — what was done'}
                </label>
                <textarea
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  rows={3}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            )}
            {actionMode === 'resolve' && HIGH_IMPACT_SEVERITIES.includes(actionTarget.severity || '') && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                This is a {actionTarget.severity} severity exception — resolving it requires a hub manager, finance, admin, or superadmin.
              </p>
            )}
            {actionError && <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{actionError}</p>}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button type="button" onClick={closeAction} disabled={submitting} className="btn-outline text-xs">Cancel</button>
              <button
                type="button"
                onClick={submitAction}
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-hover)] transition-all shadow-sm disabled:opacity-50 flex items-center gap-2"
              >
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                <span>Confirm</span>
              </button>
            </div>
          </div>
        </PortalModal>
      )}
    </div>
  );
}
