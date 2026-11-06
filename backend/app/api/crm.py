from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status, UploadFile, File
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user, require_role
from app.core.tenant import get_current_tenant_id, require_tenant_feature
from app.models.user import User

# CRM is an internal sales tool — customers must never access it.
_CRM_ROLES = ("superadmin", "admin", "marketing", "crm", "operations", "finance")
from app.schemas.crm import (
    LeadCreate, LeadUpdate, LeadStageUpdate, LeadConvertRequest, LeadOut,
    FollowUpCreate, FollowUpUpdate, FollowUpOut,
    TaskCreate, TaskUpdate, TaskOut,
    ActivityCreate, ActivityOut,
    QuotationCreate, QuotationRequestCreate, QuotationUpdate, QuotationStatusUpdate, QuotationBreakdownOut, QuotationOut, QuotationAcceptRequest,
    CrmDashboardStats, Customer360Response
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


# --- Leads ---
@router.get("/leads", response_model=List[LeadOut])
def list_leads(
    query: Optional[str] = None,
    stage: Optional[str] = None,
    source: Optional[str] = None,
    assigned_id: Optional[int] = None,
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
    )
    res = []
    for l in leads:
        out = LeadOut.from_orm(l)
        out.assigned_user_name = l.assigned_user.full_name if l.assigned_user else None
        res.append(out)
    return res


@router.post("/leads/import-csv")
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


@router.post("/leads", response_model=LeadOut, status_code=status.HTTP_201_CREATED)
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


@router.patch("/leads/{lead_id}/stage", response_model=LeadOut)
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


@router.post("/leads/{lead_id}/convert")
def convert_lead(
    lead_id: int,
    convert_in: LeadConvertRequest,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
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
@router.get("/pipeline")
def get_pipeline(
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_pipeline_kanban(tenant_id=tenant_id, db=db)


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


# --- Quotations ---
@router.get("/quotes", response_model=List[QuotationOut])
def list_quotes(
    lead_id: Optional[int] = None,
    customer_id: Optional[int] = None,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.list_quotations(
        tenant_id=tenant_id,
        db=db,
        lead_id=lead_id,
        customer_id=customer_id,
    )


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


@router.post("/quotes", response_model=QuotationOut, status_code=status.HTTP_201_CREATED)
def create_quote(
    q_in: QuotationCreate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.create_crm_quotation(tenant_id=tenant_id, q_in=q_in, user_id=current_user.id, db=db)


@router.get("/quotes/{quote_id}/breakdown", response_model=QuotationBreakdownOut)
def get_quote_breakdown(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: View detailed vendor base cost, fuel, tax, GST, margin, and floor compliance for a quote."""
    return crm_service.get_quotation_breakdown(tenant_id=tenant_id, quote_id=quote_id, db=db)


@router.patch("/quotes/{quote_id}", response_model=QuotationOut)
def update_quote(
    quote_id: int,
    q_in: QuotationUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Edit quote destination, weight, dimensions, discount, notes, or status."""
    return crm_service.update_crm_quotation(tenant_id=tenant_id, quote_id=quote_id, q_in=q_in, user_id=current_user.id, db=db)


@router.delete("/quotes/{quote_id}")
def delete_quote(
    quote_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Delete quotation."""
    crm_service.delete_crm_quotation(tenant_id=tenant_id, quote_id=quote_id, db=db)
    return {"success": True, "message": f"Quotation #{quote_id} deleted successfully"}


@router.patch("/quotes/{quote_id}/status", response_model=QuotationOut)
def update_quote_status(
    quote_id: int,
    status_in: QuotationStatusUpdate,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    """Staff-only: Approve, discount, send, or reject customer quotation request."""
    return crm_service.update_quotation_status(tenant_id=tenant_id, quote_id=quote_id, status_in=status_in, user_id=current_user.id, db=db)


@router.post("/quotes/{quote_id}/accept")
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


# --- Customer 360 ---
@router.get("/customers/{customer_id}/360", response_model=Customer360Response)
def get_customer_360(
    customer_id: int,
    tenant_id: int = Depends(get_current_tenant_id),
    current_user: User = Depends(require_role(*_CRM_ROLES)),
    db: Session = Depends(get_db),
):
    return crm_service.get_customer_360(tenant_id=tenant_id, customer_id=customer_id, db=db, viewer=current_user)
