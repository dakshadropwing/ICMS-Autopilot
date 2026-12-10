"""Deterministic, explainable Task Priority Engine (P0 / P1 / P2 / P3).

Never delegates priority assignment to an LLM. Evaluates SLA urgency, pending
age, financial impact, customer impact, operational blockers, and escalation status.
"""
import datetime
from typing import Any, Dict, Optional

from app.schemas.admin_ai import PriorityExplanationOut, PriorityLevel


_PRIORITY_FLOOR_SCORES: Dict[str, float] = {
    "P0": 85.0,
    "P1": 60.0,
    "P2": 30.0,
    "P3": 10.0,
}

_DELAY_CONSEQUENCES: Dict[str, str] = {
    "exceptions": "Delayed exception handling stalls customs clearance or delivery and risks lost parcels or SLA penalties.",
    "payments": "Unresolved failed or balance-due payments block dispatch release and leave revenue uncollected.",
    "cash": "Unreconciled cash delays ledger close and increases cash-leakage audit exposure.",
    "kyc": "Pending KYC stalls first-time pickup verification and frustrates waiting shippers.",
    "business_kyc": "Unverified business accounts block agency onboarding and compliance approval.",
    "pickup": "Unassigned pickups miss scheduled pickup slots and cascade into next-day dispatches.",
    "operations": "Delayed or NDR shipments lower on-time SLA and increase RTO risk.",
    "claims": "Slow claim adjudication escalates customer disputes and compliance complaints.",
    "support": "Overdue support tickets breach response SLAs and increase churn risk.",
    "crm": "Stale leads or missed follow-ups drop win rates on qualified shipping opportunities.",
    "invoices": "Unconfirmed or unpaid invoices hold back accounting close and customer dispatch.",
    "vendor_bills": "Overdue vendor bills risk carrier credit holds and distort net margin accuracy.",
    "manifest": "Open manifests delay airline/carrier handover at hub cutoff time.",
    "marketing": "Draft campaigns simply await marketing review before scheduling.",
}


def compute_task_priority(
    *,
    source_module: str,
    severity_hint: Optional[str] = None,
    pending_since: Optional[datetime.datetime] = None,
    sla_deadline: Optional[datetime.datetime] = None,
    financial_impact_inr: Optional[float] = None,
    customer_impact: str = "medium",
    operational_impact: str = "medium",
    blocks_workflow: bool = False,
    escalated: bool = False,
    now_utc: Optional[datetime.datetime] = None,
) -> PriorityExplanationOut:
    """Compute deterministic score (0-100) and map cleanly to P0/P1/P2/P3 with explanation."""
    now = now_utc or datetime.datetime.utcnow()
    age_hours = 0.0
    if pending_since is not None:
        age_hours = max(0.0, (now - pending_since).total_seconds() / 3600.0)

    sla_breached = False
    sla_hours_remaining: Optional[float] = None
    if sla_deadline is not None:
        sla_hours_remaining = (sla_deadline - now).total_seconds() / 3600.0
        sla_breached = sla_hours_remaining <= 0

    score = 20.0
    reasons: list[str] = []

    sev = (severity_hint or "").strip().lower()
    if sev in ("critical", "urgent"):
        score += 55.0
        reasons.append(f"severity flagged as '{sev}'")
    elif sev == "high":
        score += 36.0
        reasons.append("severity flagged as 'high'")
    elif sev == "medium":
        score += 18.0
    elif sev == "low":
        score += 5.0

    # SLA & pending duration
    if sla_breached:
        score += 24.0
        reasons.append("SLA deadline already breached")
    elif sla_hours_remaining is not None and sla_hours_remaining <= 4.0:
        score += 16.0
        reasons.append(f"SLA expires in {max(0.1, sla_hours_remaining):.1f}h")
    elif age_hours >= 72.0:
        score += 22.0
        reasons.append(f"pending for {age_hours:.0f}h (>=72h)")
    elif age_hours >= 48.0:
        score += 18.0
        reasons.append(f"pending for {age_hours:.0f}h (>=48h)")
    elif age_hours >= 24.0:
        score += 10.0
        reasons.append(f"pending for {age_hours:.0f}h (>=24h)")
    elif age_hours >= 4.0:
        score += 4.0

    # Financial impact
    fin = float(financial_impact_inr or 0.0)
    if fin >= 25000.0:
        score += 22.0
        reasons.append(f"high financial exposure (INR {fin:,.0f})")
    elif fin >= 5000.0:
        score += 12.0
        reasons.append(f"material financial value (INR {fin:,.0f})")
    elif fin > 0:
        score += 4.0

    # Workflow blockers, escalation, customer/ops impact
    if escalated:
        score += 16.0
        reasons.append("explicitly escalated")
    if blocks_workflow:
        score += 12.0
        reasons.append("blocks downstream fulfillment/billing workflow")
    if customer_impact == "high":
        score += 8.0
    elif customer_impact == "low":
        score -= 4.0
    if operational_impact == "high":
        score += 8.0
    elif operational_impact == "low":
        score -= 5.0

    # Non-urgent content/marketing drafts stay P3 unless explicitly urgent/scheduled
    if source_module == "marketing" and sev not in ("critical", "high") and not escalated:
        score = min(score, 24.0)
        if not reasons:
            reasons.append("draft campaign preparation")

    # Critical operational/financial/security items reserve top P0 tier (95-100);
    # routine SLA-breached KYC/CRM/pickup queues cap at P1 HIGH (<=84) unless extreme financial/critical trigger.
    if sev in ("critical", "urgent"):
        score = max(score, 95.0)
    elif source_module in ("kyc", "business_kyc", "pickup", "crm", "vendor_bills", "invoices", "manifest") and fin < 25000.0 and not escalated:
        score = min(score, 84.0)

    score = max(1.0, min(100.0, round(score, 2)))

    if score >= 85.0 or (sev == "critical"):
        level: PriorityLevel = "P0"
    elif score >= 60.0:
        level = "P1"
    elif score >= 30.0:
        level = "P2"
    else:
        level = "P3"

    why = (
        f"Assigned {level} (score {score:.0f}/100): " + "; ".join(reasons) + "."
        if reasons
        else f"Assigned {level} (score {score:.0f}/100) based on standard {source_module} queue SLA."
    )
    ranking_reason = (
        f"Ranked with score {score:.0f}/100 combining age ({age_hours:.1f}h), "
        f"{'SLA breach, ' if sla_breached else ''}"
        f"financial exposure (INR {fin:,.0f}), and {operational_impact} operational impact."
    )

    return PriorityExplanationOut(
        priority=level,
        score=score,
        overridden=False,
        why_priority=why,
        delay_consequence=_DELAY_CONSEQUENCES.get(
            source_module,
            "Leaving this task unresolved delays departmental throughput.",
        ),
        ranking_reason=ranking_reason,
        factors={
            "source_module": source_module,
            "severity_hint": sev or "normal",
            "age_hours": round(age_hours, 2),
            "sla_breached": sla_breached,
            "sla_hours_remaining": round(sla_hours_remaining, 2) if sla_hours_remaining is not None else None,
            "financial_impact_inr": fin,
            "customer_impact": customer_impact,
            "operational_impact": operational_impact,
            "blocks_workflow": blocks_workflow,
            "escalated": escalated,
        },
    )


def apply_manual_priority_override(
    existing: PriorityExplanationOut,
    *,
    new_priority: PriorityLevel,
    reason: Optional[str] = None,
) -> PriorityExplanationOut:
    """Apply administrator priority override while keeping score ordered within the chosen tier."""
    floor = _PRIORITY_FLOOR_SCORES[new_priority]
    adjusted_score = max(floor + 5.0, existing.score) if new_priority in ("P0", "P1") else min(floor + 10.0, max(floor, existing.score))
    return PriorityExplanationOut(
        priority=new_priority,
        score=round(min(100.0, adjusted_score), 2),
        overridden=True,
        why_priority=f"Manually overridden to {new_priority} by administrator" + (f": {reason}" if reason else "."),
        delay_consequence=existing.delay_consequence,
        ranking_reason=f"Administrator priority override ({new_priority}). Base score was {existing.score:.0f}/100.",
        factors={**existing.factors, "manual_override": True, "override_reason": reason},
    )
