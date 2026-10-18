import React from 'react';
import { cn } from '../utils/cn';

export type BadgeColor = 'blue' | 'green' | 'emerald' | 'red' | 'rose' | 'amber' | 'orange' | 'gray' | 'slate' | 'neutral' | 'purple';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  color?: BadgeColor;
}

/** Wraps the .badge / .badge-{color} classes from globals.css. */
export function Badge({ color = 'gray', className, children, ...props }: BadgeProps) {
  return (
    <span className={cn('badge', `badge-${color}`, className)} {...props}>
      {children}
    </span>
  );
}
