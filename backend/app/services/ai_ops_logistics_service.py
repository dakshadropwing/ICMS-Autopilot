"""Service layer for Operations & Logistics AI Agent conversations, history & RBAC."""

import datetime
import json
import logging
import uuid
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.ai.agents.ops_logistics_agent import (
    execute_confirmed_ops_operation,
    ops_logistics_agent,
)
from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    validate_and_consume_ops_confirmation,
)
from app.ai.llm_client import (
    LLMProviderError,
    reset_ai_tenant_context,
    set_ai_tenant_context,
)
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.core.idempotency import (
    get_cached_idempotency_response,
    save_idempotency_response,
)
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.ops_logistics import (
    OpsLogisticsCapabilitiesOut,
    OpsLogisticsConversationDetailOut,
    OpsLogisticsConversationItemOut,
    OpsLogisticsConversationMessageOut,
    OpsLogisticsMessageOut,
    OpsLogisticsOverviewOut,
)
from app.services import audit_service, day_end_service, fleet_service

logger = logging.getLogger("icms.ai.ops_logistics_service")

AGENT_TYPE = "ops_logistics_agent"
OPS_LOGISTICS_ROLES = ("superadmin", "admin", "operations", "hub_manager")


def _get_or_create_conversation(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: User,
) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None and conv.user_id is not None and conv.user_id != user.id:
        # Enforce strict per-staff session isolation.
        conv = None
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=session_id,
            agent_type=AGENT_TYPE,
            agent_state={},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def _load_history(db: Session, conversation: AIConversation):
    rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conversation.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .limit(40)
        .all()
    )
    return [{"role": r.role, "content": r.content} for r in rows]


def _persist_new_turns(
    db: Session,
    conversation: AIConversation,
    user_message: str,
    assistant_reply: Optional[str],
    intent: str,
) -> None:
    now = datetime.datetime.utcnow()
    db.add(
        AIMessage(
            conversation_id=conversation.id,
            role="user",
            content=user_message,
            tool_calls={"intent": intent},
            created_at=now,
        )
    )
    if assistant_reply is not None:
        db.add(
            AIMessage(
                conversation_id=conversation.id,
                role="assistant",
                content=assistant_reply,
                tool_calls={"intent": intent},
                created_at=now,
            )
        )
    conversation.last_message_at = now


def get_capabilities(user: User, *, tenant_id: int) -> OpsLogisticsCapabilitiesOut:
    role = (getattr(user, "role", "") or "").lower()
    allowed = role in OPS_LOGISTICS_ROLES
    return OpsLogisticsCapabilitiesOut(
        role=role,
        tenant_id=tenant_id,
        allowed_actions=(
            [
                "staff_booking",
                "fleet_status",
                "executive_activate",
                "executive_deactivate",
                "day_end_report",
                "day_end_history",
                "close_day_end_report",
            ]
            if allowed
            else []
        ),
        booking_enabled=allowed,
        fleet_enabled=allowed,
        day_end_enabled=allowed,
        eod_closure_enabled=allowed,
    )


def _enforce_ops_logistics_role(
    db: Session,
    *,
    user: User,
    tenant_id: int,
    ip_address: Optional[str] = None,
) -> None:
    role = (getattr(user, "role", "") or "").lower()
    if role not in OPS_LOGISTICS_ROLES:
        audit_service.record(
            db,
            action="ops_logistics.forbidden",
            actor=user,
            entity_type="ai_conversation",
            reason=f"Role '{role}' denied ops_logistics_agent access",
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        raise HTTPException(
            status_code=403,
            detail="Operations & Logistics Agent requires superadmin, admin, operations, or hub_manager access.",
        )


async def handle_ops_logistics_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> OpsLogisticsMessageOut:
    _enforce_ops_logistics_role(
        db, user=user, tenant_id=tenant_id, ip_address=ip_address
    )

    clean_sid = (session_id or "").strip() or uuid.uuid4().hex
    if not AICircuitBreaker.check_budget_available(tenant_id=tenant_id):
        audit_service.record(
            db,
            action="ai.circuit_breaker_blocked",
            actor=user,
            entity_type="ai_conversation",
            entity_id=clean_sid,
            reason=f"ops_logistics blocked by tenant {tenant_id} circuit breaker / budget cap",
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        return OpsLogisticsMessageOut(
            session_id=clean_sid,
            status="unavailable",
            intent="unavailable",
            reply=(
                "AI budget limit or circuit breaker is currently active for this tenant. "
                "Please use the standard Shipments, Fleet & Executives, or Day-End Report screens."
            ),
        )

    conv = _get_or_create_conversation(
        db, session_id=clean_sid, tenant_id=tenant_id, user=user
    )
    history_before = _load_history(db, conv)
    ops_logistics_agent.hydrate_session(
        clean_sid, history_before, conv.agent_state or {}
    )

    ctx_token = set_ai_tenant_context(tenant_id)
    try:
        result = await ops_logistics_agent.handle_message(
            message=message,
            session_id=clean_sid,
            tenant_id=tenant_id,
            actor_user_id=user.id,
            idempotency_key=idempotency_key,
        )
    except LLMProviderError as exc:
        _persist_new_turns(db, conv, message, None, "unavailable")
        audit_service.record(
            db,
            action="ai.provider_failure",
            actor=user,
            entity_type="ai_conversation",
            entity_id=conv.id,
            reason=f"ops_logistics provider={exc.provider}: {exc.detail}"[:500],
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        logger.error(
            "OpsLogistics provider failure (session=%s, tenant=%s): %s",
            clean_sid,
            tenant_id,
            exc,
        )
        return OpsLogisticsMessageOut(
            session_id=clean_sid,
            status="unavailable",
            intent="unavailable",
            reply=(
                "Operations & Logistics AI is temporarily unavailable — please retry shortly "
                "or perform the task directly in Shipments, Fleet & Executives, or Day-End Report."
            ),
        )
    finally:
        reset_ai_tenant_context(ctx_token)

    state = ops_logistics_agent.get_session_state(clean_sid)
    state["last_intent"] = result.get("intent")
    state["last_status"] = result.get("status")
    conv.agent_state = state
    flag_modified(conv, "agent_state")

    if result.get("status") == "action_taken":
        audit_service.record(
            db,
            action="ai.ops_logistics_action",
            actor=user,
            entity_type="ai_conversation",
            entity_id=clean_sid,
            new_value={
                "intent": result.get("intent"),
                "reply": (result.get("reply") or "")[:400],
            },
            tenant_id=tenant_id,
            ip_address=ip_address,
        )

    _persist_new_turns(
        db,
        conv,
        message,
        result.get("reply") or "",
        result.get("intent") or "unclear",
    )
    db.commit()

    return OpsLogisticsMessageOut(
        session_id=clean_sid,
        status=result.get("status") or "ok",
        intent=result.get("intent") or "unclear",
        reply=result.get("reply") or "",
        pending_confirmation=bool(result.get("pending_confirmation", False)),
        confirmation_token=result.get("confirmation_token"),
        confirmation_expires_at=result.get("confirmation_expires_at"),
        preview=result.get("preview"),
        action_result=result.get("action_result"),
        draft_summary=result.get("draft_summary"),
        missing_fields=result.get("missing_fields") or [],
    )


async def confirm_ops_logistics_action(
    db: Session,
    *,
    confirmation_token: str,
    tenant_id: int,
    user: User,
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> OpsLogisticsMessageOut:
    _enforce_ops_logistics_role(
        db, user=user, tenant_id=tenant_id, ip_address=ip_address
    )

    clean_token = (confirmation_token or "").strip()
    clean_idem = (idempotency_key or "").strip() or None
    req_bytes = json.dumps({"confirmation_token": clean_token}, sort_keys=True).encode(
        "utf-8"
    )

    cached = get_cached_idempotency_response(
        db,
        user.id,
        "POST:/api/ai/ops-logistics/confirm",
        clean_idem,
        body_bytes=req_bytes,
    )
    if cached is not None:
        _, payload = cached
        if isinstance(payload, dict):
            res_dict = dict(payload)
            if isinstance(res_dict.get("action_result"), dict):
                ar = dict(res_dict["action_result"])
                ar["idempotent_replay"] = True
                res_dict["action_result"] = ar
            return OpsLogisticsMessageOut(**res_dict)

    try:
        envelope, token_data = validate_and_consume_ops_confirmation(
            db,
            raw_token=clean_token,
            tenant_id=tenant_id,
            user_id=user.id,
            allowed_operations=(
                "staff_booking",
                "executive_activate",
                "executive_deactivate",
                "close_day_end_report",
                "close_day_end",
            ),
        )
    except OpsConfirmationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    session_id = str(token_data.get("session_id") or "")
    operation = str(token_data.get("operation") or "")
    ctx_token = set_ai_tenant_context(tenant_id)
    try:
        out = await execute_confirmed_ops_operation(
            operation=operation,
            execution_payload=token_data.get("execution_payload") or {},
            confirmation_record=token_data.get("confirmation_record") or {},
            tenant_id=tenant_id,
            actor_user_id=user.id,
            session_id=session_id or uuid.uuid4().hex,
            idempotency_key=clean_idem,
        )
    finally:
        reset_ai_tenant_context(ctx_token)

    if session_id:
        sess = ops_logistics_agent.get_or_create_session(session_id)
        ops_logistics_agent._clear_pending(sess, invalidate_db=False)
        if out.get("success") and operation == "staff_booking":
            sess.booking_draft = {}
        ops_logistics_agent._sessions.save(session_id, sess)

        conv = (
            db.query(AIConversation)
            .filter(
                AIConversation.session_id == session_id,
                AIConversation.tenant_id == tenant_id,
                AIConversation.user_id == user.id,
                AIConversation.agent_type == AGENT_TYPE,
            )
            .first()
        )
        if conv is not None:
            conv.agent_state = ops_logistics_agent.get_session_state(session_id)
            flag_modified(conv, "agent_state")
            db.add(
                AIMessage(
                    conversation_id=conv.id,
                    role="assistant",
                    content=out.get("reply") or "",
                    tool_calls={
                        "intent": out.get("intent") or operation,
                        "confirmed_via": "confirm_endpoint",
                    },
                    created_at=datetime.datetime.utcnow(),
                )
            )
            conv.last_message_at = datetime.datetime.utcnow()

    audit_service.record(
        db,
        action="ai.ops_logistics_confirm",
        actor=user,
        entity_type="ai_confirmation",
        entity_id=session_id or operation,
        new_value={
            "operation": operation,
            "success": bool(out.get("success")),
            "status": out.get("status"),
            "token_issued_at": envelope.get("expires_at"),
        },
        tenant_id=tenant_id,
        ip_address=ip_address,
    )
    db.commit()

    response_obj = OpsLogisticsMessageOut(
        session_id=session_id or uuid.uuid4().hex,
        status=out.get("status")
        or ("action_taken" if out.get("success") else "invalid_input"),
        intent=out.get("intent") or operation,
        reply=out.get("reply") or "",
        pending_confirmation=False,
        action_result=out.get("action_result"),
    )
    if clean_idem:
        save_idempotency_response(
            db,
            user.id,
            "POST:/api/ai/ops-logistics/confirm",
            clean_idem,
            req_bytes,
            200,
            response_obj.model_dump(),
        )
    return response_obj


def get_ops_logistics_overview(
    db: Session,
    *,
    tenant_id: int,
    user: User,
) -> OpsLogisticsOverviewOut:
    _enforce_ops_logistics_role(db, user=user, tenant_id=tenant_id)

    executives = fleet_service.list_executives(db, tenant_id=tenant_id)
    active_count = sum(1 for e in executives if e.get("is_active"))
    inactive_count = sum(1 for e in executives if not e.get("is_active"))
    on_duty_count = sum(
        1 for e in executives if e.get("is_active") and e.get("is_on_duty")
    )

    unassigned_pickup_count = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(("booked", "confirmed")),
        )
        .count()
    )

    today = day_end_service.get_ist_today()
    summary = day_end_service.compute_day_end_summary(
        db, date=today, tenant_id=tenant_id
    )
    eval_res = day_end_service.evaluate_day_end_flags_and_health(summary)

    return OpsLogisticsOverviewOut(
        tenant_id=tenant_id,
        unassigned_pickup_count=int(unassigned_pickup_count),
        active_executive_count=int(active_count),
        inactive_executive_count=int(inactive_count),
        on_duty_executive_count=int(on_duty_count),
        day_end_date=summary["date"],
        day_end_is_closed=bool(summary.get("is_closed")),
        eod_health_score=int(eval_res["health_score"]),
        eod_flags_count=len(eval_res["flags"]),
    )


def list_conversations(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    limit: int = 20,
) -> List[OpsLogisticsConversationItemOut]:
    convs = (
        db.query(AIConversation)
        .filter(
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == user.id,
            AIConversation.agent_type == AGENT_TYPE,
        )
        .order_by(AIConversation.last_message_at.desc(), AIConversation.id.desc())
        .limit(max(1, min(limit, 50)))
        .all()
    )
    items: List[OpsLogisticsConversationItemOut] = []
    for c in convs:
        msgs = (
            db.query(AIMessage)
            .filter(AIMessage.conversation_id == c.id)
            .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
            .all()
        )
        first_user = next(
            (m.content for m in msgs if m.role == "user"),
            "Operations & Logistics Session",
        )
        last_msg = msgs[-1].content if msgs else None
        st = c.agent_state or {}
        items.append(
            OpsLogisticsConversationItemOut(
                session_id=c.session_id,
                title=first_user[:72],
                last_message_at=(c.last_message_at or c.created_at).isoformat(),
                message_count=len(msgs),
                last_intent=st.get("last_intent"),
                last_preview=last_msg[:120] if last_msg else None,
                pending_confirmation=bool(st.get("pending_confirmation")),
            )
        )
    return items


def get_conversation_detail(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: User,
) -> OpsLogisticsConversationDetailOut:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == user.id,
            AIConversation.agent_type == AGENT_TYPE,
        )
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    msgs = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conv.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .all()
    )
    st = conv.agent_state or {}
    return OpsLogisticsConversationDetailOut(
        session_id=conv.session_id,
        last_intent=st.get("last_intent"),
        pending_confirmation=bool(st.get("pending_confirmation")),
        messages=[
            OpsLogisticsConversationMessageOut(
                role=m.role,
                content=m.content,
                created_at=m.created_at.isoformat() if m.created_at else None,
                tool_calls=m.tool_calls,
            )
            for m in msgs
        ],
    )
