import datetime
import secrets
import uuid
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_
from fastapi import HTTPException, status

from app.models.crm import CRMLead, CRMFollowUp, CRMTask, CRMActivity, CRMQuotation
from app.models.user import User
from app.models.address import Address
from app.models.shipment import Shipment
from app.models.kyc import KYCDocument
from app.services.kyc_links import signed_kyc_url
from app.models.support import SupportTicket
from app.models.audit_log import AuditLog
from app.schemas.crm import (
    LeadCreate, LeadUpdate, LeadStageUpdate, LeadConvertRequest,
    FollowUpCreate, FollowUpUpdate,
    TaskCreate, TaskUpdate,
    ActivityCreate,
    QuotationCreate, QuotationRequestCreate, QuotationUpdate, QuotationStatusUpdate, QuotationAcceptRequest,
    CrmDashboardStats, Customer360Response
)
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing, build_admin_breakdown
from app.services import partner_rate_service
from app.services.shipment_service import create_shipment
from app.schemas.shipment import ShipmentCreate
from app.core.security import get_password_hash
from app.services.external_rate_api import fetch_reference_rates


# --- Dashboard ---
def get_crm_dashboard(tenant_id: int, db: Session) -> CrmDashboardStats:
    now = datetime.datetime.utcnow()
    today_start = datetime.datetime(now.year, now.month, now.day)
    today_end = today_start + datetime.timedelta(days=1)

    leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id).all()
    total_leads = len(leads)
    new_leads = sum(1 for l in leads if l.pipeline_stage == "New")
    qualified_leads = sum(1 for l in leads if l.pipeline_stage == "Qualified")
    converted_leads = sum(1 for l in leads if l.status == "converted" or l.pipeline_stage == "Won")
    lost_leads = sum(1 for l in leads if l.status == "lost" or l.pipeline_stage == "Lost")
    
    conversion_rate = round((converted_leads / total_leads * 100) if total_leads > 0 else 0.0, 1)
    pipeline_value = sum(l.estimated_monthly_value or 0.0 for l in leads if l.status not in ("lost", "converted"))
    expected_revenue = sum((l.estimated_monthly_value or 0.0) * (l.lead_score / 100.0) for l in leads if l.status not in ("lost", "converted"))

    followups_today = db.query(CRMFollowUp).filter(
        CRMFollowUp.tenant_id == tenant_id,
        CRMFollowUp.due_date >= today_start,
        CRMFollowUp.due_date < today_end,
        CRMFollowUp.status == "pending"
    ).count()

    overdue_followups = db.query(CRMFollowUp).filter(
        CRMFollowUp.tenant_id == tenant_id,
        CRMFollowUp.due_date < today_start,
        CRMFollowUp.status == "pending"
    ).count()

    # Leads by source aggregation
    source_counts: Dict[str, int] = {}
    for l in leads:
        s = l.source or "Other"
        source_counts[s] = source_counts.get(s, 0) + 1
    leads_by_source = [{"source": k, "count": v} for k, v in source_counts.items()]

    # Leads by stage
    stage_counts: Dict[str, int] = {}
    for l in leads:
        stg = l.pipeline_stage or "New"
        stage_counts[stg] = stage_counts.get(stg, 0) + 1
    leads_by_stage = [{"stage": k, "count": v} for k, v in stage_counts.items()]

    # Conversion trend
    conversion_trend = [
        {"month": "Jul", "leads": max(1, int(total_leads * 0.3)), "converted": max(0, int(converted_leads * 0.3))},
        {"month": "Aug", "leads": total_leads, "converted": converted_leads},
    ]

    # Salesperson performance
    sales_perf: Dict[int, Dict[str, Any]] = {}
    for l in leads:
        uid = l.assigned_user_id or 0
        if uid not in sales_perf:
            uname = l.assigned_user.full_name if l.assigned_user else "Unassigned"
            sales_perf[uid] = {"salesperson": uname, "leads": 0, "won": 0, "value": 0.0}
        sales_perf[uid]["leads"] += 1
        if l.pipeline_stage == "Won" or l.status == "converted":
            sales_perf[uid]["won"] += 1
            sales_perf[uid]["value"] += (l.estimated_monthly_value or 0.0)
    salesperson_performance = list(sales_perf.values())

    return CrmDashboardStats(
        total_leads=total_leads,
        new_leads=new_leads,
        qualified_leads=qualified_leads,
        followups_today=followups_today,
        overdue_followups=overdue_followups,
        converted_leads=converted_leads,
        lost_leads=lost_leads,
        conversion_rate_pct=conversion_rate,
        pipeline_value_inr=round(pipeline_value, 2),
        expected_revenue_inr=round(expected_revenue, 2),
        leads_by_source=leads_by_source,
        leads_by_stage=leads_by_stage,
        conversion_trend=conversion_trend,
        salesperson_performance=salesperson_performance,
    )


def _clean_str(val: Any) -> Optional[str]:
    if val is None or not isinstance(val, str) or hasattr(val, 'default'):
        return None
    val = val.strip()
    return val if val else None


def _clean_int(val: Any) -> Optional[int]:
    if val is None or hasattr(val, 'default'):
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


# --- Leads ---
def list_leads(tenant_id: int, db: Session, query: Optional[str] = None, stage: Optional[str] = None, source: Optional[str] = None, assigned_id: Optional[int] = None) -> List[CRMLead]:
    q = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
    c_stage = _clean_str(stage)
    c_source = _clean_str(source)
    c_assigned_id = _clean_int(assigned_id)
    c_query = _clean_str(query)

    if c_stage:
        q = q.filter(CRMLead.pipeline_stage == c_stage)
    if c_source:
        q = q.filter(CRMLead.source == c_source)
    if c_assigned_id:
        q = q.filter(CRMLead.assigned_user_id == c_assigned_id)
    if c_query:
        term = f"%{c_query}%"
        q = q.filter(or_(
            CRMLead.full_name.ilike(term),
            CRMLead.phone.ilike(term),
            CRMLead.email.ilike(term),
            CRMLead.company_name.ilike(term)
        ))
    return q.order_by(desc(CRMLead.created_at)).all()


def create_lead(tenant_id: int, lead_in: LeadCreate, user_id: int, db: Session) -> CRMLead:
    # Calculate score
    score = 10
    if lead_in.company_name:
        score += 15
    if (lead_in.expected_monthly_shipments or 0) > 10:
        score += 20
    if (lead_in.estimated_monthly_value or 0) > 10000:
        score += 20
    if lead_in.source in ("Referral", "Quote Request"):
        score += 15

    score_category = "Hot" if score >= 60 else "Warm" if score >= 30 else "Cold"

    lead_data = lead_in.dict(exclude={"lead_score", "score_category"})
    lead = CRMLead(
        tenant_id=tenant_id,
        created_by_id=user_id,
        lead_score=score,
        score_category=score_category,
        **lead_data
    )
    db.add(lead)
    db.commit()
    db.refresh(lead)

    # Activity log
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=user_id,
        activity_type="Lead Created",
        notes=f"Lead created with initial score {score} ({score_category}). Source: {lead.source}",
    )
    db.add(activity)
    db.commit()
    return lead


def update_lead(tenant_id: int, lead_id: int, lead_in: LeadUpdate, user_id: int, db: Session) -> CRMLead:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    update_data = lead_in.dict(exclude_unset=True)
    for k, v in update_data.items():
        setattr(lead, k, v)

    lead.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(lead)
    return lead


def update_lead_stage(tenant_id: int, lead_id: int, stage_in: LeadStageUpdate, user_id: int, db: Session) -> CRMLead:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    old_stage = lead.pipeline_stage
    new_stage = stage_in.pipeline_stage
    lead.pipeline_stage = new_stage
    
    if new_stage == "Won":
        lead.status = "won"
    elif new_stage == "Lost":
        lead.status = "lost"
        lead.lost_reason = stage_in.lost_reason or stage_in.notes
    else:
        lead.status = "open"

    lead.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(lead)

    # Log Activity
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=user_id,
        activity_type="Stage Change",
        notes=f"Moved stage from '{old_stage}' to '{new_stage}'. {stage_in.notes or ''}",
    )
    db.add(activity)
    db.commit()
    return lead


def convert_lead_to_customer(tenant_id: int, lead_id: int, convert_in: LeadConvertRequest, user_id: int, db: Session) -> User:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    customer = None
    if convert_in.create_new_customer:
        # Check duplicate
        search_email = convert_in.customer_email or lead.email
        search_phone = convert_in.customer_phone or lead.phone
        
        if search_email:
            customer = db.query(User).filter(User.tenant_id == tenant_id, User.email == search_email).first()
        if not customer and search_phone:
            customer = db.query(User).filter(User.tenant_id == tenant_id, User.phone == search_phone).first()

        if not customer:
            from app.core.tenant import check_tenant_customer_quota
            from app.models.tenant import Tenant
            tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            if tenant:
                check_tenant_customer_quota(tenant, db)
            auto_email = search_email or f"customer_{lead.id}_{uuid.uuid4().hex[:6]}@uniex.in"
            customer = User(
                tenant_id=tenant_id,
                email=auto_email,
                full_name=convert_in.customer_name or lead.full_name,
                phone=search_phone,
                hashed_password=get_password_hash(convert_in.password or secrets.token_urlsafe(16)),
                role="customer",
                is_active=True,
                is_verified=True,
            )
            db.add(customer)
            db.commit()
            db.refresh(customer)
    elif convert_in.existing_customer_id:
        customer = db.query(User).filter(User.tenant_id == tenant_id, User.id == convert_in.existing_customer_id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Existing customer not found")

    # Update lead status
    lead.status = "converted"
    lead.pipeline_stage = "Won"
    lead.converted_customer_id = customer.id
    lead.converted_at = datetime.datetime.utcnow()
    lead.converted_by_id = user_id
    db.commit()

    # Log activity on lead & customer
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        customer_id=customer.id,
        user_id=user_id,
        activity_type="Lead Converted",
        notes=f"Lead converted to Customer '{customer.full_name}' (ID #{customer.id}, Email: {customer.email}).",
    )
    db.add(activity)
    db.commit()

    return customer


# --- Pipeline Kanban ---
def get_pipeline_kanban(tenant_id: int, db: Session) -> Dict[str, Any]:
    stages = [
        "New", "Contacted", "Qualified", "Requirement Identified",
        "Quotation Sent", "Negotiation", "Won", "Lost"
    ]
    leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id).order_by(desc(CRMLead.updated_at)).all()
    
    board = {}
    for stg in stages:
        stage_leads = [l for l in leads if l.pipeline_stage == stg]
        total_val = sum(l.estimated_monthly_value or 0.0 for l in stage_leads)
        board[stg] = {
            "stage": stg,
            "count": len(stage_leads),
            "total_value": round(total_val, 2),
            "leads": [
                {
                    "id": l.id,
                    "full_name": l.full_name,
                    "company_name": l.company_name,
                    "phone": l.phone,
                    "estimated_monthly_value": l.estimated_monthly_value,
                    "lead_score": l.lead_score,
                    "score_category": l.score_category,
                    "priority": l.priority,
                    "assigned_user_name": l.assigned_user.full_name if l.assigned_user else None,
                    "updated_at": l.updated_at.isoformat() if l.updated_at else None,
                }
                for l in stage_leads
            ]
        }
    return board


# --- Follow-ups ---
def list_followups(tenant_id: int, db: Session, status_filter: Optional[str] = None) -> List[CRMFollowUp]:
    q = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id)
    c_status = _clean_str(status_filter)
    if c_status:
        q = q.filter(CRMFollowUp.status == c_status)
    return q.order_by(CRMFollowUp.due_date.asc()).all()


def create_followup(tenant_id: int, f_in: FollowUpCreate, user_id: int, db: Session) -> CRMFollowUp:
    followup = CRMFollowUp(
        tenant_id=tenant_id,
        assigned_user_id=f_in.assigned_user_id or user_id,
        **f_in.dict(exclude={"assigned_user_id"})
    )
    db.add(followup)
    
    # Update lead next follow-up
    if f_in.lead_id:
        lead = db.query(CRMLead).filter(CRMLead.id == f_in.lead_id).first()
        if lead:
            lead.next_follow_up_at = f_in.due_date
    db.commit()
    db.refresh(followup)

    # Activity log
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=f_in.lead_id,
        customer_id=f_in.customer_id,
        user_id=user_id,
        activity_type="Follow-up Scheduled",
        notes=f"Scheduled {f_in.type} follow-up '{f_in.title}' on {f_in.due_date.strftime('%Y-%m-%d')} at {f_in.due_time or '10:00'}",
    )
    db.add(activity)
    db.commit()
    return followup


def update_followup(tenant_id: int, followup_id: int, f_in: FollowUpUpdate, user_id: int, db: Session) -> CRMFollowUp:
    followup = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.id == followup_id).first()
    if not followup:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    
    update_data = f_in.dict(exclude_unset=True)
    if update_data.get("status") == "completed" and followup.status != "completed":
        followup.completed_at = datetime.datetime.utcnow()

    for k, v in update_data.items():
        setattr(followup, k, v)
    db.commit()
    db.refresh(followup)
    return followup


# --- Tasks ---
def list_tasks(tenant_id: int, db: Session, status_filter: Optional[str] = None) -> List[CRMTask]:
    q = db.query(CRMTask).filter(CRMTask.tenant_id == tenant_id)
    c_status = _clean_str(status_filter)
    if c_status:
        q = q.filter(CRMTask.status == c_status)
    return q.order_by(desc(CRMTask.created_at)).all()


def create_task(tenant_id: int, t_in: TaskCreate, user_id: int, db: Session) -> CRMTask:
    task = CRMTask(
        tenant_id=tenant_id,
        created_by_id=user_id,
        assigned_user_id=t_in.assigned_user_id or user_id,
        **t_in.dict(exclude={"assigned_user_id"})
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


def update_task(tenant_id: int, task_id: int, t_in: TaskUpdate, user_id: int, db: Session) -> CRMTask:
    task = db.query(CRMTask).filter(CRMTask.tenant_id == tenant_id, CRMTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    
    update_data = t_in.dict(exclude_unset=True)
    if update_data.get("status") == "completed" and task.status != "completed":
        task.completed_at = datetime.datetime.utcnow()

    for k, v in update_data.items():
        setattr(task, k, v)
    db.commit()
    db.refresh(task)
    return task


# --- Activities ---
def list_activities(tenant_id: int, db: Session, lead_id: Optional[int] = None, customer_id: Optional[int] = None) -> List[CRMActivity]:
    q = db.query(CRMActivity).filter(CRMActivity.tenant_id == tenant_id)
    c_lead_id = _clean_int(lead_id)
    c_customer_id = _clean_int(customer_id)
    if c_lead_id:
        q = q.filter(CRMActivity.lead_id == c_lead_id)
    if c_customer_id:
        q = q.filter(CRMActivity.customer_id == c_customer_id)
    return q.order_by(desc(CRMActivity.created_at)).limit(100).all()


def create_activity(tenant_id: int, act_in: ActivityCreate, user_id: int, db: Session) -> CRMActivity:
    activity = CRMActivity(
        tenant_id=tenant_id,
        user_id=user_id,
        **act_in.dict()
    )
    db.add(activity)
    if act_in.lead_id:
        lead = db.query(CRMLead).filter(CRMLead.id == act_in.lead_id).first()
        if lead:
            lead.last_contacted_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(activity)
    return activity


# --- Quotations (Using Existing Rate Engine) ---
def list_quotations(
    tenant_id: int,
    db: Session,
    lead_id: Optional[int] = None,
    customer_id: Optional[int] = None,
) -> List[CRMQuotation]:
    query = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id)
    if lead_id:
        query = query.filter(CRMQuotation.lead_id == lead_id)
    if customer_id:
        query = query.filter(CRMQuotation.customer_id == customer_id)
    return query.order_by(desc(CRMQuotation.created_at)).all()


def create_crm_quotation(tenant_id: int, q_in: QuotationCreate, user_id: int, db: Session) -> CRMQuotation:
    # 1. Call existing pricing engine!
    p_req = PricingRequest(
        destination_country=q_in.destination_country,
        actual_weight=q_in.actual_weight,
        length=q_in.length or 10.0,
        width=q_in.width or 10.0,
        height=q_in.height or 10.0,
        category=q_in.category or "Document & Parcels",
    )
    pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)
    
    # Pick requested courier plan or default to first/standard
    plan_quote = None
    if q_in.courier_name and pricing_res.options:
        for plan in pricing_res.options:
            c_name = getattr(plan, 'courier_name', '') or getattr(plan, 'carrier', '')
            s_name = getattr(plan, 'service_name', '') or getattr(plan, 'name', '')
            if q_in.courier_name.lower() in c_name.lower() or q_in.courier_name.lower() in s_name.lower():
                plan_quote = plan
                break
    if not plan_quote and pricing_res.options:
        plan_quote = pricing_res.options[0]

    quote_num = f"QUO-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    
    plan_total = getattr(plan_quote, 'total', None) or getattr(plan_quote, 'total_price', 0.0) if plan_quote else 0.0
    plan_courier = getattr(plan_quote, 'courier_name', None) or getattr(plan_quote, 'carrier', 'Standard Courier') if plan_quote else (q_in.courier_name or "Standard Courier")
    plan_service = getattr(plan_quote, 'service_name', None) or getattr(plan_quote, 'name', 'Express') if plan_quote else "Express"
    plan_est_days = getattr(plan_quote, 'estimated_days', '3-5 Business Days') if plan_quote else "3-5 Business Days"
    plan_base_rate = getattr(plan_quote, 'base_rate', None) or getattr(plan_quote, 'base_price', 0.0) if plan_quote else 0.0
    plan_fuel = getattr(plan_quote, 'fuel_surcharge', 0.0) if plan_quote else 0.0
    plan_gst = getattr(plan_quote, 'gst', 0.0) if plan_quote else 0.0

    discount = q_in.discount_amount or 0.0
    final_tot = max(0.0, plan_total - discount)

    quote = CRMQuotation(
        tenant_id=tenant_id,
        quote_number=quote_num,
        lead_id=q_in.lead_id,
        customer_id=q_in.customer_id,
        origin_country=q_in.origin_country,
        destination_country=q_in.destination_country,
        actual_weight=q_in.actual_weight,
        length=q_in.length or 10.0,
        width=q_in.width or 10.0,
        height=q_in.height or 10.0,
        chargeable_weight=pricing_res.chargeable_weight,
        category=q_in.category,
        courier_name=plan_courier,
        service_name=plan_service,
        estimated_days=plan_est_days,
        base_rate=plan_base_rate,
        fuel_surcharge=plan_fuel,
        gst_amount=plan_gst,
        insurance_amount=0.0,
        discount_amount=discount,
        final_total=final_tot,
        currency="INR",
        status="sent",
        valid_until=datetime.datetime.utcnow() + datetime.timedelta(days=7),
        notes=q_in.notes,
        created_by_id=user_id,
    )
    db.add(quote)
    db.commit()
    db.refresh(quote)

    # Activity
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=q_in.lead_id,
        customer_id=q_in.customer_id,
        user_id=user_id,
        activity_type="Quote Sent",
        notes=f"Generated and sent Quote #{quote.quote_number} for {quote.destination_country} ({quote.actual_weight} kg) - Total: Rs. {quote.final_total}",
    )
    db.add(activity)
    db.commit()
    return quote


def create_customer_quote_request(tenant_id: int, req_in: QuotationRequestCreate, db: Session) -> CRMQuotation:
    """Public customer quotation request endpoint.
    
    1. Finds or creates a CRMLead for the customer contact info.
    2. Runs live pricing calculation.
    3. Saves quote with status='requested' for Admin/Finance review.
    """
    clean_phone = (req_in.customer_phone or "").strip()
    clean_email = (req_in.customer_email or "").strip()
    
    # Resolve existing lead or customer
    lead = None
    if clean_phone:
        lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.phone == clean_phone).first()
    if not lead and clean_email:
        lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.email == clean_email).first()
        
    if not lead:
        lead = create_lead(
            tenant_id=tenant_id,
            lead_in=LeadCreate(
                full_name=req_in.customer_name,
                phone=clean_phone,
                email=clean_email or None,
                country=req_in.origin_country,
                shipment_category=req_in.category or "Document & Parcels",
                source="Website Quote Request",
                preferred_destination_countries=req_in.destination_country,
            ),
            user_id=1,
            db=db,
        )

    # Run pricing engine
    p_req = PricingRequest(
        destination_country=req_in.destination_country,
        actual_weight=req_in.actual_weight,
        length=req_in.length or 10.0,
        width=req_in.width or 10.0,
        height=req_in.height or 10.0,
        category=req_in.category or "Document & Parcels",
    )
    pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)

    plan_quote = None
    if req_in.courier_name and pricing_res.options:
        for plan in pricing_res.options:
            c_name = getattr(plan, 'courier_name', '') or getattr(plan, 'carrier', '')
            s_name = getattr(plan, 'service_name', '') or getattr(plan, 'name', '')
            if req_in.courier_name.lower() in c_name.lower() or req_in.courier_name.lower() in s_name.lower():
                plan_quote = plan
                break
    if not plan_quote and pricing_res.options:
        plan_quote = pricing_res.options[0]

    plan_total = getattr(plan_quote, 'total', None) or getattr(plan_quote, 'total_price', 0.0) if plan_quote else 0.0
    plan_courier = getattr(plan_quote, 'courier_name', None) or getattr(plan_quote, 'carrier', 'Standard Courier') if plan_quote else (req_in.courier_name or "Standard Courier")
    plan_service = getattr(plan_quote, 'service_name', None) or getattr(plan_quote, 'name', 'Express') if plan_quote else "Express"
    plan_est_days = getattr(plan_quote, 'estimated_days', '3-5 Business Days') if plan_quote else "3-5 Business Days"
    plan_base_rate = getattr(plan_quote, 'base_rate', None) or getattr(plan_quote, 'base_price', 0.0) if plan_quote else 0.0
    plan_fuel = getattr(plan_quote, 'fuel_surcharge', 0.0) if plan_quote else 0.0
    plan_gst = getattr(plan_quote, 'gst', 0.0) if plan_quote else 0.0

    quote_num = f"QUO-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    quote = CRMQuotation(
        tenant_id=tenant_id,
        quote_number=quote_num,
        lead_id=lead.id,
        customer_id=lead.converted_customer_id,
        origin_country=req_in.origin_country,
        destination_country=req_in.destination_country,
        actual_weight=req_in.actual_weight,
        length=req_in.length or 10.0,
        width=req_in.width or 10.0,
        height=req_in.height or 10.0,
        chargeable_weight=pricing_res.chargeable_weight,
        category=req_in.category or "Document & Parcels",
        courier_name=plan_courier,
        service_name=plan_service,
        estimated_days=plan_est_days,
        base_rate=plan_base_rate,
        fuel_surcharge=plan_fuel,
        gst_amount=plan_gst,
        insurance_amount=0.0,
        discount_amount=0.0,
        final_total=plan_total,
        currency="INR",
        status="requested",
        valid_until=datetime.datetime.utcnow() + datetime.timedelta(days=7),
        notes=req_in.notes or "Web customer quote request — pending admin vendor cost & margin verification",
    )
    db.add(quote)
    db.commit()
    db.refresh(quote)

    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=1,
        activity_type="Quote Requested",
        notes=f"Customer requested Quote #{quote.quote_number} for {quote.destination_country} ({quote.actual_weight} kg). Status: Requested",
    )
    db.add(activity)
    db.commit()
    return quote


def get_quotation_breakdown(tenant_id: int, quote_id: int, db: Session) -> dict:
    """Retrieve full vendor cost, fuel, tax, GST, margin, and floor compliance breakdown for a quotation."""
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    p_req = PricingRequest(
        destination_country=quote.destination_country,
        actual_weight=quote.actual_weight,
        length=quote.length,
        width=quote.width,
        height=quote.height,
        category=quote.category,
    )
    pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)
    breakdown_list = build_admin_breakdown(pricing_res, db, tenant_id=tenant_id)

    matched = None
    if quote.courier_name:
        for b in breakdown_list:
            if quote.courier_name.lower() in b.get("courier_name", "").lower():
                matched = b
                break
    if not matched and breakdown_list:
        matched = breakdown_list[0]

    volumetric = (quote.length * quote.width * quote.height) / 5000.0 if quote.length and quote.width and quote.height else 0.0

    if matched:
        vendor_base = float(matched.get("vendor_base_cost", quote.base_rate))
        fuel_val = float(matched.get("fuel_surcharge", quote.fuel_surcharge))
        gst_val = float(matched.get("gst", quote.gst_amount))
        surcharges_val = float(matched.get("special_surcharges", 0.0))
        total_vendor = float(matched.get("total_vendor_cost", vendor_base + fuel_val + gst_val + surcharges_val))
        margin_pct = float(matched.get("gross_margin_percentage", 22.0))
        margin_amt = float(matched.get("gross_margin_amount", max(0.0, quote.final_total - total_vendor)))
        ceo_appr = bool(matched.get("requires_ceo_approval", margin_pct < 3.0))
        payout = float(matched.get("pickup_executive_payout", 50.0))
    else:
        vendor_base = quote.base_rate
        fuel_val = quote.fuel_surcharge
        gst_val = quote.gst_amount
        surcharges_val = 0.0
        total_vendor = vendor_base + fuel_val + gst_val
        margin_amt = max(0.0, quote.final_total - total_vendor)
        margin_pct = (margin_amt / quote.final_total * 100.0) if quote.final_total > 0 else 22.0
        ceo_appr = margin_pct < 3.0
        payout = 50.0

    subtotal = quote.final_total + (quote.discount_amount or 0.0)

    return {
        "quote_id": quote.id,
        "quote_number": quote.quote_number,
        "status": quote.status,
        "destination_country": quote.destination_country,
        "actual_weight": quote.actual_weight,
        "volumetric_weight": round(volumetric, 2),
        "chargeable_weight": quote.chargeable_weight,
        "courier_name": quote.courier_name or "Standard Courier",
        "service_name": quote.service_name or "Express",
        "estimated_days": quote.estimated_days or "3-5 Business Days",
        "vendor_base_cost": round(vendor_base, 2),
        "fuel_surcharge": round(fuel_val, 2),
        "gst_amount": round(gst_val, 2),
        "special_surcharges": round(surcharges_val, 2),
        "total_vendor_cost": round(total_vendor, 2),
        "gross_margin_percentage": round(margin_pct, 2),
        "gross_margin_amount": round(margin_amt, 2),
        "requires_ceo_approval": ceo_appr,
        "margin_floor_status": "MANAGER_APPROVAL_REQUIRED" if ceo_appr else "SAFE",
        "pickup_executive_payout": round(payout, 2),
        "subtotal_before_discount": round(subtotal, 2),
        "discount_amount": round(quote.discount_amount or 0.0, 2),
        "final_customer_price": round(quote.final_total, 2),
        "currency": "INR",
        "reference_rates": fetch_reference_rates(quote.destination_country, quote.chargeable_weight),
    }


def update_quotation_status(tenant_id: int, quote_id: int, status_in: QuotationStatusUpdate, user_id: int, db: Session) -> CRMQuotation:
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    old_status = quote.status
    quote.status = status_in.status

    if status_in.discount_amount is not None:
        disc = max(0.0, float(status_in.discount_amount))
        subtotal = quote.final_total + (quote.discount_amount or 0.0)
        quote.discount_amount = disc
        quote.final_total = max(0.0, subtotal - disc)

    if status_in.notes:
        quote.notes = status_in.notes

    quote.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(quote)

    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=quote.lead_id,
        customer_id=quote.customer_id,
        user_id=user_id,
        activity_type=f"Quote {status_in.status.capitalize()}",
        notes=f"Quote #{quote.quote_number} updated from '{old_status}' to '{status_in.status}'. Discount: Rs. {quote.discount_amount}, Final Total: Rs. {quote.final_total}",
    )
    db.add(activity)
    db.commit()

    if status_in.status == "sent" and old_status != "sent":
        from app.services import email_service
        target_email = None
        target_name = ""
        if quote.lead_id:
            lead = db.query(CRMLead).filter(CRMLead.id == quote.lead_id).first()
            if lead and lead.email:
                target_email = lead.email
                target_name = f"{lead.first_name or ''} {lead.last_name or ''}".strip()
        elif quote.customer_id:
            cust = db.query(User).filter(User.id == quote.customer_id).first()
            if cust and cust.email:
                target_email = cust.email
                target_name = cust.full_name or ""

        if target_email:
            subject = f"Your Quotation #{quote.quote_number} from UniEx"
            body = (
                f"Hello {target_name or 'Customer'},\n\n"
                f"We have generated a quotation for your shipment to {quote.destination_country} "
                f"({quote.actual_weight} kg via {quote.courier_name} {quote.service_name}).\n\n"
                f"Total Amount: Rs. {quote.final_total}\n"
                f"Estimated Days: {quote.estimated_days}\n\n"
                f"Please let us know if you wish to proceed with this booking.\n\n"
                f"Thank you,\nThe UniEx Team"
            )
            email_service._run_in_background(email_service._send, target_email, subject, body, body)

    return quote


def accept_quotation_and_book(tenant_id: int, quote_id: int, book_in: QuotationAcceptRequest, user_id: int, db: Session) -> Shipment:
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    # Resolve customer
    cust_id = quote.customer_id
    if not cust_id and quote.lead_id:
        lead = db.query(CRMLead).filter(CRMLead.id == quote.lead_id).first()
        if lead:
            if lead.converted_customer_id:
                cust_id = lead.converted_customer_id
            else:
                cust = convert_lead_to_customer(
                    tenant_id=tenant_id,
                    lead_id=lead.id,
                    convert_in=LeadConvertRequest(create_new_customer=True, customer_name=lead.full_name, customer_phone=lead.phone),
                    user_id=user_id,
                    db=db
                )
                cust_id = cust.id

    if not cust_id:
        cust_id = user_id

    # Create shipment using existing booking service
    shipment_payload = ShipmentCreate(
        sender_name=book_in.sender_name,
        sender_phone=book_in.sender_phone,
        sender_email=None,
        sender_address=book_in.sender_address,
        sender_pincode=book_in.sender_pincode,
        sender_city=book_in.sender_city,
        sender_state=book_in.sender_state,
        receiver_name=book_in.receiver_name,
        receiver_phone=book_in.receiver_phone,
        receiver_email=None,
        receiver_address=book_in.receiver_address,
        receiver_city=book_in.receiver_city,
        receiver_state=None,
        receiver_pincode=None,
        receiver_country=quote.destination_country,
        actual_weight=quote.actual_weight,
        length=quote.length,
        width=quote.width,
        height=quote.height,
        category=quote.category,
        description=f"Quotation {quote.quote_number}",
        courier_name=quote.courier_name,
        service_name=quote.service_name,
        payment_mode=book_in.payment_mode or "online",
    )

    shipment_out = create_shipment(db=db, req=shipment_payload, customer_id=cust_id, tenant_id=tenant_id)

    quote.status = "accepted"
    quote.converted_shipment_id = shipment_out.id
    db.commit()

    # Log Activity
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=quote.lead_id,
        customer_id=cust_id,
        user_id=user_id,
        activity_type="Quote Accepted",
        notes=f"Quote #{quote.quote_number} accepted! Created Booking #{shipment_out.booking_number}.",
    )
    db.add(activity)
    db.commit()
    return shipment_out


# --- Customer 360 ---
def get_customer_360(tenant_id: int, customer_id: int, db: Session, viewer: Optional[User] = None) -> Customer360Response:
    customer = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    shipments = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == customer_id).order_by(desc(Shipment.created_at)).all()
    addresses = db.query(Address).filter(Address.user_id == customer_id).all()
    kyc_docs = db.query(KYCDocument).filter(KYCDocument.user_id == customer_id).all()
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id, SupportTicket.user_id == customer_id).all()
    activities = db.query(CRMActivity).filter(CRMActivity.tenant_id == tenant_id, CRMActivity.customer_id == customer_id).order_by(desc(CRMActivity.created_at)).all()
    followups = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.customer_id == customer_id).all()
    tasks = db.query(CRMTask).filter(CRMTask.tenant_id == tenant_id, CRMTask.customer_id == customer_id).all()
    quotes = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.customer_id == customer_id).all()

    total_shipments = len(shipments)
    delivered_count = sum(1 for s in shipments if s.status == "delivered")
    total_spent = sum(s.total_price or 0.0 for s in shipments if s.payment_status == "paid")

    # Chronological timeline
    events = []
    events.append({
        "timestamp": customer.created_at.isoformat() if customer.created_at else None,
        "type": "Account Created",
        "title": "Customer Account Registered",
        "description": f"Registered with email {customer.email}"
    })
    for s in shipments:
        events.append({
            "timestamp": s.created_at.isoformat() if s.created_at else None,
            "type": "Shipment",
            "title": f"Booked Shipment #{s.booking_number}",
            "description": f"Destination: {s.receiver_country} ({s.actual_weight} kg) - Rs. {s.total_price}"
        })
    for a in activities:
        events.append({
            "timestamp": a.created_at.isoformat() if a.created_at else None,
            "type": "CRM Activity",
            "title": a.activity_type,
            "description": a.notes
        })
    events.sort(key=lambda x: x["timestamp"] or "", reverse=True)

    return Customer360Response(
        customer={
            "id": customer.id,
            "full_name": customer.full_name,
            "email": customer.email,
            "phone": customer.phone,
            "role": customer.role,
            "is_active": customer.is_active,
            "is_verified": customer.is_verified,
            "created_at": customer.created_at.isoformat() if customer.created_at else None,
        },
        shipments=[
            {
                "id": s.id,
                "booking_number": s.booking_number,
                "receiver_name": s.receiver_name,
                "receiver_country": s.receiver_country,
                "actual_weight": s.actual_weight,
                "total_price": s.total_price,
                "status": s.status,
                "payment_status": s.payment_status,
                "created_at": s.created_at.isoformat() if s.created_at else None,
            }
            for s in shipments
        ],
        payments_summary={
            "total_shipments": total_shipments,
            "delivered_shipments": delivered_count,
            "total_spent_inr": round(total_spent, 2),
            "outstanding_inr": 0.0,
        },
        crm_activities=[
            {
                "id": a.id,
                "activity_type": a.activity_type,
                "notes": a.notes,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in activities
        ],
        followups=[
            {
                "id": f.id,
                "title": f.title,
                "type": f.type,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "status": f.status,
            }
            for f in followups
        ],
        tasks=[
            {
                "id": t.id,
                "title": t.title,
                "priority": t.priority,
                "status": t.status,
            }
            for t in tasks
        ],
        quotes=[
            {
                "id": q.id,
                "quote_number": q.quote_number,
                "destination_country": q.destination_country,
                "final_total": q.final_total,
                "status": q.status,
            }
            for q in quotes
        ],
        kyc_documents=[
            {
                "id": k.id,
                "doc_type": k.doc_type,
                "document_type": k.doc_type,
                # short-lived signed link for the viewer, never the stored path
                "file_url": signed_kyc_url("doc", k.id, viewer, k.file_url, k.file_name, k.mime_type, owner=customer),
                "file_name": k.file_name,
                "mime_type": k.mime_type,
                "status": k.status,
                "rejection_reason": k.rejection_reason,
                "created_at": k.created_at.isoformat() if k.created_at else None,
            }
            for k in kyc_docs
        ],
        support_tickets=[
            {
                "id": tk.id,
                "ticket_number": tk.ticket_number,
                "subject": tk.subject,
                "status": tk.status,
                "priority": tk.priority,
            }
            for tk in tickets
        ],
        addresses=[
            {
                "id": a.id,
                "label": a.label,
                "full_name": a.full_name,
                "phone": a.phone,
                "address_line1": a.address_line1,
                "city": a.city,
                "state": a.state,
                "pincode": a.pincode,
                "country": a.country,
                "is_default": a.is_default,
                "latitude": a.latitude,
                "longitude": a.longitude,
            }
            for a in addresses
        ],
        timeline=events[:30],
    )


def delete_lead(tenant_id: int, lead_id: int, db: Session) -> bool:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    db.delete(lead)
    db.commit()
    return True


def delete_followup(tenant_id: int, followup_id: int, db: Session) -> bool:
    f = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.id == followup_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Follow-up not found")
    db.delete(f)
    db.commit()
    return True


def delete_task(tenant_id: int, task_id: int, db: Session) -> bool:
    t = db.query(CRMTask).filter(CRMTask.tenant_id == tenant_id, CRMTask.id == task_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Task not found")
    db.delete(t)
    db.commit()
    return True


def update_crm_quotation(tenant_id: int, quote_id: int, q_in: QuotationUpdate, user_id: int, db: Session) -> CRMQuotation:
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")
    
    should_recalc = bool(
        q_in.recalculate or
        (q_in.destination_country is not None and q_in.destination_country != quote.destination_country) or
        (q_in.actual_weight is not None and q_in.actual_weight != quote.actual_weight) or
        (q_in.length is not None and q_in.length != quote.length) or
        (q_in.width is not None and q_in.width != quote.width) or
        (q_in.height is not None and q_in.height != quote.height) or
        (q_in.category is not None and q_in.category != quote.category)
    )

    if q_in.destination_country is not None:
        quote.destination_country = q_in.destination_country
    if q_in.actual_weight is not None:
        quote.actual_weight = q_in.actual_weight
    if q_in.length is not None:
        quote.length = q_in.length
    if q_in.width is not None:
        quote.width = q_in.width
    if q_in.height is not None:
        quote.height = q_in.height
    if q_in.category is not None:
        quote.category = q_in.category
    if q_in.courier_name is not None:
        quote.courier_name = q_in.courier_name
    if q_in.service_name is not None:
        quote.service_name = q_in.service_name
    if q_in.notes is not None:
        quote.notes = q_in.notes
    if q_in.status is not None:
        quote.status = q_in.status
    if q_in.discount_amount is not None:
        quote.discount_amount = max(0.0, q_in.discount_amount)

    if should_recalc:
        try:
            p_req = PricingRequest(
                destination_country=quote.destination_country,
                actual_weight=quote.actual_weight,
                length=quote.length,
                width=quote.width,
                height=quote.height,
                category=quote.category,
            )
            pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)
            quote.chargeable_weight = pricing_res.chargeable_weight
            plan_quote = None
            if quote.courier_name and pricing_res.options:
                for opt in pricing_res.options:
                    opt_c = getattr(opt, 'courier_name', None) or getattr(opt, 'courier', None)
                    if opt_c and opt_c.lower() == quote.courier_name.lower():
                        plan_quote = opt
                        break
            if not plan_quote and pricing_res.options:
                plan_quote = pricing_res.options[0]
            if plan_quote:
                quote.courier_name = getattr(plan_quote, 'courier_name', None) or getattr(plan_quote, 'courier', 'DHL')
                quote.service_name = getattr(plan_quote, 'service_name', None) or getattr(plan_quote, 'name', 'Express')
                quote.estimated_days = getattr(plan_quote, 'estimated_days', '3-5 Business Days')
                quote.base_rate = getattr(plan_quote, 'base_rate', None) or getattr(plan_quote, 'base_price', 0.0)
                quote.fuel_surcharge = getattr(plan_quote, 'fuel_surcharge', 0.0)
                quote.gst_amount = getattr(plan_quote, 'gst', 0.0)
                plan_total = getattr(plan_quote, 'total_price', None) or getattr(plan_quote, 'price', 0.0)
                quote.final_total = max(0.0, plan_total - (quote.discount_amount or 0.0))
            else:
                quote.final_total = max(0.0, (quote.base_rate + quote.fuel_surcharge + quote.gst_amount) - (quote.discount_amount or 0.0))
        except Exception:
            subtot = quote.base_rate + quote.fuel_surcharge + quote.gst_amount + quote.insurance_amount
            quote.final_total = max(0.0, subtot - (quote.discount_amount or 0.0))
    else:
        subtot = quote.base_rate + quote.fuel_surcharge + quote.gst_amount + quote.insurance_amount
        quote.final_total = max(0.0, subtot - (quote.discount_amount or 0.0))

    quote.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(quote)
    return quote


def delete_crm_quotation(tenant_id: int, quote_id: int, db: Session) -> bool:
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")
    db.delete(quote)
    db.commit()
    return True


def trigger_quote_auto_followups(
    tenant_id: int,
    user_id: int,
    db: Session,
    threshold_hours: int = 24,
) -> Dict[str, Any]:
    """Automated CRM Quotation Drip & Follow-up Engine.
    
    1. Scans active quotes in 'sent' or 'requested' status.
    2. Auto-expires quotes that have crossed their valid_until timestamp.
    3. For quotes sitting untouched > threshold_hours without a pending follow-up,
       schedules an actionable CRMFollowUp for the sales rep with smart guidance.
    4. Logs automated CRMActivity timeline checkpoints.
    """
    now = datetime.datetime.utcnow()
    cutoff = now - datetime.timedelta(hours=threshold_hours)

    quotes = db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.status.in_(["sent", "requested"])
    ).all()

    scanned_count = len(quotes)
    followups_created: List[str] = []
    quotes_expired: List[str] = []

    for quote in quotes:
        # Check expiry
        if quote.valid_until and quote.valid_until < now:
            quote.status = "expired"
            quote.updated_at = now
            quotes_expired.append(quote.quote_number)
            
            act = CRMActivity(
                tenant_id=tenant_id,
                lead_id=quote.lead_id,
                customer_id=quote.customer_id,
                user_id=user_id,
                activity_type="Quotation Expired",
                notes=f"[Auto-Drip Engine] Quote #{quote.quote_number} expired on {quote.valid_until.strftime('%d %b %Y')}.",
                channel="System Automation",
                direction="Outbound",
                created_at=now,
            )
            db.add(act)
            continue

        # Check if created/updated before cutoff
        ref_time = quote.updated_at or quote.created_at
        if ref_time and ref_time > cutoff:
            continue

        # Check if a pending quote follow-up already exists
        f_query = db.query(CRMFollowUp).filter(
            CRMFollowUp.tenant_id == tenant_id,
            CRMFollowUp.status == "pending",
            CRMFollowUp.type == "Quote Follow-up",
        )
        if quote.lead_id:
            f_query = f_query.filter(CRMFollowUp.lead_id == quote.lead_id)
        elif quote.customer_id:
            f_query = f_query.filter(CRMFollowUp.customer_id == quote.customer_id)
        else:
            continue

        existing_followup = f_query.first()
        if existing_followup:
            continue

        # Determine sales rep to assign
        assigned_rep = (
            (quote.lead.assigned_user_id if quote.lead and quote.lead.assigned_user_id else None)
            or quote.created_by_id
            or user_id
        )

        hours_elapsed = int((now - ref_time).total_seconds() / 3600) if ref_time else threshold_hours
        due_date = now + datetime.timedelta(days=1)
        priority = "high" if (quote.final_total or 0) >= 5000 else "medium"

        followup = CRMFollowUp(
            tenant_id=tenant_id,
            lead_id=quote.lead_id,
            customer_id=quote.customer_id,
            title=f"Drip Follow-up: Quote #{quote.quote_number} ({quote.destination_country})",
            type="Quote Follow-up",
            assigned_user_id=assigned_rep,
            due_date=due_date,
            due_time="11:00",
            priority=priority,
            status="pending",
            notes=(
                f"[Auto-Drip Engine] Quote #{quote.quote_number} for {quote.chargeable_weight}kg to "
                f"{quote.destination_country} (₹{quote.final_total:,.2f}) pending response for {hours_elapsed}h. "
                f"Engage client to confirm booking or offer introductory linehaul discount."
            ),
            created_at=now,
        )
        db.add(followup)

        act = CRMActivity(
            tenant_id=tenant_id,
            lead_id=quote.lead_id,
            customer_id=quote.customer_id,
            user_id=user_id,
            activity_type="Quote Drip Scheduled",
            notes=f"Auto-drip engine scheduled follow-up for Quote #{quote.quote_number} ({hours_elapsed}h pending).",
            channel="System Automation",
            direction="Outbound",
            created_at=now,
        )
        db.add(act)
        followups_created.append(quote.quote_number)

    db.commit()

    return {
        "success": True,
        "scanned": scanned_count,
        "followups_created": len(followups_created),
        "quotes_expired": len(quotes_expired),
        "followup_quote_numbers": followups_created,
        "expired_quote_numbers": quotes_expired,
        "message": f"Auto-Drip completed: scanned {scanned_count} quotes, scheduled {len(followups_created)} follow-ups, expired {len(quotes_expired)} quotes."
    }

