# Data Model, Status State Machine & Notification Reference

## Table of Contents
1. [Core Entity-Relationship Diagram (ERD)](#1-core-entity-relationship-diagram-erd)
2. [Master Status & Enum Dictionary](#2-master-status--enum-dictionary)
3. [Notification Triggers & Messaging Templates](#3-notification-triggers--messaging-templates)

---

## 1. Core Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "employs / serves"
    TENANTS ||--o{ HUBS : "operates"
    TENANTS ||--o{ SHIPMENTS : "processes"
    TENANTS ||--o{ INVOICES : "issues"
    TENANTS ||--o{ LANE_RATES : "configures"

    USERS ||--o{ SHIPMENTS : "customer books / rider assigned"
    USERS ||--o{ WALLETS : "owns balance"
    USERS ||--o{ KYC_RECORDS : "submits"
    USERS ||--o{ SUPPORT_TICKETS : "submits"
    USERS ||--o{ AUDIT_LOGS : "acts in"

    HUBS ||--o{ USERS : "assigned station"
    HUBS ||--o{ SHIPMENTS : "origin / transit hub"

    SHIPMENTS ||--|{ BOXES : "consists of"
    SHIPMENTS ||--o{ PAYMENTS : "billed against"
    SHIPMENTS ||--o{ TRACKING_EVENTS : "progress milestones"
    SHIPMENTS ||--o{ SHIPMENT_DOCUMENTS : "attached export files"
    SHIPMENTS ||--o| RELEASE_GATES : "cleared by"
    SHIPMENTS ||--o{ CASH_HANDOVERS : "cash collected for"

    WALLETS ||--o{ WALLET_TRANSACTIONS : "ledger entries"
    INVOICES ||--o{ INVOICE_ITEMS : "contains"
    DELIVERY_PARTNERS ||--o{ SHIPMENTS : "fulfils linehaul"
```

---

## 2. Master Status & Enum Dictionary

### Shipment Status (`ShipmentStatus`)
| Status Key | Display Name | Stage Description | Next Permitted States |
|---|---|---|---|
| `payment_pending` | Payment Pending | Booking created, waiting for customer online payment capture. | `booked`, `confirmed`, `cancelled` |
| `booked` | Booking Confirmed | Booking confirmed; queued for rider pickup dispatch. | `pickup_assigned`, `picked_up`, `cancelled` |
| `pickup_assigned` | Pickup Assigned | Dispatched to pickup executive run sheet for doorstep collection. | `picked_up`, `pickup_assigned`, `received_hub`, `weight_verified`, `ndr`, `on_hold`, `cancelled` |
| `picked_up` | Picked Up | Executive collected package at doorstep; in transit to local hub. | `received_hub`, `weight_verified`, `on_hold`, `ndr`, `cancelled` |
| `received_hub` | Inwarded at Hub | Physical arrival at origin sorting hub; ready for scale weighing. | `weight_verified`, `awb_generated`, `vendor_allocated`, `manifested`, `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `weight_verified` | Weight Verified | Re-weighed on calibrated scale; dimensions and photos verified. | `docs_verified`, `awb_generated`, `vendor_allocated`, `manifested`, `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `docs_verified` | Compliance Cleared | Passed KYC, Commercial Invoice, and 6-Point Release Gate checks. | `awb_generated`, `vendor_allocated`, `manifested`, `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `awb_generated` | Master AWB Printed | Thermal Code 128 Master AWB label printed and affixed to box. | `manifested`, `vendor_allocated`, `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `vendor_allocated` | Carrier Assigned | Allocated to 3PL airline carrier (DHL, FedEx, UPS, Aramex). | `manifested`, `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `manifested` | Bagged & Manifested | Consolidated into sealed airline cargo bag with export manifest. | `dispatched`, `in_transit`, `on_hold`, `cancelled` |
| `dispatched` | Linehaul Dispatched | Handed over to airline cargo flight; departed origin airport. | `in_transit`, `arrived_destination`, `customs_cleared`, `on_hold`, `cancelled` |
| `in_transit` | International Transit | In transit across international air corridors and transit hubs. | `arrived_destination`, `customs_cleared`, `out_for_delivery`, `on_hold`, `cancelled` |
| `arrived_destination` | Arrived Destination | Reached destination country airport / port of entry. | `customs_cleared`, `out_for_delivery`, `on_hold`, `cancelled` |
| `customs_cleared` | Customs Cleared | Passed destination customs inspection and import clearance. | `out_for_delivery`, `delivered`, `ndr`, `on_hold`, `cancelled` |
| `out_for_delivery` | Out for Delivery | Loaded on final-mile courier delivery van for doorstep drop. | `delivered`, `ndr`, `return_to_origin`, `on_hold` |
| `delivered` | Delivered | Successfully delivered to consignee; POD signature captured. | *Terminal State (None)* |
| `ndr` | Non-Delivery Exception | Delivery attempt failed (customer unavailable, wrong address). | `out_for_delivery`, `return_to_origin`, `on_hold`, `cancelled` |
| `return_to_origin` | Return to Origin | Returning to sender due to unresolvable customs / delivery refusal. | *Terminal State (None)* |
| `on_hold` | Operational Hold | Held for payment settlement, KYC update, or customs check. | All active operating states |
| `cancelled` | Cancelled | Booking voided by customer or operations. | *Terminal State (None)* |

---

## 3. Notification Triggers & Messaging Templates

| Business Event | Delivery Channel | Trigger Function | Target Recipient | Template / Message Content |
|---|---|---|---|---|
| **Booking Confirmation** | SMS + Email | `backend/app/services/notification_service.py` | Sender (Customer) | "Hi {sender_name}, your booking {booking_number} to {country} is confirmed. Track live at uniex.in/track?awb={awb}." |
| **Pickup Executive Assigned** | SMS | `backend/app/services/notification_service.py` | Pickup Rider | "New pickup task assigned! AWB: {awb}, Address: {sender_address}, Slot: {time_slot}." |
| **Pickup Cash OTP** | SMS / WhatsApp | `backend/app/services/cash_service.py` | Sender (Customer) | "Your UniEx Doorstep Pickup verification code is {otp_code}. Share this only after paying ₹{amount}." |
| **Weight Mismatch Balance Due** | Email + SMS | `backend/app/services/shipment_service.py` | Sender (Customer) | "Your parcel {awb} scale weight is {actual_weight}kg (exceeding booked weight). Please pay balance ₹{balance_due} at uniex.in/pay/{id}." |
| **Customs KYC Approved** | Email | `backend/app/services/notification_service.py` | Customer | "Your KYC identity document ({document_type}) has been approved for international shipping." |
| **Handover to International Carrier** | SMS + Email | `backend/app/services/carrier_sync_service.py` | Sender + Receiver | "Shipment {awb} has been dispatched via {carrier_name}. International Tracking: {carrier_awb}." |
| **Final Delivery Confirmation** | SMS + Email | `backend/app/services/notification_service.py` | Sender + Receiver | "Shipment {awb} was delivered to {receiver_name} on {delivery_time}. Thank you for choosing UniEx." |
