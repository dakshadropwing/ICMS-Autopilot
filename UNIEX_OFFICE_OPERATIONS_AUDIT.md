# UNIEX ICMS — OFFICE OPERATIONS AUDIT REPORT
**Central Hub Inward, Release Gate, and Office Operations (Items 29 – 39)**
*Audit Date: August 31, 2026 | Scope: Operations Admin Console & Hub Workflows*

---

## 1. Compliance Checklist (Items 29 – 39)

| # | Requirement | Implementation Details | Evidence Screenshot | Verification Status |
| :- | :--- | :--- | :--- | :---: |
| **29**| **Central Hub Inward Scan (`received_hub`)** | Barcode / QR scanner endpoint checks parcel into hub inventory upon rider handover. | `09_hub_handover.png` | `VERIFIED` |
| **30**| **Scale Re-Weigh & Mismatch Check** | Records operational verified scale weight; calculates mismatch $\%$: $\frac{\lvert W_{\text{scale}} - W_{\text{billed}}\rvert}{W_{\text{billed}}} \times 100$. | `08_admin_ops_carrier_allocation.png` | `VERIFIED` |
| **31**| **Weight Mismatch Operational Hold** | Flagging triggered if weight disparity exceeds $10\%$; holds shipment for customer differential payment. | `08_admin_ops_carrier_allocation.png` | `VERIFIED` |
| **32**| **6-Point Release Gate Evaluation** | Evaluates: Payment, Weight, Destination, Carrier Allocation, KYC Documents, Exception Hold. | `05_admin_shipment.png` | `VERIFIED` |
| **33**| **Release Gate Manager Override** | Operations Supervisor can apply audited overrides with mandatory justification notes. | `05_admin_shipment.png` | `VERIFIED` |
| **34**| **RBAC Document Review & Approval** | Superadmin / Ops can approve or reject uploaded KYC/invoice documents with rejection reasons. | `05_admin_shipment.png` | `VERIFIED` |
| **35**| **Master AWB vs Carrier AWB Demarcation**| Database enforces unique UniEx Master AWB (`AWB-YYMMDD-XXXXXX`) distinct from Carrier Tracking Number. | `08_admin_ops_carrier_allocation.png` | `VERIFIED` |
| **36**| **CRM Commercial Lead Pipeline** | 5-stage B2B pipeline (New Lead $\to$ Contacted $\to$ Quote Sent $\to$ Negotiating $\to$ Won/Lost). | `15_crm_pipeline.png` | `VERIFIED` |
| **37**| **End-of-Day Financial P&L Ledger** | Real-time calculation of Net Revenue, $18\%$ GST, Carrier Costs, Gross Margin $\%$, and Cash reconciliation. | `09_admin_day_end_pnl_report.png` | `VERIFIED` |
| **38**| **Staff Incentive Management & Payout** | Admin / Finance overview of accrued bonuses per field executive with 1-click settlement. | `09_admin_day_end_pnl_report.png` | `VERIFIED` |
| **39**| **Immutable Audit Trail Logging** | Records `actor_id`, `action`, `entity_type`, `old_value`, `new_value`, and IP address for all actions. | `14_superadmin.png` | `VERIFIED` |

---

## 2. 6-Point Release Gate Verification Protocol

```
+-------------------------------------------------------------------------+
|                  6-POINT AUTOMATED RELEASE GATE EVALUATION              |
+-------------------------------------------------------------------------+
| [1] Payment Status     : PAID or CASH_CONFIRMED               -> [PASS] |
| [2] Weight Verified    : Re-weighed scale disparity <= 10%    -> [PASS] |
| [3] Destination Valid  : ISO Country & ZIP format validated   -> [PASS] |
| [4] Carrier Allocated  : DHL / Atlantic / FedEx / UPS mapped  -> [PASS] |
| [5] KYC Documents      : Verified or Approved by Compliance   -> [PASS] |
| [6] Exception Holds    : Zero active customs / safety holds   -> [PASS] |
+-------------------------------------------------------------------------+
| FINAL VERDICT          : RELEASE APPROVED FOR LINEHAUL DISPATCH         |
+-------------------------------------------------------------------------+
```
