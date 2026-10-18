---
name: uniex-admin-ui
description: Design system and build recipe for UniEx admin portal pages (Next.js 16 + React 19 + Tailwind v4). Use when creating or restyling any page in apps/admin so it matches the approved CRM & Sales Dashboard, the themed and collapsible sidebar, the squircle corners, the interactive charts, and the light/dark theme architecture.
---

# UniEx Admin UI — design skill

Reference implementation (approved): copy its patterns, do not invent new ones. Read these before building.

| File (under `apps/admin/src/app/`) | What it defines |
|---|---|
| `(portal)/components/crm/CrmDashboardSection.tsx` | Page root: header, data loading (`Promise.allSettled`), optimistic follow-up toggle, row layout |
| `(portal)/components/crm/CrmDashboardPanels.tsx` | Shared kit (tones, Panel, IconChip, Avatar, Tag, Segmented, FilterChip, ToggleChip), KPI strip, follow-up checklist, recent leads, team, skeleton |
| `(portal)/components/crm/CrmInsights.tsx` | Interactive panels: pipeline, lead trend, lead sources |
| `(portal)/components/crm/CrmCharts.tsx` | Dependency-free SVG charts: `Sparkline`, `TrendChart`, `DonutChart` |
| `(portal)/components/crm/crmMetrics.ts` | Pure data derivations (monthly trend, stage/source stats, formatting, axis scale) |
| `(portal)/layout.tsx` | Shell: top bar, sidebar, theme toggle and transitions, collapsible groups |
| `(portal)/components/navCategoryStyles.ts` | Per-section colours for the sidebar |
| `globals.css` | Tokens, light/dark scopes, `.btn-compact`, `crm-smooth`, motion keyframes |

---

## 1. Product feel (Operate mode)

UniEx is an operational logistics/CRM platform used all day. The UI is **professional, calm, data-first, compact-but-breathable, colourful with meaning, interactive where it helps, readable in light and dark.**

Do:
- Left-aligned, dense, scannable. Numbers are the strongest element.
- Colour carries meaning (a stage, a source, a follow-up type, a section). One hue = one concept.
- The dashboard owns the five-cell KPI overview and headline brand-green gradient. Workflow tabs should use their own task-focused overview instead of repeating that strip.
- Compact empty states that say what will appear and offer one action.
- Make data explorable: hover tooltips, toggles, filter chips, linked highlighting, click-through filters, checklists that act in place.

Do not:
- Hero banners around titles, big illustrations or big empty-state icons, emoji.
- Gradient text, glassmorphism, glow, bouncing/looping animation.
- Coloured `border-left`/`border-right` stripes, nested cards, cards around every element, pill-shaped buttons, decoration with no meaning.
- Centred layouts, `rounded-2xl`/`rounded-3xl` classes (the `crm-smooth` wrapper sets radii), shadows heavier than `shadow-sm`.
- Fabricated data or fake charts. Use only fields the API returns, or values derived from them.

---

## 2. Stack and hard rules

- Next.js 16 App Router, React 19, TypeScript (no `any`), Tailwind CSS **v4** (CSS-first), `lucide-react`, `@uniex/shared-ui` (`Button`, `cn`, …), pnpm monorepo. Font: Plus Jakarta Sans. Next.js has breaking changes: read `node_modules/next/dist/docs/` before using framework APIs.
- **No new UI or chart libraries.** Charts are hand-written SVG in `CrmCharts.tsx`; simple bars are plain divs.
- Tailwind v4 features in use: container queries (`@container`, `@lg:`, `@4xl:`), the important suffix (`text-white!`), arbitrary values with `color-mix(in_srgb,var(--brand-primary)_12%,white)`, `size-8`, and a **class-based `dark:` variant** (§4).
- Page components are `'use client'`, receive navigation callbacks as props, and fetch through the clients in `@/lib/api`. Dynamic values (bar widths) are the only inline styles.

### Global CSS traps (all have bitten us)

1. `globals.css` has an **unlayered** `a { color: inherit }`, which beats Tailwind colour utilities on `<a>`/`<Link>`. Write link colours with the important suffix: `text-white!`, `text-[var(--text-secondary)]!`.
2. `.btn-primary/.btn-outline/.btn-ghost/.btn-danger` are **pill-shaped with hover lift** and used app-wide. Never edit them. On new pages use `<Button variant="outline" className="btn-compact">` (36px, no lift). These classes are unlayered, so utilities like `rounded-lg`/`bg-white` on a `.btn-*` element are ignored.
3. Legacy `.card`, `.stat-card`, `.table-card`, `.premium-bezel`, `.data-table` and `PageIntro` use a thick bezel ring and big radii. **Do not use them on new/migrated pages**; use the Panel recipe (§7).
4. `usePathname()` includes a trailing slash (`/crm/`); normalise before comparing.
5. `animation-fill-mode: both/forwards` pins the final keyframe and overrides later class changes (it once broke the collapse fade). Use `backwards` for entrance animations that must not stick.
6. Anything in `globals.css` outside `@layer` beats utilities, so override radii/colours with higher-specificity selectors, not utility classes.

---

## 3. Design tokens

In `globals.css` `:root`. Use tokens, never raw hex for neutrals.

| Token | Light | Dark (`[data-app-theme="dark"]`) | Use |
|---|---|---|---|
| `--bg-page` | `#faf9f6` | `#0b100d` | page canvas |
| `--bg-card` | `#ffffff` | `#131a16` | panels, inputs, buttons |
| `--bg-hover` | `#f8fafc` | `rgba(255,255,255,.05)` | row/cell hover |
| `--text-primary` | `#111827` | `#f1f5f3` | headings, values |
| `--text-secondary` | `#4b5563` | `#cbd5cf` | body |
| `--text-subtle` | `#64748b` | `#9db0a6` | metadata, labels (passes AA) |
| `--text-muted` | `#9ca3af` | `#8fa097` | placeholders, "Unassigned" only (fails AA on white) |
| `--border-default` | `#e5e7eb` | `#22302a` | panel borders |
| `--border-strong` | `#d1d5db` | `#2f4137` | outline buttons, leader lines |
| `--border-soft` | `#f1f5f9` | `#1b2620` | row dividers, bar tracks |
| `--brand-primary` | `#255e2d` | same | brand green |
| `--brand-hover` | `#1d4b24` | same | brand text on light, primary hover |

**Radius.** Write normal Tailwind classes: panels `rounded-xl`, blocks `rounded-lg`, tags/chips/checkboxes `rounded-md`, avatars/dots/bars `rounded-full`. Under `crm-smooth` (below) these render as 20px / 14px / small squircles. Border 1px `border-[var(--border-default)]`; shadow at most `shadow-[0_1px_2px_rgb(15_23_42/0.04)]`.

**Smooth "squircle" corners.** Wrap a page root in `crm-smooth`. Inside `@supports (corner-shape: squircle)` it gives every non-circular box iOS-style continuous corners (`corner-shape: squircle`): panels, KPI strip, tags, chips, buttons, segmented controls, checkboxes, tooltips, empty states. Large containers (`rounded-xl` without `size-*`) become 20px, `rounded-lg` blocks 14px, `.btn-compact` 12px, `[role=radiogroup]` 14px / `[role=radio]` 10px; icon tiles keep their size-based radius. `rounded-full` is excluded so circles stay circles. Border, shadow and `overflow-hidden` clipping follow the curve. Unsupported browsers keep ordinary rounded corners. Apply it to other pages as they are migrated.

**Type scale** (Plus Jakarta Sans): page title `text-[22px] md:text-2xl font-semibold leading-tight`; panel title `text-[15px] font-semibold tracking-tight`; body `text-[13px]`; metadata `text-xs`; KPI label `text-[11px] font-semibold uppercase tracking-wide` (the only uppercase besides sidebar group labels); KPI value `text-[28px] font-semibold leading-none tracking-tight tabular-nums`. Always `tabular-nums` on numbers.

**Spacing:** sections `gap-6`; panel grids `gap-4`; panel body `px-4 pb-4`; panel header `min-h-[3.5rem] px-4`; rows `py-1.5`–`py-2.5`; icon-to-text `gap-2.5`/`gap-3`.

---

## 4. Theme architecture (light/dark)

Two independent scopes, one toggle.

**Toggle** (sidebar header; `aria-label="Switch to dark theme"` / `"…light theme"`): `sidebarTheme: 'light'|'dark'` in `layout.tsx`, persisted in `localStorage['sidebarTheme']`. First visit follows `prefers-color-scheme`; initial render is `'light'` (avoids an SSR mismatch).

**Sidebar scope** — `<aside data-theme={sidebarTheme}>`; `globals.css` re-points tokens:

| | light | dark |
|---|---|---|
| `--bg-sidebar` | `#ffffff` | `#0e1411` |
| `--border-sidebar` | `#e7e5df` | `#1d2822` |
| `--text-primary` | `#111827` | `#f3f6f4` |
| `--text-secondary` | `#374151` | `#cbd5cf` |
| `--text-muted` | `#6b7280` | `#8fa097` |
| `.sidebar-hover-tint:hover` | `rgba(17,24,39,.05)` | `rgba(255,255,255,.07)` |

The root `--bg-sidebar` is a fixed dark navy, so always define **both** `aside[data-theme]` blocks (a "light" sidebar inheriting root tokens renders dark-on-dark).

**Page scope** — the content column (top bar + page) gets `data-app-theme`:

```tsx
/** Routes whose page area has a dark palette. Add a route once its page is migrated. */
const DARK_READY_ROUTES = ['/crm'];
const appTheme = DARK_READY_ROUTES.includes((pathname ?? '').replace(/\/+$/, '') || '/') ? sidebarTheme : 'light';
<div data-app-theme={appTheme} className="… bg-[var(--bg-page)] text-[var(--text-primary)]">
```

- The sidebar always follows the toggle. A page goes dark only if its route is in `DARK_READY_ROUTES`; other pages keep hard-coded white surfaces and stay light.
- `[data-app-theme="dark"]` re-points the neutral tokens, sets `color-scheme: dark`, themes scrollbars and `.skeleton`, and remaps the top bar's hard-coded utilities.
- `dark:` is **class-based**, scoped to that attribute (`@custom-variant dark (&:where([data-app-theme="dark"], [data-app-theme="dark"] *))`). It does **not** follow the OS setting.

**Making a page dark-ready**
1. Replace neutrals with tokens: `bg-white`→`bg-[var(--bg-card)]`, `text-slate-900`→`text-[var(--text-primary)]`, `text-slate-700`→`…secondary`, `text-slate-500/600`→`…subtle`, `border-slate-100`/`divide-slate-100`→`…[var(--border-soft)]`, `hover:bg-slate-50`→`hover:bg-[var(--bg-hover)]`.
2. Every coloured surface needs a `dark:` twin (the tone table has them): `bg-sky-50 dark:bg-sky-500/10`, `text-sky-700 dark:text-sky-300`, `ring-sky-200 dark:ring-sky-400/30`, `border-sky-100 dark:border-sky-400/15`; red banners `bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-300`.
3. Brand-green text: `text-[var(--brand-hover)] dark:text-emerald-300`.
4. Add the route to `DARK_READY_ROUTES` and check both themes.

---

## 5. Colour system

Brand green anchors the page; every other hue marks one kind of thing. Write class strings in full so Tailwind sees them. The kit defines a `TONES` table; each tone has 7 strings:

```ts
type Tone = 'brand'|'sky'|'indigo'|'violet'|'amber'|'orange'|'teal'|'rose'|'red'|'slate';
interface ToneClasses {
  badge: string;      // tinted tag with hairline ring (light + dark)
  solid: string;      // solid fill for dots and bars
  text: string;       // readable text in this hue (light + dark)
  avatar: string;     // solid -600/-700 + white initials
  icon: string;       // saturated tile + white icon, e.g. 'bg-sky-500 text-white'
  tint: string;       // light wash for headers, KPI cells, empty states
  tintBorder: string;
}
sky: {
  badge:  'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30',
  solid:  'bg-sky-500', text: 'text-sky-700 dark:text-sky-300', avatar: 'bg-sky-600 text-white',
  icon:   'bg-sky-500 text-white', tint: 'bg-sky-50 dark:bg-sky-500/10', tintBorder: 'border-sky-100 dark:border-sky-400/15',
}
// brand: color-mix(in_srgb,var(--brand-primary)_9%,white) light tints, emerald-500/10-15 dark tints.
// red text: text-red-600 dark:text-red-400. Amber/orange avatars use -700; amber badges use text-amber-800.
```

**Meaning map (reuse):**
- Pipeline stages: New=sky, Contacted=indigo, Qualified=violet, Requirement Identified=amber, Quotation Sent=orange, Negotiation=teal, **Won=brand**, **Lost=red**.
- Lead sources, by rank (pastel donut): sky, violet, orange, amber, emerald, rose, then slate "N others".
- Lead score: Hot=red, Warm=amber, Cold=sky (meter fill + filter chips).
- Follow-up types: Call=sky (Phone), Email=violet (Mail), Meeting/Visit=amber (Users), WhatsApp=brand (MessageCircle), other=slate (Bell). Due tags: overdue=red, today=amber, later=slate, done=brand.
- Avatars: hash the name onto sky, violet, amber, teal, rose, indigo, orange.
- KPI tiles: Total=sky (Users), Qualified=violet (Target), Converted=brand (BadgeCheck), Follow-ups=amber (Bell; note red when overdue>0), **Pipeline value=featured brand gradient** (IndianRupee).
- Panel header icons: pipeline=indigo (Layers), follow-ups=amber (CalendarClock), leads=sky (UserPlus), sources=violet (PieChart), team=teal (Trophy), trend=brand (TrendingUp).

### Sidebar section colours (`navCategoryStyles.ts`)

Per section: `iconBg/iconText` (light chip), `iconBgDark/iconTextDark` (dark chip), `dot` (label dot + rail marker), `active` (active-item gradient + glow, deep enough for white text).

| Section | Hue | `active` classes |
|---|---|---|
| CRM & Sales | violet | `from-violet-700 to-violet-600 shadow-violet-700/30` |
| Operations | blue | `from-blue-700 to-blue-600 shadow-blue-700/30` |
| Hub Management | cyan | `from-cyan-800 to-cyan-700 shadow-cyan-800/30` |
| Finance | amber | `from-amber-800 to-amber-700 shadow-amber-800/30` |
| Analytics | indigo | `from-indigo-700 to-indigo-600 shadow-indigo-700/30` |
| Pricing | orange | `from-orange-800 to-orange-700 shadow-orange-800/30` |
| Master Data | slate | `from-slate-700 to-slate-600 shadow-slate-700/30` |
| People | rose | `from-rose-700 to-rose-600 shadow-rose-700/30` |
| Marketing & Content (alias of `Content & System`) | fuchsia | `from-fuchsia-800 to-fuchsia-700 shadow-fuchsia-800/30` |

The key must match the group `name` in `layout.tsx` exactly (a mismatch silently falls back to the default style; add an alias when a group is renamed). Unknown section = brand green `from-[#1d5a28] to-[#2a7c39] shadow-[#1d5a28]/30`. The Super Admin link stays brand green.

---

## 6. Shell: top bar and sidebar

**Top bar:** sticky, `h-16` (64px), translucent `bg-[var(--bg-page)]/80` with backdrop blur and a hairline border; search pill (`py-2`, ⌘K hint), notification bell, tenant/role badge. The sidebar brand header is also `h-16` so the divider line is continuous across both.

**Sidebar**
- Width: mobile drawer `w-64`; desktop `lg:w-60` (240px; use an animatable width, not `max-w`); collapsed icon rail `lg:w-20`. The mobile drawer has a backdrop that fades in and out.
- Header (logo tile 40px, tenant name, role label, theme toggle, mobile close); footer (profile + sign-out); the collapse button floats on the right edge.
- **Group header (dropdown):** a full-width `<button aria-expanded aria-controls>`: `[dot] SECTION ⌄ ———`, `text-[11px] font-extrabold tracking-[0.1em] uppercase`, coloured with the section's `iconText`/`iconTextDark`. The chevron (`ChevronDown`, rotates to `-rotate-90` when closed) sits **right after the name**, before the `h-px flex-1 bg-current opacity-20` rule.
- **Group body:** a `grid` wrapper animating `grid-template-rows` `0fr`↔`1fr` (+ opacity, 300ms) around an inner `min-h-0 overflow-hidden`; `inert` while closed so hidden links cannot be tabbed to. Closed groups persist in `localStorage['sidebarClosedGroups']`. Navigating into a closed group opens it (derived state adjusted during render via `syncedPath`, re-run once storage loads). A closed group containing the current page shows a ringed dot.
- **Icon rail:** `railMode = collapsed && isDesktop` has no headers, so every group shows its items, headers leave the tab order, and a `h-1 w-6` colour bar marks each section.
- **Nav item:** `flex items-center gap-3 pl-2.5 pr-3 py-2 rounded-[12px] text-sm font-semibold`. Icon in a `w-7 h-7 rounded-[9px]` tile (inactive = section `iconBg/iconText`, dark = `iconBgDark/iconTextDark`; active = `bg-white/15` + white icon).
  - Inactive: `sidebar-hover-tint text-[var(--text-secondary)]! hover:text-[var(--text-primary)]!`
  - Active: ``bg-gradient-to-br ${style.active} text-white! shadow-sm`` + `aria-current="page"`. No scale transform.
- Sign-out hover: `hover:text-red-500 hover:bg-red-500/10` (theme-safe). Scrollbars are themed per sidebar theme.

---

## 7. Page anatomy and recipes

### Choose the pattern for the job

The dashboard layout below is an overview reference, not a template for every tab. Share tokens, typography, panel primitives and accessibility behavior; give each workflow its own information hierarchy.

- **Leads — triage toolbar:** directory count and high-intent shortcuts above the searchable contact table.
- **Pipeline — deal-flow ribbon:** open value, outcome filters and a real stage distribution above the kanban board.
- **Follow-ups — daily briefing:** local date, overdue attention and the next reminder above the agenda checklist.
- **Sales Tasks — priority backlog:** remaining work and interactive urgency bars above the deliverable checklist.
- **Quotations — review desk:** waiting/sent document counts and pricing/margin actions with the quotation list.

Do not add a five-card KPI strip or a featured green metric merely to match the dashboard. New workspace pages must choose a useful pattern for their own job. Skeletons should mirror that page-specific shape.


```
<div className="crm-smooth flex flex-col gap-6 sm:-m-4 lg:-m-8">   // negative margin offsets the shell's 24/40/56px padding to a uniform 24px
  <header/>                    // title + description left, actions right
  <KpiStrip/>                  // one bordered strip of 5 cells
  <div className="@container"><div className="grid grid-cols-1 gap-4 @4xl:grid-cols-3">
    Pipeline (span 2) | Follow-ups checklist
    Lead trend (span 2) | Lead sources donut
    Recent leads (span 3)
    Team performance (span 3, only when data exists)
  </div></div>
</div>
```
Use **container queries** (not viewport breakpoints) so layouts react to sidebar collapse.

### Header
```tsx
<header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
  <div className="min-w-0">
    <h1 className="text-[22px] font-semibold leading-tight text-[var(--text-primary)] md:text-2xl">Page title</h1>
    <p className="mt-1 text-[13px] text-[var(--text-subtle)] md:text-sm">One-line description</p>
  </div>
  <div className="flex flex-wrap items-center gap-2">
    <Button variant="outline" className="btn-compact">Secondary</Button>
    <Button variant="primary" className="btn-compact order-first sm:order-last"><Plus size={14} aria-hidden="true" />Primary</Button>
  </div>
</header>
```
No icon tile, stat badge or bezel. Primary action rightmost (first on mobile). `<h1>` once per page, `<h2>` per panel.

### Panel (the only container)
```tsx
<section className="@container flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] shadow-[0_1px_2px_rgb(15_23_42/0.04)]">
  <header className={cn('mb-3 flex min-h-[3.5rem] items-center justify-between gap-3 rounded-t-xl border-b px-4', TONES[tone].tint, TONES[tone].tintBorder)}>
    <div className="flex min-w-0 items-center gap-2.5">
      <IconChip icon={Icon} tone={tone} />
      <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">Title</h2>
    </div>
    <PanelLink onClick={…}>View all</PanelLink>   {/* text-[13px] font-medium brand text + ArrowUpRight 14, hover:underline */}
  </header>
  <div className="flex-1 px-4 pb-4">…</div>
</section>
```

### IconChip / Avatar / Tag
```tsx
// IconChip: md = size-8 rounded-lg (icon 16), lg = size-10 rounded-xl (icon 20)
<span className={cn('flex shrink-0 items-center justify-center shadow-sm', size==='lg'?'size-10 rounded-xl':'size-8 rounded-lg', TONES[tone].icon)}><Icon size={16} aria-hidden="true"/></span>
// Avatar (aria-hidden): size-8 rounded-full text-[11px] font-semibold + TONES[hash].avatar; initials = first letters of the first two words
// Tag: 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset' + TONES[tone].badge
```

### KPI strip (single bordered container, hairline cells)
```tsx
<ul className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--border-default)] shadow-[0_1px_2px_rgb(15_23_42/0.04)] @5xl:grid-cols-5">
  <li className={cn('bg-[var(--bg-card)]', isLast && 'col-span-2 @5xl:col-span-1')}>
    <button type="button" className={cn('flex h-full w-full cursor-pointer flex-col items-stretch px-4 py-4 text-left transition-colors focus-visible:relative focus-visible:z-10',
      featured ? 'bg-gradient-to-br from-[#1d5a28] to-[#2a7c39] hover:brightness-110'
               : cn(TONES[tone].tint, 'hover:brightness-95 dark:hover:brightness-125'))}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-subtle)]">Label</span>
        <IconChip …/>   {/* featured: bg-white/20 text-white tile; label text-white/80 */}
      </span>
      <span className="mt-2 flex items-end justify-between gap-2">
        <span className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">148</span>
        <Sparkline values={monthly} tone="sky" />          {/* only where a real series exists */}
      </span>
      <span className="mt-2 flex items-center justify-between gap-2">
        <span className={cn('text-xs font-medium tabular-nums', TONES[noteTone].text)}>22 new</span>
        <DeltaChip delta={…} />                              {/* month-over-month, hidden when unchanged */}
      </span>
    </button>
  </li>
</ul>
```
2 columns on narrow, 5 on `@5xl`; the headline cell spans 2 when 2-column. Every cell is a real `<button>` that navigates/filters. `DeltaChip` = `TrendingUp`/`TrendingDown` 12px + `%` (or `+N` when there is no previous value), brand text for up, red for down, `title="Compared with last month"`.

### Controls
- `Segmented` (radiogroup): Count|Value, Leads|Value, 3M|6M|12M, Revenue|Won|Win rate. Active = `bg-[var(--brand-primary)] text-white`.
- `FilterChip` (single-select with a count, `aria-pressed`, tone-filled when active): follow-up buckets, lead score.
- `ToggleChip` (chart series legend, `aria-pressed`; the last visible series cannot be hidden).

### Pipeline panel
Stat tiles on a tinted strip (Open leads, Avg open deal, Win rate, Lost) → Count|Value switch → stacked bar (`flex h-2.5 gap-0.5 overflow-hidden rounded-full`, `role="img"` + `aria-label`, segment widths via `style`) → rows (`size-2.5` dot, name, a `hidden @lg:block h-1.5 w-28` mini bar, bold metric, `w-10` percent). Hovering a row or segment dims the rest (`opacity-30`); both are buttons that navigate to `leads?stage=…`. Value mode uses `formatCompactInr` (₹1.25 Cr / ₹12.5 L / ₹98K).

### Follow-ups checklist
Each row: a `role="checkbox"` button (20px, `rounded-md border-2`; brand fill + animated check when done; red border when overdue), title (struck through and muted when done), a meta line with a tone-coloured type icon · lead · type, and a Tag (`Nd overdue` / time / date / `Done`). A `role="progressbar"` shows "N of M done today" (completed today ÷ completed today + due-today-or-overdue). Filter chips: All / Overdue / Today / Upcoming / Done, each with a count; max 6 rows plus "+N more".

Toggling is **optimistic**: the parent updates state immediately, calls `updateFollowup(id, { status: 'completed', outcome: 'Follow-up completed successfully.' })` (or `{ status: 'pending' }` to undo), refreshes the dashboard KPIs, and on failure rolls back and returns `false` so the panel shows an inline `role="alert"`. The checkbox is disabled while saving. Items toggled in the session are pinned in place so the result stays visible and undoable.

### Charts (`CrmCharts.tsx`, no library)
- `TrendChart`: smooth no-overshoot curves (`smoothPath`), tidy axis (`niceScale`, ≤5 intervals), hover/touch crosshair with a highlighted column and tooltip, keyboard arrows/Home/End/Esc, sr-only data table, lines draw in via `.chart-draw` (`pathLength` normalised to 1), areas fade via `.chart-fade`. Colours from `CHART_TONES` (Tailwind `stroke-*`/`fill-*` with `dark:` twins).
- `Sparkline`: 72×28, area + line + end dot; returns `null` for an all-zero series.
- `DonutChart` (lead sources): thick pastel ring with thin separators and **outside labels on leader lines** (`Web: 35%`; two-line name/percent when narrow). Hover/focus a label or slice pops it, dims the rest and shows its count in the centre; click/Enter filters (`leads?source=…`); label groups are `role="button"` and tabbable; labels are kept clear of each other. Falls back to a compact legend under the ring when the panel is too narrow. Shows 6 named sources then an unclickable slate "N others" slice. A "Top source / Share of leads" stat strip sits below.
- **Never chart placeholder data.** The backend's `conversion_trend` is hard-coded fake months. Derive trends from lead records (`buildMonthly`: created month for leads and value; `converted_at ?? updated_at` month for conversions).

### Recent leads and team tables
Plain `<table className="w-full min-w-[22rem] text-left text-[13px]">` in `overflow-x-auto`; header row `border-b border-[var(--border-soft)] text-xs font-medium text-[var(--text-subtle)]` (no uppercase), `scope="col"`; body `divide-y divide-[var(--border-soft)]`, cells `py-2.5 px-3`, row hover `hover:bg-[var(--bg-hover)]`. Lead column = Avatar + name + company; Stage = Tag; Score = `ScoreMeter` (`h-1.5 w-14` track + number, tone by Hot/Warm/Cold); money right-aligned `tabular-nums font-medium`; "Added" uses `relativeDay`. Hide low-priority columns by **panel width** (Owner `@lg`, Score `@xl`, Source/Added `@2xl`), never by viewport. Recent leads has Hot/Warm/Cold filter chips and shows 6 rows. Team is sortable (Revenue/Won/Win rate), with rank badges (gold #1), a ranking bar and win-rate %.

### Empty / error / loading
- Empty (compact, left-aligned, tinted to the panel tone): `flex items-start gap-3 rounded-lg p-3` + `TONES[tone].tint`, IconChip `lg`, title `text-sm font-medium`, description `text-[13px]` subtle, optional `btn-compact` action. Copy: *"No pipeline data yet / Add your first lead to begin tracking opportunities…"*, *"No follow-ups due / You're all caught up."* (not an error).
- Error: page-level `role="alert"` (`rounded-xl border-red-200 bg-red-50 dark:border-red-500/30 dark:bg-red-500/10`, message + Retry) with the header still rendered; per-panel failure shows its own alert strip with Retry. `null` = failed, `[]` = empty. Fetch secondary data with `Promise.allSettled` so one failure never blanks the page.
- Loading: skeleton mirroring the loaded grid (same panels, `h-[6.75rem]` KPI cells, `.skeleton` rows, a `h-56` block for the chart, a round block for the donut); `sr-only role="status"` text and `aria-busy`.

### Data formatting
- INR `Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})` → `₹1,25,62,000`; compact for charts. Counts `en-IN`. Conversion `Number(x.toFixed(1))`.
- Dates: parse `YYYY-MM-DD` as a local day (no UTC shift); show `2 Oct`; overdue = whole days before today. Backend timestamps are naive UTC: append `Z` before comparing to the local day.
- Guard optional fields with `??`; show `—` or `Unassigned`, never blanks.

---

## 8. Motion

All motion is purposeful and disabled under `prefers-reduced-motion`.
- **Theme switch:** a View Transition reveals the new theme as a circle growing from the toggle (700ms, `cubic-bezier(0.22,1,0.36,1)`, `clip-path` on `::view-transition-new(root)`); the sun/moon icon spins in (`.theme-icon-in`, 500ms). Browsers without View Transitions get a 350ms colour fade (`html.theme-fade`). Page code needs nothing extra beyond tokens and `dark:` twins. (Transitions are skipped when the page is hidden, so test with the browser visible.)
- **Sidebar open/collapse:** the aside eases `width`/`transform` over 350ms `cubic-bezier(0.32,0.72,0,1)`. Rail text never uses `lg:hidden`; it uses `railText(collapsed)` (fades, slides 8px left, clamps `max-width` over 300ms), and surrounding gap/padding transition too (`lg:gap-0`, `lg:px-0`). Group labels shrink (`max-h-0`) while their colour bar grows. When the nav opens (rail expands, drawer opens) a `cascade` counter bumps, remounting sections so items play `.nav-cascade` (420ms, staggered `catIdx*60 + itemIdx*24`ms, `fill-mode: backwards`); it stays 0 on first load so there is no entrance on initial render.
- **Charts:** lines draw in (900ms), areas fade (700ms), donut slices pop on hover (stroke width + dim others), bars ease width over 500ms. Checkbox check pops with `scale-in`.
- No looping or decorative animation.

---

## 9. Accessibility checklist

- Semantic headings (h1 page, h2 panels), `<ul>/<li>`, `<table>` with `scope="col"`.
- Everything clickable is a `<button>` or `<a>`; visible focus (global `*:focus-visible` brand outline; KPI cells add `focus-visible:relative focus-visible:z-10`).
- Icon-only controls have `aria-label`; decorative icons and dots have `aria-hidden="true"`; the stacked bar and charts have `role="img"` + a label, charts also an sr-only data table and keyboard navigation.
- Checkboxes use `role="checkbox"` + `aria-checked`; filters use `aria-pressed`; switches use `role="radiogroup"/"radio"`; progress uses `role="progressbar"` with values; closed sidebar groups are `inert`.
- Contrast ≥ 4.5:1 in both themes (use `--text-subtle`, never `--text-muted`, for meaningful text; white text only on `-600/-700+` fills).
- Active nav item has `aria-current="page"`. No horizontal page overflow at 375px; tables scroll inside their own `overflow-x-auto`.

---

## 10. Build and verify workflow

1. Read the reference files. Inspect the target page's data types/API; do not invent fields; check whether a backend field is real before charting it.
2. Build with tokens + the tone table; add `dark:` twins as you go; wrap the root in `crm-smooth`; add the route to `DARK_READY_ROUTES`.
3. Type-check (the admin app has no local `typescript`/ESLint): `export PATH=$HOME/.nvm/versions/node/v22.23.2/bin:$PATH; node <repo>/node_modules/.pnpm/typescript@5.9.3/node_modules/typescript/bin/tsc --noEmit -p apps/admin`. There are 9 existing errors in other files (`ManifestSection`, `kyc`, `pickup-executives`); yours must add none.
4. Run `python3 start.py` (frontends 3000/3001/3002, API 8000). Admin = `http://localhost:3001`; sign in with the local demo admin from the backend seed scripts. A fresh browser profile needs signing in again.
5. Verify in one batched pass: empty, populated, error and partial-failure states; light and dark via the sidebar toggle; collapsed rail; 1440 / 1024 / 375 widths; keyboard; console clean.
   - Mock API responses with a **throwaway route** (e.g. `(portal)/zz-…/page.tsx` that patches `window.fetch` at module load, temporarily added to `DARK_READY_ROUTES`); never write junk or test completions to the dev database; delete the route and revert the list afterwards. Patching `fetch` at runtime is lost on any full reload.
   - React listens to `pointerover`/`pointerout`, so synthetic `pointerenter` events do not trigger hover handlers in tests.
6. Do not commit unless asked; do not touch unrelated pages or the global `.btn-*`, `.card`, `.stat-card`, `.premium-bezel` classes.

### Known gaps to be aware of
- Backend `conversion_trend` is placeholder data (unused). The leads endpoint has no limit, and the dashboard fetches all leads to derive trends; add a limit before lead counts get large.
- Un-completing a follow-up sets `status: 'pending'` but the backend leaves the old `completed_at` set.
- The "Qualified" KPI counts stages Qualified→Negotiation, but its click-through filters only `stage=Qualified`.

---

## 11. Prompt template for another AI

> You are building the **{Page name}** page in the UniEx admin portal (`apps/admin`, Next.js 16, React 19, Tailwind v4). Follow the `uniex-admin-ui` design skill exactly: compact operational layout, the Panel/KPI/Tag/IconChip/Avatar/Segmented/FilterChip recipes, the tone colour table, theme tokens with `dark:` twins, container queries, `btn-compact` buttons, the `crm-smooth` squircle wrapper, skeleton/empty/error states, optimistic actions with rollback, the motion rules and the accessibility checklist. Where data is explorable, use the `CrmCharts` primitives (sparkline, trend chart, donut) with hover/keyboard interaction and linked highlighting instead of static visuals, but only on real data returned by the API or derived from it. Reuse the `CrmDashboardPanels.tsx` kit (copy, don't import CRM-specific parts). Make the page dark-ready and add its route to `DARK_READY_ROUTES`. Do not modify other pages or global button/card CSS. Verify with the type-check command and a throwaway mock route; show empty, populated, error, light and dark states. Report files changed and the route to inspect.
