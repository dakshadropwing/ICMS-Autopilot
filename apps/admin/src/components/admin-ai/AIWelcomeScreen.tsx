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
    <div className="relative flex flex-1 min-h-0 flex-col items-center justify-center overflow-y-auto px-4 py-10 sm:px-8">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 h-72 w-[38rem] rounded-full bg-emerald-500/[0.06] blur-3xl"
      />
      <div className="relative w-full max-w-3xl text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-lg shadow-emerald-950/30">
          <Sparkles className="h-5 w-5" />
        </div>

        <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          {getGreeting()}, {firstName}.
        </h1>
        <p className="mt-2 text-lg font-medium text-slate-300">
          Your ICMS-AUTOPILOT operations assistant is ready.
        </p>
        <p className="mx-auto mt-2.5 max-w-2xl text-sm text-slate-400">
          Ask about operations, business performance, pending work, customers, finance and everything happening across ICMS-AUTOPILOT.
        </p>

        <div className="mt-8">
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
