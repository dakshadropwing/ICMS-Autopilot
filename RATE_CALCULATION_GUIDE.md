# 📦 UniEx — Complete Rate, Bill & Interest Calculation Guide

> **Source:** Compiled from all documents in the `jaswant` branch — `Pricing_Architecture.md`, `DHL ALL IN RATES 2026ABROAD.xlsx`, `atlantic of Gros Rate 15th July 2026.xlsx`, `prd.txt`, and `README.md`.

---

## Table of Contents

1. [Overview — How Pricing Works](#1-overview--how-pricing-works)
2. [Step 1 — Weight Calculation](#2-step-1--weight-calculation)
3. [Step 2 — Zone Lookup](#3-step-2--zone-lookup)
4. [Step 3 — Base Rate Lookup](#4-step-3--base-rate-lookup)
5. [Step 4 — The 4-Step Formula (Full Bill Calculation)](#5-step-4--the-4-step-formula-full-bill-calculation)
6. [Step 5 — Advanced Business Rules](#6-step-5--advanced-business-rules)
7. [DHL All-In Rate Card (2026)](#7-dhl-all-in-rate-card-2026)
8. [Atlantic Gross Rate Card (July 2026)](#8-atlantic-gross-rate-card-july-2026)
9. [DHL Zone Reference Table](#9-dhl-zone-reference-table)
10. [Worked Examples](#10-worked-examples)
11. [Payment & Billing Summary](#11-payment--billing-summary)

---

## 1. Overview — How Pricing Works

UniEx uses a **4-step layered pricing engine** based on the legacy `rateselect.php` logic and the Master Blueprint v2.0. The final bill is **not** a flat rate — it is built up from the following layers:

```
Base Rate (from rate card)
  + Fuel Surcharge
  + Emergency / COVID Surcharge (if applicable)
  + 18% GST
  + Profit Margin / Discount
= Final Customer Price
```

The engine also uses a **Zone-based architecture** — prices are never mapped per country directly. Instead, each country maps to a Zone, and each Zone has its own rate slab.

---

## 2. Step 1 — Weight Calculation

Before looking up any rate, the system calculates which weight to charge. There are **two types of weight**:

### A. Actual Weight
The physical weight of the parcel in kilograms.

### B. Volumetric (Dimensional) Weight
Used when a large but light parcel would occupy more space than its actual weight suggests.

```
Volumetric Weight (kg) = (Length × Width × Height in cm) / 5000
```

> **Rule:** The system always charges whichever is **higher** — actual weight or volumetric weight.

### Weight Slabs (how the rate table is queried)

| Type | Example | Lookup Method |
|---|---|---|
| Document (light) | 0.5 kg, 1.0 kg, 1.5 kg, 2.0 kg | Exact flat slab match |
| Non-document / Heavy | 2.5 kg, 10 kg, 25 kg | Exact or range match (`10to20`) |

**Range match SQL logic (for heavy weights):**
```sql
SELECT price FROM price
WHERE 25 BETWEEN SUBSTRING_INDEX(weight, 'to', 1)
             AND SUBSTRING_INDEX(weight, 'to', -1)
-- Then: final_price = base_price x actual_weight
```

---

## 3. Step 2 — Zone Lookup

Every destination country is assigned to a **Zone number** by carrier. The zone determines which price column to use.

### How the lookup works:
1. Customer selects a **destination country** (e.g., "United States")
2. System queries the `country` table → gets `cno` (Country ID)
3. System queries the `zone` table using `cno` + `carrier_id` → gets **Zone Number**
4. Zone number is used to find the column in the rate card

### DHL Zone Examples (from `DHL ALL IN RATES 2026ABROAD.xlsx`):

| Country | Zone |
|---|---|
| UAE | Zone 1 |
| Bangladesh, Bhutan, Maldives, Nepal, Sri Lanka | Zone 1 |
| Singapore, Malaysia, Hong Kong, Thailand | Zone 2 |
| China | Zone 3 |
| Saudi Arabia, Bahrain, Oman, Pakistan, Qatar, Kuwait, Jordan | Zone 4 |
| Japan, Philippines, Indonesia, Cambodia, Vietnam, Myanmar, Brunei | Zone 5 |
| New Zealand, Papua New Guinea | Zone 6 |
| UK, Germany, France, Italy, Spain, Austria, Belgium, Netherlands, Switzerland, Poland, Romania, Hungary, etc. | Zone 7 |
| Greece, Bulgaria, Turkey, Norway, Sweden, Finland, Denmark, Ireland, Israel, Cyprus, etc. | Zone 8 |
| USA (Guam, Puerto Rico), Canada, Mexico | Zone 9 |
| USA (Continental) | Zone 12 |
| Latin America (Brazil, Argentina, Chile, Colombia, etc.) | Zone 10 |
| Remote/Restricted countries (Afghanistan, Iran, Iraq, etc.) | Zone 11 |
| Egypt, Ghana, South Africa, Nigeria, Kenya, Sudan, Tanzania, Uganda | Zone 13 |
| Australia | Zone 14 |

---

## 4. Step 3 — Base Rate Lookup

Once zone and weight are known, the base rate is fetched from the **rate card tables**.

### DHL Rate Card Structure:
- **Sheet 1:** `DHL ALL IN RATES` — split into two sections:
  - Documents up to 2.0 kg
  - Non-documents from 0.5 kg and Documents from 2.5 kg

### Sample DHL Rates (INR, All-In, 2026):

#### Documents (up to 2.0 kg)

| KG | Zone 1 | Zone 2 | Zone 3 | Zone 4 | Zone 5 | Zone 7 | Zone 9 | Zone 12 (USA) | Zone 13 | Zone 14 (AUS) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0.5 | 2,191 | 2,073 | 2,550 | 2,268 | 3,167 | 2,707 | 2,914 | 2,906 | 4,503 | 2,903 |
| 1.0 | 2,742 | 2,728 | 3,010 | 2,739 | 3,882 | 3,135 | 3,360 | 3,311 | 5,418 | 3,568 |
| 1.5 | 3,156 | 3,185 | 3,604 | 3,153 | 4,530 | 3,565 | 3,581 | 3,652 | 6,412 | 4,207 |
| 2.0 | 3,565 | 3,636 | 4,193 | 3,559 | 5,174 | 3,995 | 4,009 | 3,989 | 7,404 | 4,849 |

#### Non-Documents / Documents > 2.5 kg

| KG | Zone 1 | Zone 2 | Zone 3 | Zone 4 | Zone 5 | Zone 7 | Zone 9 | Zone 12 (USA) | Zone 13 | Zone 14 (AUS) |
|---|---|---|---|---|---|---|---|---|---|---|
| 0.5 | 2,268 | 2,253 | 2,550 | 2,407 | 3,003 | 2,726 | 2,999 | 2,960 | 5,128 | 3,065 |
| 1.0 | 2,739 | 2,701 | 3,103 | 2,703 | 3,709 | 3,153 | 3,410 | 3,329 | 6,375 | 3,170 |
| 2.0 | 3,674 | 3,691 | 4,196 | 3,286 | 5,087 | 4,013 | 4,182 | 4,014 | 8,359 | 4,330 |
| 5.0 | 6,043 | 6,182 | 7,003 | 5,884 | 7,529 | 7,331 | 7,113 | 6,832 | 13,956 | 7,249 |
| 10.0 | 10,541 | 10,761 | 11,822 | 10,279 | 12,477 | 12,381 | 11,680 | 11,309 | 24,040 | 12,005 |
| 20.0 | 25,562 | 23,565 | 20,727 | 20,757 | 22,621 | 17,933 | 22,621 | 19,208 | 58,016 | 19,856 |
| 30.0 | 30,964 | 31,906 | 31,159 | 25,455 | 30,031 | 23,893 | 28,966 | 28,791 | 1,05,037 | 29,128 |

> **Note:** These are already "All-In" rates (fuel surcharge is pre-included by DHL). The UniEx engine still applies GST and margin on top.

---

## 5. Step 4 — The 4-Step Formula (Full Bill Calculation)

This is the core engine logic from `rateselect.php`. Applied **in order**.

---

### Step A — Fuel Surcharge

```
fuel_surcharge = ROUND( (base_price / 100) x fuel_percent )
subtotal_1     = base_price + fuel_surcharge
```

- `fuel_percent` is fetched from the `pricesetting` table per carrier.
- Varies by carrier and is updated periodically.

**Example:** If base rate = 5,000 and fuel % = 25%
```
fuel_surcharge = ROUND(5000 / 100 x 25) = ROUND(1250) = 1,250
subtotal_1     = 5,000 + 1,250 = 6,250
```

> Note: DHL's published "All-In" rates already include fuel surcharge. For DHL, Step A may already be embedded in the base rate.

---

### Step B — Emergency / COVID Surcharge

```
covid_surcharge = covid_base + ( (covid_base / 100) x fuel_percent )
subtotal_2      = subtotal_1 + covid_surcharge
```

- If no COVID surcharge applies for that zone, `subtotal_2 = subtotal_1`.
- The fuel % is **also applied to the COVID surcharge itself**.

**Example:** If covid_base = 500, fuel % = 25%
```
covid_surcharge = 500 + (500 / 100 x 25) = 500 + 125 = 625
subtotal_2      = 6,250 + 625 = 6,875
```

---

### Step C — GST (Goods & Services Tax)

> **GST is hardcoded at 18%** — this is mandated by Indian tax law and never changes.

```
tax        = (subtotal_2 / 100) x 18
subtotal_3 = subtotal_2 + tax
```

**Example (continuing from above):**
```
tax        = (6,875 / 100) x 18 = 1,237.50
subtotal_3 = 6,875 + 1,237.50 = 8,112.50
```

---

### Step D — Profit Margin & Discounts

The final quote applies a **profit margin** to get the **Gross Rate** and then optionally a **discount** to get the **Customer Rate**.

```
gross_rate    = subtotal_3 x (1 + margin_percent / 100)
customer_rate = gross_rate x (1 - discount_percent / 100)
```

> **3% Hard Floor Rule:** If discount reduces margin below 3%, the transaction requires **manual CEO approval**.

**Example (margin = 22%, discount = 10%):**
```
gross_rate    = 8,112.50 x 1.22 = 9,897.25
customer_rate = 9,897.25 x 0.90 = 8,907.52
```

---

### Full Calculation Summary (Single Formula View)

```
Final Bill = ((Base Rate + Fuel Surcharge + Emergency Surcharge) x 1.18) x (1 + Margin%) x (1 - Discount%)
```

---

## 6. Step 5 — Advanced Business Rules

### Rule A — The 22% Markup (Mode 1: Economy, Duty-Included)

For **duty-included** shipments, **duty must never be marked up by 22%**. Only the freight portion is marked up.

```
markup_base = all_in_rate - duty_component - recoverable_vendor_gst
protected   = MAX(markup_base x 1.22,  markup_base + 1200,  markup_base + 150/kg)
final_cost  = protected + duty_component + DUTY_HANDLING_FEE_INR
```

### Rule B — Vendor GST (Input Tax Credit)

Vendor GST paid to the carrier is a **recoverable Input Tax Credit (ITC)**. It is **excluded from the markup base** to avoid double-taxing the customer (i.e., avoid charging 18% on top of an amount that already has GST built in).

```
markup_base = all_in_rate - duty_component - vendor_gst_paid
```

### Rule C — 3% Margin Floor

At both **quote time and checkout time**, a hard margin floor is enforced:

```
if realized_margin < 3%:
    BLOCK transaction
    Require manual CEO approval
```

---

## 7. DHL All-In Rate Card (2026)

**File:** `DHL ALL IN RATES 2026ABROAD.xlsx`
**Service:** DHL Express Worldwide (Time Definite)
**Currency:** INR (Indian Rupees)
**Includes:** All-in rates (fuel surcharge pre-included by DHL)

### Key facts:
- Covers **14 zones** across all international destinations
- Two separate tables: **Documents** (up to 2 kg) vs **Non-Documents** (from 0.5 kg)
- Weight slabs in 0.5 kg increments up to 20 kg, then 1 kg increments up to 30 kg

### Rate Escalation Logic (per zone, Non-Documents):
- Each 0.5 kg increment adds roughly 350–800 depending on zone
- Zone 8 (Europe with surcharge) has the steepest per-kg rate
- Zone 11 (restricted/remote) is the most expensive after 10 kg

---

## 8. Atlantic Gross Rate Card (July 2026)

**File:** `atlantic of Gros Rate 15th July 2026.xlsx`
**Currency:** INR per kg
**Sheets in file:**

| Sheet Name | Contents |
|---|---|
| Sheet1 | Main country-wise gross rates (USA, Africa, Indian Ocean) |
| Australia Self Remote | Remote area rates for Australia |
| New Zealand Self Remote | Remote area rates for New Zealand |
| CANADA ZONE | Canada zone-specific rates |
| SG DHL REMOTE | Singapore via DHL remote surcharges |
| SG FEDEX REMOTE | Singapore via FedEx remote surcharges |

### USA Premium Ground Rates (Duty Paid / No Tariff):

> Note: Food items, medicines, and herbal items are NOT ALLOWED.
> Max box weight: 22 kg. AWB charges: 100 per AWB.
> Billing: One Box = One AWB (average billing).

| Zone | Service | Rate (6+ kg) | Rate (11+ kg) | Rate (16+ kg) | Rate (21+ kg) |
|---|---|---|---|---|---|
| Zone 2 (UP2) | Premium Ground | 875/kg | 760/kg | 715/kg | 700/kg |
| Zone 3 (UP3) | Premium Ground | 875/kg | 760/kg | 730/kg | 715/kg |
| Zone 4 (UP4) | Premium Ground | 875/kg | 760/kg | 740/kg | 730/kg |
| Zone 5 (UP5) | Premium Ground | 875/kg | 780/kg | 760/kg | 750/kg |
| Zone 6 (UP6) | Premium Ground | 875/kg | 810/kg | 790/kg | 780/kg |
| Zone 7 (UP7) | Premium Ground | 915/kg | 845/kg | 820/kg | 810/kg |
| Zone 8 (UP8) | Premium Ground | 935/kg | 875/kg | 855/kg | 830/kg |

### African / Island Country Gross Rates (INR per kg):

| Country | Mode | Rate (up to 5 kg) | Rate (6+ kg) |
|---|---|---|---|
| Mauritius | SELF (Celero EXP) | 355 | 355 |
| Ghana | SELF (Duty Extra) | 500 | 480 |
| Kenya | SELF (Duty Extra) | 325 | 325 |
| Kenya | DUTY PAID | 620 | 620 |
| Nigeria | SELF (Duty Extra) | 390 | 390 |
| Nigeria | DUTY PAID | 890 | 890 |
| Zambia | SELF (Duty Extra) | 400 | 400 |
| Tanzania | SELF (Duty Extra) | 340 | 340 |
| Uganda | SELF (Duty Extra) | 400 | 400 |
| Zimbabwe | SELF (Duty Extra) | 440 | 430 |
| Seychelles | SELF (Duty Extra) | 725 | 725 |
| Madagascar | SELF (Duty Extra) | 765 | 625 |
| Malawi | SELF (Duty Extra) | 625 | 560 |
| Mozambique | SELF (Duty Extra) | 570 | 535 |
| Mayotte / Reunion Island | SELF (Duty Extra) | 855 | 785 |

> South Africa — Service currently SUSPENDED.
> Comoros — Service currently SUSPENDED.

---

## 9. DHL Zone Reference Table

Full country-to-zone mapping from the `ZONE LIST` sheet:

| Region | Countries | DHL Zone |
|---|---|---|
| South Asia (Nearby) | UAE, Bangladesh, Bhutan, Maldives, Nepal, Sri Lanka | 1 |
| South East Asia | Singapore, Malaysia, Hong Kong, Thailand | 2 |
| China | China (CN) | 3 |
| Middle East | Saudi Arabia, Bahrain, Oman, Kuwait, Qatar, Jordan, Pakistan | 4 |
| Far East / SE Asia | Japan, Philippines, Indonesia, Vietnam, Cambodia, Myanmar, Laos, Brunei, Taiwan, Macau, Timor-Leste | 5 |
| Pacific | New Zealand, Papua New Guinea | 6 |
| Western Europe | UK, Germany, France, Italy, Spain, Netherlands, Belgium, Austria, Switzerland, Poland, Romania, Hungary, Portugal, Denmark, Sweden, Finland | 7 |
| Eastern/Northern Europe | Greece, Bulgaria, Turkey, Norway, Iceland, Cyprus, Israel, Belarus, Slovenia, Croatia, Ireland, Malta, Gibraltar | 8 |
| North America (non-continental) | USA (Guam, Puerto Rico, Northern Mariana Islands), Canada, Mexico | 9 |
| Latin America | Brazil, Argentina, Chile, Colombia, Peru, Ecuador, Bolivia, Venezuela, Caribbean countries | 10 |
| Remote/Restricted | Afghanistan, Iran, Iraq, Libya, Syria, North Korea, Tajikistan, Turkmenistan, Mongolia, and 50+ others | 11 |
| USA (Continental) | USA (US) | 12 |
| Africa (Major) | Egypt, Ghana, South Africa, Nigeria, Kenya, Sudan, Tanzania, Uganda, Mozambique, Mauritius | 13 |
| Australia | Australia (AU) | 14 |

---

## 10. Worked Examples

### Example 1 — Document to UK (Zone 7), 1 kg via DHL

```
1. Weight        : 1 kg (document)
2. Zone          : 7 (United Kingdom)
3. Base Rate     : 3,135 (from DHL All-In sheet, fuel already included)
4. Fuel Surcharge: Already in DHL All-In rate = 0
5. COVID Surcharge: 0
6. Before GST    : 3,135
7. GST (18%)     : 3,135 x 0.18 = 564.30
8. After GST     : 3,135 + 564.30 = 3,699.30
9. Margin (22%)  : 3,699.30 x 0.22 = 813.85
10. Gross Rate   : 3,699.30 + 813.85 = 4,513.15
11. Discount 10% : 4,513.15 x 0.90 = 4,061.84
```

**Final Customer Bill = ~4,062 INR**

---

### Example 2 — Non-Document Package to USA (Zone 12), 5 kg via DHL

```
1. Weight        : 5 kg (non-document)
2. Zone          : 12 (USA Continental)
3. Base Rate     : 6,832 (from DHL All-In sheet)
4. Fuel Surcharge: Included in DHL All-In = 0
5. COVID Surcharge: 0
6. Before GST    : 6,832
7. GST (18%)     : 6,832 x 0.18 = 1,229.76
8. After GST     : 6,832 + 1,229.76 = 8,061.76
9. Margin (22%)  : 8,061.76 x 0.22 = 1,773.59
10. Gross Rate   : 8,061.76 + 1,773.59 = 9,835.35
11. Discount 10% : 9,835.35 x 0.90 = 8,851.82
```

**Final Customer Bill = ~8,852 INR**

---

### Example 3 — Atlantic: Package to Kenya (Duty Extra), 8 kg

```
1. Weight         : 8 kg
2. Carrier        : Atlantic (SELF mode, Duty Extra)
3. Rate           : 325/kg (for 6+ kg bracket)
4. Base           : 8 x 325 = 2,600
5. AWB Charge     : 100
6. Subtotal       : 2,700
7. GST (18%)      : 2,700 x 0.18 = 486
8. After GST      : 2,700 + 486 = 3,186
9. Margin (22%)   : 3,186 x 0.22 = 700.92
10. Gross Rate    : 3,186 + 700.92 = 3,886.92
```

> Note: Duty charges will be extra and billed separately at destination.

**Final UniEx Bill = ~3,887 INR + Local Duty at destination**

---

### Example 4 — Volumetric Weight Scenario

```
Package dimensions : 40 cm x 30 cm x 20 cm
Actual weight      : 2 kg

Volumetric weight  = (40 x 30 x 20) / 5000
                   = 24,000 / 5000
                   = 4.8 kg

Chargeable weight  = MAX(2, 4.8) = 4.8 kg
                   → Rounded up to next slab = 5.0 kg
```

The system will look up rates for **5 kg**, not 2 kg.

---

## 11. Payment & Billing Summary

### Payment Methods Supported

| Method | Details |
|---|---|
| UPI | PhonePe, Google Pay, Paytm, etc. |
| Credit Card | Via Razorpay |
| Debit Card | Via Razorpay |
| Net Banking | Via Razorpay |
| Wallet | Via Razorpay |

### Bill Components (What Appears on Invoice)

| Line Item | Basis |
|---|---|
| Base Freight | Rate card x chargeable weight |
| Fuel Surcharge | % of base (carrier-specific, from pricesetting table) |
| Emergency Surcharge | Flat per zone (if applicable, also has fuel% applied) |
| Remote Area Surcharge | If destination is a remote pin code |
| AWB / Documentation Charges | 100 per AWB (Atlantic carrier) |
| Duty Handling Fee | Fixed in INR (for duty-included shipments) |
| GST | 18% on total freight (mandatory, hardcoded) |
| **Total Freight** | Sum of all above |
| Discount (if applicable) | % off gross rate |
| **Amount Payable** | Final customer-facing amount |

### Refund Policy
- Refunds are processed through Razorpay
- Tracked via payment transaction ID
- Reflected in customer portal under Payment History

---

## Quick Reference Cheat Sheet

```
CHARGEABLE WEIGHT  = MAX(Actual Weight, Volumetric Weight)
VOLUMETRIC WEIGHT  = (L x W x H in cm) / 5000

FUEL SURCHARGE     = ROUND((Base / 100) x Fuel%)
COVID SURCHARGE    = Covid_Base + (Covid_Base / 100 x Fuel%)
GST                = 18% of (Base + Fuel + Covid)

GROSS RATE         = (Base + Fuel + Covid + GST) x (1 + Margin%)
CUSTOMER RATE      = Gross Rate x (1 - Discount%)

MARGIN FLOOR       = 3% minimum (CEO approval required if below)
DUTY MARKUP RULE   = Apply 22% markup ONLY on freight, NEVER on duty
VENDOR GST         = Excluded from markup base (it is recoverable ITC)
```

---

*Document auto-generated from the `jaswant` branch of the UniEx ICMS repository.*
*Sources: `Pricing_Architecture.md`, `DHL ALL IN RATES 2026ABROAD.xlsx`, `atlantic of Gros Rate 15th July 2026.xlsx`, `prd.txt`, `README.md`*
