'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  History,
  Lock,
  Loader2,
  PanelRight,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  confirmOpsLogisticsAction,
  getOpsLogisticsConversation,
  getOpsLogisticsHistory,
  getOpsLogisticsOverview,
  sendOpsLogisticsMessage,
  type AgentMessageResponse,
  type BookingPreview,
  type ClosurePreview,
  type DayEndReport,
  type ExecutiveStatusPreview,
  type OperationalOverview,
  type OpsActionResult,
  type OpsLogisticsConversationItem,
  type OpsLogisticsPreview,
} from '@/lib/opsLogisticsApi';
import BookingPreviewCard from './BookingPreviewCard';
import ExecutiveManagementPreviewCard from './ExecutiveManagementPreviewCard';
import DayEndReportCard from './DayEndReportCard';
import OperationsContextDrawer from './OperationsContextDrawer';

export type AgentUiState =
  | 'idle'
  | 'sending'
  | 'waiting_missing_info'
  | 'preview_available'
  | 'confirmation_pending'
  | 'executing'
  | 'successful'
  | 'failed'
  | 'cancelled'
  | 'expired_confirmation';

export interface WorkspaceTurn {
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

const ALLOWED_OPS_ROLES = new Set(['operations', 'hub_manager', 'admin', 'superadmin']);

interface QuickActionDef {
  id: string;
  label: string;
  prompt: string;
  prefillOnly?: boolean;
}

const QUICK_ACTIONS: QuickActionDef[] = [
  {
    id: 'auto_book',
    label: 'Auto-Book Shipment',
    prompt:
      'Book a <weight>kg <description> shipment for customer <name/email/phone> from <sender address, city, PIN, phone> to <receiver address, city, ZIP, country, phone>, payment_mode cash_on_pickup, auto-assign pickup.',
    prefillOnly: true,
  },
  {
    id: 'exec_status',
    label: 'Executive Status',
    prompt: 'List all active and inactive pickup executives with hub and open pickup counts.',
  },
  {
    id: 'day_end_report',
    label: 'Generate Day-End Report',
    prompt: "Show today's IST day-end report with anomalies and closure status.",
  },
  {
    id: 'close_eod',
    label: "Close Today's EOD",
    prompt: "Close today's IST day-end report.",
  },
  {
    id: 'unassigned_pickups',
    label: 'View Unassigned Pickups',
    prompt: 'Show unassigned open pickups and pending dispatch count.',
  },
];

function createTurnId(prefix: 'u' | 'a'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function createSessionId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}`;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ops_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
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

const STATE_BADGE: Record<AgentUiState, { label: string; cls: string }> = {
  idle: { label: 'Ready', cls: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300' },
  sending: { label: 'Sending…', cls: 'bg-sky-500/20 text-sky-700 dark:text-sky-300' },
  waiting_missing_info: { label: 'Needs Input', cls: 'bg-amber-500/20 text-amber-800 dark:text-amber-300' },
  preview_available: { label: 'Preview Ready', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  confirmation_pending: { label: 'Awaiting Confirmation', cls: 'bg-amber-500/20 text-amber-800 dark:text-amber-200' },
  executing: { label: 'Executing…', cls: 'bg-sky-500/20 text-sky-700 dark:text-sky-300' },
  successful: { label: 'Completed', cls: 'bg-emerald-600 text-white' },
  failed: { label: 'Failed', cls: 'bg-rose-500/20 text-rose-700 dark:text-rose-300' },
  cancelled: { label: 'Cancelled', cls: 'bg-slate-500/20 text-slate-700 dark:text-slate-300' },
  expired_confirmation: { label: 'Confirmation Expired', cls: 'bg-rose-500/20 text-rose-700 dark:text-rose-300' },
};

export default function OpsAgentWorkspace() {
  const { user } = useAuth();
  const { hasFeature, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();

  const [uiState, setUiState] = useState<AgentUiState>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<WorkspaceTurn[]>([]);
  const [input, setInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const [overview, setOverview] = useState<OperationalOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [historyList, setHistoryList] = useState<OpsLogisticsConversationItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);

  const submittingRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const roleAllowed = Boolean(user?.role && ALLOWED_OPS_ROLES.has(user.role));
  const aiEnabled = flagsLoading || !flagsLoaded || hasFeature('ai_agent');

  const refreshOverview = useCallback(async () => {
    if (!roleAllowed || !aiEnabled) return;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await getOpsLogisticsOverview();
      setOverview(data);
    } catch (err: unknown) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to fetch operational overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [roleAllowed, aiEnabled]);

  const refreshHistory = useCallback(async () => {
    if (!roleAllowed || !aiEnabled) return;
    try {
      const list = await getOpsLogisticsHistory(15);
      if (Array.isArray(list)) {
        setHistoryList(list);
      }
    } catch {
      // Optional conversation list
    }
  }, [roleAllowed, aiEnabled]);

  useEffect(() => {
    if (!roleAllowed || !aiEnabled) return;
    let active = true;
    getOpsLogisticsOverview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setOverviewError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setOverviewError(
          err instanceof Error ? err.message : 'Unable to fetch operational overview.',
        );
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });
    getOpsLogisticsHistory(15)
      .then((list) => {
        if (active && Array.isArray(list)) {
          setHistoryList(list);
        }
      })
      .catch(() => {
        // Optional conversation list
      });
    return () => {
      active = false;
    };
  }, [roleAllowed, aiEnabled]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [turns, uiState]);

  const applyResponseToState = useCallback(
    (res: AgentMessageResponse) => {
      const newTurn: WorkspaceTurn = {
        id: createTurnId('a'),
        role: 'assistant',
        content: res.reply,
        status: res.status,
        intent: res.intent,
        pendingConfirmation: res.pending_confirmation,
        confirmationToken: res.confirmation_token ?? null,
        confirmationExpiresAt: res.confirmation_expires_at ?? null,
        idempotencyKey: res.confirmation_token ? createIdempotencyKey() : undefined,
        missingFields: res.missing_fields ?? [],
        preview: res.preview ?? null,
        actionResult: res.action_result ?? null,
      };

      setTurns((prev) => [...prev, newTurn]);

      if (res.pending_confirmation) {
        setUiState('confirmation_pending');
      } else if (res.status === 'action_taken') {
        setUiState('successful');
        void refreshOverview();
        void refreshHistory();
      } else if (res.status === 'cancelled') {
        setUiState('cancelled');
      } else if (res.status === 'needs_more_info') {
        setUiState('waiting_missing_info');
      } else if (
        res.status === 'unavailable' ||
        res.status === 'invalid_input' ||
        res.status === 'forbidden'
      ) {
        setUiState('failed');
      } else if (res.preview) {
        setUiState('preview_available');
      } else {
        setUiState('idle');
      }
    },
    [refreshHistory, refreshOverview],
  );

  const handleSendMessage = async (rawMessage?: string) => {
    const text = (rawMessage ?? input).trim();
    if (!text || submittingRef.current) return;

    submittingRef.current = true;
    setErrorMsg(null);
    setLastFailedMessage(null);
    if (!rawMessage) setInput('');

    const sid = sessionId ?? createSessionId('ops_ws');
    if (!sessionId) setSessionId(sid);

    setTurns((prev) => [
      ...prev,
      { id: createTurnId('u'), role: 'user', content: text },
    ]);
    setUiState('sending');

    try {
      const res = await sendOpsLogisticsMessage({
        message: text,
        session_id: sid,
      });
      setSessionId(res.session_id);
      applyResponseToState(res);
      void refreshHistory();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send message to Ops & Logistics Agent.';
      setErrorMsg(msg);
      setLastFailedMessage(text);
      setUiState('failed');
    } finally {
      submittingRef.current = false;
    }
  };

  const handleConfirmTurn = async (turn: WorkspaceTurn) => {
    if (submittingRef.current) return;

    if (!turn.confirmationToken) {
      await handleSendMessage('Yes, confirm');
      return;
    }

    submittingRef.current = true;
    setErrorMsg(null);
    setUiState('executing');

    try {
      const res = await confirmOpsLogisticsAction({
        confirmation_token: turn.confirmationToken,
        idempotency_key: turn.idempotencyKey ?? createIdempotencyKey(),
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
            id: createTurnId('a'),
            role: 'assistant',
            content: res.reply,
            status: res.status,
            intent: res.intent,
            pendingConfirmation: false,
            actionResult: res.action_result ?? null,
          }),
      );

      if (ok) {
        setUiState('successful');
        void refreshOverview();
        void refreshHistory();
      } else {
        setUiState('failed');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Confirmation failed.';
      const isExpired = /expired|410/i.test(msg);
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turn.id
            ? {
                ...t,
                pendingConfirmation: isExpired ? false : t.pendingConfirmation,
                expired: isExpired,
                turnError: msg,
              }
            : t,
        ),
      );
      setErrorMsg(msg);
      setUiState(isExpired ? 'expired_confirmation' : 'failed');
    } finally {
      submittingRef.current = false;
    }
  };

  const handleCancelTurn = async (turn: WorkspaceTurn) => {
    if (submittingRef.current) return;
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turn.id ? { ...t, pendingConfirmation: false, cancelled: true } : t,
      ),
    );
    await handleSendMessage('Cancel');
  };

  const handleSelectConversation = async (sid: string) => {
    try {
      const detail = await getOpsLogisticsConversation(sid);
      setSessionId(detail.session_id);
      setTurns(
        detail.messages.map((m, idx) => ({
          id: `hist_${sid}_${idx}`,
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content,
        })),
      );
      setShowHistory(false);
      setErrorMsg(null);
      setUiState(detail.pending_confirmation ? 'confirmation_pending' : 'idle');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load conversation.');
    }
  };

  const handleNewSession = () => {
    setSessionId(null);
    setTurns([]);
    setErrorMsg(null);
    setLastFailedMessage(null);
    setUiState('idle');
  };

  if (user && !roleAllowed) {
    return (
      <div
        data-testid="ops-agent-forbidden"
        className="mx-auto my-8 max-w-xl rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm"
      >
        <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-rose-600 dark:text-rose-400" />
        <h1 className="text-base font-bold text-[var(--text-primary)]">
          Access Restricted — Operations &amp; Logistics Roles Only
        </h1>
        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
          Your account role (<code>{user.role}</code>) is not authorized for the Ops &amp; Logistics Agent workspace.
        </p>
      </div>
    );
  }

  if (flagsLoaded && !flagsLoading && !aiEnabled) {
    return (
      <div
        data-testid="ops-agent-feature-disabled"
        className="mx-auto my-8 max-w-xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-center text-sm"
      >
        <Lock className="mx-auto mb-3 h-8 w-8 text-amber-600 dark:text-amber-400" />
        <h1 className="text-base font-bold text-[var(--text-primary)]">
          AI Agent Module Disabled
        </h1>
        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
          Enable the <strong>ICMS AUTOPILOT AI Suite (ai_agent)</strong> plugin in{' '}
          <Link href="/plugins" className="font-semibold underline">
            Plugins &amp; Add-ons
          </Link>{' '}
          to activate the Ops &amp; Logistics Agent.
        </p>
      </div>
    );
  }

  const busy = uiState === 'sending' || uiState === 'executing';

  const badge = STATE_BADGE[uiState];

  return (
    <div
      data-testid="ops-agent-workspace"
      className="flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col gap-4 px-4 py-4 sm:px-6 overflow-x-hidden"
    >
      {/* Top Bar */}
      <header className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
        <div className="flex min-w-0 max-w-full items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Bot className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
                Ops &amp; Logistics Agent
              </h1>
              <span
                data-testid="agent-state-badge"
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge.cls}`}
              >
                {badge.label}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] sm:truncate">
              Staff-assisted booking, executive roster controls &amp; IST day-end reporting with human confirmation
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <History className="h-3.5 w-3.5" />
            <span>History ({historyList.length})</span>
          </button>

          <button
            type="button"
            onClick={handleNewSession}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Session</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMobileDrawer((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] lg:hidden"
          >
            <PanelRight className="h-3.5 w-3.5" />
            <span>{showMobileDrawer ? 'Hide Context' : 'Ops Context'}</span>
          </button>
        </div>
      </header>

      {/* Collapsible Conversation History Strip */}
      {showHistory && (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
            <span>Recent Ops &amp; Logistics Sessions</span>
            <button
              type="button"
              onClick={() => void refreshHistory()}
              className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Reload</span>
            </button>
          </div>
          {historyList.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">No saved sessions yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {historyList.map((item) => (
                <button
                  key={item.session_id}
                  type="button"
                  onClick={() => void handleSelectConversation(item.session_id)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5 text-left text-xs hover:border-emerald-500/40"
                >
                  <p className="truncate font-semibold text-[var(--text-primary)]">{item.title}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                    {item.message_count} messages · {item.last_intent || 'ops_logistics'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Split Workspace Grid */}
      <div className="grid min-h-0 min-w-0 w-full flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left/Main Conversational Workspace */}
        <section
          aria-label="Operations & Logistics Conversation"
          className="flex min-h-[520px] min-w-0 flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs"
        >
          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] px-4 py-2.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Quick Actions:
            </span>
            {QUICK_ACTIONS.map((qa) => (
              <button
                key={qa.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (qa.prefillOnly) {
                    setInput(qa.prompt);
                  } else {
                    void handleSendMessage(qa.prompt);
                  }
                }}
                className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/15 disabled:opacity-50 dark:text-emerald-300"
              >
                {qa.label}
              </button>
            ))}
          </div>

          {/* Scrollable Message Stream */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {turns.length === 0 && (
              <div className="mx-auto my-8 max-w-lg rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
                <Bot className="mx-auto mb-2.5 h-8 w-8 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-bold text-[var(--text-primary)]">
                  Ready for Operations &amp; Logistics Workflows
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Ask in natural language or pick a quick action above to create a staff booking, inspect or toggle pickup executives, or run/close today&apos;s IST day-end report.
                </p>
              </div>
            )}

            {turns.map((turn) => (
              <div
                key={turn.id}
                className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`w-full max-w-[95%] sm:max-w-[88%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    turn.role === 'user'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{turn.content}</p>

                  {turn.missingFields && turn.missingFields.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5" data-testid="missing-fields-list">
                      {turn.missingFields.map((field) => (
                        <span
                          key={field}
                          className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-800 dark:text-amber-300"
                        >
                          Required: {field}
                        </span>
                      ))}
                    </div>
                  )}

                  {isBookingPreview(turn.preview) && (
                    <BookingPreviewCard
                      preview={turn.preview}
                      pendingConfirmation={Boolean(turn.pendingConfirmation)}
                      confirmationToken={turn.confirmationToken}
                      executing={uiState === 'executing'}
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
                      executing={uiState === 'executing'}
                      actionResult={turn.actionResult}
                      errorMessage={turn.turnError}
                      expired={turn.expired}
                      cancelled={turn.cancelled}
                      onConfirm={() => void handleConfirmTurn(turn)}
                      onCancel={() => void handleCancelTurn(turn)}
                      onResolveWithMessage={(msg) => void handleSendMessage(msg)}
                    />
                  )}

                  {isDayEndPreview(turn.preview) && (
                    <DayEndReportCard
                      data={turn.preview}
                      pendingConfirmation={Boolean(turn.pendingConfirmation)}
                      confirmationToken={turn.confirmationToken}
                      executing={uiState === 'executing'}
                      actionResult={turn.actionResult}
                      errorMessage={turn.turnError}
                      expired={turn.expired}
                      cancelled={turn.cancelled}
                      onRequestCloseEod={(dateStr) =>
                        void handleSendMessage(`Close day-end report for ${dateStr}`)
                      }
                      onConfirmClose={() => void handleConfirmTurn(turn)}
                      onCancel={() => void handleCancelTurn(turn)}
                    />
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div
                data-testid="agent-loading-indicator"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-secondary)]"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                <span>
                  {uiState === 'executing'
                    ? 'Executing verified operation…'
                    : 'Validating with authoritative logistics tools…'}
                </span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Error & Retry Bar */}
          {errorMsg && (
            <div
              role="alert"
              className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {lastFailedMessage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSendMessage(lastFailedMessage)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-white disabled:opacity-50 dark:bg-black/30 dark:text-rose-200"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-[var(--border-subtle)] p-3">
            <div className="flex items-end gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                aria-label="Operations & Logistics Agent prompt"
                placeholder="Ask to book a shipment for a customer, manage pickup executives, or run/close today's IST day-end report…"
                className="max-h-32 min-h-[42px] flex-1 resize-none bg-transparent px-2 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              <button
                type="button"
                disabled={busy || !input.trim()}
                onClick={() => void handleSendMessage()}
                aria-label="Send message"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Right Workspace: Operations Context Drawer */}
        <div className={`${showMobileDrawer ? 'block' : 'hidden'} lg:block`}>
          <OperationsContextDrawer
            overview={overview}
            loading={overviewLoading}
            error={overviewError}
            onRefresh={() => void refreshOverview()}
          />
        </div>
      </div>
    </div>
  );
}
