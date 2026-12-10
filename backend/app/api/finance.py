import datetime
import math
from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Optional

from app.core.deps import get_db, get_tenant_id, require_role
from app.models.shipment import Shipment
from app.models.cash import CashTransaction
from app.models.delivery_partner import DeliveryPartner
from app.core.timeutils import ist_now
from app.schemas.vendor_profit import VendorProfitAnalysisOut
from app.schemas.profit_decision import ProfitDecisionOut
from app.services.vendor_profit_analysis_service import (
    build_vendor_profit_analysis,
    render_vendor_profit_csv,
)
from app.ai.agents.profit_decision_agent import profit_decision_agent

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
    
    # 1. Total Revenue (Delivered, In Transit, Dispatched, etc.)
    revenue_agg = db.query(
        func.sum(Shipment.total_price),
        func.sum(func.coalesce(Shipment.base_price, 0.0) + func.coalesce(Shipment.fuel_surcharge, 0.0))
    ).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.status.in_(["delivered", "in_transit", "dispatched", "received_hub", "picked_up", "booked"])
    ).first()
    
    total_revenue = float(revenue_agg[0] or 0.0)
    carrier_cost = float(revenue_agg[1] or 0.0)
    
    # 2. Pending Receivables
    pending_agg = db.query(func.sum(Shipment.total_price)).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.payment_status.in_(["pending", "failed"]),
        Shipment.status != "cancelled"
    ).first()
    pending_receivables = float(pending_agg[0] or 0.0)

    # Margin calculation
    gross_margin_percentage = 0.0
    if total_revenue > 0:
        margin_val = total_revenue - carrier_cost
        gross_margin_percentage = round((margin_val / total_revenue) * 100, 2)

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
    partners = db.query(DeliveryPartner).all()
    alerts = []
    for p in partners:
        if not p.is_active:
            alerts.append(PartnerAlertOut(code=p.code, name=p.name, issue="Inactive partner configuration"))
        elif (p.margin_percentage or 0.0) < 5.0 and (p.margin_flat_inr or 0.0) == 0:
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


_MAX_COUNTRIES = 25
_MAX_WEIGHTS = 20
_MAX_MATRIX_CELLS = 100


def _split_csv_list(values: Optional[List[str]]) -> Optional[List[str]]:
    if not values:
        return None
    items: List[str] = []
    for raw in values:
        for part in raw.split(","):
            clean = part.strip()
            if clean:
                items.append(clean)
    return items or None


def _parse_countries_list(values: Optional[List[str]]) -> Optional[List[str]]:
    items = _split_csv_list(values)
    if not items:
        return None
    seen: set = set()
    deduped: List[str] = []
    for item in items:
        if len(item) > 100:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Country name exceeds maximum length of 100 characters",
            )
        low = item.lower()
        if low not in seen:
            seen.add(low)
            deduped.append(item)
    if len(deduped) > _MAX_COUNTRIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"At most {_MAX_COUNTRIES} countries may be analyzed per request (got {len(deduped)})",
        )
    return deduped


def _parse_weights_list(values: Optional[List[str]]) -> Optional[List[float]]:
    raw_items = _split_csv_list(values)
    if not raw_items:
        return None
    parsed: List[float] = []
    for item in raw_items:
        try:
            w = float(item)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid weight value: '{item}'",
            )
        if not math.isfinite(w) or w <= 0 or w > 1000:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Weight must be a finite number between 0 and 1000 kg (got {w})",
            )
        parsed.append(round(w, 3))
    deduped = sorted(set(parsed))
    if len(deduped) > _MAX_WEIGHTS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"At most {_MAX_WEIGHTS} weight tiers may be analyzed per request (got {len(deduped)})",
        )
    return deduped


def _validated_analysis_params(
    countries: Optional[List[str]],
    postal_code: Optional[str],
    weights_kg: Optional[List[str]],
    category: str,
    discount_percentage: float,
    partner_codes: Optional[List[str]],
):
    if not math.isfinite(discount_percentage) or discount_percentage < 0 or discount_percentage >= 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="discount_percentage must be finite and within [0, 100)",
        )
    clean_countries = _parse_countries_list(countries)
    clean_weights = _parse_weights_list(weights_kg)
    c_count = len(clean_countries) if clean_countries else 7
    w_count = len(clean_weights) if clean_weights else 6
    if c_count * w_count > _MAX_MATRIX_CELLS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Matrix size ({c_count} x {w_count} = {c_count * w_count}) exceeds limit of {_MAX_MATRIX_CELLS} combinations",
        )
    return {
        "countries": clean_countries,
        "postal_code": postal_code.strip() if postal_code and postal_code.strip() else None,
        "weights_kg": clean_weights,
        "category": category.upper(),
        "discount_percentage": discount_percentage,
        "partner_codes": _split_csv_list(partner_codes),
    }


@router.get("/vendor-profit-analysis", response_model=VendorProfitAnalysisOut)
def get_vendor_profit_analysis(
    countries: Optional[List[str]] = Query(default=None, description="Destination countries (comma-separated or repeated)"),
    postal_code: Optional[str] = Query(default=None, max_length=24),
    weights_kg: Optional[List[str]] = Query(default=None, description="Weight slabs in kg (comma-separated or repeated)"),
    category: str = Query(default="PARCEL", pattern="^(DOC|PARCEL|doc|parcel)$"),
    discount_percentage: float = Query(default=0.0, ge=0.0, lt=100.0),
    period_days: int = Query(default=30, ge=1, le=365),
    partner_codes: Optional[List[str]] = Query(default=None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user=Depends(require_role(*FINANCE_ROLES)),
):
    """Read-only 3rd-party vendor rate comparison, margin floor & realized P&L analysis."""
    params = _validated_analysis_params(
        countries, postal_code, weights_kg, category, discount_percentage, partner_codes,
    )
    return build_vendor_profit_analysis(
        db,
        tenant_id=tenant_id,
        period_days=period_days,
        **params,
    )


@router.get("/vendor-profit-analysis/export")
def export_vendor_profit_analysis(
    countries: Optional[List[str]] = Query(default=None),
    postal_code: Optional[str] = Query(default=None, max_length=24),
    weights_kg: Optional[List[str]] = Query(default=None),
    category: str = Query(default="PARCEL", pattern="^(DOC|PARCEL|doc|parcel)$"),
    discount_percentage: float = Query(default=0.0, ge=0.0, lt=100.0),
    period_days: int = Query(default=30, ge=1, le=365),
    partner_codes: Optional[List[str]] = Query(default=None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user=Depends(require_role(*FINANCE_ROLES)),
):
    """Export 3rd-party vendor rate & profit analysis as formula-safe CSV."""
    params = _validated_analysis_params(
        countries, postal_code, weights_kg, category, discount_percentage, partner_codes,
    )
    analysis = build_vendor_profit_analysis(
        db,
        tenant_id=tenant_id,
        period_days=period_days,
        **params,
    )
    csv_body = render_vendor_profit_csv(analysis)
    filename = f"uniex_vendor_profit_analysis_{analysis.filters_applied.period_end.isoformat()}.csv"
    return StreamingResponse(
        iter([csv_body]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/profit-decisions", response_model=ProfitDecisionOut)
def get_profit_routing_decisions(
    origin_country: Optional[str] = Query(default=None, max_length=100),
    origin_postal_code: Optional[str] = Query(default=None, max_length=24),
    destination_country: Optional[str] = Query(default=None, max_length=100),
    country: Optional[str] = Query(default=None, max_length=100),
    postal_code: Optional[str] = Query(default=None, max_length=24),
    weight_kg: float = Query(default=5.0, gt=0.0, le=1000.0),
    category: str = Query(default="PARCEL", pattern="^(DOC|PARCEL|doc|parcel)$"),
    discount_percentage: float = Query(default=0.0, ge=0.0, lt=100.0),
    period_days: int = Query(default=90, ge=1, le=365),
    partner_codes: Optional[List[str]] = Query(default=None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user=Depends(require_role(*FINANCE_ROLES)),
):
    """Predictive EV profit-maximization, transit-time P50/P90 & 7-lever decision engine."""
    dest_val = (destination_country or country or "").strip()
    orig_val = (origin_country or "").strip()
    if not orig_val:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="origin_country is required for Profit & Routing Decisions.",
        )
    if not dest_val:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="destination_country (or country) must not be blank.",
        )
    if not math.isfinite(weight_kg) or not math.isfinite(discount_percentage):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="weight_kg and discount_percentage must be finite numbers",
        )
    return profit_decision_agent.evaluate_routing_decision(
        db,
        tenant_id=tenant_id,
        origin_country=orig_val,
        origin_postal_code=origin_postal_code.strip() if origin_postal_code and origin_postal_code.strip() else None,
        country=dest_val,
        postal_code=postal_code.strip() if postal_code and postal_code.strip() else None,
        weight_kg=weight_kg,
        category=category.upper(),
        discount_percentage=discount_percentage,
        period_days=period_days,
        partner_codes=_split_csv_list(partner_codes),
    )
