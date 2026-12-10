# ICMS-AUTOPILOT — Customer Booking Chatbot (`/book/` + AI Concierge) Implementation Plan

**Scope:** Unified Customer Portal (`/book/` in `apps/unified-portal/src/app/book/page.tsx`) and Customer Booking AI Engine (`backend/app/customer_ai/*`, `backend/app/api/customer_booking_ai.py`, `WebsiteAssistantWidget.tsx`, `BookingSessionContext.tsx`).  
**Constraint:** Planning deliverable only — no production code modified yet. Executed strictly phase-by-phase with verification gates.

---

## 1. Current State Audit & Gaps

### 1.1 Route & Portal Distinction
- **Customer `/book/` route:** `apps/unified-portal/src/app/book/page.tsx` (`http://localhost:3000/book/`). Uses `BookingSessionContext.tsx` and `WebsiteAssistantWidget.tsx`.
- **Admin `/booking/` route (out of scope for customer chatbot):** `apps/admin/src/app/(portal)/booking/page.tsx` (`http://localhost:3001/booking/`). Remains untouched except regression parity.

### 1.2 Exact Inventory of `/book/` Fields & Existing Validators
The `/book/` wizard currently organizes UI into 3 pages (`step === 1` Specs/Sender/Receiver, `step === 2` Review Summary, `step === 3` Customs KYC & Checkout). Within `step === 1`, the existing state and validators (`apps/unified-portal/src/app/book/page.tsx`, `apps/unified-portal/src/lib/pincode.ts`, `apps/unified-portal/src/lib/postalStatus.ts`, `apps/unified-portal/src/lib/validation.ts`) are:

| Logical Section | `/book/` State Key | UI Constraint / Expected Rule | Existing Frontend Validator | Existing Backend `customer_ai/validation.py` Coverage |
|---|---|---|---|---|
| **Step 1: Sender (India Origin)** | `sender.full_name` | Mandatory (`!senderAddressPending`), 2–60 chars, letters/spaces/`.` (`/^[a-zA-Z\s.]{2,60}$/`) | Inline onBlur + submit (`book/page.tsx:1716-1720, 1909-1913`) | Weak: only `len >= 2` (`validation.py:355`) |
| | `sender.phone` | 10-digit Indian mobile starting `6-9` (`+91`/`0` stripped via `cleanIndianMobile`) | `validateIndianPhone` (`pincode.ts:477`) | `validate_phone_number(..., country="India")` (`validation.py:172`) |
| | `sender.email` | Valid email (`name@example.com`). Optional on form (`validateEmail(email, false)`), requested sequentially in Step 1 chat | `validateEmail` (`pincode.ts:493`) | Regex check only (`validation.py:361`), **omitted** from `compute_missing_fields` |
| | `sender.pincode` | 6-digit Indian PIN (`/^[1-9]\d{5}$/`) + `lookupIndianPincode` auto-resolving city/state | Inline regex + `lookupIndianPincode` (`book/page.tsx:1925`) | `validate_country_postal` -> `verify_postal_code` (`^\d{6}$`) |
| | `sender.address1` | Mandatory street/house line, min 5 chars | Inline (`book/page.tsx:1736, 1929`) | **No min-length/format check** (`validation.py:344-367`) |
| | `sender.address2` | Optional landmark / apartment / saved address | Optional | **Not modeled** in `compute_missing_fields` or `_FIELD_QUESTIONS` |
| | `sender.city` | Mandatory Indian city (letters/spaces/`.-`, rejects `INVALID_CITY_WORDS` like `"test"`, `"na"`, `"city"`) | `validateIndianCity` (`pincode.ts:417`) | **No validator check** in `validate_sender_section` |
| | `sender.state` | Canonical Indian State/UT (`INDIAN_STATES` + `STATE_ALIASES`) | `validateIndianState` (`pincode.ts:461`) | **No validator check** and **omitted** from `compute_missing_fields` |
| | `sender.pickup_date` / `pickup_slot` | Default tomorrow + `TIME_SLOTS[0]` (`9 AM – 12 PM`) | Required pickup date (`book/page.tsx:1948`) | Prefilled in `get_or_create_booking_session` (`orchestrator.py:315-316`) |
| **Step 2: Receiver & Destination** | `receiver.full_name` | Mandatory (`!receiverAddressPending`), 2–60 chars, `/^[a-zA-Z\s.-]{2,60}$/` | Inline (`book/page.tsx:1754-1757, 1957-1961`) | Weak: only `len >= 2` (`validation.py:383`) |
| | `receiver.phone` | International format `/^\+?[\d\s\-]{7,20}$/` + min 5 local digits after `COUNTRY_DIAL_CODE[destinationCountry]` | Inline dial-code check (`book/page.tsx:1760-1772, 1964-1975`) | Generic 7–15 digits (`validation.py:177`); **does not validate destination dial code** |
| | `receiver.email` | Valid email if provided (`validateEmail`) | `validateEmail` (`pincode.ts:493`) | Regex check (`validation.py:389`), **omitted** from `compute_missing_fields` |
| | `receiver.address` | Delivery street address, min 5 chars | Inline (`book/page.tsx:1782, 1984`) | **No min-length/garbage check** in `validate_receiver_section` |
| | `receiver.city` | Min 2 chars, `/^[a-zA-Z\s.'-]{2,60}$/` | Inline (`book/page.tsx:1787-1791, 1988-1992`) | **No regex/invalid-word check** |
| | `receiver.state` | State / Province / Region, min 2 chars | Inline (`book/page.tsx:1794-1796, 1994-1996`) | **No min-length/format check** |
| | `destinationCountry` | Allowed `BOOKING_COUNTRIES`; blocks domestic (`isDomesticDestination` rejects India) | `isDomesticDestination` (`book/page.tsx:1861`) | `normalize_country_pair` + `validate_shipping_lane` (`validation.py:238-266`) |
| | `destinationPostal` / `receiver.postal_code` | Country-specific format (`US` 5/5+4 ZIP != `00000`, `UK` postcode, `CA` FSA/LDU, etc.) + `lookupGlobalPostalCode` | `validatePostalCode` + `getPostalInputStatus` (`pincode.ts:508`) | `validate_country_postal` + `verify_postal_code` (`postal_verification_service.py`) |
| **Step 3: Package & Carrier** | `shipmentType` / `category` | Active category from `/api/package-categories?active_only=true`; distinguishes `Documents` (`Document & Parcels`) vs `Goods/Parcel` | Required valid active category (`book/page.tsx:1854`) | `resolve_category` (`validation.py:148-169`) |
| | `packageItems` / `itemDescription` | Required for non-document parcels (`len >= 3`); prohibited screening; `declaredValue` (`1..25000` INR) | Inline (`book/page.tsx:1868-1878`) | `validate_package_section` screens prohibited keywords + weight/dims (`validation.py:280-335`) |
| | `actualWeight` / `weightPending` | Single carton `0.1–30 kg` (multi-box `0.1–100 kg`) OR `weightPending=true` (1 kg advance estimate) | Inline (`book/page.tsx:1879-1901`) | `MIN_WEIGHT_KG=0.05..MAX_WEIGHT_KG=500.0`; **no `weight_pending` flag** |
| | `lengthCm`, `widthCm`, `heightCm` | Optional L × W × H cm (volumetric check) on `/book/`; required only for non-doc parcels in current chat! | Optional (`book/page.tsx:1099`) | Mandatory in `compute_missing_fields` for non-docs (`validation.py:410-413`) |
| | `selectedCourier` / `selectedService` | Chosen shipping rate/service from live `/api/quotes/calculate` options | Required before review (`book/page.tsx:1902`) | Computed & auto-recommended via `compute_live_quote_and_recommendation` (`orchestrator.py:455`) |

---

### 1.3 How the Customer Chatbot Currently Connects to `/book/`
1. **Widget Routing (`apps/unified-portal/src/components/WebsiteAssistantWidget.tsx:310-460`):**
   - Renders gated behind `!flagsLoading && hasFeature('ai_agent') && conciergeEnabled` (`line 464`), docked at `bottom-20 right-4 sm:bottom-6 sm:right-24` (non-overlapping with `WhatsAppButton`).
   - When `pathname?.startsWith('/book')` OR the message matches `LOGISTICS_BOOKING_RE` OR an active booking session exists, `sendMessage()` routes to `bookingSessionCtx.sendBookingMessage()` -> `POST /api/booking-assistant/session/{session_id}/message` (`backend/app/api/customer_booking_ai.py:137-164`).
2. **Backend Orchestrator (`backend/app/customer_ai/orchestrator.py`):**
   - Persists draft state in PostgreSQL `CustomerBookingSession` (`package_data`, `sender_data`, `receiver_data`, `customs_data`, `quote_data`, `payment_data`, `validation_errors`).
   - Runs `classify_customer_turn` -> `extract_fields_with_llm_fallback` -> merges dicts -> `_revalidate_and_reprice` -> `serialize_booking_session` -> returns `BookingMessageTurnOut`.
3. **Session Context (`apps/unified-portal/src/contexts/BookingSessionContext.tsx`):**
   - Holds `session` (`CustomerBookingSessionOut`), `lastUpdatedFrom` (`'ai' | 'form' | 'init'`), `patchFromForm`, `sendBookingMessage`, `confirmAndCheckout`.

---

### 1.4 Critical Gaps Found During Code Inspection
1. **Invalid User Answers Are Written Into Session DB Before Rejection (`orchestrator.py:811-846`):**
   - In `handle_booking_message` step 5, `session.package_data`, `session.sender_data`, `session.receiver_data`, and `session.customs_data` are **mutated in-place at lines 811–815** BEFORE `_revalidate_and_reprice` runs validation at line 818.
   - When `errs` is returned at lines 838–846, invalid values (bad phones, invalid PINs, bogus cities, short addresses) are **never rolled back or stripped** from `session.*_data`. On the next turn, `compute_missing_fields` checks truthiness (`if not sender.get(f)`), so invalid values stay stored and pollute state.
2. **Zero Spelling Autocorrection & Unsafe Blind Fallback Assignment (`extractor.py:466-488`):**
   - There is **no spellchecker or fuzzy normalizer** anywhere in `customer_ai/`.
   - When deterministic regexes match nothing and the input has `<= 16 words`, `extract_fields_with_llm_fallback` (`extractor.py:467-488`) **blindly assigns raw `clean` text** directly to `full_name`, `address_line1`, `address`, `city`, `state`, `item_description`, or `postal_code` without checking garbage inputs (`"asdf123"`, `"idk"`, `"na"`, `"xxx"`), numbers inside names/cities, or typos (`"Banglore"`, `"Maharastra"`, `"documnts"`).
3. **Wrong Conversational Sequence (`validation.py:398-427`, `orchestrator.py:54-77, 113-139`):**
   - `compute_missing_fields` currently demands `package.*` FIRST (including `origin_country`, `declared_value`, and `length`/`width`/`height`), then `sender.*` (missing `sender.email`, `sender.state`), then `receiver.*` (missing `receiver.email`), then `customs.shipment_purpose`.
   - This contradicts the required `/book/` guided sequence: **Step 1 Sender (India)** -> **Step 2 Receiver & Delivery Destination** -> **Step 3 Package & Carrier**.
   - `_FIELD_QUESTIONS["package.origin_country"]` also asks which country pickup is from instead of defaulting/locking `India` for UniEx origin pickup unless configured otherwise.
4. **Incomplete `/book/` Sync (`apps/unified-portal/src/app/book/page.tsx:969-995`):**
   - **AI -> Form (`book/page.tsx:970-995`):** The `useEffect` listening on `bookingSessionCtx?.lastUpdatedFrom === 'ai'` ONLY sets `destinationCountry`, `actualWeight`, `lengthCm`, `widthCm`, and `heightCm`. It completely ignores `sender.*`, `receiver.*`, `destinationPostal`, `category`/`shipmentType`, `packageItems`, `weightPending`, and `selectedCourier`/`selectedService`.
   - **Form -> AI:** `bookingSessionCtx.patchFromForm` is **never called** anywhere in `apps/unified-portal/src/app/book/page.tsx`, so typing in `/book/` never updates the chatbot's `missing_fields` or `current_step`.
5. **Frontend / Backend Validator Parity Gaps:**
   - Backend `validate_sender_section` / `validate_receiver_section` do not enforce `/book/` parity rules (`INVALID_CITY_WORDS`, Indian state canonicalization, name regexes, min 5-char street address, destination `COUNTRY_DIAL_CODE` local-digit checks, email format prompt clarity).
6. **Production Guardrails (`fulfillment_sync.py:369-535`, `customer_booking_ai.py`):**
   - `pending_confirmation_hash` is computed on quote changes (`orchestrator.py:493`) but **not verified** in `confirm_and_initiate_fulfillment`, meaning a stale approval text could theoretically confirm mutated slot data if not hash-pinned.
   - `WebsiteAssistantWidget` allows anonymous calls on `/api/booking-assistant/*` using slowapi IP limits without per-tenant `tenant_rate_limit` / LLM circuit-breaker accounting or `redis_state` session locking for concurrent form + chat edits.
   - On `/book/`, address verification (`POST /api/address/validate`) runs on form Next, while chat has no street/PIN verification feedback.

---

## 2. Slot Sequence, Autocorrection & Validation Contract

### 2.1 Ordered Conversational Slot Sequence (Steps 1 → 2 → 3)
Unless the customer explicitly supplies later fields proactively (multi-slot utterances are accepted and validated immediately), the bot guides sequentially through missing slots in this exact order:

| Phase / Step | Ordered Slot Key | Required? | Input Type & Normalization | Validation & Constraints |
|---|---|---|---|---|
| **Step 1: Sender & Pickup (India)** | `sender.full_name` | Yes | Free text (Title-cased, collapsed spaces) | 2–60 chars, `/^[A-Za-z][A-Za-z\s.]{1,59}$/`, rejects filler words (`"test"`, `"na"`, `"none"`, `"me"`) |
| | `sender.phone` | Yes | Digits / `+91` | Strict 10-digit Indian mobile starting `6-9` (`validate_phone_number(..., country="India")`) |
| | `sender.email` | Yes (chat Step 1) | Lowercase trimmed | RFC-like regex `/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/`; typo-domain hint only (no silent rewrite) |
| | `sender.pincode` | Yes | 6-digit numeric | `/^[1-9]\d{5}$/` + India PIN lookup (`city`/`state` auto-suggested if missing or cross-checked) |
| | `sender.address_line1` | Yes | Free text street/house | Min 5 chars, rejects pure symbols/placeholder tokens (`"na"`, `"asdf"`, `"test"`) |
| | `sender.address_line2` | Optional | Free text landmark/apt OR skip (`"skip"`, `"none"`) | Stored if supplied; `"skip"` marks `address_line2_skipped=True` so bot never re-asks |
| | `sender.city` | Auto/Confirm | Indian city | Auto-filled from valid PIN or validated against `INVALID_CITY_WORDS` + city regex; autocorrects known cities |
| | `sender.state` | Auto/Confirm | Indian State/UT | Auto-filled from PIN or matched/autocorrected against `INDIAN_STATES` + `STATE_ALIASES` |
| **Step 2: Receiver & Destination** | `package.destination_country` | Yes | Country name/alias | Must normalize to allowed `BOOKING_COUNTRIES`; **strictly reject India / domestic** |
| | `receiver.full_name` | Yes | Free text (Title-cased) | 2–60 chars, `/^[A-Za-z][A-Za-z\s.-]{1,59}$/` |
| | `receiver.phone` | Yes | E.164 / `+dial local` | Must match `COUNTRY_DIAL_CODE[destination_country]` + min 5 local digits (`7–15` total) |
| | `receiver.email` | Optional / Recommended | Lowercase trimmed | Optional (`"skip"` accepted); if supplied, must pass strict email regex |
| | `receiver.address` | Yes | Free text street | Min 5 chars, non-placeholder street text |
| | `receiver.city` | Yes | Free text city | `/^[A-Za-z][A-Za-z\s.'-]{1,59}$/`, non-placeholder |
| | `receiver.state` | Yes | State / Province / Region | Min 2 chars, letters/spaces/hyphens (autocorrects common US/CA/AU/UK/global region names) |
| | `receiver.postal_code` | Yes | Uppercase alphanumeric | Strict country rule via `POSTAL_FORMAT_RULES` / `verify_postal_code` + cross-country India-PIN guard; syncs `package.destination_pincode` |
| **Step 3: Package & Carrier** | `package.shipment_type` | Yes | `Goods/Parcel` vs `Documents` | Maps `Documents` -> `Document & Parcels` (`declared_value=0` permitted); `Goods/Parcel` -> active parcel category |
| | `package.item_description` | Yes (parcels; optional label for docs) | Free text items | Min 3 chars; autocorrects item typos; screens prohibited/restricted items immediately |
| | `package.actual_weight` / `weight_pending` | Yes | Positive float OR `"don't know weight"` (`weight_pending=True`) | `0.1–30 kg` (single) / `0.1–100 kg` (multi-box), OR `weight_pending=True` -> 1.0 kg conservative advance estimate |
| | `package.dimensions` (`L x W x H`) | Optional | `L x W x H` cm OR `"skip"` | Valid positive numbers `<= 300 cm` when supplied; never blocks quote if skipped |
| | `package.category` & `declared_value` | Auto/Parcel-req | Canonical category + INR `1..25000` | Needed before parcel final review; `declared_value` auto-skipped for `Documents` |
| | `quote.selected_courier` | Yes before review | Carrier + service from live quote | Triggers `compute_live_quote_and_recommendation` once destination + weight (`weight_pending` or kg) exist; presents UniEx Preferred + options |

*(Note: Origin defaults to `"India"` (`"IN"`) and `senderAddressPending` / `receiverAddressPending` remain explicit opt-ins rather than bypassing Step 1/Step 2 in normal chat.)*

---

### 2.2 Spelling Autocorrection Contract (Safe vs. Strict Fields)
Autocorrection runs in a dedicated deterministic normalizer BEFORE section validation and attaches structured metadata `{ field, original, corrected, mode: "auto_applied" | "suggestion_only", note }` onto the turn response.

1. **Fields Eligible for Transparent Auto-Correction (`auto_applied`):**
   - **Indian States (`sender.state`):** Case/hyphen folding + `STATE_ALIASES` + bounded Levenshtein (`<= 2` edits, e.g., `"Maharastra"` -> `"Maharashtra"`, `"Tamilnadu"` -> `"Tamil Nadu"`, `"Karnatka"` -> `"Karnataka"`).
   - **Destination Countries (`package.destination_country`):** Existing `COUNTRY_ALIASES` + bounded fuzzy match against `BOOKING_COUNTRIES` (`"Untied States"` -> `"United States"`, `"Australa"` -> `"Australia"`, `"Singpore"` -> `"Singapore"`). Reject ambiguous matches (`ratio < 0.84`).
   - **Indian & Global Major Cities (`sender.city`, `receiver.city`):** Canonical city dictionary (`"Banglore"` / `"Bangaluru"` -> `"Bengaluru"`, `"Hydrabad"` -> `"Hyderabad"`, `"Chenai"` -> `"Chennai"`, `"New Yorck"` -> `"New York"`, `"Londan"` -> `"London"`), cross-checked against resolved PIN/ZIP city when available!
   - **Street Suffixes & Common Address Words (`sender.address_line1`, `receiver.address`):** Only safe token-level typos (`"streat"` -> `"Street"`, `"appartment"` -> `"Apartment"`, `"builing"` -> `"Building"`, `"avenu"` -> `"Avenue"`, `"raod"` -> `"Road"`); never alter house/flat numbers, unit letters, or unknown proper nouns.
   - **Package Item Descriptions & Categories (`package.item_description`, `package.category`, `shipment_type`):** Common logistics vocabulary + category synonym fuzzy match (`"documnts"` -> `"documents"`, `"clths"` -> `"clothes"`, `"medcine"` -> `"medicine"`, `"eletronics"` -> `"electronics"`). Never autocorrect in a way that masks prohibited keywords (prohibited check runs on **both** raw and corrected text!).
   - **Sender / Receiver Names:** Normalize whitespace and Title Case (`"  arun   kumar  "` -> `"Arun Kumar"`) without inventing characters.
2. **Fields Strictly Never Auto-Corrected (Reject or Suggest Only):**
   - **Phone numbers (`sender.phone`, `receiver.phone`), PIN codes (`sender.pincode`), Postal/ZIP codes (`receiver.postal_code`), numeric weights/dimensions/values, and coupon codes:** Never guess or alter digits/characters. Format whitespace/casing only (e.g. UK postcode uppercase `'sw1a2aa'` -> `'SW1A 2AA'` if format-valid, never changing alphanumeric identity).
   - **Emails (`sender.email`, `receiver.email`):** Never auto-mutate an email address. If domain matches a common typo (`gmial.com`, `yaho.com`, `outlok.com`), **reject** the invalid email and surface a hint: `"Did you mean name@gmail.com?"`.
3. **Transparency Requirement:**
   - Every auto-correction applied on a turn is explicitly echoed in the assistant's reply (e.g., `Corrected: "Banglore" → "Bengaluru" (let me know if you meant a different city)`) AND returned in `BookingMessageTurnOut.autocorrections` so the frontend displays subtle correction chips and never silently surprises the user.

---

### 2.3 Invalid / Wrong Answer Rejection & Reprompt Contract
Whenever user input fails field validation or looks like conversational noise/contradiction:
1. **Atomic Pre-Commit Validation (No Dirty State):**
   - Apply extracted candidate fields into **temporary working dicts** (`cand_pkg`, `cand_snd`, `cand_rcv`, `cand_cst`) — NEVER directly onto `session.*_data`.
   - Validate each touched field individually. Only fields that pass validation are merged onto `session.*_data` and persisted.
   - Rejected fields are **discarded from persistence**, keeping previously valid fields (and already-filled `/book/` form inputs) 100% intact.
2. **Structured Error Response:**
   - `BookingMessageTurnOut` returns `action_type="validation_error"` (or keeps `"collect"` with populated `rejected_fields: List[RejectedFieldOut]` containing `{ field, label, submitted_value, reason, expected_format, example }`).
   - Reply explicitly:
     - Names each rejected field + what the user entered,
     - Explains **why** it is invalid (e.g., `"987654321" has 9 digits; Indian mobile numbers require 10 digits starting with 6–9`),
     - States **exact expected format & example** (e.g., `+91 9876543210` or `+1 415 555 0199`, US ZIP `90210`),
     - **Re-prompts the current missing/rejected field** without advancing to the next step.
3. **Contradiction & Multi-Slot Partial Acceptance:**
   - If the user provides 3 fields in one message (`"Name Priya Nair, phone 12345, email priya@gmail.com"`), `sender.full_name` and `sender.email` are accepted and synced to `/book/`, while `sender.phone` (`"12345"`) is rejected and re-asked immediately.
   - If destination PIN/ZIP resolves to a different city/state (`10001` vs `"Los Angeles"`), flag the mismatch cleanly and ask the user to confirm or re-enter.

---

## 3. Phase-Wise Implementation Plan

### Phase 1: Slot Schema, Field Validators & Autocorrection Engine — `[COMPLETED]`
**Goal:** Establish a single authoritative backend slot order, align backend validators with `/book/` frontend rules, and implement transparent deterministic autocorrection without altering existing non-AI shipment endpoints.

- **Target Files:**
  - [x] Create `backend/app/customer_ai/autocorrect.py` (deterministic spelling/fuzzy normalizer for cities, `INDIAN_STATES`, countries, common street suffixes, item descriptions, and email domain hints; returns structured correction records).
  - [x] Modify `backend/app/customer_ai/validation.py`:
    - [x] Align `compute_missing_fields` order to **Step 1 Sender (India)** -> **Step 2 Receiver & Destination** -> **Step 3 Package & Carrier**.
    - [x] Enforce full `/book/` parity in `validate_sender_section` & `validate_receiver_section`: name charsets, `INVALID_PLACEHOLDER_WORDS`, Indian state canonicalization, min 5-char non-placeholder street addresses, destination `COUNTRY_DIAL_CODE` phone validation (`validate_phone_number`), `weight_pending` allowance, optional L×W×H dimensions, and `Document & Parcels` vs parcel rules.
    - [x] Add field-level validator entrypoints (`validate_extracted_updates`, `compute_next_chat_slot`) returning `(valid_section_dicts, rejected_fields, prohibited_blocked)` so invalid values never enter persistent state.
  - [x] Modify `backend/app/customer_ai/extractor.py`:
    - [x] Replace unsafe blind assignment with gated extraction routed through `autocorrect` + `validate_extracted_updates` so gibberish/placeholders never pass silently.
    - [x] Add extraction support for `sender.email`, `sender.address_line2`, `receiver.email`, `shipment_type` (`Goods/Parcel` vs `Documents`), `weight_pending` (`"don't know weight"`, `"approximate"`, `"weigh later"`), explicit invalid-phone attempts, and `"skip"` tokens for optional fields.
    - [x] Integrate `autocorrect.normalize_extracted_fields()` cleanly while running prohibited-goods checks on both raw and corrected item text.
  - [x] Modify `backend/app/schemas/customer_booking_ai.py`:
    - [x] Add `AutocorrectionOut` (`field`, `original`, `corrected`, `note`) and `RejectedFieldOut` (`field`, `label`, `submitted_value`, `reason`, `expected_format`, `example`) on `BookingMessageTurnOut` (backward-compatible default empty lists).
  - [x] Create `backend/tests/test_customer_ai_validation_autocorrect.py`.

- **Exact Changes / Non-Regression:**
  - [x] Keep existing `shipment_service`, `/api/quotes/calculate`, and `POST /api/shipments` schemas untouched.
  - [x] Preserve backward-compatible `BookingMessageTurnOut` fields and validation helpers.

- **Test / Verification Gate:**
  - [x] `pytest -p no:logfire tests/test_customer_ai_validation_autocorrect.py` (4 passed: safe autocorrections, strict rejections w/ hints & prohibited check, receiver dial code validation, Step 1->2->3 ordering & optional skip handling).
  - [x] Non-regression: `pytest -p no:logfire tests/test_receiver_pincode_booking.py tests/test_phase1_feature_contract.py tests/test_ai_feature_gating.py` (12 passed) and `apps/unified-portal` `./node_modules/.bin/tsc --noEmit` (0 errors). Note: pre-existing `test_ai_booking_agent.py` and `test_customer_ai_booking_e2e.py` fail baseline with `403 FEATURE_DISABLED: Module 'ai_agent'` because `DEFAULT_OFF` keeps `ai_agent` off for unconfigured tenants until Phase 2/test fixture alignment.

- **Done Criteria:**
  - [x] 100% pass on new Phase 1 unit tests and active booking/feature regression tests; invalid fields are strictly rejected and withheld from validated dicts; all semantic autocorrections produce explicit `AutocorrectionOut` records.

---

### Phase 2: Guided Conversational Flow & `/book/` Form Synchronization — `[COMPLETED]`
**Goal:** Wire sequential prompting, atomic non-dirty session updates, explicit reject-and-reprompt UX, and true two-way non-clobbering sync between the chatbot and `/book/` UI without layout overlap.

- **Target Files:**
  - [x] Modify `backend/app/customer_ai/orchestrator.py`:
    - [x] Update `_FIELD_QUESTIONS` and `_compute_step_and_state` to follow Step 1 (Sender India) -> Step 2 (Receiver & Destination) -> Step 3 (Package & Carrier), defaulting origin to India (`senderAddressPending`/`weightPending` handled gracefully) and validating user profile prefill before storing in `sender_data`.
    - [x] Refactor `handle_booking_message` step 5 to run candidate extraction -> autocorrect -> **pre-merge field validation**: commit ONLY valid fields, preserve prior valid session state, withhold rejected fields from `session.*_data`, surface autocorrection notes + exact rejected-field reasons/examples, and re-prompt the active slot.
    - [x] When Step 2 destination + Step 3 weight (`actual_weight` or `weight_pending`) become complete, fetch real carrier options via `compute_live_quote_and_recommendation` and prompt carrier choice cleanly.
  - [x] Modify `apps/unified-portal/src/contexts/BookingSessionContext.tsx`:
    - [x] Expose `rejectedFields` / `lastAutocorrections` / `patchFromForm` helper + `lastUpdatedFrom` tracking cleanly without echo loops.
  - [x] Modify `apps/unified-portal/src/app/book/page.tsx`:
    - [x] Expand `AI -> Form` sync to hydrate all Step 1–3 fields (`sender.*`, `receiver.*`, `destinationCountry`, `destinationPostal`, `shipmentType`, `category`, `packageItems`, `actualWeight`, `weightPending`, `lengthCm`, `widthCm`, `heightCm`, `selectedCourier`, `selectedService`), guarded against overwriting URL handoffs or user-edited fields.
    - [x] Wire debounced `Form -> AI` sync calling `bookingSessionCtx.patchFromForm(...)` only on valid/complete `/book/` changes with echo-suppression.
  - [x] Modify `apps/unified-portal/src/components/WebsiteAssistantWidget.tsx`:
    - [x] Render `autocorrections` pill notes and red inline `rejectedFields` correction cards with expected format examples + quick-skip / unknown-weight pills (`Skip Address Line 2`, `Skip Receiver Email`, `Don't know weight`, `Skip L×W×H Dimensions`).
    - [x] Preserve non-overlapping floating drawer bounds (`bottom-20 right-4 sm:bottom-6 sm:right-24`, `h-[min(520px,calc(100dvh-8.5rem))]`) and feature-flag gating (`returns null` when disabled).
  - [x] Update `packages/api-client/src/booking-ai.ts`, `packages/api-client/src/index.ts`, and `apps/unified-portal/src/lib/api.ts` (rebuilt `@uniex/api-client` `dist/`).

- **Exact Changes / Non-Regression:**
  - [x] When `ai_agent` or `ai_customer_concierge` feature flag is disabled, `WebsiteAssistantWidget` returns `null` and `/book/page.tsx` runs pure `Standard` booking flow identically.
  - [x] Non-`/book/` general concierge messages (`aiConciergeApi.message`) continue unaffected; multi-turn active booking replies on any page stay routed to `sendBookingMessage`.

- **Test / Verification Gate:**
  - [x] Backend tests: `pytest -p no:logfire tests/test_customer_ai_validation_autocorrect.py tests/test_receiver_pincode_booking.py tests/test_phase1_feature_contract.py tests/test_ai_feature_gating.py` (**16 passed**); `pytest -p no:logfire tests/test_customer_ai_booking_e2e.py -k "test_b_and_c or test_d or test_g or test_i_and_j or test_k"` (**5 passed** including `test_k` full Step 1->2->3 guided autocorrect/rejection/`weight_pending` E2E; note 4 pre-existing E2E tests `test_a/e/f/h` fail on unrelated repo drift: `AWB-` booking prefix vs `ICMS-`, single-carrier test lane seed, and `/api/shipments` 422 vs 400).
  - [x] Frontend checks (`packages/api-client` `npm run build` + `apps/unified-portal` `npm test` 7/7 passed + `./node_modules/.bin/tsc --noEmit` 0 errors + `./node_modules/.bin/next build --webpack` exit 0 across 33 routes including `/book`).

- **Done Criteria:**
  - [x] Bot guides Step 1 -> Step 2 -> Step 3 in order, reflects valid `/book/` edits cleanly, syncs all valid chat-collected fields into `/book/`, never writes invalid garbage into session/form state, and passes TypeScript + webpack production build.

---

### Phase 3: Production Hardening, Tenant/Auth Safety & Approval Guardrails — `[COMPLETED]`
**Goal:** Enforce strict tenant isolation, prevent fabricated quotes/auto-bookings, pin quote/confirmation hashes, verify addresses via existing services, and back concurrent/rate limits with Redis.

- **Target Files:**
  - [x] Modify `backend/app/api/customer_booking_ai.py`:
    - [x] Enforce per-tenant `tenant_rate_limit.enforce` + `AICircuitBreaker.check_budget_available` (alongside `@limiter.limit`) on `/booking-assistant/session/*` routes and enforce `require_public_tenant_feature` / `require_tenant_feature` consistently.
    - [x] Bound anonymous draft session creation per IP + tenant (`_enforce_anonymous_draft_cap`) and enforce strict tenant + `customer_id` ownership on every `GET`/`PATCH`/`POST` call.
  - [x] Modify `backend/app/customer_ai/orchestrator.py`, `backend/app/customer_ai/validation.py`, `backend/app/customer_ai/extractor.py`, & `backend/app/customer_ai/fulfillment_sync.py`:
    - [x] Enforce `pending_confirmation_hash` + `BOOKING_REVIEW` state verification inside `confirm_and_initiate_fulfillment`: blocks stale/unreviewed snapshot mutation with `409 Conflict` and refreshes summary hash.
    - [x] Tighten `classify_customer_turn` and step 4 confirmation guard so ambiguous `"ok"`, `"fine"`, `"thanks"` or incomplete drafts never trigger confirmation/booking.
    - [x] Add per-session short distributed Redis lock via `app/core/redis_state.py` (`acquire_lock` / `delete_key`) around concurrent `/patch` vs `/message` mutations.
    - [x] Reuse `address_validation_service.validate_address` asynchronously in chat Step 1/Step 2 without blocking on network errors, rejecting unverified street addresses (`Nowhere Ave`).
    - [x] Track consecutive invalid-input retries per field in `redis_state` and surface escalation/format help at `>= 3` failures without corrupting state.
  - [x] Create `backend/tests/test_customer_ai_security_guardrails.py`.

- **Exact Changes / Non-Regression:**
  - [x] No quotes or tracking statuses generated outside `customer_ai/recommendation.py` (`compute_live_quote_and_recommendation`) and `shipment_service.get_public_tracking`.
  - [x] Wallet debit / Razorpay order creation remains behind authenticated `confirm_and_initiate_fulfillment` + `Idempotency-Key`.

- **Test / Verification Gate:**
  - [x] `pytest -p no:logfire tests/test_customer_ai_security_guardrails.py` (**3 passed**): cross-tenant access (`403`/`404`), disabled `ai_customer_concierge` (`403`), ambiguous replies non-execution, tampered `pending_confirmation_hash` `409`, `Idempotency-Key` replay creating 1 `Order` + 1 `Shipment`, Redis lock `409`, 3-retry help tip, `"Nowhere Ave"` street rejection, and `AICircuitBreaker` LLM suppression.
  - [x] Regression suites: `19 passed in 8.52s` (`test_customer_ai_security_guardrails.py` 3, `test_customer_ai_validation_autocorrect.py` 4, `test_receiver_pincode_booking.py` 7, `test_phase1_feature_contract.py` 3, `test_ai_feature_gating.py` 2) + `5 passed` on active E2E filter (`test_b_and_c`, `test_d`, `test_g`, `test_i_and_j`, `test_k`).

- **Done Criteria:**
  - [x] All security, tenant-isolation, idempotency, Redis lock, circuit breaker, and confirmation-hash checks pass; no unauthenticated fulfillment or price fabrication possible.

---

### Phase 4: End-to-End & Regression Verification `[COMPLETED]`
**Goal:** Verify full 3-step chatbot + `/book/` user journey live and in automated tests, proving zero regression across `/book/` manual flow and existing portal modules.

- **Target Files:**
  - [x] Update `backend/tests/test_customer_ai_booking_e2e.py` (added `test_l_phase4_complete_3step_autocorrect_rejection_switch_and_confirm`: typos autocorrected -> invalid mobile/email/ZIP rejected cleanly -> multi-slot message -> Step 1 -> Step 2 -> Step 3 -> courier switch -> explicit review confirmation -> Order + Shipment created).
  - [x] Verified live against `http://localhost:3000/book/` and `http://127.0.0.1:8000` via Playwright MCP (plus live UX fixes in `backend/app/customer_ai/validation.py`, `backend/app/customer_ai/recommendation.py`, and `backend/app/customer_ai/orchestrator.py` for `shipment_type == "document"` `declared_value=0` parity, tenant-scoped `calculate_pricing_for_customer`, and suppressing premature `quote` errors during Step 1/2).

- **Test / Verification Gate:**
  1. [x] Backend customer AI + booking verification suite:
     - `pytest -p no:logfire tests/test_customer_ai_validation_autocorrect.py tests/test_customer_ai_security_guardrails.py tests/test_receiver_pincode_booking.py tests/test_phase1_feature_contract.py tests/test_ai_feature_gating.py -v` -> **19 passed in 8.89s**.
     - `pytest -p no:logfire tests/test_customer_ai_booking_e2e.py -k "test_b_and_c or test_d or test_g or test_i_and_j or test_k or test_l" -v` -> **6 passed, 4 deselected in 6.01s** (`test_a`, `test_e`, `test_f`, `test_h` deselected due to pre-existing mock/route seed expectations).
     - Baseline check notes: `test_ai_booking_agent.py` (`2 passed, 12 failed` because fresh tenants default `ai_agent` add-on OFF with HTTP 403 `FEATURE_DISABLED`); `test_multibox_booking_lifecycle.py` (`0 items collected`).
  2. [x] Unified Portal build, unit tests & typecheck:
     - `cd apps/unified-portal && npm test && ./node_modules/.bin/tsc --noEmit` -> **7/7 unit tests passed** (`postal-status.test.cjs` 4, `ai-safety.test.cjs` 3), **0 TS errors** (ran after all edits).
     - `cd apps/unified-portal && ./node_modules/.bin/next build --webpack` -> **exit 0** across all 33 routes (verified prior to backend-only edits; zero frontend files changed since; Turbopack omitted due to sandbox CSS spawn panic).
  3. [x] Live UI & Browser E2E verification on `http://localhost:3000/book/`:
     - Verified zero layout overlap (`waVsToggle: false`, `waVsPanel: false`), `hScroll: false`, and `panelInViewport: true` across `1440x900`, `1280x800`, and `390x844`.
     - Verified live typo autocorrection (`Maharastra -> Maharashtra`, `Banglore -> Bengaluru`, `42 MG Raod -> 42 MG Road`, `Nw York -> New York`, `221 Baker Streat -> 221 Baker Street`), invalid rejection (`12345`, `aarav@gmial.com`), sequential Step 1 -> Step 2 prompting + `Skip Address Line 2` button, and real-time sync into `/book/` form inputs without overwriting valid user data.
     - AI-disabled tenant gating & non-regression covered automatedly via `tests/test_ai_feature_gating.py` and `apps/unified-portal/tests/ai-safety.test.cjs` (`ai_agent` fail-closed).

- **Done Criteria:**
  - [x] Customer AI validation, security, frontend tests/typecheck/build, live `/book/` browser sync, and viewport overlap checks verified cleanly; pre-existing deselected tests & `ai_agent`-gated legacy suite documented above.
