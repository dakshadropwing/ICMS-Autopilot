'use client';

import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  GitMerge,
  Layers,
  Loader2,
  PackageCheck,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import type { HubAgentActionResult, HubAgentPreview } from '@/lib/hubAgentApi';

export interface HubAgentPreviewCardProps {
  intent?: string;
  preview?: HubAgentPreview | null;
  actionResult?: HubAgentActionResult | null;
  pendingConfirmation?: boolean;
  executing?: boolean;
  expired?: boolean;
  cancelled?: boolean;
  error?: string | null;
  onConfirm?: () => void;
  onCancel?: () => void;
}

function MetricChip({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
        {label}
      </div>
      <div className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums break-words">
        {value}
      </div>
    </div>
  );
}

export default function HubAgentPreviewCard({
  intent,
  preview,
  actionResult,
  pendingConfirmation,
  executing,
  expired,
  cancelled,
  error,
  onConfirm,
  onCancel,
}: HubAgentPreviewCardProps) {
  const isMerge = intent === 'hub_merge' || Boolean(preview?.source_hub_name && preview?.target_hub_name);
  const isCreate = intent === 'hub_create' || Boolean(preview?.code && preview?.city && preview?.daily_capacity !== undefined);
  const isStatus = intent === 'hub_status' || preview?.requested_is_active !== undefined;
  const isUpdate = intent === 'hub_update' || Boolean(preview?.updates);
  const isHandover = Boolean(intent?.startsWith('handover_') && (preview?.handover_no || preview?.handover_id));

  const title = isMerge
    ? 'Hub Merge Consolidation Plan'
    : isCreate
      ? 'Create New Hub Preview'
      : isStatus
        ? 'Hub Lifecycle Status Transition'
        : isUpdate
          ? 'Hub Configuration Update'
          : isHandover
            ? `Inter-Hub Handover (${preview?.handover_no || `#${preview?.handover_id}`})`
            : intent
              ? intent.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
              : 'Hub Operation Details';

  return (
    <div
      data-testid="hub-agent-preview-card"
      className="mt-3 rounded-2xl border border-emerald-500/30 bg-[var(--bg-surface)] p-4 text-xs shadow-xs"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
          {isMerge ? (
            <GitMerge className="h-4 w-4 text-amber-500" />
          ) : isHandover ? (
            <PackageCheck className="h-4 w-4 text-sky-500" />
          ) : isCreate || isUpdate || isStatus ? (
            <Building2 className="h-4 w-4 text-emerald-500" />
          ) : (
            <Layers className="h-4 w-4 text-emerald-500" />
          )}
          <span>{title}</span>
        </div>

        {pendingConfirmation && !expired && !cancelled && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
            <Clock className="h-3 w-3" />
            Awaiting Confirmation
          </span>
        )}
        {actionResult && !pendingConfirmation && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            Executed
          </span>
        )}
      </div>

      {/* Specialized Merge Preview */}
      {isMerge && preview && (
        <div className="mt-3 space-y-3" data-testid="hub-merge-preview">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 font-semibold text-[var(--text-primary)]">
            <span>{String(preview.source_hub_name || `Hub #${preview.source_hub_id}`)}</span>
            <ArrowRight className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-emerald-700 dark:text-emerald-300">
              {String(preview.target_hub_name || `Hub #${preview.target_hub_id}`)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <MetricChip label="Open Shipments" value={Number(preview.open_shipments_to_transfer ?? 0)} />
            <MetricChip label="Closed History Preserved" value={Number(preview.closed_shipments_preserved ?? 0)} />
            <MetricChip label="Verified Inventory" value={Number(preview.current_inventory_count ?? 0)} />
            <MetricChip label="Staff to Transfer" value={Number(preview.staff_to_transfer ?? 0)} />
            <MetricChip
              label="Target Load Impact"
              value={`${Number(preview.projected_target_load ?? 0)} / ${
                preview.target_daily_capacity ? Number(preview.target_daily_capacity) : '∞'
              }`}
            />
            <MetricChip label="Merged PINs" value={Number(preview.merged_pincodes_count ?? 0)} />
          </div>

          <p className="text-[11px] text-[var(--text-secondary)]">
            <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-500" />
            Source hub and historical custody/scan records remain preserved (soft-retired).
          </p>
        </div>
      )}

      {/* Specialized Hub Create Preview */}
      {!isMerge && isCreate && preview && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="hub-create-preview">
          <MetricChip label="Hub Name" value={String(preview.name ?? '—')} />
          <MetricChip label="Code" value={String(preview.code ?? '—')} />
          <MetricChip label="Type" value={String(preview.hub_type ?? 'spoke')} />
          <MetricChip label="City" value={String(preview.city ?? '—')} />
          <MetricChip label="Daily Capacity" value={Number(preview.daily_capacity ?? 0)} />
          <MetricChip label="Manager" value={String(preview.manager_name || 'Unassigned')} />
        </div>
      )}

      {/* Specialized Hub Status Preview */}
      {isStatus && preview && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="hub-status-preview">
          <MetricChip label="Hub" value={String(preview.hub_name || `#${preview.hub_id}`)} />
          <MetricChip label="Current State" value={preview.current_is_active ? 'Active' : 'Inactive'} />
          <MetricChip label="Requested State" value={preview.requested_is_active ? 'Active' : 'Inactive'} />
        </div>
      )}

      {/* Specialized Hub Update Preview */}
      {isUpdate && preview?.updates && (
        <div className="mt-3 space-y-2" data-testid="hub-update-preview">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Hub: <span className="text-[var(--text-primary)]">{String(preview.hub_name || `#${preview.hub_id}`)}</span>
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {Object.entries(preview.updates).map(([k, v]) => (
              <MetricChip key={k} label={k.replace(/_/g, ' ')} value={String(v ?? '—')} />
            ))}
          </div>
        </div>
      )}

      {/* Specialized Handover Custody Preview */}
      {isHandover && preview && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="hub-handover-preview">
          <MetricChip label="Handover Ref" value={String(preview.handover_no || `#${preview.handover_id}`)} />
          <MetricChip label="Current Status" value={String(preview.status ?? '—')} />
          <MetricChip label="Action" value={String(preview.action ?? '—')} />
          <MetricChip label="Expected Parcels" value={Number(preview.total_shipments ?? 0)} />
        </div>
      )}

      {/* Generic structured fallback for other operational previews (inventory / dispatch / staff / reports) */}
      {!isMerge && !isCreate && !isStatus && !isUpdate && !isHandover && preview && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(preview)
            .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
            .slice(0, 6)
            .map(([k, v]) => (
              <MetricChip key={k} label={k.replace(/_/g, ' ')} value={String(v)} />
            ))}
        </div>
      )}

      {/* Action Result Receipt */}
      {actionResult && (
        <div
          data-testid="hub-action-receipt"
          className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-900 dark:text-emerald-200"
        >
          <div className="flex flex-wrap items-center gap-2 font-bold">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>Action Confirmed &amp; Committed</span>
            {actionResult.idempotent_replay && (
              <span className="rounded bg-emerald-600/20 px-1.5 py-0.5 text-[10px]">Idempotent Replay</span>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {actionResult.hub_id !== undefined && (
              <span>
                Hub ID: <strong>#{actionResult.hub_id}</strong>
              </span>
            )}
            {actionResult.code && (
              <span>
                Code: <strong>{actionResult.code}</strong>
              </span>
            )}
            {actionResult.handover_no && (
              <span>
                Handover: <strong>{actionResult.handover_no}</strong>
              </span>
            )}
            {actionResult.manifest_no && (
              <span>
                Manifest: <strong>{actionResult.manifest_no}</strong>
              </span>
            )}
            {actionResult.transferred_shipments !== undefined && (
              <span>
                Shipments Transferred: <strong>{actionResult.transferred_shipments}</strong>
              </span>
            )}
            {actionResult.transferred_staff !== undefined && (
              <span>
                <Users className="mr-1 inline h-3 w-3" />
                Staff Transferred: <strong>{actionResult.transferred_staff}</strong>
              </span>
            )}
          </div>
        </div>
      )}

      {/* Status notices */}
      {expired && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Confirmation token expired or invalidated. Re-send the request for a fresh preview.</span>
        </div>
      )}

      {cancelled && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-[var(--text-secondary)]">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>Operation cancelled. No hub or custody changes were applied.</span>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Confirmation Actions */}
      {pendingConfirmation && !expired && !cancelled && onConfirm && (
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
          {onCancel && (
            <button
              type="button"
              disabled={executing}
              onClick={onCancel}
              data-testid="hub-preview-cancel-btn"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={executing}
            onClick={onConfirm}
            data-testid="hub-preview-confirm-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {executing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Executing…</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Confirm &amp; Execute</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
