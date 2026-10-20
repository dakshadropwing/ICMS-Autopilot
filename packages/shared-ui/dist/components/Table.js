'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { cn } from '../utils/cn';
/** <th> that toggles asc/desc/none on click and shows the matching arrow with WCAG AA assistive contrast. */
export function SortableTh({ label, sortKey, sort, onSort, align = 'left', className }) {
    const active = sort?.key === sortKey;
    return (_jsx("th", { onClick: () => onSort(sortKey), className: cn('is-sortable font-inherit text-xs uppercase font-semibold tracking-wider text-[var(--text-3,#6b7280)] cursor-pointer select-none p-3', align === 'right' && 'text-right', className), children: _jsxs("div", { className: cn('flex items-center gap-1.5', align === 'right' && 'justify-end'), children: [_jsx("span", { children: label }), active ? (sort.dir === 'asc' ? _jsx(ArrowUp, { size: 12, className: "shrink-0 text-[var(--accent,#2c6e35)]" }) : _jsx(ArrowDown, { size: 12, className: "shrink-0 text-[var(--accent,#2c6e35)]" })) : (_jsx(ArrowUpDown, { size: 12, className: "opacity-40 shrink-0" }))] }) }));
}
/** Wraps .table-card / .data-table — the unified card+table+footer shell with layout overlap prevention. */
export function DataTableCard({ children, footer, className }) {
    return (_jsxs("div", { className: cn('table-card panel overflow-hidden font-inherit border border-[var(--border,#e5e7eb)] rounded-lg', className), children: [_jsx("div", { className: "overflow-x-auto w-full", style: { WebkitOverflowScrolling: 'touch' }, children: _jsx("table", { className: "data-table w-full text-sm text-[var(--text-2,#374151)]", children: children }) }), footer && _jsx("div", { className: "table-card__footer p-3 border-t border-[var(--border,#e5e7eb)] bg-[var(--surface-subtle,#f9fafb)]", children: footer })] }));
}
/** Full-width empty-state row for an otherwise-empty <tbody>. */
export function TableEmptyRow({ colSpan, children, className }) {
    return (_jsx("tr", { children: _jsx("td", { colSpan: colSpan, className: cn('cell-empty text-center py-12 text-sm text-[var(--text-4,#9ca3af)] font-inherit', className), children: children }) }));
}
//# sourceMappingURL=Table.js.map