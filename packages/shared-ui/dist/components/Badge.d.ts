import React from 'react';
export type BadgeColor = 'blue' | 'green' | 'emerald' | 'red' | 'rose' | 'amber' | 'orange' | 'gray' | 'slate' | 'neutral' | 'purple' | 'success' | 'warning' | 'error' | 'danger' | 'info';
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
    color?: BadgeColor;
}
/** High-contrast WCAG AA accessible Badge component. Inherits font family and ensures >=12px font size. */
export declare function Badge({ color, className, children, ...props }: BadgeProps): React.JSX.Element;
//# sourceMappingURL=Badge.d.ts.map