'use client';

import React from 'react';
import { cn } from '../utils/cn';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Leading icon (e.g. a Search glyph) — handles its own position and padding. */
  icon?: React.ReactNode;
  error?: boolean;
}

/** Wraps the .input class from globals.css. Pass `icon` for a leading-icon field instead of hand-placing one. */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ icon, error, className, disabled, ...props }, ref) => {
    const field = (
      <input
        ref={ref}
        disabled={disabled}
        className={cn(
          'input w-full px-3 py-2 text-sm text-[var(--text-1,#111827)] bg-[var(--surface,#ffffff)] border border-[var(--border-strong,#d1d5db)] rounded-md outline-none transition-colors font-inherit placeholder:text-[var(--text-4,#9ca3af)] focus:border-[var(--accent,#2c6e35)] focus:ring-2 focus:ring-[var(--accent-light,rgba(44,110,53,0.15))] disabled:opacity-50 disabled:cursor-not-allowed',
          icon ? 'pl-9' : undefined,
          error ? 'border-red-500 focus:border-red-500 focus:ring-red-100 dark:border-red-400' : undefined,
          className
        )}
        aria-invalid={error || undefined}
        {...props}
      />
    );

    if (!icon) return field;

    return (
      <div className="relative flex-1 min-w-0">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-4,#9ca3af)] pointer-events-none flex items-center">
          {icon}
        </span>
        {field}
      </div>
    );
  }
);
Input.displayName = 'Input';

