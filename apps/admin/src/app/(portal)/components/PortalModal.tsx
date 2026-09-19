'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export interface PortalModalProps {
  children: React.ReactNode;
  isOpen?: boolean;
  onClose?: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  maxWidth?: string;
  className?: string;
  backdropClassName?: string;
}

export default function PortalModal({
  children,
  isOpen = true,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-md',
  className = 'flex items-center justify-center p-4',
  backdropClassName = 'bg-slate-900/60 backdrop-blur-xs',
}: PortalModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!mounted || typeof document === 'undefined' || !isOpen) return null;

  return createPortal(
    <div className={`fixed inset-0 z-[100] ${className}`}>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 transition-opacity ${backdropClassName}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Dialog content */}
      {title ? (
        <div
          role="dialog"
          aria-modal="true"
          className={`relative z-10 w-full ${maxWidth} bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] my-auto`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{title}</h3>
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            )}
          </div>
          <div className="p-5 overflow-y-auto">
            {children}
          </div>
        </div>
      ) : (
        <div className="relative z-10 w-full flex justify-center max-h-full" onClick={(e) => e.stopPropagation()}>
          {children}
        </div>
      )}
    </div>,
    document.body
  );
}

