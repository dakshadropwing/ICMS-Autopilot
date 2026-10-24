'use client';
import React from 'react';
import { createPortal } from 'react-dom';
import { motion, MotionConfig } from 'framer-motion';

/** Lime marker bar on the right edge of the active rail item; slides between items via layoutId. */
export function RailMarker({ group }: { group: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.span
        layoutId={`glass-rail-marker-${group}`}
        aria-hidden
        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
        style={{
          position: 'absolute', right: -8, top: '50%', marginTop: -11, width: 4, height: 22,
          borderRadius: '4px 0 0 4px', background: '#A3E635', boxShadow: '0 0 12px rgba(163,230,53,0.85)',
        }}
      />
    </MotionConfig>
  );
}

export type RailTipState = { label: string; top: number; left: number } | null;

/** Fixed-position label shown next to a rail icon (the nav scrolls, so a CSS tooltip would be clipped). */
export function RailTip({ tip }: { tip: RailTipState }) {
  if (!tip) return null;
  // portal: the sidebar has backdrop-filter, which would turn it into the containing block of fixed children
  return createPortal(
    <div className="glass-rail-tip" role="presentation" style={{ top: tip.top, left: tip.left }}>{tip.label}</div>,
    document.body,
  );
}
