'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../utils/cn';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement>;

/** Wraps the .input class with a consistent chevron — native <select>, styled to match Input. */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <div className="relative shrink-0">
      <select
        ref={ref}
        className={cn('input h-10 text-sm pr-8 appearance-none cursor-pointer font-semibold focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600', className)}
        {...props}
      >

        {children}
      </select>
      <ChevronDown
        size={14}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
      />
    </div>
  )
);
Select.displayName = 'Select';
