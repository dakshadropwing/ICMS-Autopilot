/**
 * Glass UI primitives for the customer portal.
 *
 * Everything here is presentation only. The radius scale, the glass classes
 * and the semantic status colors all come from globals.css, so a component
 * never invents its own surface treatment.
 */
import type { CSSProperties, ReactNode, ButtonHTMLAttributes, InputHTMLAttributes } from 'react';
import { AlertCircle, CheckCircle2, Clock, Circle, XCircle } from 'lucide-react';
import { statusLabel, statusTone, type StatusTone } from '@/lib/format';

/* -------------------------------------------------------------------------- */
/* Surfaces                                                                    */
/* -------------------------------------------------------------------------- */

export function GlassCard({
  children,
  className = '',
  index,
}: {
  children: ReactNode;
  className?: string;
  /** Position in a list, used to stagger the entry animation. */
  index?: number;
}) {
  return (
    <div
      className={`glass rounded-none rise ${className}`}
      style={index === undefined ? undefined : ({ '--i': index } as CSSProperties)}
    >
      {children}
    </div>
  );
}

export function SectionHeading({ children }: { children: ReactNode }) {
  return <h2 className="text-sm font-semibold tracking-tight text-foreground">{children}</h2>;
}

/** Small uppercase label. Used only for data field names, never as decoration. */
export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* Status                                                                      */
/* -------------------------------------------------------------------------- */

const TONE_CLASS: Record<StatusTone, string> = {
  ok: 'bg-ok-surface text-ok',
  info: 'bg-info-surface text-info',
  warn: 'bg-warn-surface text-warn',
  danger: 'bg-danger-surface text-danger',
  neutral: 'bg-muted text-muted-foreground',
};

const TONE_ICON: Record<StatusTone, typeof Clock> = {
  ok: CheckCircle2,
  info: Circle,
  warn: Clock,
  danger: XCircle,
  neutral: Circle,
};

/**
 * Status is carried by an icon and a label as well as color, so it stays
 * readable for colorblind users and in high-contrast modes.
 */
export function StatusPill({ status }: { status: string | null | undefined }) {
  const tone = statusTone(status);
  const Icon = TONE_ICON[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-none px-2.5 py-1 text-xs font-medium ${TONE_CLASS[tone]}`}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Feedback                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Inline result message. Errors use role="alert" so screen readers announce
 * them immediately; successes use a polite status region.
 */
export function Notice({ tone, children }: { tone: 'ok' | 'danger'; children: ReactNode }) {
  const Icon = tone === 'ok' ? CheckCircle2 : AlertCircle;
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-none px-4 py-3 text-sm ${
        tone === 'ok' ? 'bg-ok-surface text-ok' : 'bg-danger-surface text-danger'
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** Skeleton shaped like the content it stands in for, not a generic spinner. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function RowSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4 p-5" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-48" />
          </div>
          <Skeleton className="h-6 w-20 rounded-none" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  hint,
  action,
}: {
  icon: typeof Clock;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-none bg-muted">
        <Icon className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {hint ? <p className="mt-1 max-w-sm text-sm text-muted-foreground">{hint}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Controls                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'danger';
};

/**
 * Minimum height is 44px on every variant to meet the touch target guideline.
 * Press feedback is a scale transform, so it never shifts layout bounds.
 */
export function Button({ variant = 'primary', className = '', children, ...props }: ButtonProps) {
  const base =
    'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-none px-5 text-sm font-medium transition-[background-color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50';

  const variants: Record<string, string> = {
    primary: 'bg-accent text-white hover:bg-accent-dark',
    ghost: 'glass glass-interactive text-foreground',
    danger: 'bg-danger-surface text-danger',
  };

  return (
    <button className={`${base} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string;
};

/**
 * Every input in the portal has a visible label. Errors render below the
 * field and are wired to it with aria-describedby.
 */
export function Field({ label, hint, error, id, className = '', ...props }: FieldProps) {
  const inputId = id ?? `field-${label.toLowerCase().replace(/\s+/g, '-')}`;
  const describedBy = [hint ? `${inputId}-hint` : null, error ? `${inputId}-error` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      <input
        id={inputId}
        aria-describedby={describedBy || undefined}
        aria-invalid={error ? true : undefined}
        style={{ borderColor: 'var(--glass-border)' }}
        className={`focus-ring min-h-11 w-full rounded-none border bg-input px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground ${className}`}
        {...props}
      />
      {hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${inputId}-error`} className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
