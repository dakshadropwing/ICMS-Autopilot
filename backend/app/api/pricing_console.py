"""Pricing Console Prompt 5 API Router:
Mounted under `/api/pricing/console/...` with strict tenant scoping & RBAC.
"""
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Response, UploadFile
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.core.tenant import require_tenant_feature
from app.models.audit_log import AuditLog
from app.models.pricing_console import PricingRateRecord, RateSheetVersion
from app.models.user import User
from app.schemas.pricing_console import (
    ConsoleRateCalculatorRequest,
    PricingAutomationPolicyUpdate,
    PricingRateRecordCreate,
    PricingRateRecordUpdate,
    RateApprovalDecision,
    RateSheetCommitPayload,
)
from app.services import audit_service, pricing_console_service

router = APIRouter(
    prefix="/pricing/console",
    tags=["pricing-console"],
    dependencies=[Depends(require_tenant_feature("pricing"))],
)

_VIEW_ROLES = ("superadmin", "admin", "finance", "operations", "sales", "staff")
_WRITE_ROLES = ("superadmin", "admin", "finance", "operations")
_APPROVE_ROLES = ("superadmin", "admin", "finance")


def _resolve_tenant(current_user: User, x_tenant_id: Optional[str]) -> int:
    tid = getattr(current_user, "tenant_id", None)
    if current_user.role == "superadmin" and x_tenant_id:
        try:
            tid = int(x_tenant_id)
        except ValueError:
            raise HTTPException(400, "X-Tenant-ID must be an integer.")
    if not tid:
        tid = 1 if current_user.role == "superadmin" else None
    if not tid:
        raise HTTPException(403, "Tenant context required.")
    return tid


# ---------------------------------------------------------------------------
# Summary & Part A: Multi-Type Rate Directory
# ---------------------------------------------------------------------------

@router.get("/overview")
def get_console_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    rates = pricing_console_service.list_rate_records(db, tenant_id, limit=500)
    versions = pricing_console_service.list_rate_sheet_versions(db, tenant_id)
    alerts = pricing_console_service.list_automation_alerts(db, tenant_id, include_resolved=False)
    policy = pricing_console_service.get_or_create_automation_policy(db, tenant_id)
    rows = rates["rows"]
    return {
        "total_rates": rates["total"],
        "active_rates": sum(1 for r in rows if r["status"] == "active"),
        "pending_approval_rates": sum(1 for r in rows if r["status"] == "pending_approval"),
        "expired_rates": sum(1 for r in rows if r["status"] == "expired"),
        "rate_sheet_versions": len(versions),
        "pending_sheet_approvals": sum(1 for v in versions if v["import_status"] == "pending_approval"),
        "unresolved_alerts": len(alerts),
        "policy": {
            "expiry_reminder_days": policy.expiry_reminder_days,
            "renewal_alert_days": policy.renewal_alert_days,
            "unusual_change_threshold_pct": policy.unusual_change_threshold_pct,
            "require_approval_for_new_rates": policy.require_approval_for_new_rates,
            "require_approval_for_rate_overwrite": policy.require_approval_for_rate_overwrite,
            "auto_expire_elapsed_rates": policy.auto_expire_elapsed_rates,
            "block_duplicate_imports": policy.block_duplicate_imports,
            "default_chargeable_weight_rule": policy.default_chargeable_weight_rule,
        },
    }


@router.get("/rates")
def list_rates(
    carrier: Optional[str] = None,
    service_type: Optional[str] = None,
    origin: Optional[str] = None,
    destination: Optional[str] = None,
    rate_type: Optional[str] = None,
    effective_date: Optional[str] = None,
    status: Optional[str] = None,
    customer_id: Optional[int] = None,
    search: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.list_rate_records(
        db,
        tenant_id,
        carrier=carrier,
        service_type=service_type,
        origin=origin,
        destination=destination,
        rate_type=rate_type,
        effective_date=effective_date,
        status=status,
        customer_id=customer_id,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.post("/rates")
def create_rate(
    payload: PricingRateRecordCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    rec = pricing_console_service.create_rate_record(db, tenant_id, payload, current_user)
    return pricing_console_service.serialize_rate_record(rec)


@router.patch("/rates/{rate_id}")
def update_rate(
    rate_id: int,
    payload: PricingRateRecordUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    rec = pricing_console_service.update_rate_record(db, tenant_id, rate_id, payload, current_user)
    return pricing_console_service.serialize_rate_record(rec)


@router.post("/rates/{rate_id}/decision")
def decide_rate(
    rate_id: int,
    decision: RateApprovalDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_APPROVE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    rec = pricing_console_service.decide_rate_record_approval(
        db, tenant_id, rate_id, decision.action, decision.reason, current_user
    )
    return pricing_console_service.serialize_rate_record(rec)


@router.delete("/rates/{rate_id}")
def delete_rate(
    rate_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_APPROVE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    row = (
        db.query(PricingRateRecord)
        .filter(PricingRateRecord.id == rate_id, PricingRateRecord.tenant_id == tenant_id)
        .first()
    )
    if not row:
        raise HTTPException(404, "Rate record not found.")
    audit_service.record(
        db,
        action="pricing_rate.delete",
        actor=current_user,
        entity_type="pricing_rate_record",
        entity_id=row.id,
        old_value={"carrier_code": row.carrier_code, "destination": row.destination},
    )
    db.delete(row)
    db.commit()
    return {"deleted": True, "id": rate_id}


# ---------------------------------------------------------------------------
# Part B: Interactive Rate Calculator
# ---------------------------------------------------------------------------

@router.post("/calculate")
def calculate_console(
    payload: ConsoleRateCalculatorRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.calculate_console_rate(db, tenant_id, payload)


# ---------------------------------------------------------------------------
# Part C: Spreadsheet Rate Sheet Importer & Versioning
# ---------------------------------------------------------------------------

@router.post("/rate-sheets/preview")
def preview_rate_sheet(
    carrier_code: str = Form("DHL"),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    content = file.file.read()
    if not content:
        raise HTTPException(422, "Uploaded file is empty.")
    return pricing_console_service.preview_rate_sheet_upload(
        db, tenant_id, carrier_code, content, file.filename or "rate_sheet.csv"
    )


@router.post("/rate-sheets/commit")
def commit_rate_sheet(
    payload: RateSheetCommitPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.commit_rate_sheet_import(db, tenant_id, payload, current_user)


@router.get("/rate-sheets")
def list_rate_sheets(
    carrier_code: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.list_rate_sheet_versions(db, tenant_id, carrier_code=carrier_code)


@router.post("/rate-sheets/{version_id}/decision")
def decide_rate_sheet(
    version_id: int,
    decision: RateApprovalDecision,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_APPROVE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    v = pricing_console_service.approve_or_reject_rate_sheet_version(
        db, tenant_id, version_id, decision.action, decision.reason, current_user
    )
    return pricing_console_service.serialize_rate_sheet_version(v)


@router.get("/rate-sheets/{version_id}/error-report")
def download_error_report(
    version_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    csv_text = pricing_console_service.build_version_error_csv(db, tenant_id, version_id)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="rate-sheet-errors-{version_id}.csv"'},
    )


# ---------------------------------------------------------------------------
# Part D: Pricing Automation, Policies, Alerts & Audit Trail
# ---------------------------------------------------------------------------

@router.get("/automation/policy")
def get_automation_policy(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    p = pricing_console_service.get_or_create_automation_policy(db, tenant_id)
    return {
        "id": p.id,
        "tenant_id": p.tenant_id,
        "expiry_reminder_days": p.expiry_reminder_days,
        "renewal_alert_days": p.renewal_alert_days,
        "unusual_change_threshold_pct": p.unusual_change_threshold_pct,
        "require_approval_for_new_rates": p.require_approval_for_new_rates,
        "require_approval_for_rate_overwrite": p.require_approval_for_rate_overwrite,
        "auto_expire_elapsed_rates": p.auto_expire_elapsed_rates,
        "block_duplicate_imports": p.block_duplicate_imports,
        "default_chargeable_weight_rule": p.default_chargeable_weight_rule,
    }


@router.patch("/automation/policy")
def patch_automation_policy(
    payload: PricingAutomationPolicyUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_APPROVE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    p = pricing_console_service.update_automation_policy(db, tenant_id, payload, current_user)
    return {
        "id": p.id,
        "tenant_id": p.tenant_id,
        "expiry_reminder_days": p.expiry_reminder_days,
        "renewal_alert_days": p.renewal_alert_days,
        "unusual_change_threshold_pct": p.unusual_change_threshold_pct,
        "require_approval_for_new_rates": p.require_approval_for_new_rates,
        "require_approval_for_rate_overwrite": p.require_approval_for_rate_overwrite,
        "auto_expire_elapsed_rates": p.auto_expire_elapsed_rates,
        "block_duplicate_imports": p.block_duplicate_imports,
        "default_chargeable_weight_rule": p.default_chargeable_weight_rule,
    }


@router.post("/automation/scan")
def run_automation_scan(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.run_pricing_automation_scan(db, tenant_id, actor=current_user)


@router.get("/automation/alerts")
def get_automation_alerts(
    include_resolved: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    return pricing_console_service.list_automation_alerts(db, tenant_id, include_resolved=include_resolved)


@router.post("/automation/alerts/{alert_id}/resolve")
def resolve_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_WRITE_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    a = pricing_console_service.resolve_automation_alert(db, tenant_id, alert_id, current_user)
    return {"id": a.id, "is_resolved": a.is_resolved}


@router.get("/audit-trail")
def get_pricing_audit_trail(
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_VIEW_ROLES)),
    x_tenant_id: Optional[str] = Header(default=None, alias="X-Tenant-ID"),
):
    tenant_id = _resolve_tenant(current_user, x_tenant_id)
    rows = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            AuditLog.entity_type.in_(("pricing_rate_record", "rate_sheet_version", "pricing_automation_policy", "pricing_automation_alert")),
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": r.id,
            "action": r.action,
            "entity_type": r.entity_type,
            "entity_id": r.entity_id,
            "actor_email": getattr(r, "actor_email", None),
            "old_value": getattr(r, "old_value", None),
            "new_value": getattr(r, "new_value", None),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
