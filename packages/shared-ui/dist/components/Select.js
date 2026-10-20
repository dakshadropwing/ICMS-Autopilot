'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../utils/cn';
/** Wraps the .input class with a consistent chevron — native <select>, styled to match Input. */
export const Select = React.forwardRef(({ className, children, ...props }, ref) => (_jsxs("div", { className: "relative shrink-0", children: [_jsx("select", { ref: ref, className: cn('input h-10 text-sm pr-8 appearance-none cursor-pointer font-semibold focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600', className), ...props, children: children }), _jsx(ChevronDown, { size: 14, className: "absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none" })] })));
Select.displayName = 'Select';
//# sourceMappingURL=Select.js.map