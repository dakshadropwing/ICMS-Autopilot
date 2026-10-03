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
  'CRM & Sales':       { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',  iconText: 'text-[var(--brand-primary)]',  iconBgDark: 'bg-[var(--brand-primary)]/15',  iconTextDark: 'text-[var(--brand-primary)]' },
  'Operations':        { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',    iconText: 'text-[var(--brand-primary)]',    iconBgDark: 'bg-[var(--brand-primary)]/15',    iconTextDark: 'text-[var(--brand-primary)]' },
  'Hub Management':    { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',    iconText: 'text-[var(--brand-primary)]',    iconBgDark: 'bg-[var(--brand-primary)]/15',    iconTextDark: 'text-[var(--brand-primary)]' },
  'Finance':           { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]', iconText: 'text-[var(--brand-primary)]', iconBgDark: 'bg-[var(--brand-primary)]/15', iconTextDark: 'text-[var(--brand-primary)]' },
  'Analytics':         { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',   iconText: 'text-[var(--brand-primary)]',   iconBgDark: 'bg-[var(--brand-primary)]/15',   iconTextDark: 'text-[var(--brand-primary)]' },
  'Pricing':           { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',    iconText: 'text-[var(--brand-primary)]',    iconBgDark: 'bg-[var(--brand-primary)]/15',    iconTextDark: 'text-[var(--brand-primary)]' },
  'Master Data':       { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',     iconText: 'text-[var(--brand-primary)]',     iconBgDark: 'bg-[var(--brand-primary)]/15',     iconTextDark: 'text-[var(--brand-primary)]' },
  'People':            { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]',  iconText: 'text-[var(--brand-primary)]',  iconBgDark: 'bg-[var(--brand-primary)]/15',  iconTextDark: 'text-[var(--brand-primary)]' },
  'Content & System':  { gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--brand-light)]', iconText: 'text-[var(--brand-primary)]', iconBgDark: 'bg-[var(--brand-primary)]/15', iconTextDark: 'text-[var(--brand-primary)]' },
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
