"""Authoritative backend service for Administration & Tools Prompt 2: Staff Management.

Preserves existing User / RBAC / Fleet / AuditLog infrastructure and enforces
tenant isolation, rank-based permission checks (can_manage_user / can_grant_role),
duplicate prevention, linked-history hard-delete protection, and session revocation.
"""
import csv
import datetime
import io
import secrets
from typing import Any, Dict, List, Optional

from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.rbac import (
    can_grant_role,
    can_manage_user,
    ensure_rbac_seeded,
    get_role_permissions,
    role_rank,
)
from app.core.security import (
    PasswordStrengthError,
    get_password_hash,
    validate_password_strength,
)
from app.core.tenant import check_tenant_user_quota
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.incentive import StaffIncentive
from app.models.kyc import KYCDocument
from app.models.notification import Notification
from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.tenant import Tenant
from app.models.user import User
from app.models.wallet import WalletAccount, WalletTransaction
from app.services import audit_service, fleet_service
from app.services.fleet_service import FLEET_TARGET_ROLES, FleetServiceError

STAFF_ROLES = {
    "superadmin",
    "admin",
    "operations",
    "hub_manager",
    "pickup_executive",
    "driver",
    "sorting_staff",
    "dispatch_staff",
    "finance",
    "crm",
    "marketing",
}

STAFF_WRITE_ROLES = ("superadmin", "admin", "operations", "hub_manager")
PROFILE_RECOMMENDED_FIELDS = (
    "full_name",
    "phone",
    "department",
    "designation",
    "joining_date",
    "identification_ref",
)


class StaffServiceError(Exception):
    """Domain error carrying an HTTP status code and user-safe message."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _strip_tz(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    if dt is None:
        return None
    if dt.tzinfo is not None:
        return dt.replace(tzinfo=None)
    return dt


def derive_employment_status(user: User) -> str:
    """Resolve canonical staff lifecycle status consistently with legacy flags."""
    if user.archived_at is not None or (user.employment_status or "").lower() == "archived":
        return "archived"
    if (user.employment_status or "").lower() == "suspended":
        return "suspended"
    if (user.employment_status or "").lower() == "pending_onboarding" and user.is_active:
        return "pending_onboarding"
    if not user.is_active:
        return "inactive"
    return "active"


def compute_missing_profile_fields(user: User) -> List[str]:
    missing: List[str] = []
    if not (user.full_name or "").strip():
        missing.append("full_name")
    if not (user.phone or "").strip():
        missing.append("phone")
    if not (user.department or "").strip():
        missing.append("department")
    if not (user.designation or "").strip():
        missing.append("designation")
    if user.joining_date is None:
        missing.append("joining_date")
    if not (user.identification_ref or "").strip():
        missing.append("identification_ref")
    return missing


def _scoped_staff_query(db: Session, *, tenant_id: int, actor: Optional[User]):
    q = db.query(User).filter(User.tenant_id == tenant_id, User.role != "customer")
    if actor is not None and (actor.role or "").lower() == "hub_manager":
        if actor.hub_id is not None:
            q = q.filter(User.hub_id == actor.hub_id)
        else:
            q = q.filter(User.id == actor.id)
    return q


def _assert_staff_write_access(db: Session, actor: Optional[User], tenant_id: int) -> None:
    if not actor or not actor.is_active:
        raise StaffServiceError(403, "Inactive or missing caller cannot manage staff.")
    if actor.role != "superadmin" and actor.tenant_id != tenant_id:
        raise StaffServiceError(403, "Cross-tenant staff management is forbidden.")
    ensure_rbac_seeded(db)
    perms = get_role_permissions(db, actor.role or "customer")
    if actor.role != "superadmin" and "users.manage" not in perms and "hub.staff.manage" not in perms:
        raise StaffServiceError(403, "You lack permission to manage staff records.")


def _generate_employee_code(db: Session, tenant_id: int) -> str:
    base_count = db.query(func.count(User.id)).filter(User.tenant_id == tenant_id).scalar() or 0
    for offset in range(1, 50):
        candidate = f"EMP-{base_count + offset:04d}"
        exists = (
            db.query(User.id)
            .filter(User.tenant_id == tenant_id, User.employee_code == candidate)
            .first()
        )
        if not exists:
            return candidate
    return f"EMP-{secrets.token_hex(3).upper()}"


def _serialize_staff(
    user: User,
    *,
    hub_map: Optional[Dict[int, Hub]] = None,
    manager_map: Optional[Dict[int, User]] = None,
    open_pickups_map: Optional[Dict[int, int]] = None,
) -> Dict[str, Any]:
    hub = hub_map.get(user.hub_id) if (hub_map and user.hub_id) else getattr(user, "hub", None)
    mgr = (
        manager_map.get(user.reporting_manager_id)
        if (manager_map and user.reporting_manager_id)
        else None
    )
    status_val = derive_employment_status(user)
    missing = compute_missing_profile_fields(user)
    return {
        "id": user.id,
        "tenant_id": user.tenant_id,
        "employee_code": user.employee_code or f"EMP-{user.id:04d}",
        "full_name": user.full_name,
        "email": user.email,
        "phone": user.phone,
        "address": user.address,
        "role": user.role,
        "department": user.department,
        "designation": user.designation,
        "employment_type": user.employment_type or "full_time",
        "employment_status": status_val,
        "is_active": bool(user.is_active),
        "is_on_duty": bool(user.is_on_duty),
        "is_verified": bool(user.is_verified),
        "hub_id": user.hub_id,
        "hub_name": hub.name if hub else None,
        "hub_code": hub.code if hub else None,
        "reporting_manager_id": user.reporting_manager_id,
        "reporting_manager_name": (mgr.full_name or mgr.email) if mgr else None,
        "joining_date": user.joining_date.isoformat() if user.joining_date else None,
        "profile_image_url": user.profile_image_url,
        "identification_ref": user.identification_ref,
        "emergency_contact_name": user.emergency_contact_name,
        "emergency_contact_phone": user.emergency_contact_phone,
        "vehicle_type": user.vehicle_type,
        "vehicle_number": user.vehicle_number,
        "licence_number": user.licence_number,
        "archived_at": user.archived_at.isoformat() if user.archived_at else None,
        "suspended_reason": user.suspended_reason,
        "last_active_at": user.last_active_at.isoformat() if user.last_active_at else None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "updated_at": user.updated_at.isoformat() if user.updated_at else None,
        "open_pickups_count": int((open_pickups_map or {}).get(user.id, 0)),
        "profile_missing_fields": missing,
        "requires_profile_update": len(missing) > 0,
    }


def _build_lookup_maps(db: Session, tenant_id: int, users: List[User]):
    hub_ids = {u.hub_id for u in users if u.hub_id}
    mgr_ids = {u.reporting_manager_id for u in users if u.reporting_manager_id}
    user_ids = [u.id for u in users]

    hub_map: Dict[int, Hub] = {}
    if hub_ids:
        for h in db.query(Hub).filter(Hub.tenant_id == tenant_id, Hub.id.in_(hub_ids)).all():
            hub_map[h.id] = h

    manager_map: Dict[int, User] = {}
    if mgr_ids:
        for m in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(mgr_ids)).all():
            manager_map[m.id] = m

    open_pickups_map: Dict[int, int] = {}
    if user_ids:
        rows = (
            db.query(Shipment.assigned_rider_id, func.count(Shipment.id))
            .filter(
                Shipment.tenant_id == tenant_id,
                Shipment.assigned_rider_id.in_(user_ids),
                Shipment.status.in_(fleet_service.OPEN_PICKUP_STATUSES),
            )
            .group_by(Shipment.assigned_rider_id)
            .all()
        )
        for uid, cnt in rows:
            if uid is not None:
                open_pickups_map[int(uid)] = int(cnt)

    return hub_map, manager_map, open_pickups_map


def get_staff_overview(db: Session, *, tenant_id: int, actor: Optional[User]) -> Dict[str, Any]:
    """Compute live database summary KPIs for Staff Management."""
    rows = _scoped_staff_query(db, tenant_id=tenant_id, actor=actor).all()
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=7)

    by_status = {
        "active": 0,
        "inactive": 0,
        "pending_onboarding": 0,
        "suspended": 0,
        "archived": 0,
    }
    by_role: Dict[str, int] = {}
    by_department: Dict[str, int] = {}
    recently_added = 0
    requiring_profile_updates = 0

    for u in rows:
        st = derive_employment_status(u)
        by_status[st] = by_status.get(st, 0) + 1
        by_role[u.role] = by_role.get(u.role, 0) + 1
        dept = (u.department or "Unassigned").strip() or "Unassigned"
        by_department[dept] = by_department.get(dept, 0) + 1
        if u.created_at and u.created_at >= cutoff:
            recently_added += 1
        if st != "archived" and len(compute_missing_profile_fields(u)) > 0:
            requiring_profile_updates += 1

    return {
        "total_staff": len(rows),
        "active_staff": by_status["active"],
        "inactive_staff": by_status["inactive"],
        "pending_onboarding": by_status["pending_onboarding"],
        "suspended_staff": by_status["suspended"],
        "archived_staff": by_status["archived"],
        "recently_added": recently_added,
        "requiring_profile_updates": requiring_profile_updates,
        "by_role": by_role,
        "by_department": by_department,
    }


def list_staff(
    db: Session,
    *,
    tenant_id: int,
    actor: Optional[User],
    q: Optional[str] = None,
    role: Optional[str] = None,
    department: Optional[str] = None,
    employment_status: Optional[str] = None,
    employment_type: Optional[str] = None,
    hub_id: Optional[int] = None,
    incomplete_only: bool = False,
    sort_by: str = "created_at",
    sort_order: str = "desc",
    skip: int = 0,
    limit: int = 50,
) -> Dict[str, Any]:
    """Return paginated, filtered, sorted staff roster scoped to tenant and actor visibility."""
    query = _scoped_staff_query(db, tenant_id=tenant_id, actor=actor)
    if role:
        query = query.filter(User.role == role)
    if department:
        query = query.filter(func.lower(User.department) == department.strip().lower())
    if employment_type:
        query = query.filter(User.employment_type == employment_type)
    if hub_id is not None:
        query = query.filter(User.hub_id == hub_id)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            or_(
                User.full_name.ilike(pat),
                User.email.ilike(pat),
                User.phone.ilike(pat),
                User.employee_code.ilike(pat),
                User.department.ilike(pat),
                User.designation.ilike(pat),
            )
        )

    rows = query.all()
    hub_map, manager_map, open_pickups_map = _build_lookup_maps(db, tenant_id, rows)
    items = [
        _serialize_staff(
            u,
            hub_map=hub_map,
            manager_map=manager_map,
            open_pickups_map=open_pickups_map,
        )
        for u in rows
    ]

    if employment_status:
        target_st = employment_status.strip().lower()
        items = [it for it in items if it["employment_status"] == target_st]
    if incomplete_only:
        items = [it for it in items if it["requires_profile_update"]]

    reverse = (sort_order or "desc").lower() == "desc"
    valid_sort_keys = {
        "created_at": lambda x: x.get("created_at") or "",
        "full_name": lambda x: (x.get("full_name") or "").lower(),
        "email": lambda x: (x.get("email") or "").lower(),
        "role": lambda x: (x.get("role") or "").lower(),
        "department": lambda x: (x.get("department") or "").lower(),
        "employment_status": lambda x: (x.get("employment_status") or "").lower(),
        "joining_date": lambda x: x.get("joining_date") or "",
        "employee_code": lambda x: (x.get("employee_code") or "").lower(),
    }
    key_fn = valid_sort_keys.get(sort_by, valid_sort_keys["created_at"])
    items.sort(key=key_fn, reverse=reverse)

    total = len(items)
    sliced = items[skip : skip + limit]
    return {"items": sliced, "total": total, "skip": skip, "limit": limit}


def _csv_safe(val: Any) -> str:
    s = "" if val is None else str(val)
    if s and s[0] in ("=", "+", "-", "@"):
        return "'" + s
    return s


def export_staff_csv(
    db: Session,
    *,
    tenant_id: int,
    actor: Optional[User],
    q: Optional[str] = None,
    role: Optional[str] = None,
    employment_status: Optional[str] = None,
) -> str:
    result = list_staff(
        db,
        tenant_id=tenant_id,
        actor=actor,
        q=q,
        role=role,
        employment_status=employment_status,
        skip=0,
        limit=1000,
    )
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Employee ID",
        "Full Name",
        "Email",
        "Phone",
        "Role",
        "Department",
        "Designation",
        "Hub",
        "Employment Type",
        "Status",
        "Joining Date",
        "Last Active",
    ])
    for item in result["items"]:
        writer.writerow([
            _csv_safe(item["employee_code"]),
            _csv_safe(item["full_name"]),
            _csv_safe(item["email"]),
            _csv_safe(item["phone"]),
            _csv_safe(item["role"]),
            _csv_safe(item["department"]),
            _csv_safe(item["designation"]),
            _csv_safe(item["hub_name"] or item["hub_code"]),
            _csv_safe(item["employment_type"]),
            _csv_safe(item["employment_status"]),
            _csv_safe((item["joining_date"] or "")[:10]),
            _csv_safe((item["last_active_at"] or "")[:19]),
        ])
    return buf.getvalue()


def _count_linked_staff_records(db: Session, tenant_id: int, user_id: int) -> Dict[str, int]:
    shipments_assigned = (
        db.query(func.count(Shipment.id))
        .filter(Shipment.tenant_id == tenant_id, Shipment.assigned_rider_id == user_id)
        .scalar()
        or 0
    )
    shipments_customer = (
        db.query(func.count(Shipment.id))
        .filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == user_id)
        .scalar()
        or 0
    )
    incentives = (
        db.query(func.count(StaffIncentive.id))
        .filter(StaffIncentive.tenant_id == tenant_id, StaffIncentive.user_id == user_id)
        .scalar()
        or 0
    )
    audit_events = (
        db.query(func.count(AuditLog.id))
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.actor_id == user_id)
        .scalar()
        or 0
    )
    wallet_txns = (
        db.query(func.count(WalletTransaction.id))
        .filter(WalletTransaction.tenant_id == tenant_id, WalletTransaction.user_id == user_id)
        .scalar()
        or 0
    )
    support_tickets = (
        db.query(func.count(SupportTicket.id))
        .filter(
            SupportTicket.tenant_id == tenant_id,
            or_(SupportTicket.user_id == user_id, SupportTicket.assigned_to_id == user_id),
        )
        .scalar()
        or 0
    )
    kyc_docs = (
        db.query(func.count(KYCDocument.id))
        .filter(KYCDocument.user_id == user_id)
        .scalar()
        or 0
    )
    return {
        "shipments": int(shipments_assigned + shipments_customer),
        "incentives": int(incentives),
        "audit_logs": int(audit_events),
        "wallet_transactions": int(wallet_txns),
        "support_tickets": int(support_tickets),
        "kyc_documents": int(kyc_docs),
    }


def get_staff_profile(
    db: Session,
    *,
    tenant_id: int,
    actor: Optional[User],
    user_id: int,
) -> Dict[str, Any]:
    """Return full individual staff profile, RBAC permissions, KYC, assignments, and AuditLog history."""
    target = (
        _scoped_staff_query(db, tenant_id=tenant_id, actor=actor)
        .filter(User.id == user_id)
        .first()
    )
    if not target:
        raise StaffServiceError(404, "Staff member not found.")

    ensure_rbac_seeded(db)
    hub_map, manager_map, open_pickups_map = _build_lookup_maps(db, tenant_id, [target])
    staff_out = _serialize_staff(
        target,
        hub_map=hub_map,
        manager_map=manager_map,
        open_pickups_map=open_pickups_map,
    )
    permissions = sorted(get_role_permissions(db, target.role or "customer"))

    assigned_hub = None
    if target.hub_id and target.hub_id in hub_map:
        h = hub_map[target.hub_id]
        assigned_hub = {
            "id": h.id,
            "name": h.name,
            "code": h.code,
            "city": h.city,
            "state": h.state,
        }

    reporting_manager = None
    if target.reporting_manager_id and target.reporting_manager_id in manager_map:
        m = manager_map[target.reporting_manager_id]
        reporting_manager = {
            "id": m.id,
            "full_name": m.full_name,
            "email": m.email,
            "designation": m.designation,
            "role": m.role,
        }

    direct_reports_count = (
        db.query(func.count(User.id))
        .filter(User.tenant_id == tenant_id, User.reporting_manager_id == target.id)
        .scalar()
        or 0
    )

    total_shipments_assigned = (
        db.query(func.count(Shipment.id))
        .filter(Shipment.tenant_id == tenant_id, Shipment.assigned_rider_id == target.id)
        .scalar()
        or 0
    )
    open_tickets_assigned = (
        db.query(func.count(SupportTicket.id))
        .filter(
            SupportTicket.tenant_id == tenant_id,
            SupportTicket.assigned_to_id == target.id,
            SupportTicket.status.notin_(("closed", "resolved")),
        )
        .scalar()
        or 0
    )

    kyc_rows = (
        db.query(KYCDocument)
        .filter(KYCDocument.user_id == target.id, KYCDocument.is_superseded.is_(False))
        .order_by(KYCDocument.created_at.desc())
        .all()
    )
    kyc_summary = {
        "total_docs": len(kyc_rows),
        "approved": sum(1 for k in kyc_rows if k.status == "approved"),
        "pending": sum(1 for k in kyc_rows if k.status == "pending"),
        "rejected": sum(1 for k in kyc_rows if k.status == "rejected"),
        "latest_status": kyc_rows[0].status if kyc_rows else "not_submitted",
        "docs": [
            {
                "id": k.id,
                "doc_type": k.doc_type,
                "status": k.status,
                "expires_at": k.expires_at.isoformat() if k.expires_at else None,
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in kyc_rows[:10]
        ],
    }

    linked = _count_linked_staff_records(db, tenant_id, target.id)
    can_hard_delete = sum(linked.values()) == 0 and int(direct_reports_count) == 0

    audit_rows = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.entity_type.in_(("user", "staff")),
            AuditLog.entity_id == str(target.id),
        )
        .order_by(AuditLog.created_at.desc())
        .limit(25)
        .all()
    )

    return {
        "staff": staff_out,
        "permissions": permissions,
        "assigned_hub": assigned_hub,
        "reporting_manager": reporting_manager,
        "direct_reports_count": int(direct_reports_count),
        "operational_assignments": {
            "open_pickups_count": int(open_pickups_map.get(target.id, 0)),
            "total_shipments_assigned": int(total_shipments_assigned),
            "open_tickets_assigned": int(open_tickets_assigned),
        },
        "kyc_summary": kyc_summary,
        "linked_records_summary": linked,
        "can_hard_delete": can_hard_delete,
        "activity_history": [
            {
                "id": a.id,
                "action": a.action,
                "actor_email": a.actor_email,
                "actor_role": a.actor_role,
                "reason": a.reason,
                "old_value": a.old_value,
                "new_value": a.new_value,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in audit_rows
        ],
    }


def _validate_hub_and_manager(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    hub_id: Optional[int],
    reporting_manager_id: Optional[int],
    self_id: Optional[int] = None,
) -> None:
    if hub_id is not None and hub_id > 0:
        hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
        if not hub:
            raise StaffServiceError(404, "Assigned hub/branch not found in this tenant.")
        if (actor.role or "").lower() == "hub_manager" and actor.hub_id and hub.id != actor.hub_id:
            raise StaffServiceError(403, "Hub managers can only assign staff to their own hub.")

    if reporting_manager_id is not None and reporting_manager_id > 0:
        if self_id and reporting_manager_id == self_id:
            raise StaffServiceError(422, "Staff member cannot report to themselves.")
        mgr = (
            db.query(User)
            .filter(
                User.id == reporting_manager_id,
                User.tenant_id == tenant_id,
                User.role != "customer",
            )
            .first()
        )
        if not mgr:
            raise StaffServiceError(404, "Reporting manager not found in this tenant.")


def create_staff_member(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    payload: Dict[str, Any],
    commit: bool = True,
) -> Dict[str, Any]:
    """Create staff account cleanly with duplicate check, quota check, and optional passwordless invite."""
    _assert_staff_write_access(db, actor, tenant_id)

    email = str(payload.get("email") or "").lower().strip()
    if not email:
        raise StaffServiceError(422, "Email is required.")

    role = str(payload.get("role") or "").strip().lower()
    if role not in STAFF_ROLES:
        raise StaffServiceError(
            422,
            f"Unknown staff role '{role}'. Allowed: {', '.join(sorted(STAFF_ROLES))}.",
        )
    if not can_grant_role(actor, role):
        raise StaffServiceError(403, f"You are not permitted to grant the role '{role}'.")

    phone = (payload.get("phone") or "").strip() or None
    hub_id = payload.get("hub_id") or None
    if role in ("pickup_executive", "driver") and not phone:
        raise StaffServiceError(422, "A phone number is required for pickup executives and drivers.")
    if role == "hub_manager" and not hub_id:
        raise StaffServiceError(422, "A hub must be assigned to a hub manager.")

    if db.query(User).filter(User.tenant_id == tenant_id, User.email == email).first():
        raise StaffServiceError(409, f"A user with email '{email}' already exists in this tenant.")

    emp_code = (payload.get("employee_code") or "").strip() or _generate_employee_code(db, tenant_id)
    if db.query(User).filter(User.tenant_id == tenant_id, User.employee_code == emp_code).first():
        raise StaffServiceError(409, f"Employee ID '{emp_code}' is already assigned to another staff member.")

    reporting_manager_id = payload.get("reporting_manager_id") or None
    _validate_hub_and_manager(
        db,
        tenant_id=tenant_id,
        actor=actor,
        hub_id=hub_id,
        reporting_manager_id=reporting_manager_id,
    )

    if tenant_id:
        t_obj = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if t_obj:
            try:
                check_tenant_user_quota(t_obj, db)
            except Exception as exc:
                detail = getattr(exc, "detail", str(exc))
                status_code = getattr(exc, "status_code", 403)
                raise StaffServiceError(status_code, detail)

    raw_password = payload.get("password")
    invitation_mode = not bool(raw_password and str(raw_password).strip())
    if invitation_mode:
        # Mint an unguessable throwaway hash for invited onboarding without returning/exposing any secret
        secret_material = f"Invite!{secrets.token_urlsafe(24)}9A"
        hashed_password = get_password_hash(secret_material)
        employment_status = "pending_onboarding"
        is_verified = False
    else:
        try:
            validate_password_strength(str(raw_password))
        except PasswordStrengthError as exc:
            raise StaffServiceError(422, str(exc))
        hashed_password = get_password_hash(str(raw_password))
        employment_status = "active"
        is_verified = True

    user = User(
        tenant_id=tenant_id,
        email=email,
        hashed_password=hashed_password,
        full_name=str(payload.get("full_name") or "").strip(),
        phone=phone,
        address=(payload.get("address") or "").strip() or None,
        role=role,
        employee_code=emp_code,
        department=(payload.get("department") or "").strip() or None,
        designation=(payload.get("designation") or "").strip() or None,
        employment_type=payload.get("employment_type") or "full_time",
        employment_status=employment_status,
        joining_date=_strip_tz(payload.get("joining_date")) or datetime.datetime.utcnow(),
        reporting_manager_id=reporting_manager_id,
        hub_id=hub_id,
        profile_image_url=(payload.get("profile_image_url") or "").strip() or None,
        identification_ref=(payload.get("identification_ref") or "").strip() or None,
        emergency_contact_name=(payload.get("emergency_contact_name") or "").strip() or None,
        emergency_contact_phone=(payload.get("emergency_contact_phone") or "").strip() or None,
        is_active=True,
        is_on_duty=True if role in FLEET_TARGET_ROLES else False,
        is_verified=is_verified,
    )
    db.add(user)
    db.flush()

    db.add(
        Notification(
            user_id=user.id,
            title="Welcome to Operations Staff Portal" if invitation_mode else "Staff Account Created",
            message=(
                f"Your {role.replace('_', ' ')} profile ({emp_code}) is ready for onboarding. Please set up your password via reset flow and complete profile details."
                if invitation_mode
                else f"Your {role.replace('_', ' ')} account ({emp_code}) has been activated by {actor.full_name or actor.email}."
            ),
            type="system",
            reference_id=emp_code,
            link="/staff",
        )
    )

    audit_service.record(
        db,
        action="staff.create",
        actor=actor,
        entity_type="user",
        entity_id=user.id,
        new_value={
            "employee_code": user.employee_code,
            "email": user.email,
            "role": user.role,
            "department": user.department,
            "hub_id": user.hub_id,
            "employment_status": user.employment_status,
            "invitation_mode": invitation_mode,
        },
        tenant_id=tenant_id,
    )

    if commit:
        db.commit()
        db.refresh(user)

    hub_map, manager_map, open_pickups_map = _build_lookup_maps(db, tenant_id, [user])
    return {
        "staff": _serialize_staff(
            user,
            hub_map=hub_map,
            manager_map=manager_map,
            open_pickups_map=open_pickups_map,
        ),
        "invitation_mode": invitation_mode,
        "onboarding_notification_sent": True,
    }


def update_staff_member(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    user_id: int,
    payload: Dict[str, Any],
    commit: bool = True,
) -> Dict[str, Any]:
    """Update staff attributes, org metadata, hub, or role with rank & fleet guards."""
    _assert_staff_write_access(db, actor, tenant_id)

    target = (
        _scoped_staff_query(db, tenant_id=tenant_id, actor=actor)
        .filter(User.id == user_id)
        .first()
    )
    if not target:
        raise StaffServiceError(404, "Staff member not found.")
    if not can_manage_user(actor, target):
        raise StaffServiceError(403, "You are not permitted to modify this staff member.")

    if payload.get("role") is not None:
        new_role = str(payload["role"]).strip().lower()
        if new_role not in STAFF_ROLES:
            raise StaffServiceError(422, f"Unknown staff role '{new_role}'.")
        if not can_grant_role(actor, new_role):
            raise StaffServiceError(403, f"You are not permitted to grant the role '{new_role}'.")

    if payload.get("email") is not None:
        new_email = str(payload["email"]).lower().strip()
        if new_email != target.email:
            dup = db.query(User).filter(User.tenant_id == tenant_id, User.email == new_email).first()
            if dup and dup.id != target.id:
                raise StaffServiceError(409, f"Email '{new_email}' is already used by another account.")

    if payload.get("employee_code") is not None:
        new_code = str(payload["employee_code"]).strip()
        if new_code and new_code != target.employee_code:
            dup_code = (
                db.query(User)
                .filter(User.tenant_id == tenant_id, User.employee_code == new_code)
                .first()
            )
            if dup_code and dup_code.id != target.id:
                raise StaffServiceError(409, f"Employee ID '{new_code}' is already assigned.")

    _validate_hub_and_manager(
        db,
        tenant_id=tenant_id,
        actor=actor,
        hub_id=payload.get("hub_id") if "hub_id" in payload else None,
        reporting_manager_id=payload.get("reporting_manager_id")
        if "reporting_manager_id" in payload
        else None,
        self_id=target.id,
    )

    watched = (
        "email",
        "full_name",
        "phone",
        "address",
        "employee_code",
        "department",
        "designation",
        "employment_type",
        "employment_status",
        "role",
        "hub_id",
        "reporting_manager_id",
        "is_active",
        "is_on_duty",
    )
    before = audit_service.snapshot(target, watched)

    simple_fields = (
        "full_name",
        "phone",
        "address",
        "employee_code",
        "department",
        "designation",
        "employment_type",
        "profile_image_url",
        "identification_ref",
        "emergency_contact_name",
        "emergency_contact_phone",
    )
    for fname in simple_fields:
        if fname in payload and payload[fname] is not None:
            setattr(target, fname, str(payload[fname]).strip() or None)

    if "email" in payload and payload["email"] is not None:
        target.email = str(payload["email"]).lower().strip()
    if "role" in payload and payload["role"] is not None:
        target.role = str(payload["role"]).strip().lower()
    if "hub_id" in payload:
        val = payload["hub_id"]
        target.hub_id = val if (val is not None and int(val) > 0) else None
    if "reporting_manager_id" in payload:
        val = payload["reporting_manager_id"]
        target.reporting_manager_id = val if (val is not None and int(val) > 0) else None
    if "joining_date" in payload and payload["joining_date"] is not None:
        target.joining_date = _strip_tz(payload["joining_date"])
    if "employment_status" in payload and payload["employment_status"] is not None:
        target.employment_status = payload["employment_status"]

    is_fleet_status = (
        (target.role or "").lower() in FLEET_TARGET_ROLES
        and (payload.get("is_active") is not None or payload.get("is_on_duty") is not None)
    )
    if is_fleet_status:
        db.flush()
        try:
            fleet_service.set_executive_active_status(
                db,
                actor=actor,
                tenant_id=tenant_id,
                executive_id=target.id,
                is_active=payload.get("is_active"),
                is_on_duty=payload.get("is_on_duty"),
                resolution=payload.get("deactivation_resolution"),
                reassign_to_executive_id=payload.get("reassign_to_executive_id"),
                reason=payload.get("reason") or "Updated via Staff Management",
                require_resolution_when_open=True,
                commit=False,
            )
        except FleetServiceError as exc:
            raise StaffServiceError(exc.status_code, exc.detail)
    else:
        if payload.get("is_active") is not None:
            target.is_active = bool(payload["is_active"])
            if not target.is_active:
                target.employment_status = "inactive"
                fleet_service._revoke_executive_sessions(
                    db, user_id=target.id, reason="staff_deactivated"
                )
            elif target.employment_status in ("inactive", "pending_onboarding"):
                target.employment_status = "active"
        if payload.get("is_on_duty") is not None:
            target.is_on_duty = bool(payload["is_on_duty"])

    after = audit_service.snapshot(target, watched)
    if before != after:
        audit_service.record(
            db,
            action="staff.update",
            actor=actor,
            entity_type="user",
            entity_id=target.id,
            old_value=before,
            new_value=after,
            reason=payload.get("reason"),
            tenant_id=tenant_id,
        )

    if commit:
        db.commit()
        db.refresh(target)

    hub_map, manager_map, open_pickups_map = _build_lookup_maps(db, tenant_id, [target])
    return _serialize_staff(
        target,
        hub_map=hub_map,
        manager_map=manager_map,
        open_pickups_map=open_pickups_map,
    )


def apply_staff_lifecycle(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    user_id: int,
    action: str,
    reason: Optional[str] = None,
    deactivation_resolution: Optional[str] = None,
    reassign_to_executive_id: Optional[int] = None,
    commit: bool = True,
) -> Dict[str, Any]:
    """Execute staff lifecycle transitions safely: activate, deactivate, suspend, reinstate, archive, or delete."""
    _assert_staff_write_access(db, actor, tenant_id)
    act = (action or "").strip().lower()
    if act not in ("activate", "deactivate", "suspend", "reinstate", "archive", "delete"):
        raise StaffServiceError(422, f"Unsupported lifecycle action '{action}'.")

    target = (
        _scoped_staff_query(db, tenant_id=tenant_id, actor=actor)
        .filter(User.id == user_id)
        .first()
    )
    if not target:
        raise StaffServiceError(404, "Staff member not found.")
    if not can_manage_user(actor, target):
        raise StaffServiceError(403, "You are not permitted to alter this staff member.")
    if target.id == actor.id and act in ("deactivate", "suspend", "archive", "delete"):
        raise StaffServiceError(400, f"You cannot {act} your own account.")

    before = audit_service.snapshot(
        target, ("is_active", "is_on_duty", "employment_status", "archived_at", "suspended_reason")
    )
    revoked_sessions = 0
    now = datetime.datetime.utcnow()

    if act in ("activate", "reinstate"):
        target.is_active = True
        target.employment_status = "active"
        target.archived_at = None
        target.suspended_reason = None
        target.is_verified = True
        db.add(
            Notification(
                user_id=target.id,
                title=f"Staff Account {act.title()}d",
                message=f"Your staff account was {act}d by {actor.full_name or actor.email}."
                + (f" Reason: {reason}" if reason else ""),
                type="system",
                reference_id=target.employee_code or str(target.id),
                link="/staff",
            )
        )
    elif act in ("deactivate", "suspend", "archive"):
        if (target.role or "").lower() in FLEET_TARGET_ROLES:
            try:
                fleet_service.set_executive_active_status(
                    db,
                    actor=actor,
                    tenant_id=tenant_id,
                    executive_id=target.id,
                    is_active=False,
                    is_on_duty=False,
                    resolution=deactivation_resolution,
                    reassign_to_executive_id=reassign_to_executive_id,
                    reason=reason or f"Staff {act} via Staff Management",
                    require_resolution_when_open=True,
                    commit=False,
                )
            except FleetServiceError as exc:
                raise StaffServiceError(exc.status_code, exc.detail)
        else:
            target.is_active = False
            target.is_on_duty = False
            revoked_sessions = fleet_service._revoke_executive_sessions(
                db, user_id=target.id, reason=f"staff_{act}"
            )

        if act == "deactivate":
            target.employment_status = "inactive"
        elif act == "suspend":
            target.employment_status = "suspended"
            target.suspended_reason = reason or "Suspended by administrator"
        else:  # archive
            target.employment_status = "archived"
            target.archived_at = now
            target.suspended_reason = reason or "Archived by administrator"

        db.add(
            Notification(
                user_id=target.id,
                title=f"Account {act.title()}d",
                message=f"Your staff account was {act}d."
                + (f" Reason: {reason}" if reason else ""),
                type="compliance",
                reference_id=target.employee_code or str(target.id),
                link="/staff",
            )
        )
    elif act == "delete":
        linked = _count_linked_staff_records(db, tenant_id, target.id)
        direct_reports = (
            db.query(func.count(User.id))
            .filter(User.tenant_id == tenant_id, User.reporting_manager_id == target.id)
            .scalar()
            or 0
        )
        if sum(linked.values()) > 0 or int(direct_reports) > 0:
            raise StaffServiceError(
                409,
                "Cannot hard-delete staff member with linked shipments, incentives, wallet transactions, support tickets, KYC, or audit records. Archive the staff profile instead to preserve history.",
            )
        deleted_snapshot = {
            "id": target.id,
            "employee_code": target.employee_code,
            "email": target.email,
            "role": target.role,
        }
        fleet_service._revoke_executive_sessions(db, user_id=target.id, reason="staff_deleted")
        audit_service.record(
            db,
            action="staff.delete",
            actor=actor,
            entity_type="user",
            entity_id=target.id,
            old_value=deleted_snapshot,
            new_value={"deleted": True},
            reason=reason or "Hard deleted clean staff record with zero linked history",
            tenant_id=tenant_id,
        )
        db.delete(target)
        if commit:
            db.commit()
        return {
            "action": "delete",
            "deleted": True,
            "user_id": user_id,
            "revoked_sessions": revoked_sessions,
        }

    after = audit_service.snapshot(
        target, ("is_active", "is_on_duty", "employment_status", "archived_at", "suspended_reason")
    )
    audit_service.record(
        db,
        action=f"staff.{act}",
        actor=actor,
        entity_type="user",
        entity_id=target.id,
        old_value=before,
        new_value=after,
        reason=reason,
        tenant_id=tenant_id,
    )
    if commit:
        db.commit()
        db.refresh(target)

    hub_map, manager_map, open_pickups_map = _build_lookup_maps(db, tenant_id, [target])
    return {
        "action": act,
        "deleted": False,
        "revoked_sessions": revoked_sessions,
        "staff": _serialize_staff(
            target,
            hub_map=hub_map,
            manager_map=manager_map,
            open_pickups_map=open_pickups_map,
        ),
    }


def run_staff_automation_scan(
    db: Session, *, tenant_id: int, actor: User
) -> Dict[str, Any]:
    """Scan staff records for missing profile data & stale onboarding; issue deduplicated reminders."""
    _assert_staff_write_access(db, actor, tenant_id)
    rows = _scoped_staff_query(db, tenant_id=tenant_id, actor=actor).all()
    today_start = datetime.datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    stale_cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=7)

    reminders_sent = 0
    flagged_incomplete: List[Dict[str, Any]] = []
    flagged_pending_onboarding: List[Dict[str, Any]] = []

    for u in rows:
        st = derive_employment_status(u)
        if st == "archived":
            continue
        missing = compute_missing_profile_fields(u)
        if missing:
            flagged_incomplete.append({
                "user_id": u.id,
                "name": u.full_name or u.email,
                "missing_fields": missing,
            })
            existing_today = (
                db.query(Notification.id)
                .filter(
                    Notification.user_id == u.id,
                    Notification.title == "Complete Staff Profile Details",
                    Notification.created_at >= today_start,
                )
                .first()
            )
            if not existing_today:
                db.add(
                    Notification(
                        user_id=u.id,
                        title="Complete Staff Profile Details",
                        message=f"Missing profile details: {', '.join(missing)}. Please update your staff record.",
                        type="system",
                        reference_id=u.employee_code or str(u.id),
                        link="/staff",
                    )
                )
                reminders_sent += 1
        if st == "pending_onboarding" and (u.created_at or datetime.datetime.utcnow()) <= stale_cutoff:
            flagged_pending_onboarding.append({
                "user_id": u.id,
                "name": u.full_name or u.email,
                "email": u.email,
            })

    audit_service.record(
        db,
        action="staff.automation_scan",
        actor=actor,
        entity_type="staff",
        entity_id="tenant",
        new_value={
            "incomplete_count": len(flagged_incomplete),
            "pending_onboarding_stale": len(flagged_pending_onboarding),
            "reminders_sent": reminders_sent,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    return {
        "scanned": len(rows),
        "incomplete_count": len(flagged_incomplete),
        "pending_onboarding_stale_count": len(flagged_pending_onboarding),
        "reminders_sent": reminders_sent,
        "flagged_incomplete": flagged_incomplete[:20],
        "flagged_pending_onboarding": flagged_pending_onboarding[:20],
    }
