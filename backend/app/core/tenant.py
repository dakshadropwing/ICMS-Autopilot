import datetime
from typing import Optional
from fastapi import Depends, HTTPException, Header, Request, status
from sqlalchemy.orm import Session
from app.core.deps import get_db, get_current_user, get_current_user_optional, resolve_tenant_from_request
from app.models.user import User
from app.models.tenant import Tenant, TenantFeature


def get_current_tenant_id(
    current_user: User = Depends(get_current_user),
    x_tenant_id: Optional[str] = Header(default=None),
) -> int:
    """Resolve active tenant_id.

    Superadmins may supply an explicit X-Tenant-ID header to scope cross-tenant
    operations (impersonation, inspection). Without that header they fall back to
    their own assigned tenant — or raise 400 if none is set.

    All other roles MUST have a tenant_id already associated with their account.
    There is NO silent fallback to tenant 1. An account without a tenant_id
    is a misconfiguration, not a valid session.
    """
    if current_user.role == "superadmin" and x_tenant_id:
        try:
            return int(x_tenant_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="X-Tenant-ID header must be a valid integer.",
            )

    if not current_user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account is not associated with a tenant organisation. "
                   "Contact your platform administrator.",
        )
    return current_user.tenant_id


def get_current_tenant(
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
) -> Tenant:
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tenant organization not found",
        )
    
    # Check subscription expiration
    now = datetime.datetime.utcnow()
    if tenant.subscription_ends_at:
        grace_days = tenant.grace_period_days or 3
        deadline = tenant.subscription_ends_at + datetime.timedelta(days=grace_days)
        if now > deadline and tenant.status not in ("suspended", "cancelled"):
            tenant.status = "expired"
            tenant.is_active = False
            db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Subscription expired on {tenant.subscription_ends_at.strftime('%Y-%m-%d')}. Account access locked pending payment renewal.",
            )

    if tenant.status in ("suspended", "expired"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This tenant organization is currently locked due to expired subscription. Please contact support or renew payment.",
        )
    if tenant.status == "cancelled":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This tenant subscription has been cancelled.",
        )
    return tenant


def require_superadmin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "superadmin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Superadmin platform access required",
        )
    return current_user


def require_tenant_feature(feature_key: str):
    def checker(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
        x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
    ) -> Optional[Tenant]:
        from app.core.feature_flags import is_ai_feature, is_global_ai_enabled
        if is_ai_feature(feature_key):
            if not is_global_ai_enabled():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="AI_DISABLED_GLOBAL: AI capabilities have been disabled platform-wide.",
                )
        # An unscoped platform superadmin keeps platform-wide access. When it
        # explicitly selects a tenant, that tenant's subscription and feature
        # flags apply just like they do for a tenant user.
        if current_user.role == "superadmin" and not x_tenant_id and not current_user.tenant_id:
            return None

        if current_user.role == "superadmin" and x_tenant_id:
            try:
                tenant_id = int(x_tenant_id)
            except ValueError:
                raise HTTPException(status_code=400, detail="X-Tenant-ID header must be a valid integer.")
        else:
            tenant_id = current_user.tenant_id
        if not tenant_id:
            raise HTTPException(status_code=400, detail="User account is not associated with a tenant organisation.")

        tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
        if not tenant:
            raise HTTPException(status_code=404, detail="Tenant organization not found")

        from app.core.tenant_gate import lock_state
        locked_status, message = lock_state(db, tenant.id)
        if locked_status != "ok":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=message,
                headers={"X-Tenant-Locked": locked_status},
            )

        assert_tenant_feature_enabled(db, tenant.id, feature_key)
        return tenant
    return checker


def require_public_tenant_feature(feature_key: str):
    """Feature gate for public/optional-auth endpoints using domain or user tenant resolution."""
    from app.core.config import settings

    def checker(
        request: Request,
        db: Session = Depends(get_db),
        current_user: Optional[User] = Depends(get_current_user_optional),
    ) -> Optional[Tenant]:
        from app.core.feature_flags import is_ai_feature, is_global_ai_enabled
        if is_ai_feature(feature_key):
            if not is_global_ai_enabled():
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="AI_DISABLED_GLOBAL: AI capabilities have been disabled platform-wide.",
                )
        if current_user is not None and current_user.role == "superadmin" and not current_user.tenant_id:
            if not request.headers.get("X-Tenant-ID"):
                return None

        tenant_id = resolve_tenant_from_request(request, db)
        if tenant_id is None and current_user is not None:
            tenant_id = current_user.tenant_id
        if tenant_id is None and not settings.is_production:
            tenant_id = settings.DEFAULT_TENANT_ID
        if tenant_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"FEATURE_DISABLED: Module '{feature_key}' is not enabled for your organization.",
            )

        tenant = db.query(Tenant).filter(Tenant.id == int(tenant_id)).first()
        if not tenant:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"FEATURE_DISABLED: Module '{feature_key}' is not enabled for your organization.",
            )
        from app.core.tenant_gate import lock_state
        locked_status, message = lock_state(db, tenant.id)
        if locked_status != "ok":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=message,
                headers={"X-Tenant-Locked": locked_status},
            )
        assert_tenant_feature_enabled(db, tenant.id, feature_key)
        return tenant
    return checker


def assert_tenant_feature_enabled(db: Session, tenant_id: int, feature_key: str) -> None:
    """Enforce global AI kill switch, pilot allowlist, parent module hierarchy, explicit feature overrides, and default-off modules."""
    import json
    from app.core.feature_flags import (
        DEFAULT_OFF,
        PARENTS,
        is_ai_feature,
        is_global_ai_enabled,
        is_tenant_allowed_for_pilot,
    )

    if is_ai_feature(feature_key):
        if not is_global_ai_enabled():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="AI_DISABLED_GLOBAL: AI capabilities have been disabled platform-wide.",
            )
        if not is_tenant_allowed_for_pilot(tenant_id):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="AI_PILOT_RESTRICTED: AI capabilities are restricted to approved pilot tenant(s).",
            )

    parent_key = PARENTS.get(feature_key)
    if parent_key:
        assert_tenant_feature_enabled(db, tenant_id, parent_key)

    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == feature_key,
    ).first()
    if feat is not None:
        if not feat.is_enabled:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"FEATURE_DISABLED: Module '{feature_key}' is not enabled for your organization.",
            )
        return

    from app.models.tenant import Plan
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    plan = tenant.plan if tenant else None
    if not plan and tenant and tenant.plan_id:
        plan = db.query(Plan).filter(Plan.id == tenant.plan_id).first()
    plan_features = {}
    if plan and plan.features:
        try:
            plan_features = json.loads(plan.features) if isinstance(plan.features, str) else plan.features
        except (TypeError, ValueError):
            plan_features = {}
    if plan_features.get(feature_key) is True:
        return
    if feature_key in DEFAULT_OFF:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"FEATURE_DISABLED: Module '{feature_key}' is an optional add-on not active for your organization.",
        )


def has_tenant_feature(db: Optional[Session], tenant_id: Optional[int], feature_key: str) -> bool:
    """Boolean convenience check matching `assert_tenant_feature_enabled` for services, tools, and background workers."""
    if db is None or tenant_id is None:
        return False
    try:
        assert_tenant_feature_enabled(db, int(tenant_id), feature_key)
        return True
    except HTTPException:
        return False


def _trigger_quota_threshold_alert(tenant: Tenant, db: Session, threshold: int, current_count: int, max_shipments: int, month_start: datetime.datetime) -> None:
    """Dispatches in-app notification and background Celery alert for quota thresholds (80%, 95%, 100%)."""
    from app.models.notification import Notification
    from app.models.user import User

    # Deduplicate: check if an alert for this threshold was already logged this month
    already_alerted = db.query(Notification).filter(
        Notification.title.like(f"%Quota Alert ({threshold}%)%"),
        Notification.created_at >= month_start,
    ).first()

    if already_alerted:
        return

    admins = db.query(User).filter(
        User.tenant_id == tenant.id,
        User.role.in_(["admin", "superadmin"]),
        User.is_active == True,
    ).all()

    alert_type = "error" if threshold >= 100 else "warning"
    for adm in admins:
        db.add(Notification(
            user_id=adm.id,
            title=f"⚠️ Shipment Quota Alert ({threshold}%): Monthly Limit",
            message=(
                f"Your organization has utilized {current_count}/{max_shipments} ({threshold}%) of monthly shipment quota. "
                "Upgrade your plan in Organization Settings to prevent booking disruption."
            ),
            type=alert_type,
            reference_id=f"QUOTA-{threshold}",
            link="/admin/settings?tab=subscription",
        ))
    try:
        db.commit()
    except Exception:
        db.rollback()

    # Async Celery notification
    try:
        from app.tasks import task_send_quota_warning
        task_send_quota_warning.delay(tenant.id, threshold, current_count, max_shipments)
    except Exception:
        pass


def check_tenant_shipment_quota(tenant: Tenant, db: Session, additional_count: int = 1) -> None:
    """Enforce active subscription status and monthly shipment quota with 80%/95%/100% alerts."""
    if not tenant:
        return

    now = datetime.datetime.utcnow()

    # 1. Enforce Subscription Active Status & Grace Period
    if getattr(tenant, "status", None) in ("past_due", "cancelled", "expired"):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Subscription is currently {tenant.status}. Please renew your plan to continue booking shipments.",
        )

    if tenant.subscription_ends_at:
        grace_days = getattr(tenant, "grace_period_days", None) or 3
        if now > (tenant.subscription_ends_at + datetime.timedelta(days=grace_days)):
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail="Your organization subscription has expired and passed its grace period. Please renew to continue booking.",
            )

    if not tenant.plan:
        return
    max_shipments = tenant.plan.max_shipments_per_month or 0
    if max_shipments <= 0:
        return

    from app.models.shipment import Shipment
    month_start = datetime.datetime(now.year, now.month, 1)
    current_count = db.query(Shipment).filter(
        Shipment.tenant_id == tenant.id,
        Shipment.created_at >= month_start,
    ).count()

    total_projected = current_count + max(1, additional_count)
    pct = int((total_projected / max_shipments) * 100)

    # 2. Threshold warnings (80%, 95%, 100%)
    if pct >= 100:
        _trigger_quota_threshold_alert(tenant, db, 100, current_count, max_shipments, month_start)
    elif pct >= 95:
        _trigger_quota_threshold_alert(tenant, db, 95, current_count, max_shipments, month_start)
    elif pct >= 80:
        _trigger_quota_threshold_alert(tenant, db, 80, current_count, max_shipments, month_start)

    # 3. Hard Quota Enforcement Block
    if (current_count + max(1, additional_count)) > max_shipments if additional_count > 1 else current_count >= max_shipments:
        excess_msg = (
            f"Bulk booking of {additional_count} shipments would exceed your monthly plan quota "
            f"({current_count}/{max_shipments} shipments already booked). "
            if additional_count > 1 else
            f"Monthly shipment quota reached ({current_count}/{max_shipments} shipments used). "
        )
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"{excess_msg}Please upgrade your organization plan to continue booking."
            ),
        )


def check_tenant_user_quota(tenant: Tenant, db: Session) -> None:
    """Enforce plan staff user limit."""
    if not tenant or not tenant.plan:
        return
    max_users = tenant.plan.max_users or 0
    if max_users <= 0:
        return

    current_count = db.query(User).filter(
        User.tenant_id == tenant.id,
        User.role.in_(["admin", "manager", "staff", "driver", "operator"]),
        User.is_active == True,
    ).count()

    if current_count >= max_users:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=(
                f"Staff user account limit reached ({current_count}/{max_users} users active). "
                "Please upgrade your organization plan to invite more staff members."
            ),
        )


def check_tenant_customer_quota(tenant: Tenant, db: Session) -> None:
    """Enforce the tenant's total customer account cap before creating a customer.

    Locking the tenant row serializes concurrent registrations on databases
    that support row locks so two simultaneous signups cannot both consume the
    last available slot.
    """
    if not tenant or not tenant.plan:
        return
    limit = tenant.plan.max_customers or 0
    if limit <= 0:
        return

    locked_tenant = db.query(Tenant).filter(Tenant.id == tenant.id).with_for_update().first()
    if not locked_tenant:
        return
    current_count = db.query(User).filter(
        User.tenant_id == tenant.id,
        User.role == "customer",
    ).count()
    if current_count >= limit:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Customer account limit reached ({current_count}/{limit}). Please upgrade your organization plan to continue.",
        )
