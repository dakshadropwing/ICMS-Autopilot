# UniEx Courier - Pricing & Rate Engine Architecture

This document outlines the mathematical formulas, database structures, and rate card logic reverse-engineered from the legacy UniEx backend (`rateselect.php`) and the official Master Blueprint documents.

## 1. Official Documentation & Blueprints

Our architectural findings are strictly aligned with the following master documents found in `docs/blueprints/`:
- **`UNIEX_Master_System_Blueprint_v2.0.md`**: The 76KB authoritative Phase 1 requirements document. Contains 37 architectural points and explicitly resolves 14 business rule contradictions (including the 22% markup logic and GST treatment).
- **`UNIEX_Phase0_FollowUp_Agent.md`**: The operational design document outlining the automated tracking and staff follow-up logic (chasing Babu, Salaman, Arul, and interacting via WhatsApp).
- **`index (3).html` & `UNIEX_Staff_App_PREVIEW.html`**: The UI prototypes demonstrating the custom green frontend and staff application designs.

## 2. Database Structure & Zone Mapping

The rate engine does not map prices directly to individual countries. Instead, it utilizes a highly scalable **Zone-based** architecture.

### Key Tables:
- **`country`**: Maps a specific destination country (e.g., "United States") to a numerical Country ID (`cno`).
- **`zone` & `zone_covit`**: Maps the Country ID and the Carrier ID (`bno`) to a specific **Zone Number** (e.g., DHL Zone 6).
- **`price`**: The core master table holding the base rates.
- **`price_covit`**: An auxiliary table holding temporary emergency/COVID surcharges.

## 3. Weight Processing & Lookups

When a user requests a quote for a specific weight (e.g., `2.5 kg`), the engine searches the `price` table using one of two matching strategies:

1.  **Exact Match (Flat Slabs):** If the weight is a standard document size (e.g., `0.5`, `1.0`, `1.5`), it fetches a flat predefined price.
2.  **Range Match (Heavy/Cargo):** If the weight is heavy, the table stores weights as strings like `10to20`. The SQL query splits this string on the fly:
    ```sql
    -- Pseudo SQL Logic:
    SELECT price FROM price 
    WHERE 25 BETWEEN SUBSTRING_INDEX(weight, 'to', 1) 
                 AND SUBSTRING_INDEX(weight, 'to', -1)
    ```
    Once matched, the script mathematically multiplies the base `price` by the requested `weight`.

## 4. The 4-Step Mathematical Formula (Legacy Implementation)

Once the base price is retrieved from the database, the PHP engine (`rateselect.php`) applies a strict sequence of mathematical operations to compute the final customer rate.

### Step A: Base Fuel Surcharge
The system queries the `pricesetting` table for the carrier's active fuel percentage (`$charge`).
```php
$fuel_surcharge = round(($base_price / 100) * $charge);
$subtotal_1 = $base_price + $fuel_surcharge;
```

### Step B: Emergency / COVID Surcharge
The system runs a parallel query on `price_covit`. If a surcharge exists for that specific zone, it applies the fuel percentage to the surcharge as well, and adds it to the total.
```php
$covid_surcharge = $covid_base + (($covid_base / 100) * $charge);
$subtotal_2 = $subtotal_1 + $covid_surcharge;
```

### Step C: GST (Goods and Services Tax)
A strict 18% GST tax rate is hardcoded into the pricing logic.
```php
if ($subtotal_2 > 0) {
    $tax = ($subtotal_2 / 100) * 18;
}
$subtotal_3 = $subtotal_2 + $tax;
```

### Step D: Profit Margins & Discounts
Finally, the system applies predefined profit margins to calculate both the "Gross Rate" and the "Discounted Customer Rate" (`overallDC` and `finaldc`) before sending the JSON response back to the frontend calculator.

---

## 5. Advanced Business Rules (From Master Blueprint v2.0)

As detailed in `UNIEX_Master_System_Blueprint_v2.0.md`, several critical financial contradictions from the legacy system have been resolved for the new architecture:

### A. The 22% Markup Logic & Duty Treatment
For **Mode 1 (Economy, Duty-Included)** shipments, duty is heavily protected. The system must never mark up the duty component by 22%. The engine decomposes the all-in rate and strictly enforces the markup *only* on the freight portion:
```text
markup_base = all_in_rate - duty_component - recoverable_vendor_gst
protected = MAX(markup_base * 1.22, markup_base + 1200, markup_base + 150/kg)
final_cost = protected + duty_component + DUTY_HANDLING_FEE_INR
```

### B. Vendor GST (Input Tax Credit)
Vendor GST is strictly treated as a recoverable Input Tax Credit. It is **excluded** from the markup base to prevent 18% over-quoting on shipments.

### C. The 3% Margin Floor
A hard floor is enforced at quote and checkout times. If any applied discount drops the total realized margin below **3%**, the transaction requires manual CEO approval.

---

## 6. Vendor Rate Cards

The raw numbers feeding into this database come from wholesale courier rate cards. We have identified and secured the following master rate cards within the repository (`docs/rate_cards/`):

- **DHL:** `DHL ALL IN RATES 2026ABROAD.xlsx`
- **FedEx:** `FedEx South WHJune 16, 2026.pdf`
- **UPS:** `UPS Express Saver All-in Special Rates.pdf`
- **Atlantic:** `atlantic of Gros Rate 15th July 2026.xlsx`
- **UDS:** `UDS_RATECARD_WEF_18_APR_2026.xlsx`
- **Pacific:** `pacficTariff wef 13th May 2026.xlsx`
- **Import Template:** `UNIEX_Rate_Card_Import_Template.xlsx`

**Automation Note:** A custom script (`import_rates.py`) has been deployed to the repository root. This script utilizes Python `pandas` and `pdfplumber` to visually extract tables from these Excel/PDF files and automatically inject them into the MySQL `price` tables, completely eliminating the need for manual data entry.
