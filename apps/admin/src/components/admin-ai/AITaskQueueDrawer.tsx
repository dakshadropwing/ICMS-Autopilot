'use client';

import { useState } from 'react';
import type {
  AdminAIActionRecord,
  AdminAIPriorityLevel,
  AdminAIWorkSession,
} from '@uniex/api-client';
import AITaskCard from './AITaskCard';
import AIActionConfirmation from './AIActionConfirmation';
import AISecureHandoffCard from './AISecureHandoffCard';
import FullScreenPortal from '../FullScreenPortal';
import { X, Pause, Play, Plus, RefreshCw } from 'lucide-react';

export default function AITaskQueueDrawer({
  open,
  workSession,
  pendingAction,
  secureHandoff,
  busy,
  onClose,
  onRefreshSession,
  onNewSession,
  onTogglePause,
  onExecuteTask,
  onVerifyTask,
  onSkipTask,
  onDeferTask,
  onPrioritizeTask,
  onConfirmAction,
  onCancelAction,
}: {
  open: boolean;
  workSession: AdminAIWorkSession | null;
  pendingAction: AdminAIActionRecord | null;
  secureHandoff: {
    required: boolean;
    task_id: string;
    title: string;
    record_url: string;
    reason: string;
  } | null;
  busy: boolean;
  onClose: () => void;
  onRefreshSession: () => void;
  onNewSession: () => void;
  onTogglePause: () => void;
  onExecuteTask: (taskId: string) => void;
  onVerifyTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onDeferTask: (taskId: string, reason: string) => void;
  onPrioritizeTask: (taskId: string, priority: AdminAIPriorityLevel) => void;
  onConfirmAction: (actionId: string) => void;
  onCancelAction: (actionId: string) => void;
}) {
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  if (!open) return null;

  const progress = workSession?.progress;
  const tasks = (workSession?.tasks ?? []).filter((t) =>
    filter === 'open' ? !['completed', 'skipped', 'deferred'].includes(t.status) : true,
  );

  return (
    <FullScreenPortal>
      <div className="fixed inset-0 z-[60] flex justify-end">
        <div className="fixed inset-0 bg-black/60 backdrop-blur-[1px]" onClick={onClose} />

      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0A0E16] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-white">Guided Operations Queue</h2>
            <p className="text-[11px] text-slate-400">
              {workSession?.title || 'Active work session'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onRefreshSession}
              title="Revalidate live DB status"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close task queue drawer"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Compact Progress Header */}
        {progress && (
          <div className="border-b border-white/[0.08] bg-[#0D121D] px-4 py-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-300">
                {progress.completed_tasks}/{progress.total_tasks} completed ({progress.completion_percentage}%)
              </span>
              <span className="text-[11px] text-slate-400">
                {progress.skipped_tasks} skipped • {progress.blocked_tasks} blocked
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#1F7A3D] transition-all duration-300"
                style={{ width: `${Math.min(100, progress.completion_percentage)}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {workSession && workSession.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={onTogglePause}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08]"
                  >
                    {workSession.status === 'paused' ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                    {workSession.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onNewSession}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/[0.08]"
                >
                  <Plus className="h-3 w-3" /> New Session
                </button>
              </div>

              <div className="flex rounded-lg border border-white/10 bg-[#070A10] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setFilter('open')}
                  className={`rounded-md px-2 py-0.5 ${filter === 'open' ? 'bg-white/10 text-white' : 'text-slate-400'}`}
                >
                  Open
                </button>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className={`rounded-md px-2 py-0.5 ${filter === 'all' ? 'bg-white/10 text-white' : 'text-slate-400'}`}
                >
                  All
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Drawer Content */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {pendingAction && pendingAction.status === 'pending' && (
            <AIActionConfirmation
              action={pendingAction}
              busy={busy}
              onConfirm={onConfirmAction}
              onCancel={onCancelAction}
            />
          )}

          {secureHandoff && (
            <AISecureHandoffCard
              title={secureHandoff.title}
              recordUrl={secureHandoff.record_url}
              reason={secureHandoff.reason}
              verifying={busy}
              onVerify={() => onVerifyTask(secureHandoff.task_id)}
            />
          )}

          {tasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
              No {filter === 'open' ? 'open ' : ''}tasks in this work session. Ask ICMS-AUTOPILOT in chat for today&apos;s report or pending work to start a guided run.
            </div>
          ) : (
            tasks.map((task) => (
              <AITaskCard
                key={task.task_id}
                task={task}
                busy={busy}
                compact={task.task_id !== workSession?.current_task_id}
                onExecute={onExecuteTask}
                onVerify={onVerifyTask}
                onSkip={onSkipTask}
                onDefer={onDeferTask}
                onPrioritize={onPrioritizeTask}
              />
            ))
          )}
        </div>
      </aside>
      </div>
    </FullScreenPortal>
  );
}
