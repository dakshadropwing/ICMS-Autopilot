"""Proactive Operational Intelligence Detector.

Surfaces deduplicated, role-scoped risk recommendations grounded in live DB
state (KYC SLA breaches, unassigned pickups, unresolved exceptions, payment
failure spikes, overdue vendor bills, overdue CRM follow-ups, cash discrepancies,
and high churn-risk customer retention assessments).
"""
import datetime
import logging
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai_admin.access import can_access_department
from app.ai_admin.pending_work import collect_pending_work
from app.models.retention import RetentionAssessment
from app.models.user import User
from app.schemas.admin_ai import DataSourceError, InsightsListOut, ProactiveInsightOut

logger = logging.getLogger("icms.ai_admin.insights")


def generate_proactive_insights(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    now_utc: Optional[datetime.datetime] = None,
) -> InsightsListOut:
    """Generate non-noisy, deduplicated, actionable operational risk insights."""
    now = now_utc or datetime.datetime.utcnow()
    pending = collect_pending_work(db, tenant_id=tenant_id, user=user, limit=250, offset=0, now_utc=now)
    missing: List[DataSourceError] = list(pending.missing_sources)
    insights: List[ProactiveInsightOut] = []

    # Group pending tasks by meaningful operational risk category (deduplicates repeated alerts)
    groups: Dict[str, list] = {}
    for item in pending.items:
        if item.source_module == "kyc" and item.sla_breached:
            key = "kyc_sla_breach"
        elif item.source_module == "exceptions" and item.priority in ("P0", "P1"):
            key = "high_priority_exceptions"
        elif item.source_module == "pickup":
            key = "unassigned_pickups"
        elif item.source_module == "payments":
            key = "payment_discrepancies"
        elif item.source_module == "vendor_bills" and item.sla_breached:
            key = "overdue_vendor_bills"
        elif item.source_module == "cash":
            key = "unreconciled_cash"
        elif item.source_module == "crm" and item.sla_breached:
            key = "overdue_crm_followups"
        elif item.source_module == "support" and (item.priority == "P0" or item.sla_breached):
            key = "critical_support_tickets"
        elif item.source_module == "business_kyc":
            key = "business_verification_pending"
        else:
            continue
        groups.setdefault(key, []).append(item)

    category_templates = {
        "high_priority_exceptions": (
            "exceptions",
            "Operations",
            "Unresolved Critical/High Shipment Exceptions",
            "Inspect highest-ranked exception in queue and assign/escalate/resolve.",
            "/exceptions",
        ),
        "payment_discrepancies": (
            "payments",
            "Finance",
            "Failed Payments & Re-Weight Balance Dues",
            "Review unsettled bookings in Payments portal before dispatch release.",
            "/payments",
        ),
        "kyc_sla_breach": (
            "kyc",
            "Compliance & KYC",
            "Customer KYC Applications Exceeding 48h SLA",
            "Open protected KYC Queue (/kyc) to review pending government ID proofs.",
            "/kyc",
        ),
        "business_verification_pending": (
            "business_kyc",
            "Compliance & KYC",
            "Business Verification Documents Awaiting Approval",
            "Review submitted GST/PAN/Registration documents in Business Verification.",
            "/business-kyc",
        ),
        "unassigned_pickups": (
            "pickup",
            "Operations",
            "Unassigned Shipments Waiting for Pickup Rider",
            "Run pickup auto-assignment or assign available riders from task queue.",
            "/shipments",
        ),
        "unreconciled_cash": (
            "cash",
            "Finance",
            "Cash-on-Pickup Receipts Awaiting Reconciliation",
            "Verify physical handover deposits in Cash Reconciliation.",
            "/cash-reconciliation",
        ),
        "overdue_vendor_bills": (
            "vendor_bills",
            "Finance",
            "Overdue Vendor Bills Requiring Settlement",
            "Verify AWB totals and schedule carrier payout in Vendor Bills.",
            "/vendor-bills",
        ),
        "overdue_crm_followups": (
            "crm",
            "CRM & Sales",
            "Leads & Follow-ups Past Due Date",
            "Prioritize high-value leads and log follow-up outcomes or move stages.",
            "/crm/followups",
        ),
        "critical_support_tickets": (
            "support",
            "Customer Support",
            "Urgent / SLA-Breached Support Tickets",
            "Respond to affected customers in Support Helpdesk immediately.",
            "/support",
        ),
    }

    for key, bucket in groups.items():
        cat, dept, title, action_txt, url = category_templates[key]
        lead_item = bucket[0]
        total_exposure = sum(float(x.financial_impact_inr or 0.0) for x in bucket)
        exposure_note = f" (INR {total_exposure:,.0f} exposure)" if total_exposure > 0 else ""
        insights.append(
            ProactiveInsightOut(
                insight_id=f"insight:{key}",
                category=cat,
                department=dept,
                severity=lead_item.priority,
                title=f"{title} ({len(bucket)})",
                detail=f"{len(bucket)} active item(s){exposure_note}. Highest priority item: {lead_item.title}.",
                count=len(bucket),
                recommended_action=action_txt,
                related_task_id=lead_item.task_id,
                record_url=lead_item.record_url or url,
            )
        )

    # Retention Risk Signal (for marketing/crm/admin)
    if can_access_department(user, "retention"):
        try:
            high_risk = (
                db.query(RetentionAssessment)
                .filter(
                    RetentionAssessment.tenant_id == tenant_id,
                    RetentionAssessment.risk_tier == "high",
                )
                .order_by(RetentionAssessment.created_at.desc())
                .limit(20)
                .all()
            )
            if high_risk:
                insights.append(
                    ProactiveInsightOut(
                        insight_id="insight:retention_high_risk",
                        category="retention",
                        department="CRM & Sales",
                        severity="P2",
                        title=f"High Churn-Risk Customers Flagged ({len(high_risk)})",
                        detail=f"{len(high_risk)} customer(s) recently scored high churn risk; outreach or discount retention recommended.",
                        count=len(high_risk),
                        recommended_action="Ask Staff Tools / Admin AI to review retention risk customer summaries.",
                        related_task_id=None,
                        record_url="/customers",
                    )
                )
        except Exception as e:
            logger.exception("Proactive retention check failed: %s", e)
            missing.append(DataSourceError(department="retention", error=str(e)))

    sev_rank = {"P0": 0, "P1": 1, "P2": 2, "P3": 3}
    insights.sort(key=lambda i: (sev_rank.get(i.severity, 9), -i.count, i.insight_id))

    return InsightsListOut(
        generated_at=now.isoformat() + "Z",
        total=len(insights),
        items=insights,
        missing_sources=missing,
    )
