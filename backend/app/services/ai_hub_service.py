"""Hub Agent — centralized request/service entry point.

Zero-slot (see app/schemas/ai.py::HubAgentResponse docstring): every message
resolves to the one real action, `get_hub_summary`, scoped by the caller's
own role/hub_id. No extraction LLM call is made — there is nothing to
extract, and nothing here composes prose with the model either; the reply
is a template over real, persisted numbers only.
"""

import datetime
import json
import logging
import uuid
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.ai.agents.hub_agent import (
    HUB_AGENT_MUTATING_OPERATIONS,
    execute_confirmed_hub_operation,
    hub_agent,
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
from app.ai.tools.registry import tool_registry
from app.core.idempotency import (
    get_cached_idempotency_response,
    save_idempotency_response,
)
from app.core.rbac import DEFAULT_ROLE_PERMISSIONS, require_hub_access
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import HubAgentResponse
from app.schemas.hub_agent import (
    HubAgentCapabilitiesOut,
    HubAgentContextOut,
    HubAgentMessageOut,
    HubAgentOverviewOut,
)
from app.services import (
    audit_service,
    hub_inventory_service,
    hub_report_service,
    hub_service,
)

logger = logging.getLogger("icms.ai.hub_service")

AGENT_TYPE = "hub_agent"
HUB_MANAGEMENT_AGENT_TYPE = "hub_management_agent"
HUB_AGENT_ROLES = (
    "superadmin",
    "admin",
    "operations",
    "hub_manager",
    "sorting_staff",
    "dispatch_staff",
)


def _get_or_create_conversation(
    db: Session, session_id: str, tenant_id: int, user: User
) -> tuple[AIConversation, str]:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == user.id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    effective_session_id = session_id
    if conv is None:
        other_owner = (
            db.query(AIConversation.id)
            .filter(
                AIConversation.session_id == session_id,
                AIConversation.agent_type == AGENT_TYPE,
                AIConversation.tenant_id == tenant_id,
                AIConversation.user_id != user.id,
            )
            .first()
        )
        if other_owner is not None:
            effective_session_id = uuid.uuid4().hex
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=effective_session_id,
            agent_type=AGENT_TYPE,
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv, effective_session_id


def _build_reply(data: dict) -> str:
    if not data.get("found"):
        return data.get("error") or "No hub information is available."
    hubs = data.get("hubs") or []
    if not hubs:
        return "No active hubs found for this tenant."
    if len(hubs) == 1:
        h = hubs[0]
        return (
            f"{h['hub_name']} ({h['hub_code'] or 'no code'}, {h['dispatch_mode']} dispatch): "
            f"{h['pending_pickups']} pending pickup(s), {h['open_exceptions']} open exception(s), "
            f"{h['unreconciled_cash_transactions']} unreconciled cash transaction(s)."
        )
    lines = [
        f"- {h['hub_name']}: {h['pending_pickups']} pending pickups, {h['open_exceptions']} open exceptions, "
        f"{h['unreconciled_cash_transactions']} unreconciled cash"
        for h in hubs
    ]
    return "Hub summary across the tenant:\n" + "\n".join(lines)


async def handle_hub_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
) -> HubAgentResponse:
    requested_session_id = session_id or uuid.uuid4().hex
    conversation, session_id = _get_or_create_conversation(
        db, requested_session_id, tenant_id, user
    )
    db.add(AIMessage(conversation_id=conversation.id, role="user", content=message))

    result = await tool_registry.execute_tool(
        "get_hub_summary",
        {"tenant_id": tenant_id, "requester_user_id": user.id},
    )
    data = result.get("result") or {}
    reply = _build_reply(data)

    db.add(AIMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.last_message_at = datetime.datetime.utcnow()
    db.commit()

    return HubAgentResponse(session_id=session_id, status="ok", reply=reply)


# ── Prompt 2 Hub Management Agent Service Layer ──────────────────────────────


def _enforce_hub_agent_role(
    db: Session, *, user: User, tenant_id: int, ip_address: Optional[str] = None
) -> None:
    role = (getattr(user, "role", "") or "").lower()
    if role not in HUB_AGENT_ROLES:
        audit_service.record(
            db,
            action="hub_agent.forbidden",
            actor=user,
            entity_type="ai_conversation",
            reason=f"Role '{role}' denied hub_management_agent access",
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        raise HTTPException(
            status_code=403,
            detail="Hub Management Agent requires superadmin, admin, operations, hub_manager, sorting_staff, or dispatch_staff role.",
        )


def _get_or_create_mgmt_conversation(
    db: Session, *, session_id: str, tenant_id: int, user: User
) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == HUB_MANAGEMENT_AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None and conv.user_id is not None and conv.user_id != user.id:
        conv = None
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=session_id,
            agent_type=HUB_MANAGEMENT_AGENT_TYPE,
            agent_state={},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def get_hub_agent_capabilities(
    user: User, *, tenant_id: int
) -> HubAgentCapabilitiesOut:
    role = (getattr(user, "role", "") or "").lower()
    perms = set(DEFAULT_ROLE_PERMISSIONS.get(role, []))
    allowed_view = role == "superadmin" or "hubs.view" in perms
    can_manage = role == "superadmin" or (
        "hubs.manage" in perms and role != "hub_manager"
    )
    can_operate = role == "superadmin" or "hubs.operate" in perms
    can_staff = role == "superadmin" or "hub.staff.manage" in perms
    intents = []
    if allowed_view and role in HUB_AGENT_ROLES:
        intents.extend(
            [
                "hub_list",
                "handover_queue",
                "inventory_status",
                "hub_report",
                "hub_performance",
            ]
        )
    if can_operate:
        intents.extend(
            [
                "handover_dispatch",
                "handover_accept",
                "handover_reject",
                "inventory_reconcile",
                "dispatch_lane_management",
            ]
        )
    if can_staff:
        intents.extend(["dispatch_hall_management", "hub_staff_management"])
    if role == "superadmin" or "hubs.manage" in perms:
        intents.extend(["hub_update", "hub_staff_transfer"])
    if can_manage:
        intents.extend(["hub_create", "hub_status", "hub_merge"])
    return HubAgentCapabilitiesOut(
        role=role,
        tenant_id=tenant_id,
        allowed_intents=sorted(set(intents)),
        can_manage_hubs=can_manage,
        can_operate_floor=can_operate,
        can_manage_staff=can_staff,
    )


async def handle_hub_agent_message(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    hub_id: Optional[int] = None,
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> HubAgentMessageOut:
    _enforce_hub_agent_role(db, user=user, tenant_id=tenant_id, ip_address=ip_address)
    if hub_id is not None:
        hub = hub_service.get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
        require_hub_access(user, hub.id, manage=False)
    clean_sid = (session_id or "").strip() or uuid.uuid4().hex

    if not AICircuitBreaker.check_budget_available(tenant_id=tenant_id):
        audit_service.record(
            db,
            action="ai.circuit_breaker_blocked",
            actor=user,
            entity_type="ai_conversation",
            entity_id=clean_sid,
            reason=f"hub_agent blocked by tenant {tenant_id} circuit breaker",
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        return HubAgentMessageOut(
            session_id=clean_sid,
            status="unavailable",
            intent="unavailable",
            reply="AI budget limit or circuit breaker is currently active for this tenant. Use Hub Workspaces & Hub Reports.",
        )

    conv = _get_or_create_mgmt_conversation(
        db, session_id=clean_sid, tenant_id=tenant_id, user=user
    )
    rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conv.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .limit(40)
        .all()
    )
    hub_agent.hydrate_session(
        clean_sid,
        [{"role": r.role, "content": r.content} for r in rows],
        conv.agent_state or {},
    )

    ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        result = await hub_agent.handle_message(
            db,
            message=message,
            session_id=clean_sid,
            tenant_id=tenant_id,
            user=user,
            hub_id=hub_id,
            idempotency_key=idempotency_key,
        )
    except LLMProviderError as exc:
        db.add(
            AIMessage(
                conversation_id=conv.id,
                role="user",
                content=message,
                created_at=datetime.datetime.utcnow(),
            )
        )
        audit_service.record(
            db,
            action="ai.provider_failure",
            actor=user,
            entity_type="ai_conversation",
            entity_id=conv.id,
            reason=f"hub_agent provider={exc.provider}: {exc.detail}"[:500],
            tenant_id=tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        return HubAgentMessageOut(
            session_id=clean_sid,
            status="unavailable",
            intent="unavailable",
            reply="Hub Management AI provider is temporarily unavailable — please retry shortly or use Hub Workspaces.",
        )
    finally:
        reset_ai_tenant_context(ctx_tok)

    state = hub_agent.get_session_state(clean_sid)
    state["last_intent"] = result.get("intent")
    state["last_status"] = result.get("status")
    conv.agent_state = state
    flag_modified(conv, "agent_state")

    now = datetime.datetime.utcnow()
    db.add(
        AIMessage(
            conversation_id=conv.id,
            role="user",
            content=message,
            tool_calls={"intent": result.get("intent")},
            created_at=now,
        )
    )
    db.add(
        AIMessage(
            conversation_id=conv.id,
            role="assistant",
            content=result.get("reply") or "",
            tool_calls={"intent": result.get("intent")},
            created_at=now,
        )
    )
    conv.last_message_at = now
    db.commit()

    return HubAgentMessageOut(
        session_id=clean_sid,
        status=result.get("status") or "ok",
        intent=result.get("intent") or "unknown",
        reply=result.get("reply") or "",
        pending_confirmation=bool(result.get("pending_confirmation", False)),
        confirmation_token=result.get("confirmation_token"),
        confirmation_expires_at=result.get("confirmation_expires_at"),
        preview=result.get("preview"),
        action_result=result.get("action_result"),
        missing_fields=result.get("missing_fields") or [],
    )


async def confirm_hub_agent_action(
    db: Session,
    *,
    confirmation_token: str,
    tenant_id: int,
    user: User,
    idempotency_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> HubAgentMessageOut:
    _enforce_hub_agent_role(db, user=user, tenant_id=tenant_id, ip_address=ip_address)
    clean_token = (confirmation_token or "").strip()
    clean_idem = (idempotency_key or "").strip() or None
    req_bytes = json.dumps({"confirmation_token": clean_token}, sort_keys=True).encode(
        "utf-8"
    )

    cached = get_cached_idempotency_response(
        db, user.id, "POST:/api/ai/hub/confirm", clean_idem, body_bytes=req_bytes
    )
    if cached is not None:
        _, payload = cached
        if isinstance(payload, dict):
            res_dict = dict(payload)
            if isinstance(res_dict.get("action_result"), dict):
                ar = dict(res_dict["action_result"])
                ar["idempotent_replay"] = True
                res_dict["action_result"] = ar
            return HubAgentMessageOut(**res_dict)

    try:
        envelope, token_data = validate_and_consume_ops_confirmation(
            db,
            raw_token=clean_token,
            tenant_id=tenant_id,
            user_id=user.id,
            allowed_operations=HUB_AGENT_MUTATING_OPERATIONS,
        )
    except OpsConfirmationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    session_id = str(token_data.get("session_id") or "")
    operation = str(token_data.get("operation") or "")
    ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        out = await execute_confirmed_hub_operation(
            db,
            operation=operation,
            execution_payload=token_data.get("execution_payload") or {},
            tenant_id=tenant_id,
            user=user,
            session_id=session_id or uuid.uuid4().hex,
            idempotency_key=clean_idem,
        )
    finally:
        reset_ai_tenant_context(ctx_tok)

    if session_id:
        sess = hub_agent.get_or_create_session(session_id)
        hub_agent._clear_pending(db, sess, invalidate_db=False)
        if out.get("success") and operation == "hub_create":
            sess.create_draft = {}
        hub_agent._sessions.save(session_id, sess)
        conv = (
            db.query(AIConversation)
            .filter(
                AIConversation.session_id == session_id,
                AIConversation.tenant_id == tenant_id,
                AIConversation.user_id == user.id,
                AIConversation.agent_type == HUB_MANAGEMENT_AGENT_TYPE,
            )
            .first()
        )
        if conv is not None:
            conv.agent_state = hub_agent.get_session_state(session_id)
            flag_modified(conv, "agent_state")
            db.add(
                AIMessage(
                    conversation_id=conv.id,
                    role="assistant",
                    content=out.get("reply") or "",
                    tool_calls={
                        "intent": operation,
                        "confirmed_via": "confirm_endpoint",
                    },
                    created_at=datetime.datetime.utcnow(),
                )
            )
            conv.last_message_at = datetime.datetime.utcnow()

    audit_service.record(
        db,
        action="ai.hub_agent_confirm",
        actor=user,
        entity_type="ai_confirmation",
        entity_id=session_id or operation,
        new_value={
            "operation": operation,
            "success": bool(out.get("success")),
            "expires_at": envelope.get("expires_at"),
        },
        tenant_id=tenant_id,
        ip_address=ip_address,
    )
    db.commit()

    resp = HubAgentMessageOut(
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
            "POST:/api/ai/hub/confirm",
            clean_idem,
            req_bytes,
            200,
            resp.model_dump(),
        )
    return resp


def get_hub_agent_overview(
    db: Session, *, tenant_id: int, user: User
) -> HubAgentOverviewOut:
    _enforce_hub_agent_role(db, user=user, tenant_id=tenant_id)
    net = hub_report_service.build_network_hub_reports(
        db, tenant_id=tenant_id, current_user=user, days=7
    )
    normalized_hubs = [
        {
            **h,
            "id": h.get("id") if h.get("id") is not None else h.get("hub_id"),
            "name": h.get("name") or h.get("hub_name") or "",
            "code": h.get("code") if h.get("code") is not None else h.get("hub_code"),
            "over_48h_count": h.get("over_48h_count", h.get("aging_over_48h", 0)),
            "pending_handovers": h.get(
                "pending_handovers",
                (h.get("pending_incoming_handovers") or 0)
                + (h.get("pending_outgoing_handovers") or 0),
            ),
            "open_exceptions": h.get(
                "open_exceptions", h.get("open_exceptions_count", 0)
            ),
        }
        for h in (net.get("hubs") or [])
    ]
    return HubAgentOverviewOut(
        total_hubs=net["total_hubs"],
        active_hubs=net["active_hubs"],
        total_inventory=net["total_inventory"],
        total_over_48h=net["total_over_48h"],
        total_pending_handovers=net["total_pending_handovers"],
        total_open_exceptions=net["total_open_exceptions"],
        total_staff=net["total_staff"],
        total_on_duty_staff=net["total_on_duty_staff"],
        total_daily_capacity=net["total_daily_capacity"],
        hubs=normalized_hubs,
    )


def get_hub_agent_context(
    db: Session, *, tenant_id: int, hub_id: int, user: User
) -> HubAgentContextOut:
    _enforce_hub_agent_role(db, user=user, tenant_id=tenant_id)
    hub = hub_service.get_hub(db, tenant_id=tenant_id, hub_id=hub_id)
    require_hub_access(user, hub.id, manage=False)
    cap = hub_service.get_hub_capacity(db, tenant_id=tenant_id, hub_id=hub.id)
    ops = hub_service.get_hub_operational_summary(
        db, tenant_id=tenant_id, hub_id=hub.id
    )
    aging = hub_inventory_service.get_inventory_aging_report(
        db, tenant_id=tenant_id, hub_id=hub.id
    )
    rep = hub_report_service.build_single_hub_report(
        db, tenant_id=tenant_id, hub=hub, days=7
    )
    return HubAgentContextOut(
        hub_id=hub.id,
        hub_name=hub.name,
        hub_code=hub.code,
        hub_type=hub.hub_type or "spoke",
        is_active=bool(hub.is_active),
        capacity=cap,
        operational_summary=ops,
        aging_summary=aging["aging_summary"],
        report_snapshot=rep,
        timestamp=datetime.datetime.utcnow(),
    )
