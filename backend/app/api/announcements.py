import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, Header, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, desc

from app.core.deps import get_db, get_current_user_optional
from app.models.announcement import SystemAnnouncement
from app.models.user import User

router = APIRouter(prefix="/announcements", tags=["Announcements"])


class AnnouncementOut(BaseModel):
    id: int
    title: str
    message: str
    severity: str
    target_tenant_id: Optional[int] = None
    target_role: Optional[str] = None
    is_active: bool
    is_dismissible: bool
    link_url: Optional[str] = None
    link_label: Optional[str] = None
    starts_at: datetime.datetime
    expires_at: Optional[datetime.datetime] = None
    created_at: datetime.datetime

    class Config:
        from_attributes = True


@router.get("/active", response_model=List[AnnouncementOut])
def get_active_announcements(
    db: Session = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
    tenant_id: Optional[int] = Query(None),
    role: Optional[str] = Query(None),
    x_tenant_id: Optional[str] = Header(None, alias="X-Tenant-ID"),
):
    """Retrieve platform-wide and tenant-specific active announcements.

    Displayed in customer and tenant-admin portals as an announcement / alert bar.
    """
    now = datetime.datetime.utcnow()

    # Determine tenant ID if available
    tid = tenant_id
    if tid is None and user and user.tenant_id:
        tid = user.tenant_id
    elif tid is None and x_tenant_id and str(x_tenant_id).isdigit():
        tid = int(x_tenant_id)

    # Determine role if authenticated
    resolved_role = role or (user.role if user else None)

    # Base query: active within validity window
    query = db.query(SystemAnnouncement).filter(
        SystemAnnouncement.is_active.is_(True),
        SystemAnnouncement.starts_at <= now,
        or_(
            SystemAnnouncement.expires_at.is_(None),
            SystemAnnouncement.expires_at >= now,
        ),
    )

    # Tenant target filter: broadcast (None) OR matches this tenant
    if tid is not None:
        query = query.filter(
            or_(
                SystemAnnouncement.target_tenant_id.is_(None),
                SystemAnnouncement.target_tenant_id == tid,
            )
        )
    else:
        query = query.filter(SystemAnnouncement.target_tenant_id.is_(None))

    # Role target filter: all roles (None) OR matches current role
    if resolved_role is not None:
        query = query.filter(
            or_(
                SystemAnnouncement.target_role.is_(None),
                SystemAnnouncement.target_role == resolved_role,
            )
        )
    else:
        query = query.filter(SystemAnnouncement.target_role.is_(None))

    # Order critical & maintenance first, then newest
    results = query.order_by(desc(SystemAnnouncement.created_at)).all()
    severity_order = {"critical": 0, "maintenance": 1, "warning": 2, "info": 3}
    return sorted(results, key=lambda a: severity_order.get(a.severity, 4))
