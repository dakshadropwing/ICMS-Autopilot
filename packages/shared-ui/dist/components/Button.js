'use client';
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';
const VARIANT_CLASS = {
    primary: 'btn-primary',
    outline: 'btn-outline',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
    icon: 'btn-icon',
};
/** Wraps the .btn-* classes from globals.css so every button in the app shares one shape/motion contract. */
export const Button = React.forwardRef(({ variant = 'primary', loading = false, className, disabled, children, ...props }, ref) => {
    return (_jsxs("button", { ref: ref, className: cn(VARIANT_CLASS[variant], className), disabled: disabled || loading, "aria-busy": loading || undefined, ...props, children: [loading && _jsx(Loader2, { size: 14, className: "animate-spin" }), children] }));
});
Button.displayName = 'Button';
//# sourceMappingURL=Button.js.map