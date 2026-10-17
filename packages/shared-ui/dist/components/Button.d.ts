import React from 'react';
export type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'icon';
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: ButtonVariant;
    loading?: boolean;
}
/** Wraps the .btn-* classes from globals.css so every button in the app shares one shape/motion contract. */
export declare const Button: React.ForwardRefExoticComponent<ButtonProps & React.RefAttributes<HTMLButtonElement>>;
//# sourceMappingURL=Button.d.ts.map