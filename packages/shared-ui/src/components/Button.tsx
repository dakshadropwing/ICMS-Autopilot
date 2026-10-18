'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'icon';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-outline bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10',
  outline: 'btn-outline',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  icon: 'btn-icon',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'text-xs px-2.5 py-1 min-h-[30px]',
  md: 'text-sm px-3.5 py-2 min-h-[38px]',
  lg: 'text-base px-5 py-2.5 min-h-[44px]',
  icon: 'p-2 min-h-[36px] min-w-[36px]',
};

/** Wraps the .btn-* classes from globals.css so every button in the app shares one shape/motion contract. */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size, loading = false, className, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        className={cn(VARIANT_CLASS[variant], size && SIZE_CLASS[size], className)}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading && <Loader2 size={14} className="animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
