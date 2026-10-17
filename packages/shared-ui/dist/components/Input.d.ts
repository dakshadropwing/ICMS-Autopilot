import React from 'react';
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
    /** Leading icon (e.g. a Search glyph) — handles its own position and padding. */
    icon?: React.ReactNode;
    error?: boolean;
}
/** Wraps the .input class from globals.css. Pass `icon` for a leading-icon field instead of hand-placing one. */
export declare const Input: React.ForwardRefExoticComponent<InputProps & React.RefAttributes<HTMLInputElement>>;
//# sourceMappingURL=Input.d.ts.map