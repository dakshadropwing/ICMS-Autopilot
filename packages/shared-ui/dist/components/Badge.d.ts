import React from 'react';
export type BadgeColor = 'blue' | 'green' | 'emerald' | 'red' | 'rose' | 'amber' | 'orange' | 'gray' | 'slate' | 'neutral' | 'purple';
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
    color?: BadgeColor;
}
/** Wraps the .badge / .badge-{color} classes from globals.css with pill radius. */
export declare function Badge({ color, className, children, ...props }: BadgeProps): React.JSX.Element;
//# sourceMappingURL=Badge.d.ts.map