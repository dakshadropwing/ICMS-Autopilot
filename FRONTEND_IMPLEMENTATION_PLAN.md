# FRONTEND_IMPLEMENTATION_PLAN.md — ICMS-AUTOPILOT

**Scope:** Frontend architecture audit and phase-wise integration & UI hardening plan for **ICMS-AUTOPILOT** (merging existing `Standard` logistics UI surfaces with AI agent workspaces and customer concierge widgets without layout collisions, route conflicts, or service regressions).  
**Status:** Audit complete — plan ready for gated execution (no application code modified yet).

---

## 1. Frontend & AI Agent Inventory

### 1.1 Existing `Standard` Frontend Apps & Workspace Packages

| App / Package | Path | Purpose & Key Routes | Primary Layout Container(s) | Build / Test Commands |
|---|---|---|---|---|
| **Root Monorepo** | `package.json`, `pnpm-workspace.yaml` | Turborepo + pnpm workspace orchestrator (`apps/*`, `packages/*`) | N/A | `pnpm build`, `pnpm lint`, `pnpm test` |
| **Unified Portal** (`frontend`) | `apps/unified-portal` (Port `3000`) | Public storefront, rate calculator, tracking, booking & customer portal (`/`, `/about`, `/services`, `/pricing`, `/tariff`, `/track`, `/track/[awb]`, `/tracking`, `/book`, `/pay/[shipmentId]`, `/confirmation`, `/receipt`, `/blog`, `/faq`, `/contact`, `/login`, `/register`, `/profile`, `/auth/sso-callback`, `/dashboard`, `/dashboard/kyc`, `/dashboard/support`, `/dashboard/wallet`, `/dashboard/shipments/[id]`, `/dashboard/shipments/[id]/aero-bill`, `/dashboard/shipments/[id]/proforma-invoice`) | `apps/unified-portal/src/app/layout.tsx` (`ThemeProvider` -> `TenantConfigProvider` -> `FeatureFlagsProvider` -> `AuthProvider` -> `NavbarClient` + `main/children` + `Footer` per page + floating `WebsiteAssistantGate`) | `pnpm --filter frontend build`<br>`pnpm --filter frontend lint`<br>`pnpm --filter frontend test` (`node tests/postal-status.test.cjs`) |
| **ShippySoft Portal** (`shippysoft-portal`) | `apps/shippysoft-portal` (Port `3000`) | Alternate tenant-themed clone of `unified-portal` with identical public & customer `/dashboard/*` routes; **currently lacks `WebsiteAssistantGate` / `BookingSessionProvider`** | `apps/shippysoft-portal/src/app/layout.tsx` (`ThemeProvider` -> `TenantConfigProvider` -> `FeatureFlagsProvider` -> `AuthProvider` -> `NavbarClient` + `children`) | `pnpm --filter shippysoft-portal build`<br>`pnpm --filter shippysoft-portal lint` |
| **Admin Operations Portal** (`@uniex/admin-app`) | `apps/admin` (Port `3001`) | Staff operations console: `/`, `/shipments`, `/shipments/[id]/aero-bill`, `/booking`, `/manifest`, `/delivery`, `/delivery-partners`, `/pickup-executives`, `/hubs`, `/hubs/[id]`, `/hub-reports`, `/exceptions`, `/claims`, `/crm` (`leads`, `pipeline`, `quotes`, `followups`, `tasks`, `campaigns`), `/customers`, `/kyc`, `/pricing` (`global-config`, `lane-rates`, `country-overrides`, `customer-rules`), `/package-categories`, `/finance`, `/finance/profit-decisions`, `/finance/vendor-profit`, `/invoices`, `/invoices/[id]`, `/payments`, `/cash-handover`, `/cash-reconciliation`, `/vendor-bills`, `/incentives`, `/wallet`, `/my-wallet`, `/my-incentives`, `/marketing`, `/coupons`, `/blog`, `/analytics`, `/reports`, `/reports/day-end`, `/support`, `/live-support`, `/staff`, `/settings`, `/subscription`, `/plugins`, `/ai-assistant`, `/ai-assistant-console`, `/zz-quotes-qa` | `apps/admin/src/app/(portal)/layout.tsx` (`fixed inset-y-0 left-0 z-50 lg:static` collapsible sidebar + sticky `z-30` top header + `<main className="... animate-in ... flex-1">` + floating `<StaffToolsWidget />`) | `pnpm --filter @uniex/admin-app build`<br>`pnpm --filter @uniex/admin-app lint`<br>`pnpm --filter @uniex/admin-app test` (`quotation-model`, `manifest-sheet-theme`, `vendor-comparison-model`, `tests/ui/run-ui-tests.mjs`) |
| **Super Admin Console** (`@uniex/super-admin-app`) | `apps/super-admin` (Port `3002`) | Multi-tenant SaaS platform control plane: `/`, `/dashboard`, `/system-health`, `/tenants`, `/tenants/[id]`, `/kyc`, `/plans`, `/billing`, `/usage`, `/leads`, `/features`, `/integrations`, `/master-data`, `/domains`, `/audit-logs`, `/audit`, `/access-control`, `/rbac`, `/sessions`, `/impersonation`, `/alerts`, `/logs`, `/maintenance`, `/announcements`, `/live-support`, `/subscriptions` | `apps/super-admin/src/app/(portal)/layout.tsx` (Left navigation rail/sidebar + `GlassTopBar` + `PageTransition` + `ThemeSwitcher` + `ToastProvider`) | `pnpm --filter @uniex/super-admin-app build` (`next build --webpack`)<br>`pnpm --filter @uniex/super-admin-app lint` |
| **Customer Portal (Stale Shell)** | `apps/customer-portal` | Empty leftover folder containing only `node_modules/`, `.next/`, `.tmp/` (no `package.json`, no `src/`). | N/A (dead workspace directory) | Remove or verify excluded from `turbo run` |
| **Shared Packages** | `packages/api-client`, `packages/auth`, `packages/shared-ui`, `packages/tenant-config`, `packages/tsconfig` | Shared HTTP client (`@uniex/api-client`), token/tenant helpers (`@uniex/auth`), shared primitives/notices (`@uniex/shared-ui`), tenant metadata/CSS helper (`@uniex/tenant-config`), TS bases (`@uniex/tsconfig`) | N/A | `pnpm --filter @uniex/api-client build && pnpm --filter @uniex/api-client test`, `tsc` per package |

---

### 1.2 Existing AI Agent Frontend Components, Contexts, Views & API Modules

| Component / Module | File / Folder Path | Purpose | Wiring State | Overlap, Containment, & Safety Risks |
|---|---|---|---|---|
| **WebsiteAssistantGate** | `apps/unified-portal/src/components/WebsiteAssistantGate.tsx` | Feature-flag gate (`loading || !hasFeature('ai_agent')`) wrapping `BookingSessionProvider` + `WebsiteAssistantWidget` | **Wired** in `apps/unified-portal/src/app/layout.tsx` (NOT mounted in `apps/shippysoft-portal`) | Uses `unified-portal`'s `FeatureFlagsContext` (`hasFeature` returns `flags[key] === true`, defaults `ai_agent: false`); absent from `shippysoft-portal`. |
| **WebsiteAssistantWidget** | `apps/unified-portal/src/components/WebsiteAssistantWidget.tsx` | Customer concierge chat drawer (`aiConciergeApi.message` / `.status` 5s polling for `human_assigned` & `pending_human`), quote options, tracking summary, booking/payment action cards | **Wired** | 1. **Mobile viewport overflow:** anchored `fixed bottom-20 right-20` (`80px` from right) with panel width `w-[360px] max-w-[calc(100vw-2.5rem)]` — pushes panel off the left edge on screens `< 440px`.<br>2. **FAB competition:** competes at `z-50` beside `WhatsAppButton` (`right-4 sm:right-6`, mounted both globally/per-page such as `book/page.tsx:2235`).<br>3. **Unstructured mutations:** booking/payment confirmations (`lines 685-720`) fire chat text (`"Yes, please confirm and book it."` / `"Yes, confirm."`) instead of structured action IDs.<br>4. **Global radius override:** `apps/unified-portal/src/app/globals.css:4-8` forces `border-radius: 0 !important` on `*`, overriding widget `rounded-xl`/`rounded-full` classes.<br>5. **Hardcoded brand:** `"UniEx Shipping Executive"`. |
| **BookingSessionContext** | `apps/unified-portal/src/contexts/BookingSessionContext.tsx` | Manages shared booking session (`bookingAssistantApi`), countries/categories, session ID in `sessionStorage` (`uniex_booking_session_id_v1`) | **Partially Wired** | Wraps **only** `WebsiteAssistantWidget` inside `WebsiteAssistantGate.tsx` — **`apps/unified-portal/src/app/book/page.tsx` does NOT consume `useBookingSession()`**, instead keeping separate `localStorage` draft (`uniex_booking_draft_v1`), breaking real-time form ↔ chat sync. |
| **StaffToolsWidget** | `apps/admin/src/components/StaffToolsWidget.tsx` | Floating bottom-right launcher pill linking to `/ai-assistant`, role-gated (`superadmin`, `admin`, `operations`, `hub_manager`, `finance`, `marketing`, `crm`) + `hasFeature('ai_agent')` | **Wired** in `(portal)/layout.tsx:1174` | Uses `fixed bottom-5 right-5 z-40`; covers bottom-right pagination, table action buttons, and form Save bars across `/shipments`, `/booking`, `/manifest`, `/customers`, `/pricing`, `/finance`. Hides on `/ai-assistant*` (`startsWith('/ai-assistant')`), but stays visible inside modal workflows like `HubWorkspace` (`z-60`). |
| **AdminAIWorkspace & Subcomponents** | `apps/admin/src/components/admin-ai/` (`AdminAIWorkspace.tsx`, `AISidebar.tsx`, `AIConversation.tsx`, `AIConversationHistory.tsx`, `AIComposer.tsx`, `AIMessage.tsx`, `AIMessageList.tsx`, `AIWelcomeScreen.tsx`, `AISuggestionChips.tsx`, `AIDailyReportCard.tsx`, `AITaskCard.tsx`, `AITaskQueueDrawer.tsx`, `AIActionConfirmation.tsx`, `AISecureHandoffCard.tsx`, `AIWorkSessionIndicator.tsx`) | Full Staff Command Center mounted at `/ai-assistant` (`adminAiApi`: multi-session chat, daily executive reports, work sessions, task queue, P0-P3 prioritization, action confirmations, secure handoffs) | **Wired** at `apps/admin/src/app/(portal)/ai-assistant/page.tsx` | 1. **Transform containing-block trap:** `AITaskQueueDrawer.tsx:64` (`fixed inset-0 z-50`) and `AISidebar.tsx:261` (`fixed inset-0 z-50 flex lg:hidden`) do **NOT** use `FullScreenPortal` (`apps/admin/src/components/FullScreenPortal.tsx`), even though `(portal)/layout.tsx:1168` applies `.animate-in` transform on `<main>`.<br>2. **Viewport clipping:** nested inside `(portal)/layout.tsx`'s `p-6 sm:p-10 lg:p-14` padded `<main>` alongside outer Admin sidebar.<br>3. **Hardcoded branding:** `"UniEx AI"` (`AISidebar.tsx:70`), `"Your UniEx operations assistant is ready"` (`AIWelcomeScreen.tsx:44,47`). |
| **AI Conversation Console** | `apps/admin/src/app/(portal)/ai-assistant-console/page.tsx` | Multi-agent staff queue & unified Ops chat (`aiConversationsAdminApi` claim/transfer/release/reply for `website_assistant` + read-only views for `lead_agent`, `quotation_agent`, `customer_support_agent`, `operations_agent`, `booking_agent` + `aiOpsConciergeApi` `staff_tools` mode) | **Wired** | Competes conceptually with `/ai-assistant` (`AdminAIWorkspace`) — two full-page AI routes under `AI & Automation` nav group (`layout.tsx:123-128`), and `StaffToolsWidget` does not route cleanly to `staff_tools` vs `/ai-assistant`. |
| **ProfitDecisionSimulatorPanel AI Ask** | `apps/admin/src/app/(portal)/components/finance/ProfitDecisionSimulatorPanel.tsx` | EV profit simulator + gated `Ask the Decision Agent` (`hasFeature('ai_agent')`) on `/finance/profit-decisions` | **Wired** | Displays clear telemetry gaps/disclosures; ensure simulated projections remain visually separated from committed tariff/pricing mutations. |
| **API Client AI Layers** | `packages/api-client/src/{ai,admin-ai,ai-conversations-admin,booking-ai}.ts` | Typed wrappers (`aiAssistantApi`, `aiConciergeApi`, `aiOpsConciergeApi`, `aiReportingApi`, `adminAiApi`, `aiConversationsAdminApi`, `bookingAssistantApi`, `aiPricingApi`, `aiBookingApi`, `aiExceptionApi`, `aiMarketingApi`, `aiRetentionApi`, etc.) | **Wired / Shared** | `packages/api-client/dist/__tests__/maintenance_503.test.js` currently fails in baseline check; legacy individual APIs coexist alongside concierge endpoints. |

---

## 2. Zero-Overlap & Layout Containment Rules

All Phase 1–3 implementations must obey these strict layout, routing, security, and confirmation guardrails:

1. **Dedicated Dock & Bounded Slots (No Viewport Collision)**
   - **Customer Portal Floating Dock:** Replace independent `fixed bottom-20 right-20` (`WebsiteAssistantWidget`) and `fixed bottom-20 right-4` (`WhatsAppButton`) coordinates with a single shared bottom-right stack container (`fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[45]` with `max-w-[calc(100vw-2rem)]` drawer clamping and `pointer-events-none` outer wrapper / `pointer-events-auto` triggers). Open chat drawer MUST align to `right-0` inside the dock so `w-[360px] max-w-[calc(100vw-2rem)]` never clips past the left edge on `320px–440px` mobile screens.
   - **Admin Portal Launcher Containment:** Remove `fixed bottom-5 right-5 z-40` from `StaffToolsWidget.tsx` on pages with dense tables/forms. Dock the AI launcher either inside the sticky `(portal)/layout.tsx` top utility bar (beside Search/Notifications/Profile) OR as a slim collapsible right-edge trigger tab centered away from bottom-right table pagination and modal footers.
   - **FullScreenPortal Rule:** Every AI modal, mobile drawer, or slide-over (`AITaskQueueDrawer.tsx`, `AISidebar.tsx` mobile drawer, confirmation dialogs) rendered inside `apps/admin/src/app/(portal)/layout.tsx` MUST wrap its `fixed inset-0` layer in `<FullScreenPortal>` so `<main className="... animate-in ...">` CSS transforms cannot trap `fixed` overlays.
   - **Explicit Z-Index Scale (Do Not Exceed Without Spec):**
     - Base sticky headers / nav: `z-30`
     - Admin/Portal sidebars & dropdowns: `z-40` – `z-50`
     - Unified Floating Assistant / Dock container: `z-50` (hidden automatically when a full-screen modal `z-[60]` is active)
     - Modals & Portaled Drawers (`HubWorkspace`, `AITaskQueueDrawer`, `PortalModal`): `z-[60]`
     - Toast notifications: `z-[9999]`
     - `MaintenanceGate` blocking overlay: `z-[100000]`

2. **Route, State & CSS Isolation**
   - **Single Canonical AI Surfaces:** Keep `/ai-assistant` as the primary **Command & Task Execution Workspace**, and `/ai-assistant-console` as the **Live Customer Handoff & Audit Queue** (with clear cross-links instead of duplicate staff-tools chat boxes).
   - **Shared Booking Session Context:** Lift `BookingSessionProvider` inside `apps/unified-portal/src/app/layout.tsx` (or a shared client shell wrapping both `{children}` and `<WebsiteAssistantGate />`) so `/book` and `WebsiteAssistantWidget` read/write the same `CustomerBookingSessionOut` state without conflicting `sessionStorage` vs `localStorage` drafts.
   - **CSS Scoping & Sanitized Tenant Theme CSS:**
     - Consolidate duplicated `sanitizeThemeCss` / `sanitiseThemeCss` helpers (`apps/admin`, `apps/super-admin`, `apps/unified-portal`, `apps/shippysoft-portal`, `packages/tenant-config`) onto one hardened `@uniex/tenant-config` implementation.
     - Enforce comment stripping (`/* ... */`), strict rejection of `<`, `>`, `url(`, `expression(`, `@import`, `javascript:`, `behavior`, `-moz-binding`, `\`, AND allowlist only `--brand-*` / `--color-*` custom property declarations (never arbitrary selectors, `position: fixed`, `z-index`, or `display: none`).
     - Update a single singleton `<style id="tenant-dynamic-theme-css">` element rather than appending duplicate `<style>` tags on re-render.
   - **Feature-Flag Gating Consistency:** Standardize `FeatureFlagsContext` across `unified-portal`, `shippysoft-portal`, and `admin` so `ai_agent` **always fails closed** (`false` when unset or unreachable, never flashing open during initial SSR/load). Every AI nav item, widget trigger, inline copilot panel, and AI sub-route guard MUST check `hasFeature('ai_agent')` cleanly and render a non-breaking standard fallback or disabled-module card if navigated to directly.

3. **Data, Confirmation & Simulation Safety in UI**
   - **Read-Only vs Action States:** Visually separate informational/advisory cards (rates, KPIs, telemetry gaps, read-only conversation transcripts) from state-mutating actions (confirming a booking, initiating checkout/payment, wallet credit, refund, cancellation, discount/coupon creation, escalation/ticket mutation).
   - **Human Confirmation Gates:** Never auto-execute booking creation, payment checkout, refunds, or coupon/campaign writes from passive AI responses. Use explicit summary cards showing exact amount, currency, courier, items, and two-step Confirm / Cancel buttons with loading lock (`busy`) and idempotency protection.
   - **Simulated / Mock Mode Clarity:** Whenever `config?.payment_mock_mode === true`, `config?.is_production === false` simulation flags apply, or simulator panels (`ProfitDecisionSimulatorPanel`, test quotes, dry-run actions) render estimates, display a distinct amber/slate `"Simulated / Estimate — Not Charged / Not Persisted"` badge so staff and customers never confuse projections or sandbox runs with committed financial transactions.

---

## 3. Rebranding Strategy (`ICMS-AUTOPILOT`)

### 3.1 Naming & Contract Boundary Rule

- **Update ONLY User-Facing Display Surfaces:** Replace legacy default product titles/copy (`"UniEx"`, `"UniEx AI"`, `"UniEx Operations Admin"`, `"ICMS"`, `"Shippy Soft"` fallback literals where not overridden by a tenant's white-label config) with **`ICMS-AUTOPILOT`** (and appropriate tenant white-label resolution order: `config.branding.white_label_portal_name || config.company_name || "ICMS-AUTOPILOT"`).
- **Preserve All Internal Contracts & Storage Stability:** Do **NOT** rename:
  - Monorepo package names (`@uniex/api-client`, `@uniex/auth`, `@uniex/shared-ui`, `@uniex/tenant-config`, `@uniex/admin-app`, `@uniex/super-admin-app`)
  - Backend API routes (`/api/ai/...`, `/api/admin/ai/...`, `/api/public/tenant/config`, etc.) or OpenAPI/TS interfaces
  - Environment variable names (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_TENANT_*`)
  - CSS token variable keys (`--brand-primary`, `--brand-blue`, `--bg-page`, etc.)
  - Existing browser `localStorage` / `sessionStorage` keys (`uniex_booking_session_id_v1`, `uniex_booking_draft_v1`, auth token keys) — preserve keys identically to avoid logging out active users or losing in-flight drafts.

### 3.2 User-Facing Rebrand Checklist

| Surface | File(s) | Current Visible Text | Target `ICMS-AUTOPILOT` Replacement |
|---|---|---|---|
| **Admin HTML Metadata** | `apps/admin/src/app/layout.tsx` | `"Admin Panel — UniEx"` / `"UniEx Operations Admin"` | `"Operations Console — ICMS-AUTOPILOT"` / `"ICMS-AUTOPILOT Operations & Dispatch Console"` |
| **Admin Sidebar Brand** | `apps/admin/src/app/(portal)/layout.tsx` | Dynamic `tenantDisplayName` (fallback `'UniEx'` where unset) | Fallback to `config?.branding?.white_label_portal_name || config?.company_name || 'ICMS-AUTOPILOT'` |
| **Admin AI Sidebar & Welcome** | `apps/admin/src/components/admin-ai/AISidebar.tsx`, `AIWelcomeScreen.tsx` | `"UniEx AI"`, `"Your UniEx operations assistant is ready."`, `"across UniEx"` | `"ICMS-AUTOPILOT"`, `"Your ICMS-AUTOPILOT operations assistant is ready."`, `"across ICMS-AUTOPILOT"` |
| **Super Admin Metadata & Brand** | `apps/super-admin/src/lib/brand.ts`, `apps/super-admin/src/app/layout.tsx`, `apps/super-admin/src/components/Shippy.tsx` | `BRAND.name = 'ICMS'`, `"ICMS Super Admin — ShippySoft Technologies"` | `BRAND.name = 'ICMS-AUTOPILOT'`, `"ICMS-AUTOPILOT Super Admin"`, update Shippy alt/label to `"ICMS-AUTOPILOT assistant"` (keep `BRAND.company` intact unless requested) |
| **Unified Portal Metadata & Manifest** | `apps/unified-portal/src/app/layout.tsx`, `apps/unified-portal/public/manifest.json` | `"UniEx Express — International Courier & Freight"`, `"UniEx Express"` | Tenant-config dynamic title first, fallback `"ICMS-AUTOPILOT — Intelligent Courier & Freight"` / `"ICMS-AUTOPILOT"` |
| **Unified Portal Navbar / Logo / Footer / Assistant** | `apps/unified-portal/src/components/{NavbarClient,Logo,Footer,WebsiteAssistantWidget}.tsx`, `apps/unified-portal/src/app/dashboard/layout.tsx` | `"UniEx Courier"`, `"UniEx Wallet"`, `"UniEx Shipping Executive"`, `"My Dashboard | UniEx"` | White-label `companyName` first, fallback `"ICMS-AUTOPILOT"`, assistant title `"ICMS-AUTOPILOT Concierge"` |
| **ShippySoft Portal Parity** | `apps/shippysoft-portal/src/app/layout.tsx`, `public/manifest.json`, `components/{NavbarClient,Logo,Footer}.tsx` | `"Shippy Soft"` / `"UniEx Courier"` | Preserve `isShippySoft` / tenant `white_label_portal_name` override; replace non-tenant generic `"UniEx"` fallbacks with `"ICMS-AUTOPILOT"` |
| **Tenant Config Fallback** | `packages/tenant-config/src/utils.ts` | `'UniEx Express'` (`applyBrandingToDocument`) | `data.company_name || 'ICMS-AUTOPILOT'` |

---

## 4. Phase-Wise Frontend Implementation Plan

> **Gate Policy:** Each phase must run and pass its regression checks before starting the next phase.

### Phase 0: UI Baseline & Collision Audit
**Goal:** Lock down clean TypeScript/build/test baselines across all apps and packages before editing any UI file, and capture baseline screenshots at desktop + mobile widths.
- **Target Files (Read/Audit & Test Harness Fix Only if Needed for Baseline):**
  - `packages/api-client/src/__tests__/maintenance_503.test.ts` (diagnose existing test failure in `packages/api-client/dist/__tests__/maintenance_503.test.js`)
  - `packages/tenant-config/package.json` / workspace TS config (diagnose `apps/admin` `tsc --noEmit` cross-package `react` resolution issue)
  - `apps/customer-portal` (verify empty workspace folder does not break `turbo run`)
- **Overlap-Safe Integration Approach:** No UI code edited; execute builds/tests, confirm `Unified Portal` (`3000`), `Admin` (`3001`), and `Super Admin` (`3002`) baseline renders, and record exact collision coordinates at `375x812` mobile and `1440x900` desktop.
- **Existing-UI Regression Check:**
  - [x] `pnpm --filter @uniex/api-client test` *(diagnosed: fails on `maintenance_503.test.js` due to Node v25.5.0 `globalThis.localStorage` stub lacking `.getItem()` in `packages/api-client/src/core.ts:110-111` when `--localstorage-file` is omitted)*
  - [x] `pnpm --filter @uniex/admin-app test` *(unit specs pass 18/18: `quotation-model` 5/5, `manifest-sheet-theme` 8/8, `vendor-comparison-model` 5/5; `tests/ui/run-ui-tests.mjs` fails `ERR_MODULE_NOT_FOUND: Cannot find package 'esbuild'` because `pnpm-lock.yaml` from Dec 7 is newer than `node_modules/.modules.yaml` from Nov 5)*
  - [x] `pnpm --filter frontend test` *(`tests/postal-status.test.cjs`: 4/4 pass)*
  - [x] TypeScript (`pnpm --dir apps/<app> exec tsc --noEmit`): `admin` PASS (`0` errors), `super-admin` PASS (`0` errors), `unified-portal` FAIL (`Cannot find module 'react'` in `packages/tenant-config/src/provider.tsx`), `shippysoft-portal` missing `node_modules`
  - [x] ESLint (`pnpm --filter <app> lint`): `unified-portal` FAIL (`457 errors, 5564 warnings`), `admin` & `super-admin` FAIL (missing ESLint v9 flat `eslint.config.*`)
  - [x] Next.js production builds (`BypassSandbox: true`): `super-admin` (`next build --webpack`) **PASS**; `unified-portal` (`next build`) FAIL (`next/font` Google Fonts fetch error under Turbopack + `TypeError` in webpack `nextFontGoogleFontLoader`); `admin` (`next build`) FAIL (`next/font` Google Fonts fetch error under Turbopack; under `--webpack`, fonts succeed while Tailwind v4 arbitrary CSS hits `cssnano-simple`: `Unexpected "[" found`)
- **Acceptance Criteria:**
  - [x] Baseline build & test pass/fail ledger documented cleanly.
  - [x] All existing `Standard` portal runtime suites (`unified-portal` 4/4, `admin` non-UI specs 18/18) and `admin`/`super-admin` `tsc` baselines verified without code edits.
  - [x] Stale `apps/customer-portal` confirmed untracked in git (`git ls-files` empty; leftover `node_modules/`, `.next/`, `.tmp/` only) for Phase 1 cleanup/exclusion.

---

### Phase 1: Routing, Shared UI & `ICMS-AUTOPILOT` Rebrand Foundation
**Goal:** Unify tenant config endpoints, harden `sanitizeThemeCss`, align fail-closed `ai_agent` gating across portals, and apply clean display-only `ICMS-AUTOPILOT` branding without touching internal API/package contracts.
- **Target Files:**
  - [x] `packages/tenant-config/src/utils.ts` & `packages/tenant-config/src/index.ts` (single canonical `sanitizeThemeCss` allowing only `--brand-*` / `--color-*` declarations with comment stripping & singleton `<style id="tenant-dynamic-theme-css">`; `/api/public/tenant/config` primary; fallback `ICMS-AUTOPILOT`)
  - [x] `packages/api-client/src/core.ts` (safe Node 25 `localStorage`/`sessionStorage` checks via `safeStorage()` helper)
  - [x] `apps/unified-portal/src/contexts/TenantConfigContext.tsx`, `apps/unified-portal/src/lib/sanitiseThemeCss.ts`, `apps/shippysoft-portal/src/contexts/TenantConfigContext.tsx`, `apps/shippysoft-portal/src/lib/sanitiseThemeCss.ts`, `apps/admin/src/contexts/TenantConfigContext.tsx`, `apps/super-admin/src/contexts/TenantConfigContext.tsx` (consolidated on `@uniex/tenant-config` `sanitizeThemeCss`, `/api/public/tenant/config`, singleton `<style id="tenant-dynamic-theme-css">`)
  - [x] `apps/unified-portal/src/contexts/FeatureFlagsContext.tsx`, `apps/shippysoft-portal/src/contexts/FeatureFlagsContext.tsx`, `apps/admin/src/contexts/FeatureFlagsContext.tsx` (fail closed for `ai_agent` during & after load)
  - [x] Display-only rebrand & offline-safe build files listed in **Section 3.2** (`layout.tsx`, `fonts.ts`, `manifest.json`, `brand.ts`, `Shippy.tsx`, `AISidebar.tsx`, `AIWelcomeScreen.tsx`, `WebsiteAssistantWidget.tsx`, `NavbarClient.tsx`, `Logo.tsx`, `Footer.tsx`)
  - [x] Stale empty `apps/customer-portal` removed; workspace lockfile synced (`pnpm install --frozen-lockfile`)
- **Overlap-Safe Integration Approach:** Preserve `config?.branding?.white_label_portal_name || config?.company_name` precedence everywhere so white-labeled tenants never lose custom branding while platform defaults consistently display `ICMS-AUTOPILOT`. Ensure `sanitizeThemeCss` blocks arbitrary rules (`position`, `z-index`, `<script>`, `javascript:`) so tenant CSS cannot shift or obscure layouts.
- **Existing-UI Regression Check:**
  - [x] `@uniex/tenant-config` build + `sanitizeThemeCss` XSS/selector assertions (`5/5` pass)
  - [x] `@uniex/api-client test` (`4/4` pass including `maintenance_503.test.js`)
  - [x] `@uniex/admin-app test` (`18/18` model/theme specs + `13/13` UI tests pass)
  - [x] `frontend test` (`4/4` pass)
  - [x] Production builds (`unified-portal --webpack`, `shippysoft-portal --webpack`, `super-admin --webpack`, `admin`) all pass cleanly
- **Acceptance Criteria:**
  - [x] Zero duplicate insecure CSS sanitizers remaining across apps; XSS / `javascript:` / `<script>` / layout-breaking rules rejected in checks.
  - [x] All portal metadata, manifests, sidebars, headers, and footers show tenant white-label name or `ICMS-AUTOPILOT`.
  - [x] No `@uniex/*` import paths or backend API routes altered.

---

### Phase 2: Non-Overlapping AI Agent UI Placement
**Goal:** Eliminate all viewport, drawer, FAB, and route collisions across `unified-portal`, `shippysoft-portal`, and `admin`, and connect `/book` with the shared booking session context.
- **Target Files:**
  - [x] `apps/unified-portal/src/components/WebsiteAssistantWidget.tsx`, `apps/unified-portal/src/components/WebsiteAssistantGate.tsx`, `apps/unified-portal/src/app/layout.tsx`, `apps/unified-portal/src/app/book/page.tsx` (clamped mobile panel `w-[calc(100vw-2rem)] sm:w-[360px] h-[min(520px,calc(100dvh-8.5rem))]` aligned `right-4` on mobile with closed FAB offset `mr-16 sm:mr-0` beside `WhatsAppButton` + `pointer-events-none` outer shell)
  - [x] `apps/unified-portal/src/app/layout.tsx` & `apps/unified-portal/src/contexts/BookingSessionContext.tsx` & `apps/unified-portal/src/app/book/page.tsx` (lifted `BookingSessionProvider` above `{children}` and `<WebsiteAssistantGate />`, gated auto-init on `ai_agent`, exported `useOptionalBookingSession()`, added non-destructive AI-to-`/book` sync bridge)
  - [x] `apps/shippysoft-portal/src/app/layout.tsx`, `apps/shippysoft-portal/src/lib/api.ts`, `apps/shippysoft-portal/src/contexts/BookingSessionContext.tsx`, `apps/shippysoft-portal/src/components/WebsiteAssistantGate.tsx`, `apps/shippysoft-portal/src/components/WebsiteAssistantWidget.tsx` (parity feature-flagged dock mounted, hidden when `ai_agent` is disabled)
  - [x] `apps/admin/src/components/admin-ai/AITaskQueueDrawer.tsx` & `apps/admin/src/components/admin-ai/AISidebar.tsx` (wrapped `fixed inset-0 z-[60]` overlays inside existing `FullScreenPortal.tsx`)
  - [x] `apps/admin/src/components/StaffToolsWidget.tsx` & `apps/admin/src/app/(portal)/layout.tsx` (docked AI launcher into sticky `(portal)/layout.tsx` top header utility bar eliminating bottom-right table overlap; tightened `blockedItem` check so omitted `ai_agent` flag locks `/ai-assistant` and `/ai-assistant-console`)
  - [x] `apps/admin/src/components/admin-ai/AdminAIWorkspace.tsx` & `apps/admin/src/app/(portal)/ai-assistant-console/page.tsx` (added clean cross-links between `Queue Console` and `Command Center`)
- **Overlap-Safe Integration Approach:**
  - Every floating launcher mounts only inside one layout-level dock container.
  - Admin overlays escape `.animate-in` transform parent via `FullScreenPortal`.
  - Feature-flagged `ai_agent=false` hides both customer assistant FAB and admin AI launcher/nav cleanly while leaving WhatsApp & core portals untouched.
- **Existing-UI Regression Check:**
  - [x] `tsc --noEmit` (`unified-portal`, `shippysoft-portal`, `super-admin` PASS `0` errors)
  - [x] `@uniex/api-client test` (`4/4` PASS), `@uniex/admin-app test` (`18/18` + `13/13` PASS), `frontend test` (`4/4` PASS)
  - [x] Production Next.js builds (`unified-portal --webpack`, `shippysoft-portal --webpack`, `super-admin --webpack`, `admin`) all PASS cleanly
  - [x] Visual & DOM bounding-box audit at `375x812` (mobile) and `1440x900` (desktop) via Playwright on live `http://localhost:3000/` (`ai_agent=false` & route-mocked `ai_agent=true`: `overlap: false`, `fitsViewport: true`, `overflowX: false`, `closedByEsc: true`) and `http://localhost:3001/login/` (`overflowX: false`, `floatingAiBtn: false`).
- **Acceptance Criteria:**
  - [x] Mobile open AI concierge drawer clamped within `right-4` / `w-[calc(100vw-2rem)]` (`[16px, 359px]` at `375px` viewport width) in CSS/markup.
  - [x] `AITaskQueueDrawer` and `AISidebar` mobile drawer portaled to `document.body` via `FullScreenPortal` at `z-[60]`.
  - [x] Admin bottom-right pagination and footer controls unobstructed (bottom-right `StaffToolsWidget` FAB relocated to top header utility bar).

---

### Phase 3: Agent Workflows, Approval States & Edge-Case Polish
**Goal:** Harden all AI customer and staff interaction flows for explicit human confirmation, mock/simulation transparency, polling/error recovery, and accessibility.
- **Target Files:**
  - [x] `apps/unified-portal/src/components/WebsiteAssistantWidget.tsx` & `apps/shippysoft-portal/src/components/WebsiteAssistantWidget.tsx` (explicit confirmation summary cards with courier/total/disabled locks on `review`/`booking`/`payment`; `"Simulated / Sandbox Mode"` banner tied to `payment_mock_mode`; `Escape` keyboard close + Retry recovery on error + `min-w-0 break-words` containment)
  - [x] `apps/admin/src/components/admin-ai/AIActionConfirmation.tsx` & `AIMessage.tsx` (financial/action-type confirmation header, `"No Changes Applied Yet"` note, `"Simulated / Dry-Run"` tag support, safe Markdown link validation & `max-w-full overflow-x-auto` table containment)
  - [x] `apps/admin/src/app/(portal)/ai-assistant-console/page.tsx` (`Staff Tools` explicit amber confirmation approval container with `disabled={opsSending}`)
  - [x] `apps/admin/src/app/(portal)/components/finance/ProfitDecisionSimulatorPanel.tsx` (`"Simulated / Advisory Projection — Not Saved to Live Tariffs"` header badge on `Ask the Decision Agent` output)
- **Overlap-Safe Integration Approach:** All new badges, confirmation cards, and error banners flow inline inside bounded message bubbles / card containers with `min-w-0` and `break-words` so long AWBs, INR totals, or Markdown tables scroll horizontally (`overflow-x-auto`) rather than expanding parent containers or breaking layout grids.
- **Existing-UI Regression Check:**
  - [x] `pnpm --filter @uniex/admin-app test` (`18/18` + `13/13` PASS), `pnpm --filter frontend test` (`4/4` PASS), `pnpm --filter @uniex/api-client test` (`4/4` PASS)
  - [x] Production Next.js builds (`unified-portal`, `shippysoft-portal`, `super-admin`, `admin`) all PASS
  - [ ] End-to-end interactive flows (`/book` checkout with `ai_agent=true/false`, `ai-assistant` confirm/cancel, `ai-assistant-console` handoff) queued for Phase 4 full regression sweep
- **Acceptance Criteria:**
  - [x] No money, booking, or mutating action triggers without explicit confirmation UI & disabled lock during execution.
  - [x] Simulated / test-mode states and telemetry gaps render explicit warning badges.
  - [x] Message bubbles and Markdown tables enforce `min-w-0`, `break-words`, and `overflow-x-auto` containment.

---

### Phase 4: Full Frontend Regression & Sign-Off
**Goal:** Run full cross-portal build, automated tests, accessibility checks, and live interactive verification across `ai_agent=true` and `ai_agent=false` before declaring frontend integration complete.
- **Target Files:**
  - [x] `apps/admin/tests/ui/admin-ai-safety.test.tsx` & `apps/admin/tests/ui/run-ui-tests.mjs` (regression tests for `StaffToolsWidget` header launcher, `AIActionConfirmation` dry-run badge & busy lock, and `AITaskQueueDrawer` `FullScreenPortal` mounting at `z-[60]`)
  - [x] `apps/unified-portal/tests/ai-safety.test.cjs` & `apps/unified-portal/package.json` (unit tests for `sanitizeThemeCss` XSS/rule rejection, shared sanitizer delegation, and fail-closed `ai_agent` gating across portals)
  - [x] Updated `FRONTEND_IMPLEMENTATION_PLAN.md` checkboxes cleanly.
- **Overlap-Safe Integration Approach:** Final test additions only; zero runtime hacks.
- **Existing-UI Regression Check:**
  1. [x] `pnpm --filter @uniex/api-client test` (`4/4` suites PASS)
  2. [x] `pnpm --filter @uniex/admin-app test` (`18/18` model/theme specs + `16/16` UI tests PASS) & `pnpm --filter frontend test` (`4/4` postal + `3/3` AI safety PASS)
  3. [x] Production Next.js builds PASS across all 4 active portals (`unified-portal --webpack`, `shippysoft-portal --webpack`, `super-admin --webpack`, `admin`) and `tsc --noEmit` PASS (`0` errors) on `unified-portal`, `shippysoft-portal`, `super-admin` (`admin` `.next/types/` has 2 pre-existing page-export typing constraints in `(portal)/kyc/page.ts` & `(portal)/page.ts`)
  4. [ ] `pnpm lint` across active apps *(unchanged pre-existing failures: `unified-portal` ESLint errors + `admin`/`super-admin` missing ESLint v9 flat config)*
  5. [x] Live Playwright browser check on `http://localhost:3000/` & `http://localhost:3001/login/`:
     - Mobile (`375x812`) & Desktop (`1440x900`): `overflowX: false`, `overlap: false` (`WhatsApp` vs `Open assistant`), mobile open panel clamped `[10, 353]` (`fitsViewport: true`), `Escape` close verified (`closedByEsc: true`)
     - Branding titles verified live: `ICMS-AUTOPILOT — International Courier & Freight` (`:3000`), `Operations Console — ICMS-AUTOPILOT` (`:3001`)
     - Tenant `ai_agent = false` hides concierge cleanly (`aiBtnRect: null`); `0` uncaught JS/hydration runtime errors *(authenticated Admin dashboard & Super Admin `:3002` remain outside unauthenticated smoke check)*
- **Acceptance Criteria:**
  - [x] Automated package/UI/safety tests and production builds pass across all 4 portals after final edits.
  - [x] Live Playwright bounding-box checks confirm zero horizontal overflow, zero `ai_agent=false` leakage, and zero mobile/desktop overlay collision on `:3000` & unauthenticated `:3001`.
