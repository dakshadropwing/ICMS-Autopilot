'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Filter, X } from 'lucide-react';
/** A single removable "Name: foo" chip inside an ActiveFilters bar. */
export function FilterChip({ label, onRemove }) {
    return (_jsxs("span", { className: "inline-flex items-center gap-1.5 px-2.5 py-1 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-full text-xs font-medium text-[var(--text-secondary)]", children: [label, _jsx("button", { type: "button", onClick: onRemove, className: "text-[var(--text-muted)] hover:text-red-500 transition-colors", "aria-label": `Remove ${label} filter`, children: _jsx(X, { size: 12 }) })] }));
}
/** Bar of active-filter chips with a count label and a "Clear all" action. Renders nothing when count is 0. */
export function ActiveFilters({ count, onClearAll, children }) {
    if (count === 0)
        return null;
    return (_jsxs("div", { className: "px-4 py-2.5 bg-[var(--bg-page)] border border-[var(--border-default)] rounded-xl flex items-center justify-between flex-wrap gap-2", children: [_jsxs("div", { className: "flex items-center gap-2 flex-wrap", children: [_jsxs("span", { className: "text-xs font-semibold text-[var(--text-muted)] flex items-center gap-1 shrink-0", children: [_jsx(Filter, { size: 12 }), " ", count, " active"] }), children] }), _jsx("button", { type: "button", onClick: onClearAll, className: "text-xs text-[var(--brand-primary)] hover:underline font-semibold shrink-0", children: "Clear all" })] }));
}
//# sourceMappingURL=ActiveFilters.js.map