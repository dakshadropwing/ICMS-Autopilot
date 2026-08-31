# UNIEX ICMS — CUSTOMER APP AUDIT REPORT
**Customer Portal & Self-Service Booking Requirements (Items 1 – 18)**
*Audit Date: August 31, 2026 | Scope: Customer Portal Lifecycle*

---

## 1. Compliance Checklist (Items 1 – 18)

| # | Requirement | Implementation Details | Evidence Screenshot | Verification Status |
| :- | :--- | :--- | :--- | :---: |
| **1** | **Customer Phone SMS OTP Login** | `/api/auth/phone/otp/send` & `verify` endpoints; keyed HMAC hash in DB; 300s expiry; tabbed UI on `/login`. | `01_customer_login_phone_sms_otp.png` | `🟡 EXTERNAL CREDENTIAL REQUIRED` |
| **2** | **International Destination Selector** | Searchable dropdown with 40+ countries; resolves DHL/Atlantic/FedEx/UPS zones dynamically. | `02_rate_calculator_volumetric_breakdown.png` | `🟢 LIVE VERIFIED` |
| **3** | **Mandatory Postal / ZIP Verification** | Regex format validation for UK, US, CA, AU, DE, FR, JP, SG, AE, SA, IN. Blocks invalid formats with clear error toasts. | `03_booking_step1_package_postal_validation.png` | `🟢 LIVE VERIFIED` |
| **4** | **Remote Area Surcharge Detection** | Auto-detects remote postcodes (Highlands, Alaska, Island territories) & applies configured ₹1,200 surcharge. | `03_booking_step1_package_postal_validation.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **5** | **Volumetric Weight Calculation** | Formula: $(L \times W \times H) / 5000$. Real-time calculation per box with responsive formula explanation pill. | `02_rate_calculator_volumetric_breakdown.png` | `🟢 LIVE VERIFIED` |
| **6** | **Chargeable Weight Derivation** | $\max(\text{Actual Weight}, \text{Volumetric Weight})$; highlights billed weight to customer. | `02_rate_calculator_volumetric_breakdown.png` | `🟢 LIVE VERIFIED` |
| **7** | **Multi-Box Weight Aggregation** | JSON array multi-box support with per-box dimensional evaluation in pricing schema. | `03_booking_step1_package_postal_validation.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **8** | **Special Category Surcharges** | Medicines (+₹450 regulatory handling), Electronics (+₹350 lithium battery fee), Food (+₹450 herbal). | `03_booking_step1_package_postal_validation.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **9** | **Customs Declared Value & Insurance**| Declared INR value input; calculates optional $1.5\%$ customs transit insurance surcharge. | `03_booking_step1_package_postal_validation.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **10**| **Doorstep Pickup Slot Selection** | Date picker with min today + 1; 3 time slots (Morning 9-12, Afternoon 12-3, Evening 3-6). | `04_booking_step2_sender_pickup.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **11**| **Interactive Map & GPS Location Pin**| Pin location button captures precise coordinates (lat/lng) with automatic address autofill. | `04_booking_step2_sender_pickup.png` | `🟢 LIVE VERIFIED` |
| **12**| **Saved Address Book Quick-Fill** | Instant 1-click sender and receiver address population from stored user address book. | `04_booking_step2_sender_pickup.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **13**| **Document / KYC Upload & OCR Badge** | KYC document upload endpoint with clear `OCR_EXTERNAL_CREDENTIAL_REQUIRED` badge. | `05_booking_step3_receiver_customs.png` | `🟡 EXTERNAL CREDENTIAL REQUIRED` |
| **14**| **Promo Codes & Discount Engine** | Single-use coupon consumption, minimum order thresholds, percentage/flat discounts in DB. | `06_booking_step4_wallet_checkout.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **15**| **Customer Wallet Credit Application** | `wallet_accounts` balance lookup (`₹1,500.00`) and toggle checkout deduction. | `06_booking_step4_wallet_checkout.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **16**| **Transparent Surcharge Breakdown** | Full itemized bill: Base Freight + Fuel Surcharge + Remote/Special + $18\%$ GST - Promo - Wallet. | `06_booking_step4_wallet_checkout.png` | `🔵 LOCAL/TRIAL VERIFIED` |
| **17**| **Multi-Payment Gateway Options** | Razorpay Cards/Netbanking, Direct UPI QR, and Cash on Doorstep Pickup modes. | `06_booking_step4_wallet_checkout.png` | `🟢 LIVE VERIFIED (Test Mode)` |
| **18**| **Self-Service AWB & Invoice Downloads**| Direct streaming PDF generation for AWB barcoded shipping label and Customs Commercial Invoice. | `05_admin_shipment.png` | `🟢 LIVE VERIFIED` |

---

## 2. Customer Workflow Technical Highlights

- **Anti-Tamper Pricing Enforcement**: The client UI sends requested courier options and dimensions, but the backend rate engine re-computes all prices, taxes, and discounts server-side before persisting shipments.
- **Postal Code Validation**: Ensures destination routing errors are prevented at the point of booking rather than during export customs.
