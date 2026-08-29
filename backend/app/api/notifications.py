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


@router.post("/ai-reminder")
def dispatch_ai_reminder(
    payload: AIReminderPayload,
    db: Session = Depends(get_db),
):
    """Open AI Reminder Endpoint for AI agents and automated notification cron jobs."""
    from app.services import superadmin_service
    from app.schemas.superadmin import AIReminderRequest
    req = AIReminderRequest(
        tenant_id=payload.tenant_id,
        channel=payload.channel,
        custom_message=payload.custom_message,
        offer_discount_pct=payload.offer_discount_pct,
    )
    return superadmin_service.send_ai_tenant_reminder(req=req, admin_user=None, db=db)
