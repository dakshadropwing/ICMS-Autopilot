'use client';

import { useEffect } from 'react';
import { AlertTriangle, AlertCircle, Info, X, Loader2 } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  confirmVariant?: 'danger' | 'warning' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmVariant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Enter' && !loading) onConfirm();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open, loading, onConfirm, onCancel]);

  if (!open) return null;

  const btnClass =
    confirmVariant === 'danger'  ? 'btn btn-danger' :
    confirmVariant === 'warning' ? 'btn bg-[var(--warning-bg)] text-[var(--warning-text)] border-[var(--warning-border)] hover:bg-[#FDE68A]' :
    'btn btn-primary';

  const Icon =
    confirmVariant === 'danger'  ? AlertCircle :
    confirmVariant === 'warning' ? AlertTriangle :
    Info;

  const iconColor =
    confirmVariant === 'danger'  ? 'text-[var(--error-text)] bg-[var(--error-bg)] border-[var(--error-border)]' :
    confirmVariant === 'warning' ? 'text-[var(--warning-text)] bg-[var(--warning-bg)] border-[var(--warning-border)]' :
    'text-[var(--info-text)] bg-[var(--info-bg)] border-[var(--info-border)]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />
      <div className="relative panel p-6 w-full max-w-md shadow-xl animate-[slideUp_180ms_ease_both] max-h-[calc(100vh-2rem)] overflow-y-auto">
        <button
          onClick={onCancel}
          className="absolute top-4 right-4 btn btn-ghost btn-sm p-1.5"
        >
          <X size={14} />
        </button>

        <div className="flex items-start gap-4">
          <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${iconColor}`}>
            <Icon size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-semibold text-[var(--text-1)]">{title}</h3>
            {description && (
              <p className="text-sm text-[var(--text-3)] mt-1 leading-relaxed">{description}</p>
            )}
            {children && <div className="mt-3">{children}</div>}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 mt-6">
          <button onClick={onCancel} className="btn btn-secondary" disabled={loading}>
            Cancel
          </button>
          <button onClick={onConfirm} className={btnClass} disabled={loading}>
            {loading && <Loader2 size={13} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
