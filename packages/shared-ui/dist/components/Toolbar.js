import { jsx as _jsx } from "react/jsx-runtime";
/** Wraps .toolbar / .toolbar-left / .toolbar-right from globals.css — the row above a data table. */
export function Toolbar({ children }) {
    return _jsx("div", { className: "toolbar", children: children });
}
export function ToolbarLeft({ children }) {
    return _jsx("div", { className: "toolbar-left", children: children });
}
export function ToolbarRight({ children }) {
    return _jsx("div", { className: "toolbar-right", children: children });
}
//# sourceMappingURL=Toolbar.js.map