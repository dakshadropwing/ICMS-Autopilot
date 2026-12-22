"""FastAPI Router for the UniEx AI Admin Command Center (/api/admin-ai/*).

All routes enforce:
- Staff role admission via require_role(*ADMIN_AI_ROLES) + per-department scoping
- Server-derived tenant_id via get_tenant_id (never trusting client payload tenant_id)
- Owner-scoped work sessions, pending actions, and conversation history
- Audit logging on report access, priority overrides, task state changes & verified actions
"""
import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

import app.ai.tools  # noqa: F401 - ensure all 62+ tools are registered
from app.ai.orchestrator.ops_orchestrator import ROLE_REQUIREMENTS
from app.ai.tools.registry import tool_registry
from app.ai_admin.access import (
    ADMIN_AI_ROLES,
    allowed_departments_for_user,
    resolve_user_timezone,
)
from app.ai_admin.bi_engine import build_daily_report, build_overview_kpis
from app.ai_admin.insights import generate_proactive_insights
from app.ai_admin.knowledge_assistant import answer_admin_knowledge_question
from app.ai_admin.orchestrator import ADMIN_COMMAND_AGENT_TYPE, handle_admin_chat
from app.ai_admin.pending_work import collect_pending_work
from app.ai_admin.task_orchestrator import (
    cancel_pending_action,
    confirm_pending_action,
    create_or_get_work_session,
    defer_task,
    get_owned_work_session,
    list_work_sessions,
    pause_work_session,
    prioritize_task,
    request_task_execution,
    resume_work_session,
    revalidate_session_tasks,
    serialize_work_session,
    skip_task,
    verify_task_completion,
)
from app.core.config import settings
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import require_tenant_feature
from app.middleware import limiter
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.audit_log import AuditLog
from app.models.user import User
from app.schemas.admin_ai import (
    ActionConfirmIn,
    ActionRecordOut,
    AdminAIChatIn,
    AdminAIChatOut,
    AuditActionHistoryItemOut,
    CapabilitiesOut,
    ConversationHistoryItemOut,
    ConversationUpdateIn,
    DailyReportOut,
    HistoryListOut,
    InsightsListOut,
    KnowledgeAnswerOut,
    OverviewKPIsOut,
    PendingWorkListOut,
    PriorityLevel,
    ReportPeriod,
    TaskActionResponseOut,
    TaskDeferIn,
    TaskExecuteIn,
    TaskPrioritizeIn,
    TaskSkipIn,
    WorkSessionCreateIn,
    WorkSessionOut,
    WorkSessionSummaryOut,
)

router = APIRouter(
    prefix="/admin-ai",
    tags=["Admin AI Command Center"],
    dependencies=[Depends(require_tenant_feature("ai_command_center"))],
)
_require_admin_ai = require_role(*ADMIN_AI_ROLES)


@router.post("/chat", response_model=AdminAIChatOut)
@limiter.limit(settings.API_RATE_LIMIT)
async def chat_admin_ai(
    request: Request,
    req: AdminAIChatIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return await handle_admin_chat(
        db,
        message=req.message,
        tenant_id=tenant_id,
        user=current_user,
        session_id=req.session_id,
        work_session_id=req.work_session_id,
        idempotency_key=req.idempotency_key,
        agent_mode=req.agent_mode,
        ip_address=request.client.host if request.client else None,
    )


@router.get("/overview", response_model=OverviewKPIsOut)
def get_admin_ai_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return build_overview_kpis(db, tenant_id=tenant_id, user=current_user)


@router.get("/daily-report", response_model=DailyReportOut)
def get_admin_ai_daily_report(
    period: ReportPeriod = Query("today"),
    compare: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return build_daily_report(db, tenant_id=tenant_id, user=current_user, period=period, compare_previous=compare)


@router.get("/pending-work", response_model=PendingWorkListOut)
def get_admin_ai_pending_work(
    department: Optional[str] = Query(None),
    priority: Optional[PriorityLevel] = Query(None),
    assigned_user_id: Optional[int] = Query(None),
    date_from: Optional[datetime.datetime] = Query(None),
    date_to: Optional[datetime.datetime] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return collect_pending_work(
        db,
        tenant_id=tenant_id,
        user=current_user,
        department=department,
        priority=priority,
        assigned_user_id=assigned_user_id,
        date_from=date_from,
        date_to=date_to,
        limit=limit,
        offset=offset,
    )


@router.get("/insights", response_model=InsightsListOut)
def get_admin_ai_insights(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return generate_proactive_insights(db, tenant_id=tenant_id, user=current_user)


@router.get("/knowledge", response_model=KnowledgeAnswerOut)
def query_admin_ai_knowledge(
    q: str = Query(..., min_length=2, max_length=500),
    current_user: User = Depends(_require_admin_ai),
):
    return answer_admin_knowledge_question(q, user=current_user)


@router.get("/work-sessions", response_model=List[WorkSessionSummaryOut])
def get_work_sessions_list(
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return list_work_sessions(db, tenant_id=tenant_id, user=current_user, limit=limit)


@router.post("/work-sessions", response_model=WorkSessionOut)
def create_work_session(
    req: WorkSessionCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return create_or_get_work_session(
        db,
        tenant_id=tenant_id,
        user=current_user,
        title=req.title,
        department=req.department,
        priority=req.priority,
        conversation_session_id=req.conversation_session_id,
    )


@router.get("/work-sessions/{session_id}", response_model=WorkSessionOut)
def get_work_session_detail(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    ws = get_owned_work_session(db, session_id=session_id, tenant_id=tenant_id, user=current_user)
    revalidate_session_tasks(db, session=ws, user=current_user)
    return serialize_work_session(ws)


@router.post("/work-sessions/{session_id}/resume", response_model=WorkSessionOut)
def resume_admin_work_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return resume_work_session(db, session_id=session_id, tenant_id=tenant_id, user=current_user)


@router.post("/work-sessions/{session_id}/pause", response_model=WorkSessionOut)
def pause_admin_work_session(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return pause_work_session(db, session_id=session_id, tenant_id=tenant_id, user=current_user)


@router.post("/tasks/{task_id}/prioritize", response_model=TaskActionResponseOut)
def prioritize_admin_task(
    task_id: str,
    req: TaskPrioritizeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return prioritize_task(
        db,
        task_id=task_id,
        new_priority=req.priority,
        reason=req.reason,
        work_session_id=req.work_session_id,
        tenant_id=tenant_id,
        user=current_user,
    )


@router.post("/tasks/{task_id}/skip", response_model=TaskActionResponseOut)
def skip_admin_task(
    task_id: str,
    req: TaskSkipIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return skip_task(
        db,
        task_id=task_id,
        reason=req.reason,
        work_session_id=req.work_session_id,
        tenant_id=tenant_id,
        user=current_user,
    )


@router.post("/tasks/{task_id}/defer", response_model=TaskActionResponseOut)
def defer_admin_task(
    task_id: str,
    req: TaskDeferIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return defer_task(
        db,
        task_id=task_id,
        reason=req.reason,
        defer_hours=req.defer_hours,
        work_session_id=req.work_session_id,
        tenant_id=tenant_id,
        user=current_user,
    )


@router.post("/tasks/{task_id}/execute", response_model=TaskActionResponseOut)
def execute_admin_task(
    task_id: str,
    req: TaskExecuteIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return request_task_execution(
        db,
        task_id=task_id,
        action_override=req.action,
        arguments=req.arguments,
        work_session_id=req.work_session_id,
        tenant_id=tenant_id,
        user=current_user,
        idempotency_key=req.idempotency_key,
    )


@router.post("/tasks/{task_id}/verify", response_model=TaskActionResponseOut)
def verify_admin_task(
    task_id: str,
    work_session_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return verify_task_completion(
        db,
        task_id=task_id,
        work_session_id=work_session_id,
        tenant_id=tenant_id,
        user=current_user,
    )


@router.post("/actions/{action_id}/confirm", response_model=TaskActionResponseOut)
def confirm_admin_action(
    action_id: str,
    req: ActionConfirmIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    if not req.confirm:
        raise HTTPException(
            status_code=400,
            detail="Explicit confirmation (confirm=true) is required to execute this action.",
        )
    return confirm_pending_action(
        db,
        action_id=action_id,
        tenant_id=tenant_id,
        user=current_user,
        idempotency_key=req.idempotency_key,
        note=req.note,
    )


@router.post("/actions/{action_id}/cancel", response_model=ActionRecordOut)
def cancel_admin_action(
    action_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    return cancel_pending_action(db, action_id=action_id, tenant_id=tenant_id, user=current_user)


@router.get("/history", response_model=HistoryListOut)
def get_admin_ai_history(
    q: Optional[str] = Query(None, max_length=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    convs = (
        db.query(AIConversation)
        .filter(
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == current_user.id,
            AIConversation.agent_type == ADMIN_COMMAND_AGENT_TYPE,
        )
        .order_by(AIConversation.last_message_at.desc())
        .limit(50)
        .all()
    )
    q_norm = (q or "").strip().lower()
    conv_items: List[ConversationHistoryItemOut] = []
    for c in convs:
        st = dict(c.agent_state or {})
        if st.get("deleted"):
            continue
        msgs = (
            db.query(AIMessage)
            .filter(AIMessage.conversation_id == c.id)
            .order_by(AIMessage.created_at.asc())
            .all()
        )
        first_user = next((m.content for m in msgs if m.role == "user"), None)
        last_msg = msgs[-1] if msgs else None
        default_title = (
            (first_user[:70] + "...")
            if first_user and len(first_user) > 70
            else (first_user or f"Session {c.session_id[:8]}")
        )
        resolved_title = st.get("custom_title") or default_title
        last_preview = last_msg.content[:120] if last_msg and last_msg.content else None
        if q_norm:
            haystack = " ".join(
                filter(
                    None,
                    [
                        resolved_title,
                        last_preview,
                        st.get("last_intent") or "",
                        " ".join((m.content or "")[:200] for m in msgs[:6]),
                    ],
                )
            ).lower()
            if q_norm not in haystack:
                continue
        conv_items.append(
            ConversationHistoryItemOut(
                session_id=c.session_id,
                title=resolved_title,
                pinned=bool(st.get("pinned", False)),
                work_session_id=st.get("work_session_id"),
                last_message_at=(c.last_message_at or c.created_at).isoformat(),
                message_count=len(msgs),
                last_intent=st.get("last_intent"),
                last_preview=last_preview,
            )
        )
    conv_items.sort(key=lambda item: item.last_message_at, reverse=True)
    pinned_first = [c for c in conv_items if c.pinned] + [c for c in conv_items if not c.pinned]
    conv_items = pinned_first[:20]

    sessions = list_work_sessions(db, tenant_id=tenant_id, user=current_user, limit=15)

    q_audit = db.query(AuditLog).filter(
        AuditLog.tenant_id == tenant_id,
        AuditLog.action.like("admin_ai.%") | AuditLog.action.like("ai.%"),
    )
    if current_user.role not in ("superadmin", "admin"):
        q_audit = q_audit.filter(AuditLog.actor_id == current_user.id)
    audit_rows = q_audit.order_by(AuditLog.created_at.desc()).limit(25).all()
    action_items = [
        AuditActionHistoryItemOut(
            id=a.id,
            action=a.action,
            entity_type=a.entity_type,
            entity_id=a.entity_id,
            actor_email=a.actor_email,
            actor_role=a.actor_role,
            reason=a.reason,
            new_value=a.new_value,
            created_at=a.created_at.isoformat() if a.created_at else "",
        )
        for a in audit_rows
    ]

    return HistoryListOut(
        conversations=conv_items,
        work_sessions=sessions,
        recent_actions=action_items,
    )


@router.get("/history/{session_id}")
def get_admin_ai_conversation_messages(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == ADMIN_COMMAND_AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == current_user.id,
        )
        .first()
    )
    if conv is None or (conv.agent_state or {}).get("deleted"):
        raise HTTPException(status_code=404, detail="Conversation session not found.")
    msgs = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conv.id)
        .order_by(AIMessage.created_at.asc())
        .all()
    )
    st = conv.agent_state or {}
    first_user = next((m.content for m in msgs if m.role == "user"), None)
    default_title = (
        (first_user[:70] + "...")
        if first_user and len(first_user) > 70
        else (first_user or f"Session {conv.session_id[:8]}")
    )
    return {
        "session_id": conv.session_id,
        "title": st.get("custom_title") or default_title,
        "pinned": bool(st.get("pinned", False)),
        "work_session_id": st.get("work_session_id"),
        "messages": [
            {
                "id": m.id,
                "role": "user" if m.role == "user" else "assistant",
                "content": m.content,
                "intent": (m.tool_calls or {}).get("intent") if isinstance(m.tool_calls, dict) else None,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msgs
        ],
    }


@router.patch("/history/{session_id}")
def update_admin_ai_conversation(
    session_id: str,
    req: ConversationUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    from app.services import audit_service

    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == ADMIN_COMMAND_AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == current_user.id,
        )
        .first()
    )
    if conv is None or (conv.agent_state or {}).get("deleted"):
        raise HTTPException(status_code=404, detail="Conversation session not found.")

    st = dict(conv.agent_state or {})
    if req.title is not None:
        st["custom_title"] = req.title.strip()
    if req.pinned is not None:
        st["pinned"] = bool(req.pinned)
    conv.agent_state = st
    flag_modified(conv, "agent_state")
    audit_service.record(
        db,
        actor=current_user,
        tenant_id=tenant_id,
        action="admin_ai.conversation_updated",
        entity_type="AIConversation",
        entity_id=session_id,
        new_value={"title": st.get("custom_title"), "pinned": st.get("pinned", False)},
    )
    db.commit()
    return {
        "session_id": conv.session_id,
        "title": st.get("custom_title"),
        "pinned": bool(st.get("pinned", False)),
    }


@router.delete("/history/{session_id}")
def delete_admin_ai_conversation(
    session_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    """Archive/hide a conversation for the user while preserving audit retention integrity."""
    from app.services import audit_service

    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == ADMIN_COMMAND_AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
            AIConversation.user_id == current_user.id,
        )
        .first()
    )
    if conv is None or (conv.agent_state or {}).get("deleted"):
        raise HTTPException(status_code=404, detail="Conversation session not found.")

    st = dict(conv.agent_state or {})
    st["deleted"] = True
    st["deleted_at"] = datetime.datetime.utcnow().isoformat()
    conv.agent_state = st
    flag_modified(conv, "agent_state")
    audit_service.record(
        db,
        actor=current_user,
        tenant_id=tenant_id,
        action="admin_ai.conversation_deleted",
        entity_type="AIConversation",
        entity_id=session_id,
    )
    db.commit()
    return {"deleted": True, "session_id": conv.session_id}


@router.get("/capabilities", response_model=CapabilitiesOut)
def get_admin_ai_capabilities(
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin_ai),
    tenant_id: int = Depends(get_tenant_id),
):
    role = getattr(current_user, "role", "") or ""
    allowed_intents = sorted(
        intent for intent, roles in ROLE_REQUIREMENTS.items() if role in roles
    )
    return CapabilitiesOut(
        role=role,
        tenant_id=tenant_id,
        timezone=resolve_user_timezone(db, current_user),
        allowed_departments=sorted(allowed_departments_for_user(current_user)),
        allowed_concierge_intents=allowed_intents,
        registered_tools_count=len(tool_registry.list_tools()),
        direct_execution_enabled=role in ("superadmin", "admin"),
        restrictions=[
            "Customer Aadhaar/Passport & Business Verification documents require Secure Page Handoff (/kyc, /business-kyc).",
            "Campaign bulk send and Blog/CMS publish remain gated in dedicated Marketing & CMS portals.",
            "Rate card slabs and hub CRUD stay in Pricing Console & Hub Workspaces.",
            "All operational mutations require explicit server-side confirmation & audit logging.",
        ],
    )
