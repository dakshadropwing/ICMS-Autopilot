"""
Rider Application & Onboarding Router (BE2).
"""
import datetime
import secrets
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, get_current_user_optional, require_role, resolve_tenant_from_request
from app.models.user import User
from app.models.rider_application import RiderApplication
from app.services import audit_service

router = APIRouter(prefix="/riders", tags=["riders"])


class RiderApplicationSubmit(BaseModel):
    full_name: str
    email: EmailStr
    phone: str
    city: Optional[str] = None
    hub_id: Optional[int] = None
    vehicle_type: Optional[str] = "motorcycle"
    vehicle_number: Optional[str] = None
    licence_number: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None


class RiderApplicationReview(BaseModel):
    rejection_reason: Optional[str] = None


@router.post("/applications", status_code=201)
def submit_rider_application(
    request: Request,
    req: RiderApplicationSubmit,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Submit a new rider hiring application."""
    user_id = current_user.id if current_user else None
    tenant_id = current_user.tenant_id if current_user else resolve_tenant_from_request(request, db)
    if tenant_id is None:
        from app.services.auth_service import ensure_default_tenant
        tenant_id = ensure_default_tenant(db)
    
    # If unauthenticated, check if user exists by email or create
    if not user_id:
        existing_user = db.query(User).filter(
            User.tenant_id == tenant_id, User.email == req.email.lower().strip()
        ).first()
        if existing_user:
            user_id = existing_user.id
        else:
            # Create applicant user record
            from app.core.security import get_password_hash
            # hub_id is deliberately NOT set here: this is a public,
            # unauthenticated endpoint, so there's no tenant context yet to
            # validate a client-supplied hub_id against. It's recorded on the
            # RiderApplication row below for the reviewing admin to see, and
            # only takes effect on the User row once approve_rider_application
            # validates it belongs to the reviewer's own tenant.
            new_user = User(
                email=req.email.lower(),
                hashed_password=get_password_hash(secrets.token_urlsafe(16)),
                full_name=req.full_name,
                phone=req.phone,
                role="customer",
                tenant_id=tenant_id,
                vehicle_type=req.vehicle_type,
                vehicle_number=req.vehicle_number,
                licence_number=req.licence_number,
                emergency_contact_name=req.emergency_contact_name,
                emergency_contact_phone=req.emergency_contact_phone,
            )
            db.add(new_user)
            db.commit()
            db.refresh(new_user)
            user_id = new_user.id

    app = RiderApplication(
        user_id=user_id,
        full_name=req.full_name,
        email=req.email.lower(),
        phone=req.phone,
        city=req.city,
        hub_id=req.hub_id,
        vehicle_type=req.vehicle_type,
        vehicle_number=req.vehicle_number,
        licence_number=req.licence_number,
        emergency_contact_name=req.emergency_contact_name,
        emergency_contact_phone=req.emergency_contact_phone,
        status="pending",
    )
    db.add(app)
    db.commit()
    db.refresh(app)
    return {"message": "Rider application submitted successfully", "application_id": app.id, "status": app.status}


@router.get("/applications")
def list_rider_applications(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
):
    """Staff endpoint to list rider applications."""
    query = db.query(RiderApplication)
    if status_filter:
        query = query.filter(RiderApplication.status == status_filter)
    apps = query.order_by(RiderApplication.id.desc()).all()
    return apps


@router.post("/applications/{app_id}/approve")
def approve_rider_application(
    app_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
):
    """Approve a rider application: auto-promotes applicant to pickup_executive."""
    app = db.query(RiderApplication).filter(RiderApplication.id == app_id).first()
    if not app:
        raise HTTPException(404, "Application not found")
    if app.status == "approved":
        return {"message": "Application is already approved", "user_id": app.user_id}

    app.status = "approved"
    app.reviewed_by_id = current_user.id
    app.reviewed_at = datetime.datetime.utcnow()

    user = db.query(User).filter(User.id == app.user_id).first()
    if user:
        user.role = "pickup_executive"
        # The approving admin's tenant becomes authoritative for the new
        # staff account — the applicant had none (public form, no tenant
        # context). app.hub_id is likewise client-supplied at submission
        # time and unvalidated, so only honor it if it actually belongs to
        # this admin's tenant; otherwise drop it rather than risk scoping
        # a new pickup_executive to a hub in a different tenant.
        user.tenant_id = current_user.tenant_id
        candidate_hub_id = app.hub_id or user.hub_id
        if candidate_hub_id:
            from app.models.hub import Hub
            valid_hub = db.query(Hub).filter(
                Hub.id == candidate_hub_id, Hub.tenant_id == current_user.tenant_id
            ).first()
            user.hub_id = valid_hub.id if valid_hub else None
        user.vehicle_type = app.vehicle_type or user.vehicle_type
        user.vehicle_number = app.vehicle_number or user.vehicle_number
        user.licence_number = app.licence_number or user.licence_number
        user.emergency_contact_name = app.emergency_contact_name or user.emergency_contact_name
        user.emergency_contact_phone = app.emergency_contact_phone or user.emergency_contact_phone

    db.commit()
    audit_service.record(db, action="rider_application.approve", actor=current_user, entity_type="rider_application", entity_id=app.id)
    return {"message": "Rider application approved and account promoted to pickup_executive", "user_id": app.user_id}


@router.post("/applications/{app_id}/reject")
def reject_rider_application(
    app_id: int,
    req: RiderApplicationReview,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("superadmin", "admin", "operations")),
):
    """Reject a rider application."""
    app = db.query(RiderApplication).filter(RiderApplication.id == app_id).first()
    if not app:
        raise HTTPException(404, "Application not found")
    
    app.status = "rejected"
    app.rejection_reason = req.rejection_reason
    app.reviewed_by_id = current_user.id
    app.reviewed_at = datetime.datetime.utcnow()

    db.commit()
    audit_service.record(db, action="rider_application.reject", actor=current_user, entity_type="rider_application", entity_id=app.id)
    return {"message": "Rider application rejected"}
