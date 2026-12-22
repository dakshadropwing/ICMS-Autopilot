'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Building2, ChevronDown, ChevronUp, Loader2, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  hubAgentApi,
  type HubAgentActionResult,
  type HubAgentMessageOut,
  type HubAgentOverviewOut,
  type HubAgentPreview,
} from '@/lib/hubAgentApi';
import HubAgentPreviewCard from './HubAgentPreviewCard';

export type HubAISection =
  | 'hubs'
  | 'overview'
  | 'inventory'
  | 'handovers'
  | 'dispatch'
  | 'staff'
  | 'reports';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  intent?: string;
  pendingConfirmation?: boolean;
  confirmationToken?: string | null;
  idempotencyKey?: string;
  missingFields?: string[];
  preview?: HubAgentPreview | null;
  actionResult?: HubAgentActionResult | null;
  expired?: boolean;
  cancelled?: boolean;
  turnError?: string | null;
}

const SECTION_CONFIG: Record<
  HubAISection,
  {
    title: string;
    subtitle: string;
    placeholder: string;
    chips: Array<{ label: string; prompt: string; prefillOnly?: boolean }>;
  }
> = {
  hubs: {
    title: 'Hub Management AI Copilot',
    subtitle:
      'Create/update hubs, preview hub consolidations, toggle active status, and query network load',
    placeholder:
      'e.g. Create hub Coimbatore Hub (code CBE-01, spoke, capacity 2000) or Merge Hub A into Hub B',
    chips: [
      {
        label: 'List Hubs & Load',
        prompt: 'List all hubs with current inventory and pending handovers.',
      },
      {
        label: 'Create Hub',
        prompt: 'Create a spoke hub <Hub Name> (code <AAA-01>, city <City>, capacity <2000>).',
        prefillOnly: true,
      },
      {
        label: 'Update / Toggle Status',
        prompt: 'Update hub <Hub Name/Code> capacity to <3000> or deactivate <Hub Name/Code>.',
        prefillOnly: true,
      },
      {
        label: 'Preview Hub Merge',
        prompt: 'Merge <Source Hub> into <Destination Hub>.',
        prefillOnly: true,
      },
    ],
  },
  overview: {
    title: 'Hub Workspace AI Assistant',
    subtitle:
      'Inspect scoped hub status, update configuration/capacity, check bottlenecks, or preview consolidation',
    placeholder: 'e.g. Summarize this hub or update daily capacity to 4000',
    chips: [
      {
        label: 'Hub Operational Summary',
        prompt: 'Show the operational summary, inventory load, and pending handovers for this hub.',
      },
      {
        label: 'Update Capacity',
        prompt: 'Update daily capacity of this hub to ',
        prefillOnly: true,
      },
      {
        label: 'Toggle Hub Status',
        prompt: 'Deactivate or activate this hub.',
        prefillOnly: true,
      },
    ],
  },
  inventory: {
    title: 'In-Hub Inventory & Custody AI',
    subtitle:
      'Verify physical custody counts, surface parcels aged >48h, and reconcile inward vs expected inventory',
    placeholder: 'e.g. How many parcels are physically present or aged over 48h in this hub?',
    chips: [
      {
        label: 'Verified Physical Custody',
        prompt: 'How many parcels are physically verified in inventory at this hub?',
      },
      {
        label: 'Aged Inventory (>48h)',
        prompt: 'Show parcels aged over 48 hours in this hub.',
      },
      {
        label: 'Reconcile Unscanned AWBs',
        prompt: 'Find any AWBs expected at this hub that are missing physical scans.',
      },
    ],
  },
  handovers: {
    title: 'Inter-Hub Handover AI',
    subtitle:
      'Query incoming/outgoing handover queues, inspect discrepancies, and dispatch/accept transfers with confirmation',
    placeholder: 'e.g. Show pending incoming handovers or accept handover <HO-...>',
    chips: [
      {
        label: 'Pending Handovers',
        prompt: 'Show incoming and outgoing inter-hub handovers awaiting action for this hub.',
      },
      {
        label: 'Dispatch Draft Handover',
        prompt: 'Dispatch handover <HO-ID> with vehicle ',
        prefillOnly: true,
      },
      {
        label: 'Accept / Reject Handover',
        prompt: 'Accept handover <HO-ID> at destination hub.',
        prefillOnly: true,
      },
    ],
  },
  dispatch: {
    title: 'Dispatch Halls & Lanes AI',
    subtitle:
      'Manage dispatch halls, carrier-locked lanes, staged parcels, and confirm linehaul dispatches safely',
    placeholder: 'e.g. List dispatch halls and lanes, create a DHL lane, or confirm staged dispatch',
    chips: [
      {
        label: 'Halls & Lanes Status',
        prompt: 'List all dispatch halls and sorting lanes with staged counts for this hub.',
      },
      {
        label: 'Create Sorting Lane',
        prompt: 'Create dispatch lane <LANE-01> in hall <HALL-01> for carrier DHL.',
        prefillOnly: true,
      },
      {
        label: 'Confirm Lane Dispatch',
        prompt: 'Dispatch staged parcels from lane <LANE-01>.',
        prefillOnly: true,
      },
    ],
  },
  staff: {
    title: 'Hub Crew & Shifts AI',
    subtitle:
      'Inspect on-duty crew rosters, check shift coverage, and assign or transfer eligible hub staff safely',
    placeholder: 'e.g. Show on-duty sorting and dispatch staff in this hub or assign staff',
    chips: [
      {
        label: 'Crew & Shift Roster',
        prompt: 'Show all hub staff, roles, and on-duty shift status for this hub.',
      },
      {
        label: 'Assign Staff to Hub',
        prompt: 'Assign <staff email or name> to this hub.',
        prefillOnly: true,
      },
      {
        label: 'Transfer Crew Member',
        prompt: 'Transfer <staff email or name> from this hub to <Destination Hub>.',
        prefillOnly: true,
      },
    ],
  },
  reports: {
    title: 'Hub Reports AI Analyst',
    subtitle:
      'Query 7-day hub SLA/backlog performance, reconcile discrepancies, and inspect pending handovers',
    placeholder:
      'e.g. Generate 7-day hub performance report or compare pending handovers across hubs',
    chips: [
      {
        label: 'Network Performance (7d)',
        prompt: 'Show 7-day hub operational and performance summary.',
      },
      {
        label: 'Pending Handovers',
        prompt: 'Show incoming and outgoing inter-hub handovers awaiting acceptance.',
      },
    ],
  },
};

function makeSessionId(section: HubAISection): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `hub_${section}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `hub_${section}_${Date.now().toString(36)}`;
}

function makeTurnId(prefix: 'u' | 'a'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}`;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `hub_sec_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const ALLOWED_ROLES = new Set([
  'operations',
  'hub_manager',
  'sorting_staff',
  'dispatch_staff',
  'admin',
  'superadmin',
]);

export default function SectionHubAIAssistant({
  section,
  hubId,
  onActionCompleted,
}: {
  section: HubAISection;
  hubId?: number;
  onActionCompleted?: (res: HubAgentMessageOut) => void;
}) {
  const { user } = useAuth();
  const { hasFeature, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();

  const [expanded, setExpanded] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [overview, setOverview] = useState<HubAgentOverviewOut | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lockRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const roleAllowed = Boolean(user?.role && ALLOWED_ROLES.has(user.role));
  const aiEnabled = !flagsLoaded || flagsLoading ? true : hasFeature('ai_agent');
  const cfg = SECTION_CONFIG[section];

  const loadOverview = useCallback(async () => {
    if (!roleAllowed || !aiEnabled) return;
    try {
      const ov = await hubAgentApi.getOverview();
      setOverview(ov);
    } catch {
      // Non-fatal contextual telemetry
    }
  }, [roleAllowed, aiEnabled]);

  useEffect(() => {
    if (expanded) {
      void loadOverview();
    }
  }, [expanded, loadOverview]);

  useEffect(() => {
    if (expanded) {
      endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [turns, expanded]);

  if ((user && !roleAllowed) || (flagsLoaded && !flagsLoading && !aiEnabled)) {
    return null;
  }

  const sendMessage = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || lockRef.current) return;
    lockRef.current = true;
    setSending(true);
    setErrorMsg(null);
    if (!raw) setInput('');

    const sid = sessionId ?? makeSessionId(section);
    if (!sessionId) setSessionId(sid);
    setTurns((prev) => [...prev, { id: makeTurnId('u'), role: 'user', content: text }]);

    try {
      const res = await hubAgentApi.sendMessage({
        message: text,
        session_id: sid,
        ...(hubId !== undefined ? { hub_id: hubId } : {}),
      });
      setSessionId(res.session_id);
      setTurns((prev) => [
        ...prev,
        {
          id: makeTurnId('a'),
          role: 'assistant',
          content: res.reply,
          status: res.status,
          intent: res.intent,
          pendingConfirmation: res.pending_confirmation,
          confirmationToken: res.confirmation_token ?? null,
          idempotencyKey: res.confirmation_token ? makeIdempotencyKey() : undefined,
          missingFields: res.missing_fields ?? [],
          preview: res.preview ?? null,
          actionResult: res.action_result ?? null,
        },
      ]);
      if (res.status === 'action_taken') {
        void loadOverview();
        onActionCompleted?.(res);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Hub Management Agent.');
    } finally {
      setSending(false);
      lockRef.current = false;
    }
  };

  const confirmTurn = async (turn: ChatTurn) => {
    if (lockRef.current || !turn.confirmationToken) return;
    lockRef.current = true;
    setExecuting(true);
    setErrorMsg(null);
    try {
      const res = await hubAgentApi.confirmAction({
        confirmation_token: turn.confirmationToken,
        idempotency_key: turn.idempotencyKey ?? makeIdempotencyKey(),
      });
      const ok = res.status === 'action_taken';
      setTurns((prev) =>
        prev
          .map((t) =>
            t.id === turn.id
              ? {
                  ...t,
                  pendingConfirmation: false,
                  actionResult: ok ? (res.action_result ?? t.actionResult) : t.actionResult,
                  turnError: !ok ? res.reply : null,
                }
              : t,
          )
          .concat({
            id: makeTurnId('a'),
            role: 'assistant',
            content: res.reply,
            status: res.status,
            intent: res.intent,
          }),
      );
      if (ok) {
        void loadOverview();
        onActionCompleted?.(res);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Confirmation failed.';
      const isExpired = /expired|410/i.test(msg);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? { ...t, pendingConfirmation: isExpired ? false : t.pendingConfirmation, expired: isExpired, turnError: msg }
            : t,
        ),
      );
      setErrorMsg(msg);
    } finally {
      setExecuting(false);
      lockRef.current = false;
    }
  };

  return (
    <section
      data-testid={`section-hub-ai-${section}`}
      className="mt-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        data-testid="section-hub-ai-toggle"
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-surface-hover)]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-[var(--text-primary)]">{cfg.title}</h3>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{cfg.subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {overview && (
            <span className="hidden sm:inline-block rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
              {overview.active_hubs}/{overview.total_hubs} hubs · {overview.total_pending_handovers} handovers
            </span>
          )}
          {expanded ? <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" /> : <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />}
        </div>
      </button>

      {expanded && (
        <div className="border-t border-[var(--border-subtle)] p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] mr-1">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Prompts:
            </span>
            {cfg.chips.map((c) => (
              <button
                key={c.label}
                type="button"
                disabled={sending || executing}
                onClick={() => (c.prefillOnly ? setInput(c.prompt) : void sendMessage(c.prompt))}
                className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
              >
                {c.label}
              </button>
            ))}
          </div>

          {turns.length > 0 && (
            <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {turns.map((turn) => (
                <div key={turn.id} className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`w-full max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs ${
                      turn.role === 'user'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{turn.content}</p>
                    {(turn.preview || turn.actionResult || turn.pendingConfirmation) && (
                      <HubAgentPreviewCard
                        intent={turn.intent}
                        preview={turn.preview}
                        actionResult={turn.actionResult}
                        pendingConfirmation={turn.pendingConfirmation}
                        executing={executing}
                        expired={turn.expired}
                        cancelled={turn.cancelled}
                        error={turn.turnError}
                        onConfirm={() => void confirmTurn(turn)}
                        onCancel={() => void sendMessage('Cancel')}
                      />
                    )}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5"
          >
            <input
              type="text"
              value={input}
              disabled={sending || executing}
              onChange={(e) => setInput(e.target.value)}
              placeholder={cfg.placeholder}
              className="flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || executing || !input.trim()}
              aria-label="Send Hub AI prompt"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {sending || executing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowUp className="h-3.5 w-3.5" />}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
