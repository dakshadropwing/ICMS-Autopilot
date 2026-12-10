'use client';

import { useEffect, useRef } from 'react';
import type { AdminAIPriorityLevel } from '@uniex/api-client';
import AIMessage, { type AdminConversationTurn } from './AIMessage';
import { Bot } from 'lucide-react';

export default function AIMessageList({
  turns,
  sending,
  busy,
  onConfirmAction,
  onCancelAction,
  onExecuteTask,
  onVerifyTask,
  onSkipTask,
  onDeferTask,
  onPrioritizeTask,
  onOpenQueueDrawer,
  onQuickPrompt,
}: {
  turns: AdminConversationTurn[];
  sending: boolean;
  busy: boolean;
  onConfirmAction: (actionId: string) => void;
  onCancelAction: (actionId: string) => void;
  onExecuteTask: (taskId: string) => void;
  onVerifyTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onDeferTask: (taskId: string, reason: string) => void;
  onPrioritizeTask: (taskId: string, priority: AdminAIPriorityLevel) => void;
  onOpenQueueDrawer: () => void;
  onQuickPrompt: (prompt: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    autoScrollRef.current = distanceFromBottom < 120;
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !autoScrollRef.current) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [turns, sending]);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 min-h-0 overflow-y-auto px-4 py-6 sm:px-8"
    >
      <div className="mx-auto max-w-4xl space-y-2.5">
        {turns.map((turn) => (
          <AIMessage
            key={turn.id}
            turn={turn}
            busy={busy || sending}
            onConfirmAction={onConfirmAction}
            onCancelAction={onCancelAction}
            onExecuteTask={onExecuteTask}
            onVerifyTask={onVerifyTask}
            onSkipTask={onSkipTask}
            onDeferTask={onDeferTask}
            onPrioritizeTask={onPrioritizeTask}
            onOpenQueueDrawer={onOpenQueueDrawer}
            onQuickPrompt={onQuickPrompt}
          />
        ))}

        {sending && (
          <div className="flex items-center gap-3 py-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-emerald-500/30 bg-[#1F7A3D]/20 text-emerald-400">
              <Bot className="h-4 w-4 animate-pulse" />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400 [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-400" />
              <span className="ml-1">Analyzing ICMS-AUTOPILOT operations...</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
