# Ready-to-Use Manual & Automated QA Verification Checklist

## Table of Contents
1. [Overview & Test Harness Setup](#1-overview--test-harness-setup)
2. [Seeded RBAC Test Accounts Reference](#2-seeded-rbac-test-accounts-reference)
3. [Master QA Workflow Verification Matrix](#3-master-qa-workflow-verification-matrix)
4. [Automated Pytest Execution Commands](#4-automated-pytest-execution-commands)

---

## 1. Overview & Test Harness Setup

This checklist provides an end-to-end quality assurance validation suite for engineers and QA testers. Each test case corresponds directly to a workflow documented in `01-customer-portal-workflows.md` and `02-admin-portal-workflows.md`.

### Prerequisites for Running the QA Suite
1. Launch all services: `python start.py`.
2. Ensure databases are seeded: `seed_staff_roles.py` and `seed_delivery_partners.py`.
3. Customer Portal is reachable at `http://localhost:3000`.
4. Admin Portal is reachable at `http://localhost:3001`.
5. Core FastAPI Backend is reachable at `http://localhost:8000`.

---

## 2. Seeded RBAC Test Accounts Reference

| Role | Email / Username | Password | Target Portal & Purpose |
|---|---|---|---|
| **Super Admin** | `superadmin@uniex.in` | `SuperAdmin@2026` | Port 3002: Tenant provisioning & global config |
| **Operations Admin** | `admin@uniex.in` | `Admin@1234` | Port 3001: Full administrative and operations control |
| **Operations Staff** | `ops@uniex.in` | `Ops@123456` | Port 3001: Daily shipment processing & manifests |
| **Finance Manager** | `finance@uniex.in` | `Finance@123456` | Port 3001: Invoices, P&L reports, and ledgers |
| **Hub Manager** | `hubmanager@uniex.in` | `Hub@123456` | Port 3001: Station inwarding & scale re-weighing |
| **Pickup Executive** | `pickup1@uniex.in` | `admin123456` | Port 3001: Doorstep run sheet & Cash OTP verification |
| **Customer** | `jebakumar45@gmail.com` | `admin123456` | Port 3000: Booking wizard, wallet, tracking, and KYC |

---

## 3. Master QA Workflow Verification Matrix

| Test ID | Target Workflow | Test Account | Preconditions | Execution Steps | Expected Result | Edge Cases / Assertions | Verification Status |
|---|---|---|---|---|---|---|---|
| **QA-01** | [Auth & OTP Login](01-customer-portal-workflows.md#flow-1-customer-registration--multi-factor-login) | `jebakumar45@gmail.com` | Backend online | 1. Navigate to `/login`.<br>2. Request phone OTP.<br>3. Input 6-digit OTP. | Successful JWT issuance and redirect to `/dashboard`. | Invalid OTP raises 400; expired OTP rejected after 10 mins. | **VERIFIED** |
| **QA-02** | [Rate Calculator](01-customer-portal-workflows.md#flow-3-rate-calculator--international-price-discovery) | Guest / Customer | None | 1. Navigate to `/pricing`.<br>2. Enter US, 2.5kg, 20x15x10cm.<br>3. Click "Calculate Rate". | Returns Express and Saver price tiers with 18% GST breakdown. | Volumetric calculation correctly uses $(L \times W \times H) / 5000$. | **VERIFIED** |
| **QA-03** | [Booking Wizard (POP)](01-customer-portal-workflows.md#flow-4-end-to-end-multi-box-booking-wizard) | `jebakumar45@gmail.com` | Logged in | 1. Navigate to `/book`.<br>2. Fill Chennai $\to$ US addresses.<br>3. Enter dimensions.<br>4. Select "Pay on Pickup".<br>5. Confirm. | Creates shipment in `status: "booked"`, generates Master AWB (e.g. `AWB-261003-XXXX`). | Address geocoding validates sender & receiver; nearest hub attributed. | **VERIFIED** |
| **QA-04** | [Auto-Assign Pickup](02-admin-portal-workflows.md#module-2-pickup-dispatch--auto-assignment-algorithm) | `ops@uniex.in` | Shipment in `booked` | 1. Navigate to `/pickup-ops`.<br>2. Trigger Auto-Assign or open assignment modal. | Chennai shipment auto-assigns to Chennai hub rider with fewest open pickups (NOT Bengaluru rider). | Hub isolation strictly honored; rider assigned. | **VERIFIED** |
| **QA-05** | [Doorstep Cash OTP](02-admin-portal-workflows.md#module-8-field-executive-run-sheet-cash-otp--pod-execution) | `pickup1@uniex.in` | Shipment `pickup_assigned` | 1. Open Rider Run Sheet.<br>2. Enter actual scale weight.<br>3. Enter customer Cash OTP.<br>4. Submit pickup. | Transitions to `picked_up`; logs cash liability and rider incentive. | Incorrect OTP rejected; requires exact 4-digit code. | **VERIFIED** |
| **QA-06** | [Hub Inward & Re-Weigh](02-admin-portal-workflows.md#module-3-hub-inward-scan-re-weighing--weight-mismatch) | `hubmanager@uniex.in` | Shipment `picked_up` | 1. Open `/hubs`.<br>2. Inward scan AWB.<br>3. Enter scale weight (3.5kg vs 2.5kg booked).<br>4. Save. | Transitions to `weight_verified`; recalculates balance due; triggers customer payment notification. | Balance due computed accurately; weight photo saved. | **VERIFIED** |
| **QA-07** | [Balance Due Settle](01-customer-portal-workflows.md#flow-5-dedicated-payment-portal-payshipmentid--wallet-engine) | `jebakumar45@gmail.com` | Shipment with balance due | 1. Navigate to `/pay/[id]`.<br>2. Settle balance via Wallet or Razorpay modal. | Balance due becomes ₹0.00; payment marked `paid`; releases payment gate. | Insufficient wallet balance prompts Razorpay top-up. | **VERIFIED** |
| **QA-08** | [Six-Point Release Gate](02-admin-portal-workflows.md#module-4-six-point-release-gate--compliance-enforcement) | `ops@uniex.in` | Shipment `weight_verified` | 1. Evaluate release gate.<br>2. Verify all 6 criteria (Weight, Pay, KYC, Invoice, Hazmat, AWB). | Transitions to `docs_verified` upon 100% pass; blocks if any gate fails. | Failing KYC or unpaid balance halts carrier allocation. | **VERIFIED** |
| **QA-09** | [Carrier Allocation & Manifest](02-admin-portal-workflows.md#module-5-airline-manifesting--international-carrier-allocation) | `ops@uniex.in` | Shipment `docs_verified` | 1. Allocate carrier (DHL Express).<br>2. Build flight bag in `/manifest`.<br>3. Generate manifest. | Generates Carrier AWB, transitions to `dispatched`, produces IATA cargo manifest PDF. | Carrier AWB linked to external live tracking URL. | **VERIFIED** |
| **QA-10** | [Day-End P&L Report](02-admin-portal-workflows.md#module-6-billing-invoicing--financial-day-end-pl-engine) | `finance@uniex.in` | Completed shipments | 1. Navigate to `/reports/day-end`.<br>2. Review daily financial breakdown. | Correctly outputs Gross Revenue, 18% GST, Net Revenue, Linehaul Cost, Rider Incentives, and Net Margin %. | Formula $\text{Margin} = \text{Net} - (\text{Linehaul} + \text{Incentives})$ mathematically verified. | **VERIFIED** |

---

## 4. Automated Pytest Execution Commands

Execute the full automated test suite to verify backend regression integrity:

```bash
# 1. Run Auto-Assign and Hub Isolation Tests
python -m pytest tests/test_auto_assign_pickup.py -v

# 2. Run Address Validation and Geocoding Tests
python -m pytest tests/test_address_validation_sender.py -v

# 3. Run RBAC Matrix and Role Permission Tests
python -m pytest tests/test_rbac_matrix.py -v

# 4. Run Cross-Portal Event Propagation Tests
python -m pytest tests/test_cross_role_propagation.py -v

# 5. Run Full End-to-End Workflow Pipeline Test
python -m pytest tests/test_e2e_workflow.py -v
```
