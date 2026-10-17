# 📘 UniEx Admin Portal — Rate Calculator & Vendor Pricing Management Guide

> **URL:** `http://localhost:3001/pricing`  
> **Location in Navigation:** **RATE CALCULATOR** $\rightarrow$ **Rate Calculator / Vendors**  
> **Source Component:** [`apps/admin/src/app/(portal)/components/VendorPricingMasterSection.tsx`](file:///d:/dropwing/uniex/Uniex/apps/admin/src/app/%28portal%29/components/VendorPricingMasterSection.tsx)

---

## Table of Contents

1. [Executive Overview](#1-executive-overview)
2. [Top Header & Global Actions](#2-top-header--global-actions)
   - [Upload Rate Card (from PC)](#21-upload-rate-card-from-pc)
   - [Add New Vendor](#22-add-new-vendor)
3. [Vendor Selector & Navigation Bar](#3-vendor-selector--navigation-bar)
4. [Vendor Overview & Status Card](#4-vendor-overview--status-card)
5. [The 5 Configuration Tabs (Deep Dive)](#5-the-5-configuration-tabs-deep-dive)
   - [Tab 1: Weight Slabs & Base Tariff](#tab-1-weight-slabs--base-tariff)
   - [Tab 2: Country & Zone Map](#tab-2-country--zone-map)
   - [Tab 3: Fuel, GST & Margins (Pricing Rubric)](#tab-3-fuel-gst--margins-pricing-rubric)
   - [Tab 4: Zone Surcharges & Override Rules](#tab-4-zone-surcharges--override-rules)
   - [Tab 5: Bulk Rate Sheet Import](#tab-5-bulk-rate-sheet-import)
6. [Live Rate Test Bench](#6-live-rate-test-bench)
7. [The Rate Engine Pipeline (How Calculations Work)](#7-the-rate-engine-pipeline-how-calculations-work)
8. [Related Sub-Pages under Rate Calculator](#8-related-sub-pages-under-rate-calculator)

---

## 1. Executive Overview

The **Vendor Rate Management** section (`/pricing`) is the central control room for UniEx's multi-carrier pricing engine. As an international freight aggregator, UniEx contracts with global and domestic logistics providers (including **DHL Express, FedEx, UPS, Aramex, Atlantic Courier**, and **Trackon/TV**).

This section empowers pricing managers, finance controllers, and operations leads to:
- Configure base carrier tariffs, weight brackets, and rate slabs.
- Map global destination countries and postal codes to courier-specific pricing zones.
- Adjust operational surcharges (Fuel index %, COVID/Emergency, AWB/docket fees, per-KG charges).
- Set statutory taxes (GST) and UniEx profit margins.
- Import official vendor rate cards (Excel spreadsheets, PDFs, or CSVs) with dry-run previews.
- Run real-time price simulations using the **Live Rate Test Bench** before exposing quotes to public customers or sales reps.

---

## 2. Top Header & Global Actions

At the top of the page, the header introduces the section and provides two primary action buttons:

### 2.1 Upload Rate Card (from PC)
*Button with green background and upload icon.*

Opens an interactive modal enabling administrators to upload official vendor rate sheets directly from their local computer.

- **Target Courier Selector:** Choose a specific vendor (e.g., *DHL Express Worldwide*, *FedEx*, *Atlantic Courier*) or select `All Courier Vendors (Master Rate Guide .md)` for multi-vendor imports.
- **Drag & Drop Dropzone:** Accepts `.xlsx`, `.xls`, `.pdf`, `.csv`, `.md`, and `.markdown`.
- **Dry-Run Preview:** Performs automated schema parsing and calculates total zones and rate slabs found *without* writing changes to the database. Displays warnings for unmapped countries or ambiguous weight brackets.
- **Commit Import:** Writes the verified slabs and zone mappings directly to production database tables (`partner_rate_slabs`, `partner_zones`).

### 2.2 Add New Vendor
*Button with dark brand styling (`+ Add New Vendor`).*

Allows registering a brand-new courier partner in the ICMS system:
1. **Vendor Code:** Unique alphanumeric identifier (e.g., `BLUEDART`, `DPD`, `EMIRATES_POST`). Automatically converted to uppercase.
2. **Vendor Display Name:** Customer- and admin-facing label (e.g., *"Blue Dart International"*).
3. **Pricing Mode:**
   - **`RATE_CARD` (Own Rate Card):** The vendor has its own standalone rate sheet with custom weight slabs and zones.
   - **`DERIVED` (Derived off Reference Carrier):** The vendor's base pricing is calculated by multiplying another carrier's rate by a factor (e.g., Aramex derived from DHL base tariff $\times$ 0.92).

---

## 3. Vendor Selector & Navigation Bar

Directly beneath the header, a horizontal pill menu displays all registered delivery partners:

```
[ Aramex Priority Express (ARAMEX) ]  [ Atlantic Courier (ATLANTIC) ]  [ DHL Express Worldwide (DHL) ]  [ FedEx International (FEDEX) ]  [ TV (TV) ]  [ UPS Express (UPS) ]  [ ⟳ Refresh ]
```

- **Active Vendor Pill:** Highlighted in deep forest green with elevated shadow.
- **Carrier Code Badge:** Displays the internal code (`DHL`, `FEDEX`, etc.).
- **Inactive Indicator:** A red dot appears next to vendors currently disabled in the rating engine.
- **Refresh Button:** Re-syncs the vendor list and active zone/slab counts from the backend API.

---

## 4. Vendor Overview & Status Card

When a vendor is selected, the top summary card displays its operational status and quick actions:

1. **Vendor Title & Badges:** Displays official name, code, and pricing mode (`Own Rate Card` vs `Derived off DHL`).
2. **Metrics Summary:**
   - **Zones Configured:** Total geographic zones mapped for this vendor (e.g., `12`).
   - **Weight Slabs:** Total tariff rows currently active in the database (e.g., `450`).
   - **Status:** **Active** (green) or **Disabled** (red).
3. **Action Buttons:**
   - **`Edit Details`:** Modify vendor display name, pricing mode, or reference carrier.
   - **`Delete`:** Permanently removes the vendor and all associated slabs, zones, and rules (with confirmation safety prompt).
   - **`Active in Engine` Checkbox:** Instantly toggles whether this carrier is returned to customers during portal booking, public rate calculators, and CRM quotations.

---

## 5. The 5 Configuration Tabs (Deep Dive)

The main panel contains 5 dedicated configuration tabs:

```
[ ☰ Weight Slabs & Base Tariff ] [ 🌐 Country & Zone Map ] [ % Fuel, GST & Margins ] [ ⚙ Zone Surcharges ] [ ⬆ Bulk Rate Sheet Import ]
```

---

### Tab 1: Weight Slabs & Base Tariff
**Purpose:** Manage the core freight cost matrix charged by the vendor.

#### Features & Controls:
1. **Search & Filter Bar:** Quickly filter slabs by zone number, weight, or cargo category (e.g., typing `"Zone 4"` or `"DOC"`).
2. **Slab List Table:**
   - **Zone Badge:** Highlights the zone number (e.g., `Zone 1`, `Zone 7`).
   - **Weight Range:** Displays lower and upper boundaries (e.g., `0.5 – 1.0 kg` or `Up to 0.5 kg`).
   - **Category & Service:** Specifies cargo type (`PARCEL`, `DOC`, `CLOTHING`, `ELECTRONICS`) and service tier.
   - **Base Tariff Rate (₹):** The purchase cost charged by the carrier.
   - **Rate Basis:**
     - `FLAT`: Fixed total price for the entire slab (typical for weights under 20 kg).
     - `PER_KG`: Rate multiplied by total chargeable weight (typical for heavy cargo, e.g. 21–300 kg).
     - `INCREMENTAL_PER_KG`: Base slab rate + per-kg add-on for each additional 0.5 kg.
   - **Delete Action:** Trash icon to remove individual obsolete slabs.
3. **Add New Weight Rate Slab Form:**
   - **Zone:** Target zone identifier (e.g., `4`).
   - **From Weight (kg):** Minimum weight in slab (e.g., `10.0`).
   - **Up to Weight (kg):** Maximum weight in slab (e.g., `20.0`).
   - **Vendor Rate (₹):** Cost tariff in Indian Rupees.
   - **Rate Basis Selector:** `FLAT`, `PER_KG`, or `INCREMENTAL_PER_KG`.
   - **Category Selector:** `PARCEL`, `DOC`, `CLOTHING`, `ELECTRONICS`, `OTHER`.
   - **Validation:** Enforces `Up to Weight > From Weight`, positive numbers, and mandatory zone.

---

### Tab 2: Country & Zone Map
**Purpose:** Connect global destination countries or postal codes to the vendor's internal pricing zones.

#### Features & Controls:
1. **Search Country Bar:** Real-time filter across hundreds of mapped destinations.
2. **Mapped Destination List:**
   - Destination name (e.g., *United States*, *United Kingdom*, *Czech Republic*).
   - Match type indicator (`COUNTRY`, `POSTCODE_PREFIX`, or `POSTCODE_RANGE`).
   - Assigned zone pill (e.g., `Zone 3`, `Zone 5`).
   - Delete button to unmap destinations.
3. **Map New Destination Form:**
   - **Match Type Selector:**
     - `COUNTRY`: Maps an entire nation (e.g., `Germany` $\rightarrow$ Zone 4).
     - `POSTCODE_PREFIX`: Maps specific regional prefixes (e.g., US ZIP `902*` or UK `SW1*`).
     - `POSTCODE_RANGE`: Maps postal code ranges for remote area definitions.
   - **Destination Value:** Country name or postal code prefix.
   - **Zone Number:** Vendor zone integer (e.g., `3`).
   - **Service (Optional):** Restricts mapping to specific express or economy products.
   - **Instant Feedback:** Success alerts confirm successful database writes.

---

### Tab 3: Fuel, GST & Margins (Pricing Rubric)
**Purpose:** Define all cost add-ons, statutory taxes, and UniEx commercial profit margins for the active carrier.

#### Form Fields & Definitions:

| Parameter | Type | Default / Example | Purpose |
| :--- | :--- | :--- | :--- |
| **Fuel Surcharge %** | Percentage | `22.0%` (Aramex), `24.5%` (FedEx) | Applied dynamically to base freight tariff based on monthly aviation fuel indices. |
| **GST %** | Percentage | `18%` (if left blank) | Statutory Indian Goods & Services Tax applied on total freight + surcharges. |
| **AWB Fee (₹)** | Fixed (₹) | `₹100` | Mandatory docket / documentation / Air Waybill generation fee. |
| **COVID / Emergency Surcharge (₹)** | Fixed (₹) | `₹0` or `₹50` | Emergency contingency surcharge per shipment. |
| **Percentage Surcharge %** | Percentage | `0.0%` | Additional overhead or handling percentage. |
| **Per-KG Surcharge (₹)** | Rate (₹/kg) | `₹0.00` | Extra handling surcharge per gross kilogram. |
| **Min Chargeable Weight Gate (KG)** | Weight (kg) | `0.5 kg` | Minimum billable weight floor. Shipments under this are billed at this floor. |
| **Min Cost Gate (₹)** | Currency (₹) | `₹450` | Hard price floor. No shipment can be billed below this baseline cost. |
| **Configured Gross Margin %** | Percentage | `22.0%` | UniEx's markup percentage to guarantee commercial profitability. |

- **Save Pricing Rubric Button:** Validates all fields (ranges 0–100%, non-negative values) and commits updates via `deliveryPartnersApi.update()`.

---

### Tab 4: Zone Surcharges & Override Rules
**Purpose:** Apply localized surcharges or custom margins to specific high-cost, remote, or competitive zones without affecting global carrier settings.

#### Features & Controls:
- **Zone Selector:** Choose specific zone (e.g., Zone 8 — Rest of World / Remote Islands).
- **Zone Percentage Surcharge (%):** Extra percentage applied only for this zone.
- **Zone Per-KG Surcharge (₹):** Extra per-kg fee for remote/island routing.
- **Zone Margin Override (%):** Override default gross margin (e.g., increase from 22% to 30% for difficult delivery lanes).
- **Existing Rules List:** Table displaying all active zone overrides with quick delete controls.

---

### Tab 5: Bulk Rate Sheet Import
**Purpose:** Upload comprehensive carrier rate card documents (Excel spreadsheets or CSVs) to populate or replace rate matrices in bulk.

#### Controls:
1. **Dry-Run Preview Button:** Parses the selected spreadsheet, matches columns, and outputs a diagnostic log (total zones detected, total weight slabs parsed, warnings for unmapped rows). **Does not touch live data.**
2. **Import & Commit Rate Card Button:** Parses and writes verified slabs and zones directly into production.
3. **Import Result Diagnostic Box:**
   - Displays number of zones imported.
   - Displays number of rate slabs imported.
   - Outlines any warnings (e.g., unsupported format, skipped empty rows).

---

## 6. Live Rate Test Bench

Located in the **right-hand side panel**, the **Live Rate Test Bench** is an essential diagnostic and operational tool for testing rate calculations against live database tables.

```
┌────────────────────────────────────────────────┐
│ 🧮 Live Rate Test Bench                        │
│ Test live output across configured vendors    │
├────────────────────────────────────────────────┤
│ Destination Country: [ United States        ▾] │
│ Weight (kg):         [ 2.5                  ] │
│ Category:            [ Documents            ▾] │
│                                                │
│ [ ✨ Calculate Live Test Rate ]                │
├────────────────────────────────────────────────┤
│ Engine Rate Outputs:                           │
│ • DHL Express Worldwide: ₹2,450                │
│ • Aramex Priority Express: ₹1,890              │
│ • FedEx International:   ₹2,120                │
└────────────────────────────────────────────────┘
```

### How to Use the Test Bench:
1. **Select Destination Country:**
   - Use the **Searchable Dropdown** featuring over 60 popular destinations (USA, UK, UAE, Canada, Australia, Germany, France, etc.).
   - Or click **`Custom / Type other`** to test any niche destination (e.g., *Iceland*, *Monaco*, *Madagascar*).
2. **Enter Weight (kg):** Type any dead or volumetric weight (e.g., `0.5`, `2.5`, `15.0`).
3. **Select Category:** `Documents`, `Parcel`, `Clothing`, `Electronics`.
4. **Click "Calculate Live Test Rate":** Sends a test payload to `/api/v1/pricing/quote`.
5. **Review Breakdown Cards:**
   - Displays all responding active couriers side-by-side.
   - Shows **Base Tariff**, **Fuel Surcharge**, **Estimated Transit Days**, and **Total Landed Price**.
   - Verifies that margins and fuel indices are calculating accurately.

---

## 7. The Rate Engine Pipeline (How Calculations Work)

Every rate produced in the Test Bench and customer portals follows this 5-stage pricing formula:

$$\text{Chargeable Weight} = \max\left(\text{Dead Weight}, \frac{L \times W \times H}{5000}\right)$$

```
Step 1: Zone & Slab Resolution
  Destination Country ➔ Resolved Carrier Zone
  Chargeable Weight   ➔ Resolved Rate Slab (Flat or Per-KG)
  = Base Freight Tariff (Subject to min_cost floor)

Step 2: Fuel Surcharge
  Base Freight × Fuel Surcharge %
  = Net Freight Subtotal

Step 3: Add-on Surcharges
  + AWB / Docket Fee
  + COVID / Emergency Surcharge
  + Commodity Surcharge (if Food, Medicine, Electronics, etc.)
  + Remote Area Surcharge (if applicable)
  = Total Taxable Freight

Step 4: GST (Goods & Services Tax)
  Total Taxable Freight × 18% (or vendor GST override)
  = Total Landed Cost

Step 5: UniEx Commercial Margin & Protection
  Total Landed Cost / (1 - Margin %)
  = Final Customer Quoted Price
```

---

## 8. Related Sub-Pages under Rate Calculator

In the admin navigation sidebar under **RATE CALCULATOR**, four additional specialized subpages complement this master page:

1. **Global Config (`/pricing/global-config`):**
   - System-wide defaults: baseline gross profit margin %, standard GST (18%), safety floor protection thresholds (e.g., 3% minimum margin below which manager approval is triggered).
2. **Country Overrides (`/pricing/country-overrides`):**
   - High-competition or strategic lane adjustments (e.g., lower margins on US/UK lanes, higher safety buffers on African/Latin American lanes).
3. **Customer Rules (`/pricing/customer-rules`):**
   - Tiered discounts and agreed contract tariffs for specific corporate or B2B accounts.
4. **Lane Rates (Legacy) (`/pricing/lane-rates`):**
   - Point-to-point city-pair rates for legacy domestic routes or specialized freight charters.

---

### Summary Checklist for Pricing Administrators

- [ ] Ensure the vendor is toggled **"Active in Engine"** when ready for live quotes.
- [ ] Map all primary destination countries in **Tab 2** before activating.
- [ ] Set **Fuel %** in **Tab 3** at the start of each calendar month.
- [ ] Verify rate output in the **Live Rate Test Bench** before publishing quotes to customers.
