'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { AdminAIPriorityLevel, AdminAIWorkTaskState } from '@uniex/api-client';
import { Play, CheckCircle2, SkipForward, Clock, Lock, ExternalLink, Loader2 } from 'lucide-react';

const PRIO_COLORS: Record<AdminAIPriorityLevel, string> = {
  P0: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  P1: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  P2: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  P3: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
};

export default function AITaskCard({
  task,
  busy = false,
  compact = false,
  onExecute,
  onVerify,
  onSkip,
  onDefer,
  onPrioritize,
}: {
  task: AdminAIWorkTaskState;
  busy?: boolean;
  compact?: boolean;
  onExecute: (taskId: string) => void;
  onVerify: (taskId: string) => void;
  onSkip: (taskId: string) => void;
  onDefer: (taskId: string, reason: string) => void;
  onPrioritize: (taskId: string, priority: AdminAIPriorityLevel) => void;
}) {
  const [deferOpen, setDeferOpen] = useState(false);
  const [deferReason, setDeferReason] = useState('Deferred pending external follow-up');
  const prioStyle = PRIO_COLORS[task.priority] ?? PRIO_COLORS.P2;

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-[#121824] p-3.5 text-xs text-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wider ${prioStyle}`}>
            {task.priority}
          </span>
          <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-[11px] font-medium text-slate-300">
            {task.department}
          </span>
          <span className="font-mono text-[11px] text-slate-400">#{task.record_id}</span>
          {task.requires_secure_handoff && (
            <span className="inline-flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
              <Lock className="h-2.5 w-2.5" /> Protected
            </span>
          )}
        </div>

        <span className="text-[11px] text-slate-400">
          {task.pending_duration_hours != null ? `${task.pending_duration_hours}h pending • ` : ''}
          <span className="uppercase">{task.status}</span>
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold text-white">{task.title}</p>
      {!compact && task.description && (
        <p className="mt-1 leading-relaxed text-slate-400">{task.description}</p>
      )}

      {!compact && (
        <div className="mt-2.5 space-y-1 rounded-lg bg-white/[0.03] px-3 py-2 text-[11px]">
          <p className="text-slate-300">
            <strong className="text-slate-200">Impact ({task.business_impact}):</strong>{' '}
            {task.priority_explanation?.why_priority || task.priority_reason}
          </p>
          {task.recommended_action && (
            <p className="text-emerald-300">
              <strong>Recommended:</strong> {task.recommended_action}
            </p>
          )}
          {task.last_error && (
            <p className="text-rose-300">
              <strong>Error:</strong> {task.last_error}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {task.status !== 'completed' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onExecute(task.task_id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F7A3D] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#25914a] disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : task.requires_secure_handoff ? (
              <Lock className="h-3 w-3" />
            ) : (
              <Play className="h-3 w-3" />
            )}
            {task.requires_secure_handoff ? 'Open Secure Review' : 'Execute Action'}
          </button>
        )}

        <button
          type="button"
          disabled={busy}
          onClick={() => onVerify(task.task_id)}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-50"
        >
          <CheckCircle2 className="h-3 w-3 text-emerald-400" />
          Verify
        </button>

        {task.status !== 'completed' && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSkip(task.task_id)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <SkipForward className="h-3 w-3" />
              Skip
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeferOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/[0.08] disabled:opacity-50"
            >
              <Clock className="h-3 w-3" />
              Defer
            </button>
            <select
              aria-label="Override task priority"
              disabled={busy}
              value={task.priority}
              onChange={(e) => onPrioritize(task.task_id, e.target.value as AdminAIPriorityLevel)}
              className="rounded-lg border border-white/10 bg-[#0B0F17] px-2 py-1.5 text-[11px] font-medium text-slate-300 focus:outline-none"
            >
              <option value="P0">P0</option>
              <option value="P1">P1</option>
              <option value="P2">P2</option>
              <option value="P3">P3</option>
            </select>
          </>
        )}

        {task.record_url && (
          <Link
            href={task.record_url}
            className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-blue-400 hover:underline"
          >
            Open Record <ExternalLink className="h-3 w-3" />
          </Link>
        )}
      </div>

      {deferOpen && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0B0F17] p-2">
          <input
            type="text"
            value={deferReason}
            onChange={(e) => setDeferReason(e.target.value)}
            placeholder="Reason for deferring..."
            className="min-w-0 flex-1 rounded border border-white/10 bg-[#121824] px-2.5 py-1 text-[11px] text-white focus:outline-none"
          />
          <button
            type="button"
            disabled={busy || deferReason.trim().length < 2}
            onClick={() => {
              onDefer(task.task_id, deferReason.trim());
              setDeferOpen(false);
            }}
            className="rounded bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-900 hover:bg-slate-200"
          >
            Confirm Defer
          </button>
        </div>
      )}
    </div>
  );
}
