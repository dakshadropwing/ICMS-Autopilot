import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.deps import get_db, get_current_superadmin_claims
from app.core.rbac import require_permission
from app.models.announcement import SystemAnnouncement
from app.models.audit_log import AuditLog
from app.schemas.announcement import AnnouncementCreate, AnnouncementPatch, AnnouncementOut
from app.services import monolith_client

router = APIRouter(prefix="/superadmin/announcements", tags=["Announcements (Superadmin)"])


def _log_audit(db: Session, claims: dict, action: str, entity_id: int, old_val: Optional[str] = None, new_val: Optional[str] = None):
    actor_id = claims.get("user_id") or claims.get("sub")
    actor_email = claims.get("email")
    db.add(AuditLog(
        actor_id=int(actor_id) if actor_id and str(actor_id).isdigit() else None,
        actor_email=actor_email,
        actor_role="superadmin",
        action=action,
        entity_type="system_announcement",
        entity_id=str(entity_id),
        old_value=old_val,
        new_value=new_val,
        created_at=datetime.datetime.utcnow(),
    ))


@router.get("", response_model=List[AnnouncementOut])
def list_announcements(
    active_only: bool = Query(False),
    severity: Optional[str] = Query(None),
    tenant_id: Optional[int] = Query(None),
    claims: dict = Depends(require_permission("tenants.view")),
    db: Session = Depends(get_db),
):
    """List all system announcements and emergency broadcasts."""
    q = db.query(SystemAnnouncement)
    if active_only:
        now = datetime.datetime.utcnow()
        q = q.filter(
            SystemAnnouncement.is_active.is_(True),
            SystemAnnouncement.starts_at <= now,
        )
    if severity:
        q = q.filter(SystemAnnouncement.severity == severity)
    if tenant_id is not None:
        q = q.filter(SystemAnnouncement.target_tenant_id == tenant_id)

    return q.order_by(desc(SystemAnnouncement.created_at)).limit(100).all()


@router.post("", response_model=AnnouncementOut, status_code=status.HTTP_201_CREATED)
def create_announcement(
    data: AnnouncementCreate,
    claims: dict = Depends(require_permission("tenants.update")),
    db: Session = Depends(get_db),
):
    """Create a new platform announcement and broadcast to the monolith."""
    actor_email = claims.get("email") or "superadmin"
    now = datetime.datetime.utcnow()

    ann = SystemAnnouncement(
        title=data.title,
        message=data.message,
        severity=data.severity,
        target_tenant_id=data.target_tenant_id,
        target_role=data.target_role,
        is_active=data.is_active,
        is_dismissible=data.is_dismissible,
        link_url=data.link_url,
        link_label=data.link_label,
        starts_at=data.starts_at or now,
        expires_at=data.expires_at,
        created_by=actor_email,
        created_at=now,
        updated_at=now,
    )
    db.add(ann)
    db.commit()
    db.refresh(ann)

    _log_audit(db, claims, "announcement_created", ann.id, new_val=ann.title)
    db.commit()

    # Sync to monolith
    try:
        monolith_client.sync_announcement({
            "id": ann.id,
            "title": ann.title,
            "message": ann.message,
            "severity": ann.severity,
            "target_tenant_id": ann.target_tenant_id,
            "target_role": ann.target_role,
            "is_active": ann.is_active,
            "is_dismissible": ann.is_dismissible,
            "link_url": ann.link_url,
            "link_label": ann.link_label,
            "starts_at": ann.starts_at.isoformat() if ann.starts_at else None,
            "expires_at": ann.expires_at.isoformat() if ann.expires_at else None,
            "created_by": ann.created_by,
        })
    except Exception:
        pass

    return ann


@router.patch("/{announcement_id}", response_model=AnnouncementOut)
def update_announcement(
    announcement_id: int,
    data: AnnouncementPatch,
    claims: dict = Depends(require_permission("tenants.update")),
    db: Session = Depends(get_db),
):
    """Update or toggle an existing system announcement."""
    ann = db.query(SystemAnnouncement).filter(SystemAnnouncement.id == announcement_id).first()
    if not ann:
        raise HTTPException(status_code=404, detail="Announcement not found")

    patch_dict = data.model_dump(exclude_unset=True)
    for field, val in patch_dict.items():
        setattr(ann, field, val)

    ann.updated_at = datetime.datetime.utcnow()
    _log_audit(db, claims, "announcement_updated", ann.id, new_val=str(patch_dict))
    db.commit()
    db.refresh(ann)

    # Sync to monolith
    try:
        monolith_client.sync_announcement({
            "id": ann.id,
            "title": ann.title,
            "message": ann.message,
            "severity": ann.severity,
            "target_tenant_id": ann.target_tenant_id,
            "target_role": ann.target_role,
            "is_active": ann.is_active,
            "is_dismissible": ann.is_dismissible,
            "link_url": ann.link_url,
            "link_label": ann.link_label,
            "starts_at": ann.starts_at.isoformat() if ann.starts_at else None,
            "expires_at": ann.expires_at.isoformat() if ann.expires_at else None,
            "created_by": ann.created_by,
        })
    except Exception:
        pass

    return ann


@router.delete("/{announcement_id}", status_code=status.HTTP_200_OK)
def delete_announcement(
    announcement_id: int,
    claims: dict = Depends(require_permission("tenants.update")),
    db: Session = Depends(get_db),
):
    """Permanently delete a system announcement."""
    ann = db.query(SystemAnnouncement).filter(SystemAnnouncement.id == announcement_id).first()
    if not ann:
        raise HTTPException(status_code=404, detail="Announcement not found")

    title = ann.title
    db.delete(ann)
    _log_audit(db, claims, "announcement_deleted", announcement_id, old_val=title)
    db.commit()

    try:
        monolith_client.delete_announcement_sync(announcement_id)
    except Exception:
        pass

    return {"success": True, "id": announcement_id, "message": "Announcement deleted"}
