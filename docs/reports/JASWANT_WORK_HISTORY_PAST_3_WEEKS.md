# Work History & Commit Log: Jaswant M K (`jaswant` branch)

**Period:** September 20, 2026 – October 16, 2026 (Past 3+ Weeks)  
**Author:** Jaswant M K (`jaswantkkumar1801@gmail.com`)  
**Repository:** `ashwindropwing-cyber/Uniex` | **Branch:** `jaswant`

---

## Executive Summary

Over the past three weeks, work on the `jaswant` branch centered on four critical platform pillars:
1. **Core Dispatch & Booking Guards (Current Week):** Implementing strict business rules ("No Address = No Rider Assignment", "No Payment = No Doorstep Pickup", volumetric packaging, and live 3PL carrier manifest integrations).
2. **Hub-Centric Logistics & Auto-Assignment (Week of Oct 2 – Oct 8):** Introducing geographic hub routing, nearest-hub haversine distance matching, rider workload balancing, and authoritative address validation.
3. **Thermal Labels, Proforma Invoicing & Dispatch Manifests (Week of Sept 21 – Sept 27):** Multi-copy 4×6 thermal shipping sticker generation, complete proforma invoice synchronization across customer/admin views, declared goods value separation, and daily end-of-day reports.
4. **Quick Booking Console & Pricing Rate Engine Redesign (Sept 20 – Sept 21):** Overhauling the 3-section quick booking console, interactive rate drawers, database seeding automation, and master rate tables.

---

## Detailed Weekly Breakdown & Deliverables

---

### **Week 4: Oct 10 – Oct 16, 2026**
#### *Focus: Operational Guard Rails, Business Rule Verification & Database Hardening*

* **Key Deliverables:**
  - **"No Address = No Rider" Guard:** Audited and enforced both backend status guards (`status_guard.py`, `shipment_service.py`) and admin dispatch UI (`page.tsx`, `pickup-executives/page.tsx`). Address-pending shipments now render with `⚠️ [Address Pending]` badges and disable rider assignment until full sender and receiver addresses are locked.
  - **"No Payment = No Pickup" Guard:** Validated that prepaid shipments block rider assignment and pickup advancement if unpaid. Cash-on-pickup shipments allow rider assignment but strictly block transition to `picked_up` until Cash OTP is entered and validated.
  - **3PL Carrier Manifest & Vendor AWB:** Verified that external carrier tracking numbers (`carrier_awb`) returned from DHL, FedEx, and Atlantic live APIs are persisted in the database, printed on the official Dispatch Manifest PDF, and logged in tracking events.
  - **Pricing Slabs & 5-Step Formula Engine:** Verified mathematical execution for `FLAT`, `PER_KG`, and `INCREMENTAL_PER_KG` slabs, 18% GST pass-through tax, and 3% minimum gross margin floor check.
  - **Database Index Collision Fixes:** Resolved duplicate index definitions on `ApiKey`, `WebhookSubscription`, and `WebhookDeliveryLog`.
  - **Automated Test Hardening:** Upgraded `test_auto_assign_pickup.py` (6/6 pass), `test_rate_engine_master.py` (12/12 pass), and built a comprehensive standalone 5-item test suite with 100% success.

* **Commit Log:**
  - `acb91f45` (2026-10-16) — `feat: enforce address completion guard for rider assignment and fix model index collisions`

---

### **Week 3: Oct 1 – Oct 8, 2026**
#### *Focus: Hub-Centric Routing, Address Filling & Master Workflow Documentation*

* **Key Deliverables:**
  - **Customer Address Completion:** Resolved customer sender address auto-filling issues on the customer booking portal (`SavedAddressModal.tsx` & booking flow).
  - **Hub-Based Pickup Executive Assignment:** Added `hub_id` relationship to field staff and pickup executives; enforced hierarchical nearest-hub auto-assignment based on geocoded Haversine distance and pincode matching.
  - **Pay-on-Pickup Auto-Assign:** Handled pay-on-pickup and cash-on-pickup parity so unassigned bookings immediately route to the nearest eligible on-duty rider.
  - **System Documentation Suite:** Authored and consolidated master platform specifications into unified architecture documents, system inventories, and customer/admin/rider operational workflows.

* **Commit Log:**
  - `93ca0650` (2026-10-03) — `Fixed the customer sender filling address`
  - `ecb24827` (2026-10-03) — `docs: update root README with documentation suite index, architecture map, and seed reference`
  - `f614d8c0` (2026-10-03) — `docs: consolidate workflow and audit specifications into exactly three master documents`
  - `84189776` (2026-10-03) — `docs: add complete workflow documentation, system inventory, and audit report`
  - `c116a859` (2026-10-03) — `feat(pickup): add hub field for pickup executive and enforce hub-based auto-assign`
  - `57e86ec1` (2026-10-02) — `fix(backend): fix auto-assign for pay-on-pickup and authoritative sender address validation, add full test suites and demo seeder`

---

### **Week 2: Sept 21 – Sept 27, 2026**
#### *Focus: Thermal Shipping Stickers, Proforma Invoice Sync & Dispatch Manifests*

* **Key Deliverables:**
  - **4×6 Thermal Shipping Labels:** Redesigned shipping label generator to support 2-copy and 3-copy printing per 4×6 inch standard thermal adhesive page without wasted whitespace or barcode clipping.
  - **Declared Value vs. Freight Cost Separation:** Separated customer product declared value (customs valuation) from courier freight charges across database columns, invoice schemas, and demo seed scripts.
  - **Live Proforma Invoice Sync:** Built in-place editing, confirmation gating, and live PDF synchronization ensuring proforma invoices match shipment table figures across portals.
  - **Operations Dispatch Manifest Module:** Introduced end-of-day dispatch manifest export in the operations admin console with internal and carrier AWB tracking.
  - **Database Migration Alignment:** Resolved multiple Alembic migration heads across carrier tracking automation and hub tables.

* **Commit Log:**
  - `bc791fba` (2026-09-22) — `Merge origin/main into jaswant`
  - `17ae3abb` (2026-09-22) — `fix(label): format shipping sticker for 2 copies on 4x6 standard thermal label without white space`
  - `1d3bb74e` (2026-09-22) — `feat(label): reduce barcode size and print 3 identical label copies per page`
  - `47337d29` (2026-09-22) — `Merge branch 'main' of https://github.com/ashwindropwing-cyber/Uniex into jaswant`
  - `835621c1` (2026-09-22) — `feat(invoices): separate customer product value (declared goods value) from courier freight bill amount with seeded demo data`
  - `9ccf54d3` (2026-09-22) — `chore: update compiled api-client artifacts`
  - `ccbc6880` (2026-09-22) — `Merge branch 'main' into jaswant`
  - `5885fce5` (2026-09-22) — `fix(sync): sync performa invoice grand total and shipment details everywhere`
  - `82798452` (2026-09-22) — `fix(invoices): sync performa invoice amount, sender/receiver details, and declared value across tables and shipments`
  - `f455df64` (2026-09-22) — `feat(invoices): add performa invoice in-place editing, confirmation gating, clean UI, and PDF sync`
  - `b2c242c1` (2026-09-22) — `fix(alembic): resolve multiple migration heads after merging main`
  - `16674539` (2026-09-22) — `Merge branch 'main' into jaswant`
  - `ab09e96b` (2026-09-22) — `feat(manifest): add dispatch manifest module to operations admin console and backend`
  - `e2c3c00e` (2026-09-21) — `Merge branch 'jaswant'`
  - `4749e694` (2026-09-21) — `feat(reports): add AWB column to Day-End report table and API`
  - `e5583826` (2026-09-21) — `Merge branch 'main' of https://github.com/ashwindropwing-cyber/Uniex into jaswant`

---

### **Week 1: Sept 20, 2026**
#### *Focus: Quick Booking Console Modular UX & Pricing Slab Drawer Redesign*

* **Key Deliverables:**
  - **Quick Admin Booking Console:** Implemented a modular 3-section layout (Sender, Receiver, Parcel/Rate Selection) with dynamic DOM collapsing, CTA-based step activation, and equalized card heights.
  - **Pricing Console Redesign:** Redesigned the rates and zones master table, live rate modal, and floating slab drawer editor with quick-save controls and scroll trap fixes.
  - **Environment & Developer Tooling:** Configured allowed local dev origins in Next.js configs, streamlined background dev server scripts, and resolved SQLite schema resynchronization during test resets.

* **Commit Log:**
  - `81170322` (2026-09-20) — `feat(booking): equalize 3-section card heights and remove activate rates button`
  - `95ccc2bf` (2026-09-20) — `revert(booking): restore original 3-section layout for Quick Admin Booking Console`
  - `9f048926` (2026-09-20) — `feat(booking): add close button to Section 3 header to collapse back to 2-column view`
  - `b8a4e33c` (2026-09-20) — `feat(booking): allow immediate activation of Section 3 without requiring receiver details validation`
  - `d050ecb1` (2026-09-20) — `feat(booking): update console UX to completely omit Section 3 from DOM until activated with dynamic grid layout`
  - `36bfccfd` (2026-09-20) — `Merge branch 'main' into jaswant`
  - `94067332` (2026-09-20) — `fix(config): add localhost and 127.0.0.1 to allowedDevOrigins in next configs`
  - `cf6d0a51` (2026-09-20) — `feat(booking): implement locked Section 3 with Continue to Parcel CTA and receiver validation`
  - `26e2681c` (2026-09-20) — `refactor(scripts): streamline dev commands without redundant kill-port`
  - `2e54df64` (2026-09-20) — `feat(booking): add interactive activation icon and active step indicator for Section 3`
  - `ae0cad14` (2026-09-20) — `Merge branch 'main' of https://github.com/ashwindropwing-cyber/Uniex`
  - `f9e50ffa` (2026-09-20) — `fix(layout): enable dedicated viewport content scrolling for pricing console and admin portal`
  - `ff26c746` (2026-09-20) — `feat(pricing): add update buttons and quick save controls to slab drawer configuration`
  - `e420fb3a` (2026-09-20) — `fix: resolve shipments schema synchronization and database reseed`
  - `d5d70316` (2026-09-20) — `fix(seed): recreate sqlite tables on wipe to sync schema`
  - `6ae77cce` (2026-09-20) — `fix(pricing): remove inner table scroll trap and ensure unified page scrolling`
  - `1b41df45` (2026-09-20) — `Merge branch 'main' of https://github.com/ashwindropwing-cyber/Uniex into jaswant`
  - `116ff00b` (2026-09-20) — `feat(pricing): redesign rates & zones master table, live rate modal, and scrollbar improvements`

---

## Complete Chronological Table of Commits

| Commit Hash | Date | Category | Commit Summary |
|---|:---:|:---:|---|
| `acb91f45` | 2026-10-16 | `feat` | enforce address completion guard for rider assignment and fix model index collisions |
| `93ca0650` | 2026-10-03 | `fix` | Fixed the customer sender filling address |
| `ecb24827` | 2026-10-03 | `docs` | update root README with documentation suite index, architecture map, and seed reference |
| `f614d8c0` | 2026-10-03 | `docs` | consolidate workflow and audit specifications into exactly three master documents |
| `84189776` | 2026-10-03 | `docs` | add complete workflow documentation, system inventory, and audit report |
| `c116a859` | 2026-10-03 | `feat` | add hub field for pickup executive and enforce hub-based auto-assign |
| `57e86ec1` | 2026-10-02 | `fix` | fix auto-assign for pay-on-pickup and authoritative sender address validation |
| `bc791fba` | 2026-09-22 | `merge` | Merge origin/main into jaswant |
| `17ae3abb` | 2026-09-22 | `fix` | format shipping sticker for 2 copies on 4x6 standard thermal label without white space |
| `1d3bb74e` | 2026-09-22 | `feat` | reduce barcode size and print 3 identical label copies per page |
| `47337d29` | 2026-09-22 | `merge` | Merge branch 'main' into jaswant |
| `835621c1` | 2026-09-22 | `feat` | separate customer product value from courier freight bill amount with seeded demo data |
| `9ccf54d3` | 2026-09-22 | `chore` | update compiled api-client artifacts |
| `ccbc6880` | 2026-09-22 | `merge` | Merge branch 'main' into jaswant |
| `5885fce5` | 2026-09-22 | `fix` | sync performa invoice grand total and shipment details everywhere |
| `82798452` | 2026-09-22 | `fix` | sync performa invoice amount, sender/receiver details, and declared value |
| `f455df64` | 2026-09-22 | `feat` | add performa invoice in-place editing, confirmation gating, clean UI, and PDF sync |
| `b2c242c1` | 2026-09-22 | `fix` | resolve multiple migration heads after merging main |
| `16674539` | 2026-09-22 | `merge` | Merge branch 'main' into jaswant |
| `ab09e96b` | 2026-09-22 | `feat` | add dispatch manifest module to operations admin console and backend |
| `e2c3c00e` | 2026-09-21 | `merge` | Merge branch 'jaswant' |
| `4749e694` | 2026-09-21 | `feat` | add AWB column to Day-End report table and API |
| `e5583826` | 2026-09-21 | `merge` | Merge branch 'main' of https://github.com/ashwindropwing-cyber/Uniex into jaswant |
| `81170322` | 2026-09-20 | `feat` | equalize 3-section card heights and remove activate rates button |
| `95ccc2bf` | 2026-09-20 | `revert` | restore original 3-section layout for Quick Admin Booking Console |
| `9f048926` | 2026-09-20 | `feat` | add close button to Section 3 header to collapse back to 2-column view |
| `b8a4e33c` | 2026-09-20 | `feat` | allow immediate activation of Section 3 without requiring receiver details validation |
| `d050ecb1` | 2026-09-20 | `feat` | update console UX to completely omit Section 3 from DOM until activated with dynamic grid layout |
| `36bfccfd` | 2026-09-20 | `merge` | Merge branch 'main' into jaswant |
| `94067332` | 2026-09-20 | `fix` | add localhost and 127.0.0.1 to allowedDevOrigins in next configs |
| `cf6d0a51` | 2026-09-20 | `feat` | implement locked Section 3 with Continue to Parcel CTA and receiver validation |
| `26e2681c` | 2026-09-20 | `refactor`| streamline dev commands without redundant kill-port |
| `2e54df64` | 2026-09-20 | `feat` | add interactive activation icon and active step indicator for Section 3 |
| `ae0cad14` | 2026-09-20 | `merge` | Merge branch 'main' into jaswant |
| `f9e50ffa` | 2026-09-20 | `fix` | enable dedicated viewport content scrolling for pricing console and admin portal |
| `ff26c746` | 2026-09-20 | `feat` | add update buttons and quick save controls to slab drawer configuration |
| `e420fb3a` | 2026-09-20 | `fix` | resolve shipments schema synchronization and database reseed |
| `d5d70316` | 2026-09-20 | `fix` | recreate sqlite tables on wipe to sync schema |
| `6ae77cce` | 2026-09-20 | `fix` | remove inner table scroll trap and ensure unified page scrolling |
| `1b41df45` | 2026-09-20 | `merge` | Merge branch 'main' into jaswant |
| `116ff00b` | 2026-09-20 | `feat` | redesign rates & zones master table, live rate modal, and scrollbar improvements |
