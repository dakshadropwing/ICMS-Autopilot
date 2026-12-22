'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  salesCrmAgentApi,
  type SalesCrmAgentOut,
  type SalesCrmOverviewOut,
  type SalesCrmSection,
} from '@/lib/salesCrmAgentApi';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  intent?: string;
  status?: SalesCrmAgentOut['status'];
  pendingConfirmation?: boolean;
  confirmationToken?: string | null;
  preview?: Record<string, any> | null;
  actionResult?: Record<string, any> | null;
  confirmed?: boolean;
  cancelled?: boolean;
  turnError?: string | null;
  idempotencyKey?: string;
}

const SECTION_META: Record<
  SalesCrmSection,
  {
    title: string;
    subtitle: string;
    placeholder: string;
    chips: Array<{ label: string; prompt: string; prefillOnly?: boolean }>;
  }
> = {
  pipeline: {
    title: 'Pipeline Tracking & Management Agent',
    subtitle: 'Track deal aging & stuck deals, list due follow-ups, assign owners, and move stages with confirmation',
    placeholder: 'e.g. Show pipeline health and deals stuck >7 days, or move lead #12 to Qualified',
    chips: [
      { label: 'Pipeline Health', prompt: 'Show pipeline health, weighted forecast, and deals stuck >7 days.' },
      { label: 'Due Follow-ups', prompt: 'List my due and overdue CRM follow-ups.' },
      { label: 'Move Lead Stage', prompt: 'Move lead <id or name> to <Qualified / Negotiation / Won>.', prefillOnly: true },
    ],
  },
  leads: {
    title: 'Lead Qualification & Creation Agent',
    subtitle: 'Extract leads from natural text, check duplicates, recommend priority & owner, update, and summarise activity',
    placeholder: 'e.g. Add ABC Exports from Mumbai shipping to Dubai 20 shipments/mo, or summarise lead #12',
    chips: [
      { label: 'Draft Lead from Note', prompt: 'Add ABC Exports from Mumbai. Regular shipments from Mumbai to Dubai, 20 per month.' },
      { label: 'Search Hot Leads', prompt: 'Search Qualified leads sorted by highest value.' },
      { label: 'Summarise Lead', prompt: 'Summarise activity, follow-ups, and next steps for lead <id or name>.', prefillOnly: true },
      { label: 'Recommend Owner', prompt: 'Assign lead <id or name> to <employee name>.', prefillOnly: true },
    ],
  },
  quotations: {
    title: 'Quote Generation Agent',
    subtitle: 'Generate multi-option quotes from pricing slabs, create drafts, revise versions, and explain rate components',
    placeholder: 'e.g. Draft 5kg US DHL quote, or create revision v2 for QUO-20261221-XXXX',
    chips: [
      { label: 'Generate Draft Quote', prompt: 'Draft a 5kg United States DHL Express quotation with rate breakdown.' },
      { label: 'Revise Quotation', prompt: 'Revise quote <QUO-...> for weight <kg> or discount <amount>.', prefillOnly: true },
      { label: 'Version History', prompt: 'Show version history for quote <QUO-...>.', prefillOnly: true },
    ],
  },
  quotations_verify: {
    title: 'Cost & Margin Verification Agent',
    subtitle: 'Audit vendor/freight/fuel/handling/GST costs, flag low margins, check rules, and generate verification reports',
    placeholder: 'e.g. Show verification queue, or run verification report on QUO-20261221-XXXX with 150 handling cost',
    chips: [
      { label: 'Verification Queue', prompt: 'List quotations awaiting cost & margin verification.' },
      { label: 'Verification Report', prompt: 'Generate cost & margin verification report for quote <QUO-...>.', prefillOnly: true },
      { label: 'Approve / Override', prompt: 'Approve override on quote <QUO-...> reason <reason>.', prefillOnly: true },
    ],
  },
  customers: {
    title: 'Customer Management & Retention Agent',
    subtitle: 'Search customers, create/update profiles, summarise history & quotes, check duplicates, and track engagement',
    placeholder: 'e.g. Show Mumbai customers, summarise ABC Exports history, or create customer Neha Logistics',
    chips: [
      { label: 'Active Customers', prompt: 'Show me all active customers.' },
      { label: 'Quotes Awaiting', prompt: 'Which customers have quotations awaiting acceptance?' },
      { label: 'Stale Contact', prompt: 'Find customers who have not been contacted recently.' },
      { label: 'At-Risk Customers', prompt: 'List customer retention assessments and at-risk accounts.' },
      { label: 'Summarise History', prompt: 'Summarise the business history of <company or email>.', prefillOnly: true },
    ],
  },
  analytics: {
    title: 'Analytics & Funnel Intelligence Agent',
    subtitle: 'Read-only Lead, Pipeline, Quotation, Customer, Cost & Margin Q&A, period comparisons, and data-backed recommendations',
    placeholder: 'e.g. Which lead source converts best? How many quotes await verification? Compare with last month',
    chips: [
      { label: 'Lead Sources & Top Rep', prompt: 'Which lead source has the highest conversion rate, and which employee converted the most leads?' },
      { label: 'Pipeline Value & Aging', prompt: 'What is our current estimated pipeline value and stage breakdown?' },
      { label: 'Quotes & Low Margin', prompt: 'How many quotations await verification and which have margins below threshold?' },
      { label: 'Top Customers', prompt: 'Which customers have the highest quoted business value?' },
      { label: 'Month-over-Month', prompt: 'Compare this period with the previous period across leads, quotes, and revenue.' },
    ],
  },
};

function makeSessionId(section: SalesCrmSection): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `crm_${section}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `crm_${section}_${Date.now().toString(36)}`;
}

function makeKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `crm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function SectionCrmAIAssistant({
  section,
  contextId,
  period = '30d',
  onActionCompleted,
}: {
  section: SalesCrmSection;
  contextId?: number | null;
  period?: '7d' | '30d' | '90d' | 'all';
  onActionCompleted?: (res: SalesCrmAgentOut) => void;
}) {
  const { user } = useAuth();
  const { hasFeature, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();

  const [expanded, setExpanded] = useState(false);
  const [sessionId] = useState(() => makeSessionId(section));
  const [overview, setOverview] = useState<SalesCrmOverviewOut | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const aiEnabled =
    flagsLoading ||
    !flagsLoaded ||
    (hasFeature('ai_agent') && hasFeature('ai_growth_crm'));

  const loadOverview = useCallback(async () => {
    if (!aiEnabled) return;
    try {
      const ov = await salesCrmAgentApi.getOverview(section, period);
      setOverview(ov);
    } catch {
      /* non-fatal telemetry banner */
    }
  }, [aiEnabled, section, period]);

  useEffect(() => {
    if (expanded) {
      void loadOverview();
    }
  }, [expanded, loadOverview]);

  if (!aiEnabled || !user) return null;

  const meta = SECTION_META[section];

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;
    setError('');
    if (!promptText) setInput('');

    const uTurn: ChatTurn = { id: makeKey(), role: 'user', content: text };
    setTurns((prev) => [...prev, uTurn]);
    setSending(true);
    try {
      const res = await salesCrmAgentApi.sendMessage({
        section,
        message: text,
        session_id: sessionId,
        context_id: contextId ?? undefined,
        period,
      });
      const aTurn: ChatTurn = {
        id: makeKey(),
        role: 'assistant',
        content: res.reply,
        intent: res.intent,
        status: res.status,
        pendingConfirmation: res.pending_confirmation,
        confirmationToken: res.confirmation_token,
        preview: res.preview ?? null,
        actionResult: res.action_result ?? null,
        idempotencyKey: res.confirmation_token ? makeKey() : undefined,
      };
      setTurns((prev) => [...prev, aTurn]);
      if (res.status === 'action_taken' && onActionCompleted) {
        onActionCompleted(res);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to reach section AI assistant';
      setError(msg);
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (turn: ChatTurn) => {
    if (!turn.confirmationToken || confirmingId) return;
    setConfirmingId(turn.id);
    setError('');
    try {
      const res = await salesCrmAgentApi.confirmAction({
        confirmation_token: turn.confirmationToken,
        section,
        idempotency_key: turn.idempotencyKey,
      });
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? {
                ...t,
                pendingConfirmation: false,
                confirmed: true,
                actionResult: res.action_result ?? { ok: true },
                content: `${t.content}\n\nExecuted: ${res.reply}`,
              }
            : t,
        ),
      );
      void loadOverview();
      if (onActionCompleted) onActionCompleted(res);
    } catch (err: any) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? { ...t, turnError: err?.message || 'Confirmation failed or expired' }
            : t,
        ),
      );
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCancel = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, pendingConfirmation: false, cancelled: true } : t,
      ),
    );
  };

  const renderPreview = (turn: ChatTurn) => {
    const p = turn.preview;
    if (!p) return null;

    if (p.type === 'quote_preview' || p.type === 'quote_margin_preview' || p.type === 'verification_report') {
      const flagged = Boolean(p.requires_margin_approval || p.requires_ceo_approval);
      const itemized = Array.isArray(p.itemized_costs) ? p.itemized_costs : [];
      const warnings = Array.isArray(p.warnings) ? p.warnings : [];
      return (
        <div
          data-testid={`sales-crm-preview-${section}`}
          className="mt-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--text-primary)]">
              {p.type === 'verification_report'
                ? `Verification Report · Quote #${p.quote_number}`
                : p.quote_number
                ? `Quote #${p.quote_number}`
                : `Draft Quote · ${p.courier_name}`}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                flagged
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {flagged ? <ShieldAlert size={11} /> : <ShieldCheck size={11} />}
              {p.verification_status
                ? String(p.verification_status).replace(/_/g, ' ')
                : p.margin_floor_status || (flagged ? 'MANAGER_APPROVAL_REQUIRED' : 'SAFE')}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <span className="text-[var(--text-muted)] block">Selling Price</span>
              <strong className="text-[var(--text-primary)]">₹{Number(p.selling_price ?? p.final_customer_price ?? 0).toLocaleString()}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Total Cost</span>
              <strong className="text-[var(--text-primary)]">₹{Number(p.total_cost ?? p.estimated_total_cost ?? p.vendor_cost_estimate ?? p.total_vendor_cost ?? 0).toLocaleString()}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Gross Profit / Margin</span>
              <strong className="text-[var(--text-primary)]">{p.gross_margin_pct ?? p.gross_margin_percentage ?? 0}% (₹{Number(p.gross_profit ?? p.gross_margin_amount ?? 0).toLocaleString()})</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Discount</span>
              <strong className="text-[var(--text-primary)]">₹{Number(p.discount_amount || 0).toLocaleString()}</strong>
            </div>
          </div>
          {itemized.length > 0 && (
            <div className="border-t border-[var(--border-soft)] pt-2 space-y-1 text-[11px]">
              {itemized.slice(0, 6).map((item: any) => (
                <div key={item.component} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {item.component}{' '}
                    <span className="rounded bg-[var(--bg-hover)] px-1 py-0.5 text-[9px] uppercase text-[var(--text-muted)]">{item.source}</span>
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)]">₹{Number(item.amount || 0).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
          {warnings.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
              {warnings.join(' · ')}
            </div>
          )}
        </div>
      );
    }

    if (p.type === 'analytics_snapshot' && p.crm) {
      const c = p.crm;
      const recs = Array.isArray(p.recommendations) ? p.recommendations : [];
      return (
        <div
          data-testid={`sales-crm-preview-${section}`}
          className="mt-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[var(--text-primary)] uppercase text-[10px] tracking-wide">
              Analytics Snapshot ({p.period || c.period})
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">Estimated vs Realised separated</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <span className="text-[var(--text-muted)] block">Realised Revenue</span>
              <strong className="text-emerald-700 dark:text-emerald-400">₹{Number(p.revenue_inr ?? c.realised_revenue_inr ?? 0).toLocaleString()}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Est. Pipeline</span>
              <strong className="text-[var(--text-primary)]">₹{Number(c.estimated_pipeline_value_inr || 0).toLocaleString()}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Lead / Quote Conv</span>
              <strong className="text-[var(--text-primary)]">{c.lead_conversion_rate_pct}% / {c.quote_win_rate_pct}%</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Avg Margin / Pending</span>
              <strong className="text-[var(--text-primary)]">{c.avg_gross_margin_pct}% · {c.quotations_requiring_verification ?? 0} unverified</strong>
            </div>
          </div>
          {recs.length > 0 && (
            <div className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
              {recs.join(' · ')}
            </div>
          )}
        </div>
      );
    }

    if (p.type === 'customer_list' && Array.isArray(p.customers)) {
      return (
        <div
          data-testid={`sales-crm-preview-${section}`}
          className="mt-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-[var(--text-primary)]">Matching Customers ({p.count ?? p.customers.length})</span>
            <span className="text-[10px] uppercase font-semibold text-[var(--text-muted)]">Authoritative Directory</span>
          </div>
          {p.customers.length === 0 ? (
            <div className="text-[11px] text-[var(--text-muted)]">No matching customer records found.</div>
          ) : (
            <div className="divide-y divide-[var(--border-soft)]">
              {p.customers.slice(0, 6).map((c: any) => (
                <div key={c.id} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0 truncate">
                    <strong className="text-[var(--text-primary)]">#{c.id} {c.company_name || c.full_name || c.email}</strong>
                    {c.city && <span className="text-[var(--text-muted)]"> · {c.city}</span>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[var(--brand-primary)] font-semibold">₹{Number(c.total_business_value || 0).toLocaleString()}</span>
                    <span className="rounded-full bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] uppercase">{c.customer_status || 'active'}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (p.type === 'customer_create_preview' || p.type === 'customer_update_preview') {
      const upd = p.updates || p;
      return (
        <div
          data-testid={`sales-crm-preview-${section}`}
          className="mt-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[var(--text-primary)]">
              {p.type === 'customer_create_preview'
                ? `New Customer · ${p.company_name || p.full_name}`
                : `Update Customer #${p.customer_id} · ${p.customer_name}`}
            </span>
            {p.is_duplicate && (
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                Duplicate Match
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {Object.entries(upd)
              .filter(([k, v]) => k !== 'type' && k !== 'is_duplicate' && k !== 'duplicate_matches' && (typeof v === 'string' || typeof v === 'number'))
              .slice(0, 8)
              .map(([k, v]) => (
                <span key={k}>
                  <span className="text-[var(--text-muted)]">{k.replace(/_/g, ' ')}:</span>{' '}
                  <strong className="text-[var(--text-primary)]">{String(v)}</strong>
                </span>
              ))}
          </div>
        </div>
      );
    }

    if (p.type === 'lead_draft' || p.type === 'lead_extraction_draft') {
      return (
        <div
          data-testid={`sales-crm-preview-${section}`}
          className="mt-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--text-primary)]">
              {p.company_name ? `${p.company_name} · ${p.full_name || 'Contact Pending'}` : p.full_name || 'Lead Draft'}
            </span>
            <div className="flex items-center gap-1.5">
              {p.recommended_priority && (
                <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">
                  Rec. Priority: {p.recommended_priority}
                </span>
              )}
              {p.is_duplicate && (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                  Duplicate Match
                </span>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <span className="text-[var(--text-muted)] block">Lane</span>
              <strong>{(p.city || p.origin_country || 'India')} → {(p.destination_country || p.preferred_destination_countries || 'TBD')}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Volume / Service</span>
              <strong>{p.expected_monthly_shipments ?? 0}/mo · {p.preferred_service || 'Standard'}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Suggested Owner</span>
              <strong>{p.recommended_assignee || 'Unassigned'}</strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block">Suggested Follow-up</span>
              <strong>{p.suggested_followup_date || 'Tomorrow'}</strong>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        data-testid={`sales-crm-preview-${section}`}
        className="mt-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-[11px] text-[var(--text-secondary)]"
      >
        <div className="font-semibold text-[var(--text-primary)] mb-1 uppercase tracking-wide text-[10px]">
          {String(p.type || 'preview').replace(/_/g, ' ')}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {Object.entries(p)
            .filter(([k, v]) => k !== 'type' && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'))
            .slice(0, 8)
            .map(([k, v]) => (
              <span key={k}>
                <span className="text-[var(--text-muted)]">{k.replace(/_/g, ' ')}:</span>{' '}
                <strong className="text-[var(--text-primary)]">{String(v)}</strong>
              </span>
            ))}
        </div>
      </div>
    );
  };

  return (
    <section
      data-testid={`section-crm-ai-${section}`}
      className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] overflow-hidden shadow-xs"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-surface-hover)] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[var(--brand-primary)]/15 text-[var(--brand-primary)] flex items-center justify-center shrink-0">
            <Sparkles size={15} />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[var(--text-primary)] truncate">{meta.title}</div>
            <div className="text-xs text-[var(--text-muted)] truncate">{meta.subtitle}</div>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--brand-primary)] shrink-0">
          <span>{expanded ? 'Hide AI' : 'Open AI'}</span>
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
      </button>

      {expanded && (
        <div className="border-t border-[var(--border-soft)] p-4 space-y-3 bg-[var(--bg-surface)]/40">
          {overview && overview.highlights.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-card)] border border-[var(--border-soft)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              <span>{overview.highlights[0]}</span>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                Scoped: {section}{contextId ? ` · #${contextId}` : ''}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {meta.chips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => (chip.prefillOnly ? setInput(chip.prompt) : void handleSend(chip.prompt))}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)] transition-colors cursor-pointer"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {turns.length > 0 && (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`rounded-xl px-3.5 py-2.5 text-xs ${
                    turn.role === 'user'
                      ? 'ml-8 bg-[var(--brand-primary)] text-white'
                      : 'mr-4 bg-[var(--bg-card)] border border-[var(--border-default)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">{turn.content}</div>
                  {turn.role === 'assistant' && renderPreview(turn)}
                  {turn.pendingConfirmation && !turn.confirmed && !turn.cancelled && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-soft)]">
                      <button
                        type="button"
                        disabled={confirmingId === turn.id}
                        onClick={() => void handleConfirm(turn)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {confirmingId === turn.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <CheckCircle2 size={12} />
                        )}
                        <span>{confirmingId === turn.id ? 'Executing…' : 'Confirm & Execute'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={confirmingId === turn.id}
                        onClick={() => handleCancel(turn.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        <XCircle size={12} />
                        <span>Cancel</span>
                      </button>
                    </div>
                  )}
                  {turn.cancelled && (
                    <div className="mt-1.5 text-[11px] text-[var(--text-muted)] italic">Cancelled — no changes made.</div>
                  )}
                  {turn.turnError && (
                    <div className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400 font-semibold">{turn.turnError}</div>
                  )}
                </div>
              ))}
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={meta.placeholder}
              disabled={sending}
              className="flex-1 min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-3.5 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-primary)]/30"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label={`Send to ${meta.title}`}
              className="inline-flex items-center justify-center rounded-xl bg-[var(--brand-primary)] px-3 py-2 text-white disabled:opacity-40 cursor-pointer shrink-0"
            >
              {sending ? <Loader2 size={14} className="animate-spin" /> : <ArrowUp size={14} />}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
