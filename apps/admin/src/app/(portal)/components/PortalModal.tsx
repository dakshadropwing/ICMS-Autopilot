'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useAppTheme } from '@/contexts/AppThemeContext';

export interface PortalModalProps {
  children: React.ReactNode;
  isOpen?: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  maxWidth?: string;
  className?: string;
  backdropClassName?: string;
  variant?: 'default' | 'compact';
  ariaLabel?: string;
}

export default function PortalModal({
  children,
  isOpen = true,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-md',
  className = 'flex items-center justify-center p-4',
  backdropClassName = 'bg-slate-900/60 backdrop-blur-xs',
  variant = 'default',
  ariaLabel,
}: PortalModalProps) {
  const [mounted, setMounted] = useState(false);
  const appTheme = useAppTheme();
  const compact = variant === 'compact';
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Opt-in dialogs keep keyboard focus inside the portal and return it to the trigger.
  useEffect(() => {
    if (!mounted || !isOpen || !compact) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previous = document.activeElement;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
    )).filter((element) => element.getClientRects().length > 0);
    (focusable()[0] ?? dialog).focus();
    const trapFocus = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first || !last) {
        event.preventDefault();
        dialog.focus();
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    dialog.addEventListener('keydown', trapFocus);
    return () => {
      dialog.removeEventListener('keydown', trapFocus);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [mounted, isOpen, compact]);

  if (!mounted || typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div data-app-theme={appTheme} className={`fixed inset-0 z-[100] ${compact ? 'crm-smooth text-[var(--text-primary)]' : ''} ${className}`}>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 transition-opacity ${backdropClassName}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Dialog content */}
      {title ? (
        <div
          role="dialog"
          aria-modal="true"
          className={`crm-smooth premium-bezel relative z-10 w-full ${maxWidth} overflow-hidden flex flex-col max-h-[90vh] my-auto`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-white/10 bg-slate-50/70 dark:bg-white/5">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
              {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <div className="p-5 overflow-y-auto">
            {children}
          </div>
        </div>
      ) : (
        <div ref={dialogRef} role={compact ? 'dialog' : undefined} aria-modal={compact ? true : undefined} aria-label={ariaLabel} tabIndex={compact ? -1 : undefined} className="relative z-10 w-full min-w-0 flex justify-center max-h-full" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      )}
    </div>,
    document.body
  );
}
