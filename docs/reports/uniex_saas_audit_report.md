# UniEx ICMS — Complete SaaS Platform Audit Report

> **Auditor**: Antigravity AI · **Date**: September 1, 2026  
> **Codebase**: `c:\Users\santh\...\Uniex` (Next.js 16 frontend + FastAPI backend + PostgreSQL)  
> **Instruction**: Phase 1 — Full audit. No code changes made.

---

## 1. EXECUTIVE SUMMARY

### What the product currently is

UniEx ICMS is a **single-tenant, single-client courier operations system** that has been retrofitted with a thin multi-tenancy layer. The backend is a mature FastAPI application with 22 API modules, a meaningful database schema, real business logic in the pricing engine, and a full 12-stage operational lifecycle. The frontend is a Next.js 16 application that combines a public marketing homepage, a customer portal, an operations admin panel, a pickup-executive field sheet, and a super-admin panel — **all in a single Next.js project with no route-based tenant scoping**.

### What it should become

A **white-label SaaS platform** where the identical backend and frontend codebase powers multiple courier companies simultaneously, each with its own brand, content, pricing rules, courier config, and domain, with the admin panel as the content/business control center — requiring **zero code changes per new client**.

### Verdict

The backend is in a **surprisingly good state** for operational functionality. The pricing engine is real (backed by actual DHL/Atlantic rate cards). The lifecycle state machine is defined. Security basics (JWT, rate limiting, RBAC) are present. Document generation (ReportLab PDFs) works.

The **SaaS layer is mostly fake**. Multi-tenancy exists only in the database schema — it is not enforced through any of the core business APIs, the frontend has no tenant context, the CMS does not exist, the media system does not exist, theme/branding configuration does not exist, and the admin panel cannot configure anything about the public website.

The carrier API integrations are all **mock mode by default** (DHL, FedEx, UPS, Aramex generate simulated AWBs; no live API calls). Payment (Razorpay) works but requires credentials. Notifications (WhatsApp/SMS via Twilio/2Factor) are stub-mode without credentials.

**Overall Maturity Score: 41 / 100**

- Backend operational logic: 68/100
- Frontend UX quality: 52/100  
- SaaS / white-label readiness: 8/100
- Production deployment readiness: 35/100
- Test coverage: 55/100

---

## 2. CURRENT IMPLEMENTATION STATUS

| Module | Status | Working % | Major Issues | Priority |
|--------|--------|----------:|--------------|----------|
| Corporate Website | PARTIALLY WORKING | 45% | Fully hardcoded to "UniEx" brand, content not CMS-driven, images from Unsplash via hardcoded URLs | P0 |
| Customer Portal | PARTIALLY WORKING | 55% | Missing referral/wallet top-up UI, coupon redemption partial, notifications not real-time | P1 |
| Authentication | WORKING | 85% | JWT + OTP works; refresh token rotation correct; no session expiry UI feedback | P2 |
| Rate Calculator | WORKING | 75% | Real DHL/Atlantic tariff data; FedEx/UPS/Aramex derived via multipliers (not live APIs); hardcoded category list | P1 |
| Courier Comparison | WORKING | 70% | Shows real options; FedEx/UPS rates are approximations (DHL×multiplier), not live quotes | P1 |
| Booking | WORKING | 65% | 4-step wizard functional; no booking state machine persisted to DB; idempotency key present | P1 |
| Pickup | WORKING | 70% | Assignment works; OTP-verified pickup works; no geo-routing for exec assignment | P2 |
| Shipment Processing | WORKING | 72% | 12-stage pipeline, release gate, weight verification all implemented | P2 |
| Tracking | PARTIALLY WORKING | 50% | Internal milestone tracking works; carrier-synced live tracking is stub/simulated | P1 |
| Payment | PARTIALLY WORKING | 55% | Razorpay order creation implemented; requires live credentials; wallet works in mock | P1 |
| Admin Panel | PARTIALLY WORKING | 55% | Ops console functional; CMS/branding/media sections do not exist | P0 |
| CMS | MISSING | 0% | No CMS exists anywhere; all website content is hardcoded in page.tsx | P0 |
| Branding/Theming | MISSING | 0% | No theme system; brand colors/logo/fonts hardcoded in CSS and TSX | P0 |
| Media Management | MISSING | 0% | No upload/storage/assignment system for website images; Unsplash URLs hardcoded | P0 |
| CRM | WORKING | 68% | Lead/pipeline/follow-up/quotation service fully implemented; frontend CRM sections present | P2 |
| Marketing | PLACEHOLDER | 10% | Coupon CRUD exists; referral not implemented; no campaign/email marketing | P2 |
| Operations | WORKING | 72% | Day-end P&L, NDR, POD, release gate all implemented | P2 |
| Reports | PARTIALLY WORKING | 45% | Day-end report works; no scheduled reports, no export, no analytics dashboards | P2 |
| Multi-tenancy | MOCKED | 12% | DB schema exists (tenants table, tenant_id on users); APIs do NOT filter by tenant_id; frontend has no tenant awareness | P0 |
| Mobile readiness | PARTIALLY WORKING | 40% | Responsive CSS exists; mobile UX is shrunk desktop layout, not truly mobile-first | P1 |

---

## 3. WHAT IS WORKING

Verified by reading actual service code, API endpoints, and data models:

1. **JWT authentication** — Register, login, OTP (email + phone), refresh token rotation, logout-all, rate limiting, brute force lockout.
2. **Rate calculator** — Real DHL zone-based rate cards sourced from actual DHL 2026 tariff Excel. Atlantic rates from July 2026 rate card. Volumetric weight formula (L×W×H/5000) correctly applied. Multi-carrier output with surcharges.
3. **Pricing config admin** — Admin can update GST%, fuel surcharge%, margin%, carrier multipliers from DB via PATCH /api/pricing/config.
4. **Shipment booking** — Full ShipmentCreate schema, booking_number generation (ICMS-YYYYMMDD-XXXX), stores all sender/receiver/package details.
5. **12-stage shipment lifecycle** — Status transitions validated with `validate_status_transition`. 12 named states + exception states (cancelled, returned, ndr, on_hold).
6. **Pickup assignment and OTP** — Rider assignment, pickup OTP generation, OTP verification, HMAC-hashed storage.
7. **Release gate (6-point compliance)** — Checks: payment, weight, postal, carrier, documents, no-hold before dispatch.
8. **AWB/Invoice PDF generation** — ReportLab-based A6 shipping labels and A4 customs invoices generated server-side.
9. **Carrier adapter registry** — Extensible registry with DHL, FedEx, UPS, Aramex, Atlantic, DPD adapters (all in RATE_CARD_ONLY mode without live credentials).
10. **Tracking events** — TrackingEvent model persisted per shipment; public tracking endpoint with PII masking.
11. **Day-end P&L report** — Automated IST-day financial reconciliation endpoint.
12. **CRM service** — Lead, follow-up, task, quotation, customer-360 implemented and connected.
13. **Wallet system** — Customer prepaid wallet with CREDIT/DEBIT/REFUND transaction ledger.
14. **KYC upload** — File upload to local/cloud storage, admin review endpoints.
15. **Support tickets** — Create/reply/close ticket flow implemented.
16. **Superadmin control tower** — Tenant CRUD, plan management, feature flags, impersonation, audit logs, system health.
17. **Security headers** — SecurityHeadersMiddleware adds X-Frame-Options, X-Content-Type-Options, etc.
18. **Audit log** — AuditLog model records every pricing/status/config change with actor/before/after.
19. **Staff incentives** — Commission calculation (₹50 base + ₹5/kg) with ledger.
20. **Field exec run sheet** — 3-bucket run sheet (pickups/hub-handovers/deliveries) endpoint.

---

## 4. WHAT IS NOT WORKING

1. **Multi-tenancy in API queries** — Every `db.query(Shipment)` in admin.py, operations.py, fulfilment.py etc. has **no `.filter(Shipment.tenant_id == current_tenant_id)`**. Tenant A admin can see Tenant B shipments.
2. **Multi-tenancy in frontend** — The Next.js app has no concept of `tenantId`. The layout, Navbar, homepage, CSS, and all page components reference "UniEx" directly.
3. **CMS** — There is no content management system. Website text (hero headline, services, FAQs, country list, testimonials, ticker items) are all hardcoded JavaScript arrays in `page.tsx`.
4. **Theme/branding system** — No DB table for theme config. CSS variables in `globals.css` are hardcoded (`--brand-primary: #4ce460`). Logo/favicon/colors cannot be changed without editing code.
5. **Media management** — No media upload/storage system for website images. Homepage hero uses a hardcoded Unsplash URL. Service images use hardcoded `/images/` paths.
6. **Live carrier API integration** — DHL `create_shipment()` generates a fake AWB via `hashlib.sha256`. FedEx/UPS/Aramex rates are `DHL_base × multiplier`, not live API calls. No actual carrier booking occurs.
7. **Live payment** — Razorpay is in mock mode (`PAYMENT_MOCK_MODE=true`) by default. Without `RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`, production payments fail.
8. **Live notifications** — WhatsApp/SMS are in STUB mode. Without Twilio/2Factor credentials, no message is sent; booking confirmation "WhatsApp" is logged to console only.
9. **Admin preview/publish** — No draft vs. published concept. No admin preview of website changes.
10. **Admin CMS controls** — Admin cannot edit homepage sections, hero content, services, countries, FAQs, testimonials, or any public-facing content.
11. **Admin branding controls** — Admin cannot upload a logo, change brand colors, change fonts, or update contact details for the public website.
12. **Country/city master data configuration** — Countries shown on homepage and booking form are hardcoded arrays (COUNTRIES const, POPULAR_COUNTRIES const). Admin cannot add/remove countries served.
13. **Booking state machine persistence** — No `DRAFT → QUOTED → PAYMENT_PENDING` states in the DB. Shipment is immediately `booked` on POST; there is no persistent quote/cart session.
14. **Coupon redemption** — Coupon validation exists in API; application to payment total is partially wired; coupon consumption (marking `times_used`) was noted in code comments as previously missing.
15. **Referral system** — No referral link generation, referral tracking, or referral credit implementation.
16. **Email notifications** — Email service present but `EMAIL_ENABLED=false` by default in example config.
17. **Carrier tracking webhook** — Webhook ingestion endpoint exists but no carrier has been configured to send webhooks; automatic tracking poller requires manual trigger.
18. **SEO/meta per page** — Only root `layout.tsx` has a single static meta title/description for all pages. No per-page or per-tenant SEO.
19. **Open Graph / structured data** — Missing from all pages.

---

## 5. WHAT IS FAKE / MOCKED

| Feature | Fake How |
|---------|----------|
| DHL shipment creation | `hashlib.sha256(booking_number)` generates a fake AWB locally — no DHL API call |
| FedEx rates | `DHL_base_rate × 0.95` — not a real FedEx quote |
| UPS rates | `DHL_base_rate × 0.92` — not a real UPS quote |
| Aramex rates | `DHL_base_rate × 0.88` — not a real Aramex quote |
| DHL tracking events | Returns 2 hardcoded events (`Shipment Allocated`, `Departed Facility`) regardless of actual AWB |
| DHL label | Returns a hardcoded base64 string (minimal PDF) |
| Razorpay payment | `PAYMENT_MOCK_MODE=true` auto-approves any payment without verification |
| WhatsApp messages | STUB mode — logs to console, no message sent |
| SMS OTP delivery | STUB/trial mode — OTP is returned in API response (`dev_otp` field) as cleartext |
| Carrier polling | No background worker running; polling must be manually triggered via API |
| Tenant growth chart | `tenant_growth` in superadmin dashboard hardcodes `{"month": "Jul", "tenants": max(1, int(total_tenants * 0.5))}` |
| Public website content | ALL hardcoded TypeScript arrays (COUNTRY_HUBS, REVIEWS, FAQ, LOGISTICS_SERVICES, TICKER_ITEMS) |
| Country rate display on homepage | Hardcoded `starting: '₹1,672'` prices in `COUNTRY_HUBS` array |
| Testimonials | Hardcoded fake reviews with fake names and dates |

---

## 6. WORST PROBLEMS (Ranked by Severity)

### P0 — Critical

**1. No tenant isolation in data layer**
- **Problem**: `db.query(Shipment)`, `db.query(User)`, etc. in admin, operations, CRM, fulfilment APIs have no `tenant_id` filter.
- **Why bad**: Any admin from Tenant A can read/modify Tenant B's shipments, customers, pricing data via the API.
- **Business impact**: Catastrophic data breach. This is a fundamental SaaS compliance failure.
- **Fix**: Add `filter(Shipment.tenant_id == current_user.tenant_id)` to every multi-tenant query; enforce via a helper `get_tenant_scope()`.

**2. CMS does not exist**
- **Problem**: 100% of website content (hero, services, countries, FAQs, testimonials, ticker, reviews) is hardcoded TypeScript inside `page.tsx` (1,144 lines).
- **Why bad**: Cannot onboard a second client without duplicating/forking the codebase.
- **Business impact**: The entire SaaS value proposition is broken.
- **Fix**: Create tenant CMS tables (homepage_sections, services, countries, faqs, testimonials) and build admin CRUD + frontend fetching.

**3. No theme or branding system**
- **Problem**: Brand colors, logo, fonts, contact details are hardcoded in `globals.css`, `layout.tsx`, `NavbarClient.tsx`, `Footer.tsx`.
- **Why bad**: Cannot give Client B a different visual identity without editing code files.
- **Business impact**: Cannot sell as white-label.
- **Fix**: Create TenantBranding DB table; serve branding via `/api/tenant/branding`; inject as CSS variables on first load.

**4. No media management system**
- **Problem**: Hero image is a hardcoded Unsplash URL. Service/country images are hardcoded `/images/*.png` paths.
- **Why bad**: Client cannot update hero images, banners, or promotional media without developer access.
- **Business impact**: Every image update requires a code deployment.
- **Fix**: Build media upload system; associate assets with CMS sections; serve via tenant-scoped `/api/media/`.

**5. Fake carrier integrations presented as real**
- **Problem**: DHL labels are a hardcoded base64 string. FedEx/UPS quotes are DHL rates with multipliers. No real API is called. The admin panel shows these as live carriers.
- **Why bad**: Cannot dispatch real international shipments. Regulatory risk — AWBs generated don't match real carrier records.
- **Fix**: Clearly label all carrier adapters as `RATE_CARD_ONLY` mode in the UI. Block physical dispatch until real credentials are provided.

### P1 — High

**6. Frontend has zero tenant awareness**
- **Problem**: `layout.tsx` title is hardcoded `"UniEx Express — International Courier & Freight"`. Navbar logo is fixed. Colors are fixed. There is no `X-Tenant-ID` or subdomain parsing in the frontend.
- **Fix**: Implement `TenantConfigProvider` — resolve tenant from subdomain/domain on first load, fetch config from API, apply as CSS variables and context.

**7. Booking has no persistent quote/cart state**
- **Problem**: The booking wizard calculates rates client-side during the booking flow but the DB only gets written when the final POST /api/shipments is made. There is no `DRAFT` or `QUOTED` state.
- **Why bad**: If a user refreshes mid-booking, all progress is lost. No recovery. No abandoned cart analytics.
- **Fix**: Add BookingDraft table with `DRAFT → QUOTED → PAYMENT_PENDING → BOOKED` lifecycle.

**8. Payment is in mock mode without explicit warning**
- **Problem**: `PAYMENT_MOCK_MODE=true` means any payment bypasses Razorpay signature verification. The frontend does not show any banner indicating mock mode is active.
- **Why bad**: Staging/demo data could accidentally include unverified payments if ever pointed at production.
- **Fix**: Require explicit `PAYMENT_MOCK_MODE=true` env var AND display a visible UI banner whenever mock mode is active.

### P2 — Medium

**9. Mobile UX is desktop UI scaled down**
- **Problem**: `globals.css` has a text scale override that makes `text-xs = 0.875rem`. The homepage `page.tsx` uses Tailwind utility classes designed for desktop widths. On mobile, the hero section, rate calculator, and booking form require horizontal scrolling.
- **Fix**: Rebuild mobile views with proper touch targets, single-column layouts, and bottom-sheet patterns.

**10. Admin panel is one 2,844-line monolith file**
- **Problem**: `admin/page.tsx` is 2,844 lines and controls the entire admin experience via a single `activeSection` state variable.
- **Why bad**: Extremely difficult to maintain; cannot deep-link to any admin section; browser tab shows the same URL regardless of which section is open.
- **Fix**: Convert each admin section to its own route under `/admin/[section]`.

---

## 7. BEST PARTS (What Should NOT Be Rewritten)

1. **Pricing service** (`pricing_service.py`, 489 lines) — The 4-step billing formula (Base → Fuel → Surcharges → GST → Margin → Floor Check) is correctly implemented and backed by real rate card data. **Production-ready, retain as-is.**

2. **DHL tariff data** (`carrier_data.py`, `carrier_data_raw.py`) — Sourced from actual DHL 2026 rate cards. Zone resolution across 233 countries + 80 aliases is robust. **Retain.**

3. **Shipment model** (`shipment.py`) — Comprehensive schema covering sender, receiver, package, pricing, OTP fields, payment fields, and tracking. Well-normalized. **Retain.**

4. **Auth service** — JWT + refresh token rotation + bcrypt + rate limiting + OTP + lockout is solid. **Retain.**

5. **Release gate** (`release_service.py`) — The 6-point compliance check before dispatch is good operational design. **Retain.**

6. **Audit log service** (`audit_service.py`) — Every pricing/status/config change is recorded with actor + before/after values. **Retain and extend.**

7. **CRM service** (`crm_service.py`, 709 lines) — Full lead lifecycle, Customer 360, pipeline, quotation. **Retain.**

8. **Carrier adapter base** (`carriers/base.py`, `registry.py`) — Pluggable adapter pattern is the correct architecture for adding carriers. **Retain.**

9. **Document service** (ReportLab PDFs) — AWB label and commercial invoice generation is real and working. **Retain.**

10. **Superadmin service** — Tenant provisioning, feature flags, impersonation, system health telemetry — well-structured. **Retain and extend.**

---

## 8. SAAS READINESS SCORES

| Dimension | Score | Notes |
|-----------|------:|-------|
| Multi-tenancy | 8/100 | Schema exists; zero enforcement in queries |
| White labeling | 5/100 | Everything hardcoded to "UniEx" |
| Admin configurability | 15/100 | Pricing config works; zero CMS control |
| Branding | 3/100 | Hardcoded in CSS and TSX |
| CMS | 0/100 | Does not exist |
| Media management | 0/100 | Does not exist |
| Security | 55/100 | Auth good; tenant isolation broken |
| Scalability | 48/100 | Single DB, no caching, no queue |
| Maintainability | 40/100 | Monolith files, hardcoded content |
| Deployment readiness | 35/100 | Docker present; env config partial; mock payments |

---

## 9. WEB EXPERIENCE EVALUATION

### Homepage (`page.tsx` — 1,144 lines)
- **Visual quality**: Reasonably modern; dark hero with real logistics image, animated marquee ticker, motion animations. Passes visual inspection.
- **Critical flaw**: 100% hardcoded content. The `COUNTRY_HUBS` array has hardcoded starting prices (`₹1,672`) that bear no relationship to the actual rate engine output.
- **Rate calculator**: Connected to real API (`/api/pricing/calculate`). Works. But the `COUNTRIES` dropdown (24 countries) does not match the 233+ countries supported by the backend.

### Navigation (`NavbarClient.tsx`)
- Functional. Logo references hardcoded "UniEx" text. No CMS-driven nav items.

### Rate Calculator (Homepage + `/pricing`)
- Backend: **WORKING**. Real DHL rates, real volumetric weight math, multi-carrier output.
- Frontend: The homepage calculator works but shows only 6 "popular country" chips hardcoded; the destination dropdown has only 24 countries.

### Courier Comparison
- **MOCKED**: FedEx and UPS quotes are `DHL × multiplier`. Aramex only shows for Zone 1/2/4/7/13. No live API.

### Booking UX (`/book/page.tsx` — 1,316 lines)
- 4-step wizard implemented. Good UI quality. Coupon input present.
- **Missing**: No progress save, no booking draft, no step back from Step 4 without losing selections.

### Tracking (`/track`)
- Public tracking with PII masking works. Shows timeline steps. No live carrier sync in demo mode.

### Contact (`/contact`)
- Static page. Contact details hardcoded.

### Mobile
- Responsive but not truly mobile-first. Text scale override causes readability issues on small screens. Rate calculator inputs are cramped.

### SEO
- Single global `<title>` and `<meta description>` hardcoded in `layout.tsx`.
- No per-page titles, no Open Graph, no structured data (JSON-LD), no sitemap, no robots.txt in the Next.js app.
- No canonical URLs.

### Performance
- Homepage loads a 1,600px Unsplash image as hero background. No WebP/srcset optimization.
- Next.js `Image` component is used (good) but `priority` is set on hero (correct).
- 62KB `page.tsx` file compiles to a large client bundle.

### Accessibility
- No `aria-label` on icon-only buttons.
- Color contrast of `text-emerald-300` on dark background may fail WCAG AA.

---

## 10. ADMIN EXPERIENCE

### What works without developer intervention
- Pricing config (GST%, fuel surcharge%, margins%) — via Settings section
- Shipment status updates — manual override in Ops Console
- Pickup assignment — Ops Console
- Customer KYC review/approve
- Support ticket management
- CRM lead management

### What currently requires code changes
- **ANY change to homepage content** (hero text, services list, FAQs, testimonials, country list)
- **ANY branding change** (logo, colors, fonts, brand name)
- **ANY image change** (hero image, service images, country flags)
- **Adding a new country** to the booking dropdown
- **Adding/removing a service** from the services page
- **Changing footer content** (social links, phone, email)
- **Changing navigation items**
- **Enabling/disabling pages** for a specific client
- **Per-tenant SEO** (title, description, OG image)

> **Summary**: An administrator cannot operate the public-facing website at all without developer access. This makes true white-labeling impossible.

---

## 11. AUTOMATION GAPS

| Capability | Current State | Should Be |
|-----------|---------------|-----------|
| Images | Hardcoded Unsplash URLs / `/images/*.png` paths in code | Admin-uploaded, DB-referenced, tenant-scoped media |
| Homepage content | Hardcoded TS arrays in `page.tsx` | CMS table → API → dynamic render |
| Brand colors | `globals.css` hardcoded variables | TenantBranding DB → CSS custom properties on load |
| Services list | Hardcoded `LOGISTICS_SERVICES` array | Admin-configurable service catalog |
| Countries served | Hardcoded `COUNTRIES` / `COUNTRY_HUBS` arrays | Admin-managed destination country list |
| FAQs | Hardcoded `FAQ` array | Admin CRUD → API |
| Testimonials | Hardcoded `REVIEWS` array | Admin CRUD → API |
| Courier providers | Hardcoded `COURIER_BADGES` map | Tenant-configured carrier list |
| Pricing | Partially configurable via `/api/pricing/config` | Fully configurable per-tenant pricing rules |
| Notifications | Credential-dependent stub mode | Admin-configurable WhatsApp/SMS templates |
| Documents | ReportLab generates with hardcoded "UniEx Express" name | Tenant name/logo injected from config |
| SEO | Single global hardcoded meta | Per-page, per-tenant meta from CMS |
| Tracking | Internal milestones only | Carrier webhook + poller sync |
| Reports | Day-end report exists; no scheduling | Scheduled PDF reports, export, email delivery |

---

## 12. CLIENT CUSTOMIZATION MATRIX

| Feature | Admin Configurable? | Requires Code? | Should Become Configurable? |
|---------|--------------------:|---------------:|----:|
| Logo | ❌ | ✅ | ✅ High Priority |
| Brand colors | ❌ | ✅ | ✅ High Priority |
| Company name | ❌ | ✅ | ✅ High Priority |
| Contact info (phone/email/address) | ❌ | ✅ | ✅ High Priority |
| Hero headline/subtitle | ❌ | ✅ | ✅ High Priority |
| Hero image | ❌ | ✅ | ✅ High Priority |
| Services list | ❌ | ✅ | ✅ High Priority |
| Countries served | ❌ | ✅ | ✅ High Priority |
| FAQs | ❌ | ✅ | ✅ High Priority |
| Testimonials | ❌ | ✅ | ✅ Medium |
| Footer content | ❌ | ✅ | ✅ Medium |
| Navigation items | ❌ | ✅ | ✅ Medium |
| GST % | ✅ | ❌ | — |
| Fuel surcharge % | ✅ | ❌ | — |
| Margin % | ✅ | ❌ | — |
| Country rate overrides | ✅ | ❌ | — |
| Feature flags per tenant | ✅ (superadmin) | ❌ | — |
| Carrier multipliers | ✅ | ❌ | — |
| Coupon creation | ✅ | ❌ | — |
| KYC approval | ✅ | ❌ | — |
| Support ticket management | ✅ | ❌ | — |
| Blog posts | ❌ | ✅ | ✅ Low |
| Social links | ❌ | ✅ | ✅ Medium |
| SEO meta per page | ❌ | ✅ | ✅ Medium |
| Theme personality | ❌ | ✅ | ✅ High Priority |
| Favicon | ❌ | ✅ | ✅ High Priority |
| WhatsApp/contact button | ❌ | ✅ | ✅ High Priority |

---

## 13. MVP — Minimum Production-Ready Feature Set

To onboard the **first paying courier client**, the following must exist:

### Core Operations (Already Mostly Working)
- [x] Customer registration + OTP login
- [x] Rate calculation (real tariff data)
- [x] Booking flow (4-step wizard)
- [ ] Payment (Razorpay live credentials required)
- [x] Pickup assignment
- [x] Shipment lifecycle (12 stages)
- [x] AWB + Invoice PDF
- [x] Public tracking (internal milestones)
- [ ] WhatsApp booking confirmation (Twilio credentials required)

### White-Label Layer (MISSING — Must Build)
- [ ] TenantBranding model (logo, colors, name, contact, social)
- [ ] `GET /api/public/tenant/config` — public endpoint (no auth)
- [ ] `TenantConfigProvider` in frontend — loads on subdomain, applies CSS vars
- [ ] Navbar/Footer rendering from tenant config (no hardcoded "UniEx")
- [ ] Homepage hero (title, subtitle, CTA) from CMS
- [ ] Services section from CMS
- [ ] Contact info from CMS
- [ ] Countries served from CMS
- [ ] FAQs from CMS
- [ ] PDF document generation using tenant name/logo (not "UniEx Express")

### Data Isolation (Must Fix Before Production)
- [ ] All admin/ops API queries filtered by `tenant_id`
- [ ] Shipment visibility: customer sees only own-tenant shipments

### Payment & Notifications
- [ ] Razorpay live credential configuration in admin
- [ ] WhatsApp/SMS credential configuration in admin (or clear BLOCKED label)

---

## 14. PHASE 2 — What Can Wait

- Native iOS/Android customer app
- Native pickup executive app with offline sync
- Carrier live API (real DHL booking, FedEx label, etc.)
- Marketing email campaigns
- Blog CMS
- Referral program
- Coupons (beyond basic)
- Analytics dashboards (revenue charts, conversion funnels)
- Multi-origin city hub management
- Google Maps integration for pickup routing
- Multi-currency support
- Automated scheduled reports
- B2B corporate account portal
- CSB-V automated customs filing
- FSSAI food export documentation

---

## 15. BLOCKERS

| Blocker | Depends On |
|---------|-----------|
| Razorpay production payments | Client's Razorpay account + `KEY_ID` + `KEY_SECRET` |
| Real DHL API booking | DHL production account + `DHL_API_KEY` + `DHL_API_SECRET` |
| Real FedEx API | FedEx production credentials + rate API access |
| Real UPS API | UPS production account |
| Real Aramex API | Aramex commercial contract |
| WhatsApp notifications | Twilio account + approved WhatsApp Business template |
| SMS OTP (production) | 2Factor.in API key OR MSG91 API key |
| Email delivery | SMTP credentials (`SMTP_USER`, `SMTP_PASSWORD`) |
| Atlantic courier carrier API | No known public API — manual rate card only |
| Per-client DHL pricing | Client's negotiated DHL commercial rate agreement |
| Remote area postal codes | Need to validate accuracy of postal verification service |
| CSB-V export filing integration | ICEGATE/CBIC API access |
| KYC document compliance | Legal requirements per destination country |
| Insurance provider | Commercial insurance contract |
| Production database URL | Cloud PostgreSQL (currently localhost `15432`) |

---

## 16. RECOMMENDED ARCHITECTURE

### What to keep (do not rewrite)
- FastAPI backend structure — excellent modular design
- Database schema — comprehensive and well-normalized
- Pricing engine — real business logic, retain
- Auth service — production-quality
- Carrier adapter registry — correct plug-in architecture
- CRM service — functional and well-designed
- Document generation (ReportLab)

### What to build (in priority order)

#### Layer 1 — Tenant Configuration API
```
TenantBranding (new table)
├── tenant_id (FK)
├── logo_url
├── favicon_url  
├── primary_color, secondary_color, accent_color
├── font_family, font_weight
├── company_name, tagline
├── phone, email, whatsapp
├── address, city, country
├── social_links (JSON)
└── theme_preset (corporate_dark | modern_light | logistics_dense)

GET /api/public/tenant/config?domain={domain}  ← NO AUTH, cached
GET /api/tenant/branding  ← AUTH
PATCH /api/tenant/branding  ← admin only
```

#### Layer 2 — CMS API
```
CmsSection (new table)
├── tenant_id, section_key (hero|services|countries|faq|testimonials)
├── title, subtitle, body (JSON)
├── cta_label, cta_url
├── is_published, draft_json
└── updated_at, published_at

GET /api/public/cms/{section}?tenant_id={id}  ← cached, no auth
PATCH /api/cms/{section}  ← admin auth
POST /api/cms/{section}/publish  ← admin auth (draft → published)
```

#### Layer 3 — Media API
```
MediaAsset (new table)
├── tenant_id, section_key, slot_key
├── file_url, file_key (S3 key)
├── alt_text, focal_x, focal_y
├── desktop_url, mobile_url (WebP variants)
├── is_active
└── uploaded_at, uploaded_by

POST /api/media/upload (multipart)
GET /api/public/media/{tenant_id}/{section}/{slot}
DELETE /api/media/{asset_id}
```

#### Layer 4 — Frontend TenantConfigProvider
```typescript
// _app.tsx or layout.tsx
const config = await fetch(`/api/public/tenant/config?domain=${window.location.hostname}`)
// Apply:
document.documentElement.style.setProperty('--brand-primary', config.primary_color)
// Inject to context
```

#### Data Isolation Fix
```python
# core/deps.py — add helper
def get_tenant_filter(current_user: User) -> int:
    return current_user.tenant_id or 1

# Every admin/ops query:
q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
```

---

## 17. IMPLEMENTATION ROADMAP

### P0 Sprint (Week 1–2) — Fix Critical Blockers

1. **Tenant isolation** — Add `tenant_id` filter to ALL admin/ops/crm/fulfilment DB queries
2. **TenantBranding DB table + API** — `GET /api/public/tenant/config`
3. **TenantConfigProvider in frontend** — Apply brand from API on load
4. **Navbar/Footer de-hardcoding** — Read brand from context, not hardcoded "UniEx"
5. **Payment mock mode UI banner** — Show visible warning when Razorpay is in mock mode
6. **Carrier RATE_CARD_ONLY label in UI** — Never present mocked AWBs as real

### P1 Sprint (Week 3–4) — CMS Foundation

7. **CmsSection table + API** — Hero, services, FAQ, contact sections
8. **CMS admin editor** — Simple form UI in admin panel per section
9. **Draft/Publish mechanism** — Preview before going live
10. **Homepage fetches from CMS** — Remove hardcoded TS arrays
11. **MediaAsset table + upload API** — Image upload, section assignment
12. **Hero image from media system** — Remove hardcoded Unsplash URL
13. **PDF generation uses tenant branding** — Replace "UniEx Express" with tenant name/logo

### P2 Sprint (Week 5–6) — Client Readiness

14. **Booking draft state** — `DRAFT → QUOTED → PAYMENT_PENDING → BOOKED`
15. **Admin countries/services management** — CMS sections for booking dropdown data
16. **Per-page SEO** — Dynamic `<title>` and `<meta>` from CMS per section
17. **Mobile UX redesign** — Proper mobile booking flow, touch targets
18. **Admin panel routing** — Convert from monolith `page.tsx` to `/admin/[section]` routes
19. **Razorpay credential configuration** — Admin UI to set live keys

### P3 Sprint (Week 7+) — Polish

20. **Testimonials/blog CMS**
21. **Carrier live API credential flow** — Admin enters credentials → adapter switches to LIVE mode
22. **WhatsApp notification credential UI**
23. **Open Graph / JSON-LD / sitemap**
24. **Performance** — Image optimization, code splitting, API response caching
25. **Referral system**
26. **Accessibility pass** — ARIA labels, color contrast, keyboard navigation

---

## 18. DEMO FLOW (5–10 Minute Client Demonstration)

**Current recommended flow (with real capabilities highlighted):**

1. **Open branded website** — `https://uniex.santhoshv.xyz`  
   → Show: Animated ticker, logistics imagery, hero section  
   → Note: "This is currently hardcoded to UniEx — in the SaaS version, this will auto-load your brand, colors, and content from the admin panel"

2. **Show rate calculator** — Enter "United States, 5kg, 30×20×15cm"  
   → Show: Real DHL zone lookup, volumetric weight calculation, multi-carrier comparison (DHL/FedEx/UPS/Atlantic)  
   → Note: "These DHL rates are sourced from the actual July 2026 DHL rate card"

3. **Customer registers & books** — `/register` → `/book`  
   → Show: 4-step booking wizard, carrier selection, coupon code, wallet balance  
   → Complete booking → get `ICMS-20260901-XXXX`

4. **Payment** — `/pay/[shipmentId]`  
   → Show: Razorpay checkout (demo/mock mode) → payment confirmed  
   → Note: "Live Razorpay requires your merchant account credentials"

5. **Admin receives shipment** — `/admin`  
   → Show: Shipment appears in Ops Console, pending pickup list

6. **Assign pickup executive** — Assign rider → status → `pickup_assigned`  
   → Show: WhatsApp notification trigger (note: stub mode in demo)

7. **Pickup executive marks pickup** — `/pickup-executive`  
   → Show: Run sheet bucket, OTP verification, package photo upload

8. **Process through hub** — Admin: `picked_up → received_hub → weight_verified → awb_generated`  
   → Show: Download A6 AWB label PDF + A4 customs invoice PDF (ReportLab, real output)

9. **Release gate compliance check** — Show 6-point gate: all green  
   → Allocate carrier → `vendor_allocated → dispatched`

10. **Track shipment** — `/track/ICMS-20260901-XXXX`  
    → Show: Timeline with milestone events, PII masked receiver name

11. **Customer portal** — `/dashboard`  
    → Show: Active shipment card, document downloads, support ticket, wallet balance

12. **Super admin** — `/super-admin`  
    → Show: Tenant list, plan management, feature flags, system health, audit log

13. **Branding demo** (post-build) — "Here's how you'd onboard Client B":  
    → Admin uploads new logo → enters brand colors → saves  
    → Website instantly reflects new brand — zero code change

14. **Day-end P&L report** → Show financial reconciliation with gross revenue, GST, margin

---

## APPENDIX: File Size / Complexity Notes

| File | Lines | Notes |
|------|------:|-------|
| `frontend/src/app/page.tsx` | 1,144 | Entire public homepage — should be split into sections |
| `frontend/src/app/admin/page.tsx` | 2,844 | Entire admin panel — must be route-split |
| `frontend/src/app/book/page.tsx` | 1,316 | Booking wizard — acceptable but could be componentized |
| `frontend/src/app/dashboard/page.tsx` | 1,383 | Customer portal — acceptable |
| `backend/app/services/crm_service.py` | 709 | Large but well-organized |
| `backend/app/services/pricing_service.py` | 489 | Large but correct |
| `backend/app/services/superadmin_service.py` | 685 | Large but organized |
| `backend/app/api/fulfilment.py` | 863 | Large but each endpoint is distinct |
| `backend/app/api/admin.py` | 636 | OK |

---

*End of Audit Report. No code changes have been made. Proceed to implementation only after reviewing and approving this audit.*
