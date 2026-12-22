'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Building2,
  Loader2,
  Lock,
  PanelRight,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagsContext';
import {
  confirmHubAgentAction,
  getHubAgentCapabilities,
  getHubAgentContext,
  getHubAgentOverview,
  sendHubAgentMessage,
  type HubAgentActionResult,
  type HubAgentCapabilitiesOut,
  type HubAgentContextOut,
  type HubAgentMessageOut,
  type HubAgentOverviewOut,
  type HubAgentPreview,
} from '@/lib/hubAgentApi';
import HubAgentPreviewCard from './HubAgentPreviewCard';
import HubContextDrawer from './HubContextDrawer';

export type HubAgentUiState =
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

export interface HubWorkspaceTurn {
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
  preview?: HubAgentPreview | null;
  actionResult?: HubAgentActionResult | null;
  expired?: boolean;
  cancelled?: boolean;
  turnError?: string | null;
}

const ALLOWED_HUB_ROLES = new Set([
  'operations',
  'hub_manager',
  'sorting_staff',
  'dispatch_staff',
  'admin',
  'superadmin',
]);

interface QuickActionDef {
  id: string;
  label: string;
  prompt: string;
  prefillOnly?: boolean;
}

const QUICK_ACTIONS: QuickActionDef[] = [
  {
    id: 'list_hubs',
    label: 'List Hubs',
    prompt: 'List all active and inactive hubs with inventory and handover counts.',
  },
  {
    id: 'create_hub',
    label: 'Create New Hub',
    prompt: 'Create a new spoke hub in <city> named "<Hub Name>" with code <CODE>, daily capacity 2000.',
    prefillOnly: true,
  },
  {
    id: 'merge_hub',
    label: 'Merge Hubs',
    prompt: 'Merge <Source Hub> into <Destination Hub>.',
    prefillOnly: true,
  },
  {
    id: 'incoming_handovers',
    label: 'Incoming Handovers',
    prompt: 'Show incoming inter-hub handovers awaiting acceptance.',
  },
  {
    id: 'aging_inventory',
    label: 'Aged Inventory (>48h)',
    prompt: 'Show parcels physically in hub inventory aged over 48 hours.',
  },
  {
    id: 'hub_report',
    label: 'Hub Performance',
    prompt: 'Generate 7-day hub operational and performance summary.',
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
  return `hub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const STATE_BADGE: Record<HubAgentUiState, { label: string; cls: string }> = {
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

export default function HubAgentWorkspace({ initialHubId = null }: { initialHubId?: number | null }) {
  const { user } = useAuth();
  const { hasFeature, loading: flagsLoading, loaded: flagsLoaded } = useFeatureFlags();

  const [uiState, setUiState] = useState<HubAgentUiState>('idle');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [selectedHubId, setSelectedHubId] = useState<number | null>(initialHubId);
  const [turns, setTurns] = useState<HubWorkspaceTurn[]>([]);
  const [input, setInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<string | null>(null);

  const [overview, setOverview] = useState<HubAgentOverviewOut | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [capabilities, setCapabilities] = useState<HubAgentCapabilitiesOut | null>(null);
  const [hubContext, setHubContext] = useState<HubAgentContextOut | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [showMobileDrawer, setShowMobileDrawer] = useState(false);

  const submittingRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const roleAllowed = Boolean(user?.role && ALLOWED_HUB_ROLES.has(user.role));
  const aiEnabled = flagsLoading || !flagsLoaded || hasFeature('ai_agent');

  const refreshOverview = useCallback(async () => {
    if (!roleAllowed || !aiEnabled) return;
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const data = await getHubAgentOverview();
      setOverview(data);
    } catch (err: unknown) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to fetch hub overview.');
    } finally {
      setOverviewLoading(false);
    }
  }, [roleAllowed, aiEnabled]);

  useEffect(() => {
    if (!roleAllowed || !aiEnabled) return;
    let active = true;
    getHubAgentOverview()
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setOverviewError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setOverviewError(err instanceof Error ? err.message : 'Unable to fetch hub overview.');
      })
      .finally(() => {
        if (active) setOverviewLoading(false);
      });

    getHubAgentCapabilities()
      .then((caps) => {
        if (active) setCapabilities(caps);
      })
      .catch(() => {
        // Optional capabilities fetch
      });

    return () => {
      active = false;
    };
  }, [roleAllowed, aiEnabled]);

  useEffect(() => {
    if (!roleAllowed || !aiEnabled || selectedHubId === null) {
      setHubContext(null);
      return;
    }
    let active = true;
    setContextLoading(true);
    getHubAgentContext(selectedHubId)
      .then((ctx) => {
        if (active) setHubContext(ctx);
      })
      .catch(() => {
        if (active) setHubContext(null);
      })
      .finally(() => {
        if (active) setContextLoading(false);
      });
    return () => {
      active = false;
    };
  }, [roleAllowed, aiEnabled, selectedHubId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [turns, uiState]);

  const applyResponseToState = useCallback(
    (res: HubAgentMessageOut) => {
      const newTurn: HubWorkspaceTurn = {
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
    [refreshOverview],
  );

  const handleSendMessage = async (rawMessage?: string) => {
    const text = (rawMessage ?? input).trim();
    if (!text || submittingRef.current) return;

    submittingRef.current = true;
    setErrorMsg(null);
    setLastFailedMessage(null);
    if (!rawMessage) setInput('');

    const sid = sessionId ?? createSessionId('hub_ws');
    if (!sessionId) setSessionId(sid);

    setTurns((prev) => [...prev, { id: createTurnId('u'), role: 'user', content: text }]);
    setUiState('sending');

    try {
      const res = await sendHubAgentMessage({
        message: text,
        session_id: sid,
        ...(selectedHubId !== null ? { hub_id: selectedHubId } : {}),
      });
      setSessionId(res.session_id);
      applyResponseToState(res);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to send message to Hub Management Agent.';
      setErrorMsg(msg);
      setLastFailedMessage(text);
      setUiState('failed');
    } finally {
      submittingRef.current = false;
    }
  };

  const handleConfirmTurn = async (turn: HubWorkspaceTurn) => {
    if (submittingRef.current) return;

    if (!turn.confirmationToken) {
      await handleSendMessage('Yes, confirm');
      return;
    }

    submittingRef.current = true;
    setErrorMsg(null);
    setUiState('executing');

    try {
      const res = await confirmHubAgentAction({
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
          }),
      );

      if (ok) {
        setUiState('successful');
        void refreshOverview();
      } else {
        setUiState('failed');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hub confirmation failed.';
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

  const handleCancelTurn = async (turn: HubWorkspaceTurn) => {
    if (submittingRef.current) return;
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turn.id ? { ...t, pendingConfirmation: false, cancelled: true } : t,
      ),
    );
    await handleSendMessage('Cancel');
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
        data-testid="hub-agent-forbidden"
        className="mx-auto my-8 max-w-xl rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm"
      >
        <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-rose-600 dark:text-rose-400" />
        <h1 className="text-base font-bold text-[var(--text-primary)]">
          Access Restricted — Hub Operations Roles Only
        </h1>
        <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
          Your account role (<code>{user.role}</code>) is not authorized for the Hub Management Agent.
        </p>
      </div>
    );
  }

  if (flagsLoaded && !flagsLoading && !aiEnabled) {
    return (
      <div
        data-testid="hub-agent-feature-disabled"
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
          to activate the Hub Management Agent.
        </p>
      </div>
    );
  }

  const busy = uiState === 'sending' || uiState === 'executing';
  const badge = STATE_BADGE[uiState];
  const selectedHubObj = overview?.hubs.find((h) => h.id === selectedHubId) ?? null;

  return (
    <div
      data-testid="hub-agent-workspace"
      className="flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col gap-4 px-4 py-4 sm:px-6 overflow-x-hidden"
    >
      {/* Top Bar */}
      <header className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 shadow-xs">
        <div className="flex min-w-0 max-w-full items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 dark:text-emerald-400">
            <Building2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-bold text-[var(--text-primary)] sm:text-base">
                Hub Management Agent
              </h1>
              <span
                data-testid="hub-agent-state-badge"
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badge.cls}`}
              >
                {badge.label}
              </span>
              {selectedHubObj && (
                <span
                  data-testid="hub-agent-scope-pill"
                  className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  Scope: {selectedHubObj.name}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-secondary)] sm:truncate">
              Hub setup &amp; merging, inter-hub handovers, verified physical custody, dispatch lanes &amp; crew management
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {capabilities && (
            <span className="hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] md:inline-block">
              Role: <strong className="text-[var(--text-primary)]">{capabilities.role}</strong>
            </span>
          )}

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
            <span>{showMobileDrawer ? 'Hide Context' : 'Hub Context'}</span>
          </button>
        </div>
      </header>

      {/* Split Workspace Grid */}
      <div className="grid min-h-0 min-w-0 w-full flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* Left/Main Conversational Workspace */}
        <section
          aria-label="Hub Management Conversation"
          className="flex min-h-[520px] min-w-0 flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs"
        >
          {/* Quick Actions Bar */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] px-4 py-2.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Quick Workflows:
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
                  Ready for Hub Management Operations
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Ask in natural language or select a workflow above to create/merge hubs, manage incoming/outgoing handovers, audit physical parcel custody, stage dispatch lanes, or assign hub crew — all protected by preview &amp; explicit confirmation gates.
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
                    <div className="mt-2 flex flex-wrap gap-1.5" data-testid="hub-missing-fields-list">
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

                  {(turn.preview || turn.actionResult || turn.pendingConfirmation) && (
                    <HubAgentPreviewCard
                      intent={turn.intent}
                      preview={turn.preview}
                      actionResult={turn.actionResult}
                      pendingConfirmation={turn.pendingConfirmation}
                      executing={uiState === 'executing'}
                      expired={turn.expired}
                      cancelled={turn.cancelled}
                      error={turn.turnError}
                      onConfirm={() => void handleConfirmTurn(turn)}
                      onCancel={() => void handleCancelTurn(turn)}
                    />
                  )}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                  <span>{uiState === 'executing' ? 'Committing confirmed hub operation…' : 'Analyzing hub command…'}</span>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Error & Retry Bar */}
          {errorMsg && (
            <div className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {lastFailedMessage && (
                <button
                  type="button"
                  onClick={() => void handleSendMessage(lastFailedMessage)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2 py-1 text-[11px] font-semibold hover:bg-rose-500/15"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {/* Prompt Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMessage();
            }}
            className="border-t border-[var(--border-subtle)] p-3"
          >
            <div className="flex items-end gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 focus-within:border-emerald-500/60">
              <textarea
                rows={2}
                value={input}
                disabled={busy}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                placeholder="Ask to create/merge hubs, check incoming handovers, reconcile physical inventory, configure dispatch lanes, or run hub reports…"
                aria-label="Hub Management Agent message input"
                className="min-h-[40px] flex-1 resize-none bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                aria-label="Send message"
                data-testid="hub-agent-send-btn"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-[10px] text-[var(--text-secondary)]">
              Enter to send · Shift + Enter for new line · Mutating hub operations require explicit confirmation.
            </p>
          </form>
        </section>

        {/* Right Telemetry Context Drawer */}
        <div className={`${showMobileDrawer ? 'block' : 'hidden'} lg:block`}>
          <HubContextDrawer
            overview={overview}
            selectedHubId={selectedHubId}
            hubContext={hubContext}
            loading={overviewLoading}
            contextLoading={contextLoading}
            error={overviewError}
            onSelectHub={setSelectedHubId}
            onRefresh={() => void refreshOverview()}
          />
        </div>
      </div>
    </div>
  );
}
