'use client';

import React from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Package,
  RefreshCw,
  Truck,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { OperationalOverview } from '@/lib/opsLogisticsApi';

export interface OperationsContextDrawerProps {
  overview: OperationalOverview | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export default function OperationsContextDrawer({
  overview,
  loading,
  error,
  onRefresh,
}: OperationsContextDrawerProps) {
  return (
    <aside
      aria-label="Operations Context Drawer"
      data-testid="operations-context-drawer"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Live Operations Context
            </h2>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Authoritative tenant metrics
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh operational overview"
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
              <p className="font-semibold">Unable to load live overview</p>
              <p className="mt-0.5 text-[11px]">{error}</p>
            </div>
          </div>
        </div>
      )}

      {loading && !overview ? (
        <div className="space-y-2.5 py-2" data-testid="overview-loading">
          <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
          <div className="h-14 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
          <div className="h-16 animate-pulse rounded-xl bg-[var(--bg-surface-hover)]" />
        </div>
      ) : overview ? (
        <div className="space-y-2.5">
          {/* Unassigned Pickups */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
            <div className="flex items-center gap-2.5">
              <Package className="h-4 w-4 text-amber-500" />
              <div>
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Unassigned Pickups
                </p>
                <p
                  data-testid="metric-unassigned-pickups"
                  className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums"
                >
                  {overview.unassigned_pickup_count}
                </p>
              </div>
            </div>
            <Link
              href="/shipments"
              className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Shipments →
            </Link>
          </div>

          {/* Executive Roster Grid */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <UserCheck className="h-3 w-3 text-emerald-500" />
                <span>Active</span>
              </div>
              <p
                data-testid="metric-active-executives"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.active_executive_count}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <Truck className="h-3 w-3 text-sky-500" />
                <span>On-Duty</span>
              </div>
              <p
                data-testid="metric-onduty-executives"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.on_duty_executive_count}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2.5">
              <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--text-secondary)]">
                <UserX className="h-3 w-3 text-slate-400" />
                <span>Inactive</span>
              </div>
              <p
                data-testid="metric-inactive-executives"
                className="mt-1 text-base font-extrabold text-[var(--text-primary)] tabular-nums"
              >
                {overview.inactive_executive_count}
              </p>
            </div>
          </div>

          {/* EOD Health & Closure Status */}
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                <span>IST Day-End ({overview.day_end_date})</span>
              </div>
              <span
                data-testid="metric-eod-status"
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  overview.day_end_is_closed
                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                {overview.day_end_is_closed ? (
                  <>
                    <Lock className="h-2.5 w-2.5" />
                    <span>Closed</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span>Open</span>
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">EOD Health Score</span>
              <span
                data-testid="metric-eod-health"
                className="font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums"
              >
                {overview.eod_health_score}%
              </span>
            </div>

            {overview.eod_flags_count > 0 && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                {overview.eod_flags_count} open reconciliation warning(s)
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
            <Link
              href="/pickup-executives"
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-center font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              Fleet Roster →
            </Link>
            <Link
              href="/reports/day-end"
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-center font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
            >
              Day-End Page →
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
