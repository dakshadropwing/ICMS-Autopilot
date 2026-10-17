# UNIEX ICMS — MASTER AUTOMATION MATRIX
**One Connected Logistics Ecosystem**  
*Single Source of Truth • Zero Unnecessary Duplicate Data Entry • Event-Driven State Synchronization*

---

## 1. Lifecycle Automation Matrix

| Stage | Trigger / Event | Source Platform | Automated Action | Downstream Systems Updated | Fallback / Error Handling | Active File / Endpoint / Service |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Lead Intake** | Web enquiry, Rate calculator, WhatsApp click | Public Website / Rate Calculator | CRM lead captured automatically; Phone normalized to E.164 (`+91...`) | CRM Lead Database, Sales Admin Queue | Duplicate detection on E.164 phone; appends interaction log | `backend/app/api/crm.py` (`POST /api/crm/leads`), `phone_utils.py` |
| **2. Rate Quoting** | Country & Pincode selection, weight/dims entered | Customer Portal / Admin CRM | Instant matrix computation across 6 carrier zones; volumetric floor (5000/6000 cc/kg); 3% margin floor enforced | Customer UI, Admin Quote Generator | Fallback to country default zone if remote pincode unlisted | `backend/app/services/rate_service.py` (`calculate_rates`), `rate_engine_master.py` |
| **3. Booking Creation** | Customer / Admin confirms quote | Customer App / Admin Portal | Shipment row created; unique `booking_number` (`UNX-...`) generated; unverified weight stored; release gate initialized | Database, Audit Log, Customer Dashboard | Database atomic transaction with rollback | `backend/app/api/shipments.py` (`POST /api/shipments`), `backend/app/services/booking_service.py` |
| **4. KYC & Compliance** | Document upload (Aadhaar, Passport, PAN, GST) | Customer Portal / App | Document stored in S3/Local storage; OCR/format verification; flagged for compliance check | Shipment Document DB, Compliance Queue, Admin Review | Mandatory doc validation blocks gate release | `backend/app/api/documents.py` (`POST /shipments/{id}/documents/upload`), `release_service.py` |
| **5. Payment Capture** | Razorpay checkout success OR Webhook (`payment.captured`) OR Wallet deduction | Razorpay Gateway / Customer Wallet | Idempotent verification; payment status set to `paid`; transaction receipt stored; atomic `evaluate_release_gate` | Shipment DB, Customer Wallet, WhatsApp receipt, Accounting/Audit | Webhook replay protection; HMAC-SHA256 verification | `backend/app/api/payments.py` (`verify_payment`, `razorpay_webhook`), `wallet.py` |
| **6. Pickup Assignment** | Admin assigns field executive OR auto-dispatch | Operations Admin Portal | Pickup executive assigned; route optimized; notification dispatched to rider run sheet | Field Executive Run Sheet, Customer Tracking (`pickup_assigned`) | Rider reassignment preserved in audit trail | `backend/app/api/admin.py` (`PATCH /shipments/{id}/assign-pickup`), `backend/app/api/field.py` |
| **7. First-Mile Pickup** | Executive arrives at customer doorstep | Field Executive Mobile App | 4-digit Pickup OTP generated & sent via WhatsApp/SMS (2Factor); Rider enters OTP to verify custody | Tracking Event (`out_for_pickup` → `picked_up`), Customer notification | 3-attempt lockout; 60s cooldown; dev fallback in non-prod | `backend/app/services/otp_service.py`, `backend/app/api/field.py` (`POST /field/verify-pickup-otp`) |
| **8. Cash on Pickup** | Executive collects cash payment | Field Executive Mobile App | Dedicated Cash OTP verified; exact amount verified; cash ledger entry recorded for rider | Rider Cash Balance, Finance Reconciliation Queue | Refuses verification if amount mismatches or shipment is prepaid | `backend/app/api/field.py` (`POST /field/verify-cash-otp`), `backend/app/services/cash_service.py` |
| **9. Hub Inward** | Parcel arrives at processing hub | Hub Scanner / Counter App | Barcode scanned; parcel weighed & dimensioned on calibrated scale; photos recorded | Tracking Event (`received_hub`), Hub Inward Register, Customer update | Flagged for discrepancy if actual weight > declared weight | `backend/app/api/field.py` (`POST /field/hub-inward`), `backend/app/api/fulfilment.py` |
| **10. Re-weigh & Discrepancy** | Hub scales record differential weight | Hub Admin / Operations Portal | Auto-calculates weight difference; if positive, generates supplemental payment link; notifies customer | Shipment `chargeable_weight`, Customer Payment Portal, Release Gate | Release gate automatically locks shipment until extra freight paid | `backend/app/services/release_service.py`, `backend/app/api/admin.py` (`POST /shipments/{id}/reweigh`) |
| **11. Release Gate Verification** | System automated check on 6 release prerequisites | Automated Release Engine | Checks: Payment paid, Weight verified, Destination valid, Carrier assigned, Docs verified, No holds | Release Gate status (`OPEN` or `LOCKED`), Admin Dispatch Queue | Shipment cannot generate carrier label or depart hub if locked | `backend/app/services/release_service.py` (`evaluate_release_gate`) |
| **12. Carrier Allocation** | Release gate OPEN & Route evaluated | Universal Carrier Layer | Optimal carrier selected based on SLA, destination country, contracted rate matrix | Universal Carrier Registry, Manifest, Carrier Allocation DB | Fallback carrier auto-suggested on carrier API outage | `backend/app/services/carrier_service.py`, `universal_carrier_layer.py` |
| **13. Carrier Label & Manifest** | Carrier assignment confirmed | Carrier API Integration | Direct API booking with DHL/FedEx/UPS/Aramex; Carrier Master AWB generated; Label PDF fetched | Shipment Carrier AWB, S3 Label Cache, Manifest Generation | Fallback to UniEx Aerobill consignment note if offline | `backend/app/services/carrier_service.py` (`book_with_carrier`), `document_service.py` |
| **14. Linehaul & Transit** | Carrier checkpoint scan / Webhook | Carrier Webhook / Polling Daemon | Carrier tracking events normalized to ICMS taxonomy; duplicate checkpoint events filtered | Master Tracking Timeline, Customer Tracking UI, SMS alert | Ingestion idempotent by (carrier, checkpoint_code, timestamp) | `backend/app/services/tracking_service.py`, `backend/app/api/carrier_webhooks.py` |
| **15. Customs Clearance** | Destination gateway customs update | Carrier Tracking / Customs Broker | Status mapped to `customs_in_progress`, `customs_cleared`, or `customs_hold`; duty notification sent | Customer Tracking, Support Exception Queue | Customer notified via WhatsApp if KYC/tax documents requested | `backend/app/services/tracking_service.py`, `backend/app/services/notification_service.py` |
| **16. Last-Mile Delivery** | Carrier courier scan / Field App | Carrier Partner / Field Delivery | Delivery scan recorded; electronic Proof of Delivery (POD) / signature captured | Tracking Timeline (`delivered`), Final Delivery Report | Auto-triggers NDR workflow on failed attempt | `backend/app/api/fulfilment.py` (`POST /shipments/{id}/pod`), `tracking_service.py` |
| **17. Non-Delivery (NDR)** | Customer unavailable / Incorrect address | Field App / Carrier Exception | NDR event logged; automated WhatsApp message sent to consignee with reschedule / address correction link | NDR Management Dashboard, Customer Self-Service Link | 3 attempts before Return to Origin (RTO) workflow starts | `backend/app/models/delivery.py` (`NonDeliveryReport`), `backend/app/api/fulfilment.py` |
| **18. Billing & Invoicing** | Delivery confirmed OR Booking finalized | Finance Engine | Authoritative Commercial Invoice generated; GST tax invoice registered; ledger accounts updated | Customer Invoice PDF, Finance Reconciliation Ledger | Compliant with Indian GST rules (CGST/SGST/IGST breakdown) | `backend/app/services/document_service.py` (`generate_invoice_pdf`), `document_service.py` |

---

## 2. Release Gate Logic (`release_service.py`)

A shipment cannot transition to carrier linehaul or manifest dispatch until all 6 criteria pass:

$$\text{Release Ready} = \bigwedge \begin{cases} 
1. & \text{is\_payment\_verified} == \text{True} \\
2. & \text{is\_weight\_verified} == \text{True} \\
3. & \text{is\_destination\_valid} == \text{True} \\
4. & \text{is\_carrier\_assigned} == \text{True} \\
5. & \text{is\_documents\_verified} == \text{True} \\
6. & \text{is\_no\_exception\_hold} == \text{True}
\end{cases}$$

Every mutating endpoint (`verify_and_capture`, `razorpay_webhook`, `pay_with_wallet`, `reweigh`, `review_document`) automatically calls `evaluate_release_gate(db, shipment)` to recalculate this atomic state.
