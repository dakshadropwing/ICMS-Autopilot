"""
Global search endpoint.

GET /api/search?q=<query>&limit=20

Searches across:
  - Shipments  (booking_number, receiver_name, receiver_email)
  - Customers  (full_name, email, phone)
  - CRM Leads  (company_name, contact_name, email)
  - Support Tickets (ticket_number, subject)

Results are scoped to the current user's tenant. Admin/staff only.
"""
from fastapi import APIRouter, Depends, Query, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session
from typing import List, Optional

from app.core.deps import get_db, get_current_user, get_tenant_id
from app.models.shipment import Shipment
from app.models.user import User
from app.models.crm import CRMLead
from app.models.support import SupportTicket

router = APIRouter(prefix="/search", tags=["search"])


class SearchResult(BaseModel):
    type: str          # "shipment" | "customer" | "lead" | "ticket"
    id: int
    title: str
    subtitle: str
    url: str           # frontend deep-link path


class SearchResponse(BaseModel):
    query: str
    total: int
    results: List[SearchResult]


STAFF_ROLES = {"admin", "superadmin", "operations", "finance", "crm", "pickup_executive"}


@router.get("", response_model=SearchResponse)
def global_search(
    q: str = Query(..., min_length=1, max_length=200, description="Search query"),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Global search across shipments, customers, leads, and support tickets."""
    if current_user.role not in STAFF_ROLES:
        raise HTTPException(status_code=403, detail="Staff access required.")

    q_lower = q.strip()
    like = f"%{q_lower}%"
    results: List[SearchResult] = []

    # ── Shipments ────────────────────────────────────────────────────────────
    shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            or_(
                Shipment.booking_number.ilike(like),
                Shipment.receiver_name.ilike(like),
                Shipment.receiver_city.ilike(like),
                Shipment.awb_number.ilike(like),
            ),
        )
        .limit(limit)
        .all()
    )
    for s in shipments:
        results.append(SearchResult(
            type="shipment",
            id=s.id,
            title=s.booking_number,
            subtitle=f"{s.receiver_name or '—'} · {s.receiver_country or '—'} · {s.status.replace('_', ' ').title()}",
            url=f"/shipments",
        ))

    # ── Customers ────────────────────────────────────────────────────────────
    customers = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.role == "customer",
            or_(
                User.email.ilike(like),
                User.full_name.ilike(like),
                User.phone.ilike(like),
            ),
        )
        .limit(limit)
        .all()
    )
    for c in customers:
        results.append(SearchResult(
            type="customer",
            id=c.id,
            title=c.full_name or c.email,
            subtitle=f"{c.email} · {c.phone or 'No phone'}",
            url=f"/customers",
        ))

    # ── CRM Leads ─────────────────────────────────────────────────────────────
    leads = (
        db.query(CRMLead)
        .filter(
            CRMLead.tenant_id == tenant_id,
            or_(
                CRMLead.company_name.ilike(like),
                CRMLead.contact_name.ilike(like),
                CRMLead.email.ilike(like),
            ),
        )
        .limit(limit)
        .all()
    )
    for lead in leads:
        results.append(SearchResult(
            type="lead",
            id=lead.id,
            title=lead.company_name or lead.contact_name or "—",
            subtitle=f"{lead.contact_name or '—'} · {lead.stage.replace('_', ' ').title()}",
            url=f"/crm/leads",
        ))

    # ── Support Tickets ───────────────────────────────────────────────────────
    tickets = (
        db.query(SupportTicket)
        .filter(
            SupportTicket.tenant_id == tenant_id,
            or_(
                SupportTicket.ticket_number.ilike(like),
                SupportTicket.subject.ilike(like),
            ),
        )
        .limit(limit)
        .all()
    )
    for t in tickets:
        results.append(SearchResult(
            type="ticket",
            id=t.id,
            title=t.ticket_number,
            subtitle=f"{t.subject} · {t.status.title()}",
            url=f"/support",
        ))

    # Sort: exact/prefix matches first
    def _score(r: SearchResult) -> int:
        title_lower = r.title.lower()
        if title_lower.startswith(q_lower.lower()):
            return 0
        if q_lower.lower() in title_lower:
            return 1
        return 2

    results.sort(key=_score)

    return SearchResponse(query=q, total=len(results), results=results[:limit])
