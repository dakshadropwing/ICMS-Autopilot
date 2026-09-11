"""
In-app notifications feed API endpoints.

GET   /api/notifications           — list current user's notifications + unread count
PATCH /api/notifications/{id}/read — mark single notification as read
POST  /api/notifications/read-all  — mark all notifications as read
"""
import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user
from app.api.internal import require_internal_secret
from app.models.notification import Notification
from app.models.user import User

router = APIRouter(prefix="/notifications", tags=["notifications"])


class NotificationOut(BaseModel):
    id: int
    user_id: int
    title: str
    message: str
    type: str
    reference_id: Optional[str] = None
    is_read: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class NotificationFeedResponse(BaseModel):
    unread_count: int
    total_count: int
    notifications: List[NotificationOut]


@router.get("", response_model=NotificationFeedResponse)
def list_notifications(
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return user's recent notifications and unread badge count."""
    total_count = db.query(Notification).filter(Notification.user_id == current_user.id).count()
    unread_count = db.query(Notification).filter(
        Notification.user_id == current_user.id,
        Notification.is_read == False
    ).count()

    notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(limit)
        .all()
    )

    return NotificationFeedResponse(
        unread_count=unread_count,
        total_count=total_count,
        notifications=notifications,
    )


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mark a specific notification as read."""
    notif = db.query(Notification).filter(
        Notification.id == notification_id,
        Notification.user_id == current_user.id
    ).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")

    notif.is_read = True
    db.commit()
    db.refresh(notif)
    return notif


@router.post("/read-all")
def mark_all_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mark all notifications for current user as read."""
    updated = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read == False)
        .update({"is_read": True})
    )
    db.commit()
    return {"message": "All notifications marked as read", "count": updated}


class AIReminderPayload(BaseModel):
    tenant_id: int
    channel: str = "all"  # email, whatsapp, in_app, all
    custom_message: Optional[str] = None
    offer_discount_pct: Optional[float] = 0.0


@router.post("/ai-reminder", dependencies=[Depends(require_internal_secret)])
def dispatch_ai_reminder(
    payload: AIReminderPayload,
    db: Session = Depends(get_db),
):
    """Internal AI Reminder endpoint for AI agents and automated notification cron
    jobs — gated by the shared internal-service secret (X-Internal-Secret), like
    the /internal/* seam. It reads a tenant's billing info by id, so it must NOT
    be callable by anonymous/cross-tenant clients.

    Tenant subscription data now lives in the separate superadmin-backend
    service; this only reads the synced local mirror (kept fresh by
    POST /internal/tenant-sync) for the tenant's name/email/expiry and stamps
    `reminder_sent_at` on it. That field is informational only (not used for
    any gating decision), so writing it to the mirror rather than round-
    tripping to superadmin-backend is an acceptable trade-off here.
    """
    from app.models.tenant import Tenant
    from app.models.audit_log import AuditLog
    import json as _json

    tenant = db.query(Tenant).filter(Tenant.id == payload.tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    now = datetime.datetime.utcnow()
    days_rem = (tenant.subscription_ends_at - now).days if tenant.subscription_ends_at else 0
    message = payload.custom_message or (
        f"Dear {tenant.company_name} Team,\n"
        f"Your UniEx platform subscription is scheduled to expire in {days_rem} days"
        f"{' on ' + tenant.subscription_ends_at.strftime('%d %b %Y') if tenant.subscription_ends_at else ''}. "
        f"To ensure uninterrupted international courier operations and live tracking, please renew your subscription."
    )
    tenant.reminder_sent_at = now
    db.add(AuditLog(
        actor_email="ai.assistant@uniex.in", actor_role="ai_agent",
        tenant_id=tenant.id, action="SUBSCRIPTION_RENEWAL_REMINDER_SENT",
        entity_type="tenant", entity_id=str(tenant.id),
        new_value=_json.dumps({"channel": payload.channel, "message": message}),
    ))
    db.commit()
    return {
        "success": True, "tenant_id": tenant.id, "tenant_name": tenant.company_name,
        "channel": payload.channel, "message": message, "sent_at": now,
    }
