import React from 'react';
export type BadgeColor = 'blue' | 'green' | 'red' | 'amber' | 'gray' | 'purple';
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
    color?: BadgeColor;
}
/** Wraps the .badge / .badge-{color} classes from globals.css. */
export declare function Badge({ color, className, children, ...props }: BadgeProps): React.JSX.Element;
//# sourceMappingURL=Badge.d.ts.map