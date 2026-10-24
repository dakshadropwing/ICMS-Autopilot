import React from 'react';

type Props = {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** position in the page entry stagger (60ms per step) */
  index?: number;
  hover?: boolean;
  hero?: boolean;
};

/** Glass surface used by the Glass dashboard. All the glass styling lives in globals.css. */
export function GlassCard({ children, className = '', style, index = 0, hover = true, hero = false }: Props) {
  return (
    <div
      className={`glass-card ${hover ? 'glass-hover' : ''} ${hero ? 'glass-hero' : ''} ${className}`}
      style={{ ['--i' as string]: index, ...style }}
    >
      {children}
    </div>
  );
}
