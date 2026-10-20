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
  ({ icon, error, className, ...props }, ref) => {
    const field = (
      <input
        ref={ref}
        className={cn(
          'input h-10 text-sm focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 placeholder:text-slate-400 dark:placeholder:text-slate-500',
          icon ? 'pl-9' : undefined,
          error ? 'border-red-400 focus:border-red-400' : undefined,
          className
        )}
        aria-invalid={error || undefined}
        {...props}
      />
    );


    if (!icon) return field;

    return (
      <div className="relative flex-1 min-w-0">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none flex items-center">
          {icon}
        </span>
        {field}
      </div>
    );
  }
);
Input.displayName = 'Input';
