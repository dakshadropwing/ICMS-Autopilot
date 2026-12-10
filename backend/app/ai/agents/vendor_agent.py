"""
Specialized AI Vendor Agent.
Courier SLA auditing, tariff reconciliation against rate cards (pricing_data.py),
weight discrepancy anomaly detection, and vendor comparison scorecards.
Role-Based Security: Financial margin data is masked if requester is not superadmin/finance.
"""
from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field


class VendorAuditInput(BaseModel):
    tenant_id: Optional[int] = None
    courier_name: str
    shipment_records: List[Dict[str, Any]] = Field(default_factory=list)
    requester_role: str = "superadmin"  # "superadmin", "finance", "operations", "customer"


class VendorAuditOutput(BaseModel):
    courier_name: str
    total_shipments_audited: int
    sla_on_time_rate: float
    average_transit_days: float
    sla_breaches_count: int
    tariff_discrepancies_count: int
    total_overbilled_inr: float
    weight_anomalies_count: int
    scorecard_grade: Literal["A+", "A", "B", "C", "F"]
    discrepancy_details: List[Dict[str, Any]] = Field(default_factory=list)
    executive_summary: str
    margin_data_masked: bool = False


class VendorAgent:
    """Audits courier carrier performance and reconciles billed invoices."""

    @classmethod
    def audit_vendor_performance(cls, input_data: VendorAuditInput) -> VendorAuditOutput:
        """
        Calculates SLA performance metrics, weight discrepancies, and tariff deviations.
        """
        records = input_data.shipment_records
        total_count = len(records)
        is_financial_role = input_data.requester_role in ("superadmin", "finance")

        if total_count == 0:
            return VendorAuditOutput(
                courier_name=input_data.courier_name,
                total_shipments_audited=0,
                sla_on_time_rate=100.0,
                average_transit_days=0.0,
                sla_breaches_count=0,
                tariff_discrepancies_count=0,
                total_overbilled_inr=0.0,
                weight_anomalies_count=0,
                scorecard_grade="A",
                discrepancy_details=[],
                executive_summary=f"No recent shipment records found for {input_data.courier_name}.",
                margin_data_masked=not is_financial_role,
            )

        on_time_count = 0
        total_transit_days = 0.0
        sla_breaches = 0
        weight_anomalies = 0
        tariff_discrepancies = 0
        total_overbilled = 0.0
        details = []

        for rec in records:
            awb = rec.get("awb_number", "N/A")
            actual_days = float(rec.get("actual_days", 0.0))
            estimated_days = float(rec.get("estimated_days", actual_days))
            total_transit_days += actual_days

            # 1. SLA Check
            delivered_on_time = rec.get("delivered_on_time", actual_days <= estimated_days)
            if delivered_on_time:
                on_time_count += 1
            else:
                sla_breaches += 1
                details.append({
                    "awb_number": awb,
                    "issue_type": "sla_breach",
                    "details": f"Delivered in {actual_days} days (Target SLA: {estimated_days} days).",
                })

            # 2. Weight Discrepancy (Carrier billed weight > measured chargeable weight by >= 0.5kg)
            actual_weight = float(rec.get("actual_weight", 0.0))
            billed_weight = float(rec.get("billed_weight", actual_weight))
            if billed_weight - actual_weight >= 0.5:
                weight_anomalies += 1
                details.append({
                    "awb_number": awb,
                    "issue_type": "weight_discrepancy",
                    "details": f"Billed weight {billed_weight}kg exceeds ICMS measured {actual_weight}kg (+{billed_weight - actual_weight:.1f}kg).",
                })

            # 3. Tariff Discrepancy
            expected_cost = float(rec.get("expected_cost", 0.0))
            billed_cost = float(rec.get("billed_cost", expected_cost))
            diff_cost = round(billed_cost - expected_cost, 2)
            if diff_cost > 10.0:  # Carrier overcharged
                tariff_discrepancies += 1
                total_overbilled += diff_cost
                if is_financial_role:
                    details.append({
                        "awb_number": awb,
                        "issue_type": "tariff_overcharge",
                        "details": f"Billed ₹{billed_cost:,.2f} vs tariff rate ₹{expected_cost:,.2f} (+₹{diff_cost:,.2f}).",
                        "overbilled_amount": diff_cost,
                    })

        sla_rate = round((on_time_count / total_count) * 100.0, 1)
        avg_days = round(total_transit_days / total_count, 1)

        # Grade calculation
        if sla_rate >= 95.0 and weight_anomalies == 0:
            grade = "A+"
        elif sla_rate >= 90.0:
            grade = "A"
        elif sla_rate >= 80.0:
            grade = "B"
        elif sla_rate >= 70.0:
            grade = "C"
        else:
            grade = "F"

        if is_financial_role:
            summary = (
                f"Vendor Audit for {input_data.courier_name}: Grade {grade}. SLA on-time rate {sla_rate}% across {total_count} shipments. "
                f"Detected {sla_breaches} SLA breaches, {weight_anomalies} weight anomalies, and ₹{total_overbilled:,.2f} in potential invoice overcharges."
            )
            reported_overbilled = round(total_overbilled, 2)
        else:
            # Mask financial margins for ops/customer roles
            summary = (
                f"Vendor Performance for {input_data.courier_name}: Grade {grade}. SLA on-time rate {sla_rate}% across {total_count} shipments. "
                f"Average transit time: {avg_days} days. (Financial pricing data restricted)."
            )
            reported_overbilled = 0.0

        return VendorAuditOutput(
            courier_name=input_data.courier_name,
            total_shipments_audited=total_count,
            sla_on_time_rate=sla_rate,
            average_transit_days=avg_days,
            sla_breaches_count=sla_breaches,
            tariff_discrepancies_count=tariff_discrepancies,
            total_overbilled_inr=reported_overbilled,
            weight_anomalies_count=weight_anomalies,
            scorecard_grade=grade,
            discrepancy_details=details,
            executive_summary=summary,
            margin_data_masked=not is_financial_role,
        )
