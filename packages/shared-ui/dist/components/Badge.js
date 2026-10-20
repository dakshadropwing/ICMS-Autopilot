import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from '../utils/cn';
/** Wraps the .badge / .badge-{color} classes from globals.css with pill radius. */
export function Badge({ color = 'gray', className, children, ...props }) {
    return (_jsx("span", { className: cn('badge rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide', `badge-${color}`, className), ...props, children: children }));
}
//# sourceMappingURL=Badge.js.map