import React from 'react';
import type { LucideIcon } from 'lucide-react';
export interface EmptyStateProps {
    icon: LucideIcon;
    title: string;
    description?: string;
    action?: React.ReactNode;
}
/** Wraps .empty-state / .empty-state-title / .empty-state-desc from globals.css. */
export declare function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps): React.JSX.Element;
//# sourceMappingURL=EmptyState.d.ts.map