'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

interface PortalModalProps {
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
  backdropClassName?: string;
}

export default function PortalModal({
  children,
  onClose,
  className = 'flex items-center justify-center p-4',
  backdropClassName = 'bg-black/60 backdrop-blur-xs',
}: PortalModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div className={`fixed inset-0 z-[100] ${className}`}>
      <div
        className={`absolute inset-0 transition-opacity ${backdropClassName}`}
        onClick={onClose}
      />
      <div className="relative z-10 w-full flex justify-center max-h-full">
        {children}
      </div>
    </div>,
    document.body
  );
}
