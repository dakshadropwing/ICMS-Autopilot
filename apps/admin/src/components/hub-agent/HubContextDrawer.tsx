'use client';

import React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Building2,
  Clock,
  Layers,
  Package,
  RefreshCw,
  Users,
} from 'lucide-react';
import type { HubAgentContextOut, HubAgentOverviewOut } from '@/lib/hubAgentApi';

export interface HubContextDrawerProps {
  overview: HubAgentOverviewOut | null;
  selectedHubId: number | null;
  hubContext: HubAgentContextOut | null;
  loading: boolean;
  contextLoading?: boolean;
  error: string | null;
  onSelectHub: (hubId: number | null) => void;
  onRefresh: () => void;
}

export default function HubContextDrawer({
  overview,
  selectedHubId,
  hubContext,
  loading,
  contextLoading,
  error,
  onSelectHub,
  onRefresh,
}: HubContextDrawerProps) {
  return (
    <aside
      aria-label="Hub Telemetry Context Drawer"
      data-testid="hub-context-drawer"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Live Hub Telemetry
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Authoritative network &amp; hub context
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh hub overview"
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Unable to load hub overview</p>
              <p className="mt-0.5 text-[11px]">{error}</p>
            </div>
          </div>
        </div>
      )}

      {loading && !overview ? (
        <div className="space-y-2.5 py-2" data-testid="hub-overview-loading">
          <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
          <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
          <div className="h-20 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
        </div>
      ) : overview ? (
        <div className="space-y-2.5">
          {/* Network Totals */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <Building2 className="h-3 w-3 text-emerald-500" />
                <span>Active Hubs</span>
              </div>
              <p
                data-testid="metric-active-hubs"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.active_hubs} / {overview.total_hubs}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <Package className="h-3 w-3 text-sky-500" />
                <span>In-Hub Parcels</span>
              </div>
              <p
                data-testid="metric-total-inventory"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.total_inventory}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <Clock className="h-3 w-3 text-amber-500" />
                <span>Aged &gt;48h</span>
              </div>
              <p
                data-testid="metric-over-48h"
                className="mt-1 text-base font-extrabold text-amber-600 dark:text-amber-400 tabular-nums"
              >
                {overview.total_over_48h}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <ArrowLeftRight className="h-3 w-3 text-indigo-500" />
                <span>Handovers</span>
              </div>
              <p
                data-testid="metric-pending-handovers"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.total_pending_handovers}
              </p>
            </div>
          </div>

          {/* Crew & Capacity Summary */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Users className="h-3.5 w-3.5 text-emerald-500" />
              On-Duty Crew
            </span>
            <span className="font-bold text-[var(--text-primary)] tabular-nums">
              {overview.total_on_duty_staff} / {overview.total_staff}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <Layers className="h-3.5 w-3.5 text-amber-500" />
              Open Exceptions
            </span>
            <span
              data-testid="metric-open-exceptions"
              className={`font-bold tabular-nums ${
                overview.total_open_exceptions > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-[var(--text-primary)]'
              }`}
            >
              {overview.total_open_exceptions}
            </span>
          </div>

          {/* Scoped Hub Selector */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="font-bold text-[var(--text-primary)]">Scope Prompt to Hub</span>
              {selectedHubId !== null && (
                <button
                  type="button"
                  onClick={() => onSelectHub(null)}
                  className="text-[10px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  All Hubs
                </button>
              )}
            </div>

            {overview.hubs.length === 0 ? (
              <p className="text-[11px] text-[var(--text-secondary)]">No hubs configured yet.</p>
            ) : (
              <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                {overview.hubs.map((h, idx) => {
                  const legacy = h as unknown as {
                    hub_id?: number;
                    hub_name?: string;
                    hub_code?: string | null;
                  };
                  const hubId = h.id ?? legacy.hub_id ?? idx;
                  const hubName = h.name || legacy.hub_name || `Hub #${hubId}`;
                  const hubCode = h.code ?? legacy.hub_code;
                  const active = selectedHubId === hubId;
                  return (
                    <button
                      key={hubId}
                      type="button"
                      data-testid={`hub-scope-item-${hubId}`}
                      onClick={() => onSelectHub(active ? null : hubId)}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] transition-colors ${
                        active
                          ? 'border border-emerald-500/40 bg-emerald-500/15 font-semibold text-emerald-800 dark:text-emerald-200'
                          : 'border border-transparent hover:bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="truncate">
                        {hubName} {hubCode ? `(${hubCode})` : ''}
                      </span>
                      <span className="ml-2 shrink-0 text-[10px] text-[var(--text-secondary)] tabular-nums">
                        {h.inventory_count ?? 0} inv
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Hub Live Snapshot */}
          {selectedHubId !== null && (
            <div
              data-testid="selected-hub-context-panel"
              className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-[11px]"
            >
              {contextLoading ? (
                <p className="text-[var(--text-secondary)]">Loading hub telemetry…</p>
              ) : hubContext ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-bold text-[var(--text-primary)]">
                    <span>
                      {hubContext.hub_name} {hubContext.hub_code ? `(${hubContext.hub_code})` : ''}
                    </span>
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] uppercase text-emerald-700 dark:text-emerald-300">
                      {hubContext.hub_type}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Status: <strong>{hubContext.is_active ? 'Active' : 'Inactive'}</strong>
                  </p>
                </div>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
            <Link
              href="/hubs"
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-center font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              Hub Management →
            </Link>
            <Link
              href="/hub-reports"
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-center font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              Hub Reports →
            </Link>
          </div>
        </div>
      ) : (
        <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
          No telemetry loaded yet.
        </p>
      )}
    </aside>
  );
}
