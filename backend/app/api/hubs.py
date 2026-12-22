from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, case, func, or_
from sqlalchemy.orm import Session, selectinload
from typing import List, Optional
import datetime

from app.core.deps import get_db, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.core.rbac import (
    require_permission,
    require_hub_access,
    can_grant_role,
    can_manage_user,
)
from app.core.security import (
    get_password_hash,
    validate_password_strength,
    PasswordStrengthError,
)
from app.core.timeutils import ist_today_start_utc
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.notification import Notification
from app.models.manifest import Manifest, ManifestItem
from app.schemas.hub import (
    HubOut,
    HubDetailOut,
    HubCreate,
    HubUpdate,
    HubStaffAssign,
    HubBulkStaffAssign,
    HubBulkStaffUnassign,
    HubStaffCreate,
    HubShipmentAssign,
    HubBulkShipmentAssign,
    HubMergeRequest,
    HubMergePreviewOut,
    HubMergeOut,
    HubMergeLogOut,
    HubStatsOut,
    HubHandoverIn,
    HubDispatchIn,
    HubDispatchOut,
    HubRiderAssignIn,
    HubAutoDispatchOut,
    HubInventoryScanIn,
    HubInventoryItemOut,
    HubInventoryListOut,
    HubInventoryReconcileIn,
    HubInventoryReconcileOut,
    HubBagRecordOut,
    HubHandoverCreateIn,
    HubHandoverAcknowledgeIn,
    HubHandoverRejectIn,
    HubHandoverOut,
    HubDispatchHallCreateIn,
    HubDispatchHallOut,
    HubDispatchLaneCreateIn,
    HubDispatchLaneUpdateIn,
    HubDispatchLaneOut,
    HubDispatchFloorOut,
    HubLaneStageIn,
    HubLaneStageOut,
    HubLaneConfirmDispatchIn,
    HubStaffShiftCreateIn,
    HubStaffShiftActionIn,
    HubStaffShiftOut,
    HubStaffTransferIn,
    HubReportMetricsOut,
    HubNetworkReportsOut,
    HubStatusUpdateIn,
    HubCapacityOut,
    HubOperationalSummaryOut,
    HubMergeValidationOut,
    HubInventoryExceptionIn,
    HubInventoryDetailOut,
    HubInventoryAgingReportOut,
    HubDispatchHallUpdateIn,
    HubStaffAssignmentUpdateIn,
    HubHandoverDispatchIn,
)
from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut
from app.models.hub_operations import HubMergeLog
from app.services import (
    audit_service,
    assignment_alert_service,
    hub_dispatch_service,
    hub_handover_service,
    hub_inventory_service,
    hub_merge_service,
    hub_report_service,
    hub_service,
)
from app.services.document_service import check_shipment_has_kyc
from app.services.status_guard import check_advancement_prerequisites
from app.api.admin import VALID_ROLES

router = APIRouter(
    prefix="/hubs",
    tags=["hubs"],
    dependencies=[Depends(require_tenant_feature("ops_hubs"))],
)

# A hub_manager may only ever create/assign field roster accounts, never
# admin-or-above roles — a hub roster shouldn't include crm/finance/ops
# accounts. This is stricter than the general can_grant_role rank check.
HUB_MANAGER_CREATABLE_ROLES = {
    "pickup_executive",
    "driver",
    "sorting_staff",
    "dispatch_staff",
}


def _get_hub_or_404(db: Session, hub_id: int, tenant_id: int) -> Hub:
    hub = db.query(Hub).filter(Hub.id == hub_id, Hub.tenant_id == tenant_id).first()
    if not hub:
        raise HTTPException(status_code=404, detail="Hub not found")
    return hub


def _shipment_to_admin_out(s: Shipment) -> ShipmentAdminOut:
    data = ShipmentAdminOut.model_validate(s)
    if s.customer:
        data.user_email = s.customer.email
    data.has_kyc = check_shipment_has_kyc(s)
    return data


def _calculate_hub_stats(db: Session, hub_id: int, tenant_id: int) -> HubStatsOut:
    today_start = ist_today_start_utc()

    row = (
        db.query(
            func.count(Shipment.id).label("total"),
            func.sum(
                case(
                    (
                        or_(
                            Shipment.created_at >= today_start,
                            and_(
                                Shipment.status.in_(
                                    ["picked_up", "received_hub", "in_transit", "delivered"]
                                ),
                                Shipment.updated_at >= today_start,
                            ),
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("pickups_today"),
            func.sum(
                case(
                    (
                        and_(
                            Shipment.status == "received_hub",
                            Shipment.updated_at >= today_start,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("inwarded_today"),
            func.sum(
                case(
                    (
                        and_(
                            Shipment.status == "delivered",
                            Shipment.updated_at >= today_start,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("delivered_today"),
            func.sum(
                case(
                    (
                        Shipment.status.in_(
                            ["received_hub", "weight_verified", "processing"]
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("in_hub_count"),
            func.sum(
                case(
                    (
                        Shipment.status.in_(
                            ["booked", "pending", "confirmed", "pickup_assigned"]
                        ),
                        1,
                    ),
                    else_=0,
                )
            ).label("pending_pickups"),
            func.sum(
                case(
                    (
                        and_(
                            func.lower(Shipment.payment_mode).in_(["cash", "cod"]),
                            or_(
                                Shipment.payment_status == "paid",
                                Shipment.status.in_(
                                    ["received_hub", "in_transit", "delivered"]
                                ),
                            ),
                        ),
                        func.coalesce(Shipment.total_price, 0.0),
                    ),
                    else_=0.0,
                )
            ).label("cash_collected"),
            func.sum(
                case(
                    (
                        and_(
                            func.lower(Shipment.payment_mode).in_(["cash", "cod"]),
                            Shipment.payment_status != "paid",
                            ~Shipment.status.in_(
                                ["received_hub", "in_transit", "delivered"]
                            ),
                        ),
                        func.coalesce(Shipment.total_price, 0.0),
                    ),
                    else_=0.0,
                )
            ).label("cash_pending"),
        )
        .filter(Shipment.hub_id == hub_id, Shipment.tenant_id == tenant_id)
        .first()
    )

    staff_row = (
        db.query(
            func.count(User.id).label("staff_count"),
            func.sum(case((User.is_active == True, 1), else_=0)).label("active_staff"),  # noqa: E712
        )
        .filter(User.hub_id == hub_id, User.tenant_id == tenant_id)
        .first()
    )

    return HubStatsOut(
        total_shipments=int(row.total or 0) if row else 0,
        pickups_today=int(row.pickups_today or 0) if row else 0,
        inwarded_today=int(row.inwarded_today or 0) if row else 0,
        delivered_today=int(row.delivered_today or 0) if row else 0,
        in_hub_count=int(row.in_hub_count or 0) if row else 0,
        pending_pickups=int(row.pending_pickups or 0) if row else 0,
        staff_count=int(staff_row.staff_count or 0) if staff_row else 0,
        active_staff_count=int(staff_row.active_staff or 0) if staff_row else 0,
        cash_collected_today=round(float(row.cash_collected or 0.0), 2) if row else 0.0,
        cash_pending=round(float(row.cash_pending or 0.0), 2) if row else 0.0,
    )


@router.get("", response_model=List[HubOut])
def list_hubs(
    is_active: Optional[bool] = None,
    hub_type: Optional[str] = None,
    city: Optional[str] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List hubs for the current tenant with optional filters & pagination.

    A hub_manager only ever sees their own hub (the hubs.view permission
    grant is role-wide and can't express "only their own", so it's narrowed
    here). An unassigned hub_manager sees an empty list, not an error.
    """
    hub_rows = hub_service.list_hubs(
        db,
        tenant_id=tenant_id,
        is_active=is_active,
        hub_type=hub_type,
        city=city,
        search=search,
        skip=skip,
        limit=limit,
    )
    if current_user.role in ("hub_manager", "sorting_staff", "dispatch_staff"):
        if current_user.hub_id is None:
            return []
        hub_rows = [h for h in hub_rows if h.id == current_user.hub_id]

    staff_counts = dict(
        db.query(User.hub_id, func.count(User.id))
        .filter(User.tenant_id == tenant_id, User.hub_id.isnot(None))
        .group_by(User.hub_id)
        .all()
    )
    mgr_ids = list({h.manager_id for h in hub_rows if h.manager_id})
    mgr_map: dict[int, str] = {}
    if mgr_ids:
        for mid, fname, email in (
            db.query(User.id, User.full_name, User.email)
            .filter(User.id.in_(mgr_ids))
            .all()
        ):
            mgr_map[mid] = fname or email

    out = []
    for hub in hub_rows:
        item = HubOut.model_validate(hub)
        item.staff_count = staff_counts.get(hub.id, 0)
        item.manager_name = mgr_map.get(hub.manager_id) if hub.manager_id else None
        out.append(item)
    return out


@router.get("/observability/metrics")
def get_hub_observability_metrics_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return live tenant-scoped Hub, Handover, Inventory, Dispatch & Crew operational metrics & alert status."""
    from app.core.hub_observability import collect_hub_operational_metrics

    return collect_hub_operational_metrics(db, tenant_id=tenant_id)


@router.get("/observability/health")
def get_hub_observability_health_endpoint(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Return sanitized subsystem health status for Hub Management dependencies."""
    from app.core.hub_observability import check_hub_subsystem_health

    return check_hub_subsystem_health(db, tenant_id=tenant_id)


@router.get("/reports/network", response_model=HubNetworkReportsOut)
def get_network_hub_reports_endpoint(
    days: int = Query(7, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Aggregated operational, inventory-aging, handover, dispatch, and crew KPIs across hubs."""
    return hub_report_service.build_network_hub_reports(
        db, tenant_id=tenant_id, current_user=current_user, days=days
    )


@router.get("/{hub_id}/reports", response_model=HubReportMetricsOut)
def get_single_hub_report_endpoint(
    hub_id: int,
    days: int = Query(7, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_report_service.build_single_hub_report(
        db, tenant_id=tenant_id, hub=hub, days=days
    )


@router.get("/{hub_id}/reports/{section}")
def get_hub_report_section_endpoint(
    hub_id: int,
    section: str,
    days: int = Query(7, ge=1, le=90),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Granular hub report views: dashboard, operational, inventory, handover, dispatch, staff, performance."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    dispatch_map = {
        "dashboard": hub_report_service.get_hub_dashboard_summary,
        "operational": hub_report_service.get_hub_operational_report,
        "inventory": hub_report_service.get_hub_inventory_report,
        "handover": hub_report_service.get_hub_handover_report,
        "dispatch": hub_report_service.get_hub_dispatch_report,
        "staff": hub_report_service.get_hub_staff_report,
        "performance": hub_report_service.get_hub_performance_report,
    }
    fn = dispatch_map.get(section.strip().lower())
    if not fn:
        raise HTTPException(
            status_code=404,
            detail=f"Unknown hub report section '{section}'. Allowed: {', '.join(dispatch_map.keys())}.",
        )
    return fn(db, tenant_id=tenant_id, hub=hub, days=days)


@router.get("/{hub_id}/capacity", response_model=HubCapacityOut)
def get_hub_capacity_endpoint(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_service.get_hub_capacity(db, tenant_id=tenant_id, hub_id=hub.id)


@router.get("/{hub_id}/operational-summary", response_model=HubOperationalSummaryOut)
def get_hub_operational_summary_endpoint(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_service.get_hub_operational_summary(
        db, tenant_id=tenant_id, hub_id=hub.id
    )


@router.get("/{hub_id}", response_model=HubDetailOut)
def get_hub(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    staff = (
        db.query(User).filter(User.hub_id == hub.id, User.tenant_id == tenant_id).all()
    )
    staff_ids = [u.id for u in staff]
    shipments_filter = [Shipment.hub_id == hub.id]
    if staff_ids:
        shipments_filter.append(
            and_(Shipment.hub_id.is_(None), Shipment.assigned_rider_id.in_(staff_ids))
        )

    shipments = (
        db.query(Shipment)
        .options(
            selectinload(Shipment.customer).selectinload(User.kyc_documents),
            selectinload(Shipment.documents),
            selectinload(Shipment.tracking_events),
        )
        .filter(Shipment.tenant_id == tenant_id, or_(*shipments_filter))
        .order_by(Shipment.created_at.desc())
        .limit(200)
        .all()
    )

    base = HubOut.model_validate(hub).model_dump()
    base["manager_name"] = hub_service.serialize_hub_out_extras(db, hub)["manager_name"]
    base["staff"] = [UserOut.model_validate(u) for u in staff]
    base["staff_count"] = len(staff)
    base["shipments"] = [_shipment_to_admin_out(s) for s in shipments]
    base["stats"] = _calculate_hub_stats(db, hub.id, tenant_id)
    return HubDetailOut(**base)


@router.get("/{hub_id}/stats", response_model=HubStatsOut)
def get_hub_stats(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return _calculate_hub_stats(db, hub.id, tenant_id)


@router.get("/{hub_id}/assignable-staff", response_model=List[UserOut])
def list_assignable_staff(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Staff/rider users in this tenant that `current_user` could assign into
    this hub — backs the "Assign Existing" dropdown. Excludes customer accounts,
    anyone already on this hub's roster, and anyone who outranks the caller."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    candidates = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active == True,  # noqa: E712
            User.role != "customer",
            User.hub_id.is_(None),
        )
        .order_by(User.full_name, User.email)
        .all()
    )
    eligible = [u for u in candidates if can_manage_user(current_user, u)]
    if current_user.role == "hub_manager":
        eligible = [u for u in eligible if u.role in HUB_MANAGER_CREATABLE_ROLES]
    return eligible


@router.get("/{hub_id}/assignable-shipments", response_model=List[ShipmentAdminOut])
def list_assignable_shipments(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List active shipments in this tenant that can be assigned or moved to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    candidates = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            or_(Shipment.hub_id.is_(None), Shipment.hub_id != hub.id),
            ~Shipment.status.in_(["delivered", "cancelled"]),
        )
        .order_by(Shipment.created_at.desc())
        .limit(100)
        .all()
    )
    return [_shipment_to_admin_out(s) for s in candidates]


@router.post("", response_model=HubOut, status_code=201)
def create_hub(
    body: HubCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = hub_service.create_hub_record(
        db, tenant_id=tenant_id, actor=current_user, body=body
    )
    out = HubOut.model_validate(hub)
    out.manager_name = hub_service.serialize_hub_out_extras(db, hub)["manager_name"]
    return out


@router.patch("/{hub_id}", response_model=HubOut)
def update_hub(
    hub_id: int,
    body: HubUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    updated = hub_service.update_hub_record(
        db, tenant_id=tenant_id, hub=hub, actor=current_user, body=body
    )
    out = HubOut.model_validate(updated)
    out.manager_name = hub_service.serialize_hub_out_extras(db, updated)["manager_name"]
    return out


@router.patch("/{hub_id}/status", response_model=HubOut)
def change_hub_status_endpoint(
    hub_id: int,
    body: HubStatusUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    updated = hub_service.change_hub_status(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        is_active=body.is_active,
        actor=current_user,
        reason=body.reason,
    )
    out = HubOut.model_validate(updated)
    out.manager_name = hub_service.serialize_hub_out_extras(db, updated)["manager_name"]
    return out


@router.delete("/{hub_id}", status_code=204)
def deactivate_hub(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Soft-delete: marks the hub inactive rather than deleting the row."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    hub_service.deactivate_hub_record(
        db, tenant_id=tenant_id, hub=hub, actor=current_user
    )
    return None


@router.post("/{hub_id}/merge/validate", response_model=HubMergeValidationOut)
def validate_merge_hub_endpoint(
    hub_id: int,
    body: HubMergeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    source_hub = _get_hub_or_404(db, hub_id, tenant_id)
    target_hub = _get_hub_or_404(db, body.target_hub_id, tenant_id)
    require_hub_access(current_user, source_hub.id, manage=True)
    return hub_merge_service.validate_hub_merge(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        req=body,
    )


@router.post("/{hub_id}/merge/preview", response_model=HubMergePreviewOut)
def preview_merge_hub(
    hub_id: int,
    body: HubMergeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Non-mutating hub merge dependency inspection with blockers, counts & confirmation token."""
    source_hub = _get_hub_or_404(db, hub_id, tenant_id)
    target_hub = _get_hub_or_404(db, body.target_hub_id, tenant_id)
    require_hub_access(current_user, source_hub.id, manage=True)
    return hub_merge_service.preview_hub_merge(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        actor=current_user,
        req=body,
    )


@router.post("/{hub_id}/merge", response_model=HubMergeOut)
def merge_hub(
    hub_id: int,
    body: HubMergeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Consolidate staff & open shipments into target hub while preserving closed historical records."""
    source_hub = _get_hub_or_404(db, hub_id, tenant_id)
    target_hub = _get_hub_or_404(db, body.target_hub_id, tenant_id)
    require_hub_access(current_user, source_hub.id, manage=True)
    res = hub_merge_service.execute_hub_merge(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        actor=current_user,
        req=body,
    )
    out = HubMergeOut.model_validate(res["target_hub"])
    out.manager_name = hub_service.serialize_hub_out_extras(db, res["target_hub"])[
        "manager_name"
    ]
    out.merge_log_id = res["merge_log_id"]
    out.staff_transferred = res["staff_transferred"]
    out.shipments_transferred = res["shipments_transferred"]
    out.closed_shipments_preserved = res["closed_shipments_preserved"]
    out.rider_apps_transferred = res["rider_apps_transferred"]
    return out


@router.post("/{hub_id}/merge/resume")
def resume_hub_merge_endpoint(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Idempotently complete/recover a partial or consolidated hub merge."""
    source_hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, source_hub.id, manage=True)
    return hub_merge_service.resume_failed_hub_merge(
        db, tenant_id=tenant_id, source_hub=source_hub, actor=current_user
    )


@router.get("/{hub_id}/merge/history", response_model=List[HubMergeLogOut])
def list_hub_merge_history(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return (
        db.query(HubMergeLog)
        .filter(
            HubMergeLog.tenant_id == tenant_id,
            (
                (HubMergeLog.source_hub_id == hub.id)
                | (HubMergeLog.target_hub_id == hub.id)
            ),
        )
        .order_by(HubMergeLog.created_at.desc())
        .all()
    )


@router.post("/{hub_id}/staff", response_model=UserOut)
def assign_staff_to_hub(
    hub_id: int,
    body: HubStaffAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    target = (
        db.query(User)
        .filter(User.id == body.user_id, User.tenant_id == tenant_id)
        .first()
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    if not can_manage_user(current_user, target):
        raise HTTPException(
            status_code=403, detail="You are not permitted to reassign this user."
        )

    if (
        current_user.role == "hub_manager"
        and target.role not in HUB_MANAGER_CREATABLE_ROLES
    ):
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only assign pickup_executive or driver accounts.",
        )

    if target.hub_id is not None and target.hub_id != hub.id:
        existing_hub = (
            db.query(Hub)
            .filter(Hub.id == target.hub_id, Hub.tenant_id == tenant_id)
            .first()
        )
        hub_name = existing_hub.name if existing_hub else "another hub"
        raise HTTPException(
            status_code=400,
            detail=f"Staff member {target.full_name or target.email} is already assigned to {hub_name}. A staff member can only be assigned to one hub at a time. Please unassign them first.",
        )

    target.hub_id = hub.id
    db.add(
        Notification(
            user_id=target.id,
            title="Assigned to Hub",
            message=f"You have been assigned to {hub.name} ({hub.code or 'Hub'}).",
            type="system",
        )
    )
    db.commit()
    db.refresh(target)
    audit_service.record(
        db,
        action="hub.staff.assign",
        actor=current_user,
        entity_type="user",
        entity_id=target.id,
        new_value={"hub_id": hub.id},
        commit=True,
    )
    return target


@router.post("/{hub_id}/staff/bulk-assign", response_model=List[UserOut])
def bulk_assign_staff_to_hub(
    hub_id: int,
    body: HubBulkStaffAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    targets = (
        db.query(User)
        .filter(User.id.in_(body.user_ids), User.tenant_id == tenant_id)
        .all()
    )
    assigned = []
    for target in targets:
        if not can_manage_user(current_user, target):
            continue
        if (
            current_user.role == "hub_manager"
            and target.role not in HUB_MANAGER_CREATABLE_ROLES
        ):
            continue
        if target.hub_id is not None and target.hub_id != hub.id:
            continue
        target.hub_id = hub.id
        db.add(
            Notification(
                user_id=target.id,
                title="Assigned to Hub",
                message=f"You have been assigned to {hub.name} ({hub.code or 'Hub'}).",
                type="system",
            )
        )
        assigned.append(target)

    db.commit()
    return assigned


@router.delete("/{hub_id}/staff/{user_id}", response_model=UserOut)
def unassign_staff_from_hub(
    hub_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    target = (
        db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    )
    if not target or target.hub_id != hub.id:
        raise HTTPException(
            status_code=404, detail="This user is not assigned to this hub"
        )
    if not can_manage_user(current_user, target):
        raise HTTPException(
            status_code=403, detail="You are not permitted to reassign this user."
        )

    target.hub_id = None
    db.commit()
    db.refresh(target)
    audit_service.record(
        db,
        action="hub.staff.unassign",
        actor=current_user,
        entity_type="user",
        entity_id=target.id,
        old_value={"hub_id": hub.id},
        commit=True,
    )
    return target


@router.post("/{hub_id}/staff/bulk-unassign", response_model=List[UserOut])
def bulk_unassign_staff_from_hub(
    hub_id: int,
    body: HubBulkStaffUnassign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    targets = (
        db.query(User)
        .filter(
            User.id.in_(body.user_ids),
            User.hub_id == hub.id,
            User.tenant_id == tenant_id,
        )
        .all()
    )
    unassigned = []
    for target in targets:
        if not can_manage_user(current_user, target):
            continue
        target.hub_id = None
        unassigned.append(target)

    db.commit()
    return unassigned


@router.post("/{hub_id}/staff/create", response_model=UserOut, status_code=201)
def create_hub_staff(
    hub_id: int,
    body: HubStaffCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a brand-new staff/rider account scoped directly to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)

    if body.role not in VALID_ROLES:
        raise HTTPException(
            status_code=422,
            detail="Unknown role '{0}'. Allowed: {1}.".format(
                body.role, ", ".join(sorted(VALID_ROLES))
            ),
        )
    if (
        current_user.role == "hub_manager"
        and body.role not in HUB_MANAGER_CREATABLE_ROLES
    ):
        raise HTTPException(
            status_code=403,
            detail="Hub managers may only create pickup_executive or driver accounts.",
        )
    if not can_grant_role(current_user, body.role):
        raise HTTPException(
            status_code=403,
            detail="You are not permitted to grant the role '{0}'.".format(body.role),
        )

    if body.role in ("pickup_executive", "driver") and not (body.phone or "").strip():
        raise HTTPException(
            status_code=422,
            detail="A phone number is required for pickup executives and riders.",
        )

    email = body.email.lower().strip()
    existing = (
        db.query(User).filter(User.tenant_id == tenant_id, User.email == email).first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    try:
        validate_password_strength(body.password)
    except PasswordStrengthError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    user = User(
        email=email,
        hashed_password=get_password_hash(body.password),
        full_name=body.full_name,
        phone=body.phone,
        role=body.role,
        tenant_id=tenant_id,
        hub_id=hub.id,
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    audit_service.record(
        db,
        action="hub.staff.create",
        actor=current_user,
        entity_type="user",
        entity_id=user.id,
        new_value={"email": user.email, "role": user.role, "hub_id": hub.id},
    )
    db.commit()
    db.refresh(user)
    return user


@router.post("/{hub_id}/shipments", response_model=ShipmentAdminOut)
def assign_shipment_to_hub(
    hub_id: int,
    body: HubShipmentAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Assign a single shipment to this hub by shipment_id or booking_number."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if body.shipment_id:
        query = query.filter(Shipment.id == body.shipment_id)
    elif body.booking_number:
        query = query.filter(Shipment.booking_number == body.booking_number.strip())
    else:
        raise HTTPException(
            status_code=400, detail="Either shipment_id or booking_number is required."
        )

    shipment = query.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    before = assignment_alert_service.snapshot_assignment(shipment)
    shipment.hub_id = hub.id
    shipment.updated_at = datetime.datetime.utcnow()
    assignment_alert_service.record_assignment_change(
        db, shipment, before, "hub_assign", current_user
    )
    assignment_alert_service.queue_assignment_check(db, shipment, source="hub_assign")
    db.commit()
    db.refresh(shipment)

    audit_service.record(
        db,
        action="hub.shipment.assign",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={"hub_id": hub.id, "booking_number": shipment.booking_number},
        commit=True,
    )
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/shipments/assign", response_model=ShipmentAdminOut)
def assign_rider_to_hub_shipment(
    hub_id: int,
    body: HubRiderAssignIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Hub Manager / Ops assignment: assign an on-duty pickup executive to a shipment."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if body.shipment_id:
        query = query.filter(Shipment.id == body.shipment_id)
    elif body.booking_number:
        query = query.filter(Shipment.booking_number == body.booking_number.strip())
    else:
        raise HTTPException(
            status_code=400, detail="Either shipment_id or booking_number is required."
        )

    shipment = query.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    rider_id = body.rider_id or body.user_id
    if not rider_id:
        raise HTTPException(
            status_code=400, detail="rider_id (or user_id) is required."
        )

    rider = (
        db.query(User)
        .filter(
            User.id == rider_id,
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(["pickup_executive", "driver"]),
        )
        .first()
    )
    if not rider:
        raise HTTPException(
            status_code=404,
            detail="Eligible active pickup executive or driver not found.",
        )

    if rider.hub_id and rider.hub_id != hub.id and current_user.role == "hub_manager":
        raise HTTPException(
            status_code=403, detail="Cannot assign a rider mapped to another hub."
        )

    check_advancement_prerequisites(db, shipment, "pickup_assigned")

    before = assignment_alert_service.snapshot_assignment(shipment)
    shipment.hub_id = hub.id
    shipment.assigned_rider_id = rider.id
    shipment.assigned_at = datetime.datetime.utcnow()
    shipment.status = "pickup_assigned"
    shipment.assignment_pending_reason = None
    shipment.updated_at = datetime.datetime.utcnow()

    db.add(
        TrackingEvent(
            shipment_id=shipment.id,
            status="pickup_assigned",
            title="Pickup Executive Assigned",
            source=f"Hub Manager ({current_user.full_name or current_user.email})",
            location=hub.city or shipment.sender_city or "India",
            description=f"Assigned to {rider.full_name or rider.email} by Hub Manager.",
            timestamp=datetime.datetime.utcnow(),
        )
    )

    try:
        from app.services.notification_service import send_rider_assigned_notification

        send_rider_assigned_notification(
            shipment.sender_phone,
            shipment.booking_number,
            rider.full_name or "Rider",
            rider.phone,
            tenant_id=shipment.tenant_id,
        )
    except Exception:
        pass

    assignment_alert_service.record_assignment_change(
        db, shipment, before, "hub_assign_rider", current_user
    )
    assignment_alert_service.queue_assignment_check(
        db, shipment, source="hub_assign_rider"
    )
    audit_service.record(
        db,
        action="hub.shipment.assign_rider",
        actor=current_user,
        entity_type="shipment",
        entity_id=shipment.id,
        new_value={
            "hub_id": hub.id,
            "rider_id": rider.id,
            "booking_number": shipment.booking_number,
        },
        commit=True,
    )
    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.get("/{hub_id}/queue/unassigned", response_model=List[ShipmentAdminOut])
def get_hub_unassigned_queue(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List shipments assigned to this hub that are awaiting rider dispatch."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)

    unassigned = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(["booked", "pending"]),
        )
        .order_by(Shipment.created_at.asc())
        .all()
    )
    return [_shipment_to_admin_out(s) for s in unassigned]


@router.post("/{hub_id}/auto-dispatch", response_model=HubAutoDispatchOut)
def trigger_hub_auto_dispatch(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Bulk auto-dispatch: automatically assigns all pending unassigned shipments in this hub to optimal riders."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    from app.services.shipment_service import assign_rider_for_hub

    unassigned = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == hub.id,
            Shipment.assigned_rider_id.is_(None),
            Shipment.status.in_(["booked", "pending"]),
        )
        .order_by(Shipment.created_at.asc())
        .all()
    )

    assigned_list = []
    failed_count = 0
    for s in unassigned:
        rider = assign_rider_for_hub(db, hub, s)
        if rider:
            assigned_list.append(s)
        else:
            failed_count += 1

    db.commit()
    return HubAutoDispatchOut(
        hub_id=hub.id,
        hub_name=hub.name,
        total_evaluated=len(unassigned),
        assigned_count=len(assigned_list),
        pending_count=failed_count,
        assigned_shipments=[_shipment_to_admin_out(s) for s in assigned_list],
    )


@router.post("/{hub_id}/shipments/bulk-assign", response_model=List[ShipmentAdminOut])
def bulk_assign_shipments_to_hub(
    hub_id: int,
    body: HubBulkShipmentAssign,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Bulk assign shipments to this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    conditions = []
    if body.shipment_ids:
        conditions.append(Shipment.id.in_(body.shipment_ids))
    if body.booking_numbers:
        conditions.append(
            Shipment.booking_number.in_([b.strip() for b in body.booking_numbers])
        )

    if not conditions:
        raise HTTPException(
            status_code=400, detail="Provide shipment_ids or booking_numbers."
        )

    shipments = (
        db.query(Shipment)
        .filter(Shipment.tenant_id == tenant_id, or_(*conditions))
        .all()
    )
    for s in shipments:
        s.hub_id = hub.id
        s.updated_at = datetime.datetime.utcnow()

    db.commit()
    return [_shipment_to_admin_out(s) for s in shipments]


@router.delete("/{hub_id}/shipments/{shipment_id}", response_model=ShipmentAdminOut)
def unassign_shipment_from_hub(
    hub_id: int,
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Unassign a shipment from this hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    shipment = (
        db.query(Shipment)
        .filter(
            Shipment.id == shipment_id,
            Shipment.hub_id == hub.id,
            Shipment.tenant_id == tenant_id,
        )
        .first()
    )
    if not shipment:
        raise HTTPException(
            status_code=404, detail="Shipment not assigned to this hub."
        )

    shipment.hub_id = None
    shipment.updated_at = datetime.datetime.utcnow()
    from app.services.assignment_alert_service import queue_assignment_check

    queue_assignment_check(db, shipment, source="hub_unassign")
    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/handover", response_model=ShipmentAdminOut)
@router.post("/{hub_id}/inward", response_model=ShipmentAdminOut)
def record_hub_handover(
    hub_id: int,
    body: HubHandoverIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Verify pickup evidence photos, capture hub handover photo, and record parcel inward."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    query = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if body.shipment_id:
        query = query.filter(Shipment.id == body.shipment_id)
    elif body.booking_number:
        query = query.filter(Shipment.booking_number == body.booking_number.strip())
    else:
        raise HTTPException(
            status_code=400, detail="Either shipment_id or booking_number is required."
        )

    shipment = query.first()
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    target_status = (
        "weight_verified"
        if (body.verified_scale_weight and body.verified_scale_weight > 0)
        else "received_hub"
    )
    from app.services.shipment_service import validate_status_transition

    validate_status_transition(shipment.status, target_status)
    # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
    check_advancement_prerequisites(db, shipment, target_status)

    now = datetime.datetime.utcnow()
    shipment.status = target_status
    shipment.hub_id = hub.id

    if body.verified_scale_weight and body.verified_scale_weight > 0:
        booked_w = float(shipment.chargeable_weight or shipment.actual_weight or 1.0)
        divergence_pct = round(
            abs(body.verified_scale_weight - booked_w) / booked_w * 100.0, 2
        )
        shipment.verified_scale_weight = body.verified_scale_weight
        shipment.actual_weight = body.verified_scale_weight
        shipment.weight_mismatch_pct = divergence_pct

        if body.verified_scale_weight > booked_w * 1.10:
            from app.models.cash import Exception_

            detail_msg = f"Inward scale weight ({body.verified_scale_weight:.2f} kg) exceeds booked weight ({booked_w:.2f} kg) by {divergence_pct}%."
            if body.discrepancy_action:
                detail_msg += f" Action: {body.discrepancy_action}. Reason: {body.discrepancy_reason or 'Ops confirmed'}"
            db.add(
                Exception_(
                    exception_type="weight_mismatch",
                    severity="medium",
                    shipment_id=shipment.id,
                    title=f"Weight Mismatch on {shipment.booking_number}",
                    detail=detail_msg,
                )
            )

    photo_url = body.package_photo_url or body.handover_photo_url
    if photo_url:
        shipment.handover_photo_url = photo_url
        shipment.package_photo_url = photo_url

    if body.hub_notes or body.seal_number or body.discrepancy_action:
        note_str = f"[Hub Handover at {hub.name}] "
        if body.seal_number:
            note_str += f"Seal #{body.seal_number}. "
        if body.discrepancy_action:
            note_str += f"Discrepancy: {body.discrepancy_action}. "
        if body.hub_notes:
            note_str += f"{body.hub_notes}. "
        shipment.pickup_notes = f"{shipment.pickup_notes + ' · ' if shipment.pickup_notes else ''}{note_str.strip()}"

    shipment.updated_at = now

    desc_parts = [
        f"Physical parcel handover verified by {current_user.full_name or current_user.email}."
    ]
    if body.verified_scale_weight:
        desc_parts.append(
            f"Calibrated Scale Weight: {body.verified_scale_weight:.2f} kg."
        )
    if body.seal_number:
        desc_parts.append(f"Security Seal #{body.seal_number}.")
    if body.hub_notes:
        desc_parts.append(body.hub_notes)

    db.add(
        TrackingEvent(
            shipment_id=shipment.id,
            status=target_status,
            title=f"Weight Verified & Inwarded at {hub.name}"
            if target_status == "weight_verified"
            else f"Received at {hub.name}",
            location=f"{hub.name} ({hub.city or 'Hub'})",
            source="Hub Operations",
            description=" ".join(desc_parts),
            timestamp=now,
        )
    )

    from app.services.release_service import evaluate_release_gate

    evaluate_release_gate(db, shipment)

    hub_inventory_service.record_inward_custody(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        shipment=shipment,
        scanner=current_user,
        notes=body.hub_notes,
        scan_type="inward",
        commit=False,
    )

    db.commit()
    db.refresh(shipment)
    return _shipment_to_admin_out(shipment)


@router.post("/{hub_id}/dispatch", response_model=HubDispatchOut)
def dispatch_hub_shipments(
    hub_id: int,
    body: HubDispatchIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Dispatch in-hub parcels to 3PL carriers, linehaul inter-hub transfers, or local drivers."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)

    if not body.shipment_ids:
        raise HTTPException(
            status_code=400, detail="No shipments selected for dispatch."
        )

    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.id.in_(body.shipment_ids),
            Shipment.tenant_id == tenant_id,
        )
        .all()
    )

    if not shipments or len(shipments) != len(set(body.shipment_ids)):
        raise HTTPException(
            status_code=404, detail="One or more shipments not found in this tenant."
        )
    non_dispatchable_statuses = {
        "dispatched",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "cancelled",
        "return_to_origin",
    }
    for s in shipments:
        if s.hub_id is not None and s.hub_id != hub.id:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} belongs to Hub #{s.hub_id}, not '{hub.name}'.",
            )
        if (s.status or "").lower() in non_dispatchable_statuses:
            raise HTTPException(
                status_code=409,
                detail=f"Shipment {s.booking_number} is already in status '{s.status}' and cannot be dispatched again.",
            )

    if body.dispatch_type == "inter_hub" and not body.destination_hub_id:
        raise HTTPException(
            status_code=400,
            detail="destination_hub_id is required for inter_hub dispatch.",
        )

    now = datetime.datetime.utcnow()
    manifest_str = (
        body.manifest_no
        or f"HUB-DISP-{hub.code or hub.id}-{datetime.date.today().strftime('%Y%m%d')}"
    )
    dispatched_shipments = []

    dest_hub = None
    if body.dispatch_type == "inter_hub" and body.destination_hub_id:
        dest_hub = (
            db.query(Hub)
            .filter(Hub.id == body.destination_hub_id, Hub.tenant_id == tenant_id)
            .first()
        )
        if not dest_hub:
            raise HTTPException(
                status_code=404, detail="Destination hub not found in this tenant."
            )
        if dest_hub.id == hub.id:
            raise HTTPException(
                status_code=400,
                detail="Cannot dispatch inter_hub transfer to the same hub.",
            )

    for s in shipments:
        target_status = (
            "out_for_delivery" if body.dispatch_type == "last_mile" else "dispatched"
        )
        # ── Strict Universal Advancement Guard (Address, KYC, and Payment Prerequisites) ──
        check_advancement_prerequisites(db, s, target_status)
        s.status = target_status
        s.updated_at = now

        if body.carrier_name:
            s.courier_name = body.carrier_name
        if body.carrier_awb and body.carrier_awb.strip():
            s.carrier_awb = body.carrier_awb.strip()
        if body.driver_id and body.dispatch_type == "last_mile":
            s.assigned_rider_id = body.driver_id
        # Inter-hub transfers keep Shipment.hub_id on source hub until destination hub acknowledges arrival!

        # Detailed tracking event description
        if body.dispatch_type == "3pl_carrier":
            active_carrier_awb = (
                body.carrier_awb.strip()
                if (body.carrier_awb and body.carrier_awb.strip())
                else s.carrier_awb
            )
            desc = f"Handed over from {hub.name} to {body.carrier_name or 'Linehaul Carrier'} under Manifest #{manifest_str}."
            if active_carrier_awb:
                desc += f" 3PL Tracking #{active_carrier_awb}."
        elif body.dispatch_type == "inter_hub":
            dest_name = dest_hub.name if dest_hub else f"Hub #{body.destination_hub_id}"
            desc = f"Dispatched from {hub.name} in transit to {dest_name} (Vehicle #{body.vehicle_no or 'Standard Transit'})."
        else:  # last_mile
            driver_user = (
                db.query(User)
                .filter(User.id == body.driver_id, User.tenant_id == tenant_id)
                .first()
                if body.driver_id
                else None
            )
            driver_name = driver_user.full_name if driver_user else "delivery associate"
            desc = f"Dispatched from {hub.name} out for delivery with {driver_name}."

        if body.dispatch_notes:
            desc += f" {body.dispatch_notes}"

        db.add(
            TrackingEvent(
                shipment_id=s.id,
                status=target_status,
                title="Dispatched from Operations Hub"
                if target_status == "dispatched"
                else "Out for Delivery",
                location=f"{hub.name} ({hub.city or 'Hub'})",
                source="Hub Operations",
                description=desc.strip(),
                timestamp=now,
            )
        )
        dispatched_shipments.append(s)

    hub_inventory_service.mark_shipments_dispatched_from_inventory(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        shipments=dispatched_shipments,
        actor=current_user,
        custody_state="in_transit_inter_hub"
        if body.dispatch_type == "inter_hub"
        else "released",
        notes=body.dispatch_notes or f"Dispatch {manifest_str}",
    )

    # Persist or update Manifest record for 3PL and Inter-hub dispatches
    manifest_id = None
    if body.dispatch_type in ("3pl_carrier", "inter_hub"):
        m = (
            db.query(Manifest)
            .filter(
                Manifest.tenant_id == tenant_id,
                Manifest.hub_id == hub.id,
                Manifest.manifest_no == manifest_str,
            )
            .first()
        )
        carrier_code = (
            body.carrier_name
            if body.dispatch_type == "3pl_carrier"
            else "Inter-Hub Linehaul"
        )
        total_w = sum(
            float(s.chargeable_weight or s.actual_weight or 1.0)
            for s in dispatched_shipments
        )
        total_amt = sum(
            float(s.total_price or s.base_price or 0.0) for s in dispatched_shipments
        )
        if not m:
            m = Manifest(
                tenant_id=tenant_id,
                manifest_no=manifest_str,
                carrier_code=carrier_code or "Linehaul",
                hub_id=hub.id,
                dispatch_date=now,
                total_shipments=len(dispatched_shipments),
                total_pcs=len(dispatched_shipments),
                total_weight=round(total_w, 3),
                total_amount=round(total_amt, 2),
                status="dispatched",
                remarks=body.dispatch_notes,
                created_by_id=current_user.id,
                created_at=now,
                updated_at=now,
            )
            db.add(m)
            db.flush()
        else:
            if (m.status or "").lower() == "dispatched":
                raise HTTPException(
                    status_code=409,
                    detail=f"Manifest '{manifest_str}' is already dispatched and immutable.",
                )
            m.status = "dispatched"
            m.dispatch_date = now
            m.total_shipments = len(dispatched_shipments)
            m.total_pcs = len(dispatched_shipments)
            m.total_weight = round(total_w, 3)
            m.total_amount = round(total_amt, 2)
            m.updated_at = now
            db.query(ManifestItem).filter(ManifestItem.manifest_id == m.id).delete()
            db.flush()

        for s in dispatched_shipments:
            db.add(
                ManifestItem(
                    manifest_id=m.id,
                    shipment_id=s.id,
                    awb_number=s.awb_number or s.booking_number or f"SHP-{s.id}",
                    carrier_awb=s.carrier_awb,
                    consignee_name=s.receiver_name,
                    destination_country=s.receiver_country,
                    service=s.service_name or s.courier_name,
                    chargeable_weight=float(
                        s.chargeable_weight or s.actual_weight or 1.0
                    ),
                    actual_weight=float(s.actual_weight or 1.0),
                    amount=float(s.total_price or s.base_price or 0.0),
                    created_at=now,
                )
            )
        manifest_id = m.id

    if body.dispatch_type == "inter_hub" and dest_hub is not None:
        hub_handover_service.create_inter_hub_handover(
            db,
            tenant_id=tenant_id,
            source_hub=hub,
            destination_hub_id=dest_hub.id,
            shipments=dispatched_shipments,
            actor=current_user,
            vehicle_no=body.vehicle_no,
            driver_id=body.driver_id,
            manifest_id=manifest_id,
            notes=body.dispatch_notes,
            commit=False,
        )

    db.commit()
    for s in dispatched_shipments:
        db.refresh(s)

    return HubDispatchOut(
        success=True,
        dispatched_count=len(dispatched_shipments),
        manifest_no=manifest_str,
        message=f"Successfully dispatched {len(dispatched_shipments)} shipment(s) from {hub.name}.",
        shipments=[_shipment_to_admin_out(s) for s in dispatched_shipments],
    )


# ── MOD-HUB: Advanced Hub Sortation & Bagging Engine (ICMS AUTOPILOT) ─────

from pydantic import BaseModel


class HubBagCreateIn(BaseModel):
    bag_tag: str
    destination_hub_code: str
    awb_numbers: List[str]
    scale_weight_kg: float
    cage_id: Optional[str] = None
    seal_number: Optional[str] = None


class HubBagOut(BaseModel):
    id: Optional[int] = None
    success: bool
    bag_tag: str
    destination_hub_code: str
    cage_id: Optional[str] = None
    seal_number: Optional[str] = None
    total_shipments: int
    scale_weight_kg: float
    expected_weight_kg: float
    discrepancy_pct: float
    weight_discrepancy_flag: bool
    status: str
    message: str


@router.get("/{hub_id}/inventory", response_model=HubInventoryListOut)
def list_hub_inventory_endpoint(
    hub_id: int,
    custody_state: Optional[str] = None,
    condition_status: Optional[str] = None,
    bin_location: Optional[str] = None,
    min_age_hours: Optional[float] = None,
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=1000),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List verified physical parcel custody in a hub (never infers inventory from raw Shipment.status)."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_inventory_service.list_hub_inventory(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        custody_state=custody_state,
        condition_status=condition_status,
        bin_location=bin_location,
        min_age_hours=min_age_hours,
        search=search,
        skip=skip,
        limit=limit,
    )


@router.post("/{hub_id}/inventory/scan", response_model=HubInventoryItemOut)
def scan_hub_inventory_endpoint(
    hub_id: int,
    body: HubInventoryScanIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Record physical inward, putaway bin assignment, cycle-count scan, or damaged/missing custody flag."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_inventory_service.scan_inventory_parcel(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        code=body.code,
        scan_type=body.scan_type,
        bin_location=body.bin_location,
        bay_code=body.bay_code,
        condition_status=body.condition_status,
        condition_notes=body.condition_notes,
    )


@router.post("/{hub_id}/inventory/reconcile", response_model=HubInventoryReconcileOut)
def reconcile_hub_inventory_endpoint(
    hub_id: int,
    body: HubInventoryReconcileIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Run barcode cycle-count reconciliation against physical hub custody records."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_inventory_service.reconcile_hub_inventory(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        scanned_codes=body.scanned_codes,
        bin_location=body.bin_location,
        mark_unseen_missing=body.mark_unseen_missing,
    )


@router.get("/{hub_id}/inventory/aging", response_model=HubInventoryAgingReportOut)
def get_hub_inventory_aging_endpoint(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_inventory_service.get_inventory_aging_report(
        db, tenant_id=tenant_id, hub_id=hub.id
    )


@router.post("/{hub_id}/inventory/exception", response_model=HubInventoryItemOut)
def flag_hub_inventory_exception_endpoint(
    hub_id: int,
    body: HubInventoryExceptionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_inventory_service.record_inventory_exception(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        shipment_id=body.shipment_id,
        condition_status=body.condition_status,
        notes=body.notes,
    )


@router.get("/{hub_id}/inventory/{shipment_id}", response_model=HubInventoryDetailOut)
def get_hub_inventory_details_endpoint(
    hub_id: int,
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_inventory_service.get_inventory_details(
        db, tenant_id=tenant_id, hub_id=hub.id, shipment_id=shipment_id
    )


@router.get(
    "/{hub_id}/bags",
    response_model=List[HubBagRecordOut],
    dependencies=[Depends(require_tenant_feature("hub_sortation"))],
)
def list_master_sortation_bags(
    hub_id: int,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_permission("hubs.view")),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_inventory_service.list_hub_bags(
        db, tenant_id=tenant_id, hub_id=hub.id, status_filter=status
    )


@router.post(
    "/{hub_id}/bags",
    response_model=HubBagOut,
    dependencies=[Depends(require_tenant_feature("hub_sortation"))],
)
def create_master_sortation_bag(
    hub_id: int,
    payload: HubBagCreateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_permission("hubs.operate")),
):
    """MOD-HUB: Persistent barcode-based Master AWB (MAWB) bagging, cage tracking, and weight discrepancy checks."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    res = hub_inventory_service.persist_master_bag(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        bag_tag=payload.bag_tag,
        destination_hub_code=payload.destination_hub_code,
        awb_numbers=payload.awb_numbers,
        scale_weight_kg=payload.scale_weight_kg,
        cage_id=payload.cage_id,
        seal_number=payload.seal_number,
    )
    return HubBagOut(**res)


# ── Inter-Hub Handover Queue & Acknowledgements ────────────────────────────


@router.get("/{hub_id}/handovers", response_model=List[HubHandoverOut])
def list_hub_handovers_endpoint(
    hub_id: int,
    direction: str = "all",
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    """List incoming and outgoing inter-hub transfer handovers for a hub."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_handover_service.list_hub_handovers(
        db,
        tenant_id=tenant_id,
        hub_id=hub.id,
        direction=direction,
        status=status,
    )


@router.post("/{hub_id}/handovers", response_model=HubHandoverOut, status_code=201)
def create_inter_hub_handover_endpoint(
    hub_id: int,
    body: HubHandoverCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a traceable inter-hub handover batch keeping source attribution until destination acknowledgement."""
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    shipments = (
        db.query(Shipment)
        .filter(Shipment.tenant_id == tenant_id, Shipment.id.in_(body.shipment_ids))
        .all()
    )
    if len(shipments) != len(set(body.shipment_ids)):
        raise HTTPException(
            status_code=404, detail="One or more shipments not found in this tenant."
        )
    ho = hub_handover_service.create_handover(
        db,
        tenant_id=tenant_id,
        source_hub=hub,
        destination_hub_id=body.destination_hub_id,
        shipments=shipments,
        actor=current_user,
        initial_status=body.initial_status,
        vehicle_no=body.vehicle_no,
        driver_id=body.driver_id,
        seal_number=body.seal_number,
        notes=body.notes,
    )
    return hub_handover_service._serialize_handover(db, ho)


@router.get("/{hub_id}/handovers/history", response_model=List[HubHandoverOut])
def get_hub_handover_history_endpoint(
    hub_id: int,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_handover_service.get_handover_history(
        db, tenant_id=tenant_id, hub_id=hub.id, skip=skip, limit=limit
    )


@router.get("/{hub_id}/handovers/{handover_id}", response_model=HubHandoverOut)
def get_hub_handover_details_endpoint(
    hub_id: int,
    handover_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_handover_service.get_handover_details(
        db, tenant_id=tenant_id, hub_id=hub.id, handover_id=handover_id
    )


@router.post(
    "/{hub_id}/handovers/{handover_id}/dispatch", response_model=HubHandoverOut
)
def dispatch_hub_handover_endpoint(
    hub_id: int,
    handover_id: int,
    body: Optional[HubHandoverDispatchIn] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_handover_service.dispatch_handover(
        db,
        tenant_id=tenant_id,
        source_hub=hub,
        handover_id=handover_id,
        actor=current_user,
        vehicle_no=body.vehicle_no if body else None,
        driver_id=body.driver_id if body else None,
        seal_number=body.seal_number if body else None,
    )


@router.post(
    "/{hub_id}/handovers/{handover_id}/discrepancy", response_model=HubHandoverOut
)
def record_handover_discrepancy_endpoint(
    hub_id: int,
    handover_id: int,
    body: HubHandoverAcknowledgeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    decisions = (
        [d.model_dump() for d in body.item_decisions] if body.item_decisions else []
    )
    return hub_handover_service.record_handover_discrepancy(
        db,
        tenant_id=tenant_id,
        dest_hub=hub,
        handover_id=handover_id,
        actor=current_user,
        item_decisions=decisions,
        discrepancy_notes=body.discrepancy_notes,
    )


@router.post("/{hub_id}/handovers/{handover_id}/arrive", response_model=HubHandoverOut)
def mark_handover_arrived_endpoint(
    hub_id: int,
    handover_id: int,
    notes: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_handover_service.mark_handover_arrived(
        db,
        tenant_id=tenant_id,
        dest_hub=hub,
        handover_id=handover_id,
        actor=current_user,
        notes=notes,
    )


@router.post(
    "/{hub_id}/handovers/{handover_id}/acknowledge", response_model=HubHandoverOut
)
def acknowledge_handover_endpoint(
    hub_id: int,
    handover_id: int,
    body: HubHandoverAcknowledgeIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    decisions = (
        [d.model_dump() for d in body.item_decisions] if body.item_decisions else None
    )
    return hub_handover_service.acknowledge_handover(
        db,
        tenant_id=tenant_id,
        dest_hub=hub,
        handover_id=handover_id,
        actor=current_user,
        scanned_codes=body.scanned_codes,
        item_decisions=decisions,
        discrepancy_notes=body.discrepancy_notes,
    )


@router.post("/{hub_id}/handovers/{handover_id}/reject", response_model=HubHandoverOut)
def reject_handover_endpoint(
    hub_id: int,
    handover_id: int,
    body: HubHandoverRejectIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_handover_service.reject_handover(
        db,
        tenant_id=tenant_id,
        dest_hub=hub,
        handover_id=handover_id,
        actor=current_user,
        reason=body.reason,
    )


# ── Dispatch Line Halls, Sorting Lanes & Vehicle Staging ──────────────────


@router.get("/{hub_id}/dispatch-floor", response_model=HubDispatchFloorOut)
def get_hub_dispatch_floor(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.list_dispatch_floor(
        db, tenant_id=tenant_id, hub_id=hub.id
    )


@router.get("/{hub_id}/dispatch-halls", response_model=List[HubDispatchHallOut])
def list_dispatch_halls_endpoint(
    hub_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.list_dispatch_halls(
        db, tenant_id=tenant_id, hub_id=hub.id
    )


@router.post(
    "/{hub_id}/dispatch-halls", response_model=HubDispatchHallOut, status_code=201
)
def create_dispatch_hall_endpoint(
    hub_id: int,
    body: HubDispatchHallCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.create_dispatch_hall(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        name=body.name,
        code=body.code,
        carrier_focus=body.carrier_focus,
    )


@router.patch("/{hub_id}/dispatch-halls/{hall_id}", response_model=HubDispatchHallOut)
def update_dispatch_hall_endpoint(
    hub_id: int,
    hall_id: int,
    body: HubDispatchHallUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.update_dispatch_hall(
        db,
        tenant_id=tenant_id,
        hub=hub,
        hall_id=hall_id,
        actor=current_user,
        updates=body.model_dump(exclude_unset=True),
    )


@router.get("/{hub_id}/dispatch-lanes/staging")
def get_dispatch_staging_queue_endpoint(
    hub_id: int,
    lane_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.get_dispatch_staging_queue(
        db, tenant_id=tenant_id, hub_id=hub.id, lane_id=lane_id
    )


@router.post("/{hub_id}/dispatch-lanes/{lane_id}/prepare-manifest")
def prepare_dispatch_manifest_endpoint(
    hub_id: int,
    lane_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_dispatch_service.prepare_dispatch_manifest(
        db, tenant_id=tenant_id, hub=hub, lane_id=lane_id, actor=current_user
    )


@router.post(
    "/{hub_id}/dispatch-lanes", response_model=HubDispatchLaneOut, status_code=201
)
def create_dispatch_lane_endpoint(
    hub_id: int,
    body: HubDispatchLaneCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.create_dispatch_lane(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        lane_code=body.lane_code,
        name=body.name,
        hall_id=body.hall_id,
        carrier_code=body.carrier_code,
        destination_zone=body.destination_zone,
        vehicle_no=body.vehicle_no,
        driver_id=body.driver_id,
        dock_door=body.dock_door,
    )


@router.patch("/{hub_id}/dispatch-lanes/{lane_id}", response_model=HubDispatchLaneOut)
def update_dispatch_lane_endpoint(
    hub_id: int,
    lane_id: int,
    body: HubDispatchLaneUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_dispatch_service.update_dispatch_lane(
        db,
        tenant_id=tenant_id,
        hub=hub,
        lane_id=lane_id,
        actor=current_user,
        updates=body.model_dump(exclude_unset=True),
    )


@router.post("/{hub_id}/dispatch-lanes/{lane_id}/stage", response_model=HubLaneStageOut)
def stage_shipments_to_lane_endpoint(
    hub_id: int,
    lane_id: int,
    body: HubLaneStageIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_dispatch_service.stage_shipments_to_lane(
        db,
        tenant_id=tenant_id,
        hub=hub,
        lane_id=lane_id,
        shipment_ids=body.shipment_ids,
        actor=current_user,
    )


@router.post(
    "/{hub_id}/dispatch-lanes/{lane_id}/dispatch", response_model=HubDispatchOut
)
def confirm_lane_dispatch_endpoint(
    hub_id: int,
    lane_id: int,
    body: HubLaneConfirmDispatchIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    res = hub_dispatch_service.confirm_lane_dispatch(
        db,
        tenant_id=tenant_id,
        hub=hub,
        lane_id=lane_id,
        actor=current_user,
        carrier_awb=body.carrier_awb,
        manifest_no=body.manifest_no,
        dispatch_notes=body.dispatch_notes,
    )
    return HubDispatchOut(
        success=res["success"],
        dispatched_count=res["dispatched_count"],
        manifest_no=res["manifest_no"],
        message=res["message"],
        shipments=[_shipment_to_admin_out(s) for s in res["shipments"]],
    )


# ── Crew Shifts, Attendance & Inter-Hub Transfer ──────────────────────────


@router.get("/{hub_id}/shifts", response_model=List[HubStaffShiftOut])
def list_hub_shifts_endpoint(
    hub_id: int,
    shift_date: Optional[datetime.date] = None,
    user_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.list_hub_shifts(
        db, tenant_id=tenant_id, hub_id=hub.id, shift_date=shift_date, user_id=user_id
    )


@router.post("/{hub_id}/shifts", response_model=HubStaffShiftOut, status_code=201)
def create_hub_shift_endpoint(
    hub_id: int,
    body: HubStaffShiftCreateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.create_hub_shift(
        db,
        tenant_id=tenant_id,
        hub=hub,
        actor=current_user,
        user_id=body.user_id,
        shift_date=body.shift_date,
        shift_name=body.shift_name,
        start_time=body.start_time,
        end_time=body.end_time,
        work_role=body.work_role,
    )


@router.post("/{hub_id}/shifts/{shift_id}/attendance", response_model=HubStaffShiftOut)
def update_shift_attendance_endpoint(
    hub_id: int,
    shift_id: int,
    body: HubStaffShiftActionIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.operate")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, operate=True)
    return hub_dispatch_service.update_shift_attendance(
        db,
        tenant_id=tenant_id,
        hub=hub,
        shift_id=shift_id,
        actor=current_user,
        action=body.action,
    )


@router.get("/{hub_id}/staff", response_model=List[UserOut])
def list_hub_staff_endpoint(
    hub_id: int,
    role: Optional[str] = None,
    is_active: Optional[bool] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.list_hub_staff(
        db, tenant_id=tenant_id, hub_id=hub.id, role=role, is_active=is_active
    )


@router.get("/{hub_id}/staff/{user_id}", response_model=UserOut)
def get_hub_staff_detail_endpoint(
    hub_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.view")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=False)
    return hub_dispatch_service.get_hub_staff_details(
        db, tenant_id=tenant_id, hub_id=hub.id, user_id=user_id
    )


@router.patch("/{hub_id}/staff/{user_id}", response_model=UserOut)
def update_hub_staff_assignment_endpoint(
    hub_id: int,
    user_id: int,
    body: HubStaffAssignmentUpdateIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hub.staff.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.update_hub_staff_assignment(
        db,
        tenant_id=tenant_id,
        hub=hub,
        user_id=user_id,
        actor=current_user,
        is_on_duty=body.is_on_duty,
        role=body.role,
    )


@router.post("/{hub_id}/staff/{user_id}/transfer", response_model=UserOut)
def transfer_hub_staff_endpoint(
    hub_id: int,
    user_id: int,
    body: HubStaffTransferIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("hubs.manage")),
    tenant_id: int = Depends(get_tenant_id),
):
    hub = _get_hub_or_404(db, hub_id, tenant_id)
    require_hub_access(current_user, hub.id, manage=True)
    return hub_dispatch_service.transfer_staff_between_hubs(
        db,
        tenant_id=tenant_id,
        source_hub=hub,
        target_hub_id=body.target_hub_id,
        user_id=user_id,
        actor=current_user,
        reason=body.reason,
    )
