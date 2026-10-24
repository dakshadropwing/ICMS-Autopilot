import React from 'react';

export type DonutSlice = { label: string; value: number; color: string };

/** Donut + legend. Slices animate in via stroke-dasharray (pathLength 100). */
export function Donut({ slices, centerValue, centerLabel }: { slices: DonutSlice[]; centerValue: string; centerLabel: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  let acc = 0;
  const r = 15.9155;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: 168, height: 168, flexShrink: 0 }}>
        <svg viewBox="0 0 36 36" width="168" height="168" role="img" aria-label={`${centerLabel}: ${centerValue}`} style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="18" cy="18" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
          {total > 0 && slices.filter(s => s.value > 0).map((s, i) => {
            const pct = (s.value / total) * 100;
            const gap = pct > 4 ? 1.2 : 0;
            const el = (
              <circle
                key={s.label} className="glass-seg" cx="18" cy="18" r={r} fill="none"
                stroke={s.color} strokeWidth="4" strokeLinecap="butt" pathLength={100}
                strokeDashoffset={-acc}
                style={{ ['--da' as string]: `${Math.max(pct - gap, 0.5)} ${100 - Math.max(pct - gap, 0.5)}`, ['--gi' as string]: i,
                  strokeDasharray: `${Math.max(pct - gap, 0.5)} ${100 - Math.max(pct - gap, 0.5)}`, filter: `drop-shadow(0 0 2px ${s.color}88)` }}
              />
            );
            acc += pct;
            return el;
          })}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: 28, fontWeight: 800, color: '#fff', lineHeight: 1 }}>{centerValue}</span>
          <span style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 4 }}>{centerLabel}</span>
        </div>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10, minWidth: 130 }}>
        {slices.map(s => (
          <li key={s.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-2)' }}>
            <span aria-hidden style={{ width: 10, height: 10, borderRadius: 4, background: s.color, boxShadow: `0 0 8px ${s.color}99`, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{s.label}</span>
            <strong style={{ color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{s.value}</strong>
            <span style={{ color: 'var(--text-3)', width: 38, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
              {total ? `${Math.round((s.value / total) * 100)}%` : '—'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
