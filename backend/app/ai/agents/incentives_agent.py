"""Read-only AI Incentives Agent integrated into the Incentives workspace.

Retrieves verified field staff performance, executes deterministic dry-run
calculations, explains employee incentive breakdowns, identifies pending approvals,
and flags inconsistent performance records — never mutating policies or payouts.
"""
import re
from typing import Any, Dict, List, Optional
from sqlalchemy.orm import Session

from app.models.incentive import StaffIncentive
from app.models.user import User
from app.services import incentive_service


def _extract_employee_lookup(query: str, employees: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    q_low = query.lower()
    m_code = re.search(r"\be-(\d+)\b", q_low)
    if m_code:
        code = f"E-{m_code.group(1)}"
        for emp in employees:
            if emp["staff_code"] == code or str(emp["user_id"]) == m_code.group(1):
                return emp
    for emp in employees:
        if emp["employee_name"] and emp["employee_name"].lower() in q_low:
            return emp
    return None


def answer_incentives_query(
    db: Session,
    *,
    tenant_id: int,
    message: str,
    period_month: Optional[str] = None,
) -> Dict[str, Any]:
    text = (message or "").strip()
    q_low = text.lower()
    if not text:
        return {
            "intent": "unknown",
            "reply": "Ask about pickup/delivery bonus calculations, monthly targets, pending approvals, inconsistent performance records, or a specific employee breakdown (e.g. E-102).",
            "data": {},
        }

    # Block mutating/approval instructions explicitly
    if any(w in q_low for w in ("change policy", "update policy", "approve payout", "mark paid", "pay now", "settle all")):
        return {
            "intent": "read_only_guard",
            "reply": "Incentives Agent operates read-only and cannot modify bonus policies or approve/settle payments directly. Please use the Bonus Policy form or Approval Workflow actions after reviewing the preview.",
            "data": {},
        }

    calc = incentive_service.compute_period_incentives(db, tenant_id, period_month=period_month, dry_run=True)
    summary = incentive_service.get_staff_incentive_summary(db, tenant_id=tenant_id)
    employees = calc["employees"]

    # 1. Explain how specific employee received incentive amount
    matched_emp = _extract_employee_lookup(text, employees)
    if matched_emp and any(k in q_low for k in ("explain", "how", "breakdown", "received", "why", "detail")):
        records = [
            it for it in summary["items"] if it["user_id"] == matched_emp["user_id"]
        ]
        reply = (
            f"{matched_emp['staff_code']} ({matched_emp['employee_name']} — {matched_emp['role']}): "
            f"{matched_emp['successful_pickups']} pickups (₹{matched_emp['pickup_bonus']:,.2f}) + "
            f"{matched_emp['successful_deliveries']} deliveries (₹{matched_emp['delivery_bonus']:,.2f}) + "
            f"additional bonuses ₹{matched_emp['additional_performance_bonus']:,.2f} − "
            f"deductions ₹{matched_emp['deductions']:,.2f}. "
            f"Accrued ₹{matched_emp['total_accrued']:,.2f}, Approved ₹{matched_emp['approved_incentive']:,.2f}, Paid ₹{matched_emp['paid_incentive']:,.2f} "
            f"(Policy v{calc['policy']['version']})."
        )
        return {
            "intent": "explain_employee_incentive",
            "reply": reply,
            "data": {"employee": matched_emp, "records": records[:20], "policy_version": calc["policy"]["version"]},
        }

    # 2. Detect missing / inconsistent performance records
    if any(k in q_low for k in ("inconsistent", "missing", "anomaly", "audit", "mismatch")):
        issues = incentive_service.detect_inconsistent_performance_records(db, tenant_id)
        reply = (
            f"Found {len(issues)} performance data discrepancy(ies)." if issues
            else "No missing pickup executive or POD attribution gaps detected for this tenant."
        )
        return {"intent": "detect_inconsistencies", "reply": reply, "data": {"issues": issues}}

    # 3. Pending approvals
    if "pending" in q_low or "approval" in q_low or "awaiting" in q_low:
        pending_items = [
            it for it in summary["items"] if it["status"] in ("accrued", "pending_approval", "calculated", "approved")
        ]
        reply = (
            f"{len(pending_items)} unsettled incentive item(s) totaling ₹{summary['total_pending']:,.2f} pending "
            f"(₹{summary['total_awaiting_approval']:,.2f} awaiting approval, ₹{summary['total_approved']:,.2f} approved unpaid)."
        )
        return {"intent": "pending_approvals", "reply": reply, "data": {"pending_items": pending_items[:30]}}

    # 4. Target achievers
    if "target" in q_low or "achiev" in q_low or "slab" in q_low:
        achievers = [e for e in employees if e["target_achieved"]]
        reply = (
            f"{len(achievers)} field executive(s) achieved monthly targets in {calc['period_month']} "
            f"(targets: {calc['policy']['monthly_pickup_target']} pickups / {calc['policy']['monthly_delivery_target']} deliveries)."
        )
        return {"intent": "target_achievers", "reply": reply, "data": {"achievers": achievers, "policy": calc["policy"]}}

    # 5. Pickup / Delivery bonus calculation summary
    if any(k in q_low for k in ("pickup", "delivery", "calculate", "report", "bonus", "summary", "employee")):
        total_pick_bonus = round(sum(e["pickup_bonus"] for e in employees), 2)
        total_del_bonus = round(sum(e["delivery_bonus"] for e in employees), 2)
        reply = (
            f"Period {calc['period_month']} calculation (Policy v{calc['policy']['version']}): "
            f"{len(employees)} eligible field staff · Pickup bonuses ₹{total_pick_bonus:,.2f} · "
            f"Delivery bonuses ₹{total_del_bonus:,.2f} · Overall accrued ledger ₹{summary['total_accrued']:,.2f}, Paid ₹{summary['total_paid']:,.2f}."
        )
        return {
            "intent": "incentive_report",
            "reply": reply,
            "data": {"period_month": calc["period_month"], "employees": employees, "summary": summary},
        }

    return {
        "intent": "general_incentive_status",
        "reply": (
            f"Incentives overview ({calc['period_month']}): Accrued ₹{summary['total_accrued']:,.2f}, "
            f"Approved ₹{summary['total_approved']:,.2f}, Paid ₹{summary['total_paid']:,.2f} across {len(employees)} field executives."
        ),
        "data": {"employees": employees, "summary": summary},
    }
