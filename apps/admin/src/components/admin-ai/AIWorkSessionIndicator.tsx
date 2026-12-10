'use client';

import type { AdminAIWorkSession } from '@uniex/api-client';
import { ListTodo, CheckCircle2 } from 'lucide-react';

export default function AIWorkSessionIndicator({
  workSession,
  onClick,
  drawerOpen,
}: {
  workSession: AdminAIWorkSession | null;
  onClick: () => void;
  drawerOpen: boolean;
}) {
  const total = workSession?.progress.total_tasks ?? 0;
  const done = workSession?.progress.completed_tasks ?? 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
        drawerOpen
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
          : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
      }`}
    >
      {total > 0 && done === total ? (
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
      ) : (
        <ListTodo className="h-3.5 w-3.5 text-emerald-400" />
      )}
      <span className="hidden sm:inline">
        {workSession ? `Work Session: ${done}/${total}` : 'Task Queue'}
      </span>
      <span className="sm:hidden">{total > 0 ? `${done}/${total}` : 'Tasks'}</span>
    </button>
  );
}
