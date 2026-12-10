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

  return (
    <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-amber-200">Action Confirmation Required</p>
          <p className="mt-1 leading-relaxed text-slate-300">{action.summary}</p>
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
