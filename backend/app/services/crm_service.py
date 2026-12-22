import datetime
import re
import secrets
import uuid
from typing import Optional, List, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from sqlalchemy import desc, func, or_
from fastapi import HTTPException
from app.services.notification_service import normalize_phone_e164

from app.models.crm import CRMLead, CRMFollowUp, CRMTask, CRMActivity, CRMQuotation
from app.models.user import User
from app.models.address import Address
from app.models.shipment import Shipment
from app.models.kyc import KYCDocument
from app.services.kyc_links import signed_kyc_url
from app.models.support import SupportTicket
from app.schemas.crm import (
    LeadCreate, LeadUpdate, LeadStageUpdate, LeadConvertRequest,
    FollowUpCreate, FollowUpUpdate,
    TaskCreate, TaskUpdate,
    ActivityCreate,
    CustomerCreate, CustomerUpdate, CustomerAssignIn, CustomerStatusUpdate, CustomerDuplicateCheckIn,
    QuotationCreate, QuotationRequestCreate, QuotationUpdate, QuotationStatusUpdate, QuotationAcceptRequest,
    CrmDashboardStats, Customer360Response
)
from app.services import audit_service
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing, build_admin_breakdown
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

    # Real 6-month conversion trend from CRMLead timestamps
    conversion_trend = []
    for months_ago in range(5, -1, -1):
        y = now.year
        m = now.month - months_ago
        while m <= 0:
            m += 12
            y -= 1
        m_start = datetime.datetime(y, m, 1)
        m_end = datetime.datetime(y + 1, 1, 1) if m == 12 else datetime.datetime(y, m + 1, 1)
        m_leads = [l for l in leads if l.created_at and m_start <= l.created_at < m_end]
        m_conv = sum(
            1
            for l in m_leads
            if l.status == "converted" or l.pipeline_stage == "Won"
        )
        conversion_trend.append({
            "month": m_start.strftime("%b %y"),
            "leads": len(m_leads),
            "converted": m_conv,
        })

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
VALID_PIPELINE_STAGES = (
    "New",
    "Contacted",
    "Qualified",
    "Proposal Required",
    "Requirement Identified",
    "Quotation Sent",
    "Negotiation",
    "Won",
    "Converted",
    "Lost",
)

_STAFF_CRM_ASSIGNEE_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance", "hub_manager")


def _validate_staff_assignee(tenant_id: int, assigned_user_id: Optional[int], db: Session) -> Optional[User]:
    if not assigned_user_id:
        return None
    staff = db.query(User).filter(
        User.tenant_id == tenant_id,
        User.id == assigned_user_id,
        User.is_active.is_(True),
        User.role.in_(_STAFF_CRM_ASSIGNEE_ROLES),
    ).first()
    if not staff:
        raise HTTPException(status_code=400, detail="Assigned sales employee not found or inactive in this tenant.")
    return staff


def check_lead_duplicates(
    tenant_id: int,
    db: Session,
    *,
    phone: Optional[str] = None,
    email: Optional[str] = None,
    company_name: Optional[str] = None,
    exclude_lead_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Detect existing leads within the same tenant by normalized phone, email, or company name."""
    candidates = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
    if exclude_lead_id:
        candidates = candidates.filter(CRMLead.id != exclude_lead_id)

    clean_phone = (phone or "").strip()
    norm_e164 = normalize_phone_e164(clean_phone) or ""
    phone_digits = re.sub(r"\D", "", clean_phone)
    last10 = phone_digits[-10:] if len(phone_digits) >= 10 else phone_digits
    clean_email = (email or "").strip().lower()
    clean_company = (company_name or "").strip().lower()

    if not last10 and not clean_email and not clean_company:
        return {"has_duplicates": False, "matches": []}

    matches: List[Dict[str, Any]] = []
    seen_ids = set()
    for row in candidates.order_by(desc(CRMLead.updated_at)).limit(500).all():
        reasons: List[str] = []
        row_digits = re.sub(r"\D", "", row.phone or "")
        row_last10 = row_digits[-10:] if len(row_digits) >= 10 else row_digits
        if clean_phone and (row.phone == clean_phone or (norm_e164 and row.phone == norm_e164) or (last10 and len(last10) >= 7 and row_last10 == last10)):
            reasons.append("matching phone")
        if clean_email and row.email and row.email.strip().lower() == clean_email:
            reasons.append("matching email")
        if clean_company and len(clean_company) >= 3 and row.company_name and row.company_name.strip().lower() == clean_company:
            reasons.append("matching company")
        if reasons and row.id not in seen_ids:
            seen_ids.add(row.id)
            matches.append({
                "id": row.id,
                "full_name": row.full_name,
                "company_name": row.company_name,
                "phone": row.phone,
                "email": row.email,
                "pipeline_stage": row.pipeline_stage or "New",
                "match_reason": ", ".join(reasons),
            })
    return {"has_duplicates": bool(matches), "matches": matches[:10]}


def list_crm_staff(tenant_id: int, db: Session) -> List[Dict[str, Any]]:
    rows = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(_STAFF_CRM_ASSIGNEE_ROLES),
        )
        .order_by(User.full_name.asc())
        .all()
    )
    return [
        {
            "id": u.id,
            "full_name": u.full_name or u.email,
            "email": u.email,
            "role": u.role,
        }
        for u in rows
    ]


def list_leads(
    tenant_id: int,
    db: Session,
    query: Optional[str] = None,
    stage: Optional[str] = None,
    source: Optional[str] = None,
    assigned_id: Optional[int] = None,
    priority: Optional[str] = None,
) -> List[CRMLead]:
    q = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
    c_stage = _clean_str(stage)
    c_source = _clean_str(source)
    c_priority = _clean_str(priority)
    c_assigned_id = _clean_int(assigned_id)
    c_query = _clean_str(query)

    if c_stage:
        q = q.filter(CRMLead.pipeline_stage == c_stage)
    if c_source:
        q = q.filter(CRMLead.source == c_source)
    if c_priority:
        q = q.filter(func.lower(CRMLead.priority) == c_priority.lower())
    if c_assigned_id:
        q = q.filter(CRMLead.assigned_user_id == c_assigned_id)
    if c_query:
        term = f"%{c_query}%"
        q = q.filter(or_(
            CRMLead.full_name.ilike(term),
            CRMLead.phone.ilike(term),
            CRMLead.email.ilike(term),
            CRMLead.company_name.ilike(term),
            CRMLead.city.ilike(term),
            CRMLead.origin_country.ilike(term),
            CRMLead.destination_country.ilike(term),
            CRMLead.preferred_destination_countries.ilike(term),
            CRMLead.preferred_service.ilike(term),
        ))
    return q.order_by(desc(CRMLead.created_at)).all()


def create_lead(tenant_id: int, lead_in: LeadCreate, user_id: Optional[int], db: Session) -> CRMLead:
    stage = (lead_in.pipeline_stage or "New").strip()
    if stage not in VALID_PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid pipeline stage '{stage}'. Valid stages: {', '.join(VALID_PIPELINE_STAGES)}")

    _validate_staff_assignee(tenant_id, lead_in.assigned_user_id, db)

    norm_phone = normalize_phone_e164(lead_in.phone) or lead_in.phone.strip()
    norm_email = lead_in.email.strip().lower() if lead_in.email and lead_in.email.strip() else None

    if getattr(lead_in, "reject_duplicates", False):
        dups = check_lead_duplicates(tenant_id, db, phone=norm_phone, email=norm_email)
        exact = [m for m in dups["matches"] if "matching phone" in m["match_reason"] or "matching email" in m["match_reason"]]
        if exact:
            first = exact[0]
            raise HTTPException(
                status_code=409,
                detail=f"Duplicate lead already exists: #{first['id']} {first['full_name']} ({first['match_reason']}).",
            )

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

    now = datetime.datetime.utcnow()
    lead_data = lead_in.dict(exclude={"lead_score", "score_category", "reject_duplicates"})
    lead_data["phone"] = norm_phone
    lead_data["email"] = norm_email
    lead_data["pipeline_stage"] = stage
    lead = CRMLead(
        tenant_id=tenant_id,
        created_by_id=user_id,
        lead_score=score,
        score_category=score_category,
        stage_changed_at=now,
        **lead_data
    )
    try:
        db.add(lead)
        db.commit()
        db.refresh(lead)
    except IntegrityError:
        db.rollback()
        existing = db.query(CRMLead).filter(
            CRMLead.tenant_id == tenant_id,
            or_(
                CRMLead.phone == norm_phone,
                func.lower(CRMLead.email) == norm_email if norm_email else False,
            ),
        ).first()
        if existing is not None:
            existing._was_already_existing = True
            return existing
        raise HTTPException(status_code=409, detail="Lead with this phone or email already exists.")

    # Activity log
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=user_id,
        activity_type="Lead Created",
        notes=f"Lead created with initial score {score} ({score_category}). Source: {lead.source}",
    )
    db.add(activity)
    if lead.next_follow_up_at:
        db.add(CRMFollowUp(
            tenant_id=tenant_id,
            lead_id=lead.id,
            title=f"Follow up with {lead.full_name}",
            type="Call",
            assigned_user_id=lead.assigned_user_id or user_id,
            due_date=lead.next_follow_up_at,
            priority=lead.priority or "medium",
            status="pending",
        ))
    db.commit()
    return lead


def update_lead(tenant_id: int, lead_id: int, lead_in: LeadUpdate, user_id: Optional[int], db: Session) -> CRMLead:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    update_data = lead_in.dict(exclude_unset=True)
    if "pipeline_stage" in update_data and update_data["pipeline_stage"] not in VALID_PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid pipeline stage '{update_data['pipeline_stage']}'.")
    if "assigned_user_id" in update_data and update_data["assigned_user_id"]:
        _validate_staff_assignee(tenant_id, update_data["assigned_user_id"], db)

    changed_fields: List[str] = []
    old_stage = lead.pipeline_stage
    now = datetime.datetime.utcnow()
    if "phone" in update_data and update_data["phone"]:
        update_data["phone"] = normalize_phone_e164(update_data["phone"]) or update_data["phone"].strip()
    if "email" in update_data and update_data["email"]:
        update_data["email"] = update_data["email"].strip().lower()
    for k, v in update_data.items():
        if getattr(lead, k, None) != v:
            changed_fields.append(k)
        setattr(lead, k, v)

    if "pipeline_stage" in update_data and update_data["pipeline_stage"] != old_stage:
        lead.stage_changed_at = now
        if lead.pipeline_stage == "Won":
            lead.status = "won"
        elif lead.pipeline_stage == "Converted":
            lead.status = "converted"
        elif lead.pipeline_stage == "Lost":
            lead.status = "lost"

    lead.updated_at = now
    db.commit()
    db.refresh(lead)

    if changed_fields:
        db.add(CRMActivity(
            tenant_id=tenant_id,
            lead_id=lead.id,
            user_id=user_id,
            activity_type="Lead Updated",
            notes=f"Updated fields: {', '.join(changed_fields)}",
        ))
        db.commit()
    return lead


def assign_lead(
    tenant_id: int,
    lead_id: int,
    assigned_user_id: Optional[int],
    notes: Optional[str],
    user_id: int,
    db: Session,
) -> CRMLead:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    staff = _validate_staff_assignee(tenant_id, assigned_user_id, db) if assigned_user_id else None
    lead.assigned_user_id = staff.id if staff else None
    lead.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(lead)

    target_label = f"{staff.full_name or staff.email} (#{staff.id})" if staff else "Unassigned"
    db.add(CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=user_id,
        activity_type="Lead Assigned",
        notes=f"Assigned lead to {target_label}. {notes or ''}".strip(),
    ))
    actor_user = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db,
        action="crm.lead.assign",
        actor=actor_user,
        entity_type="crm_lead",
        entity_id=str(lead.id),
        new_value={"assigned_user_id": lead.assigned_user_id},
        tenant_id=tenant_id,
    )
    db.commit()
    return lead


def update_lead_stage(tenant_id: int, lead_id: int, stage_in: LeadStageUpdate, user_id: int, db: Session) -> CRMLead:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    
    old_stage = lead.pipeline_stage
    new_stage = (stage_in.pipeline_stage or "").strip()
    if new_stage not in VALID_PIPELINE_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid pipeline stage '{new_stage}'. Valid stages: {', '.join(VALID_PIPELINE_STAGES)}")

    now = datetime.datetime.utcnow()
    lead.pipeline_stage = new_stage
    if new_stage != old_stage:
        lead.stage_changed_at = now
    
    if new_stage == "Won":
        lead.status = "won"
    elif new_stage == "Converted":
        lead.status = "converted"
    elif new_stage == "Lost":
        lead.status = "lost"
        lead.lost_reason = stage_in.lost_reason or stage_in.notes
    else:
        lead.status = "open"

    lead.updated_at = now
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
    actor_user = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db,
        action="crm.lead.stage_change",
        actor=actor_user,
        entity_type="crm_lead",
        entity_id=str(lead.id),
        old_value={"stage": old_stage},
        new_value={"stage": new_stage},
        tenant_id=tenant_id,
    )
    db.commit()
    return lead


def _normalize_phone_digits(phone: Optional[str]) -> str:
    return re.sub(r"\D", "", str(phone or ""))


def find_duplicate_customers(
    tenant_id: int,
    db: Session,
    *,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    company_name: Optional[str] = None,
    full_name: Optional[str] = None,
    exclude_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Detect existing tenant customers matching email, phone digits, or company/name."""
    base = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer")
    if exclude_id is not None:
        base = base.filter(User.id != exclude_id)
    candidates = base.all()

    e_norm = (email or "").strip().lower()
    p_digits = _normalize_phone_digits(phone)
    c_norm = (company_name or "").strip().lower()
    n_norm = (full_name or "").strip().lower()

    matches: List[Dict[str, Any]] = []
    for u in candidates:
        reasons: List[str] = []
        if e_norm and (u.email or "").strip().lower() == e_norm:
            reasons.append("email")
        u_digits = _normalize_phone_digits(u.phone)
        if p_digits and len(p_digits) >= 7 and u_digits and (
            u_digits == p_digits or u_digits.endswith(p_digits[-10:]) or p_digits.endswith(u_digits[-10:])
        ):
            reasons.append("phone")
        u_comp = (getattr(u, "company_name", None) or "").strip().lower()
        if c_norm and u_comp and (c_norm == u_comp or c_norm in u_comp or u_comp in c_norm):
            reasons.append("company")
        u_name = (u.full_name or "").strip().lower()
        if not reasons and n_norm and len(n_norm) >= 4 and u_name == n_norm and (not c_norm or not u_comp):
            reasons.append("full_name")

        if reasons:
            matches.append({
                "id": u.id,
                "full_name": u.full_name,
                "company_name": getattr(u, "company_name", None),
                "email": u.email,
                "phone": u.phone,
                "city": getattr(u, "city", None),
                "customer_status": getattr(u, "customer_status", "active" if u.is_active else "inactive"),
                "matched_on": reasons,
            })
    return matches


def _carry_lead_profile_to_customer(lead: CRMLead, customer: User, convert_in: LeadConvertRequest) -> None:
    """Populate blank customer CRM fields from a converting lead without clobbering existing values."""
    comp = _clean_str(convert_in.company_name) or _clean_str(lead.company_name)
    if comp and not getattr(customer, "company_name", None):
        customer.company_name = comp
    btype = _clean_str(convert_in.business_type) or _clean_str(lead.business_type) or _clean_str(lead.customer_type)
    if btype and not getattr(customer, "business_type", None):
        customer.business_type = btype
    if _clean_str(convert_in.industry) and not getattr(customer, "industry", None):
        customer.industry = _clean_str(convert_in.industry)
    if _clean_str(lead.phone) and not customer.phone:
        customer.phone = lead.phone
    for attr in ("city", "state", "country", "address"):
        val = _clean_str(getattr(lead, attr, None))
        if val and not getattr(customer, attr, None):
            setattr(customer, attr, val)
    if lead.assigned_user_id and not getattr(customer, "account_manager_id", None):
        customer.account_manager_id = lead.assigned_user_id
    req_parts = [p for p in [
        f"Service: {lead.preferred_service}" if lead.preferred_service else None,
        f"Destinations: {lead.preferred_destination_countries or lead.destination_country}" if (lead.preferred_destination_countries or lead.destination_country) else None,
        f"Est. Monthly: {lead.expected_monthly_shipments} shipments" if lead.expected_monthly_shipments else None,
        _clean_str(lead.notes),
    ] if p]
    if req_parts and not getattr(customer, "business_requirements", None):
        customer.business_requirements = " | ".join(req_parts)


def convert_lead_to_customer(tenant_id: int, lead_id: int, convert_in: LeadConvertRequest, user_id: int, db: Session) -> User:
    lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == lead_id).first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    customer: Optional[User] = None
    reused = False
    if convert_in.existing_customer_id:
        customer = db.query(User).filter(
            User.tenant_id == tenant_id,
            User.id == convert_in.existing_customer_id,
            User.role == "customer",
        ).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Existing customer not found")
        reused = True
    elif convert_in.create_new_customer:
        search_email = _clean_str(convert_in.customer_email) or _clean_str(lead.email)
        search_phone = _clean_str(convert_in.customer_phone) or _clean_str(lead.phone)
        search_company = _clean_str(convert_in.company_name) or _clean_str(lead.company_name)

        dupes = find_duplicate_customers(
            tenant_id=tenant_id,
            db=db,
            email=search_email,
            phone=search_phone,
            company_name=search_company,
        )
        if dupes:
            matched = db.query(User).filter(User.tenant_id == tenant_id, User.id == dupes[0]["id"], User.role == "customer").first()
            if matched:
                if not convert_in.reuse_existing_if_matched and "email" in dupes[0]["matched_on"]:
                    raise HTTPException(
                        status_code=409,
                        detail=f"Customer #{matched.id} ({matched.email}) already exists. Reuse existing customer instead of creating duplicate.",
                    )
                customer = matched
                reused = True

        if not customer:
            from app.core.tenant import check_tenant_customer_quota
            from app.models.tenant import Tenant
            tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
            if tenant:
                check_tenant_customer_quota(tenant, db)
            auto_email = search_email or f"customer_{lead.id}_{uuid.uuid4().hex[:6]}@uniex.in"
            customer = User(
                tenant_id=tenant_id,
                email=auto_email.lower(),
                full_name=_clean_str(convert_in.customer_name) or lead.full_name,
                phone=search_phone,
                hashed_password=get_password_hash(convert_in.password or secrets.token_urlsafe(16)),
                role="customer",
                is_active=True,
                is_verified=True,
                customer_status="active",
            )
            _carry_lead_profile_to_customer(lead, customer, convert_in)
            db.add(customer)
            db.commit()
            db.refresh(customer)
    else:
        raise HTTPException(status_code=400, detail="Either existing_customer_id or create_new_customer=true is required")

    if reused:
        _carry_lead_profile_to_customer(lead, customer, convert_in)
        db.flush()

    # Preserve linked quotes, follow-ups, tasks & activities by linking customer_id cleanly
    db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.lead_id == lead.id,
        CRMQuotation.customer_id.is_(None),
    ).update({"customer_id": customer.id}, synchronize_session=False)
    db.query(CRMFollowUp).filter(
        CRMFollowUp.tenant_id == tenant_id,
        CRMFollowUp.lead_id == lead.id,
        CRMFollowUp.customer_id.is_(None),
    ).update({"customer_id": customer.id}, synchronize_session=False)
    db.query(CRMTask).filter(
        CRMTask.tenant_id == tenant_id,
        CRMTask.lead_id == lead.id,
        CRMTask.customer_id.is_(None),
    ).update({"customer_id": customer.id}, synchronize_session=False)

    # Update lead status
    lead.status = "converted"
    lead.pipeline_stage = "Won"
    lead.converted_customer_id = customer.id
    lead.converted_at = datetime.datetime.utcnow()
    lead.converted_by_id = user_id
    db.commit()

    # Log activity on lead & customer
    conv_mode = "Reused & linked existing" if reused else "Created new"
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        customer_id=customer.id,
        user_id=user_id,
        activity_type="Lead Converted",
        notes=f"{conv_mode} Customer '{customer.full_name}' (ID #{customer.id}, Email: {customer.email})." + (f" Note: {convert_in.notes}" if convert_in.notes else ""),
    )
    db.add(activity)
    actor_obj = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db=db,
        actor=actor_obj,
        action="LEAD_CONVERTED_TO_CUSTOMER",
        entity_type="CRMLead",
        entity_id=str(lead.id),
        new_value={"customer_id": customer.id, "reused": reused},
        tenant_id=tenant_id,
    )
    db.commit()

    return customer


# --- Pipeline Kanban ---
def get_pipeline_kanban(tenant_id: int, db: Session) -> Dict[str, Any]:
    stages = list(VALID_PIPELINE_STAGES)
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
                    "email": l.email,
                    "source": l.source,
                    "city": l.city,
                    "origin_country": l.origin_country,
                    "destination_country": l.destination_country,
                    "preferred_destination_countries": l.preferred_destination_countries,
                    "preferred_service": l.preferred_service,
                    "expected_monthly_shipments": l.expected_monthly_shipments,
                    "estimated_monthly_value": l.estimated_monthly_value,
                    "lead_score": l.lead_score,
                    "score_category": l.score_category,
                    "priority": l.priority,
                    "assigned_user_id": l.assigned_user_id,
                    "assigned_user_name": l.assigned_user.full_name if l.assigned_user else None,
                    "next_follow_up_at": l.next_follow_up_at.isoformat() if l.next_follow_up_at else None,
                    "stage_changed_at": l.stage_changed_at.isoformat() if getattr(l, "stage_changed_at", None) else None,
                    "created_at": l.created_at.isoformat() if l.created_at else None,
                    "updated_at": l.updated_at.isoformat() if l.updated_at else None,
                }
                for l in stage_leads
            ]
        }
    return board


def get_pipeline_health(tenant_id: int, db: Session, stuck_days: int = 7) -> Dict[str, Any]:
    """Deterministic pipeline tracking: stage counts, values, priority/owner breakdown, overdue followups, stuck alerts."""
    now = datetime.datetime.utcnow()
    stages = list(VALID_PIPELINE_STAGES)
    leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id).order_by(desc(CRMLead.updated_at)).all()
    due_followups_rows = (
        db.query(CRMFollowUp)
        .filter(
            CRMFollowUp.tenant_id == tenant_id,
            CRMFollowUp.status == "pending",
            CRMFollowUp.due_date <= now,
        )
        .order_by(CRMFollowUp.due_date.asc())
        .all()
    )
    due_followups = len(due_followups_rows)
    open_tasks = db.query(CRMTask).filter(
        CRMTask.tenant_id == tenant_id,
        CRMTask.status.in_(["pending", "in_progress"]),
    ).count()

    stuck_leads: List[Dict[str, Any]] = []
    stage_rows: List[Dict[str, Any]] = []
    open_leads = [
        l for l in leads
        if (l.pipeline_stage or "New") not in ("Won", "Converted", "Lost") and l.status not in ("lost", "converted")
    ]
    won_leads = [l for l in leads if l.pipeline_stage in ("Won", "Converted") or l.status == "converted"]
    lost_leads = [l for l in leads if l.pipeline_stage == "Lost" or l.status == "lost"]

    for stg in stages:
        s_leads = [l for l in leads if (l.pipeline_stage or "New") == stg]
        ages = []
        for l in s_leads:
            ref = getattr(l, "stage_changed_at", None) or l.updated_at or l.created_at or now
            days_in = max(0.0, (now - ref).total_seconds() / 86400.0)
            ages.append(days_in)
            if stg not in ("Won", "Converted", "Lost") and days_in >= stuck_days:
                stuck_leads.append({
                    "lead_id": l.id,
                    "full_name": l.full_name,
                    "company_name": l.company_name,
                    "pipeline_stage": stg,
                    "days_in_stage": round(days_in, 1),
                    "estimated_monthly_value": float(l.estimated_monthly_value or 0.0),
                    "assigned_user_name": l.assigned_user.full_name if l.assigned_user else None,
                })
        stage_rows.append({
            "stage": stg,
            "count": len(s_leads),
            "total_value_inr": round(sum(float(l.estimated_monthly_value or 0.0) for l in s_leads), 2),
            "avg_days_in_stage": round(sum(ages) / len(ages), 1) if ages else 0.0,
        })

    stuck_leads.sort(key=lambda x: x["days_in_stage"], reverse=True)
    open_val = round(sum(float(l.estimated_monthly_value or 0.0) for l in open_leads), 2)
    weighted_val = round(
        sum(float(l.estimated_monthly_value or 0.0) * (float(l.lead_score or 0) / 100.0) for l in open_leads),
        2,
    )

    stage_summary = {
        "new": sum(1 for l in leads if (l.pipeline_stage or "New") == "New"),
        "contacted": sum(1 for l in leads if l.pipeline_stage == "Contacted"),
        "qualified": sum(1 for l in leads if l.pipeline_stage == "Qualified"),
        "proposal_required": sum(
            1 for l in leads if l.pipeline_stage in ("Proposal Required", "Requirement Identified", "Quotation Sent", "Negotiation")
        ),
        "converted": len(won_leads),
        "lost": len(lost_leads),
        "followup_required": due_followups,
    }
    leads_by_priority: Dict[str, int] = {"urgent": 0, "high": 0, "medium": 0, "low": 0}
    assignee_map: Dict[str, Dict[str, Any]] = {}
    for l in leads:
        p_key = (l.priority or "medium").lower()
        leads_by_priority[p_key] = leads_by_priority.get(p_key, 0) + 1
        a_key = str(l.assigned_user_id or "unassigned")
        if a_key not in assignee_map:
            assignee_map[a_key] = {
                "assigned_user_id": l.assigned_user_id,
                "name": l.assigned_user.full_name if l.assigned_user else "Unassigned",
                "count": 0,
                "open_value_inr": 0.0,
            }
        assignee_map[a_key]["count"] += 1
        if (l.pipeline_stage or "New") not in ("Won", "Converted", "Lost"):
            assignee_map[a_key]["open_value_inr"] = round(
                assignee_map[a_key]["open_value_inr"] + float(l.estimated_monthly_value or 0.0), 2
            )

    leads_by_assignee = sorted(assignee_map.values(), key=lambda x: x["count"], reverse=True)
    overdue_followup_items = [
        {
            "id": f.id,
            "lead_id": f.lead_id,
            "lead_name": f.lead.full_name if f.lead else None,
            "title": f.title,
            "due_date": f.due_date.isoformat() if f.due_date else None,
            "priority": f.priority,
            "assigned_user_name": f.assigned_user.full_name if f.assigned_user else None,
        }
        for f in due_followups_rows[:15]
    ]
    recent_updated_leads = [
        {
            "id": l.id,
            "full_name": l.full_name,
            "company_name": l.company_name,
            "pipeline_stage": l.pipeline_stage or "New",
            "priority": l.priority or "medium",
            "estimated_monthly_value": float(l.estimated_monthly_value or 0.0),
            "assigned_user_name": l.assigned_user.full_name if l.assigned_user else None,
            "updated_at": l.updated_at.isoformat() if l.updated_at else None,
        }
        for l in leads[:10]
    ]
    return {
        "total_leads": len(leads),
        "open_leads": len(open_leads),
        "won_leads": len(won_leads),
        "lost_leads": len(lost_leads),
        "open_pipeline_value_inr": open_val,
        "weighted_forecast_inr": weighted_val,
        "due_or_overdue_followups": due_followups,
        "open_tasks": open_tasks,
        "stuck_threshold_days": stuck_days,
        "stuck_leads_count": len(stuck_leads),
        "stuck_leads": stuck_leads[:25],
        "stages": stage_rows,
        "stage_summary": stage_summary,
        "leads_by_priority": leads_by_priority,
        "leads_by_assignee": leads_by_assignee,
        "overdue_followup_items": overdue_followup_items,
        "recent_updated_leads": recent_updated_leads,
    }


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
    if act_in.lead_id:
        lead = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.id == act_in.lead_id).first()
        if not lead:
            raise HTTPException(status_code=404, detail="Lead not found")
    else:
        lead = None

    if act_in.customer_id:
        cust = db.query(User).filter(User.tenant_id == tenant_id, User.id == act_in.customer_id, User.role == "customer").first()
        if not cust:
            raise HTTPException(status_code=404, detail="Customer not found")

    activity = CRMActivity(
        tenant_id=tenant_id,
        user_id=user_id,
        **act_in.dict(),
    )
    db.add(activity)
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


VALID_QUOTE_STATUSES = (
    "draft",
    "requested",
    "pending_verification",
    "verified",
    "requires_correction",
    "pending_approval",
    "approved",
    "sent",
    "accepted",
    "rejected",
    "expired",
    "cancelled",
)


def _get_min_margin_threshold(tenant_id: int, db: Session) -> float:
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant and isinstance(getattr(tenant, "pricing_config", None), dict):
        try:
            val = float(tenant.pricing_config.get("min_margin_pct", 3.0))
            if 0.0 <= val <= 90.0:
                return val
        except (TypeError, ValueError):
            pass
    return 3.0


def create_crm_quotation(tenant_id: int, q_in: QuotationCreate, user_id: int, db: Session) -> CRMQuotation:
    # 1. Query Pricing Console + authoritative carrier rate engine (active & non-expired only)
    from app.services.pricing_console_service import lookup_authoritative_pricing_for_quote

    console_res = lookup_authoritative_pricing_for_quote(
        db,
        tenant_id,
        origin=q_in.origin_country,
        destination=q_in.destination_country,
        actual_weight=q_in.actual_weight,
        length=q_in.length or 10.0,
        width=q_in.width or 10.0,
        height=q_in.height or 10.0,
        courier_name=q_in.courier_name,
        service_type=q_in.service_name,
        customer_id=q_in.customer_id,
    )
    pricing_res = None
    if (q_in.destination_country or "").strip().lower() not in ("india", "in", "bharat"):
        p_req = PricingRequest(
            destination_country=q_in.destination_country,
            actual_weight=q_in.actual_weight,
            length=q_in.length or 10.0,
            width=q_in.width or 10.0,
            height=q_in.height or 10.0,
            category=q_in.category or "Document & Parcels",
            customer_id=q_in.customer_id,
        )
        pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)

    # Pick requested courier plan or fall back cleanly across console & pricing engine options
    plan_quote = None
    if pricing_res and q_in.courier_name and pricing_res.options:
        for plan in pricing_res.options:
            c_name = getattr(plan, 'courier_name', '') or getattr(plan, 'carrier', '')
            s_name = getattr(plan, 'service_name', '') or getattr(plan, 'name', '')
            if q_in.courier_name.lower() in c_name.lower() or q_in.courier_name.lower() in s_name.lower():
                plan_quote = plan
                break
    if not plan_quote and pricing_res and pricing_res.options:
        plan_quote = pricing_res.options[0]

    console_opt = None
    c_opts = console_res.get("options") or []
    if c_opts:
        if q_in.courier_name:
            for c_o in c_opts:
                if q_in.courier_name.lower() in (c_o.get("carrier_name", "") + " " + c_o.get("carrier_code", "")).lower():
                    console_opt = c_o
                    break
        if not console_opt:
            console_opt = c_opts[0]

    quote_num = f"QUO-{datetime.datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"

    if console_opt and (console_opt.get("rate_source") in ("PRICING_RATE_RECORD", "CONTRACT_RATE") or not plan_quote):
        plan_total = float(console_opt.get("final_amount", 0.0))
        plan_courier = console_opt.get("carrier_name") or console_opt.get("carrier_code") or (q_in.courier_name or "Standard Courier")
        plan_service = console_opt.get("service_name") or (q_in.service_name or "Express")
        plan_est_days = console_opt.get("transit_time") or "Not specified"
        plan_base_rate = float(console_opt.get("base_rate") or console_opt.get("transportation_charge") or 0.0)
        plan_fuel = float(console_opt.get("fuel_surcharge") or 0.0)
        plan_gst = float(console_opt.get("tax") or 0.0)
        chargeable_w = float(console_res.get("chargeable_weight_kg") or q_in.actual_weight)
        rate_currency = console_opt.get("currency") or "INR"
        rate_source_meta = {
            "rate_source": console_opt.get("rate_source"),
            "rate_record_id": console_opt.get("rate_record_id"),
            "rate_sheet_version": console_opt.get("rate_sheet_version"),
            "valid_until": console_opt.get("valid_until"),
            "contract_ref": console_opt.get("contract_ref"),
        }
    else:
        plan_total = getattr(plan_quote, 'total', None) or getattr(plan_quote, 'total_price', 0.0) if plan_quote else 0.0
        plan_courier = getattr(plan_quote, 'courier_name', None) or getattr(plan_quote, 'carrier', 'Standard Courier') if plan_quote else (q_in.courier_name or "Standard Courier")
        plan_service = getattr(plan_quote, 'service_name', None) or getattr(plan_quote, 'name', 'Express') if plan_quote else (q_in.service_name or "Express")
        plan_est_days = getattr(plan_quote, 'estimated_days', '3-5 Business Days') if plan_quote else "3-5 Business Days"
        plan_base_rate = getattr(plan_quote, 'base_rate', None) or getattr(plan_quote, 'base_price', 0.0) if plan_quote else 0.0
        plan_fuel = getattr(plan_quote, 'fuel_surcharge', 0.0) if plan_quote else 0.0
        plan_gst = getattr(plan_quote, 'gst', 0.0) if plan_quote else 0.0
        chargeable_w = pricing_res.chargeable_weight if pricing_res else float(q_in.actual_weight)
        rate_currency = "INR"
        rate_source_meta = {
            "rate_source": (console_opt or {}).get("rate_source", "PARTNER_RATE_CARD"),
            "rate_sheet_version": (console_opt or {}).get("rate_sheet_version"),
        }

    discount = q_in.discount_amount or 0.0
    final_tot = max(0.0, round(plan_total - discount, 2))
    target_status = (q_in.status or "sent").strip().lower()
    if target_status not in VALID_QUOTE_STATUSES:
        target_status = "draft"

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
        chargeable_weight=chargeable_w,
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
        currency=rate_currency,
        status=target_status,
        verification_status="pending_verification",
        approval_status="not_required",
        version=1,
        valid_until=datetime.datetime.utcnow() + datetime.timedelta(days=max(1, min(90, q_in.valid_days or 7))),
        commercial_terms=q_in.commercial_terms,
        shipment_frequency=q_in.shipment_frequency,
        expected_monthly_volume=q_in.expected_monthly_volume,
        notes=q_in.notes,
        created_by_id=user_id,
    )
    db.add(quote)
    db.flush()
    _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=quote, db=db, custom_costs={"rate_provenance": rate_source_meta})
    db.commit()
    db.refresh(quote)

    # Activity
    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=q_in.lead_id,
        customer_id=q_in.customer_id,
        user_id=user_id,
        activity_type="Quote Created" if target_status == "draft" else "Quote Sent",
        notes=f"Generated Quote #{quote.quote_number} (v{quote.version}, status={quote.status}) for {quote.destination_country} ({quote.actual_weight} kg) - Total: Rs. {quote.final_total}",
    )
    db.add(activity)
    db.commit()
    return quote


def _sync_quote_margin_snapshot(
    *,
    tenant_id: int,
    quote: CRMQuotation,
    db: Session,
    actor: Optional[User] = None,
    custom_costs: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Compute authoritative itemized vendor/ops cost & post-discount margin and persist snapshot on CRMQuotation."""
    bd = get_quotation_breakdown(tenant_id=tenant_id, quote_id=quote.id, db=db, custom_costs=custom_costs)
    quote.vendor_cost_estimate = bd["total_vendor_cost"]
    quote.gross_margin_amount = bd["gross_margin_amount"]
    quote.gross_margin_pct = bd["gross_margin_percentage"]
    quote.requires_margin_approval = bool(bd["requires_ceo_approval"])
    quote.margin_floor_status = bd["margin_floor_status"]
    import json as _json
    quote.cost_breakdown_json = _json.dumps({
        "itemized_costs": bd["itemized_costs"],
        "custom_costs": custom_costs or {},
        "missing_cost_components": bd["missing_cost_components"],
        "warnings": bd["warnings"],
    })
    if quote.requires_margin_approval and getattr(quote, "approval_status", "not_required") not in ("approved", "overridden"):
        quote.approval_status = "pending_approval"
    elif not quote.requires_margin_approval and getattr(quote, "approval_status", "not_required") == "pending_approval":
        quote.approval_status = "not_required"
    if actor is not None:
        quote.margin_verified_by_id = actor.id
        quote.margin_verified_at = datetime.datetime.utcnow()
    return bd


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
            user_id=None,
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
    db.flush()
    _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=quote, db=db)
    db.commit()
    db.refresh(quote)

    activity = CRMActivity(
        tenant_id=tenant_id,
        lead_id=lead.id,
        user_id=None,
        activity_type="Quote Requested",
        notes=f"Customer requested Quote #{quote.quote_number} for {quote.destination_country} ({quote.actual_weight} kg). Status: Requested",
    )
    db.add(activity)
    db.commit()
    return quote


def get_quotation_breakdown(
    tenant_id: int,
    quote_id: int,
    db: Session,
    custom_costs: Optional[Dict[str, Any]] = None,
) -> dict:
    """Retrieve full vendor cost, fuel, tax, GST, ops costs, margin, and compliance report for a quotation."""
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    import json as _json
    saved_custom: Dict[str, Any] = {}
    if getattr(quote, "cost_breakdown_json", None):
        try:
            saved_custom = (_json.loads(quote.cost_breakdown_json) or {}).get("custom_costs") or {}
        except Exception:
            saved_custom = {}
    merged_custom = {**saved_custom, **(custom_costs or {})}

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
        vendor_base = float(matched.get("vendor_cost", matched.get("vendor_base_cost", quote.base_rate)))
        fuel_val = float(matched.get("fuel_surcharge", quote.fuel_surcharge))
        gst_val = float(matched.get("gst", quote.gst_amount))
        surcharges_val = float(matched.get("other_surcharges", matched.get("special_surcharges", 0.0)))
        system_vendor_total = float(matched.get("total_vendor_cost", vendor_base + fuel_val + gst_val + surcharges_val))
        payout = float(matched.get("pickup_executive_payout", 50.0))
    else:
        vendor_base = quote.base_rate
        fuel_val = quote.fuel_surcharge
        gst_val = quote.gst_amount
        surcharges_val = 0.0
        system_vendor_total = vendor_base + fuel_val + gst_val
        payout = 50.0

    sources_map = merged_custom.get("cost_sources") if isinstance(merged_custom.get("cost_sources"), dict) else {}
    actual_vendor = merged_custom.get("actual_vendor_cost")
    freight_cost = float(actual_vendor) if actual_vendor is not None else vendor_base
    handling = float(merged_custom.get("handling_cost") or 0.0)
    warehousing = float(merged_custom.get("warehousing_cost") or 0.0)
    packaging = float(merged_custom.get("packaging_cost") or 0.0)
    labour = float(merged_custom.get("labour_operational_cost") or 0.0)
    additional_svc = float(merged_custom.get("additional_services_cost") or 0.0)

    extra_ops_cost = handling + warehousing + packaging + labour + additional_svc
    total_vendor = round((freight_cost + fuel_val + gst_val + surcharges_val + extra_ops_cost) if actual_vendor is not None else (system_vendor_total + extra_ops_cost), 2)

    selling_price = float(quote.final_total or 0.0)
    margin_amt = round(selling_price - total_vendor, 2)
    margin_pct = round((margin_amt / selling_price * 100.0), 2) if selling_price > 0 else 0.0

    min_threshold = _get_min_margin_threshold(tenant_id, db)
    ceo_appr = selling_price <= 0 or margin_pct < min_threshold

    itemized_costs = [
        {"component": "Transportation / Vendor Freight", "amount": round(freight_cost, 2), "source": "actual" if actual_vendor is not None else "system"},
        {"component": "Fuel Surcharge", "amount": round(fuel_val, 2), "source": sources_map.get("fuel_surcharge", "system")},
        {"component": "Special / Carrier Surcharges", "amount": round(surcharges_val, 2), "source": "system"},
        {"component": "Handling Cost", "amount": round(handling, 2), "source": sources_map.get("handling_cost", "manual" if handling > 0 else "estimated")},
        {"component": "Warehousing Cost", "amount": round(warehousing, 2), "source": sources_map.get("warehousing_cost", "manual" if warehousing > 0 else "estimated")},
        {"component": "Packaging Cost", "amount": round(packaging, 2), "source": sources_map.get("packaging_cost", "manual" if packaging > 0 else "estimated")},
        {"component": "Labour & Operational Cost", "amount": round(labour, 2), "source": sources_map.get("labour_operational_cost", "manual" if labour > 0 else "estimated")},
        {"component": "Additional Services Cost", "amount": round(additional_svc, 2), "source": sources_map.get("additional_services_cost", "manual" if additional_svc > 0 else "estimated")},
        {"component": "Applicable Taxes / GST", "amount": round(gst_val, 2), "source": "system"},
    ]

    missing_components: List[str] = []
    if freight_cost <= 0:
        missing_components.append("Transportation / Vendor Freight")
    if selling_price <= 0:
        missing_components.append("Selling Price")

    warnings: List[str] = []
    recommendations: List[str] = []
    if selling_price <= 0:
        warnings.append("Selling price is zero; margin percentage cannot be positive.")
        recommendations.append("Recalculate pricing from active tariff slabs before verification.")
    if margin_amt < 0:
        warnings.append(f"Loss-making quotation: Gross profit is Rs. {margin_amt:,.2f}.")
        recommendations.append("Reduce commercial discount or revise selling rate above total cost.")
    elif margin_pct < min_threshold:
        warnings.append(f"Low margin ({margin_pct}%) is below configured threshold ({min_threshold}%).")
        recommendations.append("Request Admin/Superadmin approval or trim discount.")
    if actual_vendor is None and handling == 0 and packaging == 0:
        recommendations.append("Confirm whether zero handling/packaging applies or enter actual operational costs.")

    subtotal = selling_price + (quote.discount_amount or 0.0)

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
        "vendor_base_cost": round(freight_cost, 2),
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
        "final_customer_price": round(selling_price, 2),
        "currency": quote.currency or "INR",
        "itemized_costs": itemized_costs,
        "missing_cost_components": missing_components,
        "warnings": warnings,
        "recommendations": recommendations,
        "verification_status": getattr(quote, "verification_status", "pending_verification"),
        "approval_status": getattr(quote, "approval_status", "not_required"),
        "min_margin_threshold_pct": min_threshold,
        "reference_rates": fetch_reference_rates(quote.destination_country, quote.chargeable_weight),
    }


def update_quotation_status(tenant_id: int, quote_id: int, status_in: QuotationStatusUpdate, user_id: int, db: Session) -> CRMQuotation:
    quote = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.id == quote_id).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    target_status = (status_in.status or "").strip().lower()
    if target_status not in VALID_QUOTE_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid quotation status '{target_status}'.")

    old_status = quote.status
    quote.status = target_status

    if status_in.discount_amount is not None:
        disc = max(0.0, float(status_in.discount_amount))
        subtotal = quote.final_total + (quote.discount_amount or 0.0)
        quote.discount_amount = disc
        quote.final_total = max(0.0, subtotal - disc)

    if status_in.notes:
        quote.notes = status_in.notes

    actor = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    bd = _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=quote, db=db, actor=actor)
    if (
        target_status == "sent"
        and bd["requires_ceo_approval"]
        and getattr(quote, "approval_status", None) not in ("approved", "overridden")
        and (not actor or actor.role not in ("admin", "superadmin"))
    ):
        db.rollback()
        raise HTTPException(
            status_code=403,
            detail="Quote margin falls below floor and requires Admin/Superadmin approval before sending.",
        )

    if target_status == "approved":
        if not actor or actor.role not in ("admin", "superadmin"):
            db.rollback()
            raise HTTPException(status_code=403, detail="Only Admin/Superadmin can approve quotations.")
        quote.approval_status = "approved"
        quote.approved_by_id = actor.id
        quote.approved_at = datetime.datetime.utcnow()
    elif target_status == "verified":
        quote.verification_status = "verified"
    elif target_status == "requires_correction":
        quote.verification_status = "requires_correction"
    elif target_status == "rejected":
        quote.verification_status = "rejected"
        quote.approval_status = "rejected"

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
                target_name = (lead.full_name or "").strip()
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
    customer = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id, User.role == "customer").first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")

    shipments = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.customer_id == customer_id).order_by(desc(Shipment.created_at)).all()
    addresses = db.query(Address).filter(Address.user_id == customer_id).all()
    kyc_docs = db.query(KYCDocument).filter(KYCDocument.user_id == customer_id).all()
    tickets = db.query(SupportTicket).filter(SupportTicket.tenant_id == tenant_id, SupportTicket.user_id == customer_id).all()
    linked_leads = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id, CRMLead.converted_customer_id == customer_id).order_by(desc(CRMLead.created_at)).all()
    linked_lead_ids = [l.id for l in linked_leads]

    act_filters = [CRMActivity.customer_id == customer_id]
    if linked_lead_ids:
        act_filters.append(CRMActivity.lead_id.in_(linked_lead_ids))
    activities = db.query(CRMActivity).filter(CRMActivity.tenant_id == tenant_id, or_(*act_filters)).order_by(desc(CRMActivity.created_at)).all()

    fu_filters = [CRMFollowUp.customer_id == customer_id]
    if linked_lead_ids:
        fu_filters.append(CRMFollowUp.lead_id.in_(linked_lead_ids))
    followups = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, or_(*fu_filters)).order_by(desc(CRMFollowUp.due_date)).all()

    task_filters = [CRMTask.customer_id == customer_id]
    if linked_lead_ids:
        task_filters.append(CRMTask.lead_id.in_(linked_lead_ids))
    tasks = db.query(CRMTask).filter(CRMTask.tenant_id == tenant_id, or_(*task_filters)).all()

    q_filters = [CRMQuotation.customer_id == customer_id]
    if linked_lead_ids:
        q_filters.append(CRMQuotation.lead_id.in_(linked_lead_ids))
    quotes = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, or_(*q_filters)).order_by(desc(CRMQuotation.created_at)).all()

    mgr_name = None
    if getattr(customer, "account_manager_id", None):
        mgr = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer.account_manager_id).first()
        mgr_name = (mgr.full_name or mgr.email) if mgr else None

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
    for l in linked_leads:
        events.append({
            "timestamp": (l.converted_at or l.created_at).isoformat() if (l.converted_at or l.created_at) else None,
            "type": "Lead Converted",
            "title": f"Converted from Lead #{l.id} ({l.company_name or l.full_name})",
            "description": f"Source: {l.source} · Stage: {l.pipeline_stage}"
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
    for f in followups:
        events.append({
            "timestamp": f.due_date.isoformat() if f.due_date else None,
            "type": "Follow-up",
            "title": f"{f.type}: {f.title} ({f.status})",
            "description": f.notes or f.outcome or ""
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
            "customer_status": getattr(customer, "customer_status", "active" if customer.is_active else "inactive"),
            "company_name": getattr(customer, "company_name", None),
            "business_type": getattr(customer, "business_type", None),
            "industry": getattr(customer, "industry", None),
            "city": getattr(customer, "city", None),
            "state": getattr(customer, "state", None),
            "country": getattr(customer, "country", None),
            "address": getattr(customer, "address", None),
            "billing_info": getattr(customer, "billing_info", None),
            "business_requirements": getattr(customer, "business_requirements", None),
            "customer_preferences": getattr(customer, "customer_preferences", None),
            "commercial_terms": getattr(customer, "commercial_terms", None),
            "internal_notes": getattr(customer, "internal_notes", None),
            "account_manager_id": getattr(customer, "account_manager_id", None),
            "account_manager_name": mgr_name,
            "credit_limit": float(customer.credit_limit or 0.0),
            "credit_used": float(customer.credit_used or 0.0),
            "credit_balance": max(0.0, float(customer.credit_limit or 0.0) - float(customer.credit_used or 0.0)),
            "credit_expiry": customer.credit_expiry.isoformat() if customer.credit_expiry else None,
            "is_credit_approved": bool(customer.is_credit_approved),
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
                "subject": a.activity_type,
                "notes": a.notes,
                "outcome": a.outcome,
                "channel": a.channel,
                "direction": a.direction,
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
                "notes": f.notes,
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
                "courier_name": q.courier_name,
                "destination_country": q.destination_country,
                "final_total": q.final_total,
                "status": q.status,
                "commercial_terms": getattr(q, "commercial_terms", None),
                "valid_until": q.valid_until.isoformat() if q.valid_until else None,
            }
            for q in quotes
        ],
        linked_leads=[
            {
                "id": l.id,
                "full_name": l.full_name,
                "company_name": l.company_name,
                "source": l.source,
                "pipeline_stage": l.pipeline_stage,
                "status": l.status,
                "converted_at": l.converted_at.isoformat() if l.converted_at else None,
            }
            for l in linked_leads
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
    if q_in.commercial_terms is not None:
        quote.commercial_terms = q_in.commercial_terms
    if q_in.shipment_frequency is not None:
        quote.shipment_frequency = q_in.shipment_frequency
    if q_in.expected_monthly_volume is not None:
        quote.expected_monthly_volume = q_in.expected_monthly_volume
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

    actor = db.query(User).filter(User.id == user_id, User.tenant_id == tenant_id).first()
    _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=quote, db=db, actor=actor)
    quote.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(quote)
    return quote


def verify_quotation_margin(
    tenant_id: int,
    quote_id: int,
    actor: User,
    db: Session,
    discount_amount: Optional[float] = None,
    custom_costs: Optional[Dict[str, Any]] = None,
    action: str = "verify",
    notes: Optional[str] = None,
) -> dict:
    """Explicit staff cost/margin verification with audit trail, itemized ops costs, and status transitions."""
    quote = db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.id == quote_id,
    ).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    if discount_amount is not None:
        disc = max(0.0, float(discount_amount))
        subtotal = quote.final_total + (quote.discount_amount or 0.0)
        if disc > subtotal:
            raise HTTPException(status_code=422, detail="Discount cannot exceed quotation subtotal.")
        quote.discount_amount = disc
        quote.final_total = max(0.0, subtotal - disc)

    if notes is not None:
        quote.notes = notes

    bd = _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=quote, db=db, actor=actor, custom_costs=custom_costs)
    act_mode = (action or "verify").strip().lower()
    if act_mode == "request_correction":
        quote.verification_status = "requires_correction"
        quote.status = "requires_correction"
    elif act_mode == "reject":
        quote.verification_status = "rejected"
        quote.approval_status = "rejected"
        quote.status = "rejected"
    else:
        if bd["missing_cost_components"] or bd["gross_margin_amount"] < 0:
            quote.verification_status = "requires_correction"
            quote.status = "requires_correction"
        elif bd["requires_ceo_approval"]:
            quote.verification_status = "verified"
            quote.approval_status = "pending_approval"
            quote.status = "pending_approval"
        else:
            quote.verification_status = "verified"
            quote.approval_status = "not_required"
            if quote.status in ("draft", "requested", "pending_verification", "requires_correction"):
                quote.status = "verified"

    quote.updated_at = datetime.datetime.utcnow()
    bd["verification_status"] = quote.verification_status
    bd["approval_status"] = quote.approval_status
    bd["status"] = quote.status

    db.add(CRMActivity(
        tenant_id=tenant_id,
        lead_id=quote.lead_id,
        customer_id=quote.customer_id,
        user_id=actor.id,
        activity_type="Margin Verified",
        notes=(
            f"Quote #{quote.quote_number} (v{getattr(quote, 'version', 1)}) -> "
            f"verif={quote.verification_status}, appr={quote.approval_status}: "
            f"Cost Rs. {bd['total_vendor_cost']}, Profit Rs. {bd['gross_margin_amount']} ({bd['gross_margin_percentage']}%)."
        ),
    ))
    audit_service.record(
        db,
        action="crm.quotation_margin_verified",
        actor=actor,
        entity_type="crm_quotation",
        entity_id=quote.id,
        new_value={
            "quote_number": quote.quote_number,
            "verification_status": quote.verification_status,
            "approval_status": quote.approval_status,
            "total_vendor_cost": bd["total_vendor_cost"],
            "gross_margin_percentage": bd["gross_margin_percentage"],
            "requires_ceo_approval": bd["requires_ceo_approval"],
            "discount_amount": quote.discount_amount,
            "final_customer_price": bd["final_customer_price"],
        },
        tenant_id=tenant_id,
    )
    db.commit()
    return bd


def approve_or_override_quotation(
    tenant_id: int,
    quote_id: int,
    actor: User,
    db: Session,
    decision: str = "approve",
    override_reason: Optional[str] = None,
    notes: Optional[str] = None,
) -> CRMQuotation:
    """Authorised Admin/Superadmin quote approval or audited override of margin warnings."""
    if actor.role not in ("admin", "superadmin"):
        raise HTTPException(status_code=403, detail="Only Admin or Superadmin can approve or override quotations.")

    quote = db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.id == quote_id,
    ).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    dec = (decision or "approve").strip().lower()
    if dec not in ("approve", "override", "reject"):
        raise HTTPException(status_code=400, detail="Decision must be approve, override, or reject.")

    reason = (override_reason or notes or "").strip()
    if (dec == "override" or (dec == "approve" and quote.requires_margin_approval)) and len(reason) < 5:
        raise HTTPException(
            status_code=400,
            detail="Explicit override reason (min 5 characters) is required to approve or override a low-margin quotation.",
        )

    now = datetime.datetime.utcnow()
    if dec == "reject":
        quote.approval_status = "rejected"
        quote.status = "rejected"
    else:
        quote.approval_status = "overridden" if (dec == "override" or quote.requires_margin_approval) else "approved"
        quote.status = "approved"
        quote.approved_by_id = actor.id
        quote.approved_at = now
        if reason:
            quote.override_reason = reason
    if notes:
        quote.notes = notes
    quote.updated_at = now

    db.add(CRMActivity(
        tenant_id=tenant_id,
        lead_id=quote.lead_id,
        customer_id=quote.customer_id,
        user_id=actor.id,
        activity_type=f"Quote {quote.approval_status.capitalize()}",
        notes=f"Quote #{quote.quote_number} {quote.approval_status} by {actor.full_name or actor.email}. {reason}",
    ))
    audit_service.record(
        db,
        action="crm.quotation_approved",
        actor=actor,
        entity_type="crm_quotation",
        entity_id=quote.id,
        new_value={
            "quote_number": quote.quote_number,
            "decision": dec,
            "approval_status": quote.approval_status,
            "override_reason": reason or None,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(quote)
    return quote


def revise_crm_quotation(
    tenant_id: int,
    quote_id: int,
    user_id: int,
    db: Session,
    q_in: Optional[QuotationUpdate] = None,
) -> CRMQuotation:
    """Create a new draft revision (v+1) linked to parent quotation for full version history."""
    base_quote = db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.id == quote_id,
    ).first()
    if not base_quote:
        raise HTTPException(status_code=404, detail="Quotation not found")

    root_id = base_quote.parent_quote_id or base_quote.id
    max_ver = (
        db.query(func.max(CRMQuotation.version))
        .filter(
            CRMQuotation.tenant_id == tenant_id,
            or_(CRMQuotation.id == root_id, CRMQuotation.parent_quote_id == root_id),
        )
        .scalar()
        or 1
    )
    next_ver = int(max_ver) + 1
    base_num = base_quote.quote_number.split("-V")[0]
    new_num = f"{base_num}-V{next_ver}"

    dest = (q_in.destination_country if q_in and q_in.destination_country else base_quote.destination_country)
    wt = (q_in.actual_weight if q_in and q_in.actual_weight else base_quote.actual_weight)
    length = (q_in.length if q_in and q_in.length else base_quote.length)
    width = (q_in.width if q_in and q_in.width else base_quote.width)
    height = (q_in.height if q_in and q_in.height else base_quote.height)
    courier = (q_in.courier_name if q_in and q_in.courier_name else base_quote.courier_name)
    discount = float(q_in.discount_amount) if q_in and q_in.discount_amount is not None else float(base_quote.discount_amount or 0.0)

    p_req = PricingRequest(
        destination_country=dest,
        actual_weight=wt,
        length=length,
        width=width,
        height=height,
        category=(q_in.category if q_in and q_in.category else base_quote.category),
    )
    pricing_res = calculate_pricing(p_req, db, tenant_id=tenant_id)
    plan_quote = None
    if courier and pricing_res.options:
        for opt in pricing_res.options:
            c_name = getattr(opt, "courier_name", "") or getattr(opt, "carrier", "")
            if courier.lower() in c_name.lower():
                plan_quote = opt
                break
    if not plan_quote and pricing_res.options:
        plan_quote = pricing_res.options[0]

    plan_total = getattr(plan_quote, "total", None) or getattr(plan_quote, "total_price", base_quote.final_total + discount) if plan_quote else (base_quote.final_total + discount)
    rev = CRMQuotation(
        tenant_id=tenant_id,
        quote_number=new_num,
        lead_id=base_quote.lead_id,
        customer_id=base_quote.customer_id,
        origin_country=base_quote.origin_country,
        destination_country=dest,
        actual_weight=wt,
        length=length,
        width=width,
        height=height,
        chargeable_weight=pricing_res.chargeable_weight,
        category=(q_in.category if q_in and q_in.category else base_quote.category),
        courier_name=getattr(plan_quote, "courier_name", courier) if plan_quote else courier,
        service_name=getattr(plan_quote, "service_name", base_quote.service_name) if plan_quote else base_quote.service_name,
        estimated_days=getattr(plan_quote, "estimated_days", base_quote.estimated_days) if plan_quote else base_quote.estimated_days,
        base_rate=getattr(plan_quote, "base_rate", base_quote.base_rate) if plan_quote else base_quote.base_rate,
        fuel_surcharge=getattr(plan_quote, "fuel_surcharge", base_quote.fuel_surcharge) if plan_quote else base_quote.fuel_surcharge,
        gst_amount=getattr(plan_quote, "gst", base_quote.gst_amount) if plan_quote else base_quote.gst_amount,
        insurance_amount=base_quote.insurance_amount,
        discount_amount=discount,
        final_total=max(0.0, float(plan_total) - discount),
        currency=base_quote.currency,
        status="draft",
        verification_status="pending_verification",
        approval_status="not_required",
        version=next_ver,
        parent_quote_id=root_id,
        commercial_terms=(q_in.commercial_terms if q_in and q_in.commercial_terms is not None else getattr(base_quote, "commercial_terms", None)),
        shipment_frequency=(q_in.shipment_frequency if q_in and q_in.shipment_frequency is not None else getattr(base_quote, "shipment_frequency", None)),
        expected_monthly_volume=(q_in.expected_monthly_volume if q_in and q_in.expected_monthly_volume is not None else getattr(base_quote, "expected_monthly_volume", None)),
        valid_until=datetime.datetime.utcnow() + datetime.timedelta(days=7),
        notes=(q_in.notes if q_in and q_in.notes is not None else base_quote.notes),
        created_by_id=user_id,
    )
    db.add(rev)
    db.flush()
    _sync_quote_margin_snapshot(tenant_id=tenant_id, quote=rev, db=db)
    db.commit()
    db.refresh(rev)

    db.add(CRMActivity(
        tenant_id=tenant_id,
        lead_id=rev.lead_id,
        customer_id=rev.customer_id,
        user_id=user_id,
        activity_type="Quote Revised",
        notes=f"Created revision #{rev.quote_number} (v{rev.version}) from #{base_quote.quote_number}.",
    ))
    db.commit()
    return rev


def get_quote_versions(tenant_id: int, quote_id: int, db: Session) -> List[CRMQuotation]:
    quote = db.query(CRMQuotation).filter(
        CRMQuotation.tenant_id == tenant_id,
        CRMQuotation.id == quote_id,
    ).first()
    if not quote:
        raise HTTPException(status_code=404, detail="Quotation not found")
    root_id = quote.parent_quote_id or quote.id
    return (
        db.query(CRMQuotation)
        .filter(
            CRMQuotation.tenant_id == tenant_id,
            or_(CRMQuotation.id == root_id, CRMQuotation.parent_quote_id == root_id),
        )
        .order_by(CRMQuotation.version.asc(), CRMQuotation.id.asc())
        .all()
    )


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


def _build_customer_enrichment_maps(tenant_id: int, customer_ids: List[int], db: Session) -> Dict[str, Any]:
    if not customer_ids:
        return {"shipments": {}, "quotes": {}, "followups": {}, "activities": {}, "addresses": {}, "managers": {}}

    ship_rows = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.customer_id.in_(customer_ids)).all()
    quote_rows = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.customer_id.in_(customer_ids)).all()
    fu_rows = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.customer_id.in_(customer_ids)).all()
    act_rows = db.query(CRMActivity).filter(CRMActivity.tenant_id == tenant_id, CRMActivity.customer_id.in_(customer_ids)).all()
    addr_rows = db.query(Address).filter(Address.user_id.in_(customer_ids)).all()
    staff_rows = db.query(User).filter(User.tenant_id == tenant_id, User.role != "customer").all()

    ship_map: Dict[int, List[Shipment]] = {}
    for s in ship_rows:
        ship_map.setdefault(s.customer_id, []).append(s)

    quote_map: Dict[int, List[CRMQuotation]] = {}
    for q in quote_rows:
        if q.customer_id:
            quote_map.setdefault(q.customer_id, []).append(q)

    fu_map: Dict[int, List[CRMFollowUp]] = {}
    for f in fu_rows:
        if f.customer_id:
            fu_map.setdefault(f.customer_id, []).append(f)

    act_map: Dict[int, List[CRMActivity]] = {}
    for a in act_rows:
        if a.customer_id:
            act_map.setdefault(a.customer_id, []).append(a)

    addr_map: Dict[int, List[Address]] = {}
    for ad in addr_rows:
        addr_map.setdefault(ad.user_id, []).append(ad)

    mgr_map = {s.id: (s.full_name or s.email) for s in staff_rows}
    return {"shipments": ship_map, "quotes": quote_map, "followups": fu_map, "activities": act_map, "addresses": addr_map, "managers": mgr_map}


def _serialize_customer_row(u: User, enrich: Dict[str, Any], now: Optional[datetime.datetime] = None) -> Dict[str, Any]:
    now = now or datetime.datetime.utcnow()
    ships = enrich["shipments"].get(u.id, [])
    quotes = enrich["quotes"].get(u.id, [])
    followups = enrich["followups"].get(u.id, [])
    activities = enrich["activities"].get(u.id, [])
    addrs = enrich["addresses"].get(u.id, [])
    mgr_map = enrich["managers"]

    services_set = set()
    for s in ships:
        if getattr(s, "courier_name", None):
            services_set.add(s.courier_name)
    for q in quotes:
        if getattr(q, "courier_name", None):
            services_set.add(q.courier_name)

    ship_value = sum(float(s.total_price or 0.0) for s in ships if s.status != "cancelled")
    accepted_quote_val = sum(float(q.final_total or 0.0) for q in quotes if q.status == "accepted" and not q.converted_shipment_id)
    total_business_value = round(ship_value + accepted_quote_val, 2)

    active_quotes = [q for q in quotes if q.status in ("draft", "requested", "pending_verification", "verified", "approved", "sent", "viewed", "negotiation")]
    awaiting_acceptance = [q for q in quotes if q.status in ("sent", "viewed", "approved")]
    recent_cutoff = now - datetime.timedelta(days=30)
    ongoing_business = any(
        (s.status not in ("delivered", "cancelled", "returned")) or (s.created_at and s.created_at >= recent_cutoff)
        for s in ships
    )

    last_act_dt = max((a.created_at for a in activities if a.created_at), default=None)
    pending_fu = any(f.status == "pending" for f in followups)
    stale_contact = (last_act_dt is None and (u.created_at is None or u.created_at < recent_cutoff)) or (last_act_dt is not None and last_act_dt < recent_cutoff)
    requires_followup = pending_fu or stale_contact or len(awaiting_acceptance) > 0

    default_addr = next((a for a in addrs if getattr(a, "is_default", False)), addrs[0] if addrs else None)
    eff_city = getattr(u, "city", None) or (default_addr.city if default_addr else None)
    eff_state = getattr(u, "state", None) or (default_addr.state if default_addr else None)
    eff_country = getattr(u, "country", None) or (default_addr.country if default_addr else None)
    eff_address = getattr(u, "address", None) or (default_addr.address_line1 if default_addr else None)

    raw_status = getattr(u, "customer_status", None) or ("active" if u.is_active else "inactive")
    if not u.is_active and raw_status == "active":
        raw_status = "inactive"

    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "phone": u.phone,
        "role": u.role,
        "hub_id": u.hub_id,
        "is_active": bool(u.is_active),
        "is_verified": bool(u.is_verified),
        "customer_status": raw_status,
        "company_name": getattr(u, "company_name", None),
        "business_type": getattr(u, "business_type", None),
        "industry": getattr(u, "industry", None),
        "city": eff_city,
        "state": eff_state,
        "country": eff_country,
        "address": eff_address,
        "billing_info": getattr(u, "billing_info", None),
        "business_requirements": getattr(u, "business_requirements", None),
        "customer_preferences": getattr(u, "customer_preferences", None),
        "commercial_terms": getattr(u, "commercial_terms", None),
        "internal_notes": getattr(u, "internal_notes", None),
        "account_manager_id": getattr(u, "account_manager_id", None),
        "account_manager_name": mgr_map.get(getattr(u, "account_manager_id", None)) if getattr(u, "account_manager_id", None) else None,
        "services_used": sorted(services_set),
        "shipments_count": len(ships),
        "active_quotes_count": len(active_quotes),
        "awaiting_acceptance_quotes_count": len(awaiting_acceptance),
        "total_business_value": total_business_value,
        "ongoing_business": ongoing_business,
        "requires_followup": requires_followup,
        "last_contacted_at": last_act_dt.isoformat() if last_act_dt else None,
        "created_at": u.created_at.isoformat() if u.created_at else None,
        "credit_limit": float(u.credit_limit or 0.0),
        "credit_used": float(u.credit_used or 0.0),
        "credit_balance": max(0.0, float(u.credit_limit or 0.0) - float(u.credit_used or 0.0)),
        "credit_expiry": u.credit_expiry.isoformat() if u.credit_expiry else None,
        "is_credit_approved": bool(u.is_credit_approved),
    }


def list_crm_customers(
    tenant_id: int,
    db: Session,
    *,
    query: Optional[str] = None,
    status_filter: Optional[str] = None,
    city: Optional[str] = None,
    business_type: Optional[str] = None,
    industry: Optional[str] = None,
    account_manager_id: Optional[int] = None,
    has_active_quotes: Optional[bool] = None,
    ongoing_business: Optional[bool] = None,
    requires_followup: Optional[bool] = None,
    skip: int = 0,
    limit: int = 200,
) -> List[Dict[str, Any]]:
    """Server-filtered tenant customer directory (excludes staff/admin accounts)."""
    q = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer")
    if status_filter == "active":
        q = q.filter(User.is_active.is_(True))
    elif status_filter == "inactive":
        q = q.filter(User.is_active.is_(False), User.customer_status != "archived")
    elif status_filter == "archived":
        q = q.filter(User.customer_status == "archived")
    if business_type:
        q = q.filter(func.lower(User.business_type) == business_type.strip().lower())
    if industry:
        q = q.filter(User.industry.ilike(f"%{industry.strip()}%"))
    if account_manager_id is not None:
        q = q.filter(User.account_manager_id == account_manager_id)

    customers = q.order_by(desc(User.created_at)).all()
    enrich = _build_customer_enrichment_maps(tenant_id, [c.id for c in customers], db)
    now = datetime.datetime.utcnow()

    c_query = _clean_str(query)
    city_filter = _clean_str(city)
    rows: List[Dict[str, Any]] = []
    for u in customers:
        row = _serialize_customer_row(u, enrich, now=now)
        if c_query:
            hay = " ".join(str(row.get(k) or "") for k in (
                "id", "full_name", "company_name", "email", "phone", "industry", "business_type", "city", "state", "address"
            )).lower()
            if c_query.lower() not in hay:
                continue
        if city_filter and city_filter.lower() not in str(row.get("city") or "").lower():
            continue
        if has_active_quotes is True and row["active_quotes_count"] == 0:
            continue
        if ongoing_business is True and not row["ongoing_business"]:
            continue
        if requires_followup is True and not row["requires_followup"]:
            continue
        rows.append(row)

    return rows[skip: skip + limit]


def get_customer_dashboard_summary(tenant_id: int, db: Session) -> Dict[str, Any]:
    rows = list_crm_customers(tenant_id=tenant_id, db=db, limit=1000)
    now = datetime.datetime.utcnow()
    recent_cutoff = now - datetime.timedelta(days=30)
    recently_added = 0
    for r in rows:
        if r.get("created_at"):
            try:
                if datetime.datetime.fromisoformat(r["created_at"]) >= recent_cutoff:
                    recently_added += 1
            except Exception:
                pass
    return {
        "total_customers": len(rows),
        "active_customers": sum(1 for r in rows if r["customer_status"] == "active" and r["is_active"]),
        "inactive_customers": sum(1 for r in rows if r["customer_status"] == "inactive" or (not r["is_active"] and r["customer_status"] != "archived")),
        "archived_customers": sum(1 for r in rows if r["customer_status"] == "archived"),
        "recently_added": recently_added,
        "with_active_quotations": sum(1 for r in rows if r["active_quotes_count"] > 0),
        "with_ongoing_business": sum(1 for r in rows if r["ongoing_business"]),
        "requiring_followup": sum(1 for r in rows if r["requires_followup"]),
    }


def create_crm_customer(tenant_id: int, cust_in: CustomerCreate, user_id: int, db: Session) -> Dict[str, Any]:
    dupes = find_duplicate_customers(
        tenant_id=tenant_id,
        db=db,
        email=cust_in.email,
        phone=cust_in.phone,
        company_name=cust_in.company_name,
    )
    if any("email" in d["matched_on"] for d in dupes):
        raise HTTPException(status_code=409, detail=f"Customer with email '{cust_in.email}' already exists in this tenant.")
    if cust_in.phone and any("phone" in d["matched_on"] for d in dupes):
        raise HTTPException(status_code=409, detail=f"Customer with phone '{cust_in.phone}' already exists in this tenant (Customer #{dupes[0]['id']}).")

    if cust_in.account_manager_id is not None:
        mgr = db.query(User).filter(User.tenant_id == tenant_id, User.id == cust_in.account_manager_id, User.role != "customer").first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Assigned account manager not found in this tenant")

    from app.core.tenant import check_tenant_customer_quota
    from app.models.tenant import Tenant
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if tenant:
        check_tenant_customer_quota(tenant, db)

    status_val = cust_in.customer_status if cust_in.customer_status in ("active", "inactive", "archived") else "active"
    cust = User(
        tenant_id=tenant_id,
        email=cust_in.email.strip().lower(),
        full_name=cust_in.full_name.strip(),
        phone=_clean_str(cust_in.phone),
        hashed_password=get_password_hash(secrets.token_urlsafe(16)),
        role="customer",
        is_active=(status_val == "active"),
        is_verified=True,
        company_name=_clean_str(cust_in.company_name),
        business_type=_clean_str(cust_in.business_type),
        industry=_clean_str(cust_in.industry),
        city=_clean_str(cust_in.city),
        state=_clean_str(cust_in.state),
        country=_clean_str(cust_in.country) or "India",
        address=_clean_str(cust_in.address),
        billing_info=_clean_str(cust_in.billing_info),
        business_requirements=_clean_str(cust_in.business_requirements),
        customer_preferences=_clean_str(cust_in.customer_preferences),
        commercial_terms=_clean_str(cust_in.commercial_terms),
        internal_notes=_clean_str(cust_in.internal_notes),
        account_manager_id=cust_in.account_manager_id,
        customer_status=status_val,
        is_credit_approved=bool(cust_in.is_credit_approved),
        credit_limit=float(cust_in.credit_limit or 0.0),
    )
    db.add(cust)
    db.commit()
    db.refresh(cust)

    db.add(CRMActivity(
        tenant_id=tenant_id,
        customer_id=cust.id,
        user_id=user_id,
        activity_type="Account Created",
        notes=f"Customer account created for {cust.company_name or cust.full_name} ({cust.email}).",
    ))
    actor_obj = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db=db,
        actor=actor_obj,
        action="CRM_CUSTOMER_CREATED",
        entity_type="User",
        entity_id=str(cust.id),
        new_value={"email": cust.email, "company_name": cust.company_name},
        tenant_id=tenant_id,
    )
    db.commit()
    enrich = _build_customer_enrichment_maps(tenant_id, [cust.id], db)
    return _serialize_customer_row(cust, enrich)


def update_crm_customer(tenant_id: int, customer_id: int, upd_in: CustomerUpdate, user_id: int, db: Session) -> Dict[str, Any]:
    cust = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id, User.role == "customer").first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    data = upd_in.model_dump(exclude_unset=True)
    if "email" in data and data["email"]:
        norm_email = data["email"].strip().lower()
        clash = db.query(User).filter(User.tenant_id == tenant_id, func.lower(User.email) == norm_email, User.id != customer_id).first()
        if clash:
            raise HTTPException(status_code=409, detail="Email is already used by another account in this tenant")
        data["email"] = norm_email

    if "account_manager_id" in data and data["account_manager_id"] is not None:
        mgr = db.query(User).filter(User.tenant_id == tenant_id, User.id == data["account_manager_id"], User.role != "customer").first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Account manager not found in this tenant")

    changed = []
    for k, v in data.items():
        setattr(cust, k, v)
        changed.append(k)

    db.add(CRMActivity(
        tenant_id=tenant_id,
        customer_id=cust.id,
        user_id=user_id,
        activity_type="Profile Updated",
        notes=f"Updated customer fields: {', '.join(changed) or 'none'}.",
    ))
    actor_obj = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db=db,
        actor=actor_obj,
        action="CRM_CUSTOMER_UPDATED",
        entity_type="User",
        entity_id=str(cust.id),
        new_value={"changed": changed},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(cust)
    enrich = _build_customer_enrichment_maps(tenant_id, [cust.id], db)
    return _serialize_customer_row(cust, enrich)


def assign_crm_customer(tenant_id: int, customer_id: int, assign_in: CustomerAssignIn, user_id: int, db: Session) -> Dict[str, Any]:
    cust = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id, User.role == "customer").first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    mgr_label = "Unassigned"
    if assign_in.account_manager_id is not None:
        mgr = db.query(User).filter(User.tenant_id == tenant_id, User.id == assign_in.account_manager_id, User.role != "customer").first()
        if not mgr:
            raise HTTPException(status_code=404, detail="Account manager not found in this tenant")
        mgr_label = mgr.full_name or mgr.email

    cust.account_manager_id = assign_in.account_manager_id
    db.add(CRMActivity(
        tenant_id=tenant_id,
        customer_id=cust.id,
        user_id=user_id,
        activity_type="Account Manager Assigned",
        notes=f"Account manager set to {mgr_label}.",
    ))
    actor_obj = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db=db,
        actor=actor_obj,
        action="CRM_CUSTOMER_ASSIGNED",
        entity_type="User",
        entity_id=str(cust.id),
        new_value={"account_manager": mgr_label, "account_manager_id": assign_in.account_manager_id},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(cust)
    enrich = _build_customer_enrichment_maps(tenant_id, [cust.id], db)
    return _serialize_customer_row(cust, enrich)


def update_crm_customer_status(tenant_id: int, customer_id: int, status_in: CustomerStatusUpdate, user_id: int, db: Session) -> Dict[str, Any]:
    cust = db.query(User).filter(User.tenant_id == tenant_id, User.id == customer_id, User.role == "customer").first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")

    cust.customer_status = status_in.customer_status
    cust.is_active = status_in.customer_status == "active"
    db.add(CRMActivity(
        tenant_id=tenant_id,
        customer_id=cust.id,
        user_id=user_id,
        activity_type="Account Status Updated",
        notes=f"Customer status changed to {status_in.customer_status}" + (f" ({status_in.reason})" if status_in.reason else ""),
    ))
    actor_obj = db.query(User).filter(User.id == user_id).first() if user_id else None
    audit_service.record(
        db=db,
        actor=actor_obj,
        action="CRM_CUSTOMER_STATUS_UPDATED",
        entity_type="User",
        entity_id=str(cust.id),
        new_value={"customer_status": status_in.customer_status},
        reason=status_in.reason,
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(cust)
    enrich = _build_customer_enrichment_maps(tenant_id, [cust.id], db)
    return _serialize_customer_row(cust, enrich)


def get_sales_crm_analytics(
    tenant_id: int,
    db: Session,
    *,
    period: str = "30d",
    from_date: Optional[str] = None,
    to_date: Optional[str] = None,
    employee_id: Optional[int] = None,
    service: Optional[str] = None,
    customer_id: Optional[int] = None,
) -> Dict[str, Any]:
    """Authoritative Sales & CRM lead, pipeline, quotation, customer, and margin analytics."""
    now = datetime.datetime.utcnow()
    days_map = {"7d": 7, "30d": 30, "90d": 90}

    start_dt: Optional[datetime.datetime] = None
    end_dt: Optional[datetime.datetime] = None
    if from_date:
        try:
            start_dt = datetime.datetime.fromisoformat(from_date[:10])
        except ValueError:
            pass
    if to_date:
        try:
            end_dt = datetime.datetime.fromisoformat(to_date[:10]) + datetime.timedelta(days=1)
        except ValueError:
            pass
    if start_dt is None and period in days_map:
        start_dt = now - datetime.timedelta(days=days_map[period])

    svc_clean = _clean_str(service)

    lead_q = db.query(CRMLead).filter(CRMLead.tenant_id == tenant_id)
    quote_q = db.query(CRMQuotation).filter(CRMQuotation.tenant_id == tenant_id)
    cust_q = db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer")
    act_q = db.query(CRMActivity).filter(CRMActivity.tenant_id == tenant_id, CRMActivity.customer_id.isnot(None))
    ship_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id, Shipment.status != "cancelled")
    fu_q = db.query(CRMFollowUp).filter(CRMFollowUp.tenant_id == tenant_id, CRMFollowUp.status == "pending", CRMFollowUp.due_date < now)

    if employee_id is not None:
        lead_q = lead_q.filter(CRMLead.assigned_user_id == employee_id)
        fu_q = fu_q.filter(CRMFollowUp.assigned_user_id == employee_id)
    if svc_clean:
        lead_q = lead_q.filter(CRMLead.preferred_service.ilike(f"%{svc_clean}%"))
        quote_q = quote_q.filter(or_(CRMQuotation.courier_name.ilike(f"%{svc_clean}%"), CRMQuotation.service_name.ilike(f"%{svc_clean}%")))
        ship_q = ship_q.filter(Shipment.courier_name.ilike(f"%{svc_clean}%"))
    if customer_id is not None:
        quote_q = quote_q.filter(CRMQuotation.customer_id == customer_id)
        act_q = act_q.filter(CRMActivity.customer_id == customer_id)
        ship_q = ship_q.filter(Shipment.customer_id == customer_id)
        cust_q = cust_q.filter(User.id == customer_id)
        lead_q = lead_q.filter(CRMLead.converted_customer_id == customer_id)

    if start_dt is not None:
        lead_q = lead_q.filter(CRMLead.created_at >= start_dt)
        quote_q = quote_q.filter(CRMQuotation.created_at >= start_dt)
        act_q = act_q.filter(CRMActivity.created_at >= start_dt)
        ship_q = ship_q.filter(Shipment.created_at >= start_dt)
    if end_dt is not None:
        lead_q = lead_q.filter(CRMLead.created_at < end_dt)
        quote_q = quote_q.filter(CRMQuotation.created_at < end_dt)
        act_q = act_q.filter(CRMActivity.created_at < end_dt)
        ship_q = ship_q.filter(Shipment.created_at < end_dt)

    leads = lead_q.all()
    if employee_id is not None and leads:
        emp_lead_ids = {l.id for l in leads}
        quote_q = quote_q.filter(CRMQuotation.lead_id.in_(emp_lead_ids))
    elif employee_id is not None:
        quote_q = quote_q.filter(CRMQuotation.id == -1)

    quotes = quote_q.all()
    customers = cust_q.all()
    activities = act_q.all()
    shipments = ship_q.all()
    overdue_followups = fu_q.count()

    # ── 1. Lead & Pipeline Analytics ──
    new_leads = sum(1 for l in leads if (l.pipeline_stage or "New") == "New")
    qualified_leads = sum(1 for l in leads if l.pipeline_stage in ("Qualified", "Proposal Required", "Requirement Identified", "Quotation Sent", "Negotiation", "Won"))
    won_leads = sum(1 for l in leads if l.pipeline_stage == "Won" or l.status == "converted")
    lost_leads = sum(1 for l in leads if l.pipeline_stage == "Lost" or l.status == "lost")
    open_leads = max(0, len(leads) - won_leads - lost_leads)
    lead_conv_pct = round((won_leads / len(leads) * 100.0), 1) if leads else 0.0

    conv_days = [
        max(0.0, (l.converted_at - l.created_at).total_seconds() / 86400.0)
        for l in leads
        if l.converted_at and l.created_at
    ]
    avg_conv_days = round(sum(conv_days) / len(conv_days), 1) if conv_days else 0.0
    open_ages = [
        max(0.0, (now - l.created_at).total_seconds() / 86400.0)
        for l in leads
        if l.created_at and l.status not in ("converted", "lost") and l.pipeline_stage not in ("Won", "Lost")
    ]
    avg_lead_age_days = round(sum(open_ages) / len(open_ages), 1) if open_ages else 0.0
    est_pipeline_val = round(
        sum(float(l.estimated_monthly_value or 0.0) for l in leads if l.pipeline_stage != "Lost" and l.status != "lost"),
        2,
    )

    stage_data: Dict[str, Dict[str, Any]] = {}
    source_data: Dict[str, Dict[str, Any]] = {}
    sales_perf: Dict[int, Dict[str, Any]] = {}
    lost_reason_map: Dict[str, int] = {}
    lead_trend_map: Dict[str, Dict[str, Any]] = {}

    for l in leads:
        stg = l.pipeline_stage or "New"
        if stg not in stage_data:
            stage_data[stg] = {"stage": stg, "count": 0, "estimated_value_inr": 0.0, "_ages": []}
        stage_data[stg]["count"] += 1
        stage_data[stg]["estimated_value_inr"] = round(stage_data[stg]["estimated_value_inr"] + float(l.estimated_monthly_value or 0.0), 2)
        if l.created_at:
            stage_data[stg]["_ages"].append(max(0.0, (now - l.created_at).total_seconds() / 86400.0))

        src = l.source or "Other"
        if src not in source_data:
            source_data[src] = {"source": src, "count": 0, "won": 0}
        source_data[src]["count"] += 1
        is_won = l.pipeline_stage == "Won" or l.status == "converted"
        if is_won:
            source_data[src]["won"] += 1

        uid = l.assigned_user_id or 0
        if uid not in sales_perf:
            uname = l.assigned_user.full_name if l.assigned_user else "Unassigned"
            sales_perf[uid] = {"user_id": uid or None, "salesperson": uname, "leads": 0, "won": 0, "value": 0.0}
        sales_perf[uid]["leads"] += 1
        if is_won:
            sales_perf[uid]["won"] += 1
            sales_perf[uid]["value"] = round(sales_perf[uid]["value"] + float(l.estimated_monthly_value or 0.0), 2)

        if l.pipeline_stage == "Lost" or l.status == "lost":
            rsn = _clean_str(l.lost_reason) or "Unspecified"
            lost_reason_map[rsn] = lost_reason_map.get(rsn, 0) + 1

        bkey = l.created_at.strftime("%Y-%m") if period in ("90d", "all") else l.created_at.strftime("%Y-%m-%d") if l.created_at else "Unknown"
        if bkey not in lead_trend_map:
            lead_trend_map[bkey] = {"bucket": bkey, "leads": 0, "won": 0, "pipeline_value_inr": 0.0}
        lead_trend_map[bkey]["leads"] += 1
        if is_won:
            lead_trend_map[bkey]["won"] += 1
        lead_trend_map[bkey]["pipeline_value_inr"] = round(lead_trend_map[bkey]["pipeline_value_inr"] + float(l.estimated_monthly_value or 0.0), 2)

    leads_by_stage = [
        {
            "stage": k,
            "count": v["count"],
            "estimated_value_inr": v["estimated_value_inr"],
            "avg_age_days": round(sum(v["_ages"]) / len(v["_ages"]), 1) if v["_ages"] else 0.0,
        }
        for k, v in stage_data.items()
    ]
    lead_source_perf = sorted(
        [
            {
                "source": s["source"],
                "count": s["count"],
                "won": s["won"],
                "conversion_rate_pct": round((s["won"] / s["count"] * 100.0), 1) if s["count"] else 0.0,
            }
            for s in source_data.values()
        ],
        key=lambda x: (-x["conversion_rate_pct"], -x["count"]),
    )
    for sp in sales_perf.values():
        sp["conversion_rate_pct"] = round((sp["won"] / sp["leads"] * 100.0), 1) if sp["leads"] else 0.0

    # ── 2. Quotation & Margin Analytics ──
    sent_quotes = sum(1 for q in quotes if q.status in ("sent", "accepted", "viewed", "negotiation") or q.converted_shipment_id)
    accepted_quotes = sum(1 for q in quotes if q.status == "accepted" or q.converted_shipment_id is not None)
    rejected_quotes = sum(1 for q in quotes if q.status == "rejected")
    pending_quotes = sum(1 for q in quotes if q.status in ("draft", "requested", "pending_verification", "verified", "pending_approval", "approved", "requires_correction"))
    rejected_exp_quotes = sum(1 for q in quotes if q.status in ("rejected", "expired"))
    decided_quotes = accepted_quotes + rejected_exp_quotes
    quote_win_pct = round((accepted_quotes / len(quotes) * 100.0), 1) if quotes else 0.0
    if decided_quotes > 0 and sent_quotes > 0:
        quote_win_pct = round((accepted_quotes / max(sent_quotes, decided_quotes) * 100.0), 1)

    total_quoted_val = round(sum(float(q.final_total or 0.0) for q in quotes), 2)
    accepted_val = round(sum(float(q.final_total or 0.0) for q in quotes if q.status == "accepted" or q.converted_shipment_id is not None), 2)
    avg_quote_val = round(total_quoted_val / len(quotes), 2) if quotes else 0.0

    est_cost_total = round(sum(float(q.vendor_cost_estimate or 0.0) for q in quotes if q.vendor_cost_estimate is not None), 2)
    est_profit_total = round(
        sum(float(q.gross_margin_amount if q.gross_margin_amount is not None else (float(q.final_total or 0.0) - float(q.vendor_cost_estimate or 0.0))) for q in quotes if q.vendor_cost_estimate is not None),
        2,
    )
    margin_vals = [float(q.gross_margin_pct) for q in quotes if q.gross_margin_pct is not None]
    avg_margin_pct = round(sum(margin_vals) / len(margin_vals), 2) if margin_vals else 0.0
    flagged_quotes = sum(1 for q in quotes if bool(getattr(q, "requires_margin_approval", False)))
    verif_pending_quotes = sum(1 for q in quotes if getattr(q, "verification_status", "pending_verification") in ("pending_verification", "requires_correction") or q.status in ("requested", "pending_verification"))

    lead_map = {l.id: l for l in leads}
    gen_hours = [
        max(0.0, (q.created_at - lead_map[q.lead_id].created_at).total_seconds() / 3600.0)
        for q in quotes
        if q.lead_id and q.lead_id in lead_map and q.created_at and lead_map[q.lead_id].created_at
    ]
    avg_gen_hours = round(sum(gen_hours) / len(gen_hours), 1) if gen_hours else 0.0

    quote_trend_map: Dict[str, Dict[str, Any]] = {}
    val_bands = {"< ₹5k": [0, 0.0], "₹5k–₹20k": [0, 0.0], "₹20k–₹50k": [0, 0.0], "₹50k+": [0, 0.0]}
    margin_bands = {"Loss (<0%)": 0, "Low (0–10%)": 0, "Healthy (10–25%)": 0, "High (25%+)": 0}
    svc_margin_map: Dict[str, Dict[str, Any]] = {}
    country_agg: Dict[str, Dict[str, Any]] = {}
    cust_quote_map: Dict[int, Dict[str, Any]] = {}
    cust_name_map = {c.id: (getattr(c, "company_name", None) or c.full_name or c.email) for c in db.query(User).filter(User.tenant_id == tenant_id, User.role == "customer").all()}

    for q in quotes:
        bkey = q.created_at.strftime("%Y-%m") if period in ("90d", "all") else q.created_at.strftime("%Y-%m-%d") if q.created_at else "Unknown"
        if bkey not in quote_trend_map:
            quote_trend_map[bkey] = {"bucket": bkey, "generated": 0, "accepted": 0, "value_inr": 0.0}
        quote_trend_map[bkey]["generated"] += 1
        if q.status == "accepted" or q.converted_shipment_id is not None:
            quote_trend_map[bkey]["accepted"] += 1
        quote_trend_map[bkey]["value_inr"] = round(quote_trend_map[bkey]["value_inr"] + float(q.final_total or 0.0), 2)

        amt = float(q.final_total or 0.0)
        band = "< ₹5k" if amt < 5000 else "₹5k–₹20k" if amt < 20000 else "₹20k–₹50k" if amt < 50000 else "₹50k+"
        val_bands[band][0] += 1
        val_bands[band][1] = round(val_bands[band][1] + amt, 2)

        if q.gross_margin_pct is not None:
            m = float(q.gross_margin_pct)
            mb = "Loss (<0%)" if m < 0 else "Low (0–10%)" if m < 10 else "Healthy (10–25%)" if m < 25 else "High (25%+)"
            margin_bands[mb] += 1

        svc_key = q.courier_name or q.service_name or "Standard"
        if svc_key not in svc_margin_map:
            svc_margin_map[svc_key] = {"service": svc_key, "count": 0, "total_cost_inr": 0.0, "selling_value_inr": 0.0, "_margins": []}
        svc_margin_map[svc_key]["count"] += 1
        svc_margin_map[svc_key]["total_cost_inr"] = round(svc_margin_map[svc_key]["total_cost_inr"] + float(q.vendor_cost_estimate or 0.0), 2)
        svc_margin_map[svc_key]["selling_value_inr"] = round(svc_margin_map[svc_key]["selling_value_inr"] + amt, 2)
        if q.gross_margin_pct is not None:
            svc_margin_map[svc_key]["_margins"].append(float(q.gross_margin_pct))

        c = q.destination_country or "Unknown"
        if c not in country_agg:
            country_agg[c] = {"country": c, "count": 0, "value_inr": 0.0}
        country_agg[c]["count"] += 1
        country_agg[c]["value_inr"] = round(country_agg[c]["value_inr"] + amt, 2)

        if q.customer_id:
            if q.customer_id not in cust_quote_map:
                cust_quote_map[q.customer_id] = {
                    "customer_id": q.customer_id,
                    "customer_name": cust_name_map.get(q.customer_id, f"Customer #{q.customer_id}"),
                    "quotes_count": 0,
                    "quoted_value_inr": 0.0,
                    "_margins": [],
                }
            cust_quote_map[q.customer_id]["quotes_count"] += 1
            cust_quote_map[q.customer_id]["quoted_value_inr"] = round(cust_quote_map[q.customer_id]["quoted_value_inr"] + amt, 2)
            if q.gross_margin_pct is not None:
                cust_quote_map[q.customer_id]["_margins"].append(float(q.gross_margin_pct))

    margin_by_service = [
        {
            "service": s["service"],
            "count": s["count"],
            "total_cost_inr": s["total_cost_inr"],
            "selling_value_inr": s["selling_value_inr"],
            "avg_margin_pct": round(sum(s["_margins"]) / len(s["_margins"]), 2) if s["_margins"] else 0.0,
        }
        for s in svc_margin_map.values()
    ]
    cust_quoted_list = sorted(
        [
            {
                "customer_id": v["customer_id"],
                "customer_name": v["customer_name"],
                "quotes_count": v["quotes_count"],
                "quoted_value_inr": v["quoted_value_inr"],
                "avg_margin_pct": round(sum(v["_margins"]) / len(v["_margins"]), 2) if v["_margins"] else 0.0,
            }
            for v in cust_quote_map.values()
        ],
        key=lambda x: -x["quoted_value_inr"],
    )[:10]

    # ── 3. Customer & Realised Shipment Analytics ──
    active_custs = sum(1 for c in customers if c.is_active)
    newly_conv = sum(1 for c in customers if c.created_at and (start_dt is None or c.created_at >= start_dt))
    cust_ship_counts: Dict[int, int] = {}
    for s in shipments:
        if s.customer_id:
            cust_ship_counts[s.customer_id] = cust_ship_counts.get(s.customer_id, 0) + 1
    buyers = len(cust_ship_counts)
    repeat_buyers = sum(1 for cnt in cust_ship_counts.values() if cnt >= 2)
    retention_pct = round((repeat_buyers / buyers * 100.0), 1) if buyers else 0.0
    realised_rev = round(sum(float(s.total_price or 0.0) for s in shipments if s.payment_status == "paid" or s.status == "delivered"), 2)

    cust_acq_map: Dict[str, int] = {}
    for c in customers:
        if c.created_at and (start_dt is None or c.created_at >= start_dt):
            bk = c.created_at.strftime("%Y-%m") if period in ("90d", "all") else c.created_at.strftime("%Y-%m-%d")
            cust_acq_map[bk] = cust_acq_map.get(bk, 0) + 1

    act_trend_map: Dict[str, int] = {}
    for a in activities:
        if a.created_at:
            bk = a.created_at.strftime("%Y-%m") if period in ("90d", "all") else a.created_at.strftime("%Y-%m-%d")
            act_trend_map[bk] = act_trend_map.get(bk, 0) + 1

    # ── 4. Previous Period Comparison (when bounded window exists) ──
    win_days = days_map.get(period, 30)
    prev_end = start_dt or (now - datetime.timedelta(days=win_days))
    prev_start = prev_end - datetime.timedelta(days=win_days)
    prev_leads_cnt = db.query(func.count(CRMLead.id)).filter(
        CRMLead.tenant_id == tenant_id, CRMLead.created_at >= prev_start, CRMLead.created_at < prev_end
    ).scalar() or 0
    prev_quotes_cnt = db.query(func.count(CRMQuotation.id)).filter(
        CRMQuotation.tenant_id == tenant_id, CRMQuotation.created_at >= prev_start, CRMQuotation.created_at < prev_end
    ).scalar() or 0
    prev_rev = float(db.query(func.coalesce(func.sum(Shipment.total_price), 0.0)).filter(
        Shipment.tenant_id == tenant_id, Shipment.status != "cancelled", Shipment.created_at >= prev_start, Shipment.created_at < prev_end
    ).scalar() or 0.0)

    def _pct_delta(curr: float, prev: float) -> float:
        return round(((curr - prev) / prev * 100.0), 1) if prev > 0 else (100.0 if curr > 0 else 0.0)

    top_countries = sorted(country_agg.values(), key=lambda x: (-x["count"], -x["value_inr"]))[:8]

    return {
        "period": period,
        "total_leads": len(leads),
        "new_leads": new_leads,
        "qualified_leads": qualified_leads,
        "won_leads": won_leads,
        "lost_leads": lost_leads,
        "open_leads": open_leads,
        "lead_conversion_rate_pct": lead_conv_pct,
        "avg_time_to_conversion_days": avg_conv_days,
        "overdue_followups": overdue_followups,
        "estimated_pipeline_value_inr": est_pipeline_val,
        "avg_lead_age_days": avg_lead_age_days,
        "total_quotes": len(quotes),
        "sent_quotes": sent_quotes,
        "accepted_quotes": accepted_quotes,
        "rejected_quotes": rejected_quotes,
        "pending_quotes": pending_quotes,
        "rejected_or_expired_quotes": rejected_exp_quotes,
        "quote_win_rate_pct": quote_win_pct,
        "total_quoted_value_inr": total_quoted_val,
        "accepted_quote_value_inr": accepted_val,
        "avg_quotation_value_inr": avg_quote_val,
        "avg_time_to_generate_quote_hours": avg_gen_hours,
        "total_estimated_quote_cost_inr": est_cost_total,
        "estimated_gross_profit_inr": est_profit_total,
        "avg_gross_margin_pct": avg_margin_pct,
        "margin_approval_flagged_quotes": flagged_quotes,
        "quotations_requiring_verification": verif_pending_quotes,
        "realised_revenue_inr": realised_rev,
        "realised_shipments_count": len(shipments),
        "total_customers": len(customers),
        "active_customers": active_custs,
        "newly_converted_customers": newly_conv,
        "repeat_customers_count": repeat_buyers,
        "customer_retention_rate_pct": retention_pct,
        "leads_by_stage": leads_by_stage,
        "leads_by_source": [{"source": k, "count": v["count"]} for k, v in source_data.items()],
        "lead_source_performance": lead_source_perf,
        "lost_reasons": sorted([{"reason": k, "count": v} for k, v in lost_reason_map.items()], key=lambda x: -x["count"]),
        "top_quoted_countries": top_countries,
        "salesperson_performance": sorted(sales_perf.values(), key=lambda x: (-x["won"], -x["leads"])),
        "lead_acquisition_trend": sorted(lead_trend_map.values(), key=lambda x: x["bucket"]),
        "quotation_acceptance_trend": sorted(quote_trend_map.values(), key=lambda x: x["bucket"]),
        "quotation_value_distribution": [{"band": k, "count": v[0], "total_value_inr": v[1]} for k, v in val_bands.items()],
        "customer_quoted_business": cust_quoted_list,
        "customer_acquisition_trend": [{"bucket": k, "new_customers": v} for k, v in sorted(cust_acq_map.items())],
        "customer_activity_trend": [{"bucket": k, "activities": v} for k, v in sorted(act_trend_map.items())],
        "margin_by_service": margin_by_service,
        "gross_margin_distribution": [{"band": k, "count": v} for k, v in margin_bands.items()],
        "period_comparison": {
            "current_leads": len(leads),
            "previous_leads": prev_leads_cnt,
            "leads_delta_pct": _pct_delta(len(leads), prev_leads_cnt),
            "current_quotes": len(quotes),
            "previous_quotes": prev_quotes_cnt,
            "quotes_delta_pct": _pct_delta(len(quotes), prev_quotes_cnt),
            "current_realised_revenue_inr": realised_rev,
            "previous_realised_revenue_inr": round(prev_rev, 2),
            "revenue_delta_pct": _pct_delta(realised_rev, prev_rev),
        },
    }

