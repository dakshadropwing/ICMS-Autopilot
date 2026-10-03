'use client';

import type { ReactNode } from 'react';
import {
  ArrowUpRight,
  Bell,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  IndianRupee,
  Layers,
  type LucideIcon,
  Mail,
  MessageCircle,
  Phone,
  PieChart,
  Target,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { Button, cn } from '@uniex/shared-ui';
import type { CRMDashboardStats, CRMFollowUp, CRMLead } from '@/lib/api';

/* ── Formatting ─────────────────────────────────────────────────────────── */

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const num = new Intl.NumberFormat('en-IN');

export const formatInr = (value: number | null | undefined) => inr.format(value ?? 0);

/** Parses a date or ISO timestamp as a local calendar day (no UTC shift for date-only strings). */
function toLocalDay(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDay(value: string): string {
  return toLocalDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function daysFromToday(value: string): number {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((toLocalDay(value).getTime() - start.getTime()) / 86_400_000);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
}

/* ── Colour system ──────────────────────────────────────────────────────── */
/* Brand green anchors the page; each other hue marks one kind of thing (a stage, a source, a
   follow-up type). Class strings are written out in full so Tailwind can see them. */

type Tone = 'brand' | 'sky' | 'indigo' | 'violet' | 'amber' | 'orange' | 'teal' | 'rose' | 'red' | 'slate';

interface ToneClasses {
  /** Tinted tag with a hairline ring. */
  badge: string;
  /** Solid fill for dots and bars. */
  solid: string;
  /** Readable text in this hue on white. */
  text: string;
  /** Initials avatar. */
  avatar: string;
  /** Saturated tile with a white icon. */
  icon: string;
  /** Light wash for headers, cells and empty states. */
  tint: string;
  tintBorder: string;
}

const TONES: Record<Tone, ToneClasses> = {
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
    badge: 'bg-slate-50 text-[var(--text-subtle)] ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10',
    solid: 'bg-slate-400',
    text: 'text-[var(--text-subtle)] dark:text-slate-300',
    avatar: 'bg-slate-600 text-white',
    icon: 'bg-slate-500 text-white',
    tint: 'bg-slate-50 dark:bg-white/5',
    tintBorder: 'border-[var(--border-soft)] dark:border-white/10',
  },
};

const STAGE_ORDER = [
  'New',
  'Contacted',
  'Qualified',
  'Requirement Identified',
  'Quotation Sent',
  'Negotiation',
  'Won',
  'Lost',
];

const STAGE_TONE: Record<string, Tone> = {
  New: 'sky',
  Contacted: 'indigo',
  Qualified: 'violet',
  'Requirement Identified': 'amber',
  'Quotation Sent': 'orange',
  Negotiation: 'teal',
  Won: 'brand',
  Lost: 'red',
};

const stageTone = (stage: string): ToneClasses => TONES[STAGE_TONE[stage] ?? 'slate'];

const stageRank = (stage: string) => {
  const i = STAGE_ORDER.indexOf(stage);
  return i === -1 ? STAGE_ORDER.length : i;
};

const SOURCE_TONES: Tone[] = ['brand', 'sky', 'violet', 'amber', 'rose', 'teal'];
const AVATAR_TONES: Tone[] = ['sky', 'violet', 'amber', 'teal', 'rose', 'indigo', 'orange'];

function avatarTone(name: string): ToneClasses {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[AVATAR_TONES[hash % AVATAR_TONES.length]];
}

const PANEL_STYLE: Record<'pipeline' | 'followups' | 'leads' | 'sources' | 'team', { icon: LucideIcon; tone: Tone }> = {
  pipeline: { icon: Layers, tone: 'indigo' },
  followups: { icon: CalendarClock, tone: 'amber' },
  leads: { icon: UserPlus, tone: 'sky' },
  sources: { icon: PieChart, tone: 'violet' },
  team: { icon: Trophy, tone: 'teal' },
};

/* ── Shared building blocks ─────────────────────────────────────────────── */

function IconChip({ icon: Icon, tone, size = 'md' }: { icon: LucideIcon; tone: Tone; size?: 'md' | 'lg' }) {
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

function Avatar({ name, className }: { name: string; className?: string }) {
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

function Tag({ tone, children, className }: { tone: ToneClasses; children: ReactNode; className?: string }) {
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

function PanelEmpty({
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

function PanelError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3 dark:bg-red-500/10">
      <p className="text-sm font-medium text-red-800 dark:text-red-300">{message}</p>
      <Button variant="outline" className="btn-compact" onClick={onRetry}>
        Retry
      </Button>
    </div>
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
  title: string;
  onClick: () => void;
}

export function KpiStrip({
  stats,
  onNavigate,
}: {
  stats: CRMDashboardStats;
  onNavigate: (section: string) => void;
}) {
  const rate = Number((stats.conversion_rate_pct ?? 0).toFixed(1));
  const overdue = stats.overdue_followups ?? 0;
  const kpis: Kpi[] = [
    {
      key: 'total',
      label: 'Total leads',
      value: num.format(stats.total_leads ?? 0),
      note: `${num.format(stats.new_leads ?? 0)} new`,
      noteTone: 'sky',
      icon: Users,
      tone: 'sky',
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
  ];

  return (
    <div className="@container">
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
                    ? 'bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] hover:brightness-110'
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
                <span
                  className={cn(
                    'mt-2 text-[28px] font-semibold leading-none tracking-tight tabular-nums',
                    featured ? 'text-white' : 'text-[var(--text-primary)]',
                  )}
                >
                  {kpi.value}
                </span>
                <span
                  className={cn(
                    'mt-2 text-xs font-medium tabular-nums',
                    featured ? 'text-white/80' : TONES[kpi.noteTone ?? 'slate'].text,
                  )}
                >
                  {kpi.note}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── Sales pipeline ─────────────────────────────────────────────────────── */

export function PipelinePanel({
  stats,
  onNavigate,
  onNewLead,
}: {
  stats: CRMDashboardStats;
  onNavigate: (section: string) => void;
  onNewLead: () => void;
}) {
  const stages = [...(stats.leads_by_stage ?? [])]
    .filter((s) => s.count > 0)
    .sort((a, b) => stageRank(a.stage) - stageRank(b.stage));
  const total = stages.reduce((sum, s) => sum + s.count, 0);

  return (
    <Panel
      title="Sales pipeline"
      style="pipeline"
      className="@4xl:col-span-2"
      action={<PanelLink onClick={() => onNavigate('pipeline')}>Open board</PanelLink>}
    >
      {total === 0 ? (
        <PanelEmpty
          icon={Layers}
          tone="indigo"
          title="No pipeline data yet"
          description="Add your first lead to begin tracking opportunities through each stage."
          actionLabel="Add lead"
          onAction={onNewLead}
        />
      ) : (
        <>
          <div
            className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
            role="img"
            aria-label={`Leads by stage: ${stages.map((s) => `${s.stage} ${s.count}`).join(', ')}`}
          >
            {stages.map((s) => (
              <div
                key={s.stage}
                className={cn('h-full min-w-1', stageTone(s.stage).solid)}
                style={{ width: `${(s.count / total) * 100}%` }}
              />
            ))}
          </div>
          <ul className="mt-3 divide-y divide-[var(--border-soft)]">
            {stages.map((s) => (
              <li key={s.stage}>
                <button
                  type="button"
                  onClick={() => onNavigate(`leads?stage=${encodeURIComponent(s.stage)}`)}
                  title={`Filter leads in "${s.stage}"`}
                  className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left text-[13px] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <span className={cn('size-2.5 shrink-0 rounded-full', stageTone(s.stage).solid)} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">{s.stage}</span>
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">{num.format(s.count)}</span>
                  <span className="w-10 text-right tabular-nums text-[var(--text-subtle)]">
                    {Math.round((s.count / total) * 100)}%
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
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

export function FollowUpsPanel({
  followups,
  onNavigate,
  onNewFollowup,
  onRetry,
}: {
  followups: CRMFollowUp[] | null;
  onNavigate: (section: string) => void;
  onNewFollowup: () => void;
  onRetry: () => void;
}) {
  return (
    <Panel
      title="Follow-ups"
      style="followups"
      action={<PanelLink onClick={() => onNavigate('followups')}>View all</PanelLink>}
    >
      {followups === null ? (
        <PanelError message="Couldn't load follow-ups." onRetry={onRetry} />
      ) : followups.length === 0 ? (
        <PanelEmpty
          icon={CheckCircle2}
          tone="brand"
          title="No follow-ups due"
          description="You're all caught up."
          actionLabel="Schedule follow-up"
          onAction={onNewFollowup}
        />
      ) : (
        <ul className="divide-y divide-[var(--border-soft)]">
          {followups.slice(0, 5).map((f) => {
            const when = followUpWhen(f);
            const visual = typeVisual(f.type);
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => onNavigate('followups')}
                  className="-mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <IconChip icon={visual.icon} tone={visual.tone} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-[var(--text-primary)]">{f.title}</span>
                    <span className="block truncate text-xs text-[var(--text-subtle)]">
                      {f.lead_name || 'No lead linked'} · {f.type}
                    </span>
                  </span>
                  <Tag tone={TONES[when.tone]} className="tabular-nums">
                    {when.label}
                  </Tag>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/* ── Recent leads ───────────────────────────────────────────────────────── */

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
  return (
    <Panel
      title="Recent leads"
      style="leads"
      className="@4xl:col-span-2"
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
        <div className="overflow-x-auto">
          <table className="w-full min-w-[22rem] text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--border-soft)] text-xs font-medium text-[var(--text-subtle)]">
                <th scope="col" className="py-2 pr-3 font-medium">Lead</th>
                <th scope="col" className="px-3 py-2 font-medium">Stage</th>
                <th scope="col" className="hidden px-3 py-2 font-medium @3xl:table-cell">Source</th>
                <th scope="col" className="hidden px-3 py-2 font-medium @lg:table-cell">Owner</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Est. monthly</th>
                <th scope="col" className="hidden py-2 pl-3 text-right font-medium @3xl:table-cell">Added</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-soft)]">
              {leads.slice(0, 5).map((lead) => (
                <tr key={lead.id}>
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
                  <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-subtle)] @3xl:table-cell">{lead.source}</td>
                  <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-subtle)] @lg:table-cell">
                    {lead.assigned_user_name || <span className="text-[var(--text-muted)]">Unassigned</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums text-[var(--text-primary)]">
                    {lead.estimated_monthly_value ? formatInr(lead.estimated_monthly_value) : '—'}
                  </td>
                  <td className="hidden whitespace-nowrap py-2.5 pl-3 text-right tabular-nums text-[var(--text-subtle)] @3xl:table-cell">
                    {formatDay(lead.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

/* ── Lead sources ───────────────────────────────────────────────────────── */

const MAX_SOURCES = 6;

export function LeadSourcesPanel({
  stats,
  onNavigate,
}: {
  stats: CRMDashboardStats;
  onNavigate: (section: string) => void;
}) {
  const sources = [...(stats.leads_by_source ?? [])].filter((s) => s.count > 0).sort((a, b) => b.count - a.count);
  const total = sources.reduce((sum, s) => sum + s.count, 0);
  const shown = sources.slice(0, MAX_SOURCES);

  return (
    <Panel title="Lead sources" style="sources">
      {total === 0 ? (
        <PanelEmpty
          icon={PieChart}
          tone="violet"
          title="No source data yet"
          description="Lead source insights will appear as leads are added."
        />
      ) : (
        <>
          <ul>
            {shown.map((s, i) => {
              const pct = Math.round((s.count / total) * 100);
              const tone = TONES[SOURCE_TONES[i % SOURCE_TONES.length]];
              return (
                <li key={s.source}>
                  <button
                    type="button"
                    onClick={() => onNavigate(`leads?source=${encodeURIComponent(s.source)}`)}
                    title={`Filter leads from "${s.source}"`}
                    className="-mx-2 w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <span className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={cn('size-2.5 shrink-0 rounded-full', tone.solid)} aria-hidden="true" />
                        <span className="truncate font-medium text-[var(--text-primary)]">{s.source}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--text-subtle)]">
                        <span className="font-semibold text-[var(--text-primary)]">{num.format(s.count)}</span> · {pct}%
                      </span>
                    </span>
                    <span className="mt-1.5 block h-1.5 rounded-full bg-[var(--border-soft)]">
                      <span className={cn('block h-full rounded-full', tone.solid)} style={{ width: `${pct}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {sources.length > shown.length && (
            <p className="mt-1 text-xs text-[var(--text-subtle)]">+{sources.length - shown.length} more sources</p>
          )}
        </>
      )}
    </Panel>
  );
}

/* ── Team performance (only rendered when the API returns data) ─────────── */

export function TeamPanel({ stats }: { stats: CRMDashboardStats }) {
  const team = [...(stats.salesperson_performance ?? [])].sort((a, b) => b.value - a.value);
  if (team.length === 0) return null;

  return (
    <Panel title="Team performance" style="team" className="@4xl:col-span-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[22rem] text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--border-soft)] text-xs font-medium text-[var(--text-subtle)]">
              <th scope="col" className="py-2 pr-3 font-medium">Salesperson</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Assigned</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Won</th>
              <th scope="col" className="py-2 pl-3 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-soft)]">
            {team.map((sp) => (
              <tr key={sp.salesperson}>
                <td className="py-2.5 pr-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={sp.salesperson} />
                    <span className="font-medium text-[var(--text-primary)]">{sp.salesperson}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[var(--text-secondary)]">{num.format(sp.leads)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  <Tag tone={TONES.brand}>{num.format(sp.won)} won</Tag>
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

function SkeletonRows({ count }: { count: number }) {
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
          <Panel title="Sales pipeline" style="pipeline" className="@4xl:col-span-2"><SkeletonRows count={5} /></Panel>
          <Panel title="Follow-ups" style="followups"><SkeletonRows count={4} /></Panel>
          <Panel title="Recent leads" style="leads" className="@4xl:col-span-2"><SkeletonRows count={5} /></Panel>
          <Panel title="Lead sources" style="sources"><SkeletonRows count={4} /></Panel>
        </div>
      </div>
    </div>
  );
}
