import io
from typing import Optional, List, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, status, UploadFile, File
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.deps import get_db, require_role
from app.core.tenant import get_current_tenant_id, require_tenant_feature
from app.models.user import User

# CRM is an internal sales tool — customers must never access it.
_CRM_ROLES = ("superadmin", "admin", "marketing", "crm", "operations", "finance")
_CRM_WRITE_ROLES = ("superadmin", "admin", "crm", "marketing")
_CRM_ADMIN_ROLES = ("superadmin", "admin")
from app.schemas.crm import (
    LeadCreate, LeadUpdate, LeadStageUpdate, LeadAssignIn, LeadDuplicateCheckIn, LeadDuplicateCheckOut, LeadConvertRequest, LeadOut,
    CrmStaffMemberOut,
    FollowUpCreate, FollowUpUpdate, FollowUpOut,
    TaskCreate, TaskUpdate, TaskOut,
    ActivityCreate, ActivityOut,
    CustomerCreate, CustomerUpdate, CustomerAssignIn, CustomerStatusUpdate, CustomerDuplicateCheckIn, CustomerDashboardSummaryOut,
    QuotationCreate, QuotationRequestCreate, QuotationUpdate, QuotationStatusUpdate,
    QuotationMarginVerifyRequest, QuotationApproveRequest, QuotationBreakdownOut, QuotationOut, QuotationAcceptRequest,
    CrmDashboardStats, Customer360Response, PipelineHealthOut, SalesCrmAnalyticsSummaryOut,
)
from app.services import crm_service

router = APIRouter(
    prefix="/crm", tags=["CRM"],
    # Server-side enforcement of the "crm" tenant feature flag -- previously
    # imported here but never actually applied, so a tenant with "crm"
    # disabled in Super Admin had no enforcement at all (frontend-only).
    dependencies=[Depends(require_tenant_feature("crm"))],
)


# --- Dashboard ---
@router.get("/dashboard", response_model=CrmDashboardStats)
def get_crm_dashboard(
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_crm_dashboard(tenant_id=tenant_id, db=db)


@router.get("/staff", response_model=List[CrmStaffMemberOut])
def list_crm_staff(
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.list_crm_staff(tenant_id=tenant_id, db=db)


# --- Leads ---
@router.get("/leads", response_model=List[LeadOut], dependencies=[Depends(require_tenant_feature("crm_leads"))])
def list_leads(
    query: Optional[str] = None,
    stage: Optional[str] = None,
    source: Optional[str] = None,
    assigned_id: Optional[int] = None,
    priority: Optional[str] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    leads = crm_service.list_leads(
        tenant_id=tenant_id,
        db=db,
        query=query,
        stage=stage,
        source=source,
        assigned_id=assigned_id,
        priority=priority,
    )
    res = []
    for l in leads:
        out = LeadOut.from_orm(l)
        out.assigned_user_name = l.assigned_user.full_name if l.assigned_user else None
        res.append(out)
    return res


@router.post("/leads/check-duplicates", response_model=LeadDuplicateCheckOut, dependencies=[Depends(require_tenant_feature("crm_leads"))])
def check_lead_duplicates(
    body: LeadDuplicateCheckIn,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.check_lead_duplicates(
        tenant_id=tenant_id,
        db=db,
        phone=body.phone,
        email=body.email,
        company_name=body.company_name,
        exclude_lead_id=body.exclude_lead_id,
    )


@router.post("/leads/import-csv", dependencies=[Depends(require_tenant_feature("crm_leads"))])
async def import_leads_csv(
    file: UploadFile = File(...),
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Import leads from a CSV file.

    Expected CSV columns (case-insensitive, extras ignored):
      name / full_name, email, phone / mobile, company / company_name,
      source, notes / remarks, lead_score, city, country
    """
    import csv, io
    content = await file.read()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("latin-1")

    reader = csv.DictReader(io.StringIO(text))
    # Normalize header keys to lowercase-stripped
    created_count = 0
    errors: List[Dict] = []

    for i, raw_row in enumerate(reader):
        row = {k.strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        try:
            full_name = row.get("name") or row.get("full_name") or ""
            if not full_name:
                errors.append({"row": i + 2, "error": "Name is required"})
                continue

            phone = row.get("phone") or row.get("mobile") or ""
            if not phone:
                errors.append({"row": i + 2, "error": "Phone is required"})
                continue

            score_raw = row.get("lead_score", "")
            lead_score = int(score_raw) if score_raw.isdigit() else 10

            from app.models.crm import CRMLead as _CRMLead
            lead = _CRMLead(
                tenant_id=tenant_id,
                full_name=full_name,
                phone=phone,
                email=row.get("email") or None,
                company_name=row.get("company") or row.get("company_name") or None,
                source=row.get("source") or "CSV Import",
                notes=row.get("notes") or row.get("remarks") or None,
                lead_score=min(100, max(0, lead_score)),
                pipeline_stage="New",
                created_by_id=current_user.id,
            )
            db.add(lead)
            db.flush()
            created_count += 1
        except Exception as exc:
            errors.append({"row": i + 2, "error": str(exc)})

    db.commit()
    return {
        "imported": created_count,
        "errors": errors,
        "message": f"Imported {created_count} lead(s). {len(errors)} row(s) skipped.",
    }


@router.post("/leads", response_model=LeadOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_tenant_feature("crm_leads"))])
def create_lead(
    lead_in: LeadCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    lead = crm_service.create_lead(tenant_id=tenant_id, lead_in=lead_in, user_id=current_user.id, db=db)
    out = LeadOut.from_orm(lead)
    out.assigned_user_name = lead.assigned_user.full_name if lead.assigned_user else None
    return out


@router.get("/leads/{lead_id}", response_model=LeadOut)
def get_lead(
    lead_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    lead = db.query(crm_service.CRMLead).filter(
        crm_service.CRMLead.tenant_id == tenant_id,
        crm_service.CRMLead.id == lead_id
    ).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    out = LeadOut.from_orm(lead)
    out.assigned_user_name = lead.assigned_user.full_name if lead.assigned_user else None
    return out


@router.patch("/leads/{lead_id}", response_model=LeadOut)
def update_lead(
    lead_id: int,
    lead_in: LeadUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    lead = crm_service.update_lead(tenant_id=tenant_id, lead_id=lead_id, lead_in=lead_in, user_id=current_user.id, db=db)
    out = LeadOut.from_orm(lead)
    out.assigned_user_name = lead.assigned_user.full_name if lead.assigned_user else None
    return out


@router.patch("/leads/{lead_id}/stage", response_model=LeadOut, dependencies=[Depends(require_tenant_feature("crm_pipeline"))])
def update_lead_stage(
    lead_id: int,
    stage_in: LeadStageUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    lead = crm_service.update_lead_stage(tenant_id=tenant_id, lead_id=lead_id, stage_in=stage_in, user_id=current_user.id, db=db)
    out = LeadOut.from_orm(lead)
    out.assigned_user_name = lead.assigned_user.full_name if lead.assigned_user else None
    return out


@router.patch("/leads/{lead_id}/assign", response_model=LeadOut, dependencies=[Depends(require_tenant_feature("crm_leads"))])
def assign_lead(
    lead_id: int,
    assign_in: LeadAssignIn,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    lead = crm_service.assign_lead(
        tenant_id=tenant_id,
        lead_id=lead_id,
        assigned_user_id=assign_in.assigned_user_id,
        notes=assign_in.notes,
        user_id=current_user.id,
        db=db,
    )
    out = LeadOut.from_orm(lead)
    out.assigned_user_name = lead.assigned_user.full_name if lead.assigned_user else None
    return out


@router.post("/leads/{lead_id}/convert")
def convert_lead(
    lead_id: int,
    convert_in: LeadConvertRequest,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    customer = crm_service.convert_lead_to_customer(
        tenant_id=tenant_id,
        lead_id=lead_id,
        convert_in=convert_in,
        user_id=current_user.id,
        db=db,
    )
    return {
        "success": True,
        "message": f"Lead #{lead_id} successfully converted into Customer #{customer.id}",
        "customer_id": customer.id,
        "customer_name": customer.full_name,
        "customer_email": customer.email,
    }


@router.delete("/leads/{lead_id}")
def delete_lead(
    lead_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    crm_service.delete_lead(tenant_id=tenant_id, lead_id=lead_id, db=db)
    return {"success": True, "message": f"Lead #{lead_id} deleted successfully"}


# --- Pipeline Kanban ---
@router.get("/pipeline", dependencies=[Depends(require_tenant_feature("crm_pipeline"))])
def get_pipeline(
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_pipeline_kanban(tenant_id=tenant_id, db=db)


@router.get("/pipeline/health", response_model=PipelineHealthOut, dependencies=[Depends(require_tenant_feature("crm_pipeline"))])
def get_pipeline_health(
    stuck_days: int = Query(default=7, ge=1, le=180),
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_pipeline_health(tenant_id=tenant_id, db=db, stuck_days=stuck_days)


# --- Follow-ups ---
@router.get("/followups", response_model=List[FollowUpOut])
def list_followups(
    status: Optional[str] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    followups = crm_service.list_followups(tenant_id=tenant_id, db=db, status_filter=status)
    res = []
    for f in followups:
        out = FollowUpOut.from_orm(f)
        out.lead_name = f.lead.full_name if f.lead else None
        out.lead_phone = f.lead.phone if f.lead else None
        out.assigned_user_name = f.assigned_user.full_name if f.assigned_user else None
        res.append(out)
    return res


@router.post("/followups", response_model=FollowUpOut, status_code=status.HTTP_201_CREATED)
def create_followup(
    f_in: FollowUpCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    f = crm_service.create_followup(tenant_id=tenant_id, f_in=f_in, user_id=current_user.id, db=db)
    out = FollowUpOut.from_orm(f)
    out.lead_name = f.lead.full_name if f.lead else None
    out.assigned_user_name = f.assigned_user.full_name if f.assigned_user else None
    return out


@router.patch("/followups/{followup_id}", response_model=FollowUpOut)
def update_followup(
    followup_id: int,
    f_in: FollowUpUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    f = crm_service.update_followup(tenant_id=tenant_id, followup_id=followup_id, f_in=f_in, user_id=current_user.id, db=db)
    out = FollowUpOut.from_orm(f)
    out.lead_name = f.lead.full_name if f.lead else None
    out.assigned_user_name = f.assigned_user.full_name if f.assigned_user else None
    return out


@router.delete("/followups/{followup_id}")
def delete_followup(
    followup_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    crm_service.delete_followup(tenant_id=tenant_id, followup_id=followup_id, db=db)
    return {"success": True, "message": f"Follow-up #{followup_id} deleted successfully"}


# --- Tasks ---
@router.get("/tasks", response_model=List[TaskOut])
def list_tasks(
    status: Optional[str] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    tasks = crm_service.list_tasks(tenant_id=tenant_id, db=db, status_filter=status)
    res = []
    for t in tasks:
        out = TaskOut.from_orm(t)
        out.lead_name = t.lead.full_name if t.lead else None
        out.assigned_user_name = t.assigned_user.full_name if t.assigned_user else None
        res.append(out)
    return res


@router.post("/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_task(
    t_in: TaskCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    t = crm_service.create_task(tenant_id=tenant_id, t_in=t_in, user_id=current_user.id, db=db)
    out = TaskOut.from_orm(t)
    out.lead_name = t.lead.full_name if t.lead else None
    out.assigned_user_name = t.assigned_user.full_name if t.assigned_user else None
    return out


@router.patch("/tasks/{task_id}", response_model=TaskOut)
def update_task(
    task_id: int,
    t_in: TaskUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    t = crm_service.update_task(tenant_id=tenant_id, task_id=task_id, t_in=t_in, user_id=current_user.id, db=db)
    out = TaskOut.from_orm(t)
    out.lead_name = t.lead.full_name if t.lead else None
    out.assigned_user_name = t.assigned_user.full_name if t.assigned_user else None
    return out


@router.delete("/tasks/{task_id}")
def delete_task(
    task_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    crm_service.delete_task(tenant_id=tenant_id, task_id=task_id, db=db)
    return {"success": True, "message": f"Task #{task_id} deleted successfully"}


# --- Activities ---
@router.get("/activities", response_model=List[ActivityOut])
def list_activities(
    lead_id: Optional[int] = None,
    customer_id: Optional[int] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    acts = crm_service.list_activities(tenant_id=tenant_id, db=db, lead_id=lead_id, customer_id=customer_id)
    res = []
    for a in acts:
        out = ActivityOut.from_orm(a)
        out.user_name = a.user.full_name if a.user else None
        res.append(out)
    return res


@router.post("/activities", response_model=ActivityOut, status_code=status.HTTP_201_CREATED)
def create_activity(
    act_in: ActivityCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    a = crm_service.create_activity(tenant_id=tenant_id, act_in=act_in, user_id=current_user.id, db=db)
    out = ActivityOut.from_orm(a)
    out.user_name = a.user.full_name if a.user else None
    return out


def _quote_to_out(q: crm_service.CRMQuotation, db: Session) -> QuotationOut:
    out = QuotationOut.from_orm(q)
    if q.lead_id and getattr(q, "lead", None):
        out.lead_name = q.lead.company_name or q.lead.full_name
    if q.customer_id:
        cust = db.query(User).filter(User.id == q.customer_id).first()
        out.customer_name = (cust.full_name or cust.email) if cust else None
    if q.margin_verified_by_id and getattr(q, "margin_verified_by", None):
        out.verified_by_name = q.margin_verified_by.full_name or q.margin_verified_by.email
    if getattr(q, "approved_by_id", None) and getattr(q, "approved_by", None):
        out.approved_by_name = q.approved_by.full_name or q.approved_by.email
    return out


# --- Quotations ---
@router.get("/quotes", response_model=List[QuotationOut], dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def list_quotes(
    lead_id: Optional[int] = None,
    customer_id: Optional[int] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    rows = crm_service.list_quotations(
        tenant_id=tenant_id,
        db=db,
        lead_id=lead_id,
        customer_id=customer_id,
    )
    return [_quote_to_out(r, db) for r in rows]


@router.post("/quotes/request", response_model=QuotationOut, status_code=status.HTTP_201_CREATED)
def request_customer_quote(
    req_in: QuotationRequestCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    db: Session = Depends(get_db),
):
    """Public customer quotation request endpoint.
    
    Creates/finds lead, calculates initial pricing options, and stores a CRMQuotation with status='requested'.
    Staff receives notification in CRM to review vendor cost and margin before approving/sending.
    """
    return crm_service.create_customer_quote_request(tenant_id=tenant_id, req_in=req_in, db=db)


@router.post("/quotes/auto-drip")
def trigger_quote_auto_drip(
    threshold_hours: int = Query(default=24, ge=1, le=720),
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Scan active quotes, expire past-validity quotes, and schedule automated drip follow-ups."""
    return crm_service.trigger_quote_auto_followups(
        tenant_id=tenant_id,
        user_id=current_user.id,
        db=db,
        threshold_hours=threshold_hours,
    )


@router.post("/quotes", response_model=QuotationOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def create_quote(
    q_in: QuotationCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.create_crm_quotation(tenant_id=tenant_id, q_in=q_in, user_id=current_user.id, db=db)


@router.get("/quotes/{quote_id}/breakdown", response_model=QuotationBreakdownOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def get_quote_breakdown(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: View detailed vendor base cost, fuel, tax, GST, margin, and floor compliance for a quote."""
    return crm_service.get_quotation_breakdown(tenant_id=tenant_id, quote_id=quote_id, db=db)


@router.patch("/quotes/{quote_id}", response_model=QuotationOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def update_quote(
    quote_id: int,
    q_in: QuotationUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Edit quote destination, weight, dimensions, discount, notes, or status."""
    return crm_service.update_crm_quotation(tenant_id=tenant_id, quote_id=quote_id, q_in=q_in, user_id=current_user.id, db=db)


@router.delete("/quotes/{quote_id}", dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def delete_quote(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Delete quotation."""
    crm_service.delete_crm_quotation(tenant_id=tenant_id, quote_id=quote_id, db=db)
    return {"success": True, "message": f"Quotation #{quote_id} deleted successfully"}


@router.patch("/quotes/{quote_id}/status", response_model=QuotationOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def update_quote_status(
    quote_id: int,
    status_in: QuotationStatusUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Approve, discount, send, or reject customer quotation request."""
    return crm_service.update_quotation_status(tenant_id=tenant_id, quote_id=quote_id, status_in=status_in, user_id=current_user.id, db=db)


@router.post("/quotes/{quote_id}/verify-margin", response_model=QuotationBreakdownOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def verify_quote_margin(
    quote_id: int,
    body: Optional[QuotationMarginVerifyRequest] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Compute, audit, and persist itemized vendor/ops cost & gross margin floor verification."""
    custom_costs = None
    if body:
        custom_costs = {
            k: v
            for k, v in {
                "handling_cost": body.handling_cost,
                "warehousing_cost": body.warehousing_cost,
                "packaging_cost": body.packaging_cost,
                "labour_operational_cost": body.labour_operational_cost,
                "additional_services_cost": body.additional_services_cost,
                "actual_vendor_cost": body.actual_vendor_cost,
                "cost_sources": body.cost_sources,
            }.items()
            if v is not None
        } or None
    return crm_service.verify_quotation_margin(
        tenant_id=tenant_id,
        quote_id=quote_id,
        actor=current_user,
        db=db,
        discount_amount=body.discount_amount if body else None,
        custom_costs=custom_costs,
        action=body.action if body and body.action else "verify",
        notes=body.notes if body else None,
    )


@router.post("/quotes/{quote_id}/approve", response_model=QuotationOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def approve_or_override_quote(
    quote_id: int,
    body: QuotationApproveRequest,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role("superadmin", "admin")),
    db: Session = Depends(get_db),
):
    """Admin/Superadmin: Approve quote or override low-margin warnings with explicit audit reason."""
    q = crm_service.approve_or_override_quotation(
        tenant_id=tenant_id,
        quote_id=quote_id,
        actor=current_user,
        db=db,
        decision=body.decision,
        override_reason=body.override_reason,
        notes=body.notes,
    )
    return _quote_to_out(q, db)


@router.post("/quotes/{quote_id}/revise", response_model=QuotationOut, dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def revise_quote(
    quote_id: int,
    body: Optional[QuotationUpdate] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Create a new draft revision (v+1) linked to parent quotation."""
    q = crm_service.revise_crm_quotation(tenant_id=tenant_id, quote_id=quote_id, user_id=current_user.id, db=db, q_in=body)
    return _quote_to_out(q, db)


@router.get("/quotes/{quote_id}/versions", response_model=List[QuotationOut], dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def get_quote_versions(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    rows = crm_service.get_quote_versions(tenant_id=tenant_id, quote_id=quote_id, db=db)
    return [_quote_to_out(r, db) for r in rows]


@router.get("/quotes/{quote_id}/pdf", dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def download_quote_pdf(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Download customer-facing A4 quotation PDF with itemized rates, terms, and approval details."""
    from app.models.tenant import Tenant
    from app.services.document_service import generate_quotation_pdf_bytes

    q = db.query(crm_service.CRMQuotation).filter(
        crm_service.CRMQuotation.tenant_id == tenant_id,
        crm_service.CRMQuotation.id == quote_id,
    ).first()
    if not q:
        raise HTTPException(status_code=404, detail="Quotation not found")

    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    recipient_name = "Prospective Client"
    recipient_contact = "—"
    if q.lead_id and q.lead:
        recipient_name = q.lead.company_name or q.lead.full_name
        recipient_contact = q.lead.email or q.lead.phone or "—"
    elif q.customer_id:
        cust = db.query(User).filter(User.id == q.customer_id).first()
        if cust:
            recipient_name = cust.full_name or cust.email
            recipient_contact = cust.phone or cust.email

    approver_name = None
    if getattr(q, "approved_by_id", None) and q.approved_by:
        approver_name = q.approved_by.full_name or q.approved_by.email

    pdf_bytes = generate_quotation_pdf_bytes(
        quote_number=q.quote_number,
        version=getattr(q, "version", 1) or 1,
        company_name=tenant.company_name if tenant else "UniEx Express",
        recipient_name=recipient_name,
        recipient_contact=recipient_contact,
        origin_country=q.origin_country or "India",
        destination_country=q.destination_country,
        courier_name=q.courier_name or "Standard Courier",
        service_name=q.service_name or "Express",
        estimated_days=q.estimated_days or "3-5 Business Days",
        actual_weight=q.actual_weight,
        chargeable_weight=q.chargeable_weight,
        base_rate=q.base_rate,
        fuel_surcharge=q.fuel_surcharge,
        gst_amount=q.gst_amount,
        discount_amount=q.discount_amount,
        final_total=q.final_total,
        currency=q.currency or "INR",
        status=q.status,
        verification_status=getattr(q, "verification_status", "pending_verification"),
        approval_status=getattr(q, "approval_status", "not_required"),
        approver_name=approver_name,
        valid_until=q.valid_until.strftime("%Y-%m-%d") if q.valid_until else None,
        commercial_terms=getattr(q, "commercial_terms", None),
        notes=q.notes,
    )
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{q.quote_number}.pdf"'},
    )


@router.post("/quotes/{quote_id}/accept", dependencies=[Depends(require_tenant_feature("crm_quotes"))])
def accept_quote(
    quote_id: int,
    book_in: QuotationAcceptRequest,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    shipment = crm_service.accept_quotation_and_book(
        tenant_id=tenant_id,
        quote_id=quote_id,
        book_in=book_in,
        user_id=current_user.id,
        db=db,
    )
    return {
        "success": True,
        "message": f"Quotation accepted and Booking created #{shipment.booking_number}",
        "shipment_id": shipment.id,
        "booking_number": shipment.booking_number,
        "total_price": shipment.total_price,
    }


# --- Customers Directory & Customer 360 ---
@router.get("/customers/summary", response_model=CustomerDashboardSummaryOut)
def get_customers_summary(
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_customer_dashboard_summary(tenant_id=tenant_id, db=db)


@router.get("/customers/export")
def export_customers_csv(
    query: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    city: Optional[str] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    import csv
    rows = crm_service.list_crm_customers(
        tenant_id=tenant_id,
        db=db,
        query=query,
        status_filter=status_filter,
        city=city,
        limit=1000,
    )

    def _safe_cell(val: object) -> str:
        s = "" if val is None else str(val)
        return ("'" + s) if s and s[0] in ("=", "+", "-", "@", "\t", "\r") else s

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Customer ID", "Company Name", "Contact Person", "Email", "Phone",
        "Business Type", "Industry", "City", "State", "Country", "Address",
        "Services Used", "Account Manager", "Status", "Customer Since", "Total Business Value (INR)",
    ])
    for r in rows:
        writer.writerow([
            r["id"],
            _safe_cell(r.get("company_name") or ""),
            _safe_cell(r.get("full_name") or ""),
            _safe_cell(r.get("email") or ""),
            _safe_cell(r.get("phone") or ""),
            _safe_cell(r.get("business_type") or ""),
            _safe_cell(r.get("industry") or ""),
            _safe_cell(r.get("city") or ""),
            _safe_cell(r.get("state") or ""),
            _safe_cell(r.get("country") or ""),
            _safe_cell(r.get("address") or ""),
            _safe_cell(", ".join(r.get("services_used") or [])),
            _safe_cell(r.get("account_manager_name") or ""),
            _safe_cell(r.get("customer_status") or "active"),
            _safe_cell((r.get("created_at") or "")[:10]),
            r.get("total_business_value", 0.0),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=crm_customers_export.csv"},
    )


@router.post("/customers/check-duplicates")
def check_customer_duplicates(
    body: CustomerDuplicateCheckIn,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    matches = crm_service.find_duplicate_customers(
        tenant_id=tenant_id,
        db=db,
        email=body.email,
        phone=body.phone,
        company_name=body.company_name,
        full_name=body.full_name,
    )
    return {"has_duplicates": len(matches) > 0, "matches": matches}


@router.get("/customers")
def list_customers(
    query: Optional[str] = None,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    city: Optional[str] = None,
    business_type: Optional[str] = None,
    industry: Optional[str] = None,
    account_manager_id: Optional[int] = None,
    has_active_quotes: Optional[bool] = None,
    ongoing_business: Optional[bool] = None,
    requires_followup: Optional[bool] = None,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=500),
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.list_crm_customers(
        tenant_id=tenant_id,
        db=db,
        query=query,
        status_filter=status_filter,
        city=city,
        business_type=business_type,
        industry=industry,
        account_manager_id=account_manager_id,
        has_active_quotes=has_active_quotes,
        ongoing_business=ongoing_business,
        requires_followup=requires_followup,
        skip=skip,
        limit=limit,
    )


@router.post("/customers", status_code=status.HTTP_201_CREATED)
def create_customer(
    cust_in: CustomerCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.create_crm_customer(tenant_id=tenant_id, cust_in=cust_in, user_id=current_user.id, db=db)


@router.patch("/customers/{customer_id}")
def update_customer(
    customer_id: int,
    upd_in: CustomerUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.update_crm_customer(tenant_id=tenant_id, customer_id=customer_id, upd_in=upd_in, user_id=current_user.id, db=db)


@router.patch("/customers/{customer_id}/assign")
def assign_customer(
    customer_id: int,
    assign_in: CustomerAssignIn,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.assign_crm_customer(tenant_id=tenant_id, customer_id=customer_id, assign_in=assign_in, user_id=current_user.id, db=db)


@router.patch("/customers/{customer_id}/status")
def update_customer_status(
    customer_id: int,
    status_in: CustomerStatusUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.update_crm_customer_status(tenant_id=tenant_id, customer_id=customer_id, status_in=status_in, user_id=current_user.id, db=db)


@router.get("/analytics/summary", response_model=SalesCrmAnalyticsSummaryOut, dependencies=[Depends(require_tenant_feature("rep_analytics"))])
def get_sales_analytics_summary(
    period: str = Query(default="30d"),
    from_date: Optional[str] = Query(default=None),
    to_date: Optional[str] = Query(default=None),
    employee_id: Optional[int] = Query(default=None),
    service: Optional[str] = Query(default=None),
    customer_id: Optional[int] = Query(default=None),
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_sales_crm_analytics(
        tenant_id=tenant_id,
        db=db,
        period=period,
        from_date=from_date,
        to_date=to_date,
        employee_id=employee_id,
        service=service,
        customer_id=customer_id,
    )


@router.get("/customers/{customer_id}/360", response_model=Customer360Response)
def get_customer_360(
    customer_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_customer_360(tenant_id=tenant_id, customer_id=customer_id, db=db, viewer=current_user)
