"""Persistent One-by-One Task Execution Orchestrator for Admin AI Command Center.

Manages AdminAIWorkSession & AdminAIWorkTaskState with:
- Live DB status revalidation on load, resume & verify (external completions auto-advance queue)
- Deterministic priority ordering & audited manual overrides
- Two-mode execution: Mode A (confirmed & verified in-chat tools) vs Mode B (secure page handoff)
- Bound, single-use AdminAIPendingAction confirmations with idempotency protection
"""
import asyncio
import datetime
import inspect
import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.governance.confirmation import compute_payload_hash
from app.ai.tools.registry import tool_registry
from app.ai_admin.access import can_access_department, resolve_user_timezone
from app.ai_admin.pending_work import collect_pending_work
from app.ai_admin.priority_engine import (
    apply_manual_priority_override,
    compute_task_priority,
)
from app.models.admin_ai import (
    AdminAIPendingAction,
    AdminAIWorkSession,
    AdminAIWorkTaskState,
)
from app.models.cash import Exception_
from app.models.crm import CRMFollowUp, CRMLead
from app.models.delivery import NonDeliveryReport
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.admin_ai import (
    ActionRecordOut,
    PendingTaskOut,
    PriorityExplanationOut,
    PriorityLevel,
    TaskActionResponseOut,
    WorkSessionOut,
    WorkSessionProgressOut,
    WorkSessionSummaryOut,
    WorkTaskStateOut,
)
from app.services import audit_service, exception_service
from app.services.exception_service import ExceptionServiceError
from app.services.shipment_service import auto_assign_pickup, resolve_shipment

logger = logging.getLogger("icms.ai_admin.task_orchestrator")

OPEN_TASK_STATUSES = ("pending", "in_progress", "awaiting_handoff")


def _compute_progress(tasks: List[AdminAIWorkTaskState], current_task_id: Optional[str]) -> WorkSessionProgressOut:
    total = len(tasks)
    completed = sum(1 for t in tasks if t.status == "completed")
    skipped = sum(1 for t in tasks if t.status == "skipped")
    deferred = sum(1 for t in tasks if t.status == "deferred")
    blocked = sum(1 for t in tasks if t.status == "blocked")
    awaiting = sum(1 for t in tasks if t.status == "awaiting_handoff")
    remaining = sum(1 for t in tasks if t.status in ("pending", "in_progress", "awaiting_handoff", "skipped", "deferred", "blocked"))
    active_open = [t for t in tasks if t.status in OPEN_TASK_STATUSES]

    current_num = 0
    if current_task_id:
        for idx, t in enumerate(tasks, start=1):
            if t.task_id == current_task_id:
                current_num = idx
                break
    elif active_open:
        current_num = 1

    pct = round((completed / total * 100.0), 1) if total > 0 else 100.0
    return WorkSessionProgressOut(
        total_tasks=total,
        completed_tasks=completed,
        skipped_tasks=skipped,
        deferred_tasks=deferred,
        blocked_tasks=blocked,
        awaiting_handoff_tasks=awaiting,
        remaining_tasks=remaining,
        current_task_number=current_num,
        completion_percentage=pct,
    )


def _priority_explanation_for_state(t: AdminAIWorkTaskState, now: datetime.datetime) -> PriorityExplanationOut:
    age_h = max(0.0, (now - t.pending_since).total_seconds() / 3600.0) if t.pending_since else 0.0
    base = compute_task_priority(
        source_module=t.source_module,
        pending_since=t.pending_since,
        sla_deadline=t.sla_deadline,
        customer_impact=t.business_impact,
        operational_impact=t.business_impact,
        now_utc=now,
    )
    return PriorityExplanationOut(
        priority=t.priority,  # type: ignore[arg-type]
        score=t.priority_score,
        overridden=bool(t.priority_overridden),
        why_priority=t.priority_reason or base.why_priority,
        delay_consequence=base.delay_consequence,
        ranking_reason=f"Ranked score {t.priority_score:.0f}/100 (pending {age_h:.1f}h).",
        factors={**base.factors, "manual_override": bool(t.priority_overridden)},
    )


def _task_state_to_out(t: AdminAIWorkTaskState, now: datetime.datetime) -> WorkTaskStateOut:
    age_h = round(max(0.0, (now - t.pending_since).total_seconds() / 3600.0), 1) if t.pending_since else None
    dept_label = {
        "exceptions": "Operations",
        "pickup": "Operations",
        "operations": "Operations",
        "claims": "Operations",
        "manifest": "Hub Operations",
        "kyc": "Compliance & KYC",
        "business_kyc": "Compliance & KYC",
        "payments": "Finance",
        "cash": "Finance",
        "vendor_bills": "Finance",
        "invoices": "Finance",
        "crm": "CRM & Sales",
        "support": "Customer Support",
        "marketing": "Marketing & Content",
    }.get(t.source_module, t.source_module.title())

    return WorkTaskStateOut(
        task_id=t.task_id,
        source_module=t.source_module,
        department=dept_label,
        record_type=t.record_type,
        record_id=t.record_id,
        record_url=t.record_url,
        title=t.title,
        description=t.description,
        business_impact=t.business_impact,
        recommended_action=t.recommended_action,
        recommended_tool=t.recommended_tool,
        priority=t.priority,
        priority_score=t.priority_score,
        priority_overridden=bool(t.priority_overridden),
        priority_reason=t.priority_reason,
        status=t.status,
        requires_secure_handoff=bool(t.requires_secure_handoff),
        pending_since=t.pending_since.isoformat() if t.pending_since else None,
        pending_duration_hours=age_h,
        sla_deadline=t.sla_deadline.isoformat() if t.sla_deadline else None,
        defer_reason=t.defer_reason,
        block_reason=t.block_reason,
        last_error=t.last_error,
        verification_result=t.verification_result,
        can_execute_in_chat=bool(t.recommended_tool and not t.requires_secure_handoff),
        priority_explanation=_priority_explanation_for_state(t, now),
    )


def _sort_task_states(tasks: List[AdminAIWorkTaskState]) -> List[AdminAIWorkTaskState]:
    return sorted(
        tasks,
        key=lambda t: (
            -float(t.priority_score or 0.0),
            t.pending_since.isoformat() if t.pending_since else "9999",
            t.task_id,
        ),
    )


def _select_current_and_next(tasks: List[AdminAIWorkTaskState]) -> Tuple[Optional[str], Optional[str]]:
    ordered = _sort_task_states(tasks)
    open_queue = [t for t in ordered if t.status in OPEN_TASK_STATUSES]
    if not open_queue:
        return None, None
    current_id = open_queue[0].task_id
    next_id = open_queue[1].task_id if len(open_queue) > 1 else None
    return current_id, next_id


def _is_record_completed_in_db(db: Session, tenant_id: int, task: AdminAIWorkTaskState) -> Optional[Dict[str, Any]]:
    """Directly verify live DB record state when a task isn't in the active pending snapshot."""
    mod = task.source_module
    rec_id = task.record_id
    if mod == "exceptions":
        exc = (
            db.query(Exception_)
            .join(Shipment, Exception_.shipment_id == Shipment.id)
            .filter(Shipment.tenant_id == tenant_id, Exception_.id == int(rec_id))
            .first()
        )
        if exc and exc.status not in ("open", "investigating", "escalated"):
            return {"verified_via": "live_db", "exception_status": exc.status}
    elif mod == "pickup":
        ship = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.booking_number == rec_id).first()
        if ship and (ship.assigned_rider_id is not None or ship.status not in ("booked", "pending", "confirmed")):
            return {"verified_via": "live_db", "shipment_status": ship.status, "assigned_rider_id": ship.assigned_rider_id}
    elif mod == "kyc" and task.record_type == "kyc_customer":
        remaining = (
            db.query(KYCDocument)
            .filter(
                KYCDocument.user_id == int(rec_id),
                KYCDocument.status == "pending",
                KYCDocument.is_superseded.is_(False),
                ~KYCDocument.doc_type.startswith("biz_"),
            )
            .count()
        )
        if remaining == 0:
            return {"verified_via": "live_db", "remaining_pending_docs": 0}
    elif mod == "kyc" and task.record_type == "kyc_update_request":
        upd = db.query(KYCUpdateRequest).filter(KYCUpdateRequest.id == int(rec_id)).first()
        if upd and upd.status != "pending":
            return {"verified_via": "live_db", "update_request_status": upd.status}
    elif mod == "business_kyc":
        remaining = (
            db.query(KYCDocument)
            .join(User, KYCDocument.user_id == User.id)
            .filter(
                User.tenant_id == tenant_id,
                KYCDocument.status == "pending",
                KYCDocument.is_superseded.is_(False),
                KYCDocument.doc_type.startswith("biz_"),
            )
            .count()
        )
        if remaining == 0:
            return {"verified_via": "live_db", "remaining_biz_pending": 0}
    return None


def revalidate_session_tasks(
    db: Session,
    *,
    session: AdminAIWorkSession,
    user: User,
    now_utc: Optional[datetime.datetime] = None,
) -> bool:
    """Revalidate existing session tasks against live operational records & return whether any auto-completed."""
    now = now_utc or datetime.datetime.utcnow()
    live = collect_pending_work(
        db,
        tenant_id=session.tenant_id,
        user=user,
        department=session.department_filter,
        priority=session.priority_filter,
        limit=500,
        offset=0,
        now_utc=now,
    )
    live_map: Dict[str, PendingTaskOut] = {item.task_id: item for item in live.items}

    changed = False
    existing_by_id: Dict[str, AdminAIWorkTaskState] = {t.task_id: t for t in session.tasks}

    # 1. Re-evaluate previously persisted tasks
    for task_id, state in existing_by_id.items():
        # Wake up expired deferrals
        if state.status == "deferred" and state.deferred_until and now >= state.deferred_until:
            if task_id in live_map:
                state.status = "pending"
                state.updated_at = now
                changed = True
                continue

        if state.status in ("pending", "in_progress", "awaiting_handoff", "skipped"):
            live_item = live_map.get(task_id)
            if live_item is None:
                verified = _is_record_completed_in_db(db, session.tenant_id, state) or {
                    "verified_via": "absent_from_pending_queue",
                    "checked_at": now.isoformat(),
                }
                state.status = "completed"
                state.verification_result = verified
                state.completed_at = now
                state.updated_at = now
                changed = True
            else:
                # Refresh non-overridden priorities if SLA urgency changed
                if not state.priority_overridden:
                    if (
                        state.priority != live_item.priority
                        or abs(float(state.priority_score or 0.0) - float(live_item.priority_score)) >= 1.0
                    ):
                        state.priority = live_item.priority
                        state.priority_score = live_item.priority_score
                        state.priority_reason = live_item.priority_explanation.why_priority
                        state.updated_at = now
                        changed = True

    # 2. Add newly discovered live pending tasks (avoiding duplicates)
    for task_id, item in live_map.items():
        if task_id in existing_by_id:
            continue
        state = AdminAIWorkTaskState(
            work_session_id=session.id,
            tenant_id=session.tenant_id,
            task_id=task_id,
            source_module=item.source_module,
            record_type=item.record_type,
            record_id=item.record_id,
            record_url=item.record_url,
            title=item.title,
            description=item.description,
            business_impact=item.business_impact,
            recommended_action=item.recommended_action,
            recommended_tool=item.recommended_tool,
            priority=item.priority,
            priority_score=item.priority_score,
            priority_overridden=False,
            priority_reason=item.priority_explanation.why_priority,
            status="pending",
            requires_secure_handoff=item.requires_secure_handoff,
            pending_since=datetime.datetime.fromisoformat(item.pending_since) if item.pending_since else None,
            sla_deadline=datetime.datetime.fromisoformat(item.sla_deadline) if item.sla_deadline else None,
            created_at=now,
            updated_at=now,
        )
        db.add(state)
        session.tasks.append(state)
        changed = True

    ordered = _sort_task_states(session.tasks)
    session.task_order = [t.task_id for t in ordered]

    cur_id = session.current_task_id
    cur_state = next((t for t in session.tasks if t.task_id == cur_id), None)
    if cur_state is None or cur_state.status not in OPEN_TASK_STATUSES:
        new_cur, _ = _select_current_and_next(session.tasks)
        session.current_task_id = new_cur
        changed = True

    prog = _compute_progress(session.tasks, session.current_task_id)
    if prog.total_tasks > 0 and prog.remaining_tasks == 0:
        session.status = "completed"
        session.completed_at = session.completed_at or now
        session.completion_summary = prog.model_dump()
    elif session.status == "completed" and prog.remaining_tasks > 0:
        session.status = "active"
        session.completed_at = None

    session.last_activity_at = now
    db.flush()
    db.commit()
    return changed


def serialize_work_session(
    session: AdminAIWorkSession,
    *,
    resumed_summary: Optional[str] = None,
    now_utc: Optional[datetime.datetime] = None,
) -> WorkSessionOut:
    now = now_utc or datetime.datetime.utcnow()
    ordered = _sort_task_states(list(session.tasks))
    open_queue = [t for t in ordered if t.status in OPEN_TASK_STATUSES]

    current_state = next((t for t in open_queue if t.task_id == session.current_task_id), None)
    if current_state is None and open_queue:
        current_state = open_queue[0]
        session.current_task_id = current_state.task_id

    next_state = None
    if current_state is not None:
        for t in open_queue:
            if t.task_id != current_state.task_id:
                next_state = t
                break

    prog = _compute_progress(ordered, session.current_task_id)
    return WorkSessionOut(
        session_id=session.session_id,
        title=session.title,
        status=session.status,
        timezone=session.timezone,
        conversation_session_id=session.conversation_session_id,
        current_task_id=session.current_task_id,
        current_task=_task_state_to_out(current_state, now) if current_state else None,
        next_task=_task_state_to_out(next_state, now) if next_state else None,
        progress=prog,
        tasks=[_task_state_to_out(t, now) for t in ordered],
        resumed_summary=resumed_summary,
        created_at=session.created_at.isoformat(),
        last_activity_at=session.last_activity_at.isoformat(),
        completed_at=session.completed_at.isoformat() if session.completed_at else None,
    )


def get_owned_work_session(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: User,
) -> AdminAIWorkSession:
    ws = (
        db.query(AdminAIWorkSession)
        .filter(
            AdminAIWorkSession.session_id == session_id,
            AdminAIWorkSession.tenant_id == tenant_id,
            AdminAIWorkSession.admin_user_id == user.id,
        )
        .first()
    )
    if ws is None:
        raise HTTPException(status_code=404, detail="Admin AI work session not found.")
    return ws


def create_or_get_work_session(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    session_id: Optional[str] = None,
    title: Optional[str] = None,
    department: Optional[str] = None,
    priority: Optional[str] = None,
    conversation_session_id: Optional[str] = None,
) -> WorkSessionOut:
    now = datetime.datetime.utcnow()
    tz_name = resolve_user_timezone(db, user)
    if session_id:
        ws = get_owned_work_session(db, session_id=session_id, tenant_id=tenant_id, user=user)
        if ws.status == "paused":
            ws.status = "active"
        revalidate_session_tasks(db, session=ws, user=user, now_utc=now)
        return serialize_work_session(ws, now_utc=now)

    ws = AdminAIWorkSession(
        session_id=f"ws_{uuid.uuid4().hex[:16]}",
        tenant_id=tenant_id,
        admin_user_id=user.id,
        title=title or f"Admin Operations Queue ({datetime.date.today().isoformat()})",
        status="active",
        timezone=tz_name,
        department_filter=department,
        priority_filter=priority,
        conversation_session_id=conversation_session_id,
        task_order=[],
        created_at=now,
        last_activity_at=now,
    )
    db.add(ws)
    db.flush()
    revalidate_session_tasks(db, session=ws, user=user, now_utc=now)
    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.work_session_created",
        entity_type="AdminAIWorkSession",
        entity_id=ws.session_id,
        new_value={"tasks": len(ws.tasks), "department": department, "priority": priority},
    )
    db.commit()
    return serialize_work_session(ws, now_utc=now)


def list_work_sessions(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    limit: int = 20,
) -> List[WorkSessionSummaryOut]:
    rows = (
        db.query(AdminAIWorkSession)
        .filter(
            AdminAIWorkSession.tenant_id == tenant_id,
            AdminAIWorkSession.admin_user_id == user.id,
        )
        .order_by(AdminAIWorkSession.last_activity_at.desc())
        .limit(limit)
        .all()
    )
    out: List[WorkSessionSummaryOut] = []
    for ws in rows:
        prog = _compute_progress(list(ws.tasks), ws.current_task_id)
        out.append(
            WorkSessionSummaryOut(
                session_id=ws.session_id,
                title=ws.title,
                status=ws.status,
                current_task_id=ws.current_task_id,
                progress=prog,
                created_at=ws.created_at.isoformat(),
                last_activity_at=ws.last_activity_at.isoformat(),
                completed_at=ws.completed_at.isoformat() if ws.completed_at else None,
            )
        )
    return out


def resume_work_session(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: User,
) -> WorkSessionOut:
    now = datetime.datetime.utcnow()
    ws = get_owned_work_session(db, session_id=session_id, tenant_id=tenant_id, user=user)
    ws.status = "active"
    revalidate_session_tasks(db, session=ws, user=user, now_utc=now)
    prog = _compute_progress(list(ws.tasks), ws.current_task_id)
    open_first = next((t for t in _sort_task_states(list(ws.tasks)) if t.task_id == ws.current_task_id), None)
    unfinished = prog.remaining_tasks
    summary = (
        f"Welcome back. Your session has {unfinished} unfinished task(s) "
        f"({prog.completed_tasks} completed, {prog.skipped_tasks} skipped, {prog.blocked_tasks} blocked)."
        + (f" Recommended next task: [{open_first.priority}] {open_first.title}." if open_first else " All queued tasks are finished.")
    )
    return serialize_work_session(ws, resumed_summary=summary, now_utc=now)


def pause_work_session(
    db: Session,
    *,
    session_id: str,
    tenant_id: int,
    user: User,
) -> WorkSessionOut:
    now = datetime.datetime.utcnow()
    ws = get_owned_work_session(db, session_id=session_id, tenant_id=tenant_id, user=user)
    ws.status = "paused"
    ws.last_activity_at = now
    db.commit()
    return serialize_work_session(ws, now_utc=now)


def _find_or_attach_task(
    db: Session,
    *,
    ws: AdminAIWorkSession,
    task_id: str,
    user: User,
) -> AdminAIWorkTaskState:
    revalidate_session_tasks(db, session=ws, user=user)
    state = next((t for t in ws.tasks if t.task_id == task_id), None)
    if state is None:
        raise HTTPException(status_code=404, detail=f"Task '{task_id}' not found in your authorized queue.")
    if not can_access_department(user, state.source_module):
        raise HTTPException(status_code=403, detail=f"Role '{user.role}' cannot access department '{state.source_module}'.")
    return state


def _resolve_active_session(
    db: Session,
    *,
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> AdminAIWorkSession:
    if work_session_id:
        return get_owned_work_session(db, session_id=work_session_id, tenant_id=tenant_id, user=user)
    latest = (
        db.query(AdminAIWorkSession)
        .filter(
            AdminAIWorkSession.tenant_id == tenant_id,
            AdminAIWorkSession.admin_user_id == user.id,
            AdminAIWorkSession.status.in_(["active", "paused"]),
        )
        .order_by(AdminAIWorkSession.last_activity_at.desc())
        .first()
    )
    if latest:
        if latest.status == "paused":
            latest.status = "active"
        return latest
    created = create_or_get_work_session(db, tenant_id=tenant_id, user=user)
    return get_owned_work_session(db, session_id=created.session_id, tenant_id=tenant_id, user=user)


def prioritize_task(
    db: Session,
    *,
    task_id: str,
    new_priority: PriorityLevel,
    reason: Optional[str],
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> TaskActionResponseOut:
    now = datetime.datetime.utcnow()
    ws = _resolve_active_session(db, work_session_id=work_session_id, tenant_id=tenant_id, user=user)
    state = _find_or_attach_task(db, ws=ws, task_id=task_id, user=user)
    old_prio = state.priority
    old_exp = _priority_explanation_for_state(state, now)
    updated_exp = apply_manual_priority_override(old_exp, new_priority=new_priority, reason=reason)
    state.priority = updated_exp.priority
    state.priority_score = updated_exp.score
    state.priority_overridden = True
    state.priority_reason = updated_exp.why_priority
    state.updated_at = now
    new_cur, _ = _select_current_and_next(list(ws.tasks))
    ws.current_task_id = new_cur
    ws.task_order = [t.task_id for t in _sort_task_states(list(ws.tasks))]
    ws.last_activity_at = now

    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.task_priority_overridden",
        entity_type=state.record_type,
        entity_id=task_id,
        old_value={"priority": old_prio},
        new_value={"priority": new_priority, "score": updated_exp.score},
        reason=reason or "Administrator manual priority override",
    )
    db.commit()
    return TaskActionResponseOut(
        task=_task_state_to_out(state, now),
        work_session=serialize_work_session(ws, now_utc=now),
        message=f"Updated {task_id} priority from {old_prio} to {new_priority}.",
    )


def skip_task(
    db: Session,
    *,
    task_id: str,
    reason: Optional[str],
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> TaskActionResponseOut:
    now = datetime.datetime.utcnow()
    ws = _resolve_active_session(db, work_session_id=work_session_id, tenant_id=tenant_id, user=user)
    state = _find_or_attach_task(db, ws=ws, task_id=task_id, user=user)
    if state.status == "completed":
        raise HTTPException(status_code=400, detail="Completed tasks cannot be skipped.")
    state.status = "skipped"
    state.updated_at = now
    new_cur, _ = _select_current_and_next(list(ws.tasks))
    ws.current_task_id = new_cur
    ws.last_activity_at = now
    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.task_skipped",
        entity_type=state.record_type,
        entity_id=task_id,
        reason=reason or "Skipped by administrator",
    )
    db.commit()
    return TaskActionResponseOut(
        task=_task_state_to_out(state, now),
        work_session=serialize_work_session(ws, now_utc=now),
        message=f"Skipped '{state.title}' for now and advanced queue.",
    )


def defer_task(
    db: Session,
    *,
    task_id: str,
    reason: str,
    defer_hours: int,
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> TaskActionResponseOut:
    now = datetime.datetime.utcnow()
    ws = _resolve_active_session(db, work_session_id=work_session_id, tenant_id=tenant_id, user=user)
    state = _find_or_attach_task(db, ws=ws, task_id=task_id, user=user)
    if state.status == "completed":
        raise HTTPException(status_code=400, detail="Completed tasks cannot be deferred.")
    state.status = "deferred"
    state.defer_reason = reason
    state.deferred_until = now + datetime.timedelta(hours=defer_hours)
    state.updated_at = now
    new_cur, _ = _select_current_and_next(list(ws.tasks))
    ws.current_task_id = new_cur
    ws.last_activity_at = now
    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.task_deferred",
        entity_type=state.record_type,
        entity_id=task_id,
        new_value={"defer_hours": defer_hours, "deferred_until": state.deferred_until.isoformat()},
        reason=reason,
    )
    db.commit()
    return TaskActionResponseOut(
        task=_task_state_to_out(state, now),
        work_session=serialize_work_session(ws, now_utc=now),
        message=f"Deferred '{state.title}' for {defer_hours}h ({reason}) and moved to next task.",
    )


def verify_task_completion(
    db: Session,
    *,
    task_id: str,
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
) -> TaskActionResponseOut:
    """Explicitly check live DB after a secure page handoff or external edit."""
    now = datetime.datetime.utcnow()
    ws = _resolve_active_session(db, work_session_id=work_session_id, tenant_id=tenant_id, user=user)
    state = _find_or_attach_task(db, ws=ws, task_id=task_id, user=user)
    verified = state.status == "completed"
    return TaskActionResponseOut(
        task=_task_state_to_out(state, now),
        work_session=serialize_work_session(ws, now_utc=now),
        verified=verified,
        message=(
            f"Verified: '{state.title}' is now completed in backend records."
            if verified
            else f"'{state.title}' is still pending in live records. Complete it on {state.record_url} and click Verify again."
        ),
    )


def _action_to_out(act: AdminAIPendingAction) -> ActionRecordOut:
    return ActionRecordOut(
        action_id=act.action_id,
        action_type=act.action_type,
        tool_name=act.tool_name,
        intent=act.intent,
        task_id=act.task_id,
        summary=act.summary,
        payload=act.payload_json or {},
        status=act.status,
        requires_confirmation=act.status == "pending",
        expires_at=act.expires_at.isoformat(),
        executed_at=act.executed_at.isoformat() if act.executed_at else None,
        result=act.result_json,
        error=act.error,
    )


def issue_pending_action(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    action_type: str,
    summary: str,
    payload: Dict[str, Any],
    tool_name: Optional[str] = None,
    intent: Optional[str] = None,
    work_session_id: Optional[int] = None,
    session_id: Optional[str] = None,
    task_id: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> AdminAIPendingAction:
    now = datetime.datetime.utcnow()
    if idempotency_key:
        existing = (
            db.query(AdminAIPendingAction)
            .filter(
                AdminAIPendingAction.tenant_id == tenant_id,
                AdminAIPendingAction.user_id == user.id,
                AdminAIPendingAction.idempotency_key == idempotency_key,
            )
            .first()
        )
        if existing is not None:
            return existing

    act = AdminAIPendingAction(
        action_id=f"act_{uuid.uuid4().hex[:16]}",
        tenant_id=tenant_id,
        user_id=user.id,
        work_session_id=work_session_id,
        session_id=session_id,
        task_id=task_id,
        action_type=action_type,
        tool_name=tool_name,
        intent=intent,
        summary=summary,
        payload_json=payload,
        payload_hash=compute_payload_hash(payload),
        idempotency_key=idempotency_key,
        status="pending",
        expires_at=now + datetime.timedelta(seconds=600),
        created_at=now,
    )
    db.add(act)
    db.commit()
    db.refresh(act)
    return act


def request_task_execution(
    db: Session,
    *,
    task_id: str,
    action_override: Optional[str],
    arguments: Dict[str, Any],
    work_session_id: Optional[str],
    tenant_id: int,
    user: User,
    idempotency_key: Optional[str] = None,
) -> TaskActionResponseOut:
    """Either issue a Secure Page Handoff OR prepare a confirm-gated in-chat action."""
    now = datetime.datetime.utcnow()
    ws = _resolve_active_session(db, work_session_id=work_session_id, tenant_id=tenant_id, user=user)
    state = _find_or_attach_task(db, ws=ws, task_id=task_id, user=user)

    if state.status == "completed":
        return TaskActionResponseOut(
            task=_task_state_to_out(state, now),
            work_session=serialize_work_session(ws, now_utc=now),
            verified=True,
            message=f"Task '{state.title}' is already completed.",
        )

    if state.requires_secure_handoff:
        state.status = "awaiting_handoff"
        state.updated_at = now
        ws.current_task_id = state.task_id
        ws.last_activity_at = now
        audit_service.record(
            db,
            actor=user,
            tenant_id=tenant_id,
            action="admin_ai.secure_handoff_initiated",
            entity_type=state.record_type,
            entity_id=task_id,
            new_value={"record_url": state.record_url},
        )
        db.commit()
        handoff = {
            "required": True,
            "task_id": state.task_id,
            "title": state.title,
            "record_url": state.record_url,
            "reason": state.recommended_action or "Requires secure protected Admin workspace verification.",
        }
        return TaskActionResponseOut(
            task=_task_state_to_out(state, now),
            work_session=serialize_work_session(ws, now_utc=now),
            secure_handoff=handoff,
            message=(
                f"'{state.title}' requires protected Admin page access ({state.record_url}). "
                "Open the secure page to complete review, then click Verify Completion."
            ),
        )

    tool_name = action_override or state.recommended_tool
    if not tool_name:
        handoff = {
            "required": True,
            "task_id": state.task_id,
            "title": state.title,
            "record_url": state.record_url,
            "reason": "This task uses the dedicated Admin Portal screen for completion.",
        }
        state.status = "awaiting_handoff"
        db.commit()
        return TaskActionResponseOut(
            task=_task_state_to_out(state, now),
            work_session=serialize_work_session(ws, now_utc=now),
            secure_handoff=handoff,
            message=f"Open {state.record_url} to review and complete '{state.title}', then click Verify Completion.",
        )

    payload: Dict[str, Any] = {
        "task_id": state.task_id,
        "source_module": state.source_module,
        "record_type": state.record_type,
        "record_id": state.record_id,
        **arguments,
    }
    if state.source_module == "pickup":
        summary = f"Auto-assign an eligible on-duty pickup executive to shipment {state.record_id}."
    elif state.source_module == "exceptions":
        note = str(arguments.get("resolution_note") or "Resolved via Admin AI Command Center after operational review")
        payload["resolution_note"] = note
        summary = f"Resolve exception #{state.record_id} with note: '{note}'."
    elif state.source_module == "crm":
        stage = str(arguments.get("new_stage") or "Qualified")
        payload["new_stage"] = stage
        summary = f"Advance CRM lead #{arguments.get('lead_id') or state.record_id} to stage '{stage}'."
    else:
        summary = f"Execute {tool_name} for {state.title}."

    state.status = "in_progress"
    ws.current_task_id = state.task_id
    ws.last_activity_at = now
    act = issue_pending_action(
        db,
        tenant_id=tenant_id,
        user=user,
        action_type="task_execute",
        tool_name=tool_name,
        intent=state.source_module,
        summary=summary,
        payload=payload,
        work_session_id=ws.id,
        session_id=ws.session_id,
        task_id=state.task_id,
        idempotency_key=idempotency_key,
    )
    return TaskActionResponseOut(
        task=_task_state_to_out(state, now),
        work_session=serialize_work_session(ws, now_utc=now),
        pending_action=_action_to_out(act),
        message=f"Confirmation required before executing: {summary}",
    )


def _execute_verified_task_payload(
    db: Session,
    *,
    act: AdminAIPendingAction,
    user: User,
    tenant_id: int,
    note: Optional[str],
) -> Tuple[bool, Dict[str, Any], Optional[str]]:
    """Run underlying real backend service/tool in caller's DB session & verify actual DB state change."""
    payload = dict(act.payload_json or {})
    tool = act.tool_name or ""

    if act.action_type == "task_execute":
        src = payload.get("source_module")
        rec_id = str(payload.get("record_id") or "")

        if src == "pickup" or tool == "trigger_pickup_auto_assignment":
            ship = resolve_shipment(db, rec_id, tenant_id=tenant_id)
            if not ship:
                return False, {}, f"Shipment '{rec_id}' not found for tenant."
            rider = auto_assign_pickup(db, ship, force=False)
            db.flush()
            db.refresh(ship)
            if ship.assigned_rider_id:
                return True, {
                    "verified": True,
                    "booking_number": ship.booking_number,
                    "assigned_rider_id": ship.assigned_rider_id,
                    "rider_name": rider.full_name if rider else None,
                    "status": ship.status,
                }, None
            return False, {"reason": ship.assignment_pending_reason}, (
                ship.assignment_pending_reason or "No eligible on-duty pickup executive was available."
            )

        if src == "exceptions" or tool == "resolve_exception":
            res_note = str(note or payload.get("resolution_note") or "Resolved via Admin AI Command Center")
            try:
                res = exception_service.resolve_exception(
                    db,
                    tenant_id=tenant_id,
                    exception_id=int(rec_id),
                    resolution_note=res_note,
                    actor=user,
                )
            except ExceptionServiceError as e:
                return False, {}, e.message
            exc_row = db.query(Exception_).filter(Exception_.id == int(rec_id)).first()
            if not exc_row or exc_row.status != "resolved":
                return False, {}, "Exception did not transition to resolved."
            rg = res.get("release_gate")
            rg_summary = (
                rg
                if isinstance(rg, dict)
                else (
                    {
                        "status": getattr(rg, "status", None),
                        "can_release": getattr(rg, "can_release", None),
                        "hold_reason": getattr(rg, "hold_reason", None),
                    }
                    if rg is not None
                    else None
                )
            )
            return True, {"verified": True, "exception_id": exc_row.id, "status": "resolved", "release_gate": rg_summary}, None

        if src == "crm" or tool == "move_pipeline_stage":
            from app.ai.tools.crm_tools import PIPELINE_STAGES, can_actor_modify_lead
            new_stage = str(payload.get("new_stage") or "Qualified")
            if new_stage not in PIPELINE_STAGES:
                return False, {}, f"Invalid pipeline stage '{new_stage}'."
            lead_id = payload.get("lead_id")
            if payload.get("record_type") == "crm_followup":
                fu = db.query(CRMFollowUp).filter(CRMFollowUp.id == int(rec_id), CRMFollowUp.tenant_id == tenant_id).first()
                if fu:
                    lead_id = lead_id or fu.lead_id
                    fu.status = "completed"
                    fu.completed_at = datetime.datetime.utcnow()
                    fu.outcome = note or "Completed via Admin AI Command Center"
            if lead_id is not None:
                lead = db.query(CRMLead).filter(CRMLead.id == int(lead_id), CRMLead.tenant_id == tenant_id).first()
                if not lead:
                    return False, {}, f"CRM lead #{lead_id} not found."
                ok, err = can_actor_modify_lead(user, lead)
                if not ok:
                    return False, {}, err
                prev = lead.pipeline_stage
                lead.pipeline_stage = new_stage
                lead.updated_at = datetime.datetime.utcnow()
                db.flush()
                return True, {"verified": True, "lead_id": lead.id, "previous_stage": prev, "new_stage": new_stage}, None
            db.flush()
            return True, {"verified": True, "followup_id": rec_id, "status": "completed"}, None

        if tool == "classify_ndr_and_recommend_action" or tool == "get_shipment_operations_summary" or src == "operations":
            from app.ai.tools.operations_tools import _NDR_RECOMMENDATION_RULES
            from app.services.release_service import evaluate_release_gate

            ship = resolve_shipment(db, rec_id, tenant_id=tenant_id)
            if not ship:
                return False, {}, f"Shipment '{rec_id}' not found for tenant."
            reports = (
                db.query(NonDeliveryReport)
                .filter(NonDeliveryReport.shipment_id == ship.id)
                .order_by(NonDeliveryReport.attempt_number.desc())
                .all()
            )
            gate = evaluate_release_gate(db, ship)
            if reports:
                latest = reports[0]
                recommended = (
                    "return_to_origin"
                    if latest.attempt_number >= 3
                    else _NDR_RECOMMENDATION_RULES.get(latest.reason, "contact_customer")
                )
                analysis = {
                    "found": True,
                    "has_ndr": True,
                    "attempt_count": len(reports),
                    "latest_reason": latest.reason,
                    "recommended_next_action": recommended,
                    "gate_status": getattr(gate, "status", None),
                }
            else:
                recommended = "contact_customer_and_verify_address" if ship.status == "ndr" else "review_delay_with_carrier"
                analysis = {
                    "found": True,
                    "has_ndr": False,
                    "shipment_status": ship.status,
                    "recommended_next_action": recommended,
                    "gate_status": getattr(gate, "status", None),
                }
            db.add(
                Notification(
                    user_id=user.id,
                    title=f"Ops Review Logged: {ship.booking_number}",
                    message=f"Recommended action for {ship.booking_number} ({ship.status}): {recommended}",
                    type="shipment",
                    reference_id=ship.booking_number,
                    link=f"/shipments/{ship.id}",
                )
            )
            db.flush()
            return True, {"verified": True, "booking_number": ship.booking_number, "ndr_analysis": analysis}, None

    # Generic direct tool execution (with forced server tenant & actor binding)
    if act.action_type == "tool_execute" and tool:
        if user.role not in ("superadmin", "admin"):
            return False, {}, "Direct tool execution requires Admin or Superadmin role."
        args = dict(payload)
        args["tenant_id"] = tenant_id
        tool_obj = tool_registry.get_tool(tool)
        if not tool_obj:
            return False, {}, f"Registered tool '{tool}' not found."
        props = (tool_obj.parameters or {}).get("properties", {})
        if "actor_user_id" in props:
            args["actor_user_id"] = user.id
        if inspect.iscoroutinefunction(tool_obj.func):
            res = asyncio.run(tool_obj.func(**args))
        else:
            res = tool_obj.func(**args)
        if isinstance(res, dict) and res.get("success") is False:
            return False, res, str(res.get("error") or "Tool execution reported failure.")
        return True, {"verified": True, "tool_output": res}, None

    return False, {}, f"Unsupported action '{act.action_type}' / tool '{tool}'."


def confirm_pending_action(
    db: Session,
    *,
    action_id: str,
    tenant_id: int,
    user: User,
    idempotency_key: Optional[str] = None,
    note: Optional[str] = None,
) -> TaskActionResponseOut:
    """Re-authorize, validate payload & single-use, execute, verify DB result, and advance queue."""
    now = datetime.datetime.utcnow()
    act = (
        db.query(AdminAIPendingAction)
        .filter(
            AdminAIPendingAction.action_id == action_id,
            AdminAIPendingAction.tenant_id == tenant_id,
            AdminAIPendingAction.user_id == user.id,
        )
        .first()
    )
    if act is None:
        raise HTTPException(status_code=404, detail="Pending action not found.")

    ws = (
        get_owned_work_session(
            db,
            session_id="",  # handled by id lookup below
            tenant_id=tenant_id,
            user=user,
        )
        if False
        else None
    )
    if act.work_session_id:
        ws = (
            db.query(AdminAIWorkSession)
            .filter(
                AdminAIWorkSession.id == act.work_session_id,
                AdminAIWorkSession.tenant_id == tenant_id,
                AdminAIWorkSession.admin_user_id == user.id,
            )
            .first()
        )
    if ws is None:
        ws = _resolve_active_session(db, work_session_id=None, tenant_id=tenant_id, user=user)

    # Idempotency guard: already executed -> do NOT re-execute
    if act.status == "executed":
        task_row = next((t for t in ws.tasks if t.task_id == act.task_id), None)
        return TaskActionResponseOut(
            task=_task_state_to_out(task_row, now) if task_row else None,
            work_session=serialize_work_session(ws, now_utc=now),
            pending_action=_action_to_out(act),
            verified=True,
            message="This action was already executed cleanly (duplicate execution prevented).",
        )

    if act.status != "pending":
        raise HTTPException(status_code=409, detail=f"Action cannot be confirmed in status '{act.status}'.")

    if now > act.expires_at:
        act.status = "expired"
        db.commit()
        raise HTTPException(status_code=410, detail="Pending confirmation expired — please re-initiate the action.")

    # Verify payload hash integrity
    if compute_payload_hash(act.payload_json or {}) != act.payload_hash:
        act.status = "failed"
        act.error = "Payload integrity check failed."
        db.commit()
        raise HTTPException(status_code=400, detail="Action payload integrity check failed.")

    # Re-authorize department permission before executing
    if act.intent and act.intent in ("exceptions", "pickup", "crm", "operations", "payments", "kyc", "business_kyc"):
        if not can_access_department(user, act.intent):
            raise HTTPException(status_code=403, detail=f"Your role '{user.role}' is not authorized for '{act.intent}'.")

    if idempotency_key and not act.idempotency_key:
        act.idempotency_key = idempotency_key

    ok, result_data, err_msg = _execute_verified_task_payload(db, act=act, user=user, tenant_id=tenant_id, note=note)

    task_row = next((t for t in ws.tasks if t.task_id == act.task_id), None)
    if ok:
        act.status = "executed"
        act.result_json = result_data
        act.executed_at = now
        if task_row is not None:
            task_row.status = "completed"
            task_row.verification_result = result_data
            task_row.last_error = None
            task_row.completed_at = now
            task_row.updated_at = now
            new_cur, _ = _select_current_and_next(list(ws.tasks))
            ws.current_task_id = new_cur
            prog = _compute_progress(list(ws.tasks), ws.current_task_id)
            if prog.total_tasks > 0 and prog.remaining_tasks == 0:
                ws.status = "completed"
                ws.completed_at = now
                ws.completion_summary = prog.model_dump()
        ws.last_activity_at = now
        audit_service.record(
            db,
            actor=user,
            tenant_id=tenant_id,
            action="admin_ai.action_executed",
            entity_type=task_row.record_type if task_row else (act.tool_name or "AdminAIAction"),
            entity_id=act.task_id or act.action_id,
            new_value=result_data,
            reason=note or act.summary,
        )
        db.commit()
        next_t = next((t for t in _sort_task_states(list(ws.tasks)) if t.task_id == ws.current_task_id), None)
        msg = f"Completed & verified: {act.summary}."
        if isinstance(result_data.get("ndr_analysis"), dict):
            rec = result_data["ndr_analysis"].get("recommended_next_action")
            if rec:
                msg += f" Recommended next action: `{rec}` (operational review logged)."
        elif result_data.get("rider_name"):
            msg += f" Assigned pickup executive: {result_data['rider_name']}."
        if next_t:
            msg += f" Moving next to [{next_t.priority}] {next_t.title}."
        return TaskActionResponseOut(
            task=_task_state_to_out(task_row, now) if task_row else None,
            work_session=serialize_work_session(ws, now_utc=now),
            pending_action=_action_to_out(act),
            verified=True,
            message=msg,
        )

    act.status = "failed"
    act.error = err_msg or "Execution failed."
    if task_row is not None:
        task_row.last_error = act.error
        task_row.status = "blocked" if "No eligible" in act.error or "No " in act.error else "pending"
        task_row.block_reason = act.error if task_row.status == "blocked" else None
        task_row.updated_at = now
    ws.last_activity_at = now
    audit_service.record(
        db,
        actor=user,
        tenant_id=tenant_id,
        action="admin_ai.action_failed",
        entity_type=task_row.record_type if task_row else "AdminAIAction",
        entity_id=act.task_id or act.action_id,
        new_value={"error": act.error},
    )
    db.commit()
    return TaskActionResponseOut(
        task=_task_state_to_out(task_row, now) if task_row else None,
        work_session=serialize_work_session(ws, now_utc=now),
        pending_action=_action_to_out(act),
        verified=False,
        message=f"Could not complete action: {act.error}. Work session context preserved.",
    )


def cancel_pending_action(
    db: Session,
    *,
    action_id: str,
    tenant_id: int,
    user: User,
) -> ActionRecordOut:
    act = (
        db.query(AdminAIPendingAction)
        .filter(
            AdminAIPendingAction.action_id == action_id,
            AdminAIPendingAction.tenant_id == tenant_id,
            AdminAIPendingAction.user_id == user.id,
        )
        .first()
    )
    if act is None:
        raise HTTPException(status_code=404, detail="Pending action not found.")
    if act.status == "pending":
        act.status = "cancelled"
        db.commit()
    return _action_to_out(act)
