'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  ArrowUpRight,
  Bell,
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  IndianRupee,
  Layers,
  type LucideIcon,
  Mail,
  MessageCircle,
  Phone,
  PieChart,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';
import type { CRMDashboardStats, CRMFollowUp, CRMLead } from '@/lib/api';
import { Sparkline } from './CrmCharts';
import {
  daysFromToday,
  formatDay,
  relativeDay,
  trendDelta,
  type Delta,
  type MonthBucket,
} from './crmMetrics';

/* ── Formatting ─────────────────────────────────────────────────────────── */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
export const num = new Intl.NumberFormat('en-IN');

export const formatInr = (value: number | null | undefined) => inr.format(value ?? 0);

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

/* ── Colour system ──────────────────────────────────────────────────────── */
/* Brand green anchors the page; each other hue marks one kind of thing (a stage, a source, a
   follow-up type). Class strings are written out in full so Tailwind can see them. */

export type Tone = 'brand' | 'sky' | 'indigo' | 'violet' | 'amber' | 'orange' | 'teal' | 'rose' | 'red' | 'slate';

export interface ToneClasses {
  /** Tinted tag with a hairline ring. */
  badge: string;
  /** Solid fill for dots and bars. */
  solid: string;
  /** Readable text in this hue. */
  text: string;
  /** Initials avatar. */
  avatar: string;
  /** Saturated tile with a white icon. */
  icon: string;
  /** Light wash for headers, cells and empty states. */
  tint: string;
  tintBorder: string;
}

export const TONES: Record<Tone, ToneClasses> = {
  brand: {
    badge: 'bg-[color-mix(in_srgb,var(--brand-primary)_9%,white)] text-[var(--brand-hover)] ring-[color-mix(in_srgb,var(--brand-primary)_25%,white)] dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30',
    solid: 'bg-[var(--brand-primary)]',
    text: 'text-[var(--brand-hover)] dark:text-emerald-300',
    avatar: 'bg-[var(--brand-primary)] text-white',
    icon: 'bg-[var(--brand-primary)] text-white',
    tint: 'bg-[color-mix(in_srgb,var(--brand-primary)_7%,white)] dark:bg-emerald-500/10',
    tintBorder: 'border-[color-mix(in_srgb,var(--brand-primary)_16%,white)] dark:border-emerald-400/15',
  },
  sky: {
    badge: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30',
    solid: 'bg-sky-500',
    text: 'text-sky-700 dark:text-sky-300',
    avatar: 'bg-sky-600 text-white',
    icon: 'bg-sky-500 text-white',
    tint: 'bg-sky-50 dark:bg-sky-500/10',
    tintBorder: 'border-sky-100 dark:border-sky-400/15',
  },
  indigo: {
    badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-400/30',
    solid: 'bg-indigo-500',
    text: 'text-indigo-700 dark:text-indigo-300',
    avatar: 'bg-indigo-600 text-white',
    icon: 'bg-indigo-500 text-white',
    tint: 'bg-indigo-50 dark:bg-indigo-500/10',
    tintBorder: 'border-indigo-100 dark:border-indigo-400/15',
  },
  violet: {
    badge: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-400/30',
    solid: 'bg-violet-500',
    text: 'text-violet-700 dark:text-violet-300',
    avatar: 'bg-violet-600 text-white',
    icon: 'bg-violet-500 text-white',
    tint: 'bg-violet-50 dark:bg-violet-500/10',
    tintBorder: 'border-violet-100 dark:border-violet-400/15',
  },
  amber: {
    badge: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/30',
    solid: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
    avatar: 'bg-amber-700 text-white',
    icon: 'bg-amber-500 text-white',
    tint: 'bg-amber-50 dark:bg-amber-500/10',
    tintBorder: 'border-amber-100 dark:border-amber-400/15',
  },
  orange: {
    badge: 'bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-400/30',
    solid: 'bg-orange-500',
    text: 'text-orange-700 dark:text-orange-300',
    avatar: 'bg-orange-700 text-white',
    icon: 'bg-orange-500 text-white',
    tint: 'bg-orange-50 dark:bg-orange-500/10',
    tintBorder: 'border-orange-100 dark:border-orange-400/15',
  },
  teal: {
    badge: 'bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-400/30',
    solid: 'bg-teal-500',
    text: 'text-teal-700 dark:text-teal-300',
    avatar: 'bg-teal-600 text-white',
    icon: 'bg-teal-500 text-white',
    tint: 'bg-teal-50 dark:bg-teal-500/10',
    tintBorder: 'border-teal-100 dark:border-teal-400/15',
  },
  rose: {
    badge: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30',
    solid: 'bg-rose-500',
    text: 'text-rose-700 dark:text-rose-300',
    avatar: 'bg-rose-600 text-white',
    icon: 'bg-rose-500 text-white',
    tint: 'bg-rose-50 dark:bg-rose-500/10',
    tintBorder: 'border-rose-100 dark:border-rose-400/15',
  },
  red: {
    badge: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/15 dark:text-red-300 dark:ring-red-400/30',
    solid: 'bg-red-500',
    text: 'text-red-600 dark:text-red-400',
    avatar: 'bg-red-600 text-white',
    icon: 'bg-red-500 text-white',
    tint: 'bg-red-50 dark:bg-red-500/10',
    tintBorder: 'border-red-100 dark:border-red-400/15',
  },
  slate: {
    badge: 'bg-slate-50 dark:bg-slate-500/15 text-slate-600 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
    solid: 'bg-slate-400',
    text: 'text-slate-600 dark:text-slate-300',
    avatar: 'bg-slate-600 text-white',
    icon: 'bg-slate-500 text-white',
    tint: 'bg-slate-50 dark:bg-slate-500/15 dark:bg-white/5',
    tintBorder: 'border-slate-100 dark:border-white/10',
  },
};

const STAGE_TONE: Record<string, Tone> = {
  New: 'sky',
  Contacted: 'indigo',
  Qualified: 'violet',
  'Proposal Required': 'amber',
  'Requirement Identified': 'amber',
  'Quotation Sent': 'orange',
  Negotiation: 'teal',
  Won: 'brand',
  Converted: 'brand',
  Lost: 'red',
};

export const stageTone = (stage: string): ToneClasses => TONES[STAGE_TONE[stage] ?? 'slate'];

const AVATAR_TONES: Tone[] = ['sky', 'violet', 'amber', 'teal', 'rose', 'indigo', 'orange'];

function avatarTone(name: string): ToneClasses {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[AVATAR_TONES[hash % AVATAR_TONES.length]];
}

const PANEL_STYLE: Record<
  'pipeline' | 'followups' | 'leads' | 'sources' | 'team' | 'trend' | 'tasks',
  { icon: LucideIcon; tone: Tone }
> = {
  pipeline: { icon: Layers, tone: 'indigo' },
  tasks: { icon: CheckSquare, tone: 'teal' },
  followups: { icon: CalendarClock, tone: 'amber' },
  leads: { icon: UserPlus, tone: 'sky' },
  sources: { icon: PieChart, tone: 'violet' },
  team: { icon: Trophy, tone: 'teal' },
  trend: { icon: TrendingUp, tone: 'brand' },
};

/* ── Shared building blocks ─────────────────────────────────────────────── */

export function IconChip({ icon: Icon, tone, size = 'md' }: { icon: LucideIcon; tone: Tone; size?: 'md' | 'lg' }) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center',
        size === 'lg' ? 'size-10 rounded-xl' : 'size-8 rounded-lg',
        TONES[tone].icon,
        'shadow-sm',
      )}
    >
      <Icon size={size === 'lg' ? 20 : 16} aria-hidden="true" />
    </span>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
        avatarTone(name).avatar,
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

export function Tag({ tone, children, className }: { tone: ToneClasses; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        tone.badge,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  style,
  action,
  className,
  children,
}: {
  title: string;
  style: keyof typeof PANEL_STYLE;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const { icon, tone } = PANEL_STYLE[style];
  return (
    <section
      className={cn(
        '@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]',
        className,
      )}
    >
      <header
        className={cn(
          'mb-3 flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4',
          TONES[tone].tint,
          TONES[tone].tintBorder,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <IconChip icon={icon} tone={tone} />
          <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">{title}</h2>
        </div>
        {action}
      </header>
      <div className="flex-1 px-4 pb-4">{children}</div>
    </section>
  );
}

export function PanelLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md text-[13px] font-medium text-[var(--brand-hover)] hover:underline dark:text-emerald-300"
    >
      {children}
      <ArrowUpRight size={14} aria-hidden="true" />
    </button>
  );
}

export function PanelEmpty({
  icon,
  tone,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className={cn('flex items-start gap-3 rounded-lg p-3', TONES[tone].tint)}>
      <IconChip icon={icon} tone={tone} size="lg" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--text-primary)]">{title}</p>
        <p className="mt-0.5 max-w-sm text-[13px] text-[var(--text-subtle)]">{description}</p>
        {actionLabel && onAction && (
          <Button variant="outline" className="btn-compact mt-3" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

export function PanelError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3 dark:bg-red-500/10">
      <p className="text-sm font-medium text-red-800 dark:text-red-300">{message}</p>
      <Button variant="outline" className="btn-compact" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

/** Single-choice switch (e.g. Count | Value). */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex shrink-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] p-0.5"
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
            o.value === value
              ? 'bg-[var(--brand-primary)] text-white'
              : 'text-[var(--text-subtle)] hover:text-[var(--text-primary)]',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Filter chip: filled in its tone when active. */
export function FilterChip({
  active,
  tone,
  onClick,
  children,
}: {
  active: boolean;
  tone: Tone;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset transition-colors',
        active
          ? TONES[tone].badge
          : 'text-[var(--text-subtle)] ring-[var(--border-default)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
      )}
    >
      {children}
    </button>
  );
}

/** Legend toggle for chart series. */
export function ToggleChip({
  pressed,
  swatch,
  onClick,
  children,
}: {
  pressed: boolean;
  swatch: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset transition-colors',
        pressed
          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] ring-[var(--border-strong)]'
          : 'text-[var(--text-muted)] ring-[var(--border-default)] hover:text-[var(--text-subtle)]',
      )}
    >
      <span className={cn('size-2 rounded-full transition-opacity', swatch, !pressed && 'opacity-30')} aria-hidden="true" />
      {children}
    </button>
  );
}

/* ── KPI strip ──────────────────────────────────────────────────────────── */

interface Kpi {
  key: string;
  label: string;
  value: string;
  note: string;
  noteTone?: Tone;
  icon: LucideIcon;
  tone: Tone;
  /** The headline metric: solid brand fill. */
  featured?: boolean;
  /** Month-over-month change and the series behind the sparkline. */
  delta?: Delta;
  spark?: number[];
  sparkTone?: 'sky' | 'brand';
  title: string;
  onClick: () => void;
}

function DeltaChip({ delta }: { delta: Delta }) {
  const up = delta.diff > 0;
  const down = delta.diff < 0;
  const Icon = down ? TrendingDown : TrendingUp;
  const text = delta.pct !== null ? `${Math.abs(delta.pct)}%` : `${delta.diff > 0 ? '+' : ''}${delta.diff}`;
  return (
    <span
      title="Compared with last month"
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold tabular-nums',
        up && TONES.brand.text,
        down && TONES.red.text,
      )}
    >
      <Icon size={12} aria-hidden="true" />
      {text}
      <span className="sr-only"> vs last month</span>
    </span>
  );
}

export function KpiStrip({
  stats,
  monthly,
  onNavigate,
  isBlueTone,
}: {
  stats: CRMDashboardStats | { totalLeads: number; qualified: number; converted: number; followupsOverdue: number };
  /** Last six months of real lead activity, or null when the lead list is unavailable. */
  monthly: MonthBucket[] | null;
  onNavigate: (section: string) => void;
  isBlueTone?: boolean;
}) {
  const isCRM = 'conversion_rate_pct' in stats;
  const rate = isCRM ? Number((stats.conversion_rate_pct ?? 0).toFixed(1)) : 0;
  const overdue = isCRM ? (stats.overdue_followups ?? 0) : stats.followupsOverdue;
  const last = monthly?.[monthly.length - 1];
  const prev = monthly?.[monthly.length - 2];

  const kpis: Kpi[] = isCRM ? [
    {
      key: 'total',
      label: 'Total leads',
      value: num.format(stats.total_leads ?? 0),
      note: `${num.format(stats.new_leads ?? 0)} new`,
      noteTone: 'sky',
      icon: Users,
      tone: 'sky',
      delta: last && prev ? trendDelta(last.leads, prev.leads) : undefined,
      spark: monthly?.map((m) => m.leads),
      sparkTone: 'sky',
      title: 'View all leads',
      onClick: () => onNavigate('leads'),
    },
    {
      key: 'qualified',
      label: 'Qualified',
      value: num.format(stats.qualified_leads ?? 0),
      note: 'High intent',
      noteTone: 'violet',
      icon: Target,
      tone: 'violet',
      title: 'Filter qualified leads',
      onClick: () => onNavigate('leads?stage=Qualified'),
    },
    {
      key: 'won',
      label: 'Converted',
      value: num.format(stats.converted_leads ?? 0),
      note: `${rate}% conversion`,
      noteTone: 'brand',
      icon: BadgeCheck,
      tone: 'brand',
      delta: last && prev ? trendDelta(last.converted, prev.converted) : undefined,
      spark: monthly?.map((m) => m.converted),
      sparkTone: 'brand',
      title: 'Filter won / converted leads',
      onClick: () => onNavigate('leads?stage=Won'),
    },
    {
      key: 'followups',
      label: 'Follow-ups today',
      value: num.format(stats.followups_today ?? 0),
      note: `${num.format(overdue)} overdue`,
      noteTone: overdue > 0 ? 'red' : 'amber',
      icon: Bell,
      tone: 'amber',
      title: 'View follow-ups',
      onClick: () => onNavigate('followups'),
    },
    {
      key: 'pipeline',
      label: 'Pipeline value',
      value: formatInr(stats.pipeline_value_inr),
      note: `Expected ${formatInr(stats.expected_revenue_inr)}`,
      icon: IndianRupee,
      tone: 'brand',
      featured: true,
      title: 'View sales pipeline board',
      onClick: () => onNavigate('pipeline'),
    },
  ] : [
    {
      key: 'total',
      label: 'Total shipments',
      value: num.format(stats.totalLeads),
      note: `${num.format(0)} new`,
      noteTone: 'sky',
      icon: Users,
      tone: 'sky',
      delta: last && prev ? trendDelta(last.leads, prev.leads) : undefined,
      spark: monthly?.map((m) => m.leads),
      sparkTone: 'sky',
      title: 'View all shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'qualified',
      label: 'In transit',
      value: num.format(stats.qualified),
      note: 'Moving',
      noteTone: isBlueTone ? 'indigo' : 'violet',
      icon: Target,
      tone: isBlueTone ? 'indigo' : 'violet',
      delta: last && prev ? trendDelta((last as any).inTransit ?? 0, (prev as any).inTransit ?? 0) : undefined,
      spark: monthly?.map((m) => (m as any).inTransit ?? 0),
      title: 'Filter in-transit shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'won',
      label: 'Delivered',
      value: num.format(stats.converted),
      note: 'Completed',
      noteTone: 'brand',
      icon: BadgeCheck,
      tone: 'brand',
      delta: last && prev ? trendDelta(last.converted, prev.converted) : undefined,
      spark: monthly?.map((m) => m.converted),
      sparkTone: 'brand',
      title: 'Filter delivered shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'followups',
      label: 'Pending',
      value: num.format(stats.followupsOverdue),
      note: 'Awaiting action',
      noteTone: 'amber',
      icon: Bell,
      tone: 'amber',
      delta: last && prev ? trendDelta((last as any).pending ?? 0, (prev as any).pending ?? 0) : undefined,
      spark: monthly?.map((m) => (m as any).pending ?? 0),
      title: 'View pending shipments',
      onClick: () => onNavigate('shipments'),
    },
    {
      key: 'revenue',
      label: 'Operations',
      value: '—',
      note: 'All metrics',
      icon: IndianRupee,
      tone: isBlueTone ? 'indigo' : 'brand',
      featured: true,
      title: 'View all operations',
      onClick: () => onNavigate('operations'),
    },
  ];

  return (
    <div className="crm-smooth @container">
      <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-5">
        {kpis.map((kpi, i) => {
          const Icon = kpi.icon;
          const featured = kpi.featured;
          return (
            <li key={kpi.key} className={cn('bg-[var(--bg-card)]', i === kpis.length - 1 && 'col-span-2 @5xl:col-span-1')}>
              <button
                type="button"
                onClick={kpi.onClick}
                title={kpi.title}
                className={cn(
                  'flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-colors focus-visible:relative focus-visible:z-10',
                  featured
                    ? isBlueTone
                      ? 'bg-gradient-to-br from-blue-700 to-blue-600 hover:brightness-110'
                      : 'bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] hover:brightness-110'
                    : cn(TONES[kpi.tone].tint, 'hover:brightness-95 dark:hover:brightness-125'),
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-[11px] font-semibold uppercase tracking-wide',
                      featured ? 'text-white/80' : 'text-[var(--text-subtle)]',
                    )}
                  >
                    {kpi.label}
                  </span>
                  {featured ? (
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-white">
                      <Icon size={16} aria-hidden="true" />
                    </span>
                  ) : (
                    <IconChip icon={Icon} tone={kpi.tone} />
                  )}
                </span>
                <span className="mt-2 flex items-end justify-between gap-2">
                  <span
                    className={cn(
                      'text-[28px] font-semibold leading-none tracking-tight tabular-nums',
                      featured ? 'text-white' : 'text-[var(--text-primary)]',
                    )}
                  >
                    {kpi.value}
                  </span>
                  {kpi.spark && kpi.sparkTone && <Sparkline values={kpi.spark} tone={kpi.sparkTone} />}
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'text-xs font-medium tabular-nums',
                      featured ? 'text-white/80' : TONES[kpi.noteTone ?? 'slate'].text,
                    )}
                  >
                    {kpi.note}
                  </span>
                  {kpi.delta && kpi.delta.diff !== 0 && <DeltaChip delta={kpi.delta} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Follow-ups ─────────────────────────────────────────────────────────── */

function typeVisual(type: string): { icon: LucideIcon; tone: Tone } {
  switch (type.trim().toLowerCase()) {
    case 'call':
      return { icon: Phone, tone: 'sky' };
    case 'email':
      return { icon: Mail, tone: 'violet' };
    case 'meeting':
    case 'visit':
      return { icon: Users, tone: 'amber' };
    case 'whatsapp':
      return { icon: MessageCircle, tone: 'brand' };
    default:
      return { icon: Bell, tone: 'slate' };
  }
}

function followUpWhen(f: CRMFollowUp): { label: string; tone: Tone } {
  const diff = daysFromToday(f.due_date);
  if (diff < 0) return { label: `${-diff}d overdue`, tone: 'red' };
  if (diff === 0) return { label: f.due_time ? f.due_time.slice(0, 5) : 'Today', tone: 'amber' };
  return { label: formatDay(f.due_date), tone: 'slate' };
}

type FollowUpFilter = 'all' | 'overdue' | 'today' | 'upcoming' | 'done';

const FOLLOWUP_FILTERS: { value: FollowUpFilter; label: string; tone: Tone }[] = [
  { value: 'all', label: 'All', tone: 'brand' },
  { value: 'overdue', label: 'Overdue', tone: 'red' },
  { value: 'today', label: 'Today', tone: 'amber' },
  { value: 'upcoming', label: 'Upcoming', tone: 'slate' },
  { value: 'done', label: 'Done', tone: 'teal' },
];

const isCompleted = (f: CRMFollowUp) => f.status === 'completed';

/** Backend timestamps are naive UTC; treat them as UTC before comparing with the local day. */
function completedToday(f: CRMFollowUp): boolean {
  if (!f.completed_at) return false;
  const raw = f.completed_at;
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(raw) ? raw : `${raw}Z`);
  return date.toDateString() === new Date().toDateString();
}

type DueBucket = 'overdue' | 'today' | 'upcoming';

const dueBucket = (f: CRMFollowUp): DueBucket => {
  const diff = daysFromToday(f.due_date);
  return diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'upcoming';
};

function Checkbox({
  checked,
  busy,
  overdue,
  label,
  onToggle,
}: {
  checked: boolean;
  busy: boolean;
  overdue: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={onToggle}
      className={cn(
        'flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-md border-2 transition-colors disabled:cursor-wait disabled:opacity-60',
        checked
          ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white dark:border-emerald-500 dark:bg-emerald-500'
          : cn(
              'bg-[var(--bg-card)] hover:border-[var(--brand-primary)] dark:hover:border-emerald-400',
              overdue ? 'border-red-400 dark:border-red-400/70' : 'border-[var(--border-strong)]',
            ),
      )}
    >
      {checked && <Check size={13} strokeWidth={3} className="animate-[scale-in_220ms_ease-out_both]" aria-hidden="true" />}
    </button>
  );
}

export function FollowUpsPanel({
  followups,
  onNavigate,
  onNewFollowup,
  onToggle,
  onRetry,
}: {
  /** Every follow-up, including completed ones (the checklist shows today's completions). */
  followups: CRMFollowUp[] | null;
  onNavigate: (section: string) => void;
  onNewFollowup: () => void;
  /** Persists the change; resolves false when it failed and was rolled back. */
  onToggle: (id: number, completed: boolean) => Promise<boolean>;
  onRetry: () => void;
}) {
  const [filter, setFilter] = useState<FollowUpFilter>('all');
  // Items toggled in this session stay in place (struck through) so the result is visible and undoable.
  const [pinned, setPinned] = useState<number[]>([]);
  const [busy, setBusy] = useState<number[]>([]);
  const [error, setError] = useState('');

  const model = useMemo(() => {
    const all = followups ?? [];
    const open = all.filter((f) => !isCompleted(f));
    const done = all.filter((f) => isCompleted(f) && (completedToday(f) || pinned.includes(f.id)));
    const groups = {
      overdue: open.filter((f) => dueBucket(f) === 'overdue'),
      today: open.filter((f) => dueBucket(f) === 'today'),
      upcoming: open.filter((f) => dueBucket(f) === 'upcoming'),
    };
    return { open, done, groups, dueNow: groups.overdue.length + groups.today.length };
  }, [followups, pinned]);

  const visible = useMemo(() => {
    const byDue = (a: CRMFollowUp, b: CRMFollowUp) => a.due_date.localeCompare(b.due_date);
    if (filter === 'done') return [...model.done].sort(byDue);
    const base = filter === 'all' ? model.open : model.groups[filter];
    const keepInPlace = model.done.filter((f) => pinned.includes(f.id) && (filter === 'all' || dueBucket(f) === filter));
    const doneRest = filter === 'all' ? model.done.filter((f) => !pinned.includes(f.id)) : [];
    return [...base, ...keepInPlace].sort(byDue).concat(doneRest.sort(byDue));
  }, [filter, model, pinned]);

  const counts: Record<FollowUpFilter, number> = {
    all: model.open.length,
    overdue: model.groups.overdue.length,
    today: model.groups.today.length,
    upcoming: model.groups.upcoming.length,
    done: model.done.length,
  };

  const doneCount = model.done.length;
  const total = doneCount + model.dueNow;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const toggle = async (f: CRMFollowUp) => {
    if (busy.includes(f.id)) return;
    setError('');
    setBusy((b) => [...b, f.id]);
    setPinned((p) => (p.includes(f.id) ? p : [...p, f.id]));
    const ok = await onToggle(f.id, !isCompleted(f));
    setBusy((b) => b.filter((id) => id !== f.id));
    if (!ok) {
      setError("Couldn't update that follow-up. Please try again.");
      setPinned((p) => p.filter((id) => id !== f.id));
    }
  };

  const shown = visible.slice(0, 6);

  return (
    <Panel
      title="Follow-ups"
      style="followups"
      action={<PanelLink onClick={() => onNavigate('followups')}>View all</PanelLink>}
    >
      {followups === null ? (
        <PanelError message="Couldn't load follow-ups." onRetry={onRetry} />
      ) : model.open.length === 0 && model.done.length === 0 ? (
        <PanelEmpty
          icon={CheckCircle2}
          tone="brand"
          title="No follow-ups due"
          description="You're all caught up."
          actionLabel="Schedule follow-up"
          onAction={onNewFollowup}
        />
      ) : (
        <>
          {total > 0 && (
            <div className="mb-3">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[var(--text-primary)]">
                  {doneCount === total ? 'All caught up for today' : `${doneCount} of ${total} done today`}
                </span>
                <span className="tabular-nums text-[var(--text-subtle)]">{pct}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Follow-ups completed today"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={doneCount}
                className="h-1.5 overflow-hidden rounded-full bg-[var(--border-soft)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--brand-primary)] transition-[width] duration-500 dark:bg-emerald-400"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          )}

          <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter follow-ups">
            {FOLLOWUP_FILTERS.map((f) => (
              <FilterChip key={f.value} active={filter === f.value} tone={f.tone} onClick={() => setFilter(f.value)}>
                {f.label}
                <span className="tabular-nums opacity-80">{counts[f.value]}</span>
              </FilterChip>
            ))}
          </div>

          {error && (
            <p role="alert" className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300">
              {error}
            </p>
          )}

          {shown.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[var(--text-subtle)]">
              {filter === 'done' ? 'Nothing completed yet today.' : `Nothing ${filter === 'all' ? 'scheduled' : filter}.`}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-soft)]">
              {shown.map((f) => {
                const checked = isCompleted(f);
                const when = followUpWhen(f);
                const visual = typeVisual(f.type);
                const TypeIcon = visual.icon;
                return (
                  <li key={f.id} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-[var(--bg-hover)]">
                    <Checkbox
                      checked={checked}
                      busy={busy.includes(f.id)}
                      overdue={!checked && when.tone === 'red'}
                      label={checked ? `Mark "${f.title}" as not done` : `Mark "${f.title}" as done`}
                      onToggle={() => void toggle(f)}
                    />
                    <button
                      type="button"
                      onClick={() => onNavigate('followups')}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <span
                        className={cn(
                          'block truncate text-[13px] font-medium transition-colors',
                          checked ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-primary)]',
                        )}
                      >
                        {f.title}
                      </span>
                      <span className="flex items-center gap-1.5 truncate text-xs text-[var(--text-subtle)]">
                        <TypeIcon size={12} className={TONES[visual.tone].text} aria-hidden="true" />
                        <span className="truncate">
                          {f.lead_name || 'No lead linked'} · {f.type}
                        </span>
                      </span>
                    </button>
                    {checked ? (
                      <Tag tone={TONES.brand}>Done</Tag>
                    ) : (
                      <Tag tone={TONES[when.tone]} className="tabular-nums">
                        {when.label}
                      </Tag>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {visible.length > shown.length && (
            <button
              type="button"
              onClick={() => onNavigate('followups')}
              className="mt-1 cursor-pointer text-xs text-[var(--text-subtle)] hover:text-[var(--text-primary)] hover:underline"
            >
              +{visible.length - shown.length} more
            </button>
          )}
        </>
      )}
    </Panel>
  );
}

/* ── Recent leads ───────────────────────────────────────────────────────── */

type ScoreFilter = 'all' | 'hot' | 'warm' | 'cold';

const SCORE_FILTERS: { value: ScoreFilter; label: string; tone: Tone }[] = [
  { value: 'all', label: 'All', tone: 'brand' },
  { value: 'hot', label: 'Hot', tone: 'red' },
  { value: 'warm', label: 'Warm', tone: 'amber' },
  { value: 'cold', label: 'Cold', tone: 'sky' },
];

const scoreTone = (category: string | undefined): Tone => {
  const c = (category ?? '').toLowerCase();
  return c === 'hot' ? 'red' : c === 'warm' ? 'amber' : 'sky';
};

function ScoreMeter({ score, category }: { score: number; category: string | undefined }) {
  const pct = Math.max(0, Math.min(100, score));
  return (
    <span className="inline-flex items-center gap-2" title={`${score} pts · ${category ?? 'Unscored'}`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--border-soft)]">
        <span className={cn('block h-full rounded-full', TONES[scoreTone(category)].solid)} style={{ width: `${pct}%` }} />
      </span>
      <span className="w-6 text-xs tabular-nums text-[var(--text-secondary)]">{score}</span>
    </span>
  );
}

export function RecentLeadsPanel({
  leads,
  onNavigate,
  onNewLead,
  onRetry,
}: {
  leads: CRMLead[] | null;
  onNavigate: (section: string) => void;
  onNewLead: () => void;
  onRetry: () => void;
}) {
  const [filter, setFilter] = useState<ScoreFilter>('all');

  const counts = useMemo(() => {
    const c: Record<ScoreFilter, number> = { all: 0, hot: 0, warm: 0, cold: 0 };
    for (const lead of leads ?? []) {
      c.all += 1;
      const key = (lead.score_category ?? '').toLowerCase();
      if (key === 'hot' || key === 'warm' || key === 'cold') c[key] += 1;
    }
    return c;
  }, [leads]);

  const visible = useMemo(
    () => (leads ?? []).filter((l) => filter === 'all' || (l.score_category ?? '').toLowerCase() === filter),
    [leads, filter],
  );

  return (
    <Panel
      title="Recent leads"
      style="leads"
      className="@4xl:col-span-3"
      action={<PanelLink onClick={() => onNavigate('leads')}>View all</PanelLink>}
    >
      {leads === null ? (
        <PanelError message="Couldn't load recent leads." onRetry={onRetry} />
      ) : leads.length === 0 ? (
        <PanelEmpty
          icon={UserPlus}
          tone="sky"
          title="No leads yet"
          description="Create your first lead to start building your pipeline."
          actionLabel="Add lead"
          onAction={onNewLead}
        />
      ) : (
        <>
          <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter leads by score">
            {SCORE_FILTERS.map((f) => (
              <FilterChip key={f.value} active={filter === f.value} tone={f.tone} onClick={() => setFilter(f.value)}>
                {f.label}
                <span className="tabular-nums opacity-80">{counts[f.value]}</span>
              </FilterChip>
            ))}
          </div>
          {visible.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[var(--text-subtle)]">No {filter} leads.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[22rem] text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[var(--border-soft)] text-xs font-medium text-[var(--text-subtle)]">
                    <th scope="col" className="py-2 pr-3 font-medium">Lead</th>
                    <th scope="col" className="px-3 py-2 font-medium">Stage</th>
                    <th scope="col" className="hidden px-3 py-2 font-medium @lg:table-cell">Owner</th>
                    <th scope="col" className="hidden px-3 py-2 font-medium @2xl:table-cell">Source</th>
                    <th scope="col" className="hidden px-3 py-2 font-medium @xl:table-cell">Score</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Est. monthly</th>
                    <th scope="col" className="hidden py-2 pl-3 text-right font-medium @2xl:table-cell">Added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-soft)]">
                  {visible.slice(0, 6).map((lead) => (
                    <tr key={lead.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                      <td className="max-w-[16rem] py-2.5 pr-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={lead.full_name} />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[var(--text-primary)]">{lead.full_name}</div>
                            {lead.company_name && (
                              <div className="truncate text-xs text-[var(--text-subtle)]">{lead.company_name}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <Tag tone={stageTone(lead.pipeline_stage)}>{lead.pipeline_stage}</Tag>
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-subtle)] @lg:table-cell">
                        {lead.assigned_user_name || <span className="text-[var(--text-muted)]">Unassigned</span>}
                      </td>
                      <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-subtle)] @2xl:table-cell">{lead.source}</td>
                      <td className="hidden px-3 py-2.5 @xl:table-cell">
                        <ScoreMeter score={lead.lead_score ?? 0} category={lead.score_category} />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[var(--text-primary)]">
                        {lead.estimated_monthly_value ? formatInr(lead.estimated_monthly_value) : '—'}
                      </td>
                      <td className="hidden whitespace-nowrap py-2.5 pl-3 text-right tabular-nums text-[var(--text-subtle)] @2xl:table-cell">
                        {relativeDay(lead.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/* ── Team performance (only rendered when the API returns data) ─────────── */

type TeamSort = 'value' | 'won' | 'rate';

export function TeamPanel({ stats }: { stats: CRMDashboardStats }) {
  const [sort, setSort] = useState<TeamSort>('value');

  const team = useMemo(() => {
    const rows = (stats.salesperson_performance ?? []).map((sp) => ({
      ...sp,
      rate: sp.leads > 0 ? sp.won / sp.leads : 0,
    }));
    const metric = (r: (typeof rows)[number]) => (sort === 'value' ? r.value : sort === 'won' ? r.won : r.rate);
    return rows.sort((a, b) => metric(b) - metric(a));
  }, [stats.salesperson_performance, sort]);

  if (team.length === 0) return null;
  const metricOf = (r: (typeof team)[number]) => (sort === 'value' ? r.value : sort === 'won' ? r.won : r.rate);
  const top = Math.max(...team.map(metricOf), 0);

  return (
    <Panel
      title="Team performance"
      style="team"
      className="@4xl:col-span-3"
      action={
        <Segmented
          label="Rank team by"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'value', label: 'Revenue' },
            { value: 'won', label: 'Won' },
            { value: 'rate', label: 'Win rate' },
          ]}
        />
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[22rem] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--border-soft)] text-xs font-medium text-[var(--text-subtle)]">
              <th scope="col" className="w-8 py-2 pr-2 font-medium">#</th>
              <th scope="col" className="py-2 pr-3 font-medium">Salesperson</th>
              <th scope="col" className="hidden w-[30%] px-3 py-2 font-medium @2xl:table-cell">
                {sort === 'value' ? 'Revenue' : sort === 'won' ? 'Deals won' : 'Win rate'}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Assigned</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Won</th>
              <th scope="col" className="hidden px-3 py-2 text-right font-medium @lg:table-cell">Win rate</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-soft)]">
            {team.map((sp, i) => (
              <tr key={sp.salesperson} className="transition-colors hover:bg-[var(--bg-hover)]">
                <td className="py-2.5 pr-2">
                  <span
                    className={cn(
                      'flex size-5 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                      i === 0 ? TONES.amber.icon : 'bg-[var(--border-soft)] text-[var(--text-subtle)]',
                    )}
                  >
                    {i + 1}
                  </span>
                </td>
                <td className="py-2.5 pr-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={sp.salesperson} />
                    <span className="font-medium text-[var(--text-primary)]">{sp.salesperson}</span>
                  </div>
                </td>
                <td className="hidden px-3 py-2.5 @2xl:table-cell">
                  <span className="block h-2 overflow-hidden rounded-full bg-[var(--border-soft)]">
                    <span
                      className={cn('block h-full rounded-full transition-[width] duration-500', TONES.teal.solid)}
                      style={{ width: `${top > 0 ? (metricOf(sp) / top) * 100 : 0}%` }}
                    />
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]">{num.format(sp.leads)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <Tag tone={TONES.brand}>{num.format(sp.won)} won</Tag>
                </td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)] @lg:table-cell">
                  {Math.round(sp.rate * 100)}%
                </td>
                <td className="py-2.5 pl-3 text-right font-semibold tabular-nums text-[var(--brand-hover)] dark:text-emerald-300">
                  {formatInr(sp.value)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ── Loading skeleton: same grid and heights as the loaded layout ────────── */

export function SkeletonRows({ count }: { count: number }) {
  return (
    <div className="space-y-3 pt-1">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton h-4 w-full" />
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only" role="status">Loading CRM dashboard</span>
      <div className="@container">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] @5xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <div
              key={i}
              className={cn('h-[6.75rem] bg-[var(--bg-card)] px-4 py-4', i === 4 && 'col-span-2 @5xl:col-span-1')}
            >
              <div className="skeleton h-3 w-20" />
              <div className="skeleton mt-3 h-7 w-24" />
              <div className="skeleton mt-3 h-3 w-16" />
            </div>
          ))}
        </div>
      </div>
      <div className="@container">
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-3">
          <Panel title="Sales pipeline" style="pipeline" className="@4xl:col-span-2"><SkeletonRows count={6} /></Panel>
          <Panel title="Follow-ups" style="followups"><SkeletonRows count={5} /></Panel>
          <Panel title="Lead trend" style="trend" className="@4xl:col-span-2"><div className="skeleton h-56 w-full" /></Panel>
          <Panel title="Lead sources" style="sources"><div className="skeleton mx-auto size-40 rounded-full" /></Panel>
          <Panel title="Recent leads" style="leads" className="@4xl:col-span-3"><SkeletonRows count={5} /></Panel>
        </div>
      </div>
    </div>
  );
}
