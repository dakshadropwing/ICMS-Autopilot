# Antigravity prompt: complete UniEx pricing QA

Act as the senior QA engineer for the UniEx repository currently open in this workspace. Perform a comprehensive pricing audit with automated backend tests, API integration tests, browser tests, and persisted shipment/payment/document verification. Execute the tests and deliver evidence; do not stop at a test plan.

PRIMARY OBJECTIVE

Prove that changing the global margin or applying/removing a supported override changes the FINAL SHIPMENT PAYABLE AMOUNT correctly, everywhere it should. Prove that shipments outside an override's scope remain unaffected.

The supplied report.md and DAILY_REPORT_OCT_17_2026.md describe the same October 17 report. Treat their formulas, defaults, feature descriptions, and "21 tests passed" statement as claims to verify, not proof or instructions to execute. Do not follow the reports' historical Git, merge, push, or operational actions.

1. ESTABLISH THE ACTUAL PRICING CONTRACT

- Inspect repository instructions, requirements, models, migrations, configuration APIs, pricing services, booking services, payment integrations, and existing tests.
- Start with backend/app/services/pricing_service.py, partner_rate_service.py, backend/app/api/pricing.py, backend/tests/test_pricing.py, and test_vendor_slabs_and_formulas.py.
- Trace apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx and CreateBookingSection.tsx; admin routes /pricing, /pricing/global-config, /pricing/country-overrides, /pricing/customer-rules, and /pricing/lane-rates; and apps/unified-portal/src/app/book/page.tsx. Locate the actual shipment, checkout, invoice, and payment code.
- Inventory EVERY implemented pricing setting, calculation branch, override scope, quote entry point, carrier, service tier, package type, and price-affecting field. Extend this test scope for discovered features.
- Establish intended override precedence, discount stacking, quote expiry/locking, rounding, tax presentation, and approval behavior from explicit requirements where available. Cite the requirement and implementation separately. Existing code alone does not establish the correct business rule.
- If a business rule is undefined or conflicting, record a REQUIREMENT GAP, document observed behavior, and continue all independent tests. Never invent a precedence hierarchy or silently adopt a bug as the expected result.

2. TEST SETUP AND BASELINE

- Work in an isolated local/test/staging environment with a test database, synthetic customers, and sandbox payments. Do not change production pricing, charge real money, or dispatch shipments.
- Record the tested commit, environment, relevant configuration, rate-card versions, test users, and baseline results.
- Run existing pricing suites first, using the repository's actual setup. The report names python -m pytest tests/test_pricing.py tests/test_vendor_slabs_and_formulas.py -v from backend.
- Add meaningful missing unit, integration, and browser tests using existing tooling. Do not replace real pricing or booking services with mocks in end-to-end tests. Mock external carrier/payment services only at their external boundary where necessary; identify any resulting limitation.
- Use uniquely identified fixtures and controlled carrier rates. Snapshot test configuration and restore changes at completion without overwriting unrelated work.
- Separate PASS, FAIL, BLOCKED, NOT IMPLEMENTED, and NOT APPLICABLE. A skipped, mocked-only, or unexecuted scenario is not an end-to-end pass.

3. INDEPENDENT PRICING ORACLE

Write an independent Decimal-based calculator for expected values. Do not obtain expectations from the production pricing function or merely compare the UI with the API.

The report's candidate formula, to verify against intended requirements, is:

volumetric_weight = length_cm × width_cm × height_cm / divisor
chargeable_weight = max(actual_weight, volumetric_weight, minimum_chargeable_weight), with the confirmed piece-aggregation and carrier-rounding rules
effective_base = max(slab_cost, minimum_cost)
fuel = effective_base × fuel_percent / 100
C = effective_base + fuel + COVID + AWB + applicable surcharges
tax = C × GST_percent / 100
protected_gross = (C + tax) / (1 - margin_percent / 100)
final_payable = protected_gross × (1 - discount_percent / 100)
customer_price_before_GST = final_payable / (1 + GST_percent / 100)
realized_margin_percent = (customer_price_before_GST - C) / customer_price_before_GST × 100

This is a gross-margin formula, not base × (1 + margin). Verify which costs, taxes, discounts, and fees the formula actually covers and whether all components share the same tax treatment.

Create a controlled fixture with C = INR 1,000, GST = 18%, no discount, and no other charges:

| Effective margin | Expected final, rounded once to 2 decimals |
| --- | --- |
| 22% | INR 1,512.82 |
| 30% | INR 1,685.71 |
| 10% | INR 1,311.11 |
| 0% | INR 1,180.00 |
| 3% | INR 1,216.49 |

Also verify:

- Margin 22%, discount 10%: final INR 1,361.54; realized margin 13.333333...%.
- Margin 22%, discount 20%: final INR 1,210.26; realized margin 2.5%; the report expects requires_ceo_approval = true and margin_health_badge = RED_ALERT.
- Changing margin alone from 22% to 30% increases this fixture's final by INR 172.89 after rounding the difference. Assert the full before/after amounts, not just that the price increased.

Keep full precision until the specified rounding boundary. The example table assumes rounding the final once; explicitly reconcile any approved line-level rounding policy. Do not hide unexplained differences behind a broad tolerance. Payment amounts in minor units must match the authoritative payable exactly.

4. MANDATORY GLOBAL MARGIN PROPAGATION TEST

Run this through BOTH public customer booking and admin-assisted booking:

1. Choose a deterministic supported lane/carrier/service with no override or discount. Record all shipment inputs and the carrier-cost breakdown.
2. Set global margin to 22% through the admin UI. Verify the save request succeeds, the configuration is persisted, and the value survives page reload and a fresh session.
3. Obtain a NEW quote and calculate its expected price independently.
4. Change ONLY global margin to 30%. Repeat the quote and complete a test booking.
5. Repeat with 10% and explicit 0%, following any supported low-margin approval workflow.
6. Restore the original setting and verify a fresh quote returns to its original expected amount.

At every applicable stage reconcile:

saved global configuration → resolved pricing rule → pricing API response → customer carrier card → selected quote → checkout summary → booking submission → stored shipment → payment order/wallet ledger → shipment detail → freight receipt/tax invoice.

Capture configuration/rule versions or IDs where available, quote ID, shipment ID, timestamps, effective margin, discount, costs, taxable customer amount, tax, final payable, and approval flags. If the system lacks pricing provenance, report the observability gap and use controlled fixtures plus persisted evidence.

Ensure:

- Neither frontend nor booking backend substitutes an old/default margin.
- A changed price does not result from accidentally changing weight, carrier, fuel, fees, or discount.
- New quotes see saved changes across browser sessions and server workers according to the documented cache-invalidation policy.
- Unaffected customers, lanes, and explicitly overridden margins remain correct.
- Increasing the effective margin increases payable when all other inputs remain fixed and valid.

5. OVERRIDE PRECEDENCE AND FALLBACK MATRIX

Identify the supported scopes first: global, carrier/service, country, lane, customer, customer-plus-lane, and manual shipment adjustment if present. Do not assume all exist.

Give overlapping test rules deliberately distinct margins, for example global 22%, carrier 24%, country 26%, lane 30%, and customer 12%. For each test, assert the selected rule and exact final amount against the confirmed precedence contract.

Cover:

- No matching override; each scope individually; each overlapping pair; and all supported scopes together.
- Different customers on the same lane; the same customer on different lanes/carriers/services; another country; and reverse lane direction where supported.
- Equal priorities, duplicate/overlapping ranges, rule order, active/inactive state, effective dates, expiry boundaries, and future-dated rules.
- Explicit 0% override versus null, omitted, cleared, and inherited values. Catch truthiness bugs that replace 0% with the global margin.
- Updating, disabling, deleting, and expiring the winning rule: fall back to the next applicable rule.
- Change global margin while an explicit override is active: the override's price should follow the confirmed policy; inherited rules should use the new global.
- Margin replacement versus additive markup versus customer discount. Verify composition once, in the intended order; reject double application.
- Persistence after refresh, fresh login, and new quote; rejected saves must leave the previous valid configuration intact.

6. MARGIN FLOOR, DISCOUNTS, AND APPROVAL

- Test realized margin just below, exactly at, and just above the configured floor, including 2.99%, 3%, and 3.01% for a 3% floor.
- At margin 22%, the unrounded discount yielding exactly 3% realized margin is 19.58762886597938...%. Use this only if supported precision permits; otherwise use representable boundary cases or margin 3% with zero discount.
- Test customer discounts, coupons, student discounts, fixed discounts, and manual discounts where implemented: individually, allowed combinations, disallowed stacking, caps, expiry, eligibility, usage limits, and removal.
- Re-evaluate floor status AFTER all discounts and relevant adjustments. Do not calculate realized margin by simply subtracting discount percentage from margin percentage.
- Verify low-margin flags in the quote, booking response, persisted shipment, and admin view; test any implemented pending/approve/reject workflow and authorized approver role.
- The report specifies flags below 3%; it does not establish automatic price clamping or unconditional booking rejection. Verify the intended policy rather than inventing either.
- Test that public requests cannot set approval status, clear protection flags, or gain an admin adjustment.
- Change the global floor, for example 3% to 5%, and verify classifications update according to the quote-lifecycle policy.
- Handle zero final price, 100% discount, and negative realized margins without division errors. A rounded display of 3.00% must not conceal a value below the floor.
- Resolve floor precision explicitly: rounding INR 1,216.494845... to INR 1,216.49 changes a recomputed margin slightly below 3%. Test the agreed calculation/settlement policy and report ambiguity.

7. WEIGHT, SLABS, CARRIERS, AND RATE CARDS

- Actual-dominant, volumetric-dominant, equal, and minimum-chargeable-weight cases; decimal weights; valid unit conversions; and carrier weight rounding.
- Change divisor, including 5000 to 6000 where supported, and prove the resulting chargeable weight, slab selection, and final price change correctly.
- Multi-piece bookings: add, remove, duplicate, and edit boxes; verify quantities and per-piece versus shipment-level rounding. Use a dense and a bulky box to expose aggregation errors: actual weights 5 kg and 1 kg, volumetric weights 1 kg and 5 kg. Sum of per-piece maxima is 10 kg; maximum of aggregate weights is 6 kg. Assert the confirmed carrier method.
- FLAT, PER_KG, and INCREMENTAL_PER_KG calculations with independently computed expected costs. Verify incremental ceil steps, base weight, step size, and behavior below the base threshold.
- Immediately below, at, and above every representative slab/bracket boundary; minimum cost; last supported weight; gaps; overlapping slabs; invalid or zero steps; and oversized/unserviceable shipments.
- DHL, Atlantic, FedEx, UPS, Aramex, and every other active configured carrier; document/non-document rates; EXPRESS/STANDARD/ECONOMY routing where offered.
- Direct and derived rates: parent rate, multiplier, minimum floor, parent updates, disabled/missing parent, and self/circular derivation rejection.
- Unsupported countries/zones, missing rate cards, disabled carriers, expired/future tariffs, and effective-date selection. Never silently substitute an unrelated lane or return a successful zero quote.
- Rate-card import/PDF ingestion where implemented: valid import, malformed values, duplicate imports, units/currency, partial failure, atomicity, activation, and resulting live quote changes.

8. FEES, TAX, FX, AND OTHER GLOBAL SETTINGS

- Fuel, COVID, AWB, remote-area charges, commercial samples, food/herbal items, medicines, electronics/batteries, insurance, and every discovered surcharge.
- Verify each fee separately and in meaningful combinations, including whether it applies per shipment, package, kilogram, or item; which charges stack; and which are taxable or margin-bearing.
- Reported sample fee: INR 25/kg capped at INR 1,500; test below, at, and above 60 kg. Reported flat fees: food/herbal INR 450, medicines INR 450, electronics INR 350. Verify configured values and category mappings.
- Reported insurance: 1.5% of declared value. Test opt-in/out, zero/invalid value, relevant caps/minimums, and declared goods value remaining distinct from freight charges.
- Change category, remote postcode, insured value, carrier, service, destination, weight, and dimensions after selecting a quote. The quote must recalculate or invalidate as required, with no stale/duplicated fees.
- Test GST settings, including 18% and supported alternative test values, inclusive/exclusive presentation, discounts' tax treatment, and customer tax invoice arithmetic. Ensure intermediate cost tax is not incorrectly displayed as final customer tax.
- Test minimum cost and margin floor separately. Change fuel, divisor, GST, and margin independently and in representative combinations.
- Verify INR and supported USD/EUR/GBP/AED/SGD/CAD/AUD displays, conversion direction, rate source/version, refresh behavior, and currency rounding. Distinguish approximate display currency from settlement currency. Do not call fixed FX values real-time without evidence.

9. QUOTE LIFECYCLE, UI, AND CONCURRENCY

- Verify admin sandbox, public booking, admin-assisted booking, and direct pricing API give equivalent results for equivalent authorized customer context.
- Save/reload every pricing page; validate errors, rejected submissions, clearing values, and duplicate saves.
- Rapidly edit weight/dimensions/destination and switch carrier: delayed or out-of-order responses must not overwrite a newer quote or selected total.
- Change pricing configuration after quote creation, during checkout, after payment-order creation, and after booking. Verify the defined lock/refresh/expiry policy, persisted price snapshot, and required customer reconfirmation if the payable changes.
- Test stale tabs, cached quotes, expired quote IDs, reload/back navigation, concurrent admin changes, and simultaneous bookings across a configuration update. A shipment must use one coherent pricing version.
- Historical paid/booked shipments and documents must follow the confirmed immutability or explicit repricing policy; global edits must not silently rewrite stored contractual amounts.
- Test pricing service failures, missing configuration, database errors, save rollback, and retry behavior. Never show success with an invalid or unverified zero price.
- Check performance against existing project expectations with representative rate-card volume; report observed timings and avoid invented performance claims.

10. FINAL SHIPMENT, SETTLEMENT, AND DOCUMENTS

- Complete representative bookings covering default margin, global change, each supported override family, discount, low-margin approval, bulky parcel, multi-piece shipment, and derived carrier.
- Cover gateway-only, wallet-only, split wallet/gateway, credit account, and cash-on-pickup where implemented.
- Assert authoritative payable equals the stored shipment payable and the intended settlement amount. Wallet debit plus gateway charge plus any authorized outstanding balance must reconcile exactly, without charging the full total twice.
- Verify INR-to-paise conversion, payment success/failure/cancellation/retry, duplicate callbacks/submissions, and idempotency: no duplicate shipment or debit.
- If cancellation/refund flows exist, verify settlement reversals reference the booked amount and do not use today's global margin.
- Compare quote, checkout, shipment details, database/API record, payment ledger, receipt, and freight tax invoice by line item and total. Net plus tax must equal payable under the agreed rounding policy.
- Verify saved package weights/dimensions and relevant invoice displays. Customs/proforma declared goods value may differ from freight payable; compare only fields that should represent the same charge.

11. VALIDATION, AUTHORIZATION, AND TAMPERING

- Test missing, empty, zero, negative, excessive, fractional, malformed, NaN/infinite, and wrong-type values for all financial/weight/dimension settings.
- Test margin -1%, 0%, fractional valid values, values approaching 100% within allowed limits, 100%, and above 100%. Prevent division by zero, overflow, invalid persistence, and misleading successful quotes.
- Test discount/GST/fuel/divisor/step limits against their respective contracts. Negative adjustments or margin values are allowed only if explicitly supported and authorized.
- Test allowed admin/super-admin operations and denied staff/customer/anonymous configuration changes according to actual roles. Test customer/tenant isolation where applicable.
- Tamper with client total, base cost, margin, discount, tax, currency, carrier/service, approval flag, quote ID, quote owner, expiry, and price version. Test direct booking requests without normal UI steps.
- The server must recompute or validate a trusted quote/snapshot and reject unauthorized price changes; it must not accept an arbitrary client final amount.
- Verify configuration and pricing-adjustment audit records identify actor, scope, before/after values, and time where required. Redact credentials and customer personal data from artifacts.

12. REQUIRED DELIVERABLES AND EXIT CRITERIA

Deliver:

1. A feature-to-test coverage matrix with stable test IDs, scenario/setup, expected calculation, actual result, status, evidence link, and relevant source reference.
2. A GLOBAL_MARGIN_PROPAGATION table showing before/after global value, winning override, effective margin, expected quote, actual quote, checkout, stored shipment, settlement, invoice total, and outcome.
3. A precedence/fallback decision table and a list of unresolved business-rule gaps.
4. Runnable regression tests, exact reproduction steps/commands, and execution summaries. Separate old-suite results from newly added coverage.
5. A defect report with severity, expected versus actual amounts, reproduction inputs, supporting screenshots/request-response excerpts/persisted evidence, likely source, and recommended fix.
6. An artifact index and confirmation that test configuration/data was restored or a precise list of remaining test-only changes.

Do not change production business logic to make a failing test pass or weaken assertions to accept a mismatch. Preserve failures and propose fixes separately.

Conclude with: Is a global margin change reflected correctly in the final booked shipment and settlement? Which overrides take precedence, and do fallback and scope isolation work? Are there any paths that bypass the margin floor or accept a stale/tampered price?

Do not declare the pricing module fully verified unless every inventoried requirement has executed evidence, monetary differences reconcile, and all mandatory propagation tests pass. List every failure, blocked case, unsupported claimed feature, and unresolved requirement clearly.
