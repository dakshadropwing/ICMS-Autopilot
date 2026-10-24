'use client';
import React, { useId, useState } from 'react';

export type BarDatum = { label: string; value: number };

const W = 640, H = 250, PAD_L = 40, PAD_R = 12, PAD_T = 14, PAD_B = 30;

/** "2026-05" -> "May"; anything else is shown as given. */
export function shortMonth(m: string): string {
  const hit = /^(\d{4})-(\d{2})/.exec(m);
  if (hit) {
    const d = new Date(Number(hit[1]), Number(hit[2]) - 1, 1);
    return d.toLocaleString('en-US', { month: 'short' });
  }
  return m;
}

/** Gradient bar chart in plain SVG: bars grow in, pill tooltip on hover/focus. */
export function BarChart({ data, unit = '' }: { data: BarDatum[]; unit?: string }) {
  const gid = useId().replace(/:/g, '');
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map(d => d.value));
  // round the axis up to a "nice" number
  const mag = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / mag) * mag;
  const innerW = W - PAD_L - PAD_R, innerH = H - PAD_T - PAD_B;
  const slot = innerW / Math.max(1, data.length);
  const bw = Math.min(46, slot * 0.58);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const geo = data.map((d, i) => {
    const h = (d.value / top) * innerH;
    return { x: PAD_L + slot * i + (slot - bw) / 2, y: PAD_T + innerH - h, h, cx: PAD_L + slot * i + slot / 2 };
  });
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Bar chart" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8B8BFF" />
            <stop offset="55%" stopColor="#5B5BF0" />
            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        {ticks.map(t => {
          const y = PAD_T + innerH - t * innerH;
          return (
            <g key={t}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray={t === 0 ? undefined : '3 5'} />
              <text x={PAD_L - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#9AA3C7">{Math.round(top * t)}</text>
            </g>
          );
        })}
        {data.map((d, i) => (
          <g key={d.label + i}>
            <rect x={geo[i].cx - slot / 2} y={PAD_T} width={slot} height={innerH} fill="transparent"
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} />
            <rect
              className="glass-bar" style={{ ['--gi' as string]: i }}
              x={geo[i].x} y={geo[i].y} width={bw} height={Math.max(geo[i].h, 2)} rx={Math.min(10, bw / 2)}
              fill={`url(#${gid})`} opacity={active === null || active === i ? 1 : 0.55}
              tabIndex={0} role="img" aria-label={`${d.label}: ${d.value}${unit}`}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)} onBlur={() => setActive(null)}
            />
            <text x={geo[i].cx} y={H - 8} textAnchor="middle" fontSize="12" fill={active === i ? '#FFFFFF' : '#AEB4D6'} fontWeight={active === i ? 700 : 500}>
              {shortMonth(d.label)}
            </text>
          </g>
        ))}
      </svg>
      {active !== null && (
        <div
          style={{
            position: 'absolute', pointerEvents: 'none', transform: 'translate(-50%, -100%)',
            left: `${(geo[active].cx / W) * 100}%`, top: `${(Math.max(geo[active].y - 8, 24) / H) * 100}%`,
            padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap',
            background: 'rgba(16,20,48,0.94)', border: '1px solid rgba(255,255,255,0.18)',
            boxShadow: '0 8px 24px rgba(2,4,20,0.6), 0 0 18px rgba(91,91,240,0.5)',
          }}
        >
          {data[active].value.toLocaleString('en-IN')}{unit}
        </div>
      )}
    </div>
  );
}
