"""AI Tools for Carrier/Vendor Performance — backing the Vendor Agent
(app/ai/agents/vendor_conversation_agent.py).

The single tool here never computes a performance number itself — it
resolves a free-text carrier reference to the real `DeliveryPartner.code`
vocabulary and delegates entirely to
`app.services.carrier_performance_service.compute_carrier_performance`,
which is the only place real tracking/billing data is queried and the only
caller of the existing, untouched `VendorAgent.audit_vendor_performance`.
"""
import datetime
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.vendor_bill import VendorBill
from app.services.carrier_performance_service import compute_carrier_performance, resolve_vendor_code


@tool_registry.register(
    name="get_carrier_performance_scorecard",
    description=(
        "Compute a real, persisted carrier/vendor performance scorecard (on-time rate, transit "
        "time, delivery outcomes, billing totals) from actual tracking and billing records for a "
        "given reporting window. Honestly reports insufficient evidence rather than inventing a "
        "rate. Staff-only; never changes carrier allocation or settles a bill."
    ),
    parameters={
        "type": "object",
        "properties": {
            "vendor_reference": {"type": "string", "description": "Carrier code or name, e.g. 'DHL'."},
            "tenant_id": {"type": "integer"},
            "period_days": {"type": "integer", "description": "Reporting window size in days, default 30."},
            "actor_user_id": {"type": "integer"},
        },
        "required": ["vendor_reference", "tenant_id"],
    },
    category="vendor_agent",
)
def get_carrier_performance_scorecard(
    vendor_reference: str, tenant_id: int, period_days: int = 30, actor_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        vendor_code = resolve_vendor_code(db, vendor_reference)
        if not vendor_code:
            return {
                "found": False,
                "error": f"'{vendor_reference}' doesn't match any known delivery partner code or name.",
            }

        period_end = datetime.date.today()
        period_start = period_end - datetime.timedelta(days=max(1, period_days))

        snapshot = compute_carrier_performance(
            db, tenant_id=tenant_id, vendor_code=vendor_code,
            period_start=period_start, period_end=period_end, actor_user_id=actor_user_id,
        )

        return {
            "found": True,
            "vendor_code": snapshot.vendor_code,
            "vendor_name": snapshot.vendor_name,
            "period_start": snapshot.period_start.isoformat(),
            "period_end": snapshot.period_end.isoformat(),
            "total_shipments": snapshot.total_shipments,
            "delivered_count": snapshot.delivered_count,
            "cancelled_count": snapshot.cancelled_count,
            "rto_count": snapshot.rto_count,
            "ndr_count": snapshot.ndr_count,
            "in_progress_count": snapshot.in_progress_count,
            "on_time_eligible_count": snapshot.on_time_eligible_count,
            "sla_on_time_rate": snapshot.sla_on_time_rate,
            "average_transit_days": snapshot.average_transit_days,
            "sla_breaches_count": snapshot.sla_breaches_count,
            "weight_verification_eligible_count": snapshot.weight_verification_eligible_count,
            "weight_mismatch_count": snapshot.weight_mismatch_count,
            "bill_count": snapshot.bill_count,
            "total_billed_amount": snapshot.total_billed_amount,
            "total_paid_amount": snapshot.total_paid_amount,
            "total_outstanding_amount": snapshot.total_outstanding_amount,
            "scorecard_grade": snapshot.scorecard_grade,
            "executive_summary": snapshot.executive_summary,
            "total_overbilled_inr": snapshot.total_overbilled_inr,
            "weight_anomalies_count": snapshot.weight_anomalies_count,
            "tariff_discrepancies_count": snapshot.tariff_discrepancies_count,
            "weight_discrepancy_data_available": snapshot.weight_discrepancy_data_available,
            "tariff_discrepancy_data_available": snapshot.tariff_discrepancy_data_available,
        }
    finally:
        db.close()


@tool_registry.register(
    name="get_vendor_bill_summary",
    description=(
        "List a carrier's real individual outstanding (unpaid/partially_paid/overdue) vendor bills "
        "— bill number, amount, balance due, and due date — complementing the aggregate totals "
        "already in get_carrier_performance_scorecard with per-bill, due-date-level visibility. "
        "Read-only; never records a payment."
    ),
    parameters={
        "type": "object",
        "properties": {
            "vendor_reference": {"type": "string", "description": "Carrier code or name, e.g. 'DHL'."},
            "tenant_id": {"type": "integer"},
            "limit": {"type": "integer", "description": "Max bills to return, default 20."},
        },
        "required": ["vendor_reference", "tenant_id"],
    },
    category="vendor_agent",
)
def get_vendor_bill_summary(vendor_reference: str, tenant_id: int, limit: int = 20) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        vendor_code = resolve_vendor_code(db, vendor_reference)
        if not vendor_code:
            return {
                "found": False,
                "error": f"'{vendor_reference}' doesn't match any known delivery partner code or name.",
            }

        today = datetime.date.today()
        bills = (
            db.query(VendorBill)
            .filter(
                VendorBill.tenant_id == tenant_id,
                VendorBill.vendor_code == vendor_code,
                VendorBill.payment_status.in_(["unpaid", "partially_paid", "overdue", "disputed"]),
            )
            .order_by(VendorBill.due_date.asc().nulls_last())
            .limit(limit)
            .all()
        )

        items = []
        total_outstanding = 0.0
        overdue_count = 0
        for b in bills:
            is_overdue = bool(b.due_date and b.due_date < today and b.payment_status != "paid")
            if is_overdue:
                overdue_count += 1
            total_outstanding += b.balance_amount or 0.0
            items.append({
                "bill_number": b.bill_number,
                "bill_date": b.bill_date.isoformat() if b.bill_date else None,
                "due_date": b.due_date.isoformat() if b.due_date else None,
                "total_amount": b.total_amount,
                "paid_amount": b.paid_amount,
                "balance_amount": b.balance_amount,
                "payment_status": b.payment_status,
                "is_overdue": is_overdue,
            })

        return {
            "found": True,
            "vendor_code": vendor_code,
            "outstanding_bill_count": len(items),
            "overdue_bill_count": overdue_count,
            "total_outstanding_amount": round(total_outstanding, 2),
            "bills": items,
        }
    finally:
        db.close()
