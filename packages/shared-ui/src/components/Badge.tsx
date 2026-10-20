import React from 'react';
import { cn } from '../utils/cn';

export type BadgeColor =
  | 'blue'
  | 'green'
  | 'emerald'
  | 'red'
  | 'rose'
  | 'amber'
  | 'orange'
  | 'gray'
  | 'slate'
  | 'neutral'
  | 'purple'
  | 'success'
  | 'warning'
  | 'error'
  | 'danger'
  | 'info';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  color?: BadgeColor;
}

const COLOR_CLASSES: Record<BadgeColor, string> = {
  success: 'badge-success text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800/60',
  green: 'badge-success text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800/60',
  emerald: 'badge-success text-emerald-800 bg-emerald-50 border-emerald-200 dark:text-emerald-300 dark:bg-emerald-950/50 dark:border-emerald-800/60',
  warning: 'badge-warning text-amber-900 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800/60',
  amber: 'badge-warning text-amber-900 bg-amber-50 border-amber-200 dark:text-amber-300 dark:bg-amber-950/50 dark:border-amber-800/60',
  orange: 'badge-warning text-orange-900 bg-orange-50 border-orange-200 dark:text-orange-300 dark:bg-orange-950/50 dark:border-orange-800/60',
  error: 'badge-error text-red-800 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/50 dark:border-red-800/60',
  danger: 'badge-danger text-red-800 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/50 dark:border-red-800/60',
  red: 'badge-error text-red-800 bg-red-50 border-red-200 dark:text-red-300 dark:bg-red-950/50 dark:border-red-800/60',
  rose: 'badge-error text-rose-800 bg-rose-50 border-rose-200 dark:text-rose-300 dark:bg-rose-950/50 dark:border-rose-800/60',
  info: 'badge-info text-blue-800 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/50 dark:border-blue-800/60',
  blue: 'badge-info text-blue-800 bg-blue-50 border-blue-200 dark:text-blue-300 dark:bg-blue-950/50 dark:border-blue-800/60',
  purple: 'badge-purple text-purple-800 bg-purple-50 border-purple-200 dark:text-purple-300 dark:bg-purple-950/50 dark:border-purple-800/60',
  gray: 'badge-neutral text-gray-800 bg-gray-100 border-gray-200 dark:text-gray-200 dark:bg-gray-800/60 dark:border-gray-700',
  slate: 'badge-neutral text-slate-800 bg-slate-100 border-slate-200 dark:text-slate-200 dark:bg-slate-800/60 dark:border-slate-700',
  neutral: 'badge-neutral text-gray-800 bg-gray-100 border-gray-200 dark:text-gray-200 dark:bg-gray-800/60 dark:border-gray-700',
};

/** High-contrast WCAG AA accessible Badge component. Inherits font family and ensures >=12px font size. */
export function Badge({ color = 'gray', className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'badge inline-flex items-center gap-1 px-2.5 py-0.5 rounded font-semibold text-xs leading-normal tracking-wide whitespace-nowrap border font-inherit',
        COLOR_CLASSES[color] ?? COLOR_CLASSES.neutral,
        `badge-${color}`,
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

