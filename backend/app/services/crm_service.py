import datetime
import uuid
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_
from fastapi import HTTPException, status

from app.models.crm import CRMLead, CRMFollowUp, CRMTask, CRMActivity, CRMQuotation
from app.models.user import User
from app.models.shipment import Shipment
from app.models.kyc import KYCDocument
from app.models.support import SupportTicket
from app.models.audit_log import AuditLog
from app.schemas.crm import (
    LeadCreate, LeadUpdate, LeadStageUpdate, LeadConvertRequest,
    FollowUpCreate, FollowUpUpdate,
    TaskCreate, TaskUpdate,
    ActivityCreate,
    QuotationCreate, QuotationAcceptRequest,
    CrmDashboardStats, Customer360Response
)
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing
from app.services.shipment_service import create_shipment
from app.schemas.shipment import ShipmentCreate
from app.core.security import get_password_hash


# --- Dashboard ---
def get_crm_dashboard(tenant_id: int, db: Session) -> CrmDashboardStats:
    now = datetime.datetime.utcnow()
    today_start = datetime.datetime(now.year, now.month, now.day)
    today_end = today_start + datetime.timedelta(days=1)

    leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id).all()
    total_leads = len(leads)
    new_leads = sum(1 for l in leads if l.pipeline_stage == "New")
    qualified_leads = sum(1 for l in leads if l.pipeline_stage in ("Qualified", "Requirement Identified", "Quotation Sent", "Negotiation"))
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
            auto_email = search_email or f"customer_{lead.id}_{uuid.uuid4().hex[:6]}@uniex.in"
            customer = User(
                tenant_id=tenant_id,
                email=auto_email,
                full_name=convert_in.customer_name or lead.full_name,
                phone=search_phone,
                hashed_password=get_password_hash(convert_in.password or "Customer@123"),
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
    pricing_res = calculate_pricing(p_req, db)
    
    # Pick requested courier plan or default to first/standard
    plan_quote = None
    if q_in.courier_name:
        for plan in [pricing_res.basic, pricing_res.standard, pricing_res.premium]:
            if plan and (q_in.courier_name.lower() in plan.carrier.lower() or q_in.courier_name.lower() in plan.name.lower()):
                plan_quote = plan
                break
    if not plan_quote:
        plan_quote = pricing_res.standard or pricing_res.basic or pricing_res.premium

    quote_num = f"QUO-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"
    
    discount = q_in.discount_amount or 0.0
    final_tot = max(0.0, plan_quote.total_price - discount)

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
        courier_name=plan_quote.carrier,
        service_name=plan_quote.name,
        estimated_days=plan_quote.estimated_days,
        base_rate=plan_quote.base_price,
        fuel_surcharge=plan_quote.fuel_surcharge,
        gst_amount=plan_quote.gst,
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

    shipment = create_shipment(shipment_payload, customer_id=cust_id, db=db)
    shipment.tenant_id = tenant_id

    quote.status = "accepted"
    quote.converted_shipment_id = shipment.id
    db.commit()

    # Log Activity
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=quote.lead_id,
        customer_id=cust_id,
        user_id=user_id,
        activity_type="Quote Accepted",
        notes=f"Quote #{quote.quote_number} accepted! Created Booking #{shipment.booking_number}.",
    )
    db.add(activity)
    db.commit()
    return shipment


# --- Customer 360 ---
def get_customer_360(tenant_id: int, customer_id: int, db: Session) -> Customer360Response:
    customer = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    shipments = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == customer_id).order_by(desc(Shipment.created_at)).all()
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
                "document_type": k.document_type,
                "status": k.status,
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
        timeline=events[:30],
    )
