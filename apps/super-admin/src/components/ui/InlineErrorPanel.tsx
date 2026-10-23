import { AlertTriangle, X } from 'lucide-react';

interface InlineErrorPanelProps {
  message: string | null;
  onDismiss: () => void;
}

export function InlineErrorPanel({ message, onDismiss }: InlineErrorPanelProps) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-3 px-4 py-3 rounded-lg bg-[var(--error-bg)] border border-[var(--error-border)]">
      <AlertTriangle size={15} className="shrink-0 mt-0.5 text-[var(--error-text)]" />
      <span className="text-sm text-[var(--error-text)] font-medium flex-1 min-w-0 break-words">{message}</span>
      <button type="button" onClick={onDismiss} aria-label="Dismiss error" className="shrink-0 text-[var(--error-text)] hover:opacity-70">
        <X size={14} />
      </button>
    </div>
  );
}
