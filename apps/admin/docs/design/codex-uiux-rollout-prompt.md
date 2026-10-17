# Codex task: UI/UX rollout for the UniEx admin portal

You are a senior product engineer and UI/UX designer taking over an in-progress redesign. One page, **CRM & Sales → Dashboard**, has been designed, approved and locked as the reference. Your job is to bring the **other admin pages** up to the same standard, **one page at a time**, using that page and the design skill as your source of truth. The product owner reviews each page manually before authorising the next.

---

## 0. Read this first, in this order

1. **The design skill (authoritative spec):** `apps/admin/docs/design/uniex-admin-ui-skill.md`. Read all of it. It defines tokens, the colour/tone system, light/dark architecture, squircle corners, the sidebar, page anatomy, component recipes, charts, motion, accessibility, the verify workflow, known gaps and traps. When this prompt and the skill disagree, the skill wins.
2. **The reference implementation (copy its patterns):** all under `apps/admin/src/app/(portal)/components/crm/`
   - `CrmDashboardSection.tsx`: page root, data loading with `Promise.allSettled`, optimistic action with rollback, layout
   - `CrmDashboardPanels.tsx`: the shared kit (tones, Panel, IconChip, Avatar, Tag, Segmented, FilterChip, ToggleChip, KPI strip, checklist, tables, skeleton)
   - `CrmInsights.tsx`, `CrmCharts.tsx`, `crmMetrics.ts`: interactive panels, SVG charts, pure data derivations
3. **The shell:** `apps/admin/src/app/(portal)/layout.tsx` (top bar, sidebar, theme toggle, `DARK_READY_ROUTES`), `.../components/navCategoryStyles.ts`, and `apps/admin/src/app/globals.css` (tokens, `.btn-compact`, `crm-smooth`, motion).
4. **Next.js warning:** `apps/admin/AGENTS.md` says this is *not* the Next.js you know. Read the relevant guide in `node_modules/next/dist/docs/` before using any framework API.

Open the reference page in the running app (`/crm`) and look at it in light **and** dark before writing code. Match what you see.

---

## 1. Project context

- **UniEx**: a multi-tenant logistics/shipping platform. This is the **operations admin portal** (`apps/admin`, port 3001). Backend: FastAPI in `backend/` (port 8000). Monorepo (pnpm + Turborepo); shared UI in `packages/shared-ui` (`Button`, `cn`, …), API client in `packages/api-client`.
- Stack: Next.js 16 App Router, React 19, TypeScript, **Tailwind v4**, `lucide-react`. No new UI or chart libraries, ever.
- Run everything: from the repo root `python3 start.py` (frontends 3000/3001/3002, API 8000). If the ports are busy, find what holds them; don't kill processes you didn't start without asking.
- Node: use Node 22 (`export PATH=$HOME/.nvm/versions/node/v22.23.2/bin:$PATH`).
- Type-check (the admin app has no local `typescript`/ESLint): `node <repo>/node_modules/.pnpm/typescript@5.9.3/node_modules/typescript/bin/tsc --noEmit -p apps/admin`. There are **9 pre-existing errors** in other files (`ManifestSection`, `kyc`, `pickup-executives`). Your changes must add **zero**.
- The git tree contains the owner's uncommitted work. Run `git status` first, never revert changes you did not make, never `git add -A`, and **do not commit or push** (the owner commits).

---

## 2. What "done" means for a page

A migrated page looks and behaves like the CRM dashboard:

- Layout: compact operational header (title, one-line description, actions), then a workflow-specific overview where it helps, then panels. Keep the dashboard KPI strip on the dashboard; use triage, deal flow, agenda, priority backlog or review-desk patterns on the relevant tabs. No `PageIntro` hero, no legacy `.card/.stat-card/.table-card/.premium-bezel/.data-table` styling.
- Visuals: tokens only for neutrals; tone colours with meaning; tinted panel headers and saturated icon chips; `crm-smooth` squircle corners on the page root; compact `btn-compact` buttons; tabular numbers; Indian currency formatting.
- **Interactive where it helps**, never decorative: filter chips with counts, segmented switches, hover/keyboard tooltips, linked highlighting, click-through filters, in-place actions with optimistic update and rollback. Charts only on real data (use the `CrmCharts` primitives).
- States: skeleton that mirrors the layout, compact left-aligned empty states, inline error with Retry, per-panel partial failure.
- **Dark-ready**: every surface themed through tokens and `dark:` twins, and the route added to `DARK_READY_ROUTES`. Check both themes.
- Responsive with container queries, no horizontal page overflow at 375px, accessible (see the skill's checklist), motion respects `prefers-reduced-motion`.
- **Every existing function still works**: forms, modals, bulk actions, exports, permissions, links, query-string filters. This is a restyle and UX upgrade, not a rewrite of business logic.

---

## 3. Hard rules

1. **One page per iteration.** Finish it, verify it, report, then **stop and wait for approval** before the next page.
2. **Scope discipline.** Do not touch unrelated pages. Do not edit the global `.btn-*`, `.card`, `.stat-card`, `.premium-bezel`, `.table-card`, `.data-table` classes (they are used app-wide). Add opt-in classes or scoped rules instead.
3. **Do not redesign the approved CRM Dashboard, the sidebar or the top bar** unless asked. Small shared additions are allowed only when a page needs them (a new tone, a shared hook), kept minimal, non-breaking for other pages, and called out in your report.
4. **No new dependencies.**
5. **Never fabricate data.** Before charting or showing a backend field, confirm it is real (the backend's `conversion_trend` is placeholder data). Derive from real records when needed. Do not invent KPIs.
6. **Data safety.** Never write test data or complete/edit/delete real records in the dev database. Verify populated and error states with a **throwaway mock route** (see the skill, section 10), then delete it and revert any temporary `DARK_READY_ROUTES` entry. Never leave debug routes, `console.log`s or mock code behind.
7. **Credentials.** Use the local demo admin shown on the login page / defined in the backend seed scripts. Never print passwords in logs, commits or reports.
8. **Respect permissions and roles.** Keep existing role checks (`canSeeNavItem`, `canAccessRoute`, per-role UI) intact.
9. **Match the surrounding code's style**: naming, comment density, idioms. Clean TypeScript, no `any` unless unavoidable, no dead imports, stable React keys.

---

## 4. Known gotchas (also in the skill, repeated because they bite)

- Unlayered `a { color: inherit }` overrides Tailwind colour utilities on links: use the important suffix (`text-white!`).
- `.btn-*` are pill-shaped with hover lift and are unlayered; use `btn-compact`. Unlayered CSS beats utility classes.
- Tailwind `dark:` is **class-based** (scoped to `[data-app-theme="dark"]`), not the OS setting. A page only goes dark if its route is in `DARK_READY_ROUTES`.
- **Modals and portals** rendered with `createPortal` (e.g. `PortalModal`, `ShipmentDetailModal`) live outside the themed content column, so they will not inherit `data-app-theme`. For a dark-ready page, make its modals theme-aware (a minimal shared context exposing `appTheme`, or setting `data-app-theme` on the portal root). Report what you chose.
- `usePathname()` has a trailing slash. Backend timestamps are naive UTC (append `Z` before comparing with the local day). Un-completing a follow-up leaves the old `completed_at`.
- Runtime `window.fetch` patches are lost on full reloads; mock via a throwaway route that patches at module load.
- React listens to `pointerover`/`pointerout`; synthetic `pointerenter` events won't trigger hover handlers in tests.
- View Transitions and animations are skipped on hidden pages: test with the browser visible.

---

## 5. Page inventory and suggested order

Many routes are thin wrappers. **`apps/admin/src/app/(portal)/page.tsx` is a 4,375-line monolith** that exports `StatCard`, `AssignPickupModal`, `ShipmentsSection`, `ReportsSection`, `StaffSection`, `CustomersSection`, `SupportSection`, `PricingAdminSection`, `CouponsAdminSection` and the default Operations page; routes such as `shipments`, `customers`, `staff`, `support`, `coupons`, `reports`, `pickup-ops` import from it. When you migrate one of those, **extract that section into its own file under `components/`** (keep the export name and props so existing imports keep working), then restyle. Do not refactor the rest of the monolith.

Routes live in `apps/admin/src/app/(portal)/<route>/page.tsx`; section components in `.../(portal)/components/`.

**Phase 1: finish the CRM group** (shares data, components and mental model with the reference)
1. Leads & Prospects: `components/crm/LeadsSection.tsx` (+ `Customer360Modal.tsx`)
2. Pipeline (kanban): `components/crm/PipelineSection.tsx`
3. Follow-ups: `components/crm/FollowupsSection.tsx`
4. Sales Tasks: `components/crm/TasksSection.tsx`
5. Quotations: `components/crm/QuotationsSection.tsx`

**Phase 2: Operations**
6. Overview (`/`): `components/DashboardSection.tsx` (a dashboard like the CRM one: KPI strip + interactive panels)
7. Shipments: `ShipmentsSection` (in `(portal)/page.tsx`) + `components/ShipmentDetailModal.tsx` (2,200 lines; restyle, do not rewrite)
8. New Booking: `components/CreateBookingSection.tsx`
9. Tracking, Manifest, Pickup Executives (2,200 lines), Pickup Console, Day-End Report, Field Operations (delivery)

**Phase 3: the rest**
10. Hubs (`hubs`, `hubs/[id]`), Finance group (finance overview, Proforma Invoices, Payments, Vendor Bills, Financial Reports, Incentives, Wallet Lookup, Cash Reconciliation, My Incentives, My Wallet, Cash Handover), Analytics, Pricing console (`components/pricing/*`), Master Data (senders/receivers), People (Customers, Staff, KYC), Marketing & Content (Blog, Coupons, Support, Live Support, Settings, CMS, Media).

If you believe a different order is better, say so in one sentence, then follow the owner's reply. **Start with Phase 1, item 1 unless told otherwise.**

---

## 6. Per-page workflow

1. **Understand** the page: read its component(s), the API types in `packages/api-client/src`, the backend endpoint, who can access it (roles), every action it exposes. List its jobs-to-be-done in two or three lines.
2. **Plan** briefly (a short list in your reply, not a document): the information hierarchy, which panels/KPIs/charts/filters the data truly supports, what stays as it is, and any shared change you need.
3. **Look** at the current page in the browser in light and dark, populated and empty, so you know what you are replacing.
4. **Build** with the skill's recipes: root `crm-smooth`, compact header, KPI/summary, panels, tone colours, `dark:` twins, skeleton/empty/error, optimistic actions where an action exists. Prefer extracting reusable pieces into a shared file only when a second page needs them.
5. **Wire dark mode**: tokens + `dark:` twins, portal/modals handled, add the route to `DARK_READY_ROUTES`.
6. **Verify** (section 7), fix what you find in one batch, re-check once.
7. **Report** (section 8) and **stop**.

---

## 7. Verification checklist (do all of it, show evidence)

- `tsc` command above: no new errors.
- Page loads with no console errors (apart from pre-existing ones, which you identify as such).
- States: empty, populated (mock route), loading skeleton, error and partial-failure.
- Light **and** dark via the sidebar toggle (no flash of unthemed surfaces, text contrast OK, modals included).
- Collapsed icon rail, widths 1440 / 1024 / 375, no horizontal overflow, keyboard path through the page (focus visible, controls reachable).
- Every pre-existing action still works (open each modal/form, submit paths up to but **not including** writes to the real database; use the mock for success/failure paths).
- Clean up: delete the throwaway route, revert any temporary `DARK_READY_ROUTES` entry, leave no debug code.
- If you have a browser tool, take before/after screenshots. If you do not, run the app, drive it with a headless browser script (e.g. Playwright) or DOM assertions, and tell the owner exactly which URL and states to inspect.

---

## 8. Report format (keep it short)

```
Page: <name>  (route <path>)
Files changed / added: …
What changed (3–6 bullets, UX decisions, interactions added):
Existing functionality preserved: (list what you checked)
Intentional departures from the old page:
Shared/global changes (if any) and why:
Verification: tsc result, states checked, light/dark, widths, console
Known gaps / backend issues found:
Inspect at: http://localhost:3001/<route>
```
Then wait. Do not start the next page until the owner approves this one.

---

## 9. Quality bar (self-review before reporting)

Ask yourself honestly: Does this still look like a generic template? Is anything oversized or noisy? Is colour used for meaning, not decoration? Is the most important number or action obvious in three seconds? Does the empty state still look intentional? Would this stay comfortable after eight hours of use? Does it feel like the same product as the CRM dashboard, in both themes? If any answer is weak, refine before reporting.

**Begin now:** read the skill file, inspect `/crm` in the browser, then start Phase 1, item 1 (Leads & Prospects) and follow section 6.
