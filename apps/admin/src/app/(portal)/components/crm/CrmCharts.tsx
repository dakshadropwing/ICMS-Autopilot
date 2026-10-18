'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@uniex/shared-ui';
import { niceScale } from './crmMetrics';

/* Dependency-free SVG charts. Colours come from Tailwind classes so they follow light/dark. */

export type ChartTone = 'brand' | 'sky' | 'violet' | 'amber' | 'orange' | 'emerald' | 'rose' | 'teal' | 'slate';

interface ChartToneClasses {
  stroke: string;
  fill: string;
  dot: string;
  swatch: string;
}

export const CHART_TONES: Record<ChartTone, ChartToneClasses> = {
  brand: {
    stroke: 'stroke-[var(--brand-primary)] dark:stroke-emerald-400',
    fill: 'fill-[var(--brand-primary)]/15 dark:fill-emerald-400/15',
    dot: 'fill-[var(--brand-primary)] dark:fill-emerald-400',
    swatch: 'bg-[var(--brand-primary)] dark:bg-emerald-400',
  },
  sky: { stroke: 'stroke-sky-500', fill: 'fill-sky-500/15', dot: 'fill-sky-500', swatch: 'bg-sky-500' },
  violet: { stroke: 'stroke-violet-500', fill: 'fill-violet-500/15', dot: 'fill-violet-500', swatch: 'bg-violet-500' },
  amber: { stroke: 'stroke-amber-500', fill: 'fill-amber-500/15', dot: 'fill-amber-500', swatch: 'bg-amber-500' },
  orange: { stroke: 'stroke-orange-500', fill: 'fill-orange-500/15', dot: 'fill-orange-500', swatch: 'bg-orange-500' },
  emerald: { stroke: 'stroke-emerald-500', fill: 'fill-emerald-500/15', dot: 'fill-emerald-500', swatch: 'bg-emerald-500' },
  rose: { stroke: 'stroke-rose-500', fill: 'fill-rose-500/15', dot: 'fill-rose-500', swatch: 'bg-rose-500' },
  teal: { stroke: 'stroke-teal-500', fill: 'fill-teal-500/15', dot: 'fill-teal-500', swatch: 'bg-teal-500' },
  slate: {
    stroke: 'stroke-slate-400 dark:stroke-slate-500',
    fill: 'fill-slate-400/15',
    dot: 'fill-slate-400',
    swatch: 'bg-slate-400 dark:bg-slate-500',
  },
};

function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

type Point = [number, number];

/** Smooth line through points. Control points share each endpoint's y, so the curve never overshoots. */
function smoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

/* ── Sparkline ──────────────────────────────────────────────────────────── */

export function Sparkline({ values, tone, className }: { values: number[]; tone: ChartTone; className?: string }) {
  const w = 72;
  const h = 28;
  const max = Math.max(...values);
  if (values.length < 2 || max <= 0) return null;
  const pad = 3;
  const points: Point[] = values.map((v, i) => [
    pad + (i * (w - pad * 2)) / (values.length - 1),
    h - pad - (v / max) * (h - pad * 2),
  ]);
  const line = smoothPath(points);
  const last = points[points.length - 1];
  const t = CHART_TONES[tone];
  return (
    <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={cn('shrink-0 overflow-visible', className)}>
      <path d={`${line} L${last[0]},${h} L${points[0][0]},${h} Z`} className={t.fill} />
      <path d={line} fill="none" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={t.stroke} />
      <circle cx={last[0]} cy={last[1]} r={2.5} className={cn(t.dot, 'stroke-[var(--bg-card)]')} strokeWidth={1.5} />
    </svg>
  );
}

/* ── Interactive trend chart ────────────────────────────────────────────── */

export interface TrendSeries {
  key: string;
  label: string;
  tone: ChartTone;
  values: number[];
  /** Fill the area under the line. */
  area?: boolean;
  format: (value: number) => string;
}

interface TrendChartProps {
  labels: string[];
  series: TrendSeries[];
  yFormat: (value: number) => string;
  /** Keep the y axis on whole numbers (counts). */
  integer?: boolean;
  height?: number;
  ariaLabel: string;
  /** Extra tooltip row for the hovered index. */
  extra?: (index: number) => ReactNode;
}

const PAD = { l: 46, r: 12, t: 14, b: 26 };

export function TrendChart({ labels, series, yFormat, integer = false, height = 224, ariaLabel, extra }: TrendChartProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const n = labels.length;
  const innerW = Math.max(0, width - PAD.l - PAD.r);
  const innerH = height - PAD.t - PAD.b;
  const band = n > 0 ? innerW / n : 0;
  const maxValue = Math.max(0, ...series.flatMap((s) => s.values));
  const { max, step } = niceScale(maxValue, 5, integer ? 1 : 0);
  const tickCount = step > 0 ? Math.round(max / step) : 0;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => i * step);
  const x = (i: number) => PAD.l + band * (i + 0.5);
  const y = (v: number) => PAD.t + innerH - (max > 0 ? (v / max) * innerH : 0);
  const baseline = PAD.t + innerH;
  const labelEvery = n > 8 ? 2 : 1;

  const indexFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const i = Math.floor((event.clientX - rect.left - PAD.l) / band);
    return Math.min(n - 1, Math.max(0, i));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') setActive((a) => Math.min(n - 1, (a ?? -1) + 1));
    else if (event.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? n) - 1));
    else if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(n - 1);
    else if (event.key === 'Escape') setActive(null);
    else return;
    event.preventDefault();
  };

  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active) - 84, 0), Math.max(0, width - 168));

  return (
    <div
      ref={wrapRef}
      className="relative rounded-lg outline-offset-2"
      style={{ height }}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      aria-label={`${ariaLabel}. Use left and right arrow keys to read each point.`}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="touch-none select-none"
          onPointerMove={(e) => setActive(indexFromPointer(e))}
          onPointerDown={(e) => setActive(indexFromPointer(e))}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} className="stroke-[var(--border-soft)]" strokeWidth={1} />
              <text x={PAD.l - 8} y={y(t) + 3} textAnchor="end" className="fill-[var(--text-subtle)] text-[10px] tabular-nums">
                {yFormat(t)}
              </text>
            </g>
          ))}

          {active !== null && (
            <rect x={PAD.l + band * active} y={PAD.t} width={band} height={innerH} className="fill-[var(--bg-hover)]" rx={6} />
          )}

          {labels.map((label, i) =>
            i % labelEvery === 0 ? (
              <text
                key={`${label}-${i}`}
                x={x(i)}
                y={height - 7}
                textAnchor="middle"
                className={cn(
                  'text-[10px] transition-colors',
                  active === i ? 'fill-[var(--text-primary)] font-semibold' : 'fill-[var(--text-subtle)]',
                )}
              >
                {label}
              </text>
            ) : null,
          )}

          {series.map((s) => {
            const points: Point[] = s.values.map((v, i) => [x(i), y(v)]);
            const line = smoothPath(points);
            const t = CHART_TONES[s.tone];
            const drawKey = `${s.key}:${s.values.join(',')}`;
            return (
              <g key={s.key}>
                {s.area && points.length > 1 && (
                  <path
                    key={`${drawKey}:area`}
                    d={`${line} L${points[points.length - 1][0]},${baseline} L${points[0][0]},${baseline} Z`}
                    className={cn(t.fill, 'chart-fade')}
                  />
                )}
                <path
                  key={`${drawKey}:line`}
                  d={line}
                  pathLength={1}
                  fill="none"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={cn(t.stroke, 'chart-draw')}
                />
                {points.map(([px, py], i) => (
                  <circle
                    key={i}
                    cx={px}
                    cy={py}
                    r={active === i ? 5 : 2.75}
                    strokeWidth={2}
                    className={cn(t.dot, 'stroke-[var(--bg-card)] transition-[r] duration-150')}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      )}

      {active !== null && width > 0 && (
        <div
          role="status"
          className="pointer-events-none absolute top-1 z-10 w-[168px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] px-3 py-2 text-xs shadow-lg"
          style={{ left: tipLeft }}
        >
          <div className="mb-1.5 font-semibold text-[var(--text-primary)]">{labels[active]}</div>
          <ul className="space-y-1">
            {series.map((s) => (
              <li key={s.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-[var(--text-subtle)]">
                  <span className={cn('size-2 rounded-full', CHART_TONES[s.tone].swatch)} aria-hidden="true" />
                  {s.label}
                </span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">{s.format(s.values[active])}</span>
              </li>
            ))}
          </ul>
          {extra && <div className="mt-1.5 border-t border-[var(--border-soft)] pt-1.5">{extra(active)}</div>}
        </div>
      )}

      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            {series.map((s) => (
              <th key={s.key} scope="col">{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, i) => (
            <tr key={`${label}-${i}`}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.key}>{s.format(s.values[i])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Donut with outside labels ──────────────────────────────────────────── */

/** Soft pastel fills for the donut, readable on both the light and dark canvas. */
const DONUT_STROKE: Record<ChartTone, string> = {
  brand: 'stroke-emerald-500',
  sky: 'stroke-sky-400',
  violet: 'stroke-violet-400',
  amber: 'stroke-amber-300',
  orange: 'stroke-orange-400',
  emerald: 'stroke-emerald-400',
  rose: 'stroke-rose-400',
  teal: 'stroke-teal-400',
  slate: 'stroke-slate-400',
};

const DONUT_SWATCH: Record<ChartTone, string> = {
  brand: 'bg-emerald-500',
  sky: 'bg-sky-400',
  violet: 'bg-violet-400',
  amber: 'bg-amber-300',
  orange: 'bg-orange-400',
  emerald: 'bg-emerald-400',
  rose: 'bg-rose-400',
  teal: 'bg-teal-400',
  slate: 'bg-slate-400',
};

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  tone: ChartTone;
  /** Segments without a destination are labelled but not clickable. */
  disabled?: boolean;
}

interface DonutChartProps {
  segments: DonutSegment[];
  activeKey: string | null;
  onActiveChange: (key: string | null) => void;
  onSelect: (key: string) => void;
  /** Centre text when nothing is hovered. */
  centerValue: string;
  centerLabel: string;
  height?: number;
}

const ELBOW = 26;
/** Horizontal room kept for the text of an outside label. */
const LABEL_TEXT = 62;
const LABEL_LINE = 15;
const MIN_RADIUS = 52;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, Math.max(1, max - 1))}…` : text);

interface Placed {
  segment: DonutSegment;
  pct: number;
  start: Point;
  elbow: Point;
  end: Point;
  side: 1 | -1;
}

export function DonutChart({
  segments,
  activeKey,
  onActiveChange,
  onSelect,
  centerValue,
  centerLabel,
  height = 248,
}: DonutChartProps) {
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const active = segments.find((s) => s.key === activeKey) ?? null;

  // Outside labels need ~90px of room per side; narrower panels fall back to a legend under the ring.
  const labelled = width / 2 - (ELBOW + LABEL_TEXT) >= MIN_RADIUS;
  const radius = Math.max(
    MIN_RADIUS,
    Math.min(height / 2 - 16, labelled ? width / 2 - (ELBOW + LABEL_TEXT) : Math.max(MIN_RADIUS, width / 2 - 8)),
  );
  const thickness = Math.round(radius * 0.42);
  const mid = radius - thickness / 2;
  const cx = width / 2;
  const cy = height / 2;
  const circumference = 2 * Math.PI * mid;
  const gap = segments.length > 1 ? 2.5 : 0;
  const textRoom = width / 2 - (radius + ELBOW) - 6;
  const oneLine = textRoom >= 92;
  const maxChars = Math.max(4, Math.floor((oneLine ? textRoom - 36 : textRoom) / 6.2));

  // Leader lines: from the ring edge, out along the slice's angle, then across to the label.
  const placed: Placed[] = [];
  let cumulative = 0;
  for (const segment of segments) {
    const frac = total > 0 ? segment.value / total : 0;
    const theta = -Math.PI / 2 + 2 * Math.PI * (cumulative + frac / 2);
    cumulative += frac;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const side: 1 | -1 = cos >= 0 ? 1 : -1;
    placed.push({
      segment,
      pct: Math.round(frac * 100),
      side,
      start: [cx + (radius + 3) * cos, cy + (radius + 3) * sin],
      elbow: [cx + (radius + 14) * cos, cy + (radius + 14) * sin],
      end: [cx + side * (radius + ELBOW), cy + (radius + 14) * sin],
    });
  }
  // Keep labels on each side from overlapping.
  for (const side of [1, -1] as const) {
    const column = placed.filter((p) => p.side === side).sort((a, b) => a.end[1] - b.end[1]);
    column.forEach((p, i) => {
      const minY = i === 0 ? 12 : column[i - 1].end[1] + LABEL_LINE * (oneLine ? 1 : 2.6);
      p.end[1] = Math.max(p.end[1], minY);
    });
    for (let i = column.length - 1; i >= 0; i--) {
      const maxY = i === column.length - 1 ? height - 12 : column[i + 1].end[1] - LABEL_LINE * (oneLine ? 1 : 2.6);
      column[i].end[1] = Math.min(column[i].end[1], maxY);
    }
  }

  let offset = 0;
  return (
    <div ref={wrapRef} className="w-full">
      <div className="relative" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="group" aria-label="Lead sources">
            <g transform={`rotate(-90 ${cx} ${cy})`}>
              <circle cx={cx} cy={cy} r={mid} fill="none" strokeWidth={thickness} className="stroke-[var(--border-soft)]" />
              {segments.map((s) => {
                const len = total > 0 ? (s.value / total) * circumference : 0;
                const dash = Math.max(len - gap, 0.5);
                const start = offset;
                offset += len;
                const isActive = activeKey === s.key;
                return (
                  <circle
                    key={s.key}
                    cx={cx}
                    cy={cy}
                    r={mid}
                    fill="none"
                    strokeWidth={isActive ? thickness + 8 : thickness}
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    strokeDashoffset={-(start + gap / 2)}
                    className={cn(
                      DONUT_STROKE[s.tone],
                      'transition-[stroke-width,opacity] duration-200',
                      !s.disabled && 'cursor-pointer',
                      activeKey !== null && !isActive && 'opacity-40',
                    )}
                    onPointerEnter={() => onActiveChange(s.key)}
                    onPointerLeave={() => onActiveChange(null)}
                    onClick={() => !s.disabled && onSelect(s.key)}
                  />
                );
              })}
            </g>

            {labelled &&
              placed.map(({ segment, pct, start, elbow, end, side }) => {
                const isActive = activeKey === segment.key;
                const textX = end[0] + side * 5;
                const anchor = side === 1 ? 'start' : 'end';
                const name = clip(segment.label, maxChars);
                const text = cn(
                  'text-xs transition-colors',
                  isActive ? 'fill-[var(--text-primary)] font-semibold' : 'fill-[var(--text-secondary)]',
                );
                return (
                  <g
                    key={segment.key}
                    role="button"
                    tabIndex={segment.disabled ? -1 : 0}
                    aria-label={`${segment.label}: ${segment.value} leads, ${pct}%`}
                    className={cn('outline-none', !segment.disabled && 'cursor-pointer')}
                    onPointerEnter={() => onActiveChange(segment.key)}
                    onPointerLeave={() => onActiveChange(null)}
                    onFocus={() => onActiveChange(segment.key)}
                    onBlur={() => onActiveChange(null)}
                    onClick={() => !segment.disabled && onSelect(segment.key)}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !segment.disabled) {
                        e.preventDefault();
                        onSelect(segment.key);
                      }
                    }}
                  >
                    <polyline
                      points={`${start[0]},${start[1]} ${elbow[0]},${elbow[1]} ${end[0]},${end[1]}`}
                      fill="none"
                      strokeWidth={1}
                      className={isActive ? 'stroke-[var(--text-primary)]' : 'stroke-[var(--text-muted)]'}
                    />
                    {oneLine ? (
                      <text x={textX} y={end[1]} textAnchor={anchor} dominantBaseline="middle" className={text}>
                        {name}: {pct}%
                      </text>
                    ) : (
                      <>
                        <text x={textX} y={end[1] - 7} textAnchor={anchor} dominantBaseline="middle" className={text}>
                          {name}
                        </text>
                        <text
                          x={textX}
                          y={end[1] + 7}
                          textAnchor={anchor}
                          dominantBaseline="middle"
                          className={cn('text-[11px] tabular-nums', isActive ? 'fill-[var(--text-primary)]' : 'fill-[var(--text-subtle)]')}
                        >
                          {pct}%
                        </text>
                      </>
                    )}
                    {/* Wider invisible target so the thin line and text are easy to hover. */}
                    <rect
                      x={Math.min(textX, side === 1 ? textX : textX - textRoom)}
                      y={end[1] - 12}
                      width={Math.max(textRoom, 40)}
                      height={24}
                      fill="transparent"
                    />
                  </g>
                );
              })}
          </svg>
        )}
        {width > 0 && (
          <div
            className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center text-center"
            style={{ left: cx, top: cy, width: Math.max(0, (radius - thickness) * 2 - 10) }}
          >
            <span className="text-xl font-semibold leading-none tabular-nums tracking-tight text-[var(--text-primary)]">
              {active ? active.value.toLocaleString('en-IN') : centerValue}
            </span>
            <span className="mt-1 max-w-full truncate text-[10px] text-[var(--text-subtle)]">
              {active ? active.label : centerLabel}
            </span>
          </div>
        )}
      </div>

      {width > 0 && !labelled && (
        <ul className="mt-3">
          {segments.map((s) => (
            <li key={s.key}>
              <button
                type="button"
                disabled={s.disabled}
                onClick={() => onSelect(s.key)}
                onPointerEnter={() => onActiveChange(s.key)}
                onPointerLeave={() => onActiveChange(null)}
                onFocus={() => onActiveChange(s.key)}
                onBlur={() => onActiveChange(null)}
                className={cn(
                  '-mx-2 flex w-[calc(100%+1rem)] items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors',
                  !s.disabled && 'cursor-pointer',
                  activeKey === s.key ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]',
                )}
              >
                <span className={cn('size-2.5 shrink-0 rounded-full', DONUT_SWATCH[s.tone])} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">{s.label}</span>
                <span className="shrink-0 tabular-nums text-[var(--text-subtle)]">
                  <span className="font-semibold text-[var(--text-primary)]">{s.value}</span> ·{' '}
                  {total > 0 ? Math.round((s.value / total) * 100) : 0}%
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
