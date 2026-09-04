import { AlertTriangle, WifiOff, ShieldOff, SearchX, RefreshCw } from 'lucide-react';

type ErrorType = 'generic' | 'network' | 'forbidden' | 'not-found';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  type?: ErrorType;
  compact?: boolean;
}

const CONFIGS: Record<ErrorType, { icon: React.ElementType; defaultTitle: string; defaultMessage: string }> = {
  generic:   { icon: AlertTriangle, defaultTitle: 'Something went wrong',   defaultMessage: 'An unexpected error occurred. Please try again.' },
  network:   { icon: WifiOff,       defaultTitle: 'Network error',          defaultMessage: 'Check your connection and try again.' },
  forbidden: { icon: ShieldOff,     defaultTitle: 'Access denied',          defaultMessage: "You don't have permission to view this." },
  'not-found':{ icon: SearchX,      defaultTitle: 'Not found',              defaultMessage: "The resource you're looking for doesn't exist." },
};

export function ErrorState({ title, message, onRetry, type = 'generic', compact = false }: ErrorStateProps) {
  const config = CONFIGS[type];
  const Icon = config.icon;

  if (compact) {
    return (
      <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[var(--error-bg)] border border-[var(--error-border)]">
        <Icon size={15} className="shrink-0 text-[var(--error-text)]" />
        <span className="text-sm text-[var(--error-text)] font-medium flex-1 min-w-0">
          {title || config.defaultTitle}{message ? ` — ${message}` : ''}
        </span>
        {onRetry && (
          <button onClick={onRetry} className="btn btn-sm btn-secondary shrink-0 flex items-center gap-1">
            <RefreshCw size={12} />Retry
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="w-12 h-12 rounded-xl bg-[var(--error-bg)] border border-[var(--error-border)] flex items-center justify-center">
        <Icon size={22} className="text-[var(--error-text)]" />
      </div>
      <div>
        <p className="text-sm font-semibold text-[var(--text-1)]">{title || config.defaultTitle}</p>
        <p className="text-xs text-[var(--text-3)] mt-1 max-w-xs">{message || config.defaultMessage}</p>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="btn btn-secondary flex items-center gap-1.5 mt-1">
          <RefreshCw size={13} />Try again
        </button>
      )}
    </div>
  );
}
