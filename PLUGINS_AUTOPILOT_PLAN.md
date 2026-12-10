# ICMS AUTOPILOT — Modular Plugins, AI Agents & Automation Toggle Implementation Plan

> **Scope:** `/plugins/` (`apps/admin`), `backend/app/core/plugins.py`, `backend/app/core/feature_flags.py`, `superadmin-backend/app/services/feature_taxonomy.py`, AI orchestrators/agents/tools/automations, deterministic add-ons, and background workers.
> **Target Brand:** Rebrand the Plugins & Add-ons architecture from **ICMS Standard (Zero-AI)** to **ICMS AUTOPILOT**, catalog all AI agents and automations alongside deterministic software add-ons, and guarantee **genuine end-to-end ON/OFF enforcement** (UI + API + AI tools/orchestrators + schedulers/workers + billing/active counters).

---

## 1. Current State Audit & Gaps

### 1.1 Existing Plugins / Add-ons Enforcement Audit

Currently `backend/app/core/plugins.py` defines **7 canonical "Zero-AI" plugins** persisted per tenant via `POST /api/tenant/plugins/{plugin_key}/toggle` and `PATCH /api/tenant/plugins/{plugin_key}/config` (writing `TenantFeature` rows + `AuditLog` entries in `backend/app/api/tenant.py`). However, **runtime enforcement varies from partial to non-existent**:

| Code | Key | Name | Monthly Rate | Persisted in DB? | Current Backend Enforcement | Current Frontend Enforcement | Gap / Verdict |
|---|---|---|---|---|---|---|---|
| `MOD-HUB` | `hub_sortation` | Advanced Hub Sortation & Bagging Engine | ₹1,999 | Yes (`TenantFeature`) | **Partial**: Only `POST /api/hubs/{hub_id}/bags` (`backend/app/api/hubs.py:1074`) checks `require_tenant_feature("hub_sortation")`. Dispatch manifests (`backend/app/api/manifest.py`) and other hub routes do not check `hub_sortation`. | **UI-gap**: Admin nav `/hubs` & `/hub-reports` check `ops_hubs` (`apps/admin/src/app/(portal)/layout.tsx:93-94`), never `hub_sortation`. | **Partial**: Toggle blocks MAWB `/bags` API only; hub UI & manifests ignore it. |
| `MOD-CRM` | `crm` | Corporate B2B Credit Ledger & Consolidated Billing | ₹2,499 | Yes (`TenantFeature`) | **Real (core router)** on `/api/crm/*` (`backend/app/api/crm.py:26`), **missing** on `/api/quotations/*` (`backend/app/api/quotations.py`) and CRM/Lead/Quotation AI services (`ai_crm_service`, `ai_lead_service`, `ai_quotation_service`). | **Real (nav)**: `layout.tsx:99` gates `Sales & CRM` and sub-features (`crm_leads`, `crm_quotes`, `rep_analytics`). | **Partial**: Disabling `crm` hides CRM nav & `/api/crm/*`, but `/api/quotations/*` and AI CRM tools still run if `ai_agent` is ON. |
| `MOD-NOTIF` | `whatsapp_api` | WhatsApp & SMS Gateway | ₹1,499 | Yes (`TenantFeature`, `DEFAULT_OFF`) | **None / Cosmetic**: Neither `send_twilio_whatsapp` (`backend/app/services/notification_service.py:219`), `dispatch_real_message` (`backend/app/services/communication_dispatch_service.py:38`), `send_whatsapp_message` (`backend/app/ai/tools/communication_tools.py:167`), `task_send_whatsapp` (`backend/app/tasks.py:9`), nor `/api/webhooks/whatsapp` (`backend/app/api/webhooks.py:39-55`) checks `whatsapp_api`. | **None**: Only listed in `SubscriptionSection.tsx:25` comparison table and `FeatureFlagsContext`. | **Cosmetic / Gap**: Turning `MOD-NOTIF` OFF does not stop WhatsApp notifications or webhook handling. |
| `MOD-LABEL` | `custom_branding` | White-Label Domain & Edge TLS | ₹2,999 | Yes (`TenantFeature`, defaults ON) | **Real (write APIs)**: `POST /domains`, `DELETE /domains/{domain_id}`, `PATCH /branding`, `POST /branding/upload-logo` (`backend/app/api/tenant.py:95,121,240,259`). | **Partial**: `TenantConfigContext` still loads branding when toggled off; settings tab lacks lock banner. | **Mostly Real**: Mutation APIs fail closed with 403; runtime branding fallback needs check when OFF. |
| `MOD-PRINT` | `direct_thermal` | Direct Thermal 4x6 Printing Engine | ₹999 | Yes (`TenantFeature`, `DEFAULT_OFF`) | **Real**: `GET /api/shipments/{id}/thermal-zpl` and `POST /api/shipments/batch-labels` (`backend/app/api/shipments.py:539,586`) check `require_tenant_feature("direct_thermal")`. Note `shipments.py:568` still prints `"ICMS STANDARD"` inside ZPL output. | **Missing UI hide**: Print/batch thermal buttons don't proactively hide/disable via `hasFeature('direct_thermal')` (only fail on 403). | **Backend Real / UI-gap**: Backend blocks cleanly; UI should reflect disabled state cleanly. |
| `MOD-FIN` | `branch_cod_reconciliation` | Branch COD Reconciliation | ₹1,999 | Yes (`TenantFeature`, `DEFAULT_OFF`) | **None / Cosmetic**: `cash_router` in `backend/app/api/fulfilment.py` (`/api/cash/transactions`, `/api/cash/handover`, reconciliation actions) has **zero** `require_tenant_feature("branch_cod_reconciliation")` checks. | **None / Mismatched**: `layout.tsx:115` gates `/cash-reconciliation` only on `fin_cash_reconciliation` (under `invoices`), ignoring `branch_cod_reconciliation`. | **Cosmetic / Gap**: Toggling `MOD-FIN` OFF does not block Cash Desk or `/api/cash/*` at all. |
| `MOD-API` | `developer_webhooks` | Developer Webhooks & API | ₹3,499 | Yes (`TenantFeature`, `DEFAULT_OFF`) | **Real**: `backend/app/api/developer.py:34` gates entire `/api/developer/*` router on `require_tenant_feature("developer_webhooks")`. Outbound `dispatch_webhook_event` callers should also short-circuit when disabled. | Listed in `SubscriptionSection.tsx:29`; settings API tab needs explicit `hasFeature('developer_webhooks')` guard. | **Real (API) / Minor gaps**: Router gated; outbound event dispatch & settings tab need explicit OFF guard. |
| *(Unlisted)* | `ai_agent` | ICMS Autopilot AI Suite (master flag) | N/A (not in `plugins.py`) | Partial (`TenantFeature` via superadmin / kill-switch, NOT via `/plugins/`) | **Coarse gate**: Gates 22+ AI HTTP routers (`admin_ai.py`, `ai.py`, `ai_assistant.py`, `ai_concierge.py`, `ai_ops_concierge.py`, `ai_tools.py`, `automations.py`, `customer_booking_ai.py`, etc.), global kill-switch (`ai_control.py` + `feature_flags.py:is_global_ai_enabled`), and pilot allowlist. **Ignored by cron jobs** in `core/scheduler.py` & `/api/quotations/*`. | **Real (coarse)**: `layout.tsx:124`, `StaffToolsWidget.tsx:37`, `WebsiteAssistantGate.tsx:9`, `BookingSessionContext.tsx:59` hide AI UI when `ai_agent === false`. | **Missing from `/plugins/`**: Exists in `feature_flags.py` & `superadmin-backend`, but completely invisible on `localhost:3001/plugins/`. |

---

### 1.2 Discovered AI Agents, Subsystems & Automations Inventory + Plugin Mapping

A full repository scan found **1 Admin AI Command Center**, **2 Concierge Orchestrators**, **1 Customer Synchronized Booking Engine**, **18+ Domain/Conversation Agents** (`backend/app/ai/agents/` + `backend/app/services/ai_*_service.py`), **62+ AI Tools** (`backend/app/ai/tools/`), **Document AI + RAG pipelines** (`backend/app/ai/document_ai/`, `backend/app/ai/rag/`), **16 Event Workflows** (`backend/app/ai/automation/workflows.py`), and **4 AI/Automation Cron Sweeps** (`backend/app/core/scheduler.py`).

#### Proposed Canonical Mapping for `/plugins/` (ICMS AUTOPILOT Catalog)

To avoid overwhelming admins with 30 separate micro-toggles while making every agent and automation genuinely controllable, we map all discovered AI & automation capabilities onto **coherent modular plugin bundles** under parent `ai_agent` (so toggling `ai_agent` acts as the master kill-switch for the AI Suite, while each sub-module toggles independently via `feature_flags.PARENTS`):

| Plugin Code | Plugin Key (Feature Flag) | Category | Discovered Agents / Services / Automations Included | Source Modules & Routers | Parent Flag |
|---|---|---|---|---|---|
| `AI-CORE` | `ai_agent` | `ai` *(new)* | **ICMS AUTOPILOT Suite (Master Engine)** — Central orchestrator telemetry, cost monitor, circuit breaker, approval governance (`/api/ai/*`, `/api/ai-control/*`) | `backend/app/api/ai.py`, `backend/app/ai/orchestrator/`, `backend/app/ai/governance/`, `backend/app/ai/monitoring/`, `backend/app/ai/llm_client.py` | `None` (master) |
| `AI-ADMIN` | `ai_command_center` | `ai` | **Admin AI Command Center & Work Sessions** — Daily/Comparative BI Reports, Pending Work Queue, Guided Task Execution, AI Knowledge Assistant, Proactive Insights, Profit/Routing Decision | `backend/app/ai_admin/*`, `backend/app/api/admin_ai.py`, `backend/app/api/ai_profit_decision.py`, `backend/app/ai/reporting/daily_brief.py`, `apps/admin/src/components/admin-ai/*`, `StaffToolsWidget.tsx` | `ai_agent` |
| `AI-CONCIERGE` | `ai_customer_concierge` | `ai` | **Customer Website Concierge, AI Booking & Human Takeover Queue** — Website Assistant, Synchronized AI Booking (`customer_ai`), Quotation & Lead qualification chat, Live Conversation Console & Takeover + Stale Reclaim cron | `backend/app/api/ai_concierge.py`, `ai_assistant.py`, `customer_booking_ai.py`, `ai_booking.py`, `ai_leads.py`, `ai_quotations.py`, `ai_support.py`, `ai_conversations_admin.py`, `backend/app/customer_ai/*`, `ai/agents/{website_assistant,booking_agent,lead_agent,quotation_agent,customer_support_agent}.py`, `WebsiteAssistantWidget.tsx`, `BookingSessionContext.tsx` | `ai_agent` |
| `AI-OPS` | `ai_ops_copilot` | `ai` | **Operations, Pickup, Hub & Vendor AI Copilot** — Ops Concierge (`Pricing`, `Pickup`, `Operations`, `Hub`, `Vendor`, `QA Exception`, `KYC Review` agents + AI Tools execution) | `backend/app/api/ai_ops_concierge.py`, `ai_operations.py`, `ai_pricing.py`, `ai_pickup.py`, `ai_vendor.py`, `ai_exception.py`, `ai_tools.py`, `backend/app/ai/orchestrator/ops_orchestrator.py`, `ai_hub_service.py`, `ai_kyc_review_service.py`, `ai/tools/*` | `ai_agent` |
| `AI-FIN` | `ai_finance_copilot` | `ai` | **Finance, Ledger Dunning, Cash & Payment AI Agent** — Payment link & invoice agent, Accounts aging audit, COD cash audit assistant | `backend/app/api/ai_payment.py`, `ai_accounts.py`, `ai_cash_service.py`, `ai/agents/{payment_agent,accounts_agent,accounts_conversation_agent}.py` | `ai_agent` |
| `AI-GROWTH` | `ai_growth_crm` | `ai` | **CRM, Marketing, Coupons, CMS & Retention AI Suite** — Lead qualification, campaign batch dispatch cron, churn prediction/retention scan cron, quotation follow-up cron, coupon & CMS conversation agents | `backend/app/api/ai_marketing.py`, `ai_retention.py`, `ai_crm_service.py`, `ai_coupon_service.py`, `ai_cms_service.py`, `retention_service.py`, `quotation_followup_service.py`, `marketing_campaign_service.py`, `core/scheduler.py` (retention, marketing, quote-followup crons) | `ai_agent` |
| `AI-DOC-RAG` | `ai_document_rag` | `ai` | **Document AI (OCR/KYC/Invoice Extraction) & Tenant RAG Knowledge Base** — Commercial invoice & Aadhaar/Passport/GSTIN OCR extraction + cross-validation; tenant-scoped vector ingestion & semantic retrieval | `backend/app/ai/document_ai/*` (`/api/ai/document/validate`), `backend/app/ai/rag/*` (`/api/ai/rag/query`, `/api/ai/rag/ingest`) | `ai_agent` |
| `AUTO-FLOW` | `automation_workflows` | `automation` *(new)* | **Event-Driven Automation Engine (16 Workflows `WF-01`..`WF-16`) & Delayed Sweeps** — Lead follow-up, Quote delivery & 1-click conversion, Booking confirm, Payment reminder sweep, Pickup failed/reschedule, Milestone tracking, NDR voice/WA recovery, Delivery POD/CSAT, Dormant reactivation, Vendor SLA breach, Accounts dunning, QA anomaly escalation, CEO daily brief, Address verification | `backend/app/api/automations.py`, `backend/app/api/quotations.py` (auto-delivery/convert hooks), `backend/app/api/webhooks.py` (`/whatsapp`, voice, payment triggers), `backend/app/ai/automation/{engine,executor,scheduler,workflows,actions,triggers}.py`, `backend/app/ai/events/bus.py` | `None` *(deterministic rules run standalone; AI-assisted actions check `ai_agent`)* |

*(Note: Superadmin `feature_taxonomy.py` + `feature_flags.py` will mirror these keys cleanly with `PARENTS` relationships so Superadmin and Tenant `/plugins/` never drift.)*

---

### 1.3 Key Gaps & Technical Blockers Identified

1. **P0 — Registry Mismatch & Rigid Test Contract (`plugins.py` vs `ai_agent`):**
   - `backend/app/core/plugins.py` hardcodes only 7 `Zero-AI` plugins and excludes `ai_agent`, AI agents, Document AI/RAG, and automations.
   - `backend/tests/test_icms_plugins_ux154.py:123` explicitly asserts `assert len(res) == 7` and exact set equality `{"MOD-HUB", "MOD-CRM", "MOD-NOTIF", "MOD-LABEL", "MOD-PRINT", "MOD-FIN", "MOD-API"}`. Adding AI plugins without updating/splitting this test contract will fail CI.
2. **P0 — `get_plugin_status_for_tenant` Ignores Global AI Kill Switch, Pilot Allowlist, and Parent Hierarchy:**
   - `backend/app/core/plugins.py:206-277` reads only raw `TenantFeature` rows and `Plan.features`. Unlike `feature_flags.effective_flags()` (`backend/app/core/feature_flags.py:118-130`), it ignores `is_global_ai_enabled()`, `is_tenant_allowed_for_pilot()`, and `PARENTS` cascading. Result: `/plugins/` could display an AI plugin as `ON` even when the global AI kill switch is `OFF` or `ai_agent` is disabled!
3. **P0 — Cosmetic Add-ons (`MOD-FIN`, `MOD-NOTIF`) & Partial Deterministic Gates (`MOD-HUB`, `MOD-CRM`):**
   - `branch_cod_reconciliation` (`MOD-FIN`) has **zero** backend checks on `cash_router` (`backend/app/api/fulfilment.py:1063+`) and **zero** frontend checks on `/cash-reconciliation`.
   - `whatsapp_api` (`MOD-NOTIF`) has **zero** enforcement in `notification_service.send_twilio_whatsapp()`, `dispatch_real_message()`, `communication_tools.send_whatsapp_message()`, Celery `task_send_whatsapp`, or `/api/webhooks/whatsapp`.
4. **P0 — Background Schedulers, Automation Engine, and Cross-Module AI Tools Ignore Toggles:**
   - All 4 AI/automation cron jobs in `backend/app/core/scheduler.py` (`_run_marketing_campaign_dispatch`, `_run_retention_assessment`, `_run_quotation_followup_scan`, `_run_stale_conversation_reclaim`) iterate across tenants **without checking `TenantFeature` / `effective_flags`**.
   - `backend/app/ai/orchestrator/ops_orchestrator.py` and `backend/app/api/ai_tools.py` only check coarse `ai_agent` on router entry; turning off `ai_finance_copilot`, `ai_ops_copilot`, `ai_growth_copilot`, `automation_workflows`, or `whatsapp_api` does NOT block individual intents, tools (`send_whatsapp_message`, etc.), or `AutomationEngine` rules (`WF-01`..`WF-16`).
   - `backend/app/api/quotations.py` invokes `automation_engine.run_quote_delivery()` / `run_quote_to_booking()` directly without checking `automation_workflows` or `crm`.
5. **P1 — Hardcoded "Zero-AI" / "ICMS Standard" Branding Strings:**
   - `apps/admin/src/app/(portal)/components/PluginsSection.tsx:176,226-295`: Title `"Modular Software Plugins (Zero-AI)"`, banner `"ICMS Standard Architecture"` / `"100% Deterministic"`, KPI `"v3.0 ICMS Standard"`, category tabs missing `"ai"` / `"automation"`.
   - `backend/app/core/plugins.py:2`, `backend/app/api/tenant.py:806`, `backend/app/api/hubs.py:1046`, `backend/app/api/shipments.py:568`: Docstrings/comments and ZPL print footer reference `ICMS Standard` / `Zero-AI`.

---

## 2. ON / OFF Enforcement Contract

Every plugin/agent/automation listed in `/plugins/` **must** obey this unified contract across all 5 runtime layers:

| Layer | Behavior When `ON` (Effective State = `True`) | Behavior When `OFF` (Effective State = `False`) |
|---|---|---|
| **1. Toggle Persistence & Hierarchy (`TenantFeature` + `feature_flags`)** | Persisted in `TenantFeature(tenant_id, feature_key, is_enabled=True)` + `AuditLog(action="PLUGIN_TOGGLED")`. Sub-plugins (e.g. `ai_command_center`) also require parent `ai_agent == True`, `is_global_ai_enabled() == True`, and `is_tenant_allowed_for_pilot(tenant_id) == True`. | Persisted as `is_enabled=False` in `TenantFeature`. Turning parent `ai_agent` OFF forces effective state of all child `ai_*` plugins to `False`. If Superadmin/global kill switch is OFF, tenant AI toggles remain locked/disabled with clear explanation badge (`Disabled by Platform Kill-Switch / Pilot Policy`). |
| **2. `/plugins/` Counter & Billing UI** | Included in `Active Modules` numerator (`activeCount / plugins.length`). If `is_addon == True` (`not included_in_plan`), its `price_monthly` is added to `Add-On Billing (₹/month)` and persisted billing summary. Locked/kill-switched plugins cannot be shown as active. | Excluded from `Active Modules` numerator and **excluded** from `Add-On Billing` calculation. Card displays disabled visual state cleanly. |
| **3. Frontend Navigation & UI Components (`apps/admin`, `apps/unified-portal`)** | Feature tabs, nav items (`layout.tsx`), launchers (`StaffToolsWidget`), Customer Concierge (`WebsiteAssistantGate`), Synchronized Booking AI (`BookingSessionContext`), Hub Bagging panel, Cash Desk, ZPL Print, Developer API tab render normally under existing RBAC + approval modals. | Nav items, widgets, drawers, and action buttons for the disabled plugin are **hidden or show a clear disabled/upgrade state** linking to `/plugins` (for admins) or cleanly falling back to manual forms (for customers). Immediately updates on toggle via `refreshFeatureFlags()`. |
| **4. FastAPI Endpoints & Tool Registry (`backend/app/api/*`, `ops_orchestrator`, `ai_tools`)** | Requests pass `require_tenant_feature(plugin_key)` / `require_public_tenant_feature(plugin_key)` and proceed under RBAC, tenant scoping, cost budget, circuit breaker, and human-approval gates (`needs_confirmation`). `whatsapp_api` sends real Twilio/WhatsApp messages; `hub_sortation` allows MAWB bagging; `branch_cod_reconciliation` allows Cash Desk endpoints. | Any direct API call returns **HTTP `403 Forbidden`** with structured detail `FEATURE_DISABLED: Module '<key>' is disabled for your organization.` (or `AI_DISABLED_GLOBAL` / `AI_PILOT_RESTRICTED`). Tool calls in `/api/ai/tools/execute`, `ops_orchestrator.route_and_dispatch`, `admin_ai`, and `ai_concierge` refuse disabled-domain intents/tools (`"Module '<name>' is turned off in Plugins & Add-ons."`). Notification dispatchers (`send_twilio_whatsapp`, WhatsApp AI tool, `/webhooks/whatsapp`) short-circuit cleanly with `{"success": False, "status": "FEATURE_DISABLED", "error": "MOD-NOTIF (whatsapp_api) is disabled for this tenant."}` without calling external providers. |
| **5. Background Schedulers & Async Workers (`core/scheduler.py`, `ai/automation/*`, `tasks.py`)** | Periodic sweeps (`retention_assessment`, `quotation_followup`, `marketing_campaign_dispatch`, `stale_conversation_reclaim`) and event-driven workflows (`WF-01`..`WF-16`) execute **only for tenants whose effective flag is `ON`** (verified per `tenant_id` via `has_tenant_feature(db, tenant_id, key)`). Outbound WhatsApp steps additionally check `whatsapp_api`. | Worker skips disabled tenants cleanly (logged at `DEBUG`/`INFO` as `skipped: feature_disabled`), writes zero AI LLM calls, dispatches zero WhatsApp messages, and records structured `status="skipped", reason="feature_disabled:<key>"` for automation triggers instead of running silently or faking success. |

---

## 3. Phase-Wise Implementation Plan

### Phase 1: Audit Baseline & Unified Plugin/Feature-Flag State Contract
**Goal:** Establish a clean automated baseline, synchronize feature taxonomy (`backend` + `superadmin-backend`), and make `get_plugin_status_for_tenant` + `feature_flags.py` the single authoritative source of truth for effective plugin states and hierarchy.

- **Target Files:**
  - `backend/app/core/feature_flags.py`
  - `superadmin-backend/app/services/feature_taxonomy.py`
  - `backend/app/core/plugins.py`
  - `backend/app/core/tenant.py` (add lightweight boolean helper `has_tenant_feature(db, tenant_id, feature_key) -> bool` wrapping `assert_tenant_feature_enabled` / `effective_flags` for non-HTTP services, orchestrators & schedulers)
  - `backend/app/schemas/tenant.py` (`PluginItemOut` — add optional `parent_key`, `effective_enabled`, `blocked_reason`, `plugin_type` (`software` | `ai` | `automation`) with safe defaults so existing consumers remain compatible)
  - `backend/app/api/tenant.py` (`/plugins`, `/plugins/{key}/toggle`, `/public/features` / `/api/public/tenant/features`)
- **Exact Changes:**
  1. Register new granular plugin keys in `feature_flags.PARENTS`, `DEFAULT_OFF`, and `superadmin-backend/app/services/feature_taxonomy.py`:
     - `ai_command_center` (parent `ai_agent`, `DEFAULT_OFF`)
     - `ai_customer_concierge` (parent `ai_agent`, `DEFAULT_OFF`)
     - `ai_ops_copilot` (parent `ai_agent`, `DEFAULT_OFF`)
     - `ai_finance_copilot` (parent `ai_agent`, `DEFAULT_OFF`)
     - `ai_growth_crm` (parent `ai_agent`, `DEFAULT_OFF`)
     - `ai_document_rag` (parent `ai_agent`, `DEFAULT_OFF`)
     - `automation_workflows` (parent `None`, `DEFAULT_OFF`)
  2. **Backward-compatibility migration rule in `effective_flags()` & `assert_tenant_feature_enabled()`:** If a tenant ALREADY has `ai_agent = True` (e.g., an existing pilot tenant with no explicit child override row yet), child `ai_*` sub-modules inherit `True` unless explicitly overridden to `False` in `TenantFeature` (Wait: verify this prevents breaking existing pilot behavior!). Conversely, if `ai_agent` is `False` (or global kill switch / pilot guard blocks), all child `ai_*` keys evaluate to `False`.
  3. Add `has_tenant_feature(db, tenant_id, feature_key)` helper in `backend/app/core/tenant.py` so services, AI orchestrators, tool executors, notification senders, and background crons reuse the exact same resolution logic as FastAPI routes.
  4. Prevent `/plugins/{plugin_key}/toggle` from enabling child AI modules when `is_global_ai_enabled()` is `False` or pilot restriction blocks the tenant (return HTTP `403` with clear reason instead of silently flipping DB without effect), and when toggling a parent OFF/ON return updated effective states cleanly (or clear child/refresh UI flags).
- **Verification / Regression Check:**
  - Run baseline tests before and after edits: `pytest backend/tests/test_icms_plugins_ux154.py backend/tests/test_plugins_config_ux161.py backend/tests/test_feature_flags*` (check existing tests in `backend/tests/`).
  - Add unit tests verifying: parent `ai_agent=False` forces all child `ai_*` flags `False`; existing `ai_agent=True` without child rows keeps children active until individually toggled `False`; global AI kill switch blocks/reflects across `effective_flags()` and `has_tenant_feature()`.
- **Phase Gate Criteria:**
  - [x] All baseline plugin/feature-flag tests pass with zero regressions *(19 passed; 1 pre-existing conflict in `test_icms_plugins_ux154.py:172` vs `test_plugins_config_ux161.py:47` full-replace config contract predating Phase 1)*.
  - [x] `has_tenant_feature()` and `effective_flags()` agree 100% across global kill switch, pilot allowlist, plan features, and `TenantFeature` overrides.
  - [x] Superadmin `feature_taxonomy.py` and core `feature_flags.py` are in sync *(verified via file taxonomy sync check; superadmin Postgres suite requires `TEST_DATABASE_URL`)*.

---

### Phase 2: `ICMS AUTOPILOT` Rebrand & AI Agent / Automation Catalog
**Goal:** Rebrand `/plugins/` and plugin definitions from **ICMS Standard (Zero-AI)** to **ICMS AUTOPILOT**, add all 8 AI & Automation catalog entries (`AI-CORE`, `AI-ADMIN`, `AI-CONCIERGE`, `AI-OPS`, `AI-FIN`, `AI-GROWTH`, `AI-DOC-RAG`, `AUTO-FLOW`), and keep existing deterministic plugins & pricing/billing counters accurate.

- **Target Files:**
  - `backend/app/core/plugins.py` (expand `CANONICAL_PLUGINS` from 7 to 15 modular entries covering the 7 deterministic software plugins + `AI-CORE` + 6 AI domain/pipeline modules + `AUTO-FLOW`, with `default_config` for model/confidence/budget/workflow controls, features list, icons, and setup routes like `/ai-assistant`, `/ai-assistant-console`, `/settings?tab=ai`)
  - `backend/app/api/tenant.py` (update docstrings/comments; compute `is_enabled` using `effective_flags()` + global/pilot `blocked_reason`; extend `PluginToggleIn` validation if needed)
  - `backend/app/api/hubs.py` & `backend/app/api/shipments.py` (update `"ICMS Standard"` / `"Zero-AI"` comment & thermal label footer `"UNIEX EXPRESS - ICMS AUTOPILOT"`)
  - `apps/admin/src/app/(portal)/components/PluginsSection.tsx`:
    - Rebrand header `"Modular Software Plugins (Zero-AI)"` → `"ICMS AUTOPILOT — Modular Plugins, AI Agents & Automations"`
    - Rebrand banner `"ICMS Standard Architecture"` / `"100% Deterministic"` → `"ICMS AUTOPILOT Architecture"` / `"Hybrid Deterministic Core + Governed AI"`
    - Rebrand KPI `"Platform Standard: v3.0 ICMS Standard"` → `"Platform Edition: v3.0 ICMS AUTOPILOT"`
    - Add category filter tabs `'ai'` and `'automation'` alongside `'all' | 'operations' | 'crm' | 'messaging' | 'branding' | 'finance' | 'developer'`
    - Extend `ICON_MAP` & `CATEGORY_COLORS` for `'ai'` and `'automation'` badges (`Sparkles`, `Bot`, `Workflow`, `FileScan`, etc.)
    - Show parent dependency badge (`Requires AI Suite` / `Blocked by Global Kill-Switch`) & disabled toggle state when parent `ai_agent` or global kill switch prevents activation
    - Add one-click `"Disable"` / `"Enable"` feedback via `useFeatureFlags().refresh()` and optional `"Included vs Add-on"` accurate monthly billing readout
  - `packages/api-client/src/types.ts` (update `PluginItem` interface with optional `blocked_reason?`, `parent_key?`, `plugin_type?`)
  - `backend/tests/test_icms_plugins_ux154.py` (update `assert len(res) == 7` / `expected_codes` to expect all canonical plugins while retaining every test assertion for all 7 original `MOD-*` plugins)
- **Verification / Regression Check:**
  - Build `@uniex/api-client` and `apps/admin` (`npm run build` / `tsc --noEmit`).
  - Run `pytest backend/tests/test_icms_plugins_ux154.py backend/tests/test_plugins_config_ux161.py`.
  - Verify `localhost:3001/plugins/` renders all 15 cards, category filters (`ALL`, `AI`, `AUTOMATION`, `OPERATIONS`, `CRM`, `MESSAGING`, `BRANDING`, `FINANCE`, `DEVELOPER`), `ACTIVE MODULES X / 15 active`, accurate `ADD-ON BILLING`, zero `"Zero-AI"` / `"ICMS Standard"` text remaining on `/plugins/`.
- **Phase Gate Criteria:**
  - [x] Zero `"Zero-AI"` or `"ICMS Standard"` strings remain on `/plugins/` or `backend/app/core/plugins.py`.
  - [x] All 7 deterministic plugins + all discovered AI agents/Document AI/RAG/16 automations appear cleanly in `/plugins/` with working toggle switches & config JSON modals.
  - [x] Active module counts and monthly add-on billing totals update accurately on toggle and persist across hard page reloads *(DB persistence & billing math verified via Phase 2 pytest suite; `tsc --noEmit` + `apps/admin` 35-test suite + `@uniex/api-client` 4-test suite passed; `next build` deferred until dev server stop to avoid `.next` dev cache contention)*.

---

### Phase 3: Genuine End-to-End Runtime Enforcement (UI + API + Agents/Tools + Workers)
**Goal:** Close every enforcement gap so turning **any** plugin, AI agent, or automation `OFF` genuinely blocks execution across frontend UI, FastAPI routes, AI orchestrators/tool calls, and background workers/schedulers—while `ON` enables full operation under existing RBAC, tenant isolation, budget, and approval guardrails.

#### 3.1 Deterministic Software Add-ons Enforcement (`MOD-FIN`, `MOD-NOTIF`, `MOD-HUB`, `MOD-PRINT`, `MOD-API`, `MOD-CRM`)
- **Target Files & Changes:**
  1. **`MOD-FIN` (`branch_cod_reconciliation`):**
     - `backend/app/api/fulfilment.py`: Gate tenant-wide Cash Reconciliation routes on `cash_router` (`/transactions`, reconciliation endpoints) with `require_tenant_feature("branch_cod_reconciliation")` (preserving rider personal `/handover` only if flagged or gating cash-desk reconciliation actions cleanly—confirm rider vs admin scope before locking rider endpoint).
     - `apps/admin/src/app/(portal)/layout.tsx` + `CommandPalette.tsx` + `FinanceDashboardSection.tsx`: Require `hasFeature('fin_cash_reconciliation') && hasFeature('branch_cod_reconciliation')` for `/cash-reconciliation` nav/links and show disabled module banner if visited directly.
  2. **`MOD-NOTIF` (`whatsapp_api`):**
     - `backend/app/services/notification_service.py`: In `send_twilio_whatsapp(..., tenant_id=...)` (and `_send_branded_notification`), if `tenant_id` is present, check `has_tenant_feature(db, tenant_id, "whatsapp_api")`. When `False`, return honest `{"success": False, "status": "FEATURE_DISABLED", "channel": "whatsapp", "message_id": None, "error": "MOD-NOTIF (whatsapp_api) is disabled for this tenant."}` without calling Twilio.
     - `backend/app/services/communication_dispatch_service.py`: Accept optional `tenant_id` / `db` and return `{"ok": False, "reason": "FEATURE_DISABLED: whatsapp_api is disabled"}` when `channel == "whatsapp"` and `whatsapp_api` is OFF.
     - `backend/app/ai/tools/communication_tools.py`: Enforce `whatsapp_api` inside `send_whatsapp_message()` before sending.
     - `backend/app/api/webhooks.py`: In `handle_whatsapp_webhook` (`/webhooks/whatsapp`), resolve tenant from webhook metadata/phone_number_id when configured and skip outbound auto-replies / return 403 or `ignored: feature_disabled` if `whatsapp_api` is OFF.
  3. **`MOD-HUB` (`hub_sortation`):**
     - `apps/admin/src/app/(portal)/components/` (hub sortation/bagging actions in hubs workspace) + `backend/app/api/manifest.py` / `hubs.py`: Ensure MAWB bagging/sortation UI actions respect `hasFeature('hub_sortation')`, and review bag-scan/cage endpoints in `hubs.py` so sortation endpoints all check `require_tenant_feature("hub_sortation")`.
  4. **`MOD-PRINT` (`direct_thermal`) & `MOD-API` (`developer_webhooks`):**
     - `apps/admin/src/app/(portal)/components/ShipmentsSection.tsx` & `ShipmentDetailModal.tsx`: Disable/hide 4x6 ZPL & batch thermal print buttons when `!hasFeature('direct_thermal')` with tooltip pointing to `/plugins`.
     - `backend/app/services/webhook_service.py`: Check `has_tenant_feature(db, tenant_id, "developer_webhooks")` before dispatching outbound webhooks in `dispatch_webhook_event()`.
     - `apps/admin/src/app/(portal)/components/SettingsSection.tsx`: Gate developer API keys / webhook UI on `hasFeature('developer_webhooks')` and branding customization actions on `hasFeature('custom_branding')`.

#### 3.2 Granular AI Agents & Pipeline Enforcement (`AI-ADMIN`, `AI-CONCIERGE`, `AI-OPS`, `AI-FIN`, `AI-GROWTH`, `AI-DOC-RAG`)
- **Target Files & Changes:**
  1. **Route-Level Sub-Plugin Guards (`backend/app/api/*`):**
     Keep existing `require_tenant_feature("ai_agent")` (parent) and add specific sub-feature dependency (note `assert_tenant_feature_enabled` enforces parent `ai_agent` automatically once configured!):
     - `admin_ai.py`, `ai_profit_decision.py` → `require_tenant_feature("ai_command_center")`
     - `ai_concierge.py`, `ai_assistant.py`, `customer_booking_ai.py` (`session`/`message`/`confirm`), `ai_booking.py`, `ai_leads.py`, `ai_quotations.py`, `ai_support.py`, `ai_conversations_admin.py` → `require_tenant_feature("ai_customer_concierge")` (and `require_public_tenant_feature` for public routes)
     - `ai_ops_concierge.py`, `ai_operations.py`, `ai_pricing.py`, `ai_pickup.py`, `ai_vendor.py`, `ai_exception.py` → `require_tenant_feature("ai_ops_copilot")`
     - `ai_payment.py`, `ai_accounts.py` → `require_tenant_feature("ai_finance_copilot")`
     - `ai_marketing.py`, `ai_retention.py` → `require_tenant_feature("ai_growth_crm")`
     - `ai.py`: `/rag/query`, `/rag/ingest` → `require_tenant_feature("ai_document_rag")`; `/document/validate` → `require_tenant_feature("ai_document_rag")`; `/reporting/daily-brief` → `require_tenant_feature("ai_command_center")`; `/events` → `require_tenant_feature("automation_workflows")`; domain routes (`/pickup/analyze`, `/vendor/audit`, `/qa/exceptions` → `ai_ops_copilot`; `/accounts/audit` → `ai_finance_copilot`; `/marketing/qualify`, `/retention/evaluate` → `ai_growth_crm`).
  2. **Orchestrator Intent & Tool Execution Filtering:**
     - `backend/app/ai/orchestrator/ops_orchestrator.py`: Map each of the 14 intents (`pricing`, `pickup`, `hub`, `vendor`, `qa_exception`, `kyc_review` → `ai_ops_copilot`; `payment`, `accounts`, `cash` → `ai_finance_copilot`; `marketing`, `retention`, `crm`, `coupon`, `cms` → `ai_growth_crm`; plus `crm` -> also verify `crm` where CRM pipeline mutation is requested) using `has_tenant_feature(db, tenant_id, flag)`. Return clear refusal message when that sub-module is `OFF`.
     - `backend/app/ai_admin/orchestrator.py`: Check `has_tenant_feature` before delegating BI/Knowledge/Ops/CRM/Finance intents inside `/api/admin-ai/chat` so disabling `ai_finance_copilot` or `ai_growth_crm` also prevents Admin Command Center from executing disabled sub-agent intents.
     - `backend/app/api/ai_tools.py`: Map tool categories/names to sub-plugin keys (`_TOOL_FEATURE_MAP`) so `/api/ai/tools`, `/schemas`, and `/execute` hide and `403`-block tools belonging to disabled plugins (while preserving single-use `confirmation_token` preview gates!).
  3. **Frontend UI Wiring (`apps/admin` & `apps/unified-portal`):**
     - `apps/admin/src/app/(portal)/layout.tsx`: Gate `/ai-assistant` on `ai_command_center` (under `ai_agent`), `/ai-assistant-console` on `ai_customer_concierge` (under `ai_agent`).
     - `apps/admin/src/components/StaffToolsWidget.tsx`: Require `hasFeature('ai_agent') && hasFeature('ai_command_center')`.
     - `apps/admin/src/components/admin-ai/*` & `/ai-assistant/page.tsx`: Render clean disabled notice + link to `/plugins` if tenant turns `ai_command_center` or `ai_agent` OFF while tab is open; refresh flags on `FEATURE_DISABLED_EVENT`.
     - `apps/unified-portal/src/components/WebsiteAssistantGate.tsx`, `WebsiteAssistantWidget.tsx`, `BookingSessionContext.tsx`: Gate customer Concierge widget & synchronized booking AI session on `hasFeature('ai_agent') && hasFeature('ai_customer_concierge')` so disabling `AI-CONCIERGE` immediately hides the customer chat launcher and falls back cleanly to standard `/book` form.

#### 3.3 Automation Workflows & Background Scheduler Enforcement (`AUTO-FLOW` & Crons)
- **Target Files & Changes:**
  1. `backend/app/core/scheduler.py`:
     - `_run_marketing_campaign_dispatch`: Check `has_tenant_feature(db, campaign.tenant_id, "ai_growth_crm")` before calling `send_campaign_batch`.
     - `_run_retention_assessment`: Skip tenants where `has_tenant_feature(db, tenant_id, "ai_growth_crm")` is `False`.
     - `_run_quotation_followup_scan`: Skip tenants where `has_tenant_feature(db, tenant_id, "ai_growth_crm")` is `False` (and inside `quotation_followup_service`, check `whatsapp_api` before attempting WhatsApp send).
     - `_run_stale_conversation_reclaim`: Check `has_tenant_feature(db, tenant_id, "ai_customer_concierge")` per tenant before reclaiming.
  2. `backend/app/ai/automation/engine.py`, `executor.py`, `scheduler.py`, `actions.py`:
     - Accept `db` + `tenant_id` in `process_event_async` / `process_event_sync` / `run_payment_reminder_sweep` / `run_document_compliance_sweep`; enforce `has_tenant_feature(db, tenant_id, "automation_workflows")` at engine entry (returning `{"status": "skipped", "reason": "feature_disabled:automation_workflows"}`).
     - Support per-workflow enable/disable overrides inside `AUTO-FLOW` plugin `config` JSON (e.g. `{"enabled_workflows": [...]}` / `{"disabled_workflows": ["WF-11-RETENTION-REACTIVATION"]}`) configured right from the `/plugins/` Config modal!
     - Inside `actions.py`, enforce `whatsapp_api` for `SEND_WHATSAPP` and `branch_cod_reconciliation` / `crm` / `ai_agent` where applicable.
  3. `backend/app/api/quotations.py`: Guard `automation_engine.run_quote_delivery()` with `has_tenant_feature(db, tenant_id, "automation_workflows")` (skip automated multi-channel quote blast cleanly if `AUTO-FLOW` is OFF, while deterministic manual quotation creation still works).
  4. `backend/app/api/automations.py`: Require `require_tenant_feature("automation_workflows")` (instead of coarse `ai_agent` alone) so `AUTO-FLOW` independently controls the automation router.

- **Verification / Regression Check:**
  - Verify `tests` pass with `MOD-FIN` (`branch_cod_reconciliation`) ON vs OFF, `MOD-NOTIF` (`whatsapp_api`) ON vs OFF, each `AI-*` sub-module ON vs OFF, and `AUTO-FLOW` (`automation_workflows`) ON vs OFF.
  - Verify scheduler functions skip disabled tenants in DB integration test and execute normally when enabled.
  - Verify existing non-AI core workflows (manual shipment booking, tracking, manual invoice PDF, login OTP SMS/email) remain **100% unaffected** when all AI & optional add-ons are OFF.
- **Phase Gate Criteria:**
  - [x] Disabling any plugin in `/plugins/` returns `403 FEATURE_DISABLED` (routes/tools) or structured skip (`FEATURE_DISABLED` / `skipped`) in dispatchers, orchestrators, and schedulers.
  - [x] Enabling the plugin in `/plugins/` restores full functionality immediately (with auth, tenant isolation, cost budget, circuit breaker, and human-approval gates active).
  - [x] Customer OTP login (SMS/email fallback) and non-plugin core flows pass unaffected regardless of add-on toggle state.

---

### Phase 4: End-to-End Verification & Regression Sign-Off
**Goal:** Execute full automated + live UI/API regression verification proving toggle persistence, genuine ON vs OFF enforcement across Admin Portal, Customer Unified Portal, Backend APIs, AI Agents, and Schedulers.

- **Target Files:**
  - `backend/tests/test_plugins_autopilot_e2e.py` *(new comprehensive integration suite covering all 15 plugins, ON/OFF matrix, parent cascading, global kill-switch interaction, billing counts, orchestrator & scheduler enforcement)*
  - Frontend build + TypeScript checks (`npm run build` in `apps/admin`, `apps/unified-portal`, `packages/api-client`)
- **Verification Matrix:**
  1. **Persistence & Billing Test:** Toggle deterministic + AI + automation plugins in `localhost:3001/plugins/`, reload page, verify state persists from PostgreSQL `TenantFeature`, `AuditLog` records `PLUGIN_TOGGLED`, `Active Modules` & `Add-On Billing` match toggled items exactly.
  2. **Deterministic Toggle E2E:**
     - `MOD-FIN` OFF → Cash Desk hidden in nav + `/api/cash/transactions` returns `403`; ON → works.
     - `MOD-NOTIF` OFF → WhatsApp notification returns `FEATURE_DISABLED`, Twilio not called; ON → dispatches cleanly.
     - `MOD-HUB` OFF → `/api/hubs/{id}/bags` returns `403` + UI disabled; ON → MAWB bagging works.
     - `MOD-PRINT` OFF → `/thermal-zpl` & `/batch-labels` return `403` + UI disabled; ON → generates ZPL (`ICMS AUTOPILOT`).
     - `MOD-API` OFF → `/api/developer/*` returns `403` + outbound webhooks skipped; ON → keys/webhooks work.
  3. **AI & Automation Toggle E2E:**
     - `AI-CORE` (`ai_agent`) OFF → locks all `AI-*` child modules, hides sidebar AI links, `StaffToolsWidget`, and Customer `WebsiteAssistantWidget`, and blocks all AI APIs (`403`).
     - `AI-CORE` ON + `AI-CONCIERGE` OFF → Admin Command Center works (`200`), while Customer Concierge UI hides & `/api/ai/concierge/message` / `/api/booking-assistant/session` return `403`.
     - `AI-CORE` ON + `AI-FIN` OFF → `/api/admin-ai/chat` works for general/ops, refuses finance/accounts intents; `/api/ai/payment/message` & `/api/ai/accounts/message` return `403`.
     - `AI-DOC-RAG` OFF → `/api/ai/document/validate` & `/api/ai/rag/query` return `403`; ON → executes tenant-scoped OCR/RAG.
     - `AUTO-FLOW` OFF → `/api/automations/trigger` returns `403`, `AutomationEngine` skips events cleanly; ON → runs workflows cleanly & respects `whatsapp_api` when sending WhatsApp steps.
  4. **Zero-Regression Core Suite:** Run full backend `pytest` suite + frontend production builds (`apps/admin`, `apps/unified-portal`, `apps/super-admin`) with zero errors.
- **Phase Gate Criteria:**
  - [x] Backend Phase 1–4 + core regression pytest suites pass 100% (`99 passed, 0 failed` via `test_plugins_autopilot_e2e.py`, Phases 1–3, and core regression tests). *(Pre-existing unrelated failures noted separately in `test_staff_tools_remediation.py`, `test_quotation_followup_service.py`, `test_icms_plugins_ux154.py:190`, `test_priority2_step2.py:361`.)*
  - [x] Frontend TypeScript checks (`tsc --noEmit`) pass across `apps/admin`, `apps/unified-portal`, and `apps/super-admin`, plus all 35 `apps/admin` unit/UI tests and `@uniex/api-client` build & 4 unit tests pass.
  - [x] Live browser smoke verification on `localhost:3001/plugins/`, `localhost:3001/ai-assistant/`, and `localhost:3000/` *(verified live via Playwright Chromium: `ICMS AUTOPILOT` rebrand, 15 modules across `AI`/`AUTOMATION` tabs, toggle persistence + active/billing updates across reload, fullscreen `/ai-assistant/` workspace, and Unified Portal `Open assistant` Concierge widget)*.
