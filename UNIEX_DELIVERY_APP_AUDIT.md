# UNIEX ICMS — DELIVERY & FIELD APP AUDIT REPORT
**Field Operations & Delivery Executive Mobile Portal (Items 19 – 28)**
*Audit Date: August 31, 2026 | Scope: Field Executive Run Sheet & Mobile Workflows*

---

## 1. Compliance Checklist (Items 19 – 28)

| # | Requirement | Implementation Details | Evidence Screenshot | Verification Status |
| :- | :--- | :--- | :--- | :---: |
| **19**| **Mobile-First Rider Portal (`/delivery`)**| Responsive run sheet categorized into Pickups, Central Hub Handover, and Deliveries. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **20**| **One-Tap Calling & WhatsApp Links** | Native `tel:` and `wa.me` links with auto country code prefixing (`+91` format). | `07_delivery_portal_run_sheet.png` | `🟢 LIVE VERIFIED` |
| **21**| **Google Maps Navigation Deep Links**| Deep link URL formatting (`https://www.google.com/maps/search/?api=1&query=LAT,LNG`). | `07_delivery_portal_run_sheet.png` | `🟢 LIVE VERIFIED` |
| **22**| **Doorstep Customer Handover OTP** | 6-digit Pickup OTP delivered to customer; rider verifies via `/api/field/shipments/{id}/pickup/verify-otp`. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **23**| **Separate Cash Collection OTP** | 4-digit Cash Verification OTP for cash bookings; stored hashed; prevents cash misappropriation. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **24**| **Scale Photo & Package Photo Upload**| Endpoints for capturing weight scale readout photo and parcel condition photo. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **25**| **Pickup Completion Gating** | Prevents advancing to `picked_up` until Pickup OTP (and Cash OTP if cash) is verified. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **26**| **Proof of Delivery (POD) & E-Signature**| Captures consignee name, relationship, signature image URL, photo, and geolocation coordinates. | `12_delivered.png` | `🟢 LIVE VERIFIED` |
| **27**| **Non-Delivery Report (NDR) & Reasons**| Records structured failure reasons (Customer Unavailable, Address Incomplete, Door Locked, etc.). | `08_field_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **28**| **Staff Incentive Real-Time Accrual**| Automatically records ₹50 per pickup and ₹75 per delivery into `staff_incentives` ledger. | `07_delivery_portal_run_sheet.png` | `🔵 LOCAL/TRIAL VERIFIED` |

---

## 2. Field Security & Dual OTP Architecture

- **Strict Separation of Pickup OTP vs Cash OTP**: A handover OTP confirms physical package custody. A separate Cash OTP confirms the exact currency collection from the sender, eliminating cash discrepancies before the rider leaves the premises.
- **GPS Coordinates Logging**: Proof of Delivery records are tagged as `CAPTURED_GPS` or `FALLBACK_MANUAL` to prevent fraudulent delivery status updates.
