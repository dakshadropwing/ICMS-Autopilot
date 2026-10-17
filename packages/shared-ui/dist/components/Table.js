'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { cn } from '../utils/cn';
/** <th> that toggles asc/desc/none on click and shows the matching arrow — the sort affordance every data table in this app needs. */
export function SortableTh({ label, sortKey, sort, onSort, align = 'left' }) {
    const active = sort?.key === sortKey;
    return (_jsx("th", { onClick: () => onSort(sortKey), className: cn('is-sortable', align === 'right' && 'text-right'), children: _jsxs("div", { className: cn('flex items-center gap-1.5', align === 'right' && 'justify-end'), children: [_jsx("span", { children: label }), active ? (sort.dir === 'asc' ? _jsx(ArrowUp, { size: 12 }) : _jsx(ArrowDown, { size: 12 })) : (_jsx(ArrowUpDown, { size: 12, className: "opacity-40" }))] }) }));
}
/** Wraps .table-card / .data-table from globals.css — the unified card+table+footer shell. */
export function DataTableCard({ children, footer }) {
    return (_jsxs("div", { className: "table-card", children: [_jsx("div", { className: "overflow-x-auto", children: _jsx("table", { className: "data-table", children: children }) }), footer && _jsx("div", { className: "table-card__footer", children: footer })] }));
}
/** Full-width empty-state row for an otherwise-empty <tbody>. */
export function TableEmptyRow({ colSpan, children }) {
    return (_jsx("tr", { children: _jsx("td", { colSpan: colSpan, className: "cell-empty", children: children }) }));
}
//# sourceMappingURL=Table.js.map