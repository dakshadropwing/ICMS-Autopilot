"""Modular conversational handlers for the UniEx AI Admin Command Center.

Handles:
- Phase 1: Role-aware capabilities, limitations & department access explanations
- Phase 2: Focused cross-department BI queries & today-vs-yesterday cause analysis
- Phase 3 & 4: Multi-filter pending work queries, grouping, SLA/blocking/duplicate analysis & priority explanations
- Phase 5 & 9: Guided one-by-one task conversation controls & work-session memory queries
- Phase 8: Secure page handoff routing with strict RBAC & PII protection
- Phase 10: Multi-turn topic/filter continuity
"""
import datetime
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.ai.orchestrator.ops_orchestrator import ROLE_REQUIREMENTS
from app.ai.tools.registry import tool_registry
from app.ai_admin.access import (
    allowed_departments_for_user,
    can_access_department,
    resolve_user_timezone,
)
from app.ai_admin.bi_engine import build_daily_report
from app.ai_admin.pending_work import collect_pending_work
from app.ai_admin.task_orchestrator import (
    create_or_get_work_session,
    defer_task,
    pause_work_session,
    prioritize_task,
    request_task_execution,
    resume_work_session,
    serialize_work_session,
    skip_task,
    verify_task_completion,
)
from app.models.admin_ai import AdminAIWorkSession
from app.models.audit_log import AuditLog
from app.models.cash import Exception_
from app.models.crm import CRMLead
from app.models.invoice import Invoice
from app.models.kyc import KYCDocument
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.admin_ai import (
    AdminAIChatOut,
    PendingTaskOut,
    WorkSessionOut,
)
from app.services import audit_service


def _forbidden(
    db: Session,
    *,
    conv_sid: str,
    tenant_id: int,
    user: User,
    department: str,
    intent: str = "forbidden",
) -> AdminAIChatOut:
    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.forbidden",
        entity_type="AdminAICommandCenter",
        entity_id=department,
    )
    db.commit()
    return AdminAIChatOut(
        reply=f"Your role (`{user.role}`) does not have authorization to access `{department}` records or operations.",
        session_id=conv_sid,
        intent=intent,
        department=department,
        status="forbidden",
    )


def handle_capability_question(
    text_l: str,
    *,
    db: Session,
    conv_sid: str,
    tenant_id: int,
    user: User,
) -> Optional[AdminAIChatOut]:
    triggers = (
        "what can you help me with",
        "what can you do",
        "explain what you can do",
        "which departments can you access",
        "what departments",
        "administrative operations can you perform",
        "explain your limitations",
        "your limitations",
        "how can you help me manage today",
        "help me manage today's operations",
    )
    if not any(t in text_l for t in triggers):
        return None

    depts = sorted(allowed_departments_for_user(user))
    intents = sorted(i for i, roles in ROLE_REQUIREMENTS.items() if user.role in roles)
    tz = resolve_user_timezone(db, user)
    tools_cnt = len(tool_registry.list_tools())
    lines = [
        f"### UniEx AI Admin Command Center (`{user.role}` | Tenant #{tenant_id} | {tz})",
        "I am your operations & analytics command center connected to UniEx live databases and operational services.",
        "",
        f"**Authorized Departments ({len(depts)}):** " + ", ".join(f"`{d}`" for d in depts),
        f"**Authorized Tool Domains ({len(intents)} / {tools_cnt} registered tools):** " + ", ".join(f"`{i}`" for i in intents),
        "",
        "**What I can do right now:**",
        "- **Daily & Period Business Reports:** Aggregate live metrics across shipments, finance, KYC, CRM, pickups, hubs, support, and marketing (`today`, `yesterday`, `week`, `month`, and day-over-day comparisons).",
        "- **Pending Work & P0–P3 Prioritization:** Discover, deduplicate, and score actionable work across departments, explain SLA deadlines, and detect blockers.",
        "- **One-by-One Guided Execution:** Walk through your work queue step-by-step, propose safe actions with explicit confirmation, verify DB completion, skip, defer, override priorities, or pause/resume sessions.",
        "- **Direct Operational Operations:** Quotes & pricing explanations, pickup/rider matching, payment status & ledger lookups, exception triage, CRM pipeline & lead drafting, coupon validation, and workflow guidance.",
        "",
        "**Strict Security & Operational Boundaries:**",
        "- **KYC & Business Verification:** Government IDs (`aadhaar`, `passport`, `pan`, `biz_*`) are never displayed or approved inside chat; I generate **Secure Page Handoffs** to `/kyc` or `/business-kyc`.",
        "- **Marketing & CMS Publishing:** Bulk campaign sending and Blog/CMS publishing are blocked in chat and remain gated inside Marketing (`/marketing`) and CMS (`/cms`, `/blog`) portals.",
        "- **Rate Cards & Hub Config:** Rate slab edits and hub CRUD stay in Pricing Console (`/pricing`) and Hub Workspaces (`/hubs`).",
        "- **Confirmation & RBAC:** Every state mutation requires server-side confirmation (`confirm=true`), backend role verification, and an immutable audit log entry.",
    ]
    return AdminAIChatOut(
        reply="\n".join(lines),
        session_id=conv_sid,
        intent="capabilities",
        status="ok",
    )


def handle_focused_bi_or_topic(
    clean_msg: str,
    text_l: str,
    state: Dict[str, Any],
    *,
    db: Session,
    tenant_id: int,
    user: User,
    conv_sid: str,
) -> Optional[AdminAIChatOut]:
    """Answer specific BI / count / topical operational questions deterministically."""
    # Phase 10-C: Follow-up explanation of report comparison/decrease
    if state.get("last_topic") == "daily_report" and any(
        kw in text_l for kw in ("explain the decrease", "why did it decrease", "explain the drop", "why did revenue drop", "why did bookings")
    ):
        if not can_access_department(user, "finance") and not can_access_department(user, "shipments"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="finance")
        rep = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", compare_previous=True)
        comp = rep.comparison or {}
        deltas = comp.get("deltas") or {}
        rev_c = deltas.get("finance.booked_revenue_inr", {})
        col_c = deltas.get("finance.collected_inr", {})
        bk_c = deltas.get("shipments.total_bookings", {})
        fin_sec = next((d for d in rep.departments if d.department == "finance"), None)
        fin_m = {m.key: m.value for m in fin_sec.metrics} if fin_sec else {}
        lines = [
            f"### Comparison Analysis: Today vs Yesterday ({rep.timezone})",
            "",
            "**Proven Data Points (Direct DB Metrics):**",
            f"- **Bookings:** Today `{bk_c.get('current', 0)}` vs Yesterday `{bk_c.get('previous', 0)}` (delta `{bk_c.get('delta', 0):+}`).",
            f"- **Booked Revenue:** Today INR `{float(rev_c.get('current', 0.0)):,.2f}` vs Yesterday INR `{float(rev_c.get('previous', 0.0)):,.2f}` (delta INR `{float(rev_c.get('delta', 0.0)):+,.2f}`).",
            f"- **Collected Payments:** Today INR `{float(col_c.get('current', 0.0)):,.2f}` vs Yesterday INR `{float(col_c.get('previous', 0.0)):,.2f}` (delta INR `{float(col_c.get('delta', 0.0)):+,.2f}`).",
            f"- **Uncollected Checkout Backlog:** `{fin_m.get('pending_payments', 0)}` active shipment(s) still in pending/failed payment status and `{fin_m.get('outstanding_invoices', 0)}` draft/unpaid invoice(s).",
            "",
            "**Likely Operational Explanations (Non-Proven Hypotheses to Verify):**",
            "- Lower new booking intake so far in the current day window compared to yesterday's full/prior window.",
            "- Existing bookings awaiting payment capture or pickup completion (`pending_payments`) rather than gateway failure.",
        ]
        return AdminAIChatOut(
            reply="\n".join(lines),
            session_id=conv_sid,
            intent="daily_report",
            department="Finance",
            status="ok",
            report=rep,
        )

    # 1. Business verification applications count / list (separate from Customer KYC!)
    if "business verification" in text_l or "business kyc" in text_l:
        if not can_access_department(user, "business_kyc") and not can_access_department(user, "kyc"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="business_kyc")
        biz_docs = (
            db.query(KYCDocument, User)
            .join(User, KYCDocument.user_id == User.id)
            .filter(
                User.tenant_id == tenant_id,
                KYCDocument.status == "pending",
                KYCDocument.is_superseded.is_(False),
                KYCDocument.doc_type.startswith("biz_"),
            )
            .all()
        )
        by_u: Dict[int, List[KYCDocument]] = {}
        for d, _ in biz_docs:
            by_u.setdefault(d.user_id, []).append(d)
        state["last_topic"] = "business_kyc"
        handoff = {
            "required": True,
            "task_id": f"biz_kyc:{next(iter(by_u.keys()))}" if by_u else "biz_kyc:queue",
            "title": "Business Verification Review Queue",
            "record_url": "/business-kyc",
            "reason": "Agency/Business KYC documents (`biz_*`) contain confidential registration/GST/PAN records and must be inspected inside `/business-kyc`.",
        }
        msg = (
            f"There are **{len(by_u)}** pending Business Verification application(s) ({len(biz_docs)} `biz_*` document(s))."
            if by_u
            else "There are **0** pending Business Verification applications right now (note: Customer KYC queue has separate personal ID documents)."
        )
        return AdminAIChatOut(
            reply=msg,
            session_id=conv_sid,
            intent="kyc_review",
            department="Compliance & KYC",
            status="ok",
            secure_handoff=handoff,
        )

    # 2. Customer KYC stats & filtered list
    if any(k in text_l for k in ("kyc applications", "only pending kyc", "pending kyc", "awaiting verification")):
        if not can_access_department(user, "kyc"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="kyc")
        pending = collect_pending_work(db, tenant_id=tenant_id, user=user, department="kyc", limit=50)
        state["last_topic"] = "kyc"
        state["last_task_ids"] = [t.task_id for t in pending.items]
        lines = [f"Found **{pending.total}** pending Customer KYC application(s) awaiting verification:"]
        for t in pending.items[:10]:
            sla_tag = " **[SLA BREACHED >48h]**" if t.sla_breached else f" ({t.pending_duration_hours:.1f}h waiting)"
            lines.append(f"- **[{t.priority}] {t.title}** — {t.description}{sla_tag}")
        handoff = None
        if pending.items:
            first = pending.items[0]
            handoff = {
                "required": True,
                "task_id": first.task_id,
                "title": first.title,
                "record_url": first.record_url,
                "reason": first.handoff_reason or "Sensitive government IDs require Secure Page Handoff.",
            }
        return AdminAIChatOut(
            reply="\n".join(lines),
            session_id=conv_sid,
            intent="kyc_review",
            department="Compliance & KYC",
            status="ok",
            pending_work=pending,
            secure_handoff=handoff,
        )

    # 3. Today's shipment statistics
    if any(k in text_l for k in ("shipment statistics", "shipment stats", "today's shipments", "shipments summary")):
        if not can_access_department(user, "shipments"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="shipments")
        rep = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", compare_previous=False)
        sec = next((d for d in rep.departments if d.department == "shipments"), None)
        state["last_topic"] = "shipments"
        lines = [f"### Shipments Summary — {rep.reporting_period} ({rep.timezone})"]
        if sec and sec.available:
            for m in sec.metrics:
                lines.append(f"- **{m.label}:** {m.value}")
            total_all = db.query(Shipment).filter(Shipment.tenant_id == tenant_id).count()
            lines.append(f"- **Total Cumulative Shipments (Tenant):** {total_all}")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="daily_report", department="Operations", status="ok", report=rep)

    # 4. Revenue & payment summary (defer full comparison queries like "Compare today's revenue with yesterday" to wants_report)
    if "compare" not in text_l and "yesterday" not in text_l and any(
        k in text_l for k in ("revenue and payment", "payment summary", "today's revenue", "revenue summary")
    ):
        if not can_access_department(user, "finance") and not can_access_department(user, "payments"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="finance")
        rep = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", compare_previous=False)
        sec = next((d for d in rep.departments if d.department == "finance"), None)
        state["last_topic"] = "finance"
        lines = [f"### Revenue & Payment Summary — {rep.reporting_period} ({rep.timezone})"]
        if sec and sec.available:
            for m in sec.metrics:
                u = f" {m.unit}" if m.unit else ""
                lines.append(f"- **{m.label}:** {m.value}{u}")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="daily_report", department="Finance", status="ok", report=rep)

    # 5. Payments pending / failed / discrepancies
    if any(k in text_l for k in ("payments are pending", "pending payments", "failed payments", "payment discrepancies")):
        if not can_access_department(user, "payments") and not can_access_department(user, "finance"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="payments")
        pending_ships = (
            db.query(Shipment)
            .filter(Shipment.tenant_id == tenant_id, Shipment.status != "cancelled", Shipment.payment_status == "pending")
            .order_by(Shipment.created_at.desc())
            .all()
        )
        failed_ships = (
            db.query(Shipment)
            .filter(Shipment.tenant_id == tenant_id, Shipment.status != "cancelled", Shipment.payment_status == "failed")
            .all()
        )
        bal_ships = (
            db.query(Shipment)
            .filter(Shipment.tenant_id == tenant_id, Shipment.status != "cancelled", Shipment.balance_due > 0)
            .all()
        )
        failed_tx = (
            db.query(Payment)
            .join(Shipment, Payment.shipment_id == Shipment.id)
            .filter(Shipment.tenant_id == tenant_id, Payment.status == "failed")
            .count()
        )
        pending_amt = sum(float(s.total_price or 0.0) for s in pending_ships)
        lines = [
            f"### Payment Status Overview (Tenant #{tenant_id})",
            f"- **Pending-Payment Shipments:** **{len(pending_ships)}** (Total INR `{pending_amt:,.2f}`)",
            f"- **Failed Shipments / Gateway Failed Transactions:** **{len(failed_ships)}** shipments / **{failed_tx}** gateway transactions",
            f"- **Re-weight / Balance-Due Discrepancies:** **{len(bal_ships)}**",
        ]
        for s in pending_ships[:6]:
            lines.append(f"  - `{s.booking_number}`: INR {float(s.total_price or 0):,.2f} (`{s.payment_status}`, status `{s.status}`)")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="payment", department="Finance", status="ok")

    # 6. Pickups pending / unassigned pickups
    if any(k in text_l for k in ("pickups are pending", "all pending pickups", "pending pickups", "unassigned pickups")):
        if not can_access_department(user, "pickup"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="pickup")
        only_unassigned = "unassigned" in text_l
        q = db.query(Shipment).filter(
            Shipment.tenant_id == tenant_id,
            Shipment.status.in_(["booked", "pending", "confirmed", "pickup_failed"]),
        )
        if only_unassigned:
            q = q.filter(Shipment.assigned_rider_id.is_(None))
        ships = q.order_by(Shipment.created_at.asc()).all()
        unassigned_cnt = sum(1 for s in ships if s.assigned_rider_id is None)
        state["last_topic"] = "pickup"
        state["last_shipment_ids"] = [s.id for s in ships]
        state["last_task_ids"] = [f"pickup_unassigned:{s.id}" for s in ships if s.assigned_rider_id is None]
        label = "unassigned" if only_unassigned else "pending"
        lines = [f"Found **{len(ships)}** {label} pickup(s) across the tenant ({unassigned_cnt} unassigned):"]
        for s in ships[:10]:
            rider_txt = f"Rider #{s.assigned_rider_id}" if s.assigned_rider_id else "Unassigned"
            lines.append(f"- `{s.booking_number}` ({s.sender_city or s.sender_pincode or 'N/A'} -> {s.receiver_country}) | `{s.status}` | Pickup: {s.pickup_date or 'TBD'} | {rider_txt}")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="pickup", department="Operations", status="ok")

    # 6b. Available / on-duty riders query (Phase 6 & Phase 10-B)
    if any(k in text_l for k in ("available riders", "suggest riders", "eligible riders", "on-duty riders")):
        if not can_access_department(user, "pickup"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="pickup")
        riders = (
            db.query(User)
            .filter(
                User.tenant_id == tenant_id,
                User.role.in_(["pickup_executive", "driver"]),
                User.is_active.is_(True),
            )
            .order_by(User.is_on_duty.desc(), User.id.asc())
            .all()
        )
        on_duty = [r for r in riders if getattr(r, "is_on_duty", False)]
        state["last_topic"] = "pickup"
        lines = [f"Found **{len(on_duty)}** on-duty rider(s) ({len(riders)} total active pickup staff):"]
        for r in riders[:10]:
            duty = "On Duty" if getattr(r, "is_on_duty", False) else "Off Duty"
            lines.append(f"- **Rider #{r.id}** (`{r.full_name or r.email}`, `{r.role}`, hub `{r.hub_id or 'All'}`): `{duty}`")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="pickup", department="Operations", status="ok")

    # 7. Shipment exceptions & unresolved NDRs
    if any(k in text_l for k in ("shipment exceptions", "unresolved shipment exceptions", "open exceptions", "open shipment exceptions")):
        if not can_access_department(user, "exceptions") and not can_access_department(user, "operations"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="exceptions")
        excs = (
            db.query(Exception_, Shipment)
            .join(Shipment, Exception_.shipment_id == Shipment.id)
            .filter(Shipment.tenant_id == tenant_id, Exception_.status.in_(["open", "investigating", "escalated"]))
            .all()
        )
        exc_ship_ids = {e.shipment_id for e, _ in excs}
        ndrs = (
            db.query(Shipment)
            .filter(Shipment.tenant_id == tenant_id, Shipment.status == "ndr")
            .all()
        )
        unflagged_ndrs = [s for s in ndrs if s.id not in exc_ship_ids]
        lines = [
            f"### Open Shipment Exceptions & Unresolved NDRs",
            f"- **Formal Exception Tickets Open:** **{len(excs)}**",
            f"- **Active NDR Shipments Without Open Exception Ticket:** **{len(unflagged_ndrs)}** (Total needing resolution: **{len(excs) + len(unflagged_ndrs)}**)",
        ]
        for exc, ship in excs[:8]:
            lines.append(f"- **Exception #{exc.id}** (`{ship.booking_number}`, `{exc.severity}`): {exc.title or exc.exception_type}")
        for s in unflagged_ndrs[:8]:
            lines.append(f"- **NDR Shipment `{s.booking_number}`** ({s.receiver_country}, INR {float(s.total_price or 0):,.2f}): status `ndr` — ready for NDR classification/resolution.")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="qa_exception", department="Operations", status="ok")

    # 8. Invoices requiring attention
    if "invoices require attention" in text_l or "how many invoices" in text_l or "unpaid invoices" in text_l:
        if not can_access_department(user, "invoices") and not can_access_department(user, "finance"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="invoices")
        invs = (
            db.query(Invoice)
            .filter(Invoice.tenant_id == tenant_id, Invoice.status.in_(["draft", "pending", "unpaid", "overdue"]))
            .order_by(Invoice.created_at.asc())
            .all()
        )
        total_amt = sum(float(i.grand_total or 0.0) for i in invs)
        lines = [f"**{len(invs)}** invoice(s) require attention (total INR `{total_amt:,.2f}`):"]
        for inv in invs[:10]:
            lines.append(f"- `{inv.invoice_number}` (`{inv.status}`) — {inv.consignee_name or 'N/A'}, INR {float(inv.grand_total or 0):,.2f}")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="accounts", department="Finance", status="ok")

    # 9. CRM leads today / requiring follow-up
    if any(k in text_l for k in ("crm leads", "leads were generated today", "leads require follow-up", "leads need follow-up")):
        if not can_access_department(user, "crm"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="crm")
        rep = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", compare_previous=False)
        sec = next((d for d in rep.departments if d.department == "crm_sales"), None)
        m_map = {m.key: m.value for m in sec.metrics} if sec else {}
        total_open = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.pipeline_stage.notin_(["Won", "Lost"])).count()
        lines = [
            f"### CRM & Leads Summary — {rep.reporting_period} ({rep.timezone})",
            f"- **CRM Leads Generated Today:** **{m_map.get('new_leads', 0)}**",
            f"- **Overdue Follow-ups / Leads Needing Immediate Follow-up:** **{m_map.get('overdue_followups', 0)}** follow-ups, **{m_map.get('leads_requiring_attention', 0)}** scheduled leads",
            f"- **Total Open Active Leads (All Time):** **{total_open}**",
        ]
        state["last_topic"] = "crm"
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="crm", department="CRM & Sales", status="ok", report=rep)

    # 10. Customer support statistics & unresolved tickets
    if any(k in text_l for k in ("support statistics", "support stats", "unresolved support tickets", "support tickets")):
        if not can_access_department(user, "support"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="support")
        rep = build_daily_report(db, tenant_id=tenant_id, user=user, period="today", compare_previous=False)
        sec = next((d for d in rep.departments if d.department == "customer_support"), None)
        lines = [f"### Customer Support Summary — {rep.reporting_period} ({rep.timezone})"]
        if sec and sec.available:
            for m in sec.metrics:
                lines.append(f"- **{m.label}:** {m.value}")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="support", department="Support", status="ok", report=rep)

    return None


def handle_filtered_pending_or_priority(
    text_l: str,
    state: Dict[str, Any],
    *,
    db: Session,
    tenant_id: int,
    user: User,
    conv_sid: str,
    active_ws_id: Optional[str],
) -> Optional[AdminAIChatOut]:
    """Handle Phase 3 filtered work queries, Phase 4 priority reasoning, and Phase 10 follow-up filters."""
    topic = state.get("last_topic")

    # Contextual follow-up triggers (Phase 10-A / 10-B)
    is_age_followup = any(k in text_l for k in ("exceeded 48", "more than 48 hours", "pending for more than 48", "over 48h", "> 48"))
    is_sla_query = any(k in text_l for k in ("exceeded their sla", "sla deadlines", "nearest sla", "breached sla"))
    is_prio_filter = any(k in text_l for k in ("critical and high-priority", "critical and high priority", "p0 and p1", "only critical"))
    is_group_dept = "department-wise" in text_l or "group pending work" in text_l
    is_blocking = any(k in text_l for k in ("blocking other operations", "blocking other workflows", "tasks blocking"))
    is_dups = "duplicate pending" in text_l or "duplicate" in text_l and "record" in text_l
    is_fin_impact = "highest financial impact" in text_l
    is_cust_impact = "affecting customers" in text_l
    is_why_crit = bool(re.search(r"why\s+(?:is\s+)?(?:the\s+)?highest[- ]priority", text_l)) or "why highest priority" in text_l
    is_defer_explain = "what happens if i defer" in text_l
    is_followup_prio = text_l in ("prioritize them.", "prioritize them", "start with the most urgent one.", "start with the most urgent one")
    is_unassigned_followup = topic == "pickup" and ("which are unassigned" in text_l or "unassigned" in text_l)

    if is_unassigned_followup:
        return handle_focused_bi_or_topic(
            "show unassigned pickups",
            "show unassigned pickups",
            state,
            db=db,
            tenant_id=tenant_id,
            user=user,
            conv_sid=conv_sid,
        )

    if not any([
        is_age_followup, is_sla_query, is_prio_filter, is_group_dept, is_blocking,
        is_dups, is_fin_impact, is_cust_impact, is_why_crit, is_defer_explain, is_followup_prio,
    ]):
        return None

    dept_filter = topic if topic in ("kyc", "crm", "pickup", "payments", "invoices") and (is_age_followup or is_followup_prio) else None
    if "hub operations" in text_l:
        dept_filter = "hub"
    pending = collect_pending_work(db, tenant_id=tenant_id, user=user, department=dept_filter, limit=100, offset=0)
    items: List[PendingTaskOut] = list(pending.items)

    if is_why_crit:
        if not items:
            return AdminAIChatOut(reply="There are no open pending tasks right now.", session_id=conv_sid, intent="pending_work", status="ok")
        top = items[0]
        exp = top.priority_explanation
        reply = (
            f"### Why `[{top.priority}] {top.title}` is Highest Priority (Score {top.priority_score:.0f}/100)\n"
            f"- **Department / Module:** {top.department} (`{top.source_module}`)\n"
            f"- **Scoring Rationale:** {exp.why_priority}\n"
            f"- **Delay Consequence:** {exp.delay_consequence}\n"
            f"- **Pending Duration:** {top.pending_duration_hours or 0:.1f}h\n"
            f"- **Recommended Action:** {top.recommended_action}"
        )
        return AdminAIChatOut(reply=reply, session_id=conv_sid, intent="pending_work", status="ok", pending_work=pending)

    if is_defer_explain:
        reply = (
            "### Impact of Deferring a P1 Task\n"
            "- Its status becomes **`deferred`** with a mandatory reason and `deferred_until` timestamp (default 24h) and is logged to `AuditLog` (`admin_ai.task_deferred`).\n"
            "- It moves out of the immediate open queue (`current_task` advances to the next highest-priority open task), while remaining visible in the drawer under Deferred.\n"
            "- **Operational Risk:** Downstream SLA clocks (e.g., 48h KYC verification or scheduled pickup dispatch) continue running on the underlying DB record — once the defer window expires or priority is re-evaluated, it returns to the open queue."
        )
        return AdminAIChatOut(reply=reply, session_id=conv_sid, intent="pending_work", status="ok")

    if is_dups:
        ids = [t.task_id for t in items]
        dups = len(ids) - len(set(ids))
        reply = (
            f"### Duplicate Pending Record Audit\n"
            f"- Evaluated **{len(items)}** active task(s); unique `task_id` count: **{len(set(ids))}** (**{dups}** unmerged duplicates).\n"
            "- **Active Cross-Module Deduplication Rules:** Multiple pending Customer KYC documents collapse into one `kyc_user:<user_id>` task; NDR shipments with an active `Exception_` ticket appear once as `exception:<id>` rather than duplicating `shipment_issue:<id>`; CRM leads with open `CRMFollowUp` rows are merged under `crm_followup:<id>`."
        )
        return AdminAIChatOut(reply=reply, session_id=conv_sid, intent="pending_work", status="ok", pending_work=pending)

    if is_followup_prio and ("most urgent" in text_l or "start with" in text_l):
        ws = create_or_get_work_session(
            db,
            tenant_id=tenant_id,
            user=user,
            session_id=None,
            department=dept_filter,
            conversation_session_id=conv_sid,
        )
        state["work_session_id"] = ws.session_id
        ct = ws.current_task
        if ct and ct.requires_secure_handoff:
            handoff = {
                "required": True,
                "task_id": ct.task_id,
                "title": ct.title,
                "record_url": ct.record_url or "/",
                "reason": ct.recommended_action or "Protected document review requires secure workspace.",
            }
            return AdminAIChatOut(
                reply=f"Starting with **[{ct.priority}] {ct.title}** (score {ct.priority_score:.0f}/100): {ct.description}\nBecause this involves protected review, use the Secure Handoff card below.",
                session_id=conv_sid,
                intent="task_execution",
                department=ct.department,
                status="ok",
                work_session=ws,
                current_task=ct,
                secure_handoff=handoff,
            )
        return AdminAIChatOut(
            reply=(f"Starting with **[{ct.priority}] {ct.title}**: {ct.recommended_action}" if ct else "No open tasks to start."),
            session_id=conv_sid,
            intent="task_execution",
            status="ok",
            work_session=ws,
            current_task=ct,
        )

    if is_group_dept:
        lines = [f"### Pending Work Grouped by Department (Total: {pending.total})"]
        for dept_name, cnt in sorted(pending.department_counts.items(), key=lambda kv: -kv[1]):
            dept_items = [t for t in items if t.department == dept_name]
            lines.append(f"- **{dept_name}: {cnt} task(s)**")
            for t in dept_items[:4]:
                lines.append(f"  - `[{t.priority}]` {t.title} ({t.pending_duration_hours or 0:.1f}h)")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="pending_work", status="ok", pending_work=pending)

    # Apply specific filters cleanly
    title_label = "Filtered Pending Work"
    if is_prio_filter:
        items = [t for t in items if t.priority in ("P0", "P1")]
        title_label = "Critical & High-Priority Tasks (P0 & P1)"
    elif is_age_followup:
        items = [t for t in items if (t.pending_duration_hours or 0.0) >= 48.0]
        title_label = f"Tasks Pending > 48 Hours" + (f" ({dept_filter.upper()})" if dept_filter else "")
    elif is_sla_query:
        sla_items = [t for t in items if t.sla_breached or t.sla_deadline]
        sla_items.sort(key=lambda t: (0 if t.sla_breached else 1, t.priority_explanation.factors.get("sla_hours_remaining") or 9999))
        items = sla_items
        title_label = "SLA-Tracked & Breached Tasks (Nearest Deadlines First)"
    elif is_blocking:
        items = [t for t in items if t.priority_explanation.factors.get("blocks_workflow") or "blocks downstream" in t.priority_explanation.why_priority.lower()]
        title_label = "Tasks Blocking Downstream Workflows"
    elif is_fin_impact:
        items = sorted([t for t in items if (t.financial_impact_inr or 0.0) > 0], key=lambda t: -(t.financial_impact_inr or 0.0))
        title_label = "Tasks Ranked by Financial Impact (INR)"
    elif is_cust_impact:
        items = [t for t in items if t.priority_explanation.factors.get("customer_impact") in ("high", "critical")]
        title_label = "Customer-Impacting Tasks"

    if not items:
        return AdminAIChatOut(
            reply=f"### {title_label}\nFound **0** matching pending task(s).",
            session_id=conv_sid,
            intent="pending_work",
            status="ok",
        )

    lines = [f"### {title_label} ({len(items)} task(s))"]
    for t in items[:10]:
        fin = f" | INR {t.financial_impact_inr:,.0f}" if t.financial_impact_inr else ""
        sla = " | SLA BREACHED" if t.sla_breached else (f" | {t.pending_duration_hours:.1f}h" if t.pending_duration_hours else "")
        lines.append(f"- **[{t.priority}] {t.title}** [{t.department}]{sla}{fin} — {t.priority_explanation.why_priority}")
    return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="pending_work", status="ok", pending_work=pending)


def _find_latest_ws(db: Session, tenant_id: int, user: User, active_ws_id: Optional[str]) -> Optional[AdminAIWorkSession]:
    if active_ws_id:
        ws = (
            db.query(AdminAIWorkSession)
            .filter(
                AdminAIWorkSession.session_id == active_ws_id,
                AdminAIWorkSession.tenant_id == tenant_id,
                AdminAIWorkSession.admin_user_id == user.id,
            )
            .first()
        )
        if ws:
            return ws
    return (
        db.query(AdminAIWorkSession)
        .filter(AdminAIWorkSession.tenant_id == tenant_id, AdminAIWorkSession.admin_user_id == user.id)
        .order_by(AdminAIWorkSession.last_activity_at.desc())
        .first()
    )


def handle_work_session_conversation(
    clean_msg: str,
    text_l: str,
    state: Dict[str, Any],
    *,
    db: Session,
    tenant_id: int,
    user: User,
    conv_sid: str,
    active_ws_id: Optional[str],
    idempotency_key: Optional[str],
) -> Optional[AdminAIChatOut]:
    """Handle Phase 5 & Phase 9 natural-language task & work session commands."""
    # Phase 9 memory queries
    is_last_done = "last completed task" in text_l
    is_which_working = "which task was i working on" in text_l or "current task" in text_l
    is_what_remains = "what tasks remain" in text_l or "remaining tasks" in text_l
    is_why_skipped = "why did i skip" in text_l
    is_continue = "continue from where i stopped" in text_l or "resume my previous session" in text_l or "resume session" in text_l
    is_pause = "pause the current session" in text_l or "pause session" in text_l

    # Phase 5 task controls
    is_more_info = any(k in text_l for k in ("more information about this task", "details about this task", "more info on this task"))
    is_why_imp = any(k in text_l for k in ("why is this task important", "what happens if i skip it", "what happens if i skip"))
    is_skip = bool(re.search(r"\bskip\s+(this\s+task|it|current)\b", text_l)) and "what happens" not in text_l
    is_defer = bool(re.search(r"\bdefer\s+(this\s+task|it|current)\b", text_l))
    prio_m = re.search(r"\b(?:change|set|override|move)\s+(?:this\s+task(?:'s)?(?:\s+priority)?|priority)\s+(?:to\s+)?(p[0-3])\b", text_l)
    is_exec_cur = any(k in text_l for k in ("let's complete this task", "lets complete this task", "complete this task", "execute current task", "resolve current task", "assign available riders to pending pickups"))
    is_assign_first = state.get("last_topic") == "pickup" and "assign the first one" in text_l
    is_next_task = "next task" in text_l or "start work" in text_l or "verify current task" in text_l

    if not any([
        is_last_done, is_which_working, is_what_remains, is_why_skipped, is_continue, is_pause,
        is_more_info, is_why_imp, is_skip, is_defer, bool(prio_m), is_exec_cur, is_assign_first, is_next_task,
    ]):
        return None

    ws_row = None if is_assign_first else _find_latest_ws(db, tenant_id, user, active_ws_id)
    if ws_row is None and (is_last_done or is_why_skipped or is_pause):
        return AdminAIChatOut(reply="No active work session found yet. Ask me to prioritize pending work first.", session_id=conv_sid, intent="task_execution", status="ok")

    if is_pause and ws_row is not None:
        ws_out = pause_work_session(db, session_id=ws_row.session_id, tenant_id=tenant_id, user=user)
        state["work_session_id"] = ws_out.session_id
        return AdminAIChatOut(
            reply=f"Paused work session `{ws_out.title}` ({ws_out.progress.completed_tasks}/{ws_out.progress.total_tasks} completed). Say **Resume my previous session** anytime to continue.",
            session_id=conv_sid,
            intent="task_execution",
            status="ok",
            work_session=ws_out,
        )

    ws_out = (
        resume_work_session(db, session_id=ws_row.session_id, tenant_id=tenant_id, user=user)
        if ws_row is not None
        else create_or_get_work_session(
            db,
            tenant_id=tenant_id,
            user=user,
            department="pickup" if is_assign_first else None,
            conversation_session_id=conv_sid,
        )
    )
    state["work_session_id"] = ws_out.session_id

    if is_last_done:
        completed = [t for t in ws_row.tasks if t.status == "completed"]
        completed.sort(key=lambda t: t.completed_at or t.updated_at or datetime.datetime.min, reverse=True)
        if not completed:
            return AdminAIChatOut(reply="No tasks have been completed yet in this work session.", session_id=conv_sid, intent="task_execution", status="ok", work_session=ws_out)
        last_t = completed[0]
        return AdminAIChatOut(
            reply=f"Your last completed task was **[{last_t.priority}] {last_t.title}** (`{last_t.task_id}`, completed at `{last_t.completed_at.isoformat() if last_t.completed_at else 'N/A'}`).",
            session_id=conv_sid,
            intent="task_execution",
            status="ok",
            work_session=ws_out,
        )

    if is_why_skipped:
        skipped = [t for t in ws_row.tasks if t.status == "skipped"]
        if not skipped:
            return AdminAIChatOut(reply="No skipped tasks are recorded in this work session.", session_id=conv_sid, intent="task_execution", status="ok", work_session=ws_out)
        skipped.sort(key=lambda t: t.updated_at or datetime.datetime.min, reverse=True)
        last_sk = skipped[0]
        audit_row = (
            db.query(AuditLog)
            .filter(AuditLog.tenant_id == tenant_id, AuditLog.action == "admin_ai.task_skipped", AuditLog.entity_id == last_sk.task_id)
            .order_by(AuditLog.id.desc())
            .first()
        )
        reason = (audit_row.reason if audit_row and audit_row.reason else None) or "Skipped via chat"
        return AdminAIChatOut(
            reply=f"You skipped **{last_sk.title}** (`{last_sk.task_id}`) with recorded reason: *{reason}*.",
            session_id=conv_sid,
            intent="task_execution",
            status="ok",
            work_session=ws_out,
        )

    if is_what_remains:
        open_tasks = [t for t in ws_out.tasks if t.status in ("pending", "in_progress", "awaiting_handoff", "blocked")]
        lines = [
            f"**{len(open_tasks)}** task(s) remain in session `{ws_out.title}` "
            f"(Completed: {ws_out.progress.completed_tasks}, Skipped: {ws_out.progress.skipped_tasks}, Deferred: {ws_out.progress.deferred_tasks}):"
        ]
        for t in open_tasks[:10]:
            lines.append(f"- `[{t.priority}]` **{t.title}** (`{t.status}`)")
        return AdminAIChatOut(reply="\n".join(lines), session_id=conv_sid, intent="task_execution", status="ok", work_session=ws_out, current_task=ws_out.current_task)

    ct = ws_out.current_task
    if is_more_info or is_which_working:
        if not ct:
            return AdminAIChatOut(reply="All queued tasks in this work session are finished.", session_id=conv_sid, intent="task_execution", status="ok", work_session=ws_out)
        why = ct.priority_explanation.why_priority if ct.priority_explanation else ct.priority_reason
        cons = ct.priority_explanation.delay_consequence if ct.priority_explanation else "May affect downstream SLA."
        reply = (
            f"### Current Task Details — `[{ct.priority}] {ct.title}`\n"
            f"- **Task ID:** `{ct.task_id}` | **Department:** {ct.department} | **Status:** `{ct.status}`\n"
            f"- **Record:** `{ct.record_type}` `{ct.record_id}` ([{ct.record_url}]({ct.record_url or '/'}))\n"
            f"- **Summary:** {ct.description}\n"
            f"- **Priority Score:** {ct.priority_score:.0f}/100 — {why}\n"
            f"- **Delay Consequence:** {cons}\n"
            f"- **Recommended Action:** {ct.recommended_action}"
        )
        return AdminAIChatOut(reply=reply, session_id=conv_sid, intent="task_execution", department=ct.department, status="ok", work_session=ws_out, current_task=ct)

    if is_why_imp and ct:
        why = ct.priority_explanation.why_priority if ct.priority_explanation else ct.priority_reason
        cons = ct.priority_explanation.delay_consequence if ct.priority_explanation else "Delays SLA resolution."
        action_note = "Skipping keeps it in **skipped** (NOT completed) and moves to the next task; the underlying record remains unresolved." if "skip" in text_l else ""
        return AdminAIChatOut(
            reply=f"**{ct.title} (`{ct.priority}`)**: {why}\n**If delayed/skipped:** {cons} {action_note}".strip(),
            session_id=conv_sid,
            intent="task_execution",
            department=ct.department,
            status="ok",
            work_session=ws_out,
            current_task=ct,
        )

    if is_skip and ct:
        res = skip_task(db, task_id=ct.task_id, reason="Skipped via chat", work_session_id=ws_out.session_id, tenant_id=tenant_id, user=user)
        return AdminAIChatOut(
            reply=res.message,
            session_id=conv_sid,
            intent="task_execution",
            department=ct.department,
            status="ok",
            work_session=res.work_session,
            current_task=res.work_session.current_task,
        )

    if is_defer and ct:
        hours = 24
        res = defer_task(db, task_id=ct.task_id, reason="Deferred via chat until tomorrow", defer_hours=hours, work_session_id=ws_out.session_id, tenant_id=tenant_id, user=user)
        return AdminAIChatOut(
            reply=res.message,
            session_id=conv_sid,
            intent="task_execution",
            department=ct.department,
            status="ok",
            work_session=res.work_session,
            current_task=res.work_session.current_task,
        )

    if prio_m and ct:
        new_p = prio_m.group(1).upper()
        res = prioritize_task(db, task_id=ct.task_id, new_priority=new_p, reason="Manual override via chat", work_session_id=ws_out.session_id, tenant_id=tenant_id, user=user)  # type: ignore[arg-type]
        return AdminAIChatOut(
            reply=res.message,
            session_id=conv_sid,
            intent="task_execution",
            department=ct.department,
            status="ok",
            work_session=res.work_session,
            current_task=res.work_session.current_task,
        )

    if (is_exec_cur or is_assign_first) and (ct or is_assign_first):
        target_task = None if is_assign_first else ct
        if is_assign_first or "assign available riders" in text_l:
            last_pickups = [tid for tid in (state.get("last_task_ids") or []) if str(tid).startswith("pickup_")]
            cand = next((t for t in ws_out.tasks if t.task_id in last_pickups and t.status in ("pending", "in_progress")), None)
            if cand is None:
                cand = next((t for t in ws_out.tasks if t.source_module == "pickup" and t.status in ("pending", "in_progress")), None)
            if cand:
                target_task = cand
        if target_task is None:
            return AdminAIChatOut(reply="No open target task found to execute.", session_id=conv_sid, intent="task_execution", status="ok", work_session=ws_out)
        res = request_task_execution(
            db,
            task_id=target_task.task_id,
            action_override=None,
            arguments={},
            work_session_id=ws_out.session_id,
            tenant_id=tenant_id,
            user=user,
            idempotency_key=idempotency_key,
        )
        return AdminAIChatOut(
            reply=res.message,
            session_id=conv_sid,
            intent="task_execution",
            department=target_task.department,
            status="needs_confirmation" if res.pending_action else "ok",
            work_session=res.work_session,
            current_task=res.work_session.current_task,
            pending_action=res.pending_action,
            secure_handoff=res.secure_handoff,
        )

    if "verify" in text_l and ct:
        res = verify_task_completion(db, task_id=ct.task_id, work_session_id=ws_out.session_id, tenant_id=tenant_id, user=user)
        return AdminAIChatOut(
            reply=res.message,
            session_id=conv_sid,
            intent="task_execution",
            department=ct.department,
            status="ok",
            work_session=res.work_session,
            current_task=res.work_session.current_task,
        )

    reply = ws_out.resumed_summary or (
        f"Current Task **[{ct.priority}] {ct.title}** — {ct.recommended_action}" if ct else "All tasks in this work session are complete."
    )
    return AdminAIChatOut(
        reply=reply,
        session_id=conv_sid,
        intent="task_execution",
        status="ok",
        work_session=ws_out,
        current_task=ct,
    )


def handle_secure_handoff_request(
    text_l: str,
    state: Dict[str, Any],
    *,
    db: Session,
    tenant_id: int,
    user: User,
    conv_sid: str,
) -> Optional[AdminAIChatOut]:
    """Phase 8: Route sensitive workspace reviews to Secure Page Handoffs without exposing sensitive PII."""
    if any(k in text_l for k in ("open the first application's document review", "application's document review", "open kyc document")):
        if not can_access_department(user, "kyc") and not can_access_department(user, "business_kyc"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="kyc")
        if state.get("last_topic") == "business_kyc":
            return AdminAIChatOut(
                reply="Government/business compliance documents require protected review. Open the Business Verification portal below to inspect documents securely.",
                session_id=conv_sid,
                intent="kyc_review",
                department="Compliance & KYC",
                status="ok",
                secure_handoff={
                    "required": True,
                    "task_id": "biz_kyc:review",
                    "title": "Business Verification Document Review",
                    "record_url": "/business-kyc",
                    "reason": "Business registration, GSTIN, and PAN certificates cannot be exposed inside AI chat.",
                },
            )
        pending = collect_pending_work(db, tenant_id=tenant_id, user=user, department="kyc", limit=5)
        first = pending.items[0] if pending.items else None
        url = first.record_url if first else "/kyc"
        return AdminAIChatOut(
            reply=f"Encrypted identity documents cannot be viewed or approved in chat. Use the Secure Page Handoff below to review `{first.title if first else 'pending KYC'}`.",
            session_id=conv_sid,
            intent="kyc_review",
            department="Compliance & KYC",
            status="ok",
            secure_handoff={
                "required": True,
                "task_id": first.task_id if first else "kyc:queue",
                "title": first.title if first else "Customer KYC Document Review",
                "record_url": url,
                "reason": "Aadhaar/Passport images and verification sign-off require the protected `/kyc` workspace.",
            },
        )

    if any(k in text_l for k in ("sensitive financial adjustment", "financial adjustment", "cash reconciliation", "manual ledger adjustment")):
        if not can_access_department(user, "finance") and not can_access_department(user, "cash"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="finance")
        return AdminAIChatOut(
            reply="Sensitive financial adjustments and cash settlement overrides require audit-traced review in the Finance / Cash Reconciliation workspace.",
            session_id=conv_sid,
            intent="cash",
            department="Finance",
            status="ok",
            secure_handoff={
                "required": True,
                "task_id": "finance_adjustment:review",
                "title": "Financial Adjustment & Cash Reconciliation",
                "record_url": "/cash-reconciliation",
                "reason": "Manual payment/cash adjustments and settlement approvals are restricted to the protected Finance workspace.",
            },
        )

    if "customer claim" in text_l or "review a claim" in text_l or "claims & disputes" in text_l:
        if not can_access_department(user, "claims"):
            return _forbidden(db, conv_sid=conv_sid, tenant_id=tenant_id, user=user, department="claims")
        return AdminAIChatOut(
            reply="Customer claims & payout disputes require document and settlement verification in the protected Claims & Disputes workspace.",
            session_id=conv_sid,
            intent="claims",
            department="Operations",
            status="ok",
            secure_handoff={
                "required": True,
                "task_id": "claims:review",
                "title": "Customer Claims & Disputes Review",
                "record_url": "/claims",
                "reason": "Claim payouts and liability approvals require dual-verified review inside `/claims`.",
            },
        )

    return None
