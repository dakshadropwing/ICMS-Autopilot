"""Service-to-service routes for the separate superadmin-backend service.

superadmin-backend owns tenant/plan/billing CRUD (its own database, its own
`/api/superadmin/*` API for the super-admin frontend) but has no direct
access to this monolith's `users`/`kyc_documents` tables — those stay here,
close to shipments/tracking/payments. These routes are the narrow, explicit
seam superadmin-backend calls through for the handful of operations that
genuinely need both sides (inviting a tenant's staff, reviewing KYC,
impersonating a tenant admin, keeping this DB's `tenants`/`plans` mirror rows
in sync for the foreign keys shipments/users/etc. still hold against them).

Every route here is gated by `require_internal_secret` — a shared secret in
both services' env, never a user JWT. Nothing here is reachable from a
browser; it is not mounted behind CORS-relevant paths and carries no
`response_model` meant for public API docs. Do not add a route here that a
frontend should call directly — that belongs in a public router instead.
"""
import datetime
import hmac
import json
import secrets as _secrets
from typing import Optional, List

from fastapi import APIRouter, Depends, HTTPException, Header, status
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.config import settings
from app.core.security import get_password_hash, create_access_token
from app.core.impersonation import create_exchange_code
from app.models.user import User
from app.models.tenant import Tenant, Plan, TenantSubscription
from app.models.audit_log import AuditLog

router = APIRouter(prefix="/internal", tags=["internal (service-to-service only)"])


def require_internal_secret(x_internal_secret: Optional[str] = Header(default=None)) -> None:
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, settings.INTERNAL_SERVICE_SECRET):
        # Same 404 either way as an unmounted route would give — a bad secret
        # should not confirm to a prober that this path even exists.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")


def _log_audit(db: Session, action: str, actor: Optional[User], tenant_id: Optional[int] = None,
               entity_type: Optional[str] = None, entity_id: Optional[str] = None,
               old_val: Optional[str] = None, new_val: Optional[str] = None) -> None:
    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_id=actor.id if actor else None,
        actor_email=actor.email if actor else None,
        actor_role=actor.role if actor else "superadmin",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        old_value=old_val,
        new_value=new_val,
    ))


def _load_actor(db: Session, actor_user_id: Optional[int]) -> Optional[User]:
    """The calling superadmin's identity, passed by superadmin-backend from its
    JWT claims (it has no local User row to load — accounts still live here)."""
    if actor_user_id is None:
        return None
    return db.query(User).filter(User.id == actor_user_id).first()


# ── Tenant mirror sync ───────────────────────────────────────────────────────
# superadmin-backend is the source of truth for tenant/plan data; this upserts
# into this DB's own (pre-existing) `tenants`/`plans`/`tenant_subscriptions`
# tables so the foreign keys users/shipments/coupons/media/... already hold
# against `tenants.id` keep resolving, and `get_current_tenant`
# (app/core/tenant.py) keeps reading a local row on every request instead of
# calling out to another service on the hot path.

class TenantSyncIn(BaseModel):
    tenant_id: int
    company_name: str
    slug: str
    email: Optional[str] = None
    status: str
    is_active: bool = True
    subscription_ends_at: Optional[datetime.datetime] = None
    grace_period_days: int = 3
    plan_id: Optional[int] = None
    plan_name: Optional[str] = None
    plan_code: Optional[str] = None
    plan_price_monthly: Optional[float] = None


@router.post("/tenant-sync", dependencies=[Depends(require_internal_secret)])
def sync_tenant(body: TenantSyncIn, db: Session = Depends(get_db)):
    tenant = db.query(Tenant).filter(Tenant.id == body.tenant_id).first()
    if tenant is None:
        tenant = Tenant(id=body.tenant_id, company_name=body.company_name, slug=body.slug)
        db.add(tenant)
    tenant.company_name = body.company_name
    tenant.slug = body.slug
    tenant.email = body.email
    tenant.status = body.status
    tenant.is_active = body.is_active
    tenant.subscription_ends_at = body.subscription_ends_at
    tenant.grace_period_days = body.grace_period_days
    tenant.plan_id = body.plan_id

    if body.plan_id is not None:
        plan = db.query(Plan).filter(Plan.id == body.plan_id).first()
        if plan is None and body.plan_name:
            code = body.plan_code or body.plan_name.lower().replace(" ", "-")
            plan = Plan(id=body.plan_id, name=body.plan_name, code=code,
                        price_monthly=body.plan_price_monthly or 0)
            db.add(plan)
        elif plan is not None and body.plan_name:
            plan.name = body.plan_name
            if body.plan_code:
                plan.code = body.plan_code
            if body.plan_price_monthly is not None:
                plan.price_monthly = body.plan_price_monthly

    db.commit()
    return {"ok": True}


@router.delete("/tenants/{tenant_id}", dependencies=[Depends(require_internal_secret)])
def internal_delete_tenant(tenant_id: int, db: Session = Depends(get_db)):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant:
        from app.models.impersonation import ImpersonationCode
        db.query(ImpersonationCode).filter(ImpersonationCode.tenant_id == tenant_id).delete(synchronize_session=False)

        users = db.query(User).filter(User.tenant_id == tenant_id).all()
        user_ids = [u.id for u in users]
        if user_ids:
            try:
                from app.models.refresh_token import RefreshToken
                db.query(RefreshToken).filter(RefreshToken.user_id.in_(user_ids)).delete(synchronize_session=False)
            except Exception:
                pass
            try:
                from app.models.mfa_backup_code import MFABackupCode
                db.query(MFABackupCode).filter(MFABackupCode.user_id.in_(user_ids)).delete(synchronize_session=False)
            except Exception:
                pass
            try:
                from app.models.kyc import KYCDocument
                db.query(KYCDocument).filter(KYCDocument.user_id.in_(user_ids)).delete(synchronize_session=False)
            except Exception:
                pass

        try:
            db.query(AuditLog).filter(AuditLog.tenant_id == tenant_id).update({AuditLog.tenant_id: None}, synchronize_session=False)
            if user_ids:
                db.query(AuditLog).filter(AuditLog.actor_id.in_(user_ids)).update({AuditLog.actor_id: None}, synchronize_session=False)
        except Exception:
            pass

        try:
            from app.models.support import SupportTicket
            db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id).delete(synchronize_session=False)
        except Exception:
            pass
        try:
            from app.models.live_support import PlatformSupportConversation
            db.query(PlatformSupportConversation).filter(PlatformSupportConversation.tenant_id == tenant_id).delete(synchronize_session=False)
        except Exception:
            pass
        try:
            from app.models.shipment import Shipment
            db.query(Shipment).filter(Shipment.tenant_id == tenant_id).delete(synchronize_session=False)
        except Exception:
            pass

        db.query(User).filter(User.tenant_id == tenant_id).delete(synchronize_session=False)
        db.delete(tenant)
        db.commit()
    return {"ok": True, "tenant_id": tenant_id}


# ── Impersonation ────────────────────────────────────────────────────────────
# Only this monolith can mint an impersonated JWT — it owns the tenant admin's
# User row. superadmin-backend calls this after confirming the tenant exists
# in its own DB; this endpoint finds an admin user for the tenant, mints the
# token, and stores the single-use exchange code exactly as the old
# `/api/superadmin/impersonate/{id}` route used to.

class ImpersonateIn(BaseModel):
    tenant_id: int
    tenant_name: str
    superadmin_email: Optional[str] = None


@router.post("/impersonate", dependencies=[Depends(require_internal_secret)])
def internal_impersonate(body: ImpersonateIn, db: Session = Depends(get_db)):
    tenant_user = db.query(User).filter(
        User.tenant_id == body.tenant_id, User.role == "admin",
    ).first()
    if not tenant_user:
        tenant_user = db.query(User).filter(User.tenant_id == body.tenant_id).first()
    if not tenant_user:
        raise HTTPException(status_code=400, detail="No users exist in this tenant to impersonate")

    admin_email = body.superadmin_email or "superadmin@uniex.in"

    access_token = create_access_token(data={
        "sub": str(tenant_user.id),
        "email": tenant_user.email,
        "role": tenant_user.role,
        "tenant_id": body.tenant_id,
        "impersonated_by": admin_email,
    })
    session = create_exchange_code(
        db=db, access_token=access_token, tenant_id=body.tenant_id,
        tenant_name=body.tenant_name, superadmin_email=admin_email,
    )
    _log_audit(db, action="impersonation_started", actor=None, tenant_id=body.tenant_id,
               entity_type="tenant", entity_id=body.tenant_id,
               new_val=json.dumps({"by": admin_email, "audit_ref": session.audit_ref}))
    db.commit()
    return {"exchange_code": session.code, "expires_in": 300}


# ── Tenant staff (a tenant's own admin/pickup/customer users) ───────────────

class TenantUserInviteIn(BaseModel):
    email: EmailStr
    full_name: str
    phone: Optional[str] = None
    role: str
    password: Optional[str] = None
    actor_user_id: Optional[int] = None


class TenantUserUpdateIn(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    actor_user_id: Optional[int] = None


@router.get("/tenants/{tenant_id}/users", dependencies=[Depends(require_internal_secret)])
def internal_list_tenant_users(tenant_id: int, db: Session = Depends(get_db)):
    users = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.role != "superadmin")
        .order_by(User.created_at.desc())
        .all()
    )
    return [
        {"id": u.id, "email": u.email, "full_name": u.full_name, "phone": u.phone,
         "role": u.role, "is_active": u.is_active, "created_at": u.created_at}
        for u in users
    ]


@router.post("/tenants/{tenant_id}/users", dependencies=[Depends(require_internal_secret)])
def internal_invite_tenant_user(tenant_id: int, body: TenantUserInviteIn, db: Session = Depends(get_db)):
    allowed_roles = {"admin", "pickup_executive", "customer"}
    if body.role not in allowed_roles:
        raise HTTPException(status_code=422, detail=f"Role must be one of: {allowed_roles}")
    # B6: email is unique per tenant — check within the target tenant only.
    if db.query(User).filter(User.email == body.email, User.tenant_id == tenant_id).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")

    raw_password = body.password or _secrets.token_urlsafe(12)
    new_user = User(
        tenant_id=tenant_id, email=body.email, full_name=body.full_name, phone=body.phone,
        role=body.role, hashed_password=get_password_hash(raw_password),
        is_active=True, is_verified=True,
    )
    db.add(new_user)
    db.flush()
    _log_audit(db, action="tenant_user_invited", actor=_load_actor(db, body.actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=new_user.id,
               new_val=json.dumps({"email": body.email, "role": body.role}))
    db.commit()
    db.refresh(new_user)
    return {
        "success": True, "user_id": new_user.id, "email": new_user.email, "role": new_user.role,
        "temp_password": raw_password if not body.password else None,
    }


@router.patch("/tenants/{tenant_id}/users/{user_id}", dependencies=[Depends(require_internal_secret)])
def internal_update_tenant_user(tenant_id: int, user_id: int, body: TenantUserUpdateIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found in this tenant")
    if user.role == "superadmin":
        raise HTTPException(status_code=403, detail="Cannot modify a super admin account through this endpoint")

    if body.is_active is False and user.role == "admin":
        active_admins = db.query(User).filter(
            User.tenant_id == tenant_id, User.role == "admin", User.is_active == True
        ).count()
        if active_admins <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active administrator of this tenant")

    old_snapshot = json.dumps({"role": user.role, "is_active": user.is_active})
    if body.role is not None:
        user.role = body.role
    if body.is_active is not None:
        user.is_active = body.is_active
    if body.full_name is not None:
        user.full_name = body.full_name
    if body.phone is not None:
        user.phone = body.phone

    _log_audit(db, action="tenant_user_updated", actor=_load_actor(db, body.actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=user.id,
               old_val=old_snapshot, new_val=json.dumps({"role": user.role, "is_active": user.is_active}))
    db.commit()
    return {"success": True, "user_id": user.id, "email": user.email, "role": user.role, "is_active": user.is_active}


@router.delete("/tenants/{tenant_id}/users/{user_id}", dependencies=[Depends(require_internal_secret)])
def internal_deactivate_tenant_user(tenant_id: int, user_id: int, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == "superadmin":
        raise HTTPException(status_code=403, detail="Cannot deactivate a super admin")
    if user.role == "admin":
        active_admins = db.query(User).filter(
            User.tenant_id == tenant_id, User.role == "admin", User.is_active == True
        ).count()
        if active_admins <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active administrator of this tenant")

    user.is_active = False
    _log_audit(db, action="tenant_user_deactivated", actor=_load_actor(db, actor_user_id),
               tenant_id=tenant_id, entity_type="user", entity_id=user.id,
               new_val=json.dumps({"email": user.email, "role": user.role}))
    db.commit()
    return {"success": True, "message": f"User {user.email} deactivated"}


# ── Operators (superadmin accounts — still plain Users, role='superadmin') ──

class OperatorInviteIn(BaseModel):
    email: EmailStr
    full_name: str
    password: Optional[str] = None
    actor_user_id: Optional[int] = None


class OperatorUpdateIn(BaseModel):
    is_active: Optional[bool] = None
    actor_user_id: Optional[int] = None


@router.get("/operators", dependencies=[Depends(require_internal_secret)])
def internal_list_operators(db: Session = Depends(get_db)):
    ops = db.query(User).filter(User.role == "superadmin").order_by(User.created_at.desc()).all()
    return [
        {"id": u.id, "email": u.email, "full_name": u.full_name, "role": u.role,
         "is_active": u.is_active, "created_at": u.created_at}
        for u in ops
    ]


@router.post("/operators/invite", dependencies=[Depends(require_internal_secret)])
def internal_invite_operator(body: OperatorInviteIn, db: Session = Depends(get_db)):
    # Platform operators are tenant-less (tenant_id NULL). SQL treats NULLs as
    # distinct in the (tenant_id, email) unique, so global operator-email
    # uniqueness is enforced here at the application layer (B6).
    if db.query(User).filter(User.email == body.email, User.tenant_id.is_(None)).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")
    raw_password = body.password or _secrets.token_urlsafe(16)
    new_op = User(
        tenant_id=None, email=body.email, full_name=body.full_name, role="superadmin",
        hashed_password=get_password_hash(raw_password), is_active=True, is_verified=True,
    )
    db.add(new_op)
    db.flush()
    _log_audit(db, action="operator_invited", actor=_load_actor(db, body.actor_user_id),
               entity_type="user", entity_id=new_op.id,
               new_val=json.dumps({"email": body.email, "role": "superadmin"}))
    db.commit()
    db.refresh(new_op)
    return {
        "success": True, "user_id": new_op.id, "email": new_op.email,
        "temp_password": raw_password if not body.password else None,
    }


@router.patch("/operators/{operator_id}", dependencies=[Depends(require_internal_secret)])
def internal_update_operator(operator_id: int, body: OperatorUpdateIn, db: Session = Depends(get_db)):
    if body.actor_user_id == operator_id:
        raise HTTPException(status_code=422, detail="Cannot modify your own operator account through this endpoint")
    op = db.query(User).filter(User.id == operator_id, User.role == "superadmin").first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")
    if body.is_active is False:
        active_count = db.query(User).filter(User.role == "superadmin", User.is_active == True).count()
        if active_count <= 1:
            raise HTTPException(status_code=422, detail="Cannot deactivate the only active super admin operator")
    if body.is_active is not None:
        op.is_active = body.is_active
    _log_audit(db, action="operator_updated", actor=_load_actor(db, body.actor_user_id),
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps({"is_active": op.is_active}))
    db.commit()
    return {"success": True, "operator_id": operator_id, "is_active": op.is_active}


@router.delete("/operators/{operator_id}", dependencies=[Depends(require_internal_secret)])
def internal_delete_operator(
    operator_id: int,
    actor_user_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    if actor_user_id == operator_id:
        raise HTTPException(status_code=422, detail="Cannot delete your own operator account")
    op = db.query(User).filter(User.id == operator_id, User.role == "superadmin").first()
    if not op:
        raise HTTPException(status_code=404, detail="Operator not found")
    active_count = db.query(User).filter(User.role == "superadmin", User.is_active == True).count()
    if active_count <= 1 and op.is_active:
        raise HTTPException(status_code=422, detail="Cannot delete the only active super admin operator")
    _log_audit(db, action="operator_deleted", actor=_load_actor(db, actor_user_id),
               entity_type="user", entity_id=operator_id,
               new_val=json.dumps({"email": op.email, "deleted": True}))
    db.delete(op)
    db.commit()
    return {"success": True, "operator_id": operator_id}


# ── KYC review (documents belong to tenant staff/customers — monolith data) ─

class KYCReviewIn(BaseModel):
    status: str
    rejection_reason: Optional[str] = None
    actor_user_id: Optional[int] = None


@router.get("/tenants/{tenant_id}/kyc", dependencies=[Depends(require_internal_secret)])
def internal_list_tenant_kyc(tenant_id: int, db: Session = Depends(get_db)):
    from app.models.kyc import KYCDocument
    tenant_user_ids = [u.id for u in db.query(User.id).filter(User.tenant_id == tenant_id).all()]
    if not tenant_user_ids:
        return []
    docs = db.query(KYCDocument).filter(KYCDocument.user_id.in_(tenant_user_ids)).all()
    result = []
    for doc in docs:
        user = db.query(User).filter(User.id == doc.user_id).first()
        reviewer = db.query(User).filter(User.id == doc.reviewed_by_id).first() if doc.reviewed_by_id else None
        result.append({
            "id": doc.id, "user_id": doc.user_id,
            "user_email": user.email if user else None,
            "doc_type": doc.doc_type, "status": doc.status,
            "rejection_reason": doc.rejection_reason, "reviewed_at": doc.reviewed_at,
            "reviewed_by_email": reviewer.email if reviewer else None,
            "created_at": doc.created_at,
        })
    return result


@router.get("/stats/global", dependencies=[Depends(require_internal_secret)])
def internal_global_stats(db: Session = Depends(get_db)):
    """Platform-wide totals for superadmin-backend's dashboard — this data
    (users, shipments) lives only in this database."""
    from app.models.shipment import Shipment
    total_users = db.query(User).filter(User.role != "superadmin").count()
    total_customers = db.query(User).filter(User.role == "customer").count()
    total_shipments = db.query(Shipment).count()

    now = datetime.datetime.utcnow()
    today_start = datetime.datetime(now.year, now.month, now.day)
    month_start = datetime.datetime(now.year, now.month, 1)
    today_shipments = db.query(Shipment).filter(Shipment.created_at >= today_start).count()
    monthly_shipments = db.query(Shipment).filter(Shipment.created_at >= month_start).count()

    return {
        "total_users": total_users,
        "total_customers": total_customers,
        "total_shipments": total_shipments,
        "today_shipments": today_shipments,
        "monthly_shipments": monthly_shipments,
    }


@router.get("/tenants/stats", dependencies=[Depends(require_internal_secret)])
def internal_tenants_stats(tenant_ids: str, db: Session = Depends(get_db)):
    """Per-tenant users_count/shipments_count in one round trip.

    `tenant_ids` is a comma-separated list of ints (query param, not a JSON
    body, since this is a GET) — one batched call instead of superadmin-backend
    making an HTTP round trip per tenant per dashboard render.
    """
    from app.models.shipment import Shipment
    try:
        ids = [int(x) for x in tenant_ids.split(",") if x.strip()]
    except ValueError:
        raise HTTPException(status_code=422, detail="tenant_ids must be a comma-separated list of integers")
    if not ids:
        return {}

    from sqlalchemy import func as _func
    users_by_tenant = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids))
        .group_by(User.tenant_id)
        .all()
    )
    customers_by_tenant = dict(
        db.query(User.tenant_id, _func.count(User.id))
        .filter(User.tenant_id.in_(ids), User.role == "customer")
        .group_by(User.tenant_id)
        .all()
    )
    shipments_by_tenant = dict(
        db.query(Shipment.tenant_id, _func.count(Shipment.id))
        .filter(Shipment.tenant_id.in_(ids))
        .group_by(Shipment.tenant_id)
        .all()
    )
    return {
        str(tid): {
            "users_count": users_by_tenant.get(tid, 0),
            "customers_count": customers_by_tenant.get(tid, 0),
            "shipments_count": shipments_by_tenant.get(tid, 0),
        }
        for tid in ids
    }


@router.get("/sessions", dependencies=[Depends(require_internal_secret)])
def internal_list_superadmin_sessions(db: Session = Depends(get_db)):
    """Superadmin login-session tracking stays here: it's rows about this
    monolith's own `users`, created at login time in app/api/auth.py."""
    from app.models.superadmin import SuperAdminSession
    sessions = (
        db.query(SuperAdminSession)
        .filter(SuperAdminSession.is_revoked == False)
        .order_by(SuperAdminSession.last_activity_at.desc())
        .limit(100)
        .all()
    )
    return [
        {"id": s.id, "user_id": s.user_id, "user_email": s.user_email,
         "ip_address": s.ip_address, "user_agent": s.user_agent,
         "created_at": s.created_at, "last_activity_at": s.last_activity_at}
        for s in sessions
    ]


@router.delete("/sessions/{session_id}", dependencies=[Depends(require_internal_secret)])
def internal_revoke_superadmin_session(session_id: int, actor_user_id: Optional[int] = None, db: Session = Depends(get_db)):
    from app.models.superadmin import SuperAdminSession
    from app.models.refresh_token import RefreshToken
    session = db.query(SuperAdminSession).filter(SuperAdminSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    now = datetime.datetime.utcnow()
    session.is_revoked = True
    session.revoked_at = now
    # Also revoke all active refresh tokens for this user so the revoked session
    # cannot silently obtain new access tokens through token rotation.
    db.query(RefreshToken).filter(
        RefreshToken.user_id == session.user_id,
        RefreshToken.revoked_at.is_(None),
    ).update({"revoked_at": now}, synchronize_session=False)
    _log_audit(db, action="session_revoked", actor=_load_actor(db, actor_user_id),
               entity_type="superadmin_session", entity_id=session_id)
    db.commit()
    return {"success": True, "session_id": session_id, "message": "Session revoked"}


# ── Maintenance mode control ─────────────────────────────────────────────────

@router.get("/maintenance", dependencies=[Depends(require_internal_secret)])
def internal_get_maintenance():
    from app.middleware.maintenance import get_maintenance_state
    return get_maintenance_state()


@router.post("/maintenance/toggle", dependencies=[Depends(require_internal_secret)])
def internal_toggle_maintenance(payload: dict):
    from app.middleware.maintenance import set_maintenance_state
    enabled = payload.get("enabled", False)
    message = payload.get("message")
    updated_by = payload.get("updated_by")
    return set_maintenance_state(enabled=enabled, message=message, updated_by=updated_by)


@router.post("/kyc/{doc_id}/review", dependencies=[Depends(require_internal_secret)])
def internal_review_kyc(doc_id: int, body: KYCReviewIn, db: Session = Depends(get_db)):
    from app.models.kyc import KYCDocument
    if body.status not in ("approved", "rejected"):
        raise HTTPException(status_code=422, detail="Status must be 'approved' or 'rejected'")
    if body.status == "rejected" and not body.rejection_reason:
        raise HTTPException(status_code=422, detail="Rejection reason required")

    doc = db.query(KYCDocument).filter(KYCDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="KYC document not found")

    actor = _load_actor(db, body.actor_user_id)
    old_status = doc.status
    doc.status = body.status
    doc.reviewed_by_id = actor.id if actor else None
    doc.reviewed_at = datetime.datetime.utcnow()
    if body.status == "rejected":
        doc.rejection_reason = body.rejection_reason
    else:
        doc.rejection_reason = None

    user = db.query(User).filter(User.id == doc.user_id).first()
    _log_audit(db, action=f"kyc_{body.status}", actor=actor, tenant_id=user.tenant_id if user else None,
               entity_type="kyc_document", entity_id=doc_id,
               old_val=json.dumps({"status": old_status}),
               new_val=json.dumps({"status": body.status, "reason": body.rejection_reason}))
    db.commit()
    return {"success": True, "doc_id": doc_id, "status": doc.status}
