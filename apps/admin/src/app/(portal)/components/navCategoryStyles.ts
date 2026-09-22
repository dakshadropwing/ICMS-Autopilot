/**
 * One accent gradient per nav category — gives each section of the app its
 * own color identity (CRM violet, Finance emerald, Analytics amber, etc.)
 * instead of a single flat brand color everywhere. Shared by the sidebar
 * (active nav pill) and PageIntro (page header icon tile) so both surfaces
 * agree on "what color is this section" from one source of truth.
 *
 * Each gradient has three stops (dark -> saturated mid -> light) rather than
 * a flat two-tone blend — at small sizes (nav pills, 40px icon tiles) a
 * two-stop gradient between similarly-toned colors reads as flat; the extra
 * stop and wider lightness spread keeps it visibly a gradient.
 */
interface CategoryStyle {
  gradient: string;
  iconBg: string;
  iconText: string;
  /** Tinted-chip colors for the sidebar's dark theme — a light-50 swatch
   * would wash out against a near-black background, so dark mode gets its
   * own low-opacity-on-brand-hue treatment instead of the light tint. */
  iconBgDark: string;
  iconTextDark: string;
}

export const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  'CRM & Sales':       { gradient: 'linear-gradient(135deg, #5b21b6, #a855f7 55%, #e9d5ff)', iconBg: 'bg-violet-50',  iconText: 'text-violet-600',  iconBgDark: 'bg-violet-500/15',  iconTextDark: 'text-violet-300' },
  'Operations':        { gradient: 'linear-gradient(135deg, #1e40af, #3b82f6 55%, #bfdbfe)', iconBg: 'bg-blue-50',    iconText: 'text-blue-600',    iconBgDark: 'bg-blue-500/15',    iconTextDark: 'text-blue-300' },
  'Hub Management':    { gradient: 'linear-gradient(135deg, #115e59, #14b8a6 55%, #99f6e4)', iconBg: 'bg-teal-50',    iconText: 'text-teal-600',    iconBgDark: 'bg-teal-500/15',    iconTextDark: 'text-teal-300' },
  'Finance':           { gradient: 'linear-gradient(135deg, #065f46, #10b981 55%, #a7f3d0)', iconBg: 'bg-emerald-50', iconText: 'text-emerald-600', iconBgDark: 'bg-emerald-500/15', iconTextDark: 'text-emerald-300' },
  'Analytics':         { gradient: 'linear-gradient(135deg, #92400e, #f59e0b 55%, #fde68a)', iconBg: 'bg-amber-50',   iconText: 'text-amber-600',   iconBgDark: 'bg-amber-500/15',   iconTextDark: 'text-amber-300' },
  'Pricing':           { gradient: 'linear-gradient(135deg, #9f1239, #f43f5e 55%, #fecdd3)', iconBg: 'bg-rose-50',    iconText: 'text-rose-600',    iconBgDark: 'bg-rose-500/15',    iconTextDark: 'text-rose-300' },
  'Master Data':       { gradient: 'linear-gradient(135deg, #075985, #0ea5e9 55%, #bae6fd)', iconBg: 'bg-sky-50',     iconText: 'text-sky-600',     iconBgDark: 'bg-sky-500/15',     iconTextDark: 'text-sky-300' },
  'People':            { gradient: 'linear-gradient(135deg, #3730a3, #6366f1 55%, #c7d2fe)', iconBg: 'bg-indigo-50',  iconText: 'text-indigo-600',  iconBgDark: 'bg-indigo-500/15',  iconTextDark: 'text-indigo-300' },
  'Content & System':  { gradient: 'linear-gradient(135deg, #86198f, #d946ef 55%, #f5d0fe)', iconBg: 'bg-fuchsia-50', iconText: 'text-fuchsia-600', iconBgDark: 'bg-fuchsia-500/15', iconTextDark: 'text-fuchsia-300' },
};

export const DEFAULT_CATEGORY_STYLE: CategoryStyle = {
  gradient: 'var(--brand-gradient)', iconBg: 'bg-slate-100', iconText: 'text-slate-600',
  iconBgDark: 'bg-white/10', iconTextDark: 'text-slate-300',
};

// Route prefix -> category name, for resolving PageIntro's icon accent from
// the current path. Mirrors NAV_CATEGORIES in layout.tsx — kept as a flat
// list here since PageIntro only needs "which category is this route in",
// not the full role-gated nav structure.
const ROUTE_CATEGORY: [string, string][] = [
  ['/', 'Operations'],
  ['/shipments', 'Operations'],
  ['/booking', 'Operations'],
  ['/pickup-executives', 'Operations'],
  ['/pickup-ops', 'Operations'],
  ['/tracking', 'Operations'],
  ['/manifest', 'Operations'],
  ['/reports/day-end', 'Operations'],
  ['/delivery', 'Operations'],
  ['/crm', 'CRM & Sales'],
  ['/hubs', 'Hub Management'],
  ['/finance', 'Finance'],
  ['/invoices', 'Finance'],
  ['/payments', 'Finance'],
  ['/vendor-bills', 'Finance'],
  ['/reports', 'Finance'],
  ['/incentives', 'Finance'],
  ['/wallet', 'Finance'],
  ['/cash-reconciliation', 'Finance'],
  ['/my-incentives', 'Finance'],
  ['/my-wallet', 'Finance'],
  ['/cash-handover', 'Finance'],
  ['/analytics', 'Analytics'],
  ['/pricing', 'Pricing'],
  ['/master/senders', 'Master Data'],
  ['/master/receivers', 'Master Data'],
  ['/customers', 'People'],
  ['/staff', 'People'],
  ['/kyc', 'People'],
  ['/blog', 'Content & System'],
  ['/coupons', 'Content & System'],
  ['/support', 'Content & System'],
  ['/live-support', 'Content & System'],
  ['/settings', 'Content & System'],
];

export function getCategoryStyleForPath(pathname: string) {
  const match = ROUTE_CATEGORY
    .filter(([href]) => pathname === href || (href !== '/' && pathname.startsWith(href + '/')))
    .sort((a, b) => b[0].length - a[0].length)[0];
  const name = match?.[1];
  return (name && CATEGORY_STYLES[name]) || DEFAULT_CATEGORY_STYLE;
}
