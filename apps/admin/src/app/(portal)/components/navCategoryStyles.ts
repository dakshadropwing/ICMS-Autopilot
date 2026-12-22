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
  /** Solid swatch for the section label's dot and the collapsed-rail marker. */
  dot: string;
  /** Active nav item: gradient + glow, deep enough for white text (>= 4.5:1). */
  active: string;
}

export const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  'CRM & Sales':       { gradient: 'linear-gradient(135deg, #5b21b6, #7c3aed, #a78bfa)', iconBg: 'bg-violet-100',  iconText: 'text-violet-700',  iconBgDark: 'bg-violet-500/15',  iconTextDark: 'text-violet-300', dot: 'bg-violet-500', active: 'from-violet-700 to-violet-600 shadow-violet-700/30' },
  'Operations':        { gradient: 'linear-gradient(135deg, #1e40af, #2563eb, #60a5fa)', iconBg: 'bg-blue-100',    iconText: 'text-blue-700',    iconBgDark: 'bg-blue-500/15',    iconTextDark: 'text-blue-300', dot: 'bg-blue-500', active: 'from-blue-700 to-blue-600 shadow-blue-700/30' },
  'Hub Management':    { gradient: 'linear-gradient(135deg, #0e7490, #0891b2, #22d3ee)', iconBg: 'bg-cyan-100',    iconText: 'text-cyan-700',    iconBgDark: 'bg-cyan-500/15',    iconTextDark: 'text-cyan-300', dot: 'bg-cyan-500', active: 'from-cyan-800 to-cyan-700 shadow-cyan-800/30' },
  'Finance':           { gradient: 'linear-gradient(135deg, #92400e, #b45309, #fbbf24)', iconBg: 'bg-amber-100',   iconText: 'text-amber-700',   iconBgDark: 'bg-amber-500/15',   iconTextDark: 'text-amber-300', dot: 'bg-amber-500', active: 'from-amber-800 to-amber-700 shadow-amber-800/30' },
  'Analytics':         { gradient: 'linear-gradient(135deg, #3730a3, #4338ca, #818cf8)', iconBg: 'bg-indigo-100',  iconText: 'text-indigo-700',  iconBgDark: 'bg-indigo-500/15',  iconTextDark: 'text-indigo-300', dot: 'bg-indigo-500', active: 'from-indigo-700 to-indigo-600 shadow-indigo-700/30' },
  'Pricing':           { gradient: 'linear-gradient(135deg, #9a3412, #c2410c, #fb923c)', iconBg: 'bg-orange-100',  iconText: 'text-orange-700',  iconBgDark: 'bg-orange-500/15',  iconTextDark: 'text-orange-300', dot: 'bg-orange-500', active: 'from-orange-800 to-orange-700 shadow-orange-800/30' },
  'Master Data':       { gradient: 'linear-gradient(135deg, #334155, #475569, #94a3b8)', iconBg: 'bg-[var(--bg-surface-hover)]',   iconText: 'text-[var(--text-secondary)]',   iconBgDark: 'bg-slate-500/15',   iconTextDark: 'text-slate-300', dot: 'bg-slate-500', active: 'from-slate-700 to-slate-600 shadow-slate-700/30' },
  'People':            { gradient: 'linear-gradient(135deg, #9f1239, #be185d, #fb7185)', iconBg: 'bg-rose-100',    iconText: 'text-rose-700',    iconBgDark: 'bg-rose-500/15',    iconTextDark: 'text-rose-300', dot: 'bg-rose-500', active: 'from-rose-700 to-rose-600 shadow-rose-700/30' },
  'Content & System':  { gradient: 'linear-gradient(135deg, #86198f, #a21caf, #e879f9)', iconBg: 'bg-fuchsia-100', iconText: 'text-fuchsia-700', iconBgDark: 'bg-fuchsia-500/15', iconTextDark: 'text-fuchsia-300', dot: 'bg-fuchsia-500', active: 'from-fuchsia-800 to-fuchsia-700 shadow-fuchsia-800/30' },
};

// The sidebar group is named "Marketing & Content" in layout.tsx; "Content & System" is the name
// PageIntro's route table still uses. Both share one style so neither falls back to the default.
CATEGORY_STYLES['Marketing & Content'] = CATEGORY_STYLES['Content & System'];
CATEGORY_STYLES['Hub Management & Operations'] = CATEGORY_STYLES['Hub Management'];
CATEGORY_STYLES['Operations & Logistics'] = CATEGORY_STYLES['Operations'];
CATEGORY_STYLES['Hub Operations'] = CATEGORY_STYLES['Hub Management'];
CATEGORY_STYLES['Sales & CRM'] = CATEGORY_STYLES['CRM & Sales'];
CATEGORY_STYLES['Finance & Pricing'] = CATEGORY_STYLES['Finance'];
CATEGORY_STYLES['Administration & Tools'] = CATEGORY_STYLES['Content & System'];

export const DEFAULT_CATEGORY_STYLE: CategoryStyle = {
  gradient: 'var(--brand-gradient)', iconBg: 'bg-[var(--bg-surface-hover)]', iconText: 'text-[var(--text-secondary)]',
  iconBgDark: 'bg-[var(--bg-card)]/10', iconTextDark: 'text-slate-300', dot: 'bg-slate-400',
  active: 'from-[#1d5a28] to-[#2a7c39] shadow-[#1d5a28]/30',
};

// Route prefix -> category name, for resolving PageIntro's icon accent from
// the current path. Mirrors NAV_CATEGORIES in layout.tsx — kept as a flat
// list here since PageIntro only needs "which category is this route in",
// not the full role-gated nav structure.
const ROUTE_CATEGORY: [string, string][] = [
  ['/', 'Operations'],
  ['/shipments', 'Operations'],
  ['/package-categories', 'Operations'],
  ['/booking', 'Operations'],
  ['/manifest', 'Operations'],
  ['/reports/day-end', 'Operations'],
  ['/delivery-partners', 'Operations'],
  ['/delivery', 'Operations'],
  ['/crm', 'CRM & Sales'],
  ['/hubs', 'Hub Management'],
  ['/hub-reports', 'Hub Management'],
  ['/hub-agent', 'Hub Management'],
  ['/finance', 'Finance'],
  ['/invoices', 'Finance'],
  ['/payments', 'Finance'],
  ['/vendor-bills', 'Finance'],
  ['/cash-reconciliation', 'Finance'],
  ['/incentives', 'Finance'],
  ['/wallet', 'Finance'],
  ['/my-incentives', 'Operations'],
  ['/my-wallet', 'Operations'],
  ['/analytics', 'Analytics'],
  ['/pricing', 'Pricing'],
  ['/customers', 'People'],
  ['/staff', 'People'],
  ['/kyc', 'People'],
  ['/blog', 'Content & System'],
  ['/coupons', 'Content & System'],
  ['/support', 'Content & System'],
  ['/live-support', 'Content & System'],
  ['/settings', 'Content & System'],
  ['/subscription', 'Content & System'],
];

export function getCategoryStyleForPath(pathname: string) {
  const match = ROUTE_CATEGORY
    .filter(([href]) => pathname === href || (href !== '/' && pathname.startsWith(href + '/')))
    .sort((a, b) => b[0].length - a[0].length)[0];
  const name = match?.[1];
  return (name && CATEGORY_STYLES[name]) || DEFAULT_CATEGORY_STYLE;
}
