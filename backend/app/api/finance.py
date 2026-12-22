import datetime
import math
from sqlalchemy.orm import Session
from sqlalchemy import func
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import Any, Dict, List, Optional

from app.core.deps import get_db, get_tenant_id, require_role
from app.models.shipment import Shipment
from app.models.cash import CashTransaction
from app.models.delivery_partner import DeliveryPartner
from app.models.finance_budget import FinanceBudget, FinanceBudgetAllocation
from app.models.user import User
from app.services import finance_overview_service, audit_service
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
FINANCE_VIEW_ROLES = ("superadmin", "admin", "finance", "hub_manager")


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


class FinanceAlertOut(BaseModel):
    severity: str
    category: str
    title: str
    detail: str
    target_route: str


class FinanceTimelineItemOut(BaseModel):
    timestamp: str
    type: str
    title: str
    description: str
    actor: str


class FinanceDashboardOut(BaseModel):
    total_revenue: float
    pending_receivables: float
    gross_margin_percentage: float
    carrier_cost_accrued: float
    recent_invoices: List[InvoiceWidgetOut]
    recent_payments: List[PaymentWidgetOut]
    alerts: List[PartnerAlertOut]
    total_revenue_received: float = 0.0
    total_payments_received: float = 0.0
    total_pending_receivables: float = 0.0
    total_overdue_payments: float = 0.0
    total_vendor_liabilities: float = 0.0
    total_paid_vendor_bills: float = 0.0
    outstanding_vendor_bills: float = 0.0
    total_approved_proforma_invoices: int = 0
    approved_proforma_value_inr: float = 0.0
    total_wallet_balances: float = 0.0
    allocated_budget: float = 0.0
    available_budget: float = 0.0
    accrued_staff_incentives: float = 0.0
    monthly_payment_collection_trend: List[Dict[str, Any]] = []
    paid_vs_unpaid_distribution: List[Dict[str, Any]] = []
    receivables_ageing: List[Dict[str, Any]] = []
    vendor_payment_trend: List[Dict[str, Any]] = []
    revenue_vs_expenses: List[Dict[str, Any]] = []
    outstanding_vendor_liabilities_by_vendor: List[Dict[str, Any]] = []
    budget_utilisation: List[Dict[str, Any]] = []
    financial_activity_timeline: List[FinanceTimelineItemOut] = []
    finance_alerts: List[FinanceAlertOut] = []


class BudgetCreateIn(BaseModel):
    category: str = "general"
    fiscal_period: str
    allocated_amount: float
    warning_threshold_pct: float = 80.0
    hub_id: Optional[int] = None
    notes: Optional[str] = None


@router.get("/dashboard", response_model=FinanceDashboardOut)
def get_finance_dashboard(
    from_date: Optional[str] = Query(None, description="Start date YYYY-MM-DD"),
    to_date: Optional[str] = Query(None, description="End date YYYY-MM-DD"),
    payment_status: Optional[str] = Query(None, description="paid | unpaid | partially_paid | pending | failed | overdue | all"),
    vendor_code: Optional[str] = Query(None, description="Carrier/vendor code filter"),
    customer_id: Optional[int] = Query(None, description="Customer ID filter"),
    category: Optional[str] = Query(None, description="Budget/expense category filter"),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user=Depends(require_role(*FINANCE_VIEW_ROLES)),
):
    """Aggregated stats, charts, alerts, and timeline for the Finance Overview dashboard."""
    data = finance_overview_service.build_finance_dashboard(
        db,
        tenant_id=tenant_id,
        from_date=from_date,
        to_date=to_date,
        payment_status=payment_status,
        vendor_code=vendor_code,
        customer_id=customer_id,
        category=category,
    )
    return FinanceDashboardOut(**data)


@router.get("/budgets")
def list_finance_budgets(
    fiscal_period: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*FINANCE_VIEW_ROLES)),
):
    """List tenant finance budgets and utilisation."""
    q = db.query(FinanceBudget).filter(FinanceBudget.tenant_id == tenant_id)
    if fiscal_period:
        q = q.filter(FinanceBudget.fiscal_period == fiscal_period)
    rows = q.order_by(FinanceBudget.fiscal_period.desc(), FinanceBudget.category.asc()).all()
    return [
        {
            "id": b.id,
            "category": b.category,
            "fiscal_period": b.fiscal_period,
            "allocated_amount": round(float(b.allocated_amount or 0.0), 2),
            "spent_amount": round(float(b.spent_amount or 0.0), 2),
            "committed_amount": round(float(b.committed_amount or 0.0), 2),
            "available_amount": round(max(0.0, float(b.allocated_amount or 0.0) - float(b.spent_amount or 0.0) - float(b.committed_amount or 0.0)), 2),
            "warning_threshold_pct": b.warning_threshold_pct,
            "status": b.status,
            "notes": b.notes,
        }
        for b in rows
    ]


@router.post("/budgets", status_code=201)
def upsert_finance_budget(
    req: BudgetCreateIn,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(require_role(*FINANCE_ROLES)),
):
    """Create or update a finance budget allocation (superadmin/admin/finance)."""
    if req.allocated_amount < 0:
        raise HTTPException(status_code=400, detail="Allocated budget amount cannot be negative.")
    existing = (
        db.query(FinanceBudget)
        .filter(
            FinanceBudget.tenant_id == tenant_id,
            FinanceBudget.hub_id == req.hub_id,
            FinanceBudget.category == req.category,
            FinanceBudget.fiscal_period == req.fiscal_period,
        )
        .first()
    )
    if existing:
        existing.allocated_amount = round(float(req.allocated_amount), 2)
        existing.warning_threshold_pct = req.warning_threshold_pct
        if req.notes is not None:
            existing.notes = req.notes
        budget = existing
    else:
        budget = FinanceBudget(
            tenant_id=tenant_id,
            hub_id=req.hub_id,
            category=req.category,
            fiscal_period=req.fiscal_period,
            allocated_amount=round(float(req.allocated_amount), 2),
            warning_threshold_pct=req.warning_threshold_pct,
            notes=req.notes,
            owner_user_id=current_user.id,
        )
        db.add(budget)
        db.flush()

    db.add(FinanceBudgetAllocation(
        tenant_id=tenant_id,
        budget_id=budget.id,
        action_type="allocate",
        amount=round(float(req.allocated_amount), 2),
        notes=req.notes or f"Budget set via Finance Console by {current_user.email}",
        actor_user_id=current_user.id,
    ))
    audit_service.record(
        db,
        action="finance.budget_updated",
        actor=current_user,
        entity_type="FinanceBudget",
        entity_id=budget.id,
        new_value={"category": budget.category, "fiscal_period": budget.fiscal_period, "allocated_amount": budget.allocated_amount},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(budget)
    return {
        "id": budget.id,
        "category": budget.category,
        "fiscal_period": budget.fiscal_period,
        "allocated_amount": budget.allocated_amount,
        "status": budget.status,
    }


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
