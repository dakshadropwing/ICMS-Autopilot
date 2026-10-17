import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/** Wraps .empty-state / .empty-state-title / .empty-state-desc from globals.css. */
export function EmptyState({ icon: Icon, title, description, action }) {
    return (_jsxs("div", { className: "empty-state", children: [_jsx(Icon, { size: 32, className: "mx-auto text-[var(--border-strong)] mb-3", strokeWidth: 1.5 }), _jsx("div", { className: "empty-state-title", children: title }), description && _jsx("p", { className: "empty-state-desc", children: description }), action] }));
}
//# sourceMappingURL=EmptyState.js.map