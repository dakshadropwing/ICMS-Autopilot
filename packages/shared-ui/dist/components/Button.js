'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';
const VARIANT_CLASS = {
    primary: 'btn-primary',
    secondary: 'btn-outline bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10',
    outline: 'btn-outline',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
    icon: 'btn-icon',
};
const SIZE_CLASS = {
    sm: 'text-xs px-2.5 py-1 min-h-[30px]',
    md: 'text-sm px-3.5 py-2 min-h-[38px]',
    lg: 'text-base px-5 py-2.5 min-h-[44px]',
    icon: 'p-2 min-h-[36px] min-w-[36px]',
};
/** Wraps the .btn-* classes from globals.css so every button in the app shares one shape/motion contract. */
export const Button = React.forwardRef(({ variant = 'primary', size, loading = false, className, disabled, children, ...props }, ref) => {
    return (_jsxs("button", { ref: ref, className: cn(VARIANT_CLASS[variant], size && SIZE_CLASS[size], className), disabled: disabled || loading, "aria-busy": loading || undefined, ...props, children: [loading && _jsx(Loader2, { size: 14, className: "animate-spin" }), children] }));
});
Button.displayName = 'Button';
//# sourceMappingURL=Button.js.map