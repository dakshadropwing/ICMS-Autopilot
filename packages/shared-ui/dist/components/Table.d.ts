import React from 'react';
export interface SortState<K extends string> {
    key: K;
    dir: 'asc' | 'desc';
}
export interface SortableThProps<K extends string> {
    label: string;
    sortKey: K;
    sort: SortState<K> | null;
    onSort: (key: K) => void;
    align?: 'left' | 'right';
    className?: string;
}
/** <th> that toggles asc/desc/none on click and shows the matching arrow with WCAG AA assistive contrast. */
export declare function SortableTh<K extends string>({ label, sortKey, sort, onSort, align, className }: SortableThProps<K>): React.JSX.Element;
export interface DataTableCardProps {
    children: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
}
/** Wraps .table-card / .data-table — the unified card+table+footer shell with layout overlap prevention. */
export declare function DataTableCard({ children, footer, className }: DataTableCardProps): React.JSX.Element;
/** Full-width empty-state row for an otherwise-empty <tbody>. */
export declare function TableEmptyRow({ colSpan, children, className }: {
    colSpan: number;
    children: React.ReactNode;
    className?: string;
}): React.JSX.Element;
//# sourceMappingURL=Table.d.ts.map