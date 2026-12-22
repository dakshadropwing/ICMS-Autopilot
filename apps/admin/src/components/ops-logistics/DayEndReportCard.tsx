'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { ClosurePreview, DayEndReport, OpsActionResult } from '@/lib/opsLogisticsApi';

function inr(v?: number | null): string {
  return `₹${Number(v ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export interface DayEndReportCardProps {
  data: DayEndReport | ClosurePreview;
  pendingConfirmation?: boolean;
  confirmationToken?: string | null;
  executing?: boolean;
  actionResult?: OpsActionResult | null;
  errorMessage?: string | null;
  expired?: boolean;
  cancelled?: boolean;
  onRequestCloseEod?: (date: string) => void;
  onConfirmClose?: () => void;
  onCancel?: () => void;
}

export default function DayEndReportCard({
  data,
  pendingConfirmation = false,
  confirmationToken,
  executing = false,
  actionResult,
  errorMessage,
  expired = false,
  cancelled = false,
  onRequestCloseEod,
  onConfirmClose,
  onCancel,
}: DayEndReportCardProps) {
  const report = data.report;
  const dateLabel = data.type === 'close_day_end' || data.type === 'close_day_end_report' ? data.date : report.date;
  const isClosurePreview =
    data.type === 'close_day_end' || data.type === 'close_day_end_report';
  const flags = Array.isArray(data.flags) ? data.flags : [];
  const blockers = Array.isArray(data.blockers) ? data.blockers : [];
  const closedSuccess = Boolean(actionResult?.is_closed && actionResult?.date);
  const isClosed = closedSuccess || Boolean(report.is_closed);

  return (
    <div
      data-testid="day-end-report-card"
      className="mt-3 rounded-2xl border border-slate-200 bg-white/95 p-4 text-xs shadow-xs dark:border-white/10 dark:bg-[#101826]"
    >
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
          <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>
            {isClosurePreview
              ? `IST Day-End Closure Preview — ${dateLabel}`
              : `IST Day-End Report — ${dateLabel}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
            Health {data.health_score}%
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
              isClosed
                ? 'bg-emerald-600 text-white'
                : isClosurePreview && confirmationToken && !expired && !cancelled
                  ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
                  : 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-200'
            }`}
          >
            {isClosed ? (
              <>
                <Lock className="h-3 w-3" />
                <span>Closed</span>
              </>
            ) : expired ? (
              'Expired'
            ) : cancelled ? (
              'Cancelled'
            ) : (
              'Open'
            )}
          </span>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Bookings</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {report.total_bookings}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Revenue</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.total_revenue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Net Revenue</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.net_revenue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">GST</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.gst_collected)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Carrier Cost</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.carrier_costs)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Gross Margin</p>
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {report.gross_margin_percentage}% ({inr(report.gross_profit)})
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Cash Collected</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.cash_collected)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Unreconciled Cash</p>
          <p
            className={`text-sm font-bold tabular-nums ${
              report.cash_unreconciled > 0
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {inr(report.cash_unreconciled)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Pending Pickups</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {report.pending}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">NDRs</p>
          <p
            className={`text-sm font-bold tabular-nums ${
              report.ndr > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'
            }`}
          >
            {report.ndr}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Pending Receivables</p>
          <p className="text-sm font-bold text-slate-900 dark:text-white tabular-nums">
            {inr(report.pending_amount)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Health Score</p>
          <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
            {data.health_score}%
          </p>
        </div>
      </div>

      {/* Warnings, Closure Blockers & Reconciliation Anomalies */}
      {(flags.length > 0 || blockers.length > 0) && (
        <div
          data-testid="day-end-blockers"
          className="mt-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-amber-950 dark:text-amber-100"
        >
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Warnings, Reconciliation Anomalies &amp; Closure Blockers</span>
          </div>
          <ul className="list-disc space-y-1 pl-4 text-[11px]">
            {blockers.length > 0
              ? blockers.map((b) => (
                  <li key={b.code}>
                    <span className="font-mono uppercase text-[10px]">[{b.code}]</span> {b.message}
                  </li>
                ))
              : flags.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </div>
      )}

      {errorMessage && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Closed Receipt */}
      {closedSuccess && actionResult && (
        <div
          data-testid="eod-closure-receipt"
          className="mt-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 p-3 text-emerald-900 dark:text-emerald-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              EOD Closure Recorded (IST {actionResult.date})
            </span>
            <Link
              href="/reports/day-end"
              className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
            >
              Open Day-End Report
            </Link>
          </div>
          <p className="mt-1 text-[11px]">
            Timestamp: <strong className="font-mono">{actionResult.closed_at || 'Recorded'}</strong>
            {actionResult.closed_by ? ` · By: ${actionResult.closed_by}` : ''}
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!isClosurePreview && !isClosed && onRequestCloseEod && (
          <button
            type="button"
            disabled={executing}
            onClick={() => onRequestCloseEod(dateLabel)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Close EOD</span>
          </button>
        )}

        {pendingConfirmation && !closedSuccess && !expired && !cancelled && onConfirmClose && onCancel && (
          <>
            <button
              type="button"
              disabled={executing}
              onClick={onConfirmClose}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {executing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>{executing ? 'Closing...' : 'Confirm EOD Closure'}</span>
            </button>
            <button
              type="button"
              disabled={executing}
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Cancel</span>
            </button>
          </>
        )}

        <Link
          href="/reports/day-end"
          className="ml-auto text-[11px] font-medium text-slate-500 underline hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Full Report View
        </Link>
      </div>
    </div>
  );
}
