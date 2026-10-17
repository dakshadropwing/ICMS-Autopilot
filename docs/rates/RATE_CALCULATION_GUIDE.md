# 📦 UniEx — Complete Rate, Bill & Pricing Engine Calculation Guide

> **Source:** Compiled and verified against authoritative production assets in UniEx ICMS — `DHL ALL IN RATES 2026ABROAD.xlsx`, `atlantic of Gros Rate 15th July 2026.xlsx`, `FedEx South WHJune 16, 2026.pdf`, `carrier_data_raw.py`, `pricing_service.py`, `partner_rate_service.py`, `Pricing_Architecture.md`, and Master System Blueprint v2.0.

---

## Table of Contents

1. [Overview — How Pricing Works & System Architecture](#1-overview--how-pricing-works--system-architecture)
2. [Step 1 — Weight Calculation & Rounding Slabs](#2-step-1--weight-calculation--rounding-slabs)
3. [Step 2 — Carrier-Specific Zone Resolution](#3-step-2--carrier-specific-zone-resolution)
4. [Step 3 — Authoritative Base Rate Lookup (DHL & Rate Cards)](#4-step-3--authoritative-base-rate-lookup-dhl--rate-cards)
5. [Step 4 — The Full Billing Formula & Surcharges (Steps A–E)](#5-step-4--the-full-billing-formula--surcharges-steps-ae)
6. [Step 5 — Advanced Business Rules, Floors & Privacy Safeguards](#6-step-5--advanced-business-rules-floors--privacy-safeguards)
7. [Carrier Rate Card & Integration Directory](#7-carrier-rate-card--integration-directory)
8. [Atlantic Gross Rate Card (July 2026) — Verified Multi-Tier Brackets](#8-atlantic-gross-rate-card-july-2026--verified-multi-tier-brackets)
9. [DHL Zone Reference Master Table](#9-dhl-zone-reference-master-table)
10. [Worked End-to-End Examples](#10-worked-end-to-end-examples)
11. [Payment, Invoicing & Billing Summary](#11-payment-invoicing--billing-summary)
12. [Quick Reference Cheat Sheet](#12-quick-reference-cheat-sheet)

---

## 1. Overview — How Pricing Works & System Architecture

UniEx operates as an international shipping aggregator and logistics coordinator. The core rate calculation engine evaluates live vendor tariff tables, adds dynamic surcharges and mandatory taxes, and protects operational profitability via configurable gross margins and hard floor protections.

The final customer invoice is **never** a naive flat markup. It is built up through a layered 5-stage pricing pipeline:

```
Step A: Base Carrier Rate (Subject to partner min_cost gate floor)
  + Carrier Fuel Surcharge (0% for DHL All-In/Atlantic, 24.5% FedEx, 26.0% UPS, 22.0% Aramex)
= Subtotal 1 (Net Freight)

Step B: Add-on Surcharges
  + Emergency / COVID Surcharge (including fuel % on COVID base)
  + Carrier AWB / Documentation Fee (e.g. ₹100 for Atlantic)
  + Percentage Criteria Surcharges
  + Per-KG Surcharges
  + Commodity Surcharges:
      * Commercial (CSB-V): ₹25/kg (capped at ₹1,500)
      * Food / Herbal: ₹450 flat
      * Medicine / Pharmaceuticals: ₹450 flat
      * Electronics / Batteries: ₹350 flat
      * Remote Area Surcharge: Resolved via dynamic postal verification
      * Value Insurance: 1.5% of declared parcel value
= Subtotal 2 (Total Taxable Freight & Fees)

Step C: GST (Goods & Services Tax)
  + 18% GST (Standard statutory tax applied across Subtotal 2; supports partner override)
= Subtotal 3 (Total Landed Cost)

Step D: Commercial Margin & Discount
  + Gross Margin (Default 22%, configurable per partner, zone rule, or customer rule)
= Gross Protected Price
  - Customer Discount % (Direct promo or customer-specific agreement)
= Final Customer Quoted Price

Step E: Profitability & Margin Floor Validation
  * Realized Margin % = ((Final Price - Subtotal 2) / Final Price) × 100
  * If Realized Margin < 3.0%: Transaction flagged as RED_MARGIN_RISK requiring CEO approval.
```

The system uses a **Carrier-Specific Zone Architecture**: shipping rates are never hardcoded per country name directly. Destination countries and postal codes resolve to vendor-specific zones (e.g., DHL Zones 1–14, Atlantic UP2–UP8, FedEx Zones A–H).

---

## 2. Step 1 — Weight Calculation & Rounding Slabs

Before looking up any carrier rate card, the engine calculates the **Chargeable Weight**.

### A. Actual Weight
The gross physical scale weight of the parcel in kilograms.

### B. Volumetric (Dimensional) Weight
Reflects space occupied in cargo holds. Calculated per box using the IATA standard volumetric divisor:

$$\text{Volumetric Weight (kg)} = \frac{\text{Length (cm)} \times \text{Width (cm)} \times \text{Height (cm)}}{5000}$$

> **Multi-Box Rule:** For multi-piece shipments, the engine calculates volumetric weight **per individual box**, takes `MAX(actual, volumetric)` for each box, and sums the results:
> $$\text{Total Chargeable Weight} = \max\left(\sum_{i=1}^{n} \max(\text{actual}_i, \text{volumetric}_i), 0.5\right)$$

### Weight Slabs & Rounding Rules:
- **Documents ($\le$ 2.0 kg):** Evaluated against exact document slabs: `0.5 kg`, `1.0 kg`, `1.5 kg`, `2.0 kg`.
- **Non-Documents ($\le$ 20.0 kg):** Rounded **up to next 0.5 kg increment** (e.g., $4.1\text{ kg} \rightarrow 4.5\text{ kg}$, $4.8\text{ kg} \rightarrow 5.0\text{ kg}$).
- **Non-Documents (20.1 to 30.0 kg):** Rounded **up to next 1.0 kg increment** (e.g., $20.2\text{ kg} \rightarrow 21.0\text{ kg}$).
- **Heavy Parcels (> 30.0 kg):** Extrapolated beyond the 30 kg matrix ceiling using the per-kg incremental rate:
  $$\text{Base Rate} = \text{Rate}_{30\text{kg}} + (\text{Rate}_{30\text{kg}} - \text{Rate}_{29\text{kg}}) \times (\text{Weight} - 30)$$

---

## 3. Step 2 — Carrier-Specific Zone Resolution

Every carrier defines distinct zone groups. A single country may be Zone 7 in DHL, Zone 4 in Atlantic, and Zone D in FedEx.

### Resolution Hierarchy:
1. **Postal Code Prefix / Range Match (Highest Priority):** Remote suburban postcodes or specific territories override standard country zones.
2. **Normalized Country Match:** Canonical country names and ISO codes (`USA`, `US`, `GB`, `UK`, `AE`, `UAE`, `DE`).
3. **Substring / Alias Resolution:** Handles variations (e.g., "United States of America", "Great Britain").

### DHL Express Major Zone Allocations:

| Region | Countries / Territories | DHL Zone |
|---|---|:---:|
| South Asia (Nearby) | UAE, Bangladesh, Bhutan, Maldives, Nepal, Sri Lanka | **Zone 1** |
| South East Asia | Singapore, Malaysia, Hong Kong, Thailand | **Zone 2** |
| East Asia (China) | China (CN) | **Zone 3** |
| Middle East | Saudi Arabia, Bahrain, Oman, Kuwait, Qatar, Jordan, Pakistan | **Zone 4** |
| Far East & Pacific Rim | Japan, Philippines, Indonesia, Vietnam, Cambodia, Myanmar, Brunei, Taiwan, Macau | **Zone 5** |
| Pacific Islands | New Zealand, Papua New Guinea | **Zone 6** |
| Western Europe | United Kingdom, Germany, France, Italy, Spain, Netherlands, Belgium, Austria, Switzerland, Poland, Romania, Hungary, Portugal, **Denmark, Sweden** | **Zone 7** |
| Eastern & Northern Europe | Greece, Bulgaria, Turkey, Norway, Iceland, Cyprus, Israel, **Finland**, Slovenia, Croatia, Ireland, Malta | **Zone 8** |
| North America (Non-Continental) | Canada, Mexico, USA Offshore (Guam, Puerto Rico, Virgin Islands) | **Zone 9** |
| Latin America & Caribbean | Brazil, Argentina, Chile, Colombia, Peru, Ecuador, Bolivia, Venezuela | **Zone 10** |
| Remote & Restricted | Afghanistan, Iran, Iraq, Libya, Syria, North Korea, CIS States | **Zone 11** |
| USA Continental | United States (Continental 48 States) | **Zone 12** |
| Africa (Major Hubs) | Egypt, Ghana, South Africa, Nigeria, Kenya, Sudan, Tanzania, Uganda, Mauritius, Mozambique | **Zone 13** |
| Australia | Australia (AU) | **Zone 14** |

---

## 4. Step 3 — Authoritative Base Rate Lookup (DHL & Rate Cards)

### DHL Express Worldwide Published Rates (INR, All-In Base)

> **Note:** DHL published tariff figures are "All-In" (base air freight + pre-integrated carrier fuel). UniEx applies statutory GST (18%), add-on surcharges, and profit margin on top.

#### Documents (Up to 2.0 kg)

| KG | Zone 1 | Zone 2 | Zone 3 | Zone 4 | Zone 5 | Zone 7 (UK/EU) | Zone 9 (CA) | Zone 12 (USA) | Zone 13 (AFR) | Zone 14 (AUS) |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **0.5** | 2,191 | 2,073 | 2,550 | 2,268 | 3,167 | 2,707 | 2,914 | 2,906 | 4,503 | 2,903 |
| **1.0** | 2,742 | 2,728 | 3,010 | 2,739 | 3,882 | 3,135 | 3,360 | 3,311 | 5,418 | 3,568 |
| **1.5** | 3,156 | 3,185 | 3,604 | 3,153 | 4,530 | 3,565 | 3,581 | 3,652 | 6,412 | 4,207 |
| **2.0** | 3,565 | 3,636 | 4,193 | 3,559 | 5,174 | 3,995 | 4,009 | 3,989 | 7,404 | 4,849 |

#### Non-Documents / Parcels (From 0.5 kg to 30.0 kg)

| KG | Zone 1 | Zone 2 | Zone 3 | Zone 4 | Zone 5 | Zone 7 (UK/EU) | Zone 9 (CA) | Zone 12 (USA) | Zone 13 (AFR) | Zone 14 (AUS) |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **0.5** | 2,268 | 2,253 | 2,550 | 2,407 | 3,003 | 2,726 | 2,999 | 2,960 | 5,128 | 3,065 |
| **1.0** | 2,739 | 2,701 | 3,103 | 2,703 | 3,709 | 3,153 | 3,410 | 3,329 | 6,375 | 3,170 |
| **2.0** | 3,674 | 3,691 | 4,196 | 3,286 | 5,087 | 4,013 | 4,182 | 4,014 | 8,359 | 4,330 |
| **5.0** | 6,043 | 6,182 | 7,003 | 5,884 | 7,529 | 7,331 | 7,113 | 6,832 | 13,956 | 7,249 |
| **10.0** | **14,511** | **14,914** | **15,677** | **10,739** | **13,474** | **9,738** | **10,175** | **9,688** | **21,838** | **11,288** |
| **20.0** | **25,562** | **23,565** | **20,727** | **20,757** | **22,621** | **17,933** | **19,239** | **19,208** | **32,932** | **19,856** |
| **30.0** | **30,964** | **31,906** | **31,159** | **25,455** | **30,031** | **23,893** | **28,966** | **28,791** | **52,035** | **29,128** |

*(Rates extracted directly from production sheet `DHL ALL IN RATES 2026ABROAD.xlsx` and database seed).*

---

## 5. Step 4 — The Full Billing Formula & Surcharges (Steps A–E)

The authoritative calculation sequence in `pricing_service.py` is executed sequentially:

### Step A — Base Rate Floor & Fuel Surcharge
```python
effective_base_rate = max(base_rate, partner.min_cost)
fuel_surcharge = round((effective_base_rate / 100.0) * fuel_percent, 2)
subtotal_1 = effective_base_rate + fuel_surcharge
```
- For **DHL** and **Atlantic**: `fuel_percent = 0.0` (included in base).
- For **FedEx**: `fuel_percent = 24.5%`.
- For **UPS**: `fuel_percent = 26.0%`.
- For **Aramex**: `fuel_percent = 22.0%`.
- For **DPD**: `fuel_percent = 18.0%`.

### Step B — COVID, AWB & Value-Add Surcharges
```python
# COVID / Emergency Surcharge includes fuel % on the base fee
covid_surcharge = round(covid_base + ((covid_base / 100.0) * fuel_percent), 2) if covid_base > 0 else 0.0

# Partner Documentation / AWB Fee
awb_charge = partner.awb_fee  # e.g., 100 INR for Atlantic

# Criteria Surcharges (Partner Zone Rules)
pct_surcharge_val = round((effective_base_rate / 100.0) * percentage_surcharge, 2)
pkg_surcharge_val = round(chargeable_weight * per_kg_surcharge, 2)

# Commodity Surcharges
commercial_surcharge = round(min(chargeable_weight * 25.0, 1500.0), 2) if is_commercial else 0.0
food_herbal_surcharge = 450.0 if is_food_herbal else 0.0
medicine_surcharge = 450.0 if is_medicine else 0.0
electronics_surcharge = 350.0 if is_electronics else 0.0
remote_area_surcharge = postal_verification_fee  # Resolved via postal database

# Parcel Value Insurance (1.5% of declared value)
insurance_fee = round((declared_value * 1.5) / 100.0, 2) if declared_value > 0 else 0.0

total_surcharges = round(commercial_surcharge + food_herbal_surcharge + medicine_surcharge + 
                         electronics_surcharge + remote_area_surcharge + insurance_fee + 
                         pct_surcharge_val + pkg_surcharge_val, 2)

subtotal_2 = round(subtotal_1 + covid_surcharge + awb_charge + total_surcharges, 2)
```

### Step C — Goods & Services Tax (GST)
```python
# Statutory 18% GST (or partner-level override) applied to Subtotal 2
gst_rate = partner.gst_percentage or config.gst_percentage or 18.0
gst_amount = round(subtotal_2 * (gst_rate / 100.0), 2)
subtotal_3 = round(subtotal_2 + gst_amount, 2)
```

### Step D — Profit Margin & Customer Discount
```python
# Gross Protected Price
margin_percent = customer_rule.margin or zone_rule.margin or partner.margin or config.margin_percentage or 22.0
gross_rate = round(subtotal_3 * (1.0 + margin_percent / 100.0), 2)

# Customer Discount
discount_percent = max(req.discount_percentage, customer_rule.discount or 0.0)
customer_rate = round(gross_rate * (1.0 - discount_percent / 100.0), 2)
discount_amount = round(gross_rate - customer_rate, 2)
```

### Step E — Realized Margin & 3% Floor Safeguard
```python
# Realized Margin is calculated against actual landed costs (Subtotal 2)
margin_amount = round(customer_rate - subtotal_2, 2)
realized_margin_pct = round((margin_amount / customer_rate) * 100.0, 2) if customer_rate > 0 else 0.0

needs_ceo_approval = realized_margin_pct < config.min_margin_floor_pct  # 3.0% floor
margin_badge = "RED_MARGIN_RISK" if needs_ceo_approval else "GREEN_SAFE"
```

---

## 6. Step 5 — Advanced Business Rules, Floors & Privacy Safeguards

### Rule A — The 22% Freight-Only Markup (Duty Exemption)
For duty-inclusive/DDP shipments, **import duty and taxes must NEVER receive commercial markup**. The 22% margin applies strictly to freight and documentation handling:
$$\text{Markup Base} = \text{All-In Rate} - \text{Destination Duty} - \text{Recoverable Vendor GST}$$
$$\text{Final Cost} = \max(\text{Markup Base} \times 1.22, \text{Markup Base} + 1200, \text{Markup Base} + 150/\text{kg}) + \text{Destination Duty} + \text{Duty Handling Fee}$$

### Rule B — Vendor GST (Input Tax Credit)
Vendor GST billed by logistics partners is a **recoverable Input Tax Credit (ITC)** under Indian GST law. It is excluded from the commercial margin base to prevent double taxation of end customers.

### Rule C — Hard 3% Profit Floor
If marketing discounts or negotiated account concessions drop realized margins below **3.0%**, the booking engine blocks automated checkout and routes the shipment to management for manual CEO approval.

### Rule D — Customer View Data Sanitization (Margin Privacy)
Public customer quote endpoints (`/api/pricing/calculate`) automatically scrub internal cost indicators:
- `base_rate`, `fuel_surcharge`, `rate_per_kg`, and `total_before_gst` are zeroed out on public responses.
- `gross_margin_amount`, `gross_margin_percentage`, and `requires_ceo_approval` are stripped.
- Customer sees only the clean all-inclusive total and statutory GST breakdown.
- Internal/Admin breakdown exposes the complete multi-layer cost split and executive payout.

### Rule E — Pickup Executive Payout (Internal Metric)
The operational cost allocated to local pickup executives is computed internally as:
$$\text{Executive Payout} = \max(50.0,\; 10.0 \times \text{Chargeable Weight},\; 2\% \times \text{Customer Total})$$

---

## 7. Carrier Rate Card & Integration Directory

| Carrier Code | Carrier & Service Name | Pricing Mode | Fuel Surcharge | AWB Fee | Default Transit |
|---|---|:---:|:---:|:---:|:---:|
| **DHL** | DHL Express Worldwide | `RATE_CARD` | 0.0% (All-In) | ₹0 | 3–5 Business Days |
| **ATLANTIC** | Atlantic Courier (Self & Duty Paid) | `RATE_CARD` | 0.0% | ₹100 | 4–7 Business Days |
| **FEDEX** | FedEx International Priority | `RATE_CARD` | 24.5% | ₹0 | 3–6 Business Days |
| **UPS** | UPS Express Saver | `DERIVED` (0.92× DHL) | 26.0% | ₹0 | 4–7 Business Days |
| **ARAMEX** | Aramex Priority Express | `DERIVED` (0.88× DHL) | 22.0% | ₹0 | 4–8 Business Days |
| **DPD** | DPD Europe Express | `RATE_CARD` | 18.0% | ₹0 | 5–8 Business Days |
| **SPECIAL** | UniEx Custom Direct Override | `OVERRIDE` | 0.0% | ₹0 | Configured per country |

---

## 8. Atlantic Gross Rate Card (July 2026) — Verified Multi-Tier Brackets

**File:** `atlantic of Gros Rate 15th July 2026.xlsx`  
**Currency:** INR per kg  
**Billing:** One Box = One AWB. AWB Charge = ₹100 per AWB.

### A. USA Premium Ground (Duty Paid / No Tariff)
- *Prohibited Items:* Food, medicines, herbal, and seeds are strictly prohibited.
- *Weight Constraints:* Minimum chargeable weight 6.0 kg; maximum single box weight 22.0 kg.

| Zone | Service Code | Rate (6+ to 10.9 kg) | Rate (11+ to 15.9 kg) | Rate (16+ to 20.9 kg) | Rate (21+ to 22 kg) |
|---|---|:---:|:---:|:---:|:---:|
| **Zone 2 (UP2)** | Premium Ground | 875/kg | 760/kg | 715/kg | 700/kg |
| **Zone 3 (UP3)** | Premium Ground | 875/kg | 760/kg | 730/kg | 715/kg |
| **Zone 4 (UP4)** | Premium Ground | 875/kg | 760/kg | 740/kg | 730/kg |
| **Zone 5 (UP5)** | Premium Ground | 875/kg | 780/kg | 760/kg | 750/kg |
| **Zone 6 (UP6)** | Premium Ground | 875/kg | 810/kg | 790/kg | 780/kg |
| **Zone 7 (UP7)** | Premium Ground | 915/kg | 845/kg | 820/kg | 810/kg |
| **Zone 8 (UP8)** | Premium Ground | 935/kg | 875/kg | 855/kg | 830/kg |

### B. African & Island Country Multi-Tier Gross Rates (INR per kg)

| Country | Service Mode | Duty Status | Up to 5 kg | 6+ kg | 8+ kg | 11+ kg | 16+ kg | 21+ kg |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Mauritius** | SELF (Celero EXP) | Duty Extra | 355 | 355 | 355 | 355 | 355 | 355 |
| **Ghana** | SELF | Duty Extra | 500 | 500 | 500 | **480** | 480 | 480 |
| **Kenya** | SELF | Duty Extra | 325 | 325 | 325 | 325 | 325 | 325 |
| **Kenya** | DUTY PAID | Duty Included | 620 | 620 | 620 | 620 | 620 | 620 |
| **Nigeria** | SELF | Duty Extra | 390 | 390 | 390 | 390 | 390 | 390 |
| **Nigeria** | DUTY PAID | Duty Included | 890 | 890 | 890 | 890 | 890 | 890 |
| **Tanzania** | SELF | Duty Extra | 340 | 340 | 340 | 340 | 340 | 340 |
| **Tanzania** | DUTY PAID | Duty Included | 735 | 735 | 735 | 735 | 735 | 735 |
| **Uganda** | SELF | Duty Extra | 400 | 400 | 400 | 400 | 400 | 400 |
| **Uganda** | DUTY PAID | Duty Included | 735 | 735 | 735 | 735 | 735 | 735 |
| **Zambia** | SELF | Duty Extra | 400 | 400 | 400 | 400 | 400 | 400 |
| **Zambia** | DUTY PAID | Duty Included | 800 | 800 | 800 | 800 | 800 | 800 |
| **Zimbabwe** | SELF | Duty Extra | 440 | 440 | 440 | **430** | 430 | 430 |
| **Seychelles** | SELF | Duty Extra | 725 | 725 | 725 | 725 | 725 | 725 |
| **Madagascar** | SELF | Duty Extra | 765 | **680** | **625** | 625 | 625 | 625 |
| **Malawi** | SELF | Duty Extra | 625 | **575** | **560** | 560 | 560 | 560 |
| **Mozambique** | SELF | Duty Extra | 570 | 570 | 570 | **535** | 535 | 535 |
| **Mayotte / Reunion**| SELF | Duty Extra | 855 | **745** | **785** | 785 | 785 | 785 |
| **Malaysia** | SELF | Duty Included | 265 | 265 | 265 | 265 | 265 | 265 |

> *Status Notes:*
> - **South Africa (ZA):** Service currently SUSPENDED.
> - **Comoros (KM):** Service currently SUSPENDED.

---

## 9. DHL Zone Reference Master Table

Authoritative country-to-zone resolution from `DHL_COUNTRIES_RAW`:

| Region | Included Countries / Territories | Zone |
|---|---|:---:|
| **South Asia & Gulf** | UAE (AE), Bangladesh (BD), Bhutan (BT), Maldives (MV), Nepal (NP), Sri Lanka (LK) | **1** |
| **South East Asia** | Singapore (SG), Malaysia (MY), Hong Kong (HK), Thailand (TH) | **2** |
| **China** | China (CN) | **3** |
| **Middle East** | Bahrain (BH), Jordan (JO), Kuwait (KW), Oman (OM), Pakistan (PK), Qatar (QA), Saudi Arabia (SA) | **4** |
| **East Asia / Far East** | Brunei (BN), Cambodia (KH), Indonesia (ID), Japan (JP), Laos (LA), Macau (MO), Myanmar (MM), Philippines (PH), Taiwan (TW), Vietnam (VN) | **5** |
| **Pacific** | New Zealand (NZ), Papua New Guinea (PG), Cook Islands, Fiji, Samoa, Tonga | **6** |
| **Western Europe** | Austria (AT), Belgium (BE), **Denmark (DK)**, France (FR), Germany (DE), Hungary (HU), Italy (IT), Netherlands (NL), Poland (PL), Portugal (PT), Romania (RO), Spain (ES), **Sweden (SE)**, Switzerland (CH), United Kingdom (GB) | **7** |
| **Eastern/Northern Europe & Med** | Bulgaria (BG), Cyprus (CY), Czech Republic (CZ), Estonia (EE), **Finland (FI)**, Greece (GR), Iceland (IS), Ireland (IE), Israel (IL), Malta (MT), Norway (NO), Turkey (TR) | **8** |
| **North America (Non-Continental)** | Canada (CA), Mexico (MX), Guam (GU), Puerto Rico (PR), Virgin Islands | **9** |
| **Latin America** | Argentina (AR), Brazil (BR), Chile (CL), Colombia (CO), Costa Rica, Ecuador, Peru (PE), Uruguay, Venezuela | **10** |
| **Remote & Restricted** | Afghanistan (AF), Cuba, Iran, Iraq, North Korea, Libya, Russia, Syria, Yemen, Zimbabwe (DHL) | **11** |
| **USA Continental** | United States (Continental 48 States) | **12** |
| **Africa (Major)** | Egypt (EG), Ghana (GH), Kenya (KE), Mauritius (MU), Mozambique (MZ), Nigeria (NG), South Africa (ZA), Tanzania (TZ), Uganda (UG) | **13** |
| **Australia** | Australia (AU) | **14** |

---

## 10. Worked End-to-End Examples

### Example 1 — Document to UK (Zone 7), 1.0 kg via DHL Express
```
1. Parcel Type    : Document
2. Weight         : 1.0 kg (chargeable = 1.0 kg)
3. Destination    : United Kingdom (Resolves to DHL Zone 7)
4. Base Rate      : ₹3,134.77 (~₹3,135 from DHL Docs sheet; fuel pre-included)
5. Fuel Surcharge : ₹0.00 (DHL All-In)
6. Surcharges     : ₹0.00 (Standard document)
7. Subtotal 2     : ₹3,134.77
8. GST (18%)      : ₹3,134.77 × 0.18 = ₹564.26
9. Subtotal 3     : ₹3,134.77 + ₹564.26 = ₹3,699.03
10. Margin (22%)  : ₹3,699.03 × 0.22 = ₹813.79 (Gross Rate = ₹4,512.82)
11. Discount (10%): ₹4,512.82 × 0.10 = ₹451.28
12. Final Price   : ₹4,512.82 - ₹451.28 = ₹4,061.54 -> ~₹4,062 INR
```
*Margin Floor Check:* Realized Margin = `(₹4,061.54 - ₹3,134.77) / ₹4,061.54 = 22.8% (> 3.0%)` → **GREEN_SAFE**.

---

### Example 2 — Non-Document Package to USA (Zone 12), 5.0 kg via DHL
```
1. Parcel Type    : Non-Document Parcel
2. Weight         : 5.0 kg actual (chargeable = 5.0 kg)
3. Destination    : United States (Resolves to DHL Zone 12)
4. Base Rate      : ₹6,831.55 (~₹6,832 from DHL Non-Docs sheet; fuel pre-included)
5. Fuel Surcharge : ₹0.00 (DHL All-In)
6. Surcharges     : ₹0.00
7. Subtotal 2     : ₹6,831.55
8. GST (18%)      : ₹6,831.55 × 0.18 = ₹1,229.68
9. Subtotal 3     : ₹6,831.55 + ₹1,229.68 = ₹8,061.23
10. Margin (22%)  : ₹8,061.23 × 0.22 = ₹1,773.47 (Gross Rate = ₹9,834.70)
11. Discount (10%): ₹9,834.70 × 0.10 = ₹983.47
12. Final Price   : ₹9,834.70 - ₹983.47 = ₹8,851.23 -> ~₹8,852 INR
```
*Margin Floor Check:* Realized Margin = `(₹8,851.23 - ₹6,831.55) / ₹8,851.23 = 22.8% (> 3.0%)` → **GREEN_SAFE**.

---

### Example 3 — Atlantic: Package to Kenya (Duty Extra), 8.0 kg
```
1. Parcel Type    : Commercial Parcel
2. Weight         : 8.0 kg actual
3. Carrier        : Atlantic Courier (SELF mode, Duty Extra)
4. Tariff Bracket : 8+ kg bracket for Kenya SELF = ₹325 / kg
5. Base Freight   : 8.0 kg × ₹325 = ₹2,600.00
6. Fuel Surcharge : ₹0.00 (Atlantic gross rate)
7. AWB Charge     : ₹100.00 (Mandatory Atlantic documentation charge)
8. Subtotal 2     : ₹2,600.00 + ₹100.00 = ₹2,700.00
9. GST (18%)      : ₹2,700.00 × 0.18 = ₹486.00
10. Subtotal 3    : ₹2,700.00 + ₹486.00 = ₹3,186.00
11. Margin (22%)  : ₹3,186.00 × 0.22 = ₹700.92
12. Gross / Final : ₹3,186.00 + ₹700.92 = ₹3,886.92 -> ~₹3,887 INR
```
*(Destination import duty, if applicable, is collected directly from receiver).*

---

### Example 4 — Volumetric Weight Oversize Scenario
```
1. Physical Specs : 40 cm (L) × 30 cm (W) × 20 cm (H), Actual Weight = 2.0 kg
2. Volumetric Calc: (40 × 30 × 20) / 5000 = 24,000 / 5000 = 4.8 kg
3. Chargeable Wt  : MAX(2.0 kg, 4.8 kg) = 4.8 kg
4. Slabs Lookup   : 4.8 kg rounds up to the 5.0 kg slab in carrier matrix
```
The pricing engine looks up rates for **5.0 kg**, not 2.0 kg.

---

## 11. Payment, Invoicing & Billing Summary

### Payment Integration
- Payments are processed via **Razorpay** (supporting UPI, Credit/Debit Cards, Net Banking, and Wallets).
- Server-side signature validation ensures that client payloads cannot tamper with calculated prices.

### Customer Invoice Line Items

| Invoice Line Item | Description |
|---|---|
| **Base Freight** | Chargeable weight × carrier slab rate |
| **Fuel Surcharge** | % of base (e.g. 24.5% FedEx, 26% UPS; ₹0 for DHL/Atlantic) |
| **Emergency / COVID Surcharge** | Flat or per-kg fee (with fuel % applied) |
| **Documentation / AWB Fee** | ₹100 per shipment (Atlantic carrier) |
| **Commodity Special Surcharge** | Commercial (CSB-V), Food/Herbal (₹450), Medicine (₹450), Electronics (₹350) |
| **Remote Area Surcharge** | Applied when destination postal code falls in carrier remote annex |
| **Transit Insurance** | 1.5% of declared commercial value |
| **GST (Statutory 18%)** | Mandatory Indian tax calculated on net landed freight |
| **Promotional Discount** | Deducted from gross quoted total |
| **Total Amount Payable** | Final payable customer billing figure |

---

## 12. Quick Reference Cheat Sheet

```
CHARGEABLE WEIGHT     = MAX(Actual Weight, (L × W × H in cm) / 5000)
FUEL SURCHARGE        = ROUND((Effective_Base / 100) × Fuel%)
COVID SURCHARGE       = COVID_Base + ((COVID_Base / 100) × Fuel%)

SUBTOTAL 2 (TAXABLE)  = Base + Fuel + COVID + AWB + Special_Surcharges
GST (18%)             = ROUND(Subtotal_2 × 0.18, 2)
SUBTOTAL 3            = Subtotal_2 + GST

GROSS PRICE           = ROUND(Subtotal_3 × (1 + Margin%), 2)
CUSTOMER QUOTE        = ROUND(Gross_Price × (1 - Discount%), 2)

REALIZED MARGIN %     = ((Customer_Quote - Subtotal_2) / Customer_Quote) × 100
MARGIN FLOOR RULE     = If Realized Margin % < 3.0% → FLAG CEO APPROVAL
DUTY MARKUP RULE      = Apply 22% margin ONLY on freight handling, NEVER on customs duty
VENDOR GST RULE       = Excluded from markup base (Recoverable Input Tax Credit)
```

---
*UniEx ICMS Authoritative Rate Calculation Architecture • 2026 Production Standard*
