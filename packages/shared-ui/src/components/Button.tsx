'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success' | 'icon';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'btn-primary bg-[var(--btn-primary-bg,#2c6e35)] text-[var(--btn-primary-text,#ffffff)] border-[var(--btn-primary-bg,#2c6e35)] hover:bg-[var(--btn-primary-hover,#1a4a22)] hover:border-[var(--btn-primary-hover,#1a4a22)]',
  secondary: 'btn-secondary bg-[var(--surface,#ffffff)] text-[var(--text-1,#111827)] border-[var(--border-strong,#d1d5db)] hover:bg-[var(--surface-subtle,#f9fafb)]',
  outline: 'btn-outline bg-transparent text-[var(--text-1,#111827)] border-[var(--border-strong,#d1d5db)] hover:bg-[var(--surface-subtle,#f9fafb)]',
  ghost: 'btn-ghost bg-transparent text-[var(--text-3,#6b7280)] border-transparent hover:bg-[var(--surface-subtle,#f9fafb)] hover:text-[var(--text-1,#111827)]',
  danger: 'btn-danger bg-[var(--error-bg,#fef2f2)] text-[var(--error-text,#b91c1c)] border-[var(--error-border,#fecaca)] hover:bg-red-100 dark:hover:bg-red-950/50',
  success: 'btn-success bg-[var(--success-bg,#f0fdf4)] text-[var(--success-text,#15803d)] border-[var(--success-border,#bbf7d0)] hover:bg-green-100 dark:hover:bg-green-950/50',
  icon: 'btn-icon bg-transparent text-[var(--text-2,#374151)] border-transparent hover:bg-[var(--surface-subtle,#f9fafb)] hover:text-[var(--text-1,#111827)]',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  xs: 'btn-xs text-xs px-2.5 py-1 min-h-[28px] rounded gap-1.5',
  sm: 'btn-sm text-xs px-3 py-1.5 min-h-[32px] rounded-md gap-1.5',
  md: 'btn-md text-sm px-4 py-2 min-h-[38px] rounded-md gap-2',
  lg: 'btn-lg text-base px-5 py-2.5 min-h-[44px] rounded-lg gap-2.5',
  icon: 'p-2 min-h-[36px] min-w-[36px] rounded-md justify-center',
};

/** Wraps standard button actions with unified font inheritance, high contrast states, and loading spin. */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading = false, className, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(
          'btn inline-flex items-center justify-center font-medium font-inherit transition-all duration-150 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed select-none shrink-0',
          VARIANT_CLASS[variant],
          size && SIZE_CLASS[size],
          className
        )}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && (
          <Loader2
            size={size === 'xs' || size === 'sm' ? 12 : 14}
            className="animate-spin shrink-0"
          />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

