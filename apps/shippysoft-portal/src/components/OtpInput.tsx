'use client';

import React, { useRef, useEffect } from 'react';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  autoFocus?: boolean;
  id?: string;
  hasError?: boolean;
}

export default function OtpInput({
  value = '',
  onChange,
  onComplete,
  disabled = false,
  autoFocus = true,
  id = 'otp-input',
  hasError = false,
}: OtpInputProps) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Split value into array of 6 characters
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  // Auto focus first empty input on mount
  useEffect(() => {
    if (autoFocus && inputRefs.current[0] && !disabled) {
      const firstEmptyIndex = digits.findIndex((d) => !d);
      const focusIndex = firstEmptyIndex === -1 ? 0 : firstEmptyIndex;
      inputRefs.current[focusIndex]?.focus();
    }
  }, []);

  const handleInputChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value.replace(/\D/g, '');
    if (!rawVal) {
      // User deleted character
      const newDigits = [...digits];
      newDigits[index] = '';
      const updated = newDigits.join('');
      onChange(updated);
      return;
    }

    // If pasted or multi-char input (e.g. mobile OTP auto-fill)
    if (rawVal.length > 1) {
      const pastedDigits = rawVal.slice(0, 6).split('');
      const newDigits = [...digits];
      for (let i = 0; i < 6; i++) {
        if (i >= index && pastedDigits[i - index] !== undefined) {
          newDigits[i] = pastedDigits[i - index];
        }
      }
      const updated = newDigits.join('').slice(0, 6);
      onChange(updated);
      const nextFocus = Math.min(index + rawVal.length, 5);
      inputRefs.current[nextFocus]?.focus();
      if (updated.length === 6 && onComplete) {
        onComplete(updated);
      }
      return;
    }

    // Single digit entry
    const newDigits = [...digits];
    newDigits[index] = rawVal[rawVal.length - 1]; // take latest char
    const updated = newDigits.join('').slice(0, 6);
    onChange(updated);

    // Auto-advance to next box
    if (index < 5 && rawVal) {
      inputRefs.current[index + 1]?.focus();
    }

    if (updated.length === 6 && onComplete) {
      onComplete(updated);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        // Current is empty, backspace into previous box
        e.preventDefault();
        const newDigits = [...digits];
        newDigits[index - 1] = '';
        onChange(newDigits.join(''));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;

    onChange(pasted);
    const focusTarget = Math.min(pasted.length, 5);
    inputRefs.current[focusTarget]?.focus();

    if (pasted.length === 6 && onComplete) {
      onComplete(pasted);
    }
  };

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      className="flex items-center justify-between gap-1.5 sm:gap-2.5 w-full max-w-[360px] mx-auto py-1"
    >
      {digits.map((digit, index) => {
        const isFocused = false; // standard CSS focus-visible handles this
        const isFilled = !!digit;

        return (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            id={index === 0 ? id : undefined}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6} // Allows mobile auto-fill on any box
            value={digit}
            onChange={(e) => handleInputChange(index, e)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.target.select()}
            disabled={disabled}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${index + 1} of 6`}
            className={`
              w-11 h-13 sm:w-12 sm:h-14 flex-1 min-w-[38px] max-w-[50px]
              text-center font-mono text-xl sm:text-2xl font-bold
              rounded-xl border-2 transition-all duration-150 outline-none
              ${
                hasError
                  ? 'border-red-400 bg-red-50 text-red-900 focus:border-red-600 focus:ring-4 focus:ring-red-500/15'
                  : isFilled
                  ? 'border-brand bg-[var(--brand-light)] text-[var(--brand-dark)] shadow-xs'
                  : 'border-hairline bg-[#F9FBF9] text-ink hover:bg-white hover:border-brand/40 focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/20'
              }
              ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-text'}
            `}
          />
        );
      })}
    </div>
  );
}
