# 🚨 UNIEX ICMS — MASTER RATE CALCULATOR AUDIT + COUNTRY-AWARE POSTCODE/ZONE RESOLUTION

You are performing a production-grade audit, verification and remediation of the UniEx ICMS Rate Calculator.

This is NOT merely a UI review.

Perform a complete:

- White-box code audit
- Black-box functional audit
- Mathematical audit
- Database/schema audit
- API contract audit
- Frontend state audit
- Pricing-engine audit
- Country-aware postcode audit
- Vendor/zone isolation audit
- Edge-case audit
- Bulk-import audit
- Security/input-validation audit
- Regression-test audit

---

# 🚨 IMPORTANT CONTEXT

There are TWO separate audit requirements.

## AUDIT 1 — Existing Rate Calculator Audit

The existing `RATE_CALCULATOR_AUDIT_REPORT.md` claims that bugs RC-001 through RC-008 were fixed and that 23/23 tests pass.

DO NOT blindly trust this report.

Independently verify those fixes.

## AUDIT 2 — NEW COUNTRY-AWARE POSTCODE + ZONE RESOLUTION AUDIT

This audit has NOT yet been performed.

Do NOT assume the existing audit covered this requirement.

You MUST perform a NEW and independent audit specifically for:

**Country-aware postcode and vendor-specific zone resolution.**

This is a mandatory part of this task.

---

# 1. SOURCE OF TRUTH

Use:

`ADMIN_RATE_CALCULATOR_GUIDE.md`

as the primary functional specification.

Also inspect:

`RATE_CALCULATOR_AUDIT_REPORT.md`

as evidence of previously claimed fixes.

The audit report is NOT authoritative proof.

If the actual implementation differs from the report, inspect and report the actual behavior.

---

# 2. PRIMARY FILES

Inspect the complete implementation.

Frontend:

`apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx`

Backend:

`backend/app/services/pricing_service.py`

`backend/app/services/partner_rate_service.py`

`backend/app/api/delivery_partners.py`

`backend/app/api/pricing.py`

Tests:

`backend/tests/test_rate_calculator_audit.py`

`backend/tests/test_rate_engine_master.py`

Also inspect:

- SQLAlchemy models
- Pydantic schemas
- migrations
- database constraints
- indexes
- import services
- API clients
- frontend hooks
- caching
- state management
- authentication
- authorization
- pricing utilities
- legacy pricing paths

Trace:

Frontend
→ API
→ authentication
→ validation
→ pricing service
→ partner rate service
→ country resolution
→ postcode resolution
→ zone resolution
→ slab resolution
→ surcharge calculation
→ GST
→ margin
→ final response
→ frontend.

---

# 3. DO NOT BLINDLY REWRITE

First inspect.

Then reproduce.

Then identify root cause.

Then fix confirmed problems.

Then add regression tests.

Then run all tests.

Then perform a second verification pass.

Do not rewrite unrelated modules.

Do not change undocumented business rules without clearly documenting the decision.

---

# 4. 🚨 NEW REQUIREMENT — COUNTRY-AWARE POSTCODE/ZONE RESOLUTION

This is the most important additional audit.

A postcode is NOT globally unique.

Therefore the system MUST NOT use:

    POSTCODE → ZONE

as the global lookup key.

The conceptual resolution must be:

    VENDOR
       +
    COUNTRY
       +
    POSTCODE
       +
    SERVICE (when applicable)
       ↓
      ZONE
       ↓
    WEIGHT SLAB
       ↓
    PRICE

At minimum:

    VENDOR + COUNTRY + POSTCODE → ZONE

if service does not participate in the existing zone mapping architecture.

---

# 5. SAME POSTCODE — DIFFERENT COUNTRIES

You MUST explicitly test collisions.

Create test data:

    DHL + USA + 90210 → Zone 3

    DHL + Canada + 90210 → Zone 5

Both records MUST be allowed to coexist.

Then test:

    USA + 90210

Expected:

    Zone 3

Then:

    Canada + 90210

Expected:

    Zone 5

Then:

    Germany + 90210

Expected:

    NO MATCH

unless Germany has its own legitimate mapping.

Germany MUST NEVER inherit USA or Canada simply because the postcode is identical.

---

# 6. SAME POSTCODE — DIFFERENT VENDORS

Test:

    DHL + USA + 90210 → Zone 3

    FedEx + USA + 90210 → Zone 7

    UPS + USA + 90210 → Zone 5

The zone belongs to the vendor's pricing configuration.

Do NOT assume:

    USA + 90210 → one global zone.

---

# 7. DATABASE AUDIT — CRITICAL

Inspect the actual `partner_zones` schema.

Determine whether country is genuinely represented in the database.

Check for:

- `country_code`
- country ID / foreign key
- vendor/partner identifier
- match type
- match value
- range start
- range end
- service
- priority
- active state

The existing audit report mentions an index:

    partner_code + match_type + match_value

This is NOT automatically sufficient.

You MUST determine whether country is part of:

- the actual stored data
- lookup queries
- uniqueness constraints
- conflict detection
- indexes where necessary

If country is missing from the zone mapping data model, treat this as a significant architecture issue.

---

# 8. DATABASE UNIQUENESS

The database MUST allow:

    DHL + USA + 902*

AND

    DHL + Canada + 902*

while preventing duplicate rules such as:

    DHL + USA + 902*
    DHL + USA + 902*

from silently creating ambiguity.

Do NOT use:

    UNIQUE(match_value)

for country-scoped postcode rules.

Conceptual uniqueness should include:

    vendor
    +
    country
    +
    match_type
    +
    match_value

and service where service is part of the mapping.

Inspect the existing schema before modifying it.

---

# 9. COUNTRY IDENTIFICATION

Inspect how countries are currently represented.

Prefer the application's existing canonical country identifier.

For example:

    US
    CA
    GB
    AE

If aliases are supported:

    USA → US
    United States → US

    UK → GB
    United Kingdom → GB

    UAE → AE
    United Arab Emirates → AE

Alias resolution must happen consistently.

Never let aliases cause one country's mapping to match another country's mapping.

---

# 10. COUNTRY MUST BE A HARD SCOPE

Bad:

    SELECT zone
    WHERE match_value = "902*"

Correct conceptual behavior:

    SELECT zone
    WHERE vendor = DHL
      AND country = US
      AND match_value = "902*"

The backend must NEVER search postcode rules globally and then choose whichever row happens to match.

---

# 11. MATCHING HIERARCHY

Inspect and verify the actual precedence.

The system supports:

- COUNTRY
- POSTCODE_PREFIX
- POSTCODE_RANGE

The existing audit claims:

    POSTCODE_PREFIX
        >
    POSTCODE_RANGE
        >
    COUNTRY

Do NOT blindly trust this.

Inspect the implementation.

Determine how the engine handles:

- exact postcode
- postcode prefix
- postcode range
- country fallback
- service-specific rules
- explicit priority
- conflicting rules

The final result MUST be deterministic.

Never rely on database insertion order.

If the current specification is ambiguous, document the ambiguity and implement the smallest deterministic rule consistent with the existing architecture.

---

# 12. EXACT POSTCODE VS PREFIX

If the system supports exact postcode rules, verify:

    USA + 90210 → Zone 2

and:

    USA + 902* → Zone 3

Expected:

    90210 → Zone 2

while:

    90211 → Zone 3

Do not allow a broader rule to override a more specific valid rule.

---

# 13. POSTCODE RANGE

Test:

    USA
    90000–90999
    Zone 3

Test:

    90000 → Zone 3
    90500 → Zone 3
    90999 → Zone 3
    91000 → NO RANGE MATCH

Also test:

- reversed range
- zero-width range
- duplicate range
- overlapping ranges
- same range across different countries
- same range across different vendors

---

# 14. COUNTRY FALLBACK

Example:

    USA + 99999

If no postcode-specific mapping exists and USA has:

    COUNTRY → Zone 4

then country fallback may resolve to Zone 4 if supported by the existing business logic.

But:

    Germany + 90210

must NEVER fall back to:

    USA + 902*

or:

    Canada + 902*

---

# 15. 🚨 CROSS-COUNTRY LEAKAGE TEST

This test is mandatory.

Create:

    USA + 902* → Zone 3

    Canada + 902* → Zone 5

Then request:

    Germany + 90210

Assert:

    result != Zone 3

    result != Zone 5

Prefer:

    NO MATCH

unless Germany has a valid rule.

This test MUST be added to the permanent regression suite.

---

# 16. FRONTEND COUNTRY SWITCH TEST

Test this exact sequence:

Initial:

    Country = USA
    Postal Code = 90210

Result:

    Zone 3

Then change:

    Country = Canada

Keep:

    Postal Code = 90210

Expected:

    Zone 5

The UI MUST NOT retain Zone 3.

Audit:

- React state
- selected country
- selected postal code
- resolved zone
- derived state
- memoization
- query keys
- API response caching
- localStorage
- session state
- stale requests
- race conditions

---

# 17. CACHE AUDIT

If zone resolution is cached, postcode alone MUST NOT be the cache key.

Bad:

    postcode:90210

Safe conceptual key:

    vendor:DHL
    country:US
    postcode:90210
    service:EXPRESS

Use every dimension that affects resolution.

Test:

1. USA + 90210
2. Canada + 90210

sequentially.

The second request MUST NOT receive the first request's cached zone.

---

# 18. POSTCODE NORMALIZATION

Audit:

    "90210"
    " 90210"
    "90210 "

These should resolve consistently where normalization is valid.

Do not assume postcodes are numeric.

Support country-specific formats where the existing application does.

For example, do not destroy meaningful UK postcode characters.

---

# 19. ADMIN ZONE MAPPING UI

The mapping form must clearly establish country context.

Recommended:

    Vendor *
    Country *
    Match Type *
    Postcode / Prefix / Range
    Zone *
    Service
    Priority

The table MUST show country.

Bad:

    902* → Zone 3

Good:

    USA | PREFIX | 902* | Zone 3

    Canada | PREFIX | 902* | Zone 5

The admin must immediately understand that identical postcode rules can belong to different countries.

---

# 20. DUPLICATE / CONFLICT DETECTION

Test:

    DHL
    USA
    PREFIX
    902*
    Zone 3

Then attempt:

    DHL
    USA
    PREFIX
    902*
    Zone 5

Do NOT silently create two ambiguous rules.

Return a clean validation error OR use an intentional upsert behavior if that is the existing business design.

Also test overlapping rules.

---

# 21. BULK IMPORT COUNTRY COLLISIONS

This is mandatory.

Import:

    USA | 902* | Zone 3

    Canada | 902* | Zone 5

The importer MUST:

- preserve both
- not merge them
- not overwrite one with the other
- not reject them merely because the postcode is identical
- keep country scope

Dry-run must detect genuine conflicts but must NOT treat valid cross-country duplicates as conflicts.

---

# 22. LEGACY DATA MIGRATION

Inspect all existing zone mappings.

Find records such as:

    902* → Zone 3

without country context.

DO NOT GUESS THE COUNTRY.

Do NOT automatically decide:

    902* = USA

unless the source data explicitly proves it.

Generate a report:

    Total zone mappings
    Country-scoped mappings
    Missing-country mappings
    Duplicate mappings
    Conflicting mappings
    Requires-manual-review mappings

Preserve ambiguous legacy records until business ownership is established.

---

# 23. SERVICE ISOLATION

Inspect whether service participates in zone resolution.

If it does, test:

    DHL Express + USA + 90210 → Zone 3

    DHL Economy + USA + 90210 → Zone 4

If service does not currently participate in zone mapping, do NOT invent this behavior.

Document the current limitation.

However, ensure the data model does not accidentally make service-specific pricing impossible if the existing system already supports services elsewhere.

---

# 24. RATE SLABS

Independently audit:

- FLAT
- PER_KG
- INCREMENTAL_PER_KG

Test:

- exact boundaries
- just below
- just above
- duplicates
- overlaps
- invalid ranges
- negative rates
- NaN
- Infinity

---

# 25. MINIMUM WEIGHT

Verify minimum chargeable weight is applied at the correct stage.

Example:

Minimum = 2kg

Shipment = 0.5kg

Verify slab selection uses the correct effective weight.

Do not select a 0.5kg slab and only later apply a 2kg minimum if the business logic requires gating before slab selection.

---

# 26. MINIMUM COST

Verify:

    Effective Base = max(Base Tariff, Minimum Cost)

Test:

Base < Minimum
Base = Minimum
Base > Minimum

Verify downstream fuel calculation uses the correct effective base.

---

# 27. FUEL

Verify:

    Fuel = Base × Fuel %

Do not compound fuel onto fixed emergency/COVID fees unless explicitly specified.

Test:

0%
20%
100%
negative
>100%
NaN
Infinity

---

# 28. GST

Verify:

    GST = Taxable Freight × GST %

Test:

0%
18%
100%

Verify exactly which components are taxable.

---

# 29. COMMERCIAL MARGIN

Verify:

    Final Price =
    Total Landed Cost /
    (1 - Margin%)

Golden example:

    Cost = ₹1,593
    Margin = 20%

Expected:

    ₹1,991.25

NOT:

    ₹1,911.60

Test:

0%
20%
50%
90%
99%
99.99%
100%
>100%
negative

Margins >= 100% must be rejected.

---

# 30. GOLDEN CALCULATION

Run:

Base = ₹1,000

Fuel = 20%

AWB = ₹100

Emergency = ₹50

GST = 18%

Margin = 20%

Expected:

Base = ₹1,000

Fuel = ₹200

Taxable Freight = ₹1,350

GST = ₹243

Landed Cost = ₹1,593

Final Price = ₹1,991.25

Must match.

---

# 31. DERIVED VENDORS

Test:

Reference = ₹2,000

Multiplier = 0.92

Expected:

₹1,840

Then verify all downstream calculations.

---

# 32. VENDOR ACTIVATION

Test:

DHL active
FedEx active
UPS disabled

UPS MUST NOT appear in live quote results.

Also test:

- disabling
- enabling
- refresh
- stale frontend state
- cache
- backend enforcement

---

# 33. VENDOR DELETION

Create:

Vendor
→ Zones
→ Slabs
→ Zone rules

Delete vendor.

Verify all associated children are removed.

No orphan records.

---

# 34. BACKEND VALIDATION

Frontend validation is NOT sufficient.

Backend must reject:

- negative weight
- negative rate
- invalid range
- duplicate slab
- overlapping slab
- invalid percentage
- NaN
- Infinity
- margin >= 100%
- invalid vendor
- invalid country
- malformed postcode rule
- invalid zone

Return clean HTTP 400/422 responses.

Do not expose raw database exceptions.

---

# 35. AUTHORIZATION

Verify pricing configuration changes are authorized.

Audit:

- vendor creation
- vendor deletion
- vendor activation
- slab creation
- slab deletion
- zone creation
- zone deletion
- pricing rubric updates
- imports
- commits

---

# 36. API CONTRACT

Inspect the actual quote API.

The older guide references:

    /api/v1/pricing/quote

The current audit report references:

    /api/v1/pricing/calculate

Determine which endpoint is actually authoritative.

Do NOT leave two conflicting pricing paths active unintentionally.

The quote request must carry country context.

Conceptually:

{
    "destination_country": "US",
    "destination_postal_code": "90210",
    "actual_weight": 2.0,
    "category": "PARCEL"
}

Use the application's existing field names.

IMPORTANT:

The backend MUST NOT infer country from postcode.

Country must be explicitly supplied or resolved from an authoritative destination object.

---

# 37. FRONTEND VS GUIDE

Create a complete matrix:

Feature
Specification
Frontend
API
Backend
Database
Tests
Status

Verify every major Rate Calculator feature.

A UI element existing is NOT sufficient for PASS.

PASS means:

UI
→ API
→ backend
→ database
→ calculation
→ response
→ UI

works correctly.

---

# 38. PREVIOUS BUGS RC-001 THROUGH RC-008

Independently verify:

RC-001 — Commercial margin

RC-002 — Fuel compounding

RC-003 — PER_KG bracket resolution

RC-004 — Minimum weight gating

RC-005 — Country alias matching

RC-006 — Vendor child cleanup

RC-007 — Backend validation

RC-008 — Pricing cache invalidation

Reproduce where possible.

Do not simply quote the existing audit report.

---

# 39. REQUIRED NEW REGRESSION TESTS

The existing 23 tests are NOT sufficient proof for the new country-aware requirement.

Add tests for:

### COUNTRY COLLISION

USA + 90210 → Zone 3

Canada + 90210 → Zone 5

### VENDOR COLLISION

DHL + USA + 90210 → Zone 3

FedEx + USA + 90210 → Zone 7

### CROSS-COUNTRY LEAKAGE

Germany + 90210 → NO MATCH

### EXACT VS PREFIX

USA + 90210 → exact zone

USA + 90211 → prefix zone

### RANGE

Start
Middle
End
Outside

### COUNTRY SWITCH

USA + 90210
→ Canada + 90210

### CACHE ISOLATION

USA request
→ Canada request

### DUPLICATE RULE

Same vendor + country + rule

### VALID CROSS-COUNTRY DUPLICATE

USA + 902*
Canada + 902*

must both be accepted.

### BULK IMPORT COLLISION

Both countries must survive import.

---

# 40. MANDATORY COUNTRY-AWARE GOLDEN FIXTURE

Create a permanent fixture:

    DHL
    USA
    PREFIX 902*
    Zone 3

    DHL
    Canada
    PREFIX 902*
    Zone 5

    FedEx
    USA
    PREFIX 902*
    Zone 7

Then assert:

    DHL + USA + 90210 = Zone 3

    DHL + Canada + 90210 = Zone 5

    FedEx + USA + 90210 = Zone 7

    Germany + 90210 = NO MATCH

This fixture should be part of the permanent regression suite.

---

# 41. PRODUCTION READINESS GATE

DO NOT declare production-ready unless ALL pass:

[ ] Pricing mathematics
[ ] Chargeable weight
[ ] Minimum weight
[ ] Minimum cost
[ ] FLAT
[ ] PER_KG
[ ] INCREMENTAL_PER_KG
[ ] Fuel
[ ] GST
[ ] Surcharges
[ ] Margin
[ ] Derived vendor
[ ] Vendor activation
[ ] Vendor isolation
[ ] Country isolation
[ ] Postcode isolation
[ ] Service isolation where applicable
[ ] Prefix/range precedence
[ ] Exact postcode behavior if supported
[ ] Country fallback
[ ] No cross-country leakage
[ ] No stale country state
[ ] Cache isolation
[ ] Bulk import
[ ] Country collision import
[ ] Dry-run safety
[ ] Database integrity
[ ] Backend validation
[ ] Authorization
[ ] API consistency
[ ] Regression tests

---

# 42. FINAL REPORT

Produce:

## A. Executive Summary

Choose:

PASS
PASS WITH WARNINGS
FAIL

## B. Existing Bug Verification

RC-001 through RC-008.

For each:

- previous behavior
- current behavior
- root cause
- fix
- test

## C. NEW Country-Aware Audit

Explicitly report:

    USA + 90210
    Canada + 90210
    FedEx + USA + 90210
    Germany + 90210

Show actual results.

## D. Database Audit

Show:

- zone table
- country field
- vendor field
- service field
- indexes
- uniqueness
- foreign keys
- cascade behavior

## E. Resolution Algorithm

Document the actual final algorithm.

Example:

    Vendor
      ↓
    Country
      ↓
    Exact postcode
      ↓
    Range
      ↓
    Prefix
      ↓
    Country fallback
      ↓
    Zone
      ↓
    Slab
      ↓
    Price

Only use this ordering if verified/implemented.

## F. API Audit

Show how:

country
+
postcode
+
vendor
+
service

flow through the API.

## G. Frontend Audit

Show:

- country state
- postcode state
- zone state
- cache
- country switching
- validation

## H. Database Migration Risk

List every legacy mapping that lacks country context.

Do NOT guess.

## I. Tests

Show:

Existing tests
+
New tests
=
Total tests

Passed
Failed
Skipped

## J. Files Changed

List every modified file.

## K. Final Recommendation

State:

PRODUCTION READY

or

NOT PRODUCTION READY

Do not declare production-ready merely because the existing 23 tests pass.

---

# 🔥 FINAL NON-NEGOTIABLE INVARIANT

The system must guarantee:

    VENDOR
       +
    COUNTRY
       +
    POSTCODE
       +
    SERVICE (when applicable)
       ↓
    DETERMINISTIC ZONE
       ↓
    WEIGHT SLAB
       ↓
    BASE TARIFF
       ↓
    SURCHARGES
       ↓
    GST
       ↓
    COMMERCIAL MARGIN
       ↓
    FINAL CUSTOMER PRICE

NEVER:

    POSTCODE
       ↓
      ZONE

NEVER allow:

    USA + 90210

to resolve using:

    Canada + 90210

NEVER allow:

    DHL + USA + 90210

to resolve using:

    FedEx + USA + 90210

NEVER allow cache keys based only on postcode.

NEVER rely on database insertion order.

NEVER silently guess the country of ambiguous legacy records.

The ultimate goal is:

**For every quote, the correct vendor + destination country + postcode + service + weight must deterministically produce the correct rate.**