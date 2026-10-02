# Cross-Portal Data Flow & Event Propagation Matrix

## Table of Contents
1. [Overview](#1-overview)
2. [Cross-Portal Event Propagation Matrix](#2-cross-portal-event-propagation-matrix)
3. [End-to-End Swimlane Sequence Diagrams](#3-end-to-end-swimlane-sequence-diagrams)

---

## 1. Overview

This document details the real-time bidirectional synchronization between the **Customer Portal** (`:3000`), the **Admin/Operations Portal** (`:3001`), and the **Field Operations Interface**. Every action taken by a customer, operations staff member, or field rider triggers deterministic database mutations, notification dispatches, audit trail logs, and UI state updates across portals.

---

## 2. Cross-Portal Event Propagation Matrix

| Triggering Action | Actor Role | DB Mutation / Table Touched | Admin Portal Impact (`:3001`) | Customer Portal Impact (`:3000`) | Notification Dispatched | Audit Log Entry |
|---|---|---|---|---|---|---|
| **1. Online Booking Created** | `customer` | `shipments` (`status: "booked"`), `boxes` | Appears in Operations Dashboard "New Bookings" queue and `/pickup-ops` unassigned list. | Appears in `/dashboard/shipments`; displays Master AWB and printable invoice. | Email + SMS: "Booking Confirmed. AWB: {awb}". | `SHIPMENT_CREATED` |
| **2. Rider Auto-Assigned** | `system` / `operations` | `shipments` (`status: "pickup_assigned"`, `assigned_rider_id`) | Updates Kanban column to "Pickup Assigned"; shows assigned rider badge. | Tracking timeline updates: "Pickup Executive Assigned ({rider_name})". | SMS to Rider: "New pickup task assigned: {address}". | `RIDER_ASSIGNED` |
| **3. Doorstep Pickup Completed** | `pickup_executive` | `shipments` (`status: "picked_up"`), `cash_handovers` | Moves parcel to "In-Transit to Hub"; increments rider cash liability. | Tracking milestone turns green: "Parcel Picked Up from Doorstep". | WhatsApp / SMS: "Parcel picked up successfully". | `PICKUP_COMPLETED` |
| **4. Hub Inward & Re-Weigh** | `hub_manager` | `shipments` (`status: "weight_verified"`, `verified_scale_weight`, `balance_due`) | Unlocks Six-Point Release Gate checkpoint 1; flags weight difference if $>5\%$. | If balance due $> 0$, displays payment prompt linking to `/pay/{id}`. | Email: "Weight Verified at Hub (Scale: {weight} kg)". | `WEIGHT_VERIFIED` |
| **5. Balance Due Settle** | `customer` | `payments` (`status: "captured"`), `shipments` (`balance_due: 0`) | Clears Release Gate checkpoint 2 (Payment Cleared); unlocks airline bag allocation. | Settle button disappears; invoice shows "Fully Paid". | Email: "Payment Received: ₹{amount}". | `PAYMENT_CAPTURED` |
| **6. KYC Document Approved** | `operations` | `kyc_records` (`status: "verified"`) | Releases KYC hold across all customer shipments; clears Release Gate checkpoint 3. | KYC status badge turns green: "Verified Customer". | Email: "Your Indian Customs KYC has been verified". | `KYC_APPROVED` |
| **7. Airline Manifest Created** | `operations` | `shipments` (`status: "manifested"`), `manifests` | Generates flight manifest PDF; locks shipment for airline cargo loading. | Tracking milestone: "Consolidated into Airline Export Bag". | Internal flight manifest logged. | `MANIFEST_GENERATED` |
| **8. Carrier Handover (DHL/FedEx)**| `operations` | `shipments` (`status: "dispatched"`, `carrier_awb`) | Moves to "Dispatched / In-Transit"; displays carrier tracking deep link. | Renders live tracking button linking to carrier website. | SMS/Email: "Handed over to international carrier". | `CARRIER_DISPATCHED` |
| **9. Destination Delivery (POD)** | `driver` / `carrier` | `shipments` (`status: "delivered"`), `tracking_events` | Moves consignment to "Completed Deliveries"; triggers revenue recognition. | Displays final delivered badge, timestamp, and signature POD. | SMS + Email: "Consignment delivered successfully". | `SHIPMENT_DELIVERED` |
| **10. Pickup / Delivery NDR** | `pickup_executive` / `driver` | `shipments` (`status: "ndr"`, `ndr_reason`) | Flags parcel in "Exceptions / NDR Queue" with retry button. | Displays exception banner: "Delivery Attempt Failed ({reason})". | SMS: "Delivery attempt failed. Please contact support". | `NDR_LOGGED` |

---

## 3. End-to-End Swimlane Sequence Diagrams

### Complete Booking to Delivery Lifecycle
```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (:3000)
    actor Rider as Pickup Executive
    actor Hub as Hub Operations (:3001)
    actor Carrier as Linehaul Carrier
    participant Core as Core API (:8000)
    participant DB as Database

    %% Stage 1: Booking
    Customer->>Core: POST /api/shipments (Pay on Pickup)
    Core->>DB: Insert shipment (status: "booked")
    Core-->>Customer: 201 Created (AWB-261003-1000)

    %% Stage 2: Dispatch & Pickup
    Core->>Core: auto_assign_pickup (Hub Match + Proximity)
    Core->>DB: Update shipment (status: "pickup_assigned", rider_id: 12)
    Rider->>Core: POST /api/field/verify-pickup-otp (Cash OTP)
    Core->>DB: Update shipment (status: "picked_up")

    %% Stage 3: Hub Inward & Verification
    Rider->>Hub: Physical Handover at Station
    Hub->>Core: POST /api/admin/shipments/inward-scan
    Hub->>Core: POST /api/admin/shipments/re-weigh (Scale: 2.5 kg)
    Core->>DB: Update shipment (status: "weight_verified")

    %% Stage 4: Release Gate & Carrier Allocation
    Hub->>Core: POST /api/fulfilment/release-gate/evaluate
    Core->>Core: Validate 6 Gates (Weight, Pay, KYC, Invoice, Hazmat, AWB)
    Core->>DB: Update shipment (status: "docs_verified")
    Hub->>Core: POST /api/carriers/allocate (DHL Express)
    Core->>DB: Update shipment (status: "vendor_allocated", carrier_awb: "DHL-987654")

    %% Stage 5: Airline Linehaul & Delivery
    Hub->>Core: POST /api/admin/manifests/generate
    Core->>DB: Update shipment (status: "dispatched")
    Carrier->>Core: Webhook Milestone (Customs Cleared)
    Core->>DB: Update shipment (status: "customs_cleared")
    Carrier->>Core: Webhook Milestone (Delivered + POD)
    Core->>DB: Update shipment (status: "delivered")
    Core-->>Customer: Real-time SMS & Email: "Delivered"
```
