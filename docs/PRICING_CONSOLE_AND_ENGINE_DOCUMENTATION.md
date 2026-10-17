# UniEx ICMS — Pricing Console & Rate Calculation Engine Documentation

> **Document Version:** 2.4.0  
> **Target Audience:** Product Managers, Operations Admins, Logistics Engineers, QA & Frontend/Backend Developers  
> **Source Modules:**  
> - Frontend: `apps/admin/src/app/(portal)/pricing/page.tsx`, `VendorPricingMasterSection.tsx`, `LiveRateTestBench.tsx`, `PricingRulesPanel.tsx`, `RatesAndZonesPanel.tsx`, `ImportPanel.tsx`, `SystemDefaultsStrip.tsx`  
> - Backend: `backend/app/services/partner_rate_service.py`, `backend/app/services/pricing_service.py`, `backend/app/api/delivery_partners.py`, `backend/app/models/delivery_partner.py`, `backend/app/models/pricing_rule.py`

---

## Table of Contents

1. [Executive Overview & Architecture](#1-executive-overview--architecture)
2. [Pricing Console UI Structure & Component Breakdown](#2-pricing-console-ui-structure--component-breakdown)
   - [2.1 Top Bar, Vendor Switcher & System Defaults Strip](#21-top-bar-vendor-switcher--system-defaults-strip)
   - [2.2 Tab 1: Rates & Zones Master (`RatesAndZonesPanel`)](#22-tab-1-rates--zones-master-ratesandzonespanel)
   - [2.3 Tab 2: Pricing Rules & Overrides (`PricingRulesPanel`)](#23-tab-2-pricing-rules--overrides-pricingrulespanel)
   - [2.4 Tab 3: Rate Card Importer (`ImportPanel`)](#24-tab-3-rate-card-importer-importpanel)
   - [2.5 Interactive Tool: Live Rate Test Bench (`LiveRateTestBench`)](#25-interactive-tool-live-rate-test-bench-liveratetestbench)
3. [Zone & Country Resolution Waterfall](#3-zone--country-resolution-waterfall)
4. [Authoritative Mathematical Pricing Formulas](#4-authoritative-mathematical-pricing-formulas)
   - [4.1 Volumetric & Chargeable Weight Equations](#41-volumetric--chargeable-weight-equations)
   - [4.2 Slab Cost Computation Models (`FLAT`, `PER_KG`, `INCREMENTAL_PER_KG`)](#42-slab-cost-computation-models-flat-per_kg-incremental_per_kg)
   - [4.3 7-Stage End-to-End Billing Pipeline](#43-7-stage-end-to-end-billing-pipeline)
   - [4.4 Derived Partner Pricing Mechanics](#44-derived-partner-pricing-mechanics)
   - [4.5 3% Profit Margin Floor & CEO Approval Gate](#45-3-profit-margin-floor--ceo-approval-gate)
5. [Data Models & Schema Specifications](#5-data-models--schema-specifications)
6. [API Endpoints Reference](#6-api-endpoints-reference)
7. [Comprehensive Step-by-Step Calculation Examples](#7-comprehensive-step-by-step-calculation-examples)

---

## 1. Executive Overview & Architecture

The **UniEx Pricing Console & Authoritative Rate Engine** is an enterprise multi-tenant rate computation system designed for international freight forwarders, couriers, and cross-border 3PLs.

The engine transforms raw destination parameters (country, postal code, dimensions, gross weight, cargo category, declared value) into competitive customer quotes and accurate vendor cost reconciliations.

```
                  ┌──────────────────────────────────────────────┐
                  │           Customer / Admin Booking           │
                  │ (Country, Postal Code, Dimensions, Category) │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │          Weight & Cargo Normalization        │
                  │  - Multi-Box Volumetric: (L*W*H) / Divisor   │
                  │  - Chargeable = max(Actual, Volumetric)      │
                  │  - Min Chargeable Weight Floor Check         │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │       Zone & Remote Area Resolution          │
                  │  1. Scoped Postcode Prefix (Longest match)   │
                  │  2. Scoped Postcode Range (Min-Max)          │
                  │  3. Exact Country / Common Country Aliases   │
                  │  4. Remote Area / ODA Postal Verification    │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │          Base Slab Rate Computation          │
                  │  - FLAT: Ceiling Weight Lookup               │
                  │  - PER_KG: Ranged Bracket / Tier Threshold   │
                  │  - INCREMENTAL_PER_KG: Base + Step Charges   │
                  │  - DERIVED: Multiplier on Reference Carrier  │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │             7-Stage Billing Pipeline         │
                  │  1. Base Rate (Min Cost Floor Gate)          │
                  │  2. Fuel Surcharge (% of Base)               │
                  │  3. Emergency + Commodity Surcharges + AWB   │
                  │  4. Remote Area / ODA + Insurance Fee        │
                  │  5. 18% GST (Tax Subtotal)                   │
                  │  6. Profit Margin Markup: Cost / (1 - M%)    │
                  │  7. Customer Discount & 3% Floor Check       │
                  └──────────────────────┬───────────────────────┘
                                         │
                                         ▼
                  ┌──────────────────────────────────────────────┐
                  │      Multi-Carrier Live Comparison Matrix    │
                  │  (DHL, FedEx, Atlantic, UPS, Aramex Quotes)  │
                  └──────────────────────────────────────────────┘
```

---

## 2. Pricing Console UI Structure & Component Breakdown

The Pricing Console (`/pricing`) is organized into dedicated functional panels that give operations managers granular control over carrier rate cards, zone definitions, surcharge rules, and real-time calculation testing.

### 2.1 Top Bar, Vendor Switcher & System Defaults Strip

- **Vendor Switcher Strip:**
  - Displays all registered delivery partners (`DHL`, `FEDEX`, `ATLANTIC`, `UPS`, `ARAMEX`, custom vendors).
  - Shows vendor pricing mode (`RATE_CARD` or `DERIVED`), status badge (`Active`/`Inactive`), and quick action buttons (`+ Add Vendor`, `Edit`, `Upload Rate Card`).
- **System Defaults Strip (`SystemDefaultsStrip.tsx`):**
  - Displays global platform baselines in an emerald-tinted dashboard strip:
    - **Global GST Baseline:** Default `18%` (GST on taxable freight).
    - **Global Margin Baseline:** Default `22%` profit margin.
    - **Volumetric Divisor:** Default `5000 cm³/kg` (IATA Standard).
    - **Active Carriers & Engine Status:** Real-time indicator of active rating engines.
- **Top-Level Navigation Tabs:**
  1. **Rate Cards & Zones** (`rates`)
  2. **Pricing Rules & Overrides** (`rules`)
  3. **Rate Card Importer** (`import`)
  - **Live Rate Test Bench Action Button:** Triggers the sliding interactive simulation drawer.

---

### 2.2 Tab 1: Rates & Zones Master (`RatesAndZonesPanel.tsx`)

This panel manages the core matrix for the currently active delivery partner.

#### A. Zone Mapping Matrix
- **Search & Filters:** Real-time search across Country, ISO Alpha-2/3 codes, Postcode prefixes, and assigned Zones.
- **Table Columns:**
  - `Match Type`: `COUNTRY`, `POSTCODE_PREFIX`, or `POSTCODE_RANGE`.
  - `Match Value`: The country name (e.g., `United States`), prefix (e.g., `90`), or range (e.g., `10001-10020`).
  - `Scoped Country`: For postcode rules, ensures rules only evaluate within that specific nation.
  - `Service / Mode`: Specific carrier sub-service (e.g., `EXPRESS_WORLDWIDE`, `SELF`, `PRIORITY`).
  - `Assigned Zone`: Carrier zone identifier (e.g., `Zone 1` to `Zone 8`, or `USA-A`).
  - `Actions`: Inline Edit / Delete / Toggle Active.

#### B. Weight Slabs Matrix
- **Weight Brackets & Slab Basis Table:**
  - `Category`: `PARCEL` (Non-Doc) or `DOC` (Document).
  - `Rate Basis`: 
    - `FLAT`: Fixed rate for shipments up to specified weight ceiling.
    - `PER_KG`: Rate multiplied by chargeable weight within bracket.
    - `INCREMENTAL_PER_KG`: Base rate up to threshold + rate per additional step kg.
  - `Weight Bracket`: `From Weight (kg)` — `Up To Weight (kg)`.
  - `Base Rate / Rate (INR)`: Tariff charge in Indian Rupees.
  - `Step (kg)`: Weight increment step (e.g., `0.5 kg` or `1.0 kg`).
  - `Min Charge / Min Weight`: Optional floor charge or minimum chargeable weight for this specific slab.
  - `Validity Window`: `Effective From` and `Effective To` dates for scheduled rate card changes.

---

### 2.3 Tab 2: Pricing Rules & Overrides (`PricingRulesPanel.tsx`)

Organized into 5 sub-chips:

```
[ Surcharges & Rubric ]  [ Global Engine Config ]  [ Destination Lanes ]  [ Customer Rules ]  [ Country Overrides ]
```

1. **Surcharges & Vendor Rubric (`surcharges`):**
   - **Fuel Surcharge (%):** Specific to vendor (e.g., DHL `16%`, FedEx `24.5%`, UPS `26%`).
   - **GST Rate (% Override):** Override global 18% if tax treaty applies.
   - **Margin Rate (% Override):** Custom vendor-level profit margin target.
   - **AWB / Documentation Fee (INR):** Fixed fee per booking (e.g., Atlantic `₹100`).
   - **Minimum Chargeable Weight (kg):** Carrier-enforced floor (e.g., `0.5 kg`).
   - **Minimum Cost Gate (INR):** Carrier base rate threshold.
   - **Per-KG / Percentage Extra Surcharges:** Carrier-specific criteria surcharges.
   - **Emergency / COVID Surcharge:** Per-kg or flat freight add-on.

2. **Global Engine Baseline (`global`):**
   - Global Default Profit Margin (`22%`).
   - Global GST (`18%`).
   - Volumetric Divisor (`5000`).
   - Minimum Margin Floor (`3%` — triggers CEO approval if breached).
   - Commodity Surcharge Defaults:
     - Food & Herbal Surcharge: `₹450` flat.
     - Commercial Invoice Fee: `₹25/kg` (capped at `₹1,500`).
     - Medicine / Prescription Fee: `₹450` flat.
     - Electronics & Battery Fee: `₹350` flat.
     - Insurance Premium Rate: `1.5%` of declared value.

3. **Destination Lanes (`lane`):**
   - Manage regional destination lanes (e.g., `US-EAST`, `EU-CENTRAL`, `GULF-EXPRESS`).
   - Map groups of countries to lanes with dedicated transit-time matrices.

4. **Customer-Specific Rules (`customer`):**
   - Direct contractual pricing per customer account (`User ID`).
   - Flat rate discounts (% off standard quote), custom margin markups, or waived AWB fees.

5. **Country Overrides (`legacy`):**
   - Country-level rate modifiers (e.g., high-risk destination surcharges).

---

### 2.4 Tab 3: Rate Card Importer (`ImportPanel.tsx`)

- **Supported File Formats:** Microsoft Excel (`.xlsx`, `.xls`), PDF carrier tariffs (FedEx South WH format), CSV.
- **Workflow:**
  1. **Upload & Vendor Association:** Choose file and assign to target carrier.
  2. **Dry-Run Analysis:** Parser processes zones and slabs in memory without mutating database.
  3. **Diff & Warning Inspector:** Shows counts of parsed zones, rate slabs, and any unrecognized country aliases or syntax warnings.
  4. **Atomic Commit:** One-click import that cleanly wipes previous tariff slabs and replaces with new version under transaction safety.

---

### 2.5 Interactive Tool: Live Rate Test Bench (`LiveRateTestBench.tsx`)

A drawer simulator for verifying pricing calculations against live database records.

- **Inputs Section:**
  - **Destination:** Searchable country dropdown + destination postal code input.
  - **Box Calculator:** Add multi-box entries with Length, Width, Height (cm) and Actual Weight (kg).
  - **Commodity Toggles:** Document, Commercial Cargo, Food/Spices, Medicine/Pharma, Electronics.
  - **Declared Value & Discounts:** Declared value in INR (computes insurance) and client discount %.
- **Real-Time Output Matrix:**
  - **Computed Weights Summary:** Total Actual Weight, Total Volumetric Weight, Final Chargeable Weight.
  - **Carrier Comparison Cards:** Side-by-side comparison for all active carriers (DHL, Atlantic, FedEx, UPS, Aramex) showing:
    - Base Rate, Fuel Surcharge, Commodity/Emergency Surcharges, AWB Fee, GST, Net Total.
    - Gross Profit Margin (INR and %).
    - **Margin Health Badge:** `GREEN_SAFE` (Margin ≥ 3%) or `RED_MARGIN_RISK` (Triggers CEO approval requirement).
    - Transit Time & Matched Zone Details (Match type, matched code, matched country).

---

## 3. Zone & Country Resolution Waterfall

When resolving a destination for carrier rate calculation, the engine strictly enforces a **4-Tier Scoped Waterfall** inside `partner_rate_service.py::resolve_zone`:

```
┌────────────────────────────────────────────────────────────────────────┐
│ STEP 1: Country-Scoped Postcode Prefix (Longest Prefix Match)          │
│ Example: Country="United States", Postal="90210"                       │
│ Checks prefix "90210", "9021", "902", "90", "9" against US rules.    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ (If no prefix matched)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ STEP 2: Country-Scoped Postcode Range (Numeric Range)                  │
│ Example: Numeric postal 10005 inside range "10001-10020" for USA.      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ (If no range matched)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ STEP 3: Exact Country & Common Alias Match                             │
│ - Exact: "United States" -> match_value="united states"                │
│ - Alias: "USA", "US", "America" -> resolves "United States"            │
│ - Alias: "UK", "Great Britain", "England" -> resolves "United Kingdom" │
│ - Alias: "UAE", "Dubai", "Emirates" -> resolves "United Arab Emirates" │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ (If no exact/alias match)
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ STEP 4: Fuzzy Substring Fallback Match (Length > 3)                    │
│ Matches customer-entered strings (e.g. "Republic of Korea" -> "korea") │
└────────────────────────────────────────────────────────────────────────┘
```

> **Critical Safety Guarantee:** A postal code rule for *Germany* (e.g. `01067`) can **never** trigger for an *Indian* pincode (`600042`) because all prefix and range queries are strictly scoped by the destination country candidates.

---

## 4. Authoritative Mathematical Pricing Formulas

### 4.1 Volumetric & Chargeable Weight Equations

For a shipment consisting of $N$ individual parcels/boxes:

$$\text{Volumetric Weight}_i (\text{kg}) = \frac{\text{Length}_i (\text{cm}) \times \text{Width}_i (\text{cm}) \times \text{Height}_i (\text{cm})}{\text{Volumetric Divisor (typically 5000)}}$$

$$\text{Total Actual Weight} = \sum_{i=1}^{N} \text{Actual Weight}_i$$

$$\text{Total Volumetric Weight} = \sum_{i=1}^{N} \text{Volumetric Weight}_i$$

$$\text{Preliminary Chargeable Weight} = \max\left(\text{Total Actual Weight},\, \text{Total Volumetric Weight}\right)$$

$$\text{Final Chargeable Weight} = \max\left(\text{Preliminary Chargeable Weight},\, \text{Min Chargeable Weight Ceiling}\right)$$

*Standard minimum chargeable weight is $0.5\text{ kg}$.*

---

### 4.2 Slab Cost Computation Models

Once the zone and chargeable weight ($W_c$) are resolved, the base vendor cost is determined using one of three rate bases:

#### 1. `FLAT` Rate Basis (Ceiling Matrix)
Used by standard express carriers (DHL / FedEx express matrices). The slab array is sorted ascending by `upto_weight_kg`.

$$\text{Selected Slab} = \min \left\{ S \in \text{Slabs} \mid W_c \le S.\text{upto\_weight\_kg} \right\}$$

$$\text{Base Cost} = \max\left(S.\text{rate},\, S.\text{min\_charge}\right)$$

*If $W_c$ exceeds the highest flat slab and an `INCREMENTAL_PER_KG` slab exists, the incremental formula takes over for the excess weight.*

---

#### 2. `PER_KG` Rate Basis (Tiered / Bracket Matrix)
Used by Atlantic Courier and wholesale cargo forwarders. Supports ranged brackets $(W_{\text{from}}, W_{\text{upto}}]$ or tiered threshold levels.

$$\text{Effective Weight} = \max\left(W_c,\, S.\text{min\_weight\_kg}\right)$$

$$\text{Base Cost} = \max\left(\text{Effective Weight} \times S.\text{rate},\, S.\text{min\_charge}\right)$$

---

#### 3. `INCREMENTAL_PER_KG` Rate Basis (Step Function)
Used for heavy shipments exceeding standard matrix limits:

$$\text{Excess Weight} = W_c - W_{\text{base}}$$

$$\text{Number of Steps} = \left\lceil \frac{\text{Excess Weight}}{\text{Step Size (e.g. 0.5 or 1.0)}} \right\rceil$$

$$\text{Base Cost} = \text{Base Rate} + \left(\text{Number of Steps} \times \text{Step Size} \times \text{Incremental Rate per kg}\right)$$

---

### 4.3 7-Stage End-to-End Billing Pipeline

The authoritative billing pipeline (`calculate_courier_bill` in `pricing_service.py`) calculates the final customer quotation through seven rigorous stages:

```
[Effective Base] ──> [Subtotal 1: +Fuel] ──> [Subtotal 2: +Surcharges+AWB] ──> [Subtotal 3: +GST] ──> [Gross Rate: /(1-M%)] ──> [Customer Total: -Discount]
```

#### Stage 1: Effective Base Rate Gating
$$\text{Base Rate}_{\text{eff}} = \max\left(\text{Base Slab Cost},\, \text{Carrier Min Cost Gate}\right)$$

#### Stage 2: Fuel Surcharge Calculation
$$\text{Fuel Surcharge} = \text{round}\left(\text{Base Rate}_{\text{eff}} \times \frac{\text{Fuel Percentage}}{100},\, 2\right)$$
$$\text{Subtotal}_1 = \text{Base Rate}_{\text{eff}} + \text{Fuel Surcharge}$$

#### Stage 3: Commodity, Emergency & Operational Surcharges
$$\text{Emergency Surcharge} = \text{round}(\text{COVID / Emergency Fee},\, 2)$$
$$\text{Commercial Fee} = \begin{cases} \min(W_c \times 25.00,\, 1500.00) & \text{if Commercial Cargo} \\ 0.00 & \text{otherwise} \end{cases}$$
$$\text{Food/Herbal Surcharge} = \begin{cases} 450.00 & \text{if Food/Herbal Item} \\ 0.00 & \text{otherwise} \end{cases}$$
$$\text{Medicine Surcharge} = \begin{cases} 450.00 & \text{if Prescription/Pharma} \\ 0.00 & \text{otherwise} \end{cases}$$
$$\text{Electronics Surcharge} = \begin{cases} 350.00 & \text{if Battery/Electronics} \\ 0.00 & \text{otherwise} \end{cases}$$
$$\text{Remote Area Surcharge (ODA)} = \text{round}(\text{Postal ODA Fee},\, 2)$$
$$\text{Insurance Fee} = \begin{cases} \text{round}\left(\text{Declared Value} \times \frac{1.5}{100},\, 2\right) & \text{if Declared Value} > 0 \\ 0.00 & \text{otherwise} \end{cases}$$
$$\text{Criteria % Surcharge} = \text{round}\left(\text{Base Rate}_{\text{eff}} \times \frac{\text{Criteria Percentage}}{100},\, 2\right)$$
$$\text{Criteria Per-Kg Surcharge} = \text{round}(W_c \times \text{Per-Kg Surcharge Rate},\, 2)$$

$$\text{Total Surcharges} = \sum \text{Surcharges}$$
$$\text{Taxable Subtotal (Subtotal}_2\text{)} = \text{round}(\text{Subtotal}_1 + \text{Emergency Surcharge} + \text{AWB Fee} + \text{Total Surcharges},\, 2)$$

#### Stage 4: Tax Calculation (GST 18%)
$$\text{GST Rate} = \frac{\text{Configured GST (typically 18.0\%)}}{100}$$
$$\text{GST Amount} = \text{round}(\text{Subtotal}_2 \times \text{GST Rate},\, 2)$$
$$\text{Landed Cost (Subtotal}_3\text{)} = \text{round}(\text{Subtotal}_2 + \text{GST Amount},\, 2)$$

#### Stage 5: Profit Margin Markup (Gross Rate)
Profit margin is calculated as a true margin on selling price (Gross Margin Markup Model):

$$\text{Margin Divisor} = 1.0 - \frac{\text{Profit Margin Percentage (typically 22\%)}}{100}$$

$$\text{Gross Rate} = \text{round}\left(\frac{\text{Landed Cost (Subtotal}_3\text{)}}{\text{Margin Divisor}},\, 2\right)$$

#### Stage 6: Customer Discount & Final Price
$$\text{Discount Amount} = \text{round}\left(\text{Gross Rate} \times \frac{\text{Discount Percentage}}{100},\, 2\right)$$
$$\text{Final Customer Price} = \text{round}(\text{Gross Rate} - \text{Discount Amount},\, 2)$$

#### Stage 7: Realized Gross Margin Accounting
$$\text{Realized Margin INR} = \text{round}(\text{Final Customer Price} - \text{Subtotal}_2,\, 2)$$
$$\text{Realized Margin \%} = \text{round}\left(\frac{\text{Realized Margin INR}}{\text{Final Customer Price}} \times 100,\, 2\right)$$

---

### 4.4 Derived Partner Pricing Mechanics

For carriers without independent rate cards (e.g., `UPS`, `ARAMEX`), their base cost is computed dynamically from a reference partner (e.g., `DHL`):

$$\text{Derived Base Cost} = \text{round}\left(\text{Reference Partner Base Cost} \times \text{Derived Multiplier},\, 2\right)$$

*Example:*
- Reference DHL Base Cost = `₹3,200.00`
- UPS Multiplier = `0.92` (Configured 8% discount against DHL cost)
- UPS Base Cost = `₹3,200.00 × 0.92 = ₹2,944.00`

---

### 4.5 3% Profit Margin Floor & CEO Approval Gate

To prevent catastrophic negative margins or accidental under-pricing:

$$\text{Margin Floor Threshold} = 3.0\%$$

$$\text{Requires CEO Approval} = \begin{cases} \text{TRUE (RED\_MARGIN\_RISK)} & \text{if Realized Margin \%} < 3.0\% \\ \text{FALSE (GREEN\_SAFE)} & \text{if Realized Margin \%} \ge 3.0\% \end{cases}$$

---

## 5. Data Models & Schema Specifications

```
                     ┌──────────────────────────────┐
                     │       DeliveryPartner        │
                     │  - code (PK, e.g. "DHL")     │
                     │  - pricing_mode              │
                     │  - fuel_percentage           │
                     │  - gst_percentage            │
                     │  - margin_percentage         │
                     │  - awb_fee, min_cost         │
                     └──────┬────────────────┬──────┘
                            │ 1              │ 1
                            │                │
                            ▼ *              ▼ *
            ┌──────────────────────┐   ┌──────────────────────┐
            │     PartnerZone      │   │   PartnerRateSlab    │
            │  - partner_code (FK) │   │  - partner_code (FK) │
            │  - match_type        │   │  - zone              │
            │  - match_value       │   │  - category (DOC/PAR)│
            │  - zone (e.g. "4")   │   │  - rate_basis        │
            │  - country           │   │  - from_weight_kg    │
            │  - service           │   │  - upto_weight_kg    │
            │                      │   │  - rate, base_rate   │
            │                      │   │  - min_charge        │
            └──────────────────────┘   └──────────────────────┘
```

### Table 1: `delivery_partners`
| Column | Type | Description |
|---|---|---|
| `code` | `VARCHAR` (PK) | Unique carrier code (`DHL`, `FEDEX`, `ATLANTIC`, `UPS`, `ARAMEX`) |
| `name` | `VARCHAR` | Full partner brand name |
| `pricing_mode` | `VARCHAR` | `RATE_CARD` (Direct tariff tables) or `DERIVED` (Formula multiplier) |
| `derived_multiplier` | `FLOAT` | Multiplier when mode is `DERIVED` (e.g., `0.92`) |
| `derived_reference` | `VARCHAR` | Reference carrier code (e.g., `DHL`) |
| `fuel_percentage` | `FLOAT` | Carrier fuel surcharge percentage |
| `gst_percentage` | `FLOAT` | Override GST % for this partner |
| `margin_percentage` | `FLOAT` | Override margin % for this partner |
| `awb_fee` | `FLOAT` | Fixed documentation/AWB charge in INR |
| `min_chargeable_weight_kg` | `FLOAT` | Enforced floor weight (e.g., `0.5`) |
| `min_cost` | `FLOAT` | Floor base rate in INR |
| `is_active` | `BOOLEAN` | Controls partner visibility in engine |

### Table 2: `partner_zones`
| Column | Type | Description |
|---|---|---|
| `id` | `INTEGER` (PK) | Auto-increment identifier |
| `partner_code` | `VARCHAR` (FK) | Reference to `delivery_partners.code` |
| `match_type` | `VARCHAR` | `COUNTRY`, `POSTCODE_PREFIX`, or `POSTCODE_RANGE` |
| `match_value` | `VARCHAR` | Country name, postal prefix (e.g., `90`), or range (`10001-10020`) |
| `country` | `VARCHAR` | Scoped destination country for postcode-level rules |
| `service` | `VARCHAR` | Carrier sub-service mode |
| `zone` | `VARCHAR` | Target zone string (`Zone 1`, `4`, `USA-A`) |
| `is_active` | `BOOLEAN` | Active status flag |

### Table 3: `partner_rate_slabs`
| Column | Type | Description |
|---|---|---|
| `id` | `INTEGER` (PK) | Auto-increment identifier |
| `partner_code` | `VARCHAR` (FK) | Reference to `delivery_partners.code` |
| `zone` | `VARCHAR` | Matching carrier zone identifier |
| `category` | `VARCHAR` | `PARCEL` or `DOC` |
| `rate_basis` | `VARCHAR` | `FLAT`, `PER_KG`, or `INCREMENTAL_PER_KG` |
| `from_weight_kg` | `FLOAT` | Lower weight threshold |
| `upto_weight_kg` | `FLOAT` | Upper weight ceiling |
| `rate` | `FLOAT` | Tariff charge in INR |
| `base_rate` | `FLOAT` | Base charge for step functions |
| `base_weight_kg` | `FLOAT` | Base weight threshold for step functions |
| `increment_step_kg` | `FLOAT` | Increment step quantum (e.g., `0.5 kg` or `1.0 kg`) |
| `min_charge` | `FLOAT` | Minimum floor charge in INR |
| `effective_from` | `DATETIME` | Scheduled tariff activation date |
| `effective_to` | `DATETIME` | Scheduled tariff expiration date |

---

## 6. API Endpoints Reference

### Rate Calculation Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/pricing/calculate` | Public/Customer calculation across all active carriers |
| `POST` | `/api/pricing/admin-calculate` | Detailed breakdown with audit trail, cost, and margin health |
| `GET` | `/api/pricing/config` | Retrieves global pricing engine baseline parameters |
| `PUT` | `/api/pricing/config` | Updates global pricing baseline parameters |

### Delivery Partner & Rate Card Endpoints
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/delivery-partners/` | Lists all delivery partners with active status |
| `POST` | `/api/delivery-partners/` | Creates a new delivery partner |
| `GET` | `/api/delivery-partners/{code}` | Gets detailed partner profile and surcharge rubric |
| `PUT` | `/api/delivery-partners/{code}` | Updates partner surcharges, margins, and fees |
| `DELETE` | `/api/delivery-partners/{code}` | Removes partner profile and associated slabs |
| `GET` | `/api/delivery-partners/{code}/zones` | Lists zone routing rules with pagination and filters |
| `POST` | `/api/delivery-partners/{code}/zones` | Creates single or batch zone rules |
| `GET` | `/api/delivery-partners/{code}/slabs` | Lists weight slabs with pagination and filters |
| `POST` | `/api/delivery-partners/{code}/slabs` | Creates weight slabs |
| `POST` | `/api/delivery-partners/{code}/import-rate-card` | Multipart upload for Excel/PDF rate card import |

---

## 7. Comprehensive Step-by-Step Calculation Examples

### Example 1: Standard DHL Express Document
- **Shipment:** 1 Envelope to **London, United Kingdom (EC1A 1BB)**
- **Dimensions:** $30 \times 20 \times 1\text{ cm}$, Actual Weight: $0.3\text{ kg}$
- **Cargo Type:** Document (`is_document = True`)
- **Partner Config (DHL):** Fuel: $16\%$, Margin: $22\%$, GST: $18\%$

```
1. Volumetric Weight  = (30 * 20 * 1) / 5000 = 0.12 kg
2. Chargeable Weight  = max(0.3, 0.12, 0.5 min_floor) = 0.50 kg
3. Zone Resolution    = "United Kingdom" -> Zone 4
4. Slab Lookup (DOC)  = Zone 4 DOC 0.5kg -> Base Cost = ₹1,250.00
5. Fuel Surcharge     = ₹1,250.00 * 16% = ₹200.00
6. Subtotal 1         = ₹1,250.00 + ₹200.00 = ₹1,450.00
7. Surcharges / AWB   = ₹0.00
8. Taxable Subtotal 2 = ₹1,450.00
9. GST (18%)          = ₹1,450.00 * 18% = ₹261.00
10. Landed Cost (Sub3)= ₹1,450.00 + ₹261.00 = ₹1,711.00
11. Gross Rate        = ₹1,711.00 / (1 - 0.22) = ₹1,711.00 / 0.78 = ₹2,193.59
12. Final Quote       = ₹2,193.59
13. Margin Realized   = ₹2,193.59 - ₹1,450.00 = ₹743.59 (33.89% - GREEN_SAFE)
```

---

### Example 2: Heavy Commercial Shipment with Foodstuffs & Insurance
- **Shipment:** 2 Boxes to **New York, United States (10001)**
  - Box 1: $40 \times 30 \times 25\text{ cm}$, Actual: $6.0\text{ kg}$
  - Box 2: $40 \times 30 \times 25\text{ cm}$, Actual: $6.5\text{ kg}$
- **Cargo Type:** Commercial Invoice + Dry Spices/Foodstuffs
- **Declared Value:** $₹50,000.00$
- **Partner Config (DHL):** Fuel: $16\%$, Margin: $22\%$, GST: $18\%$

```
1. Volumetric Box 1   = (40 * 30 * 25) / 5000 = 6.0 kg
2. Volumetric Box 2   = (40 * 30 * 25) / 5000 = 6.0 kg
3. Total Actual       = 6.0 + 6.5 = 12.5 kg
4. Total Volumetric   = 6.0 + 6.0 = 12.0 kg
5. Chargeable Weight  = max(12.5, 12.0) = 12.50 kg
6. Zone Resolution    = "United States" -> Zone 5
7. Slab Lookup        = Zone 5 PARCEL 12.5kg -> Base Cost = ₹8,450.00
8. Fuel Surcharge     = ₹8,450.00 * 16% = ₹1,352.00
9. Subtotal 1         = ₹8,450.00 + ₹1,352.00 = ₹9,802.00
10. Surcharges:
    - Commercial Fee  = min(12.5 * ₹25.00, ₹1,500.00) = ₹312.50
    - Food/Herbal     = ₹450.00
    - Insurance Fee   = ₹50,000.00 * 1.5% = ₹750.00
    - Total Surcharges= ₹312.50 + ₹450.00 + ₹750.00 = ₹1,512.50
11. Taxable Subtotal 2= ₹9,802.00 + ₹1,512.50 = ₹11,314.50
12. GST (18%)         = ₹11,314.50 * 18% = ₹2,036.61
13. Landed Cost (Sub3)= ₹11,314.50 + ₹2,036.61 = ₹13,351.11
14. Gross Rate        = ₹13,351.11 / 0.78 = ₹17,116.81
15. Final Quote       = ₹17,116.81
16. Margin Realized   = ₹17,116.81 - ₹11,314.50 = ₹5,802.31 (33.89% - GREEN_SAFE)
```

---

## 8. Summary & Best Practices

1. **Deterministic Resolution:** Always ensure countries have exact names or known aliases configured in `partner_zones`.
2. **Rate Card Expiry Management:** Utilize `effective_from` and `effective_to` on `partner_rate_slabs` to stage future tariff adjustments without breaking historical audits.
3. **Margin Safety:** The platform will flag any price quote with `< 3%` margin as `RED_MARGIN_RISK` requiring manager approval.
4. **Air Waybill Fee:** Ensure fixed fees like Atlantic's `₹100 AWB Fee` are maintained in `delivery_partners.awb_fee`.
