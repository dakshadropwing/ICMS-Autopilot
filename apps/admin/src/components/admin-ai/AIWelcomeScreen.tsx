'use client';

import AIComposer from './AIComposer';
import AISuggestionChips from './AISuggestionChips';
import { Sparkles } from 'lucide-react';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function AIWelcomeScreen({
  displayName,
  composerValue,
  sending,
  onComposerChange,
  onSend,
  onStop,
  onSelectSuggestion,
}: {
  displayName?: string;
  composerValue: string;
  sending: boolean;
  onComposerChange: (val: string) => void;
  onSend: () => void;
  onStop?: () => void;
  onSelectSuggestion: (prompt: string) => void;
}) {
  const firstName = displayName?.split(' ')[0] || 'Admin';

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-2xl text-center">
        <div className="mx-auto mb-5 flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <Sparkles className="h-5 w-5" />
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
          {getGreeting()}, {firstName}.
        </h1>
        <p className="mt-1.5 text-lg font-medium text-slate-300">
          Your UniEx operations assistant is ready.
        </p>
        <p className="mx-auto mt-2.5 max-w-xl text-sm text-slate-400">
          Ask about operations, business performance, pending work, customers, finance and everything happening across UniEx.
        </p>

        <div className="mt-7">
          <AIComposer
            value={composerValue}
            sending={sending}
            centered
            onChange={onComposerChange}
            onSend={onSend}
            onStop={onStop}
          />
          <AISuggestionChips disabled={sending} onSelect={onSelectSuggestion} />
        </div>
      </div>
    </div>
  );
}
