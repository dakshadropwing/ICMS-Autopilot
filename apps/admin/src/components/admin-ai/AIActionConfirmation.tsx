'use client';

import type { AdminAIActionRecord } from '@uniex/api-client';
import { ShieldAlert, Check, X, Loader2 } from 'lucide-react';

export default function AIActionConfirmation({
  action,
  busy,
  onConfirm,
  onCancel,
}: {
  action: AdminAIActionRecord;
  busy: boolean;
  onConfirm: (actionId: string) => void;
  onCancel: (actionId: string) => void;
}) {
  if (action.status !== 'pending') return null;
  const isSimulated = Boolean(action.payload?.dry_run || action.payload?.simulated || action.result?.simulated);

  return (
    <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="min-w-0 flex-1 break-words">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-semibold text-amber-200">Action Confirmation Required</p>
            <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-100">
              {action.action_type}
            </span>
            {isSimulated && (
              <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                Simulated / Dry-Run
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-amber-200/80">
            No changes applied yet — confirm only after reviewing details.
          </p>
          <p className="mt-1.5 leading-relaxed text-slate-200">{action.summary}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onConfirm(action.action_id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F7A3D] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#25914a] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Confirm & Execute
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onCancel(action.action_id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
