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
}
/** <th> that toggles asc/desc/none on click and shows the matching arrow — the sort affordance every data table in this app needs. */
export declare function SortableTh<K extends string>({ label, sortKey, sort, onSort, align }: SortableThProps<K>): React.JSX.Element;
export interface DataTableCardProps {
    children: React.ReactNode;
    footer?: React.ReactNode;
}
/** Wraps .table-card / .data-table from globals.css — the unified card+table+footer shell. */
export declare function DataTableCard({ children, footer }: DataTableCardProps): React.JSX.Element;
/** Full-width empty-state row for an otherwise-empty <tbody>. */
export declare function TableEmptyRow({ colSpan, children }: {
    colSpan: number;
    children: React.ReactNode;
}): React.JSX.Element;
//# sourceMappingURL=Table.d.ts.map