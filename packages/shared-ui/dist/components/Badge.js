import { jsx as _jsx } from "react/jsx-runtime";
import { cn } from '../utils/cn';
/** Wraps the .badge / .badge-{color} classes from globals.css. */
export function Badge({ color = 'gray', className, children, ...props }) {
    return (_jsx("span", { className: cn('badge', `badge-${color}`, className), ...props, children: children }));
}
//# sourceMappingURL=Badge.js.map