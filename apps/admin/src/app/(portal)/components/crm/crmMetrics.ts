import type { CRMDashboardStats, CRMLead } from '@/lib/api';

/* Pure data derivations for the CRM dashboard. Everything here is computed from real lead records;
   the backend's `conversion_trend` is placeholder data and is deliberately not used. */

export const STAGE_ORDER = [
  'New',
  'Contacted',
  'Qualified',
  'Proposal Required',
  'Requirement Identified',
  'Quotation Sent',
  'Negotiation',
  'Won',
  'Converted',
  'Lost',
];

export const stageRank = (stage: string) => {
  const i = STAGE_ORDER.indexOf(stage);
  return i === -1 ? STAGE_ORDER.length : i;
};

export const isConverted = (lead: CRMLead) =>
  lead.status === 'converted' || lead.pipeline_stage === 'Won' || lead.pipeline_stage === 'Converted';

/* ── Formatting ─────────────────────────────────────────────────────────── */

/** Indian short form: ₹1.25 Cr, ₹12.5 L, ₹98K, ₹450. */
export function formatCompactInr(value: number): string {
  const v = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const trim = (n: number, digits: number) => String(Number(n.toFixed(digits)));
  if (v >= 1e7) return `${sign}₹${trim(v / 1e7, 2)} Cr`;
  if (v >= 1e5) return `${sign}₹${trim(v / 1e5, 1)} L`;
  if (v >= 1e3) return `${sign}₹${trim(v / 1e3, 1)}K`;
  return `${sign}₹${Math.round(v)}`;
}

function toLocalDay(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function daysFromToday(value: string, now: Date = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((toLocalDay(value).getTime() - start.getTime()) / 86_400_000);
}

export function formatDay(value: string): string {
  return toLocalDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** "Today", "3d ago", or a short date once it is a month old. */
export function relativeDay(value: string | null | undefined): string {
  if (!value) return '—';
  const diff = -daysFromToday(value);
  if (diff <= 0) return 'Today';
  if (diff < 30) return `${diff}d ago`;
  return formatDay(value);
}

/* ── Monthly trend ──────────────────────────────────────────────────────── */

export interface MonthBucket {
  key: string;
  label: string;
  leads: number;
  converted: number;
  /** Estimated monthly value of the leads created in the month. */
  value: number;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildMonthly(leads: CRMLead[], months: number, now: Date = new Date()): MonthBucket[] {
  const buckets: MonthBucket[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = d.getMonth();
    buckets.push({
      key: `${d.getFullYear()}-${String(month + 1).padStart(2, '0')}`,
      label: month === 0 ? `Jan ${String(d.getFullYear()).slice(2)}` : MONTHS[month],
      leads: 0,
      converted: 0,
      value: 0,
    });
  }
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  for (const lead of leads) {
    const created = index.get((lead.created_at ?? '').slice(0, 7));
    if (created !== undefined) {
      buckets[created].leads += 1;
      buckets[created].value += lead.estimated_monthly_value ?? 0;
    }
    if (isConverted(lead)) {
      const closed = index.get((lead.converted_at ?? lead.updated_at ?? '').slice(0, 7));
      if (closed !== undefined) buckets[closed].converted += 1;
    }
  }
  return buckets;
}

export interface Delta {
  diff: number;
  /** Percentage change, or null when there is no previous value to compare with. */
  pct: number | null;
}

export function trendDelta(current: number, previous: number): Delta {
  return { diff: current - previous, pct: previous > 0 ? Math.round(((current - previous) / previous) * 100) : null };
}

/* ── Breakdowns ─────────────────────────────────────────────────────────── */

export interface StageStat {
  stage: string;
  count: number;
  value: number;
}

/** Stage counts and values from lead records; falls back to the dashboard's counts (no values). */
export function stageStats(leads: CRMLead[] | null, stats: CRMDashboardStats): { rows: StageStat[]; hasValue: boolean } {
  const map = new Map<string, StageStat>();
  if (leads) {
    for (const lead of leads) {
      const stage = lead.pipeline_stage || 'New';
      const row = map.get(stage) ?? { stage, count: 0, value: 0 };
      row.count += 1;
      row.value += lead.estimated_monthly_value ?? 0;
      map.set(stage, row);
    }
  } else {
    for (const s of stats.leads_by_stage ?? []) map.set(s.stage, { stage: s.stage, count: s.count, value: 0 });
  }
  const rows = [...map.values()].filter((r) => r.count > 0).sort((a, b) => stageRank(a.stage) - stageRank(b.stage));
  return { rows, hasValue: leads !== null };
}

export interface SourceStat {
  source: string;
  count: number;
}

export function sourceStats(leads: CRMLead[] | null, stats: CRMDashboardStats): SourceStat[] {
  const map = new Map<string, number>();
  if (leads) {
    for (const lead of leads) {
      const source = lead.source || 'Other';
      map.set(source, (map.get(source) ?? 0) + 1);
    }
  } else {
    for (const s of stats.leads_by_source ?? []) map.set(s.source, s.count);
  }
  return [...map.entries()]
    .map(([source, count]) => ({ source, count }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);
}

/* ── Chart scale ────────────────────────────────────────────────────────── */

/** Rounds a maximum up to a tidy axis with at most `maxTicks` intervals. `minStep` keeps count axes whole. */
export function niceScale(max: number, maxTicks: number, minStep: number): { max: number; step: number } {
  if (max <= 0) {
    const step = Math.max(minStep, 1);
    return { max: step * 4, step };
  }
  const pow = 10 ** Math.floor(Math.log10(max / maxTicks));
  for (const mult of [1, 2, 2.5, 5, 10, 20, 25, 50, 100]) {
    const step = Math.max(mult * pow, minStep);
    if (minStep >= 1 && !Number.isInteger(step)) continue;
    const intervals = Math.ceil(max / step);
    if (intervals <= maxTicks) return { max: step * Math.max(intervals, 2), step };
  }
  const step = Math.ceil(max / maxTicks);
  return { max: step * maxTicks, step };
}
