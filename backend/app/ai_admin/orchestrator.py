"""Central Admin AI Command Center Orchestrator.

Unifies:
- Daily Business Intelligence Engine (today / yesterday / week / month / compare)
- Unified Pending Work Aggregator + Deterministic Priority Engine
- Guided One-by-One Task Execution Orchestrator + Secure Page Handoffs
- Proactive Operational Insights
- Admin Knowledge Assistant
- Profit & Routing Decision Agent (read-only finance delegation)
- All 14 existing Staff Tools domains via ops_orchestrator.route_and_dispatch()
"""

import datetime
import logging
import re
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import LLMProviderError
from app.ai.orchestrator.ops_orchestrator import ROLE_REQUIREMENTS, route_and_dispatch
from app.ai_admin.access import resolve_user_timezone
from app.ai_admin.bi_engine import build_daily_report
from app.ai_admin.conversation_handlers import (
    handle_capability_question,
    handle_filtered_pending_or_priority,
    handle_focused_bi_or_topic,
    handle_secure_handoff_request,
    handle_work_session_conversation,
)
from app.ai_admin.insights import generate_proactive_insights
from app.ai_admin.knowledge_assistant import answer_admin_knowledge_question
from app.ai_admin.pending_work import collect_pending_work
from app.ai_admin.task_orchestrator import (
    cancel_pending_action,
    confirm_pending_action,
    create_or_get_work_session,
    defer_task,
    request_task_execution,
    resume_work_session,
    revalidate_session_tasks,
    serialize_work_session,
    skip_task,
    verify_task_completion,
)
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.admin_ai import AdminAIPendingAction, AdminAIWorkSession
from app.models.user import User
from app.schemas.admin_ai import (
    AdminAIChatOut,
    DailyReportOut,
    InsightsListOut,
    PendingWorkListOut,
    WorkSessionOut,
)
from app.services import audit_service

logger = logging.getLogger("icms.ai_admin.orchestrator")

ADMIN_COMMAND_AGENT_TYPE = "admin_command_center"

_CONFIRM_RE = re.compile(
    r"^\s*(?:yes|yeah|yep|confirm(?:\s+the\s+proposed\s+action|\s+action)?|proceed|go\s+ahead|approve|ok|okay)\b",
    re.I,
)
_CANCEL_RE = re.compile(r"^\s*(?:no|nope|cancel|abort|never\s*mind|stop)\b", re.I)


def _get_or_create_conversation(
    db: Session,
    *,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> AIConversation:
    clean_sid = (session_id or "").strip() or uuid.uuid4().hex
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == clean_sid,
            AIConversation.agent_type == ADMIN_COMMAND_AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
        )
        .first()
    )
    if conv is not None and conv.user_id is not None and conv.user_id != user.id:
        # Strict employee session isolation: allocate a fresh session ID.
        clean_sid = uuid.uuid4().hex
        conv = None

    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=clean_sid,
            agent_type=ADMIN_COMMAND_AGENT_TYPE,
            agent_state={"child_sessions": {}},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def _append_messages(
    db: Session,
    conv: AIConversation,
    user_text: str,
    assistant_text: str,
    intent: str,
) -> None:
    now = datetime.datetime.utcnow()
    db.add(
        AIMessage(
            conversation_id=conv.id,
            role="user",
            content=user_text,
            tool_calls={"intent": intent},
            created_at=now,
        )
    )
    db.add(
        AIMessage(
            conversation_id=conv.id,
            role="assistant",
            content=assistant_text,
            tool_calls={"intent": intent},
            created_at=now,
        )
    )
    conv.last_message_at = now
    db.commit()


def _format_report_reply(report: DailyReportOut) -> str:
    lines = [
        f"### {report.reporting_period} Operational Report ({report.timezone})",
        f"Departments aggregated: {len(report.source_departments)} | Total pending items: {report.total_pending_work_count}",
    ]
    if report.department_with_most_pending_work:
        lines.append(f"**Highest backlog:** {report.department_with_most_pending_work}")
    for sec in report.departments:
        if not sec.available:
            lines.append(f"- **{sec.label}**: Data unavailable ({sec.error})")
            continue
        summary_metrics = ", ".join(
            f"{m.label}: {m.value}{(' ' + m.unit) if m.unit else ''}"
            for m in sec.metrics[:4]
        )
        lines.append(
            f"- **{sec.label}** ({sec.pending_count} pending): {summary_metrics}"
        )
    if report.comparison:
        deltas = report.comparison.get("deltas") or {}
        rev_d = deltas.get("finance.booked_revenue_inr", {})
        col_d = deltas.get("finance.collected_inr", {})
        bk_d = deltas.get("shipments.total_bookings", {})
        lines.append(
            f"\n**Comparison vs Previous ({report.comparison.get('previous_period', 'Previous')}):**\n"
            f"- Bookings: `{bk_d.get('current', 0)}` vs `{bk_d.get('previous', 0)}` (delta `{bk_d.get('delta', 0):+}`)\n"
            f"- Booked Revenue: INR `{float(rev_d.get('current', 0.0)):,.2f}` vs INR `{float(rev_d.get('previous', 0.0)):,.2f}` (delta INR `{float(rev_d.get('delta', 0.0)):+,.2f}`)\n"
            f"- Collected Payments: INR `{float(col_d.get('current', 0.0)):,.2f}` vs INR `{float(col_d.get('previous', 0.0)):,.2f}` (delta INR `{float(col_d.get('delta', 0.0)):+,.2f}`)"
        )
    if report.observations:
        lines.append(
            "\n**Key Observations:**\n"
            + "\n".join(f"- {o}" for o in report.observations[:4])
        )
    if report.recommended_next_actions:
        lines.append(
            "\n**Recommended Next Actions:**\n"
            + "\n".join(f"- {a}" for a in report.recommended_next_actions[:3])
        )
    return "\n".join(lines)


def _format_pending_work_reply(
    pending: PendingWorkListOut, ws: Optional[WorkSessionOut] = None
) -> str:
    d = pending.priority_distribution
    lines = [
        f"I found **{pending.total}** actionable pending task(s) across your authorized departments:",
        f"- **P0 Critical:** {d.get('P0', 0)} | **P1 High:** {d.get('P1', 0)} | **P2 Medium:** {d.get('P2', 0)} | **P3 Low:** {d.get('P3', 0)}",
    ]
    if pending.total == 0:
        return "I found **0** matching actionable pending task(s) across your authorized departments right now."
    if (
        ws
        and ws.current_task
        and (
            not pending.items
            or ws.current_task.task_id in {t.task_id for t in pending.items}
        )
    ):
        ct = ws.current_task
        lines.append(
            f"\n**Recommended Task #1 ({ct.priority}):** {ct.title} [{ct.department}]\n"
            f"- **Impact:** {ct.business_impact} — {ct.description}\n"
            f"- **Why prioritized:** {ct.priority_explanation.why_priority if ct.priority_explanation else ct.priority_reason}\n"
            f"- **Recommended Action:** {ct.recommended_action}"
        )
    elif pending.items:
        top = pending.items[0]
        lines.append(
            f"\nTop priority item: **[{top.priority}] {top.title}** — {top.recommended_action}"
        )
    return "\n".join(lines)


def _format_insights_reply(insights: InsightsListOut) -> str:
    if not insights.items:
        return "No urgent operational risk alerts detected across your authorized departments right now."
    lines = [
        f"### Proactive Operational Intelligence ({insights.total} alert group(s))"
    ]
    for item in insights.items[:6]:
        lines.append(
            f"- **[{item.severity}] {item.title}**: {item.detail} *(Next: {item.recommended_action})*"
        )
    return "\n".join(lines)


def _parse_knowledge_intent(text_l: str) -> bool:
    if any(
        p in text_l
        for p in (
            "how do i",
            "how does",
            "explain how",
            "what is the difference between",
            "explain the difference between",
            "difference between gross",
            "gross margin and net margin",
            "where can i find",
            "what does shipment status",
            "what does status",
            "pricing engine work",
            "reconcile vendor bills",
            "generate a shipment manifest",
        )
    ):
        return True
    return False


def _finalize_helper_reply(
    db: Session,
    conv: AIConversation,
    state: Dict[str, Any],
    clean_msg: str,
    res: AdminAIChatOut,
) -> AdminAIChatOut:
    state["last_intent"] = res.intent
    state["last_status"] = res.status
    if res.work_session:
        state["work_session_id"] = res.work_session.session_id
    conv.agent_state = state
    flag_modified(conv, "agent_state")
    _append_messages(db, conv, clean_msg, res.reply, res.intent)
    return res


async def _dispatch_concierge_safely(
    db: Session,
    *,
    conv: AIConversation,
    state: Dict[str, Any],
    child_sessions: Dict[str, str],
    clean_msg: str,
    tenant_id: int,
    user: User,
    ip_address: Optional[str],
    last_intent: Optional[str],
    last_status: Optional[str],
) -> AdminAIChatOut:
    """Delegate safely to Staff Tools ops_orchestrator, catching LLM outages cleanly."""
    try:
        conc_res = await route_and_dispatch(
            db,
            message=clean_msg,
            tenant_id=tenant_id,
            user=user,
            ip_address=ip_address,
            child_sessions=child_sessions,
            last_intent=last_intent,
            last_status=last_status,
        )
    except LLMProviderError as exc:
        logger.warning(
            "Admin AI LLM provider unavailable during concierge delegation: %s", exc
        )
        audit_service.record(
            db,
            actor=user,
            tenant_id=tenant_id,
            action="ai.provider_failure",
            entity_type="AdminAICommandCenter",
            entity_id=conv.session_id,
            new_value={"provider": exc.provider, "detail": exc.detail[:200]},
        )
        db.commit()
        unavailable_msg = (
            "The conversational LLM model is temporarily unavailable, so free-form chat delegation could not run. "
            "Deterministic Daily Reports, Pending Work Queue, Priority Engine, Proactive Insights, and Knowledge lookups "
            "continue operating normally."
        )
        _append_messages(db, conv, clean_msg, unavailable_msg, "unavailable")
        return AdminAIChatOut(
            reply=unavailable_msg,
            session_id=conv.session_id,
            intent="unavailable",
            status="unavailable",
        )

    intent = conc_res.get("intent", "general")
    status_val = conc_res.get("status", "ok")
    if status_val == "forbidden":
        audit_service.record(
            db,
            actor=user,
            tenant_id=tenant_id,
            action="admin_ai.concierge_forbidden",
            entity_type="AdminAICommandCenter",
            entity_id=intent,
        )
        db.commit()

    reply_text = guardrail_engine.sanitize_output(
        conc_res.get("reply") or "",
        mask_contact_pii=intent not in ("crm", "pickup", "kyc_review"),
        role=user.role,
    )
    state["child_sessions"] = child_sessions
    state["last_intent"] = intent
    state["last_status"] = status_val
    conv.agent_state = state
    _append_messages(db, conv, clean_msg, reply_text, intent)
    return AdminAIChatOut(
        reply=reply_text,
        session_id=conv.session_id,
        intent=intent,
        status=status_val,
        options=conc_res.get("options", []),
        staff_breakdown=conc_res.get("staff_breakdown", []),
        requires_ceo_approval=bool(conc_res.get("requires_ceo_approval", False)),
    )


async def handle_admin_chat(
    db: Session,
    *,
    message: str,
    tenant_id: int,
    user: User,
    session_id: Optional[str] = None,
    work_session_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
    agent_mode: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> AdminAIChatOut:
    """Route an administrator's message cleanly across Command Center engines or Staff Tools."""
    clean_msg, _ = guardrail_engine.sanitize_input(message or "")

    # Optional dedicated agent mode routing (e.g. "ops_logistics") while preserving zero change to default flow.
    if (agent_mode or "").strip().lower() == "ops_logistics":
        from app.core.tenant import has_tenant_feature
        from app.services import ai_ops_logistics_service

        if not has_tenant_feature(db, tenant_id, "ai_ops_copilot"):
            return AdminAIChatOut(
                reply="Operations & Logistics Agent (`ai_ops_copilot`) is currently disabled for this tenant in Plugins & Add-ons.",
                session_id=session_id or uuid.uuid4().hex,
                intent="ops_logistics",
                department="Operations",
                status="forbidden",
            )
        if (
            getattr(user, "role", "") or ""
        ).lower() not in ai_ops_logistics_service.OPS_LOGISTICS_ROLES:
            denied = "Operations & Logistics Agent requires Operations, Hub Manager, Admin, or Superadmin access."
            audit_service.record(
                db,
                actor=user,
                tenant_id=tenant_id,
                action="admin_ai.forbidden",
                entity_type="ops_logistics",
                ip_address=ip_address,
            )
            db.commit()
            return AdminAIChatOut(
                reply=denied,
                session_id=session_id or uuid.uuid4().hex,
                intent="ops_logistics",
                department="Operations",
                status="forbidden",
            )
        child_res = await ai_ops_logistics_service.handle_ops_logistics_message(
            db,
            message=clean_msg,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            idempotency_key=idempotency_key,
            ip_address=ip_address,
        )
        return AdminAIChatOut(
            reply=child_res.reply,
            session_id=child_res.session_id,
            intent=child_res.intent,
            department="Operations",
            status=child_res.status,
            tool_results=[child_res.model_dump()],
        )

    if (agent_mode or "").strip().lower() == "hub_management":
        from app.core.tenant import has_tenant_feature
        from app.services import ai_hub_service

        if not has_tenant_feature(db, tenant_id, "ai_agent"):
            return AdminAIChatOut(
                reply="Hub Management Agent (`ai_agent`) is currently disabled for this tenant in Plugins & Add-ons.",
                session_id=session_id or uuid.uuid4().hex,
                intent="hub_management",
                department="Hub Operations",
                status="forbidden",
            )
        if (
            getattr(user, "role", "") or ""
        ).lower() not in ai_hub_service.HUB_AGENT_ROLES:
            denied = (
                "Hub Management Agent requires authorized hub/operations staff access."
            )
            audit_service.record(
                db,
                actor=user,
                tenant_id=tenant_id,
                action="admin_ai.forbidden",
                entity_type="hub_management",
                ip_address=ip_address,
            )
            db.commit()
            return AdminAIChatOut(
                reply=denied,
                session_id=session_id or uuid.uuid4().hex,
                intent="hub_management",
                department="Hub Operations",
                status="forbidden",
            )
        child_res = await ai_hub_service.handle_hub_agent_message(
            db,
            message=clean_msg,
            session_id=session_id,
            tenant_id=tenant_id,
            user=user,
            idempotency_key=idempotency_key,
            ip_address=ip_address,
        )
        return AdminAIChatOut(
            reply=child_res.reply,
            session_id=child_res.session_id,
            intent=child_res.intent,
            department="Hub Operations",
            status=child_res.status,
            tool_results=[child_res.model_dump()],
        )

    conv = _get_or_create_conversation(
        db, session_id=session_id, tenant_id=tenant_id, user=user
    )
    state = dict(conv.agent_state or {})
    child_sessions = dict(state.get("child_sessions") or {})
    last_intent = state.get("last_intent")
    last_status = state.get("last_status")

    text_l = clean_msg.strip().lower()
    active_ws_id = work_session_id or state.get("work_session_id")

    # 0. Check if user has a pending AdminAIPendingAction awaiting explicit confirm/cancel in this session
    pending_act = (
        db.query(AdminAIPendingAction)
        .filter(
            AdminAIPendingAction.tenant_id == tenant_id,
            AdminAIPendingAction.user_id == user.id,
            AdminAIPendingAction.status == "pending",
        )
        .order_by(AdminAIPendingAction.created_at.desc())
        .first()
    )
    if pending_act is not None and (
        _CONFIRM_RE.match(clean_msg) or _CANCEL_RE.match(clean_msg)
    ):
        if _CONFIRM_RE.match(clean_msg):
            res = confirm_pending_action(
                db,
                action_id=pending_act.action_id,
                tenant_id=tenant_id,
                user=user,
                idempotency_key=idempotency_key,
            )
            state["last_intent"] = "task_execution"
            state["last_status"] = "action_taken" if res.verified else "error"
            state["work_session_id"] = res.work_session.session_id
            conv.agent_state = state
            _append_messages(db, conv, clean_msg, res.message, "task_execution")
            return AdminAIChatOut(
                reply=res.message,
                session_id=conv.session_id,
                intent="task_execution",
                department=res.task.department if res.task else None,
                status="action_taken" if res.verified else "error",
                work_session=res.work_session,
                current_task=res.work_session.current_task,
                pending_action=res.pending_action,
            )
        else:
            act_out = cancel_pending_action(
                db,
                action_id=pending_act.action_id,
                tenant_id=tenant_id,
                user=user,
            )
            msg = f"Cancelled pending action: {act_out.summary}"
            state["last_intent"] = "task_execution"
            state["last_status"] = "cancelled"
            conv.agent_state = state
            _append_messages(db, conv, clean_msg, msg, "task_execution")
            return AdminAIChatOut(
                reply=msg,
                session_id=conv.session_id,
                intent="task_execution",
                status="cancelled",
                pending_action=act_out,
            )

    # If a sticky Staff Tools confirmation is active and user replies confirm/cancel, pass straight to ops_orchestrator
    if (
        last_status in ("needs_confirmation", "needs_more_info")
        and last_intent in ROLE_REQUIREMENTS
    ):
        if _CONFIRM_RE.match(clean_msg) or _CANCEL_RE.match(clean_msg):
            return await _dispatch_concierge_safely(
                db,
                conv=conv,
                state=state,
                child_sessions=child_sessions,
                clean_msg=clean_msg,
                tenant_id=tenant_id,
                user=user,
                ip_address=ip_address,
                last_intent=last_intent,
                last_status=last_status,
            )

    # 1. Capabilities, Departments & Limitations (Phase 1)
    cap_res = handle_capability_question(
        text_l, db=db, conv_sid=conv.session_id, tenant_id=tenant_id, user=user
    )
    if cap_res is not None:
        return _finalize_helper_reply(db, conv, state, clean_msg, cap_res)

    # 2. Knowledge Assistant Questions (SOPs, architecture/formulas, navigation)
    if _parse_knowledge_intent(text_l):
        ka = answer_admin_knowledge_question(clean_msg, user=user)
        state["last_intent"] = "knowledge"
        state["last_status"] = "ok"
        conv.agent_state = state
        flag_modified(conv, "agent_state")
        _append_messages(db, conv, clean_msg, ka.answer, "knowledge")
        return AdminAIChatOut(
            reply=ka.answer,
            session_id=conv.session_id,
            intent="knowledge",
            status="ok",
            knowledge_sources=ka.sources,
            tool_results=[{"routes": ka.suggested_routes}]
            if ka.suggested_routes
            else [],
        )

    # 3. Guided Work Session Conversation & Memory (Phases 5 & 9)
    ws_conv_res = handle_work_session_conversation(
        clean_msg,
        text_l,
        state,
        db=db,
        tenant_id=tenant_id,
        user=user,
        conv_sid=conv.session_id,
        active_ws_id=active_ws_id,
        idempotency_key=idempotency_key,
    )
    if ws_conv_res is not None:
        return _finalize_helper_reply(db, conv, state, clean_msg, ws_conv_res)

    # 4. Secure Page Handoffs (Phase 8)
    handoff_res = handle_secure_handoff_request(
        text_l, state, db=db, tenant_id=tenant_id, user=user, conv_sid=conv.session_id
    )
    if handoff_res is not None:
        return _finalize_helper_reply(db, conv, state, clean_msg, handoff_res)

    # 5. Filtered Pending Work, SLA/Age/Blocking/Duplicates & Priority Q&A (Phases 3, 4 & 10)
    filt_res = handle_filtered_pending_or_priority(
        text_l,
        state,
        db=db,
        tenant_id=tenant_id,
        user=user,
        conv_sid=conv.session_id,
        active_ws_id=active_ws_id,
    )
    if filt_res is not None:
        return _finalize_helper_reply(db, conv, state, clean_msg, filt_res)

    # 6. Focused Department BI / Count Queries & Multi-turn Topic Continuity (Phases 2 & 10)
    bi_res = handle_focused_bi_or_topic(
        clean_msg,
        text_l,
        state,
        db=db,
        tenant_id=tenant_id,
        user=user,
        conv_sid=conv.session_id,
    )
    if bi_res is not None:
        return _finalize_helper_reply(db, conv, state, clean_msg, bi_res)

    # 7. Combined "Daily report + pending work + guide me one by one" OR explicit Report queries
    wants_report = any(
        kw in text_l
        for kw in (
            "today's report",
            "todays report",
            "daily report",
            "business report",
            "operational report",
            "yesterday's report",
            "yesterdays report",
            "compare today",
            "week's performance",
            "weeks performance",
            "this week",
            "this month",
            "finance summary",
            "operations summary",
            "most pending work",
            "compare today's performance",
            "today's revenue with yesterday",
        )
    )
    wants_pending = any(
        kw in text_l
        for kw in (
            "pending work",
            "pending tasks",
            "what should i prioritize",
            "prioritize",
            "complete everything",
            "complete today's pending",
            "guide me",
            "one by one",
            "work queue",
            "kyc applications pending",
            "overdue crm",
            "payment discrepancies",
        )
    )

    if wants_report or wants_pending:
        period = "today"
        if "yesterday" in text_l and "today" not in text_l and "compare" not in text_l:
            period = "yesterday"
        elif "week" in text_l:
            period = "week"
        elif "month" in text_l:
            period = "month"
        compare = "compare" in text_l

        report_out: Optional[DailyReportOut] = None
        pending_out: Optional[PendingWorkListOut] = None
        ws_out: Optional[WorkSessionOut] = None
        reply_chunks: List[str] = []

        if wants_report:
            report_out = build_daily_report(
                db,
                tenant_id=tenant_id,
                user=user,
                period=period,
                compare_previous=compare,
            )
            reply_chunks.append(_format_report_reply(report_out))
            state["last_topic"] = "daily_report"

        if wants_pending:
            dept_filter = None
            if "kyc" in text_l:
                dept_filter = "kyc"
            elif "crm" in text_l or "lead" in text_l:
                dept_filter = "crm"
            elif "payment" in text_l or "discrepanc" in text_l:
                dept_filter = "payments"

            pending_out = collect_pending_work(
                db,
                tenant_id=tenant_id,
                user=user,
                department=dept_filter,
                limit=50,
                offset=0,
            )
            if dept_filter is None or pending_out.total > 0:
                ws_out = create_or_get_work_session(
                    db,
                    tenant_id=tenant_id,
                    user=user,
                    session_id=active_ws_id,
                    department=dept_filter,
                    conversation_session_id=conv.session_id,
                )
                state["work_session_id"] = ws_out.session_id
            reply_chunks.append(_format_pending_work_reply(pending_out, ws_out))
            if not wants_report:
                state["last_topic"] = dept_filter or "pending_work"

        final_reply = "\n\n---\n\n".join(reply_chunks)
        intent_name = (
            "report_and_queue"
            if (wants_report and wants_pending)
            else ("daily_report" if wants_report else "pending_work")
        )
        state["last_intent"] = intent_name
        state["last_status"] = "ok"
        conv.agent_state = state
        flag_modified(conv, "agent_state")
        _append_messages(db, conv, clean_msg, final_reply, intent_name)
        return AdminAIChatOut(
            reply=final_reply,
            session_id=conv.session_id,
            intent=intent_name,
            status="ok",
            work_session=ws_out,
            report=report_out,
            pending_work=pending_out,
            current_task=ws_out.current_task if ws_out else None,
        )

    # 3. Proactive Insights ("what should I pay attention to right now", "risks", "alerts")
    if any(
        kw in text_l
        for kw in ("pay attention", "proactive", "risks", "critical alerts", "insights")
    ):
        ins = generate_proactive_insights(db, tenant_id=tenant_id, user=user)
        reply = _format_insights_reply(ins)
        state["last_intent"] = "insights"
        state["last_status"] = "ok"
        conv.agent_state = state
        _append_messages(db, conv, clean_msg, reply, "insights")
        return AdminAIChatOut(
            reply=reply,
            session_id=conv.session_id,
            intent="insights",
            status="ok",
            insights=ins,
        )

    # 4. Guided Queue Navigation in Chat (next task / resume / skip / defer / execute current task / verify)
    if any(
        kw in text_l
        for kw in (
            "next task",
            "current task",
            "resume session",
            "start work",
            "execute current task",
            "resolve current task",
            "assign available riders to pending pickups",
            "verify current task",
        )
    ):
        ws_out = (
            resume_work_session(
                db, session_id=active_ws_id, tenant_id=tenant_id, user=user
            )
            if active_ws_id
            else create_or_get_work_session(
                db,
                tenant_id=tenant_id,
                user=user,
                conversation_session_id=conv.session_id,
            )
        )
        state["work_session_id"] = ws_out.session_id

        if "skip" in text_l and ws_out.current_task:
            res = skip_task(
                db,
                task_id=ws_out.current_task.task_id,
                reason="Skipped via chat",
                work_session_id=ws_out.session_id,
                tenant_id=tenant_id,
                user=user,
            )
            _append_messages(db, conv, clean_msg, res.message, "task_execution")
            return AdminAIChatOut(
                reply=res.message,
                session_id=conv.session_id,
                intent="task_execution",
                status="ok",
                work_session=res.work_session,
                current_task=res.work_session.current_task,
            )

        if (
            any(
                k in text_l
                for k in (
                    "execute current",
                    "resolve current",
                    "assign available riders",
                )
            )
            and ws_out.current_task
        ):
            target_task = ws_out.current_task
            if "assign available riders" in text_l:
                pickup_task = next(
                    (
                        t
                        for t in ws_out.tasks
                        if t.source_module == "pickup"
                        and t.status in ("pending", "in_progress")
                    ),
                    None,
                )
                if pickup_task:
                    target_task = pickup_task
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
            state["last_intent"] = "task_execution"
            state["last_status"] = "needs_confirmation" if res.pending_action else "ok"
            conv.agent_state = state
            _append_messages(db, conv, clean_msg, res.message, "task_execution")
            return AdminAIChatOut(
                reply=res.message,
                session_id=conv.session_id,
                intent="task_execution",
                department=target_task.department,
                status="needs_confirmation" if res.pending_action else "ok",
                work_session=res.work_session,
                current_task=res.work_session.current_task,
                pending_action=res.pending_action,
                secure_handoff=res.secure_handoff,
            )

        if "verify" in text_l and ws_out.current_task:
            res = verify_task_completion(
                db,
                task_id=ws_out.current_task.task_id,
                work_session_id=ws_out.session_id,
                tenant_id=tenant_id,
                user=user,
            )
            _append_messages(db, conv, clean_msg, res.message, "task_execution")
            return AdminAIChatOut(
                reply=res.message,
                session_id=conv.session_id,
                intent="task_execution",
                status="ok",
                work_session=res.work_session,
                current_task=res.work_session.current_task,
            )

        reply = ws_out.resumed_summary or (
            f"Current Task **[{ws_out.current_task.priority}] {ws_out.current_task.title}** — {ws_out.current_task.recommended_action}"
            if ws_out.current_task
            else "All tasks in this work session are complete."
        )
        state["last_intent"] = "task_execution"
        state["last_status"] = "ok"
        conv.agent_state = state
        _append_messages(db, conv, clean_msg, reply, "task_execution")
        return AdminAIChatOut(
            reply=reply,
            session_id=conv.session_id,
            intent="task_execution",
            status="ok",
            work_session=ws_out,
            current_task=ws_out.current_task,
        )

    # 5. Profit & Routing Decision Agent read-only bridge (finance / admin / superadmin only)
    if any(
        kw in text_l
        for kw in (
            "most profitable vendor",
            "profit decision",
            "risk-adjusted profit",
            "rto loss",
            "carrier profit",
            "expected net profit",
        )
    ):
        if user.role not in ("superadmin", "admin", "finance"):
            denied = "Profit & Routing Decision insights require Finance, Admin, or Superadmin authorization."
            audit_service.record(
                db,
                actor=user,
                tenant_id=tenant_id,
                action="admin_ai.forbidden",
                entity_type="profit_decision",
            )
            db.commit()
            _append_messages(db, conv, clean_msg, denied, "profit_decision")
            return AdminAIChatOut(
                reply=denied,
                session_id=conv.session_id,
                intent="profit_decision",
                status="forbidden",
            )
        from app.ai.agents.profit_decision_agent import profit_decision_agent

        pd_reply, pd_out = profit_decision_agent.handle_staff_query(
            db, tenant_id=tenant_id, message=clean_msg
        )
        state["last_intent"] = "profit_decision"
        state["last_status"] = "ok"
        conv.agent_state = state
        _append_messages(db, conv, clean_msg, pd_reply, "profit_decision")
        return AdminAIChatOut(
            reply=pd_reply,
            session_id=conv.session_id,
            intent="profit_decision",
            department="Finance",
            status="ok",
            tool_results=[pd_out.model_dump() if pd_out else {}],
        )

    # 6. Delegate cleanly to existing 14-domain Staff Tools orchestrator (preserves all RBAC, confirmation, & audit!)
    return await _dispatch_concierge_safely(
        db,
        conv=conv,
        state=state,
        child_sessions=child_sessions,
        clean_msg=clean_msg,
        tenant_id=tenant_id,
        user=user,
        ip_address=ip_address,
        last_intent=last_intent if last_intent in ROLE_REQUIREMENTS else None,
        last_status=last_status,
    )
