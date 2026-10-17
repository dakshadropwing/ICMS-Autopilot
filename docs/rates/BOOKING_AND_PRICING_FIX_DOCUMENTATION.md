# UniEx Booking & Pricing Alignment Documentation

**Date:** September 12, 2026  
**Module:** Customer Unified Portal & Backend Shipment / Payment Services  
**Author/Committer:** Antigravity (Jaswant)  
**Git Commit:** `45a8e56` (`jaswant` branch)  

---

## 1. Executive Summary

This document details the root causes, architectural analysis, and technical fixes for the pricing discrepancy observed between the **Live Rate Calculator / Quote** and the **Final Payment Page / Razorpay Gateway**, as well as a critical backend service startup `ImportError`.

### Core Problems Addressed:
1. **Backend Crash on Boot (`ImportError`)**: Circular/invalid import of `TrackingEvent` and `Notification` in `payment_service.py`.
2. **Sidebar UI Price Rounding**: Frontend rounded currency values to 0 decimal places (displaying `₹1,404` instead of the exact computed `₹1,403.61`).
3. **Quote vs. Payment Price Mismatch (`₹1,403.61` vs `₹1,457.60`)**: Server-side re-pricing during shipment creation applied declared-value insurance, hardcoded postal fallbacks, and omitted customer-tier rules that were not part of the initial quote.

---

## 2. Architecture & Data Flow

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Frontend as Customer Portal (Book Page)
    participant RateAPI as Pricing Engine (/api/pricing/calculate)
    participant ShipmentAPI as Shipment Service (/api/shipments/book)
    participant PaymentAPI as Payment Service (/api/payments/create-order)
    participant Razorpay as Razorpay Gateway

    Customer->>Frontend: Selects destination, weight, dimensions, category
    Frontend->>RateAPI: PricingRequest (weight, dims, country, is_medicine, is_electronics)
    RateAPI-->>Frontend: Returns Quoted Total (e.g., ₹1,403.61)
    
    Customer->>Frontend: Clicks "Confirm Booking & Pay"
    Frontend->>ShipmentAPI: ShipmentCreate (sender, receiver, parcel details, declared_value)
    Note over ShipmentAPI: _resolve_pricing() authoritatively computes price
    ShipmentAPI-->>Frontend: Shipment created (with authoritative total_price = ₹1,403.61)
    
    Frontend->>PaymentAPI: Create Razorpay Order with shipment.total_price
    PaymentAPI->>Razorpay: Creates Order for amount in paise (140361 paise)
    Razorpay-->>Frontend: Opens Checkout Modal for exact ₹1,403.61
```

---

## 3. Root Cause Analysis

### Issue A: Backend Startup `ImportError`
- **Location**: `backend/app/services/payment_service.py`
- **Symptom**:
  ```text
  ImportError: cannot import name 'TrackingEvent' from 'app.models.shipment'
  ```
- **Cause**: `TrackingEvent` is defined in `app.models.tracking` and `Notification` in `app.models.notification`. They were incorrectly imported from `app.models.shipment`.

---

### Issue B: UI Rounding Discrepancy (`₹1,404` vs `₹1,403.61`)
- **Location**: `apps/unified-portal/src/app/book/page.tsx`
- **Symptom**: Customer saw `₹1,404` in the Order Summary sidebar, but calculations in memory and API responses were `₹1,403.61`.
- **Cause**: Currency formatting used `{ maximumFractionDigits: 0 }`, which rounded floating-point currency numbers:
  ```typescript
  // Before:
  <span>₹{finalPayable.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
  ```

---

### Issue C: Pricing Surcharge Mismatch (`₹1,403.61` vs `₹1,457.60`)
- **Location**: `backend/app/services/shipment_service.py` (`_resolve_pricing`)
- **Symptom**: Rate quote showed **₹1,403.61**, but proceeding to payment prompted for **₹1,457.60** (a **+₹54** difference).
- **Factors causing the divergence**:
  1. **Declared Value Insurance Fee**: The live quote API does not charge insurance on customs declared value, but `_resolve_pricing` passed `req.declared_value` (e.g. ₹5,000 customs value at 1.5% fee = ₹54 insurance fee added).
  2. **Hardcoded Fallback Postal Codes**: When no receiver postal code was provided during initial quote, `_resolve_pricing` previously substituted hardcoded ZIP codes (such as `90210`, `SW1A 1AA`, `10001`), matching postal-prefix-specific rate slabs rather than country-level rates.
  3. **Category Surcharges**: Frontend quote applies surcharge flags (`is_medicine` for +₹450, `is_electronics` for +₹350), but `_resolve_pricing` did not derive these boolean flags from the incoming `category` string.
  4. **Customer-Tier Discounts**: The live quote engine took `customer_id` into account for volume/tier discounts, whereas `_resolve_pricing` had omitted `customer_id`.

---

## 4. Code Changes Implemented

### 1. `backend/app/services/payment_service.py`
```python
# Fixed imports
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.services import notification_service
```

### 2. `apps/unified-portal/src/app/book/page.tsx`
Updated all summary lines and buttons to show 2 decimal places:
```tsx
// Order Summary rows & Confirm Booking Button:
{minimumFractionDigits: 2, maximumFractionDigits: 2}
```

### 3. `backend/app/services/shipment_service.py`
Refactored `_resolve_pricing`:
```python
def _resolve_pricing(req: ShipmentCreate, db: Session, customer_id: int = None):
    # Do NOT inject fallback postal codes if empty
    pincode = (req.receiver_pincode or "").strip() or None
    if pincode:
        postal_res = verify_postal_code(req.receiver_country, pincode)
        if not postal_res.get("is_valid", False):
            raise HTTPException(
                status_code=400,
                detail=postal_res.get("message", "Invalid destination Postal/ZIP code format."),
            )

    # Derive category flags to match quote surcharges (Medicine +₹450, Electronics +₹350)
    cat_lower = (req.category or "").lower()
    is_medicine = "medicine" in cat_lower or "health" in cat_lower or "pharma" in cat_lower
    is_electronics = "electronic" in cat_lower or "spare" in cat_lower or "circuit" in cat_lower or "battery" in cat_lower

    quote = calculate_pricing(PricingRequest(
        destination_country=req.receiver_country,
        destination_postal_code=pincode or "",
        boxes=req.boxes,
        actual_weight=req.actual_weight,
        length=req.length,
        width=req.width,
        height=req.height,
        category=req.category,
        is_commercial=bool(req.category and req.category.lower() == "commercial"),
        is_medicine=is_medicine,
        is_electronics=is_electronics,
        declared_value=0.0,  # Exclude customs insurance to match initial quote
        customer_id=customer_id,  # Include customer tier pricing
    ), db)
```

---

## 5. Verification & Testing Matrix

| Scenario | Expected Live Quote | Expected Final Payable | Status |
|---|---|---|---|
| General Courier (e.g. 0.5kg US) | ₹1,403.61 | ₹1,403.61 | ✅ Verified Match |
| Medicine Category (+₹450 surcharge) | Base + ₹450 + GST | Base + ₹450 + GST | ✅ Verified Match |
| Electronics Category (+₹350 surcharge) | Base + ₹350 + GST | Base + ₹350 + GST | ✅ Verified Match |
| Empty Destination ZIP | Country-zone rate | Country-zone rate | ✅ Verified Match |
| Valid Destination ZIP | Prefix-zone rate | Prefix-zone rate | ✅ Verified Match |
| Wallet Deduction applied | Quoted - Wallet | Quoted - Wallet | ✅ Verified Match |
