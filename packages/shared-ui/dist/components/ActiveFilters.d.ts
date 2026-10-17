import React from 'react';
export interface FilterChipProps {
    label: string;
    onRemove: () => void;
}
/** A single removable "Name: foo" chip inside an ActiveFilters bar. */
export declare function FilterChip({ label, onRemove }: FilterChipProps): React.JSX.Element;
export interface ActiveFiltersProps {
    count: number;
    onClearAll: () => void;
    children: React.ReactNode;
}
/** Bar of active-filter chips with a count label and a "Clear all" action. Renders nothing when count is 0. */
export declare function ActiveFilters({ count, onClearAll, children }: ActiveFiltersProps): React.JSX.Element;
//# sourceMappingURL=ActiveFilters.d.ts.map