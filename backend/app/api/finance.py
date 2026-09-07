import datetime
from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from typing import List, Optional

from app.core.deps import get_db, get_tenant_id, require_role
from app.models.shipment import Shipment
from app.models.cash import CashTransaction
from app.models.delivery_partner import DeliveryPartner
from app.core.timeutils import ist_now

router = APIRouter(prefix="/finance", tags=["finance"])

FINANCE_ROLES = ("superadmin", "admin", "finance")

class InvoiceWidgetOut(BaseModel):
    id: int
    booking_number: str
    invoice_number: str
    customer_name: str
    amount: float
    status: str
    created_at: datetime.datetime

class PaymentWidgetOut(BaseModel):
    id: int
    transaction_ref: str
    amount: float
    customer_name: Optional[str] = None
    collected_at: datetime.datetime
    is_reconciled: bool

class PartnerAlertOut(BaseModel):
    code: str
    name: str
    issue: str

class FinanceDashboardOut(BaseModel):
    total_revenue: float
    pending_receivables: float
    gross_margin_percentage: float
    carrier_cost_accrued: float
    recent_invoices: List[InvoiceWidgetOut]
    recent_payments: List[PaymentWidgetOut]
    alerts: List[PartnerAlertOut]


@router.get("/dashboard", response_model=FinanceDashboardOut)
def get_finance_dashboard(
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user = Depends(require_role(*FINANCE_ROLES)),
):
    """Aggregated stats and widgets for the Finance Dashboard."""
    
    # 1. Total Revenue (Delivered & In Transit)
    revenue_agg = db.query(
        func.sum(Shipment.total_price),
        func.sum(Shipment.vendor_base_cost + Shipment.vendor_surcharge_amount)
    ).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.status.in_(["delivered", "in_transit"])
    ).first()
    
    total_revenue = revenue_agg[0] or 0.0
    carrier_cost = revenue_agg[1] or 0.0
    
    # 2. Pending Receivables
    pending_agg = db.query(func.sum(Shipment.total_price)).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.payment_status.in_(["pending", "failed"]),
        Shipment.status != "cancelled"
    ).first()
    pending_receivables = pending_agg[0] or 0.0

    # Margin calculation
    gross_margin_percentage = 0.0
    if total_revenue > 0:
        margin_val = total_revenue - carrier_cost
        gross_margin_percentage = (margin_val / total_revenue) * 100

    # 3. Recent Invoices
    recent_shipments = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.invoice_number.isnot(None)
    ).order_by(Shipment.created_at.desc()).limit(10).all()
    
    invoices = []
    for s in recent_shipments:
        invoices.append(InvoiceWidgetOut(
            id=s.id,
            booking_number=s.booking_number or "",
            invoice_number=s.invoice_number or "",
            customer_name=s.sender_name or "Walk-in",
            amount=s.total_price or 0.0,
            status=s.payment_status or "pending",
            created_at=s.created_at
        ))

    # 4. Recent Payments
    recent_txns = db.query(CashTransaction).join(Shipment).filter(
        Shipment.tenant_id == tenant_id
    ).order_by(CashTransaction.collected_at.desc()).limit(10).all()
    
    payments = []
    for tx in recent_txns:
        customer_name = "Unknown"
        if tx.customer:
            customer_name = tx.customer.full_name or tx.customer.email
        elif tx.shipment and tx.shipment.sender_name:
            customer_name = tx.shipment.sender_name

        payments.append(PaymentWidgetOut(
            id=tx.id,
            transaction_ref=tx.transaction_ref,
            amount=tx.amount,
            customer_name=customer_name,
            collected_at=tx.collected_at,
            is_reconciled=tx.is_reconciled
        ))

    # 5. Alerts
    partners = db.query(DeliveryPartner).filter(DeliveryPartner.tenant_id == tenant_id).all()
    alerts = []
    for p in partners:
        if not p.is_active:
            alerts.append(PartnerAlertOut(code=p.code, name=p.name, issue="Inactive partner configuration"))
        elif p.margin_percentage < 5.0 and p.margin_flat_inr == 0:
            alerts.append(PartnerAlertOut(code=p.code, name=p.name, issue="Margin < 5% configured"))

    return FinanceDashboardOut(
        total_revenue=total_revenue,
        pending_receivables=pending_receivables,
        gross_margin_percentage=gross_margin_percentage,
        carrier_cost_accrued=carrier_cost,
        recent_invoices=invoices,
        recent_payments=payments,
        alerts=alerts
    )
