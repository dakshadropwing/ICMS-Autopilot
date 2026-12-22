"""Dedicated AI Support Helpdesk Management Agent embedded inside Support Helpdesk (/support).

Capabilities:
- Ticket retrieval by natural language ("high-priority unresolved", "delayed shipments",
  "assigned to E-102", "close to breaching SLA", "needs escalation", "T-1025").
- Ticket categorisation, priority recommendations, duplicate detection, workload-balanced
  assignment recommendations, conversation summarisation, and response drafting.
- Strict safeguards: customer replies, assignments, escalations, and ticket closures ALWAYS
  require confirmation preview & token validation; NEVER fabricates shipment, payment, or refund status.
"""
import datetime
import re
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.user import User
from app.services import support_helpdesk_service
from app.services.support_helpdesk_service import (
    CATEGORY_DEFAULT_DEPARTMENTS,
    HelpdeskServiceError,
    _compute_sla_risk,
    _load_ticket_maps,
    _serialize_ticket_row,
)
from app.services.support_service import is_support_staff


def _find_ticket_in_query(
    db: Session, tenant_id: int, query: str, ticket_id: Optional[int] = None
) -> Optional[SupportTicket]:
    if ticket_id:
        return (
            db.query(SupportTicket)
            .filter(SupportTicket.id == ticket_id, SupportTicket.tenant_id == tenant_id)
            .first()
        )
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id).all()
    q_low = (query or "").lower()
    for t in tickets:
        if t.ticket_number and t.ticket_number.lower() in q_low:
            return t
    m_ref = re.search(r"\b(?:tkt|t)[-\s]?(\d+)\b", q_low)
    if m_ref:
        num = m_ref.group(1)
        for t in tickets:
            if t.ticket_number and num in t.ticket_number.lower():
                return t
            if str(t.id) == num:
                return t
    return None


def _recommend_category_and_priority(text: str) -> Dict[str, str]:
    low = (text or "").lower()
    cat = "general"
    if any(k in low for k in ("payment", "paid", "card", "upi", "charge")):
        cat = "payment"
    elif any(k in low for k in ("refund", "reimburse", "money back")):
        cat = "refund"
    elif any(k in low for k in ("invoice", "gst", "bill")):
        cat = "invoice"
    elif any(k in low for k in ("pickup", "rider didn't", "collect")):
        cat = "pickup"
    elif any(k in low for k in ("deliver", "pod", "ndr")):
        cat = "delivery"
    elif any(k in low for k in ("shipment", "delay", "awb", "lost", "damage", "stuck")):
        cat = "shipment"
    elif "kyc" in low:
        cat = "kyc"
    elif any(k in low for k in ("login", "error", "bug", "500", "crash", "api")):
        cat = "technical"

    prio = "normal"
    if any(k in low for k in ("critical", "urgent", "legal", "lost shipment", "stolen", "fraud")):
        prio = "critical"
    elif any(k in low for k in ("delay", "dispute", "escalation", "high", "breach", "stuck")):
        prio = "high"

    return {
        "recommended_category": cat,
        "recommended_priority": prio,
        "recommended_department": CATEGORY_DEFAULT_DEPARTMENTS.get(cat, "Customer Support"),
    }


def _recommend_assignee_by_workload(db: Session, tenant_id: int) -> Optional[Dict[str, Any]]:
    staff = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.is_active.is_(True), User.role != "customer")
        .all()
    )
    eligible = [u for u in staff if is_support_staff(db, u)]
    if not eligible:
        return None
    best = None
    best_load = 10**9
    for u in eligible:
        cnt = (
            db.query(SupportTicket)
            .filter(
                SupportTicket.tenant_id == tenant_id,
                SupportTicket.assigned_to_id == u.id,
                SupportTicket.status.notin_(("resolved", "closed")),
            )
            .count()
        )
        if cnt < best_load:
            best_load = cnt
            best = u
    if not best:
        return None
    return {
        "user_id": best.id,
        "name": best.full_name or best.email,
        "role": best.role,
        "open_tickets": best_load,
    }


def _build_fact_checked_draft(db: Session, tenant_id: int, ticket: SupportTicket) -> str:
    facts: List[str] = []
    if ticket.shipment_id:
        ship = db.query(Shipment).filter(Shipment.id == ticket.shipment_id, Shipment.tenant_id == tenant_id).first()
        if ship:
            facts.append(f"Linked shipment {ship.booking_number} is currently '{ship.status}'.")
        else:
            facts.append("Linked shipment details were not found in records.")
    else:
        facts.append("No shipment record is linked to this ticket yet.")

    if ticket.payment_id:
        pay = db.query(Payment).filter(Payment.id == ticket.payment_id, Payment.tenant_id == tenant_id).first()
        if pay:
            facts.append(f"Linked payment #{pay.id} is recorded with status '{pay.status}'.")
    elif (ticket.category or "").lower() in ("payment", "refund", "dispute"):
        facts.append("No verified payment/refund settlement record is linked — Finance verification required before confirming any refund.")

    name = ticket.guest_name or "Customer"
    return (
        f"Hi {name},\n\n"
        f"Thank you for reaching out regarding {ticket.ticket_number} ({ticket.subject}). "
        + " ".join(facts)
        + " Our support specialist is reviewing your case and will provide a confirmed update shortly.\n\nRegards,\nSupport Team"
    )


def process_helpdesk_agent_message(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    message: str,
    ticket_id: Optional[int] = None,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    support_helpdesk_service._assert_staff_view(db, actor, tenant_id)
    sid = (session_id or "").strip() or f"helpdesk-{uuid.uuid4().hex[:12]}"
    text = (message or "").strip()
    low = text.lower()

    matched_ticket = _find_ticket_in_query(db, tenant_id, text, ticket_id=ticket_id)

    # 1. Draft response (advisory, never auto-sent without confirmation!)
    if any(k in low for k in ("draft", "write reply", "compose response")):
        if matched_ticket:
            draft = _build_fact_checked_draft(db, tenant_id, matched_ticket)
            return {
                "intent": "draft_response",
                "reply": (
                    f"Fact-checked draft response for {matched_ticket.ticket_number} (requires your review before sending):\n\n{draft}"
                ),
                "requires_confirmation": False,
                "data": {"ticket_id": matched_ticket.id, "draft_message": draft},
                "session_id": sid,
            }
        # Find latest payment dispute or open ticket if unspecified
        tickets = (
            db.query(SupportTicket)
            .filter(SupportTicket.tenant_id == tenant_id, SupportTicket.status.notin_(("resolved", "closed")))
            .order_by(SupportTicket.updated_at.desc())
            .all()
        )
        pay_ticket = next((t for t in tickets if (t.category or "").lower() in ("payment", "refund", "billing") or "payment" in (t.subject or "").lower()), tickets[0] if tickets else None)
        if pay_ticket:
            draft = _build_fact_checked_draft(db, tenant_id, pay_ticket)
            return {
                "intent": "draft_response",
                "reply": f"Fact-checked draft for {pay_ticket.ticket_number} ({pay_ticket.subject}):\n\n{draft}",
                "requires_confirmation": False,
                "data": {"ticket_id": pay_ticket.id, "draft_message": draft},
                "session_id": sid,
            }

    # 2. Mutating preview actions (Escalate / Assign / Close) -> confirmation gate
    if matched_ticket and any(k in low for k in ("escalate", "close ticket", "assign ticket")):
        support_helpdesk_service._assert_staff_respond(db, actor, tenant_id)
        if "escalate" in low:
            op = "ticket_escalate"
            params = {"ticket_id": matched_ticket.id, "reason": f"Recommended escalation from Helpdesk Agent: {text[:200]}"}
            title = f"Confirm Escalation of {matched_ticket.ticket_number}"
        elif "close" in low:
            op = "ticket_close"
            params = {"ticket_id": matched_ticket.id, "status": "closed", "reason": "Closed via Helpdesk Agent confirmation"}
            title = f"Confirm Closing {matched_ticket.ticket_number}"
        else:
            rec = _recommend_assignee_by_workload(db, tenant_id)
            if not rec:
                return {"intent": "no_eligible_staff", "reply": "No active support staff found to assign.", "requires_confirmation": False, "data": {}, "session_id": sid}
            op = "ticket_assign"
            params = {"ticket_id": matched_ticket.id, "agent_id": rec["user_id"], "reason": "Workload-balanced assignment via Helpdesk Agent"}
            title = f"Confirm Assigning {matched_ticket.ticket_number} to {rec['name']}"

        conf = issue_ops_confirmation(
            db,
            tenant_id=tenant_id,
            user_id=actor.id,
            session_id=sid,
            operation=op,
            normalized_params=params,
            execution_payload=params,
            confirmation_record={"title": title},
        )
        return {
            "intent": f"{op}_preview",
            "reply": f"{title}. Confirm below to execute.",
            "requires_confirmation": True,
            "confirmation_token": conf["confirmation_token"],
            "expires_at": conf["expires_at"],
            "preview": {"operation": op, "title": title, "payload": params},
            "data": params,
            "session_id": sid,
        }

    # 3. Summarise specific ticket
    if matched_ticket:
        detail = support_helpdesk_service.get_ticket_detail(
            db, tenant_id=tenant_id, actor=actor, ticket_id=matched_ticket.id
        )
        tk = detail["ticket"]
        rec_meta = _recommend_category_and_priority(f"{tk['subject']} {tk['message']}")
        rec_agent = _recommend_assignee_by_workload(db, tenant_id)
        return {
            "intent": "summarize_ticket",
            "reply": (
                f"{tk['ticket_number']} — {tk['subject']} | Status: {tk['status']} | Priority: {tk['priority']} | "
                f"SLA Risk: {tk['sla_risk']} | Replies: {len(detail['replies'])} | "
                f"Assignee: {tk['assigned_to_name'] or 'Unassigned'}. "
                + (f"Suggested assignee: {rec_agent['name']} ({rec_agent['open_tickets']} open)." if rec_agent else "")
            ),
            "requires_confirmation": False,
            "data": {"ticket": tk, "reply_count": len(detail["replies"]), **rec_meta, "suggested_assignee": rec_agent},
            "session_id": sid,
        }

    # 4. Employee workload / assigned to E-102
    m_emp = re.search(r"\b(?:emp|e)[-\s]?(\d+)\b", low)
    if m_emp:
        num = m_emp.group(1)
        variants = {f"e-{num}", f"emp-{num}", f"emp-{int(num):04d}"}
        staff_user = next(
            (u for u in db.query(User).filter(User.tenant_id == tenant_id).all() if (u.employee_code or "").lower() in variants or str(u.id) == num),
            None,
        )
        if not staff_user:
            return {"intent": "employee_not_found", "reply": "No matching support employee found in this tenant.", "requires_confirmation": False, "data": {}, "session_id": sid}
        res = support_helpdesk_service.list_helpdesk_tickets(
            db, tenant_id=tenant_id, actor=actor, assigned_to_id=staff_user.id, limit=25
        )
        codes = ", ".join(f"{it['ticket_number']} ({it['status']})" for it in res["items"][:6])
        return {
            "intent": "list_by_assignee",
            "reply": f"{staff_user.full_name or staff_user.email} has {res['total']} assigned ticket(s)" + (f": {codes}." if codes else "."),
            "requires_confirmation": False,
            "data": res,
            "session_id": sid,
        }

    # 5. High-priority / SLA risk / Need escalation / Delayed shipments / Categorize prompt
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id).all()
    user_map, last_reply_map = _load_ticket_maps(db, tenant_id, tickets)
    serialized = [_serialize_ticket_row(t, user_map=user_map, last_reply_map=last_reply_map) for t in tickets]
    unresolved = [it for it in serialized if it["status"] not in ("resolved", "closed")]

    if "sla" in low or "breach" in low or "overdue" in low:
        risky = [it for it in unresolved if it["sla_risk"] in ("breached", "at_risk")]
        codes = ", ".join(f"{it['ticket_number']} ({it['sla_risk']})" for it in risky[:8])
        return {
            "intent": "sla_risk_list",
            "reply": f"{len(risky)} open ticket(s) are breached or close to breaching SLA" + (f": {codes}." if codes else "."),
            "requires_confirmation": False,
            "data": {"items": risky, "total": len(risky)},
            "session_id": sid,
        }

    if "escalat" in low:
        need_esc = [it for it in unresolved if it["sla_risk"] == "breached" or (it["priority"] in ("high", "critical") and it["awaiting_staff_response"]) or it["is_escalated"]]
        codes = ", ".join(f"{it['ticket_number']} ({it['priority']}/{it['sla_risk']})" for it in need_esc[:8])
        return {
            "intent": "escalation_recommendations",
            "reply": f"{len(need_esc)} ticket(s) escalated or recommended for escalation" + (f": {codes}." if codes else "."),
            "requires_confirmation": False,
            "data": {"items": need_esc, "total": len(need_esc)},
            "session_id": sid,
        }

    if "high" in low or "urgent" in low or "critical" in low:
        urgent = [it for it in unresolved if it["priority"] in ("high", "critical")]
        codes = ", ".join(f"{it['ticket_number']} ({it['priority']}: {it['subject'][:35]})" for it in urgent[:8])
        return {
            "intent": "high_priority_unresolved",
            "reply": f"Found {len(urgent)} high/critical priority unresolved ticket(s)" + (f": {codes}." if codes else "."),
            "requires_confirmation": False,
            "data": {"items": urgent, "total": len(urgent)},
            "session_id": sid,
        }

    if any(k in low for k in ("delay", "shipment", "find tickets")):
        ship_tks = [it for it in serialized if "delay" in (it["subject"] + " " + it["message"]).lower() or it["category"] in ("shipment", "delivery", "tracking")]
        codes = ", ".join(f"{it['ticket_number']} ({it['subject'][:35]})" for it in ship_tks[:8])
        return {
            "intent": "search_tickets",
            "reply": f"Found {len(ship_tks)} shipment/delay related ticket(s)" + (f": {codes}." if codes else "."),
            "requires_confirmation": False,
            "data": {"items": ship_tks, "total": len(ship_tks)},
            "session_id": sid,
        }

    if any(k in low for k in ("categor", "recommend", "assign")):
        rec_meta = _recommend_category_and_priority(text)
        rec_agent = _recommend_assignee_by_workload(db, tenant_id)
        return {
            "intent": "triage_recommendation",
            "reply": (
                f"Recommended Category: '{rec_meta['recommended_category']}' | Priority: '{rec_meta['recommended_priority']}' | "
                f"Team: {rec_meta['recommended_department']}"
                + (f" | Best Assignee: {rec_agent['name']} ({rec_agent['open_tickets']} open)." if rec_agent else ".")
            ),
            "requires_confirmation": False,
            "data": {**rec_meta, "suggested_assignee": rec_agent},
            "session_id": sid,
        }

    ov = support_helpdesk_service.get_helpdesk_overview(db, tenant_id=tenant_id, actor=actor)
    return {
        "intent": "helpdesk_summary",
        "reply": (
            f"Support Helpdesk Summary: {ov['total_tickets']} total tickets ({ov['new_tickets']} new, "
            f"{ov['open_tickets']} open, {ov['in_progress_tickets']} in progress, "
            f"{ov['pending_customer_responses']} waiting customer, {ov['awaiting_staff_responses']} awaiting staff, "
            f"{ov['escalated_tickets']} escalated, {ov['overdue_tickets']} overdue SLA)."
        ),
        "requires_confirmation": False,
        "data": ov,
        "session_id": sid,
    }


def confirm_helpdesk_agent_action(
    db: Session, *, tenant_id: int, actor: User, confirmation_token: str
) -> Dict[str, Any]:
    support_helpdesk_service._assert_staff_respond(db, actor, tenant_id)
    try:
        _, ctx = validate_and_consume_ops_confirmation(
            db,
            raw_token=confirmation_token,
            tenant_id=tenant_id,
            user_id=actor.id,
            allowed_operations=("ticket_escalate", "ticket_assign", "ticket_close"),
        )
    except OpsConfirmationError as exc:
        raise HelpdeskServiceError(exc.status_code, exc.detail)

    op = ctx["operation"]
    payload = dict(ctx["execution_payload"] or {})
    tid = int(payload["ticket_id"])

    if op == "ticket_escalate":
        detail = support_helpdesk_service.escalate_ticket(
            db, tenant_id=tenant_id, actor=actor, ticket_id=tid, reason=str(payload["reason"])
        )
        return {"executed": True, "operation": op, "message": f"Ticket {detail['ticket']['ticket_number']} escalated.", "result": detail}

    if op == "ticket_assign":
        detail = support_helpdesk_service.assign_helpdesk_ticket(
            db, tenant_id=tenant_id, actor=actor, ticket_id=tid, agent_id=int(payload["agent_id"]), reason=payload.get("reason")
        )
        return {"executed": True, "operation": op, "message": f"Ticket {detail['ticket']['ticket_number']} assigned.", "result": detail}

    if op == "ticket_close":
        detail = support_helpdesk_service.transition_ticket_status(
            db, tenant_id=tenant_id, actor=actor, ticket_id=tid, new_status="closed", reason=payload.get("reason")
        )
        return {"executed": True, "operation": op, "message": f"Ticket {detail['ticket']['ticket_number']} closed.", "result": detail}

    raise HelpdeskServiceError(400, f"Unsupported operation '{op}'.")
