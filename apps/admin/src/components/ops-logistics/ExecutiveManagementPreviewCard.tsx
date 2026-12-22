'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, Truck, XCircle } from 'lucide-react';
import type { ExecutiveStatusPreview, OpsActionResult } from '@/lib/opsLogisticsApi';

export interface ExecutiveManagementPreviewCardProps {
  preview: ExecutiveStatusPreview;
  pendingConfirmation: boolean;
  confirmationToken?: string | null;
  executing?: boolean;
  actionResult?: OpsActionResult | null;
  errorMessage?: string | null;
  expired?: boolean;
  cancelled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onResolveWithMessage?: (msg: string) => void;
}

export default function ExecutiveManagementPreviewCard({
  preview,
  pendingConfirmation,
  confirmationToken,
  executing = false,
  actionResult,
  errorMessage,
  expired = false,
  cancelled = false,
  onConfirm,
  onCancel,
  onResolveWithMessage,
}: ExecutiveManagementPreviewCardProps) {
  const ex = preview.executive;
  const openPickups = Array.isArray(preview.open_pickups) ? preview.open_pickups : [];
  const openCount = preview.open_pickups_count ?? openPickups.length;
  const isCompleted = typeof actionResult?.is_active === 'boolean';
  const actionLabel = preview.requested_is_active
    ? 'Confirm Activation'
    : 'Confirm Deactivation';

  return (
    <div
      data-testid="executive-preview-card"
      className="mt-3 rounded-2xl border border-amber-500/35 bg-amber-500/[0.06] p-4 text-xs shadow-xs dark:bg-[#101826]"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-300">
          <Truck className="h-4 w-4 shrink-0" />
          <span>
            {preview.requested_is_active
              ? 'Executive Activation Preview'
              : 'Executive Deactivation Preview'}
          </span>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
            isCompleted
              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
              : expired
                ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                : cancelled
                  ? 'bg-slate-500/20 text-slate-600 dark:text-slate-300'
                  : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'
          }`}
        >
          {isCompleted
            ? actionResult?.is_active
              ? 'Activated'
              : 'Deactivated'
            : expired
              ? 'Confirmation Expired'
              : cancelled
                ? 'Cancelled'
                : confirmationToken
                  ? 'One-Time Token Armed'
                  : preview.requires_impact_resolution
                    ? 'Impact Resolution Needed'
                    : 'Preview Only'}
        </span>
      </div>

      {/* Executive Details */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Executive</p>
          <p className="font-semibold text-slate-900 dark:text-white">
            {ex.full_name || ex.email}
          </p>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            #{ex.id} · {ex.role}
          </p>
        </div>

        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Hub</p>
          <p className="font-semibold text-slate-900 dark:text-white">
            {ex.hub_name || (ex.hub_id ? `Hub #${ex.hub_id}` : 'No Hub Assigned')}
          </p>
          {ex.hub_code && (
            <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{ex.hub_code}</p>
          )}
        </div>

        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">Account Status</p>
          <p className="font-semibold text-slate-900 dark:text-white">
            <span>{ex.is_active ? 'Active' : 'Inactive'}</span>
            <span className="mx-1.5 text-slate-400">→</span>
            <span
              className={
                preview.requested_is_active
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }
            >
              {preview.requested_is_active ? 'Active' : 'Inactive'}
            </span>
          </p>
        </div>

        <div className="rounded-xl border border-black/10 bg-white/80 p-3 dark:border-white/10 dark:bg-black/25">
          <p className="text-[10px] uppercase text-slate-500 dark:text-slate-400">On-Duty Status</p>
          <p className="font-semibold text-slate-900 dark:text-white">
            <span>{ex.is_on_duty ? 'On-Duty' : 'Off-Duty'}</span>
            <span className="mx-1.5 text-slate-400">→</span>
            <span>{preview.requested_is_on_duty ? 'On-Duty' : 'Off-Duty'}</span>
          </p>
        </div>
      </div>

      {/* Open Pickups Warning & Reassignment Consequences */}
      {(openCount > 0 || preview.impact_warning || preview.resolution) && (
        <div
          data-testid="executive-open-pickup-warning"
          className="mt-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-amber-950 dark:text-amber-100"
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="font-semibold">
                {preview.impact_warning ||
                  `Open Assigned Pickups Impact: ${openCount} active pickup job(s) detected.`}
              </p>
              {preview.resolution && (
                <p className="text-[11px]">
                  Selected Pickup Resolution:{' '}
                  <strong className="font-mono">{preview.resolution}</strong>
                  {preview.reassign_to_executive_id
                    ? ` (reassigning to executive #${preview.reassign_to_executive_id})`
                    : ''}
                </p>
              )}
              {openPickups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {openPickups.map((p) => (
                    <span
                      key={p.shipment_id}
                      className="rounded-md border border-amber-600/30 bg-white/75 px-2 py-0.5 font-mono text-[11px] text-amber-900 dark:bg-black/30 dark:text-amber-200"
                    >
                      {p.booking_number} · {p.status}
                      {p.sender_city ? ` · ${p.sender_city}` : ''}
                    </span>
                  ))}
                </div>
              )}
              {preview.requires_impact_resolution && !preview.resolution && onResolveWithMessage && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={executing}
                    onClick={() => onResolveWithMessage('unassign')}
                    className="rounded-lg border border-amber-600/35 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50 dark:bg-white/10 dark:text-amber-100"
                  >
                    Unassign Open Pickups
                  </button>
                  <button
                    type="button"
                    disabled={executing}
                    onClick={() => onResolveWithMessage('cancel')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-300"
                  >
                    Cancel Change
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-2.5 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {isCompleted && actionResult && (
        <div
          data-testid="executive-confirmed-receipt"
          className="mt-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 p-3 text-emerald-900 dark:text-emerald-100"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Executive Roster Updated — {actionResult.is_active ? 'Active' : 'Inactive (Sessions Revoked)'}
            </span>
            <Link
              href="/pickup-executives"
              className="font-semibold text-emerald-700 underline hover:text-emerald-600 dark:text-emerald-300"
            >
              View Fleet &amp; Executives
            </Link>
          </div>
          {actionResult.impact_summary && Number(actionResult.impact_summary.affected_shipments ?? 0) > 0 && (
            <p className="mt-1 text-[11px]">
              Resolution: <code>{actionResult.impact_summary.resolution}</code> · Affected Pickups:{' '}
              {actionResult.impact_summary.affected_shipments}
            </p>
          )}
        </div>
      )}

      {pendingConfirmation && !isCompleted && !expired && !cancelled && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={executing}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {executing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>{executing ? 'Updating...' : actionLabel}</span>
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
        </div>
      )}
    </div>
  );
}
