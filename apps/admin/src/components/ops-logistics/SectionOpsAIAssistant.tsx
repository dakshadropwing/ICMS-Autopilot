'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  opsLogisticsApi,
  type AgentMessageResponse,
  type BookingPreview,
  type ClosurePreview,
  type DayEndReport,
  type ExecutiveStatusPreview,
  type OperationalOverview,
  type OpsActionResult,
  type OpsLogisticsPreview,
} from '@/lib/opsLogisticsApi';
import BookingPreviewCard from './BookingPreviewCard';
import ExecutiveManagementPreviewCard from './ExecutiveManagementPreviewCard';
import DayEndReportCard from './DayEndReportCard';

export type OpsAISection = 'booking' | 'fleet' | 'day_end';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  intent?: string;
  pendingConfirmation?: boolean;
  confirmationToken?: string | null;
  confirmationExpiresAt?: string | null;
  idempotencyKey?: string;
  missingFields?: string[];
  preview?: OpsLogisticsPreview | null;
  actionResult?: OpsActionResult | null;
  expired?: boolean;
  cancelled?: boolean;
  turnError?: string | null;
}

const SECTION_CONFIG: Record<
  OpsAISection,
  {
    title: string;
    subtitle: string;
    placeholder: string;
    chips: Array<{ label: string; prompt: string; prefillOnly?: boolean }>;
  }
> = {
  booking: {
    title: 'Booking AI Assistant',
    subtitle: 'Resolve customer, check credit/cash eligibility, quote live carriers & confirm booking',
    placeholder:
      'e.g. Book 2.5kg parcel for ravi@example.com from 12 MG Road Chennai 600032 to John Smith New York 10118 USA on cash_on_pickup',
    chips: [
      {
        label: 'Staff Booking Template',
        prompt:
          'Create a booking for customer <email or phone>: sender <name, address, city, 6-digit PIN, phone>, receiver <name, address, city, ZIP, country, phone>, <weight>kg <description>, payment_mode cash_on_pickup.',
        prefillOnly: true,
      },
      {
        label: 'Lookup Customer',
        prompt: 'Resolve customer ',
        prefillOnly: true,
      },
    ],
  },
  fleet: {
    title: 'Fleet & Executive AI',
    subtitle: 'Query active/on-duty status by hub, check open pickups, and toggle executive status safely',
    placeholder:
      'e.g. List active pickup executives, or deactivate Suresh Rider and reassign open pickups',
    chips: [
      {
        label: 'List Active Executives',
        prompt: 'List all active pickup executives and their open pickup counts.',
      },
      {
        label: 'List Off-Duty / Inactive',
        prompt: 'List all inactive pickup executives and drivers.',
      },
      {
        label: 'Toggle Executive',
        prompt: 'Deactivate executive <name or ID>',
        prefillOnly: true,
      },
    ],
  },
  day_end: {
    title: 'Day-End AI Copilot',
    subtitle: 'Authoritative IST KPIs, unreconciled cash & NDR anomalies, health score & confirmed closure',
    placeholder:
      "e.g. Show today's IST day-end report, explain unreconciled cash, or close day-end",
    chips: [
      {
        label: "Today's IST Summary",
        prompt: "Show today's IST day-end report with historical closures.",
      },
      {
        label: 'Close Day-End Snapshot',
        prompt: "Close today's IST day-end report.",
      },
    ],
  },
};

function makeSessionId(section: OpsAISection): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ops_${section}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `ops_${section}_${Date.now().toString(36)}`;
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
  return `ops_confirm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function isBookingPreview(p?: OpsLogisticsPreview | null): p is BookingPreview {
  return Boolean(p && (p.type === 'ops_booking' || p.type === 'staff_booking'));
}

function isExecutivePreview(p?: OpsLogisticsPreview | null): p is ExecutiveStatusPreview {
  return Boolean(p && (p.type === 'toggle_executive' || p.type === 'executive_status'));
}

function isDayEndPreview(p?: OpsLogisticsPreview | null): p is DayEndReport | ClosurePreview {
  return Boolean(
    p &&
      (p.type === 'day_end_report' ||
        p.type === 'close_day_end' ||
        p.type === 'close_day_end_report'),
  );
}

export default function SectionOpsAIAssistant({
  section,
  contextDate,
  onActionCompleted,
}: {
  section: OpsAISection;
  contextDate?: string;
  onActionCompleted?: (res: AgentMessageResponse) => void;
}) {
  const { user } = useAuth();
  const { hasFeature, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();

  const [expanded, setExpanded] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [overview, setOverview] = useState<OperationalOverview | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const allowedRole =
    Boolean(user?.role) && ['superadmin', 'admin', 'operations', 'hub_manager'].includes(user?.role ?? '');
  const featureOn = !flagsLoaded || flagsLoading || hasFeature('ai_agent');

  const refreshOverview = useCallback(() => {
    if (!allowedRole || !featureOn) return;
    void opsLogisticsApi
      .getOverview()
      .then((data) => {
        if (data && typeof data === 'object' && 'tenant_id' in data) {
          setOverview(data);
        }
      })
      .catch(() => {
        // Optional telemetry badge; ignore gracefully.
      });
  }, [allowedRole, featureOn]);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  useEffect(() => {
    if (expanded) {
      endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [turns, sending, expanded]);

  if (!allowedRole || !featureOn) {
    return null;
  }

  const cfg = SECTION_CONFIG[section];

  const handleSend = async (rawText?: string) => {
    let text = (rawText ?? input).trim();
    if (!text || sending) return;

    if (
      section === 'day_end' &&
      contextDate &&
      !/\d{4}-\d{2}-\d{2}/.test(text) &&
      !/^(yes|confirm|cancel|no)\b/i.test(text)
    ) {
      text = `${text} (date: ${contextDate})`;
    }

    setExpanded(true);
    setErrorMsg(null);
    if (!rawText) setInput('');

    const sid = sessionId ?? makeSessionId(section);
    if (!sessionId) setSessionId(sid);

    setTurns((prev) => [
      ...prev,
      { id: makeTurnId('u'), role: 'user', content: rawText ?? text },
    ]);
    setSending(true);

    try {
      const res = await opsLogisticsApi.sendMessage({
        message: text,
        session_id: sid,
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
          confirmationExpiresAt: res.confirmation_expires_at ?? null,
          idempotencyKey: res.confirmation_token ? makeIdempotencyKey() : undefined,
          missingFields: res.missing_fields ?? [],
          preview: res.preview ?? null,
          actionResult: res.action_result ?? null,
        },
      ]);
      if (res.status === 'action_taken') {
        refreshOverview();
        onActionCompleted?.(res);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Operations & Logistics AI.';
      setErrorMsg(msg);
    } finally {
      setSending(false);
    }
  };

  const handleConfirmTurn = async (turn: ChatTurn) => {
    if (sending) return;
    if (!turn.confirmationToken) {
      await handleSend('Yes, confirm');
      return;
    }

    setErrorMsg(null);
    setTurns((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', content: 'Confirm & Execute' },
    ]);
    setSending(true);

    try {
      const res = await opsLogisticsApi.confirmAction({
        confirmation_token: turn.confirmationToken,
        idempotency_key: turn.idempotencyKey || makeIdempotencyKey(),
      });
      const ok = res.status === 'action_taken';
      setTurns((prev) =>
        prev
          .map((item) =>
            item.id === turn.id
              ? {
                  ...item,
                  pendingConfirmation: false,
                  actionResult: ok ? res.action_result ?? item.actionResult : item.actionResult,
                  turnError: !ok ? res.reply : null,
                }
              : item,
          )
          .concat({
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: res.reply,
            status: res.status,
            intent: res.intent,
            pendingConfirmation: false,
            actionResult: res.action_result ?? null,
          }),
      );
      if (ok) {
        refreshOverview();
        onActionCompleted?.(res);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Confirmation failed or token expired. Please re-preview.';
      const expired = /expired|410/i.test(msg);
      setTurns((prev) =>
        prev.map((item) =>
          item.id === turn.id
            ? {
                ...item,
                pendingConfirmation: expired ? false : item.pendingConfirmation,
                expired,
                turnError: msg,
              }
            : item,
        ),
      );
      setErrorMsg(msg);
    } finally {
      setSending(false);
    }
  };

  const handleCancelTurn = async (turn: ChatTurn) => {
    if (sending) return;
    setTurns((prev) =>
      prev.map((t) => (t.id === turn.id ? { ...t, pendingConfirmation: false, cancelled: true } : t)),
    );
    await handleSend('Cancel');
  };

  const overviewBadge = (() => {
    if (!overview) return null;
    if (section === 'booking') {
      return `${overview.unassigned_pickup_count} unassigned pickups`;
    }
    if (section === 'fleet') {
      return `${overview.active_executive_count} active · ${overview.on_duty_executive_count} on-duty · ${overview.inactive_executive_count} inactive`;
    }
    return `IST ${overview.day_end_date} · ${overview.day_end_is_closed ? 'Closed' : 'Open'} · Health ${overview.eod_health_score}%`;
  })();

  return (
    <section
      aria-label={cfg.title}
      data-testid={`section-ops-ai-${section}`}
      className="print:hidden rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] dark:bg-[#0D131F] shadow-sm transition-all"
    >
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-900 dark:text-white">
                {cfg.title}
              </h2>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                AI Copilot
              </span>
              {overviewBadge && (
                <span className="rounded-full border border-slate-200 bg-white/80 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                  {overviewBadge}
                </span>
              )}
            </div>
            <p className="truncate text-[11px] text-slate-600 dark:text-slate-400">{cfg.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {cfg.chips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                setExpanded(true);
                if (chip.prefillOnly) {
                  setInput(chip.prompt);
                } else {
                  void handleSend(chip.prompt);
                }
              }}
              className="rounded-lg border border-emerald-500/25 bg-white/80 px-2.5 py-1 text-[11px] font-medium text-emerald-800 hover:bg-emerald-50 dark:bg-white/[0.04] dark:text-emerald-200 dark:hover:bg-white/[0.08]"
            >
              {chip.label}
            </button>
          ))}
          <button
            type="button"
            data-testid="section-ops-ai-toggle"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.1]"
          >
            <span>{expanded ? 'Hide' : 'Open AI'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expanded Inline Panel */}
      {expanded && (
        <div className="border-t border-emerald-500/15 px-4 py-3 space-y-3">
          {turns.length > 0 && (
            <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
              {turns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[95%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-800 dark:border-white/10 dark:bg-[#111827] dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{turn.content}</p>
                    {turn.missingFields && turn.missingFields.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {turn.missingFields.map((field) => (
                          <span
                            key={field}
                            className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300"
                          >
                            Missing: {field}
                          </span>
                        ))}
                      </div>
                    )}
                    {isBookingPreview(turn.preview) && (
                      <BookingPreviewCard
                        preview={turn.preview}
                        pendingConfirmation={Boolean(turn.pendingConfirmation)}
                        confirmationToken={turn.confirmationToken}
                        executing={sending}
                        actionResult={turn.actionResult}
                        errorMessage={turn.turnError}
                        expired={turn.expired}
                        cancelled={turn.cancelled}
                        onConfirm={() => void handleConfirmTurn(turn)}
                        onCancel={() => void handleCancelTurn(turn)}
                      />
                    )}
                    {isExecutivePreview(turn.preview) && (
                      <ExecutiveManagementPreviewCard
                        preview={turn.preview}
                        pendingConfirmation={Boolean(turn.pendingConfirmation)}
                        confirmationToken={turn.confirmationToken}
                        executing={sending}
                        actionResult={turn.actionResult}
                        errorMessage={turn.turnError}
                        expired={turn.expired}
                        cancelled={turn.cancelled}
                        onConfirm={() => void handleConfirmTurn(turn)}
                        onCancel={() => void handleCancelTurn(turn)}
                        onResolveWithMessage={(msg) => void handleSend(msg)}
                      />
                    )}
                    {isDayEndPreview(turn.preview) && (
                      <DayEndReportCard
                        data={turn.preview}
                        pendingConfirmation={Boolean(turn.pendingConfirmation)}
                        confirmationToken={turn.confirmationToken}
                        executing={sending}
                        actionResult={turn.actionResult}
                        errorMessage={turn.turnError}
                        expired={turn.expired}
                        cancelled={turn.cancelled}
                        onRequestCloseEod={(dateStr) =>
                          void handleSend(`Close day-end report for ${dateStr}`)
                        }
                        onConfirmClose={() => void handleConfirmTurn(turn)}
                        onCancel={() => void handleCancelTurn(turn)}
                      />
                    )}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Running authoritative checks...
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-white/10 dark:bg-[#0B0F17]">
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={cfg.placeholder}
              className="min-h-[34px] max-h-24 flex-1 resize-none bg-transparent px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
            />
            <button
              type="button"
              disabled={sending || !input.trim()}
              onClick={() => void handleSend()}
              aria-label="Send to section AI"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
