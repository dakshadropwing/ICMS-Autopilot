'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp, Square, Loader2 } from 'lucide-react';

export default function AIComposer({
  value,
  sending,
  disabled = false,
  centered = false,
  onChange,
  onSend,
  onStop,
}: {
  value: string;
  sending: boolean;
  disabled?: boolean;
  centered?: boolean;
  onChange: (val: string) => void;
  onSend: () => void;
  onStop?: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && !disabled && value.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className={`w-full ${centered ? 'max-w-3xl' : 'max-w-4xl'} mx-auto`}>
      <div className="relative flex flex-col rounded-2xl border border-white/12 bg-[#141B29] px-4 py-3.5 shadow-xl transition-colors focus-within:border-emerald-500/50 focus-within:ring-2 focus-within:ring-emerald-500/15">
        <textarea
          ref={textareaRef}
          rows={centered ? 2 : 1}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask ICMS-AUTOPILOT anything about your operations..."
          className="max-h-44 w-full resize-none bg-transparent pr-11 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60"
        />

        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>Enter to send • Shift + Enter for new line</span>
          <div className="flex items-center gap-2">
            {sending ? (
              onStop ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generation"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white text-slate-900 transition-colors hover:bg-slate-200"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600/30 text-emerald-300">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </span>
              )
            ) : (
              <button
                type="button"
                disabled={disabled || !value.trim()}
                onClick={onSend}
                aria-label="Send message"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1F7A3D] text-white transition-colors hover:bg-[#25914a] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
