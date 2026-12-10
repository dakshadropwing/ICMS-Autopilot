'use client';

import type { AdminAIPriorityLevel } from '@uniex/api-client';
import AIWelcomeScreen from './AIWelcomeScreen';
import AIMessageList from './AIMessageList';
import AIComposer from './AIComposer';
import type { AdminConversationTurn } from './AIMessage';
import { AlertTriangle, X } from 'lucide-react';

export default function AIConversation({
  displayName,
  turns,
  composerValue,
  sending,
  busyTask,
  errorMessage,
  onDismissError,
  onComposerChange,
  onSend,
  onStop,
  onConfirmAction,
  onCancelAction,
  onExecuteTask,
  onVerifyTask,
  onSkipTask,
  onDeferTask,
  onPrioritizeTask,
  onOpenQueueDrawer,
}: {
  displayName?: string;
  turns: AdminConversationTurn[];
  composerValue: string;
  sending: boolean;
  busyTask: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onComposerChange: (val: string) => void;
  onSend: (overrideText?: string) => void;
  onStop?: () => void;
  onConfirmAction: (actionId: string) => void;
  onCancelAction: (actionId: string) => void;
  onExecuteTask: (taskId: string) => void;
  onVerifyTask: (taskId: string) => void;
  onSkipTask: (taskId: string) => void;
  onDeferTask: (taskId: string, reason: string) => void;
  onPrioritizeTask: (taskId: string, priority: AdminAIPriorityLevel) => void;
  onOpenQueueDrawer: () => void;
}) {
  const isEmpty = turns.length === 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#0B0F17]">
      {errorMessage && (
        <div className="mx-auto mt-3 flex w-full max-w-3xl items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
          <span className="flex-1">{errorMessage}</span>
          <button type="button" onClick={onDismissError} aria-label="Dismiss error" className="p-0.5 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isEmpty ? (
        <AIWelcomeScreen
          displayName={displayName}
          composerValue={composerValue}
          sending={sending}
          onComposerChange={onComposerChange}
          onSend={() => onSend()}
          onStop={onStop}
          onSelectSuggestion={(prompt) => onSend(prompt)}
        />
      ) : (
        <>
          <AIMessageList
            turns={turns}
            sending={sending}
            busy={busyTask}
            onConfirmAction={onConfirmAction}
            onCancelAction={onCancelAction}
            onExecuteTask={onExecuteTask}
            onVerifyTask={onVerifyTask}
            onSkipTask={onSkipTask}
            onDeferTask={onDeferTask}
            onPrioritizeTask={onPrioritizeTask}
            onOpenQueueDrawer={onOpenQueueDrawer}
            onQuickPrompt={(p) => onSend(p)}
          />

          <div className="shrink-0 border-t border-white/[0.06] bg-[#0B0F17]/95 px-4 pb-5 pt-3.5 sm:px-8 backdrop-blur-md">
            <AIComposer
              value={composerValue}
              sending={sending}
              onChange={onComposerChange}
              onSend={() => onSend()}
              onStop={onStop}
            />
          </div>
        </>
      )}
    </div>
  );
}
