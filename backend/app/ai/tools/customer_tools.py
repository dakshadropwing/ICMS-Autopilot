"""
Agent tools for customer profile lookups, order history, RFM segmentation, and DND preferences.
"""
import datetime
from typing import Optional, Dict, Any
from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.address import Address
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.ai import ToolCallResult
from app.ai.tools.communication_tools import verify_communication_consent


def get_customer_profile(
    customer_id: Optional[int] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Retrieves full customer account details and verification status.
    """
    if not db:
        return ToolCallResult(
            tool_name="get_customer_profile",
            success=False,
            error="Database session is required.",
        )

    query = db.query(User)
    if tenant_id is not None:
        query = query.filter(User.tenant_id == tenant_id)
    if customer_id:
        query = query.filter(User.id == customer_id)
    elif email:
        query = query.filter(User.email == email.strip().lower())
    elif phone:
        query = query.filter(User.phone == phone.strip())
    else:
        return ToolCallResult(
            tool_name="get_customer_profile",
            success=False,
            error="One of customer_id, email, or phone must be provided.",
        )

    user = query.first()
    if not user:
        return ToolCallResult(
            tool_name="get_customer_profile",
            success=False,
            error="Customer profile not found.",
        )

    return ToolCallResult(
        tool_name="get_customer_profile",
        success=True,
        data={
            "customer_id": user.id,
            "tenant_id": user.tenant_id,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "role": user.role,
            "is_active": user.is_active,
            "is_verified": user.is_verified,
            "credit_limit": float(user.credit_limit or 0.0),
            "credit_used": float(user.credit_used or 0.0),
            "is_credit_approved": bool(user.is_credit_approved),
            "created_at": user.created_at.isoformat() if user.created_at else None,
        },
    )


def get_customer_order_history(
    customer_id: int,
    limit: int = 50,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Retrieves chronological shipment booking records for a customer.
    """
    if not db:
        return ToolCallResult(
            tool_name="get_customer_order_history",
            success=False,
            error="Database session is required.",
        )

    q = db.query(Shipment).filter(Shipment.customer_id == customer_id)
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipments = q.order_by(Shipment.created_at.desc()).limit(limit).all()

    orders = []
    for s in shipments:
        orders.append({
            "shipment_id": s.id,
            "booking_number": s.booking_number,
            "destination_country": s.receiver_country,
            "actual_weight": s.actual_weight,
            "courier_name": s.courier_name,
            "total_price": s.total_price or 0.0,
            "status": s.status,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })

    return ToolCallResult(
        tool_name="get_customer_order_history",
        success=True,
        data={
            "customer_id": customer_id,
            "total_orders": len(orders),
            "orders": orders,
        },
    )


def calculate_rfm_metrics(
    customer_id: int,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Calculates RFM (Recency, Frequency, Monetary) scores and segment classification.
    - Recency: Days since last shipment
    - Frequency: Total completed shipments
    - Monetary: Lifetime spend in INR
    """
    if not db:
        return ToolCallResult(
            tool_name="calculate_rfm_metrics",
            success=False,
            error="Database session is required.",
        )

    q = db.query(Shipment).filter(Shipment.customer_id == customer_id)
    if tenant_id is not None:
        q = q.filter(Shipment.tenant_id == tenant_id)
    shipments = q.all()
    if not shipments:
        return ToolCallResult(
            tool_name="calculate_rfm_metrics",
            success=True,
            data={
                "customer_id": customer_id,
                "recency_days": 999,
                "frequency": 0,
                "monetary_inr": 0.0,
                "segment": "New / Lead",
                "churn_risk_score": 0.5,
            },
        )

    now = datetime.datetime.utcnow()
    created_dates = [s.created_at for s in shipments if s.created_at]
    most_recent = max(created_dates) if created_dates else now
    recency_days = max(0, (now - most_recent).days)
    frequency = len(shipments)
    monetary = sum(s.total_price or 0.0 for s in shipments)

    # Segment classification rules
    if frequency >= 5 and monetary >= 25000 and recency_days <= 30:
        segment = "VIP Champion"
        churn_score = 0.1
    elif frequency >= 3 and recency_days <= 60:
        segment = "Loyal Customer"
        churn_score = 0.25
    elif frequency >= 2 and recency_days > 90:
        segment = "At Risk / Inactive"
        churn_score = 0.75
    elif frequency == 1 and recency_days > 60:
        segment = "One-time Dormant"
        churn_score = 0.65
    elif recency_days <= 30:
        segment = "Promising New Shipper"
        churn_score = 0.2
    else:
        segment = "Standard Account"
        churn_score = 0.4

    return ToolCallResult(
        tool_name="calculate_rfm_metrics",
        success=True,
        data={
            "customer_id": customer_id,
            "recency_days": recency_days,
            "frequency": frequency,
            "monetary_inr": round(monetary, 2),
            "segment": segment,
            "churn_risk_score": round(churn_score, 2),
        },
    )


def check_dnd_status(
    phone_or_email: str,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Checks if a contact is opted out or subject to DND / frequency capping restrictions.
    Promotional eligibility is only ever real when `tenant_id` is supplied —
    see `verify_communication_consent`'s fail-closed behaviour otherwise.
    """
    consent_promo = verify_communication_consent(phone_or_email, is_promotional=True, db=db, tenant_id=tenant_id)
    consent_util = verify_communication_consent(phone_or_email, is_promotional=False, db=db, tenant_id=tenant_id)

    return ToolCallResult(
        tool_name="check_dnd_status",
        success=True,
        data={
            "identifier": phone_or_email,
            "transactional_allowed": consent_util["allowed"],
            "promotional_allowed": consent_promo["allowed"],
            "promotional_reason": consent_promo["reason"],
        },
    )


def get_customer_addresses(
    customer_id: int,
    db: Optional[Session] = None,
    tenant_id: Optional[int] = None,
) -> ToolCallResult:
    """
    Retrieves stored pickup and delivery addresses for a customer.
    """
    if not db:
        return ToolCallResult(
            tool_name="get_customer_addresses",
            success=False,
            error="Database session is required.",
        )

    if tenant_id is not None:
        cust = db.query(User).filter(User.id == customer_id, User.tenant_id == tenant_id).first()
        if not cust:
            return ToolCallResult(
                tool_name="get_customer_addresses",
                success=False,
                error="Customer profile not found for this tenant.",
            )

    addresses = db.query(Address).filter(Address.user_id == customer_id).all()
    results = []
    for a in addresses:
        results.append({
            "address_id": a.id,
            "label": a.label,
            "full_name": a.full_name,
            "phone": a.phone,
            "address_line1": a.address_line1,
            "city": a.city,
            "state": a.state,
            "pincode": a.pincode,
            "country": a.country,
            "is_default": a.is_default,
        })

    return ToolCallResult(
        tool_name="get_customer_addresses",
        success=True,
        data={
            "customer_id": customer_id,
            "total_addresses": len(results),
            "addresses": results,
        },
    )


@tool_registry.register(
    name="customer_profile_tenant_lookup",
    description="Look up a tenant-scoped customer account with RFM tier, credit limit, and recent order count. Read-only.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "customer_id": {"type": "integer"},
            "email": {"type": "string"},
            "phone": {"type": "string"},
        },
        "required": ["tenant_id"],
    },
    category="customer_agent",
)
def customer_profile_tenant_lookup(
    tenant_id: int,
    customer_id: Optional[int] = None,
    email: Optional[str] = None,
    phone: Optional[str] = None,
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    own_session = db is None
    if db is None:
        db = SessionLocal()
    try:
        prof = get_customer_profile(
            customer_id=customer_id,
            email=email,
            phone=phone,
            db=db,
            tenant_id=tenant_id,
        )
        if not prof.success or not prof.data:
            return {"found": False, "error": prof.error}
        cid = prof.data["customer_id"]
        rfm = calculate_rfm_metrics(customer_id=cid, db=db, tenant_id=tenant_id)
        orders = get_customer_order_history(customer_id=cid, limit=10, db=db, tenant_id=tenant_id)
        return {
            "found": True,
            "profile": prof.data,
            "rfm": rfm.data if rfm.success else {},
            "recent_orders": (orders.data or {}).get("orders", []) if orders.success else [],
        }
    finally:
        if own_session:
            db.close()
