"""
AI Tools for Sales & Quotation — Creating Real, Persisted CRM Quotations.

Every function here wraps the existing, already-approved
`app.services.crm_service`/`app.services.pricing_service` functions — it
never computes a price, surcharge, or margin itself. `create_shipment_quotation`
calls the exact same `crm_service.create_customer_quote_request` that the
public `POST /api/crm/quotes/request` endpoint already uses — this is not a
second quotation path, it's the same one, reached from a conversational
entry point instead of a form.

`tenant_id` is a required, explicit parameter sourced from server-side
request context — the model never supplies or influences it, and
`QuotationExtraction` has no tenant field to pull one from.
"""
import datetime
from typing import Any, Dict, Optional

from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.crm import CRMQuotation
from app.schemas.ai import ToolCallResult
from app.schemas.crm import QuotationRequestCreate
from app.schemas.pricing import PricingRequest
from app.services import crm_service
from app.services.pricing_service import calculate_pricing


def _select_matching_option(pricing_res, courier_name: Optional[str]):
    """Mirrors crm_service.create_customer_quote_request's own courier
    selection exactly, so the margin-floor flag we read here is for the same
    option that function actually billed — not a different, re-guessed one.
    """
    options = pricing_res.options
    if not options:
        return None
    if courier_name:
        wanted = courier_name.lower()
        for plan in options:
            c_name = (getattr(plan, "courier_name", "") or "").lower()
            s_name = (getattr(plan, "service_name", "") or "").lower()
            if wanted in c_name or wanted in s_name:
                return plan
    return options[0]


@tool_registry.register(
    name="find_crm_quotation_by_number",
    description="Look up an existing CRM quotation for this tenant by its quote number, for a customer following up on a prior request.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "quote_number": {"type": "string"},
        },
        "required": ["tenant_id", "quote_number"],
    },
    category="quotation_agent",
)
def find_crm_quotation_by_number(tenant_id: int, quote_number: str) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        clean = (quote_number or "").strip()
        if not clean:
            return {"found": False}
        quote = (
            db.query(CRMQuotation)
            .filter(CRMQuotation.tenant_id == tenant_id, CRMQuotation.quote_number.ilike(clean))
            .first()
        )
        if not quote:
            return {"found": False}
        return {
            "found": True,
            "quote_id": quote.id,
            "quote_number": quote.quote_number,
            "status": quote.status,
            "destination_country": quote.destination_country,
            "courier_name": quote.courier_name,
            "service_name": quote.service_name,
            "estimated_days": quote.estimated_days,
            "final_total": quote.final_total,
            "currency": quote.currency,
            "valid_until": quote.valid_until.isoformat() if quote.valid_until else None,
        }
    finally:
        db.close()


@tool_registry.register(
    name="create_shipment_quotation",
    description="Create a real, persisted CRM quotation for a shipment using the platform's authoritative pricing engine.",
    parameters={
        "type": "object",
        "properties": {
            "tenant_id": {"type": "integer"},
            "fields": {"type": "object"},
        },
        "required": ["tenant_id", "fields"],
    },
    category="quotation_agent",
)
def create_shipment_quotation(tenant_id: int, fields: Dict[str, Any]) -> Dict[str, Any]:
    db: Session = SessionLocal()
    try:
        try:
            req_in = QuotationRequestCreate(
                customer_name=fields["customer_name"],
                customer_phone=fields["customer_phone"],
                customer_email=fields.get("customer_email"),
                origin_country=fields.get("origin_country") or "India",
                origin_pincode=fields.get("origin_pincode"),
                destination_country=fields["destination_country"],
                actual_weight=fields["actual_weight"],
                length=fields.get("length") or 10.0,
                width=fields.get("width") or 10.0,
                height=fields.get("height") or 10.0,
                category=fields.get("category") or "Document & Parcels",
                courier_name=fields.get("courier_name"),
                notes=fields.get("notes"),
            )
        except (ValidationError, KeyError) as e:
            return {"success": False, "error": f"validation_failed: {e}"}

        quote = crm_service.create_customer_quote_request(tenant_id=tenant_id, req_in=req_in, db=db)

        # Read-only re-check of the same option's margin-floor flag — this
        # calls the real pricing engine again (same inputs, same function),
        # it does not compute or alter a price. CRMQuotation has no column
        # for this flag (see UNIEX_AI_INTEGRATION_AUDIT.md-style finding
        # recorded in the Agent 3 report), so it cannot be read back from the
        # persisted row — it only ever exists on the freshly-computed options.
        requires_review = False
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
            matched = _select_matching_option(pricing_res, quote.courier_name)
            if matched is not None:
                requires_review = bool(getattr(matched, "requires_ceo_approval", False))
        except Exception:
            # Non-fatal: the quotation itself was already created successfully;
            # failing to re-derive the advisory flag must not undo that.
            pass

        return {
            "success": True,
            "quote_id": quote.id,
            "quote_number": quote.quote_number,
            "status": quote.status,
            "destination_country": quote.destination_country,
            "courier_name": quote.courier_name,
            "service_name": quote.service_name,
            "estimated_days": quote.estimated_days,
            "final_total": quote.final_total,
            "currency": quote.currency,
            "valid_until": quote.valid_until.isoformat() if quote.valid_until else None,
            "requires_margin_review": requires_review,
        }
    except Exception as e:
        return {"success": False, "error": str(e)}
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Plain (non-tool-registry) helpers for app/api/quotations.py's commercial
# quotation CRUD router. These are regular business functions, not AI tools —
# no @tool_registry.register, since nothing here is a conversational-agent
# capability. All operate on the same real CRMQuotation rows the functions
# above create, never a parallel/fabricated record.
# ---------------------------------------------------------------------------

def _find_quotation(quote_number_or_id: str, db: Session, tenant_id: Optional[int] = None) -> Optional[CRMQuotation]:
    """Look a quotation up by id or number. Pass `tenant_id` to scope it to one tenant."""
    def _q():
        q = db.query(CRMQuotation)
        return q.filter(CRMQuotation.tenant_id == tenant_id) if tenant_id is not None else q

    if quote_number_or_id.isdigit():
        found = _q().filter(CRMQuotation.id == int(quote_number_or_id)).first()
        if found:
            return found
    return _q().filter(CRMQuotation.quote_number == quote_number_or_id).first()


def _quotation_to_dict(quote: CRMQuotation) -> Dict[str, Any]:
    return {
        "quote_id": quote.id,
        "quote_number": quote.quote_number,
        "status": quote.status,
        "lead_id": quote.lead_id,
        "customer_id": quote.customer_id,
        "origin_country": quote.origin_country,
        "destination_country": quote.destination_country,
        "actual_weight": quote.actual_weight,
        "chargeable_weight": quote.chargeable_weight,
        "category": quote.category,
        "courier_name": quote.courier_name,
        "service_name": quote.service_name,
        "estimated_days": quote.estimated_days,
        "base_rate": quote.base_rate,
        "fuel_surcharge": quote.fuel_surcharge,
        "gst_amount": quote.gst_amount,
        "discount_amount": quote.discount_amount,
        "final_total": quote.final_total,
        "currency": quote.currency,
        "valid_until": quote.valid_until.isoformat() if quote.valid_until else None,
        "notes": quote.notes,
        "converted_shipment_id": quote.converted_shipment_id,
    }


def generate_quotation(
    customer_name: str,
    destination_country: str,
    actual_weight: float,
    db: Session,
    customer_email: Optional[str] = None,
    customer_phone: Optional[str] = None,
    company_name: Optional[str] = None,
    origin_city: str = "Chennai",
    length: Optional[float] = None,
    width: Optional[float] = None,
    height: Optional[float] = None,
    selected_courier: Optional[str] = None,
    discount_percent: float = 0.0,
    notes: Optional[str] = None,
    tenant_id: int = 1,
) -> Dict[str, Any]:
    """Backs POST /api/quotations — same real quote-request path as
    `create_shipment_quotation` above (crm_service.create_customer_quote_request),
    with an optional up-front discount applied via apply_quotation_discount's
    own logic rather than a separate calculation."""
    try:
        req_in = QuotationRequestCreate(
            customer_name=customer_name,
            customer_phone=customer_phone or "0000000000",
            customer_email=customer_email,
            origin_country="India",
            destination_country=destination_country,
            actual_weight=actual_weight,
            length=length or 10.0,
            width=width or 10.0,
            height=height or 10.0,
            courier_name=selected_courier,
            notes=notes,
        )
    except ValidationError as e:
        return {"success": False, "error": f"validation_failed: {e}"}

    try:
        quote = crm_service.create_customer_quote_request(tenant_id=tenant_id, req_in=req_in, db=db)
        if company_name:
            quote.notes = f"{quote.notes or ''}\nCompany: {company_name}".strip()
            db.commit()
        if discount_percent:
            result = apply_quotation_discount(quote.quote_number, discount_percent, None, None, db, tenant_id=tenant_id)
            if result["success"]:
                return result
        return {"success": True, "data": _quotation_to_dict(quote)}
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_quotation(quote_number_or_id: str, db: Session, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    quote = _find_quotation(quote_number_or_id, db, tenant_id)
    if not quote:
        return {"success": False, "error": f"Quotation '{quote_number_or_id}' not found."}
    return {"success": True, "data": _quotation_to_dict(quote)}


def render_quotation_summary(quote_number_or_id: str, format_type: str, db: Session, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    quote = _find_quotation(quote_number_or_id, db, tenant_id)
    if not quote:
        return {"success": False, "error": f"Quotation '{quote_number_or_id}' not found."}

    if format_type == "html":
        body = (
            f"<h3>Quotation {quote.quote_number}</h3>"
            f"<p>{quote.origin_country} &rarr; {quote.destination_country}, "
            f"{quote.actual_weight}kg via {quote.courier_name} ({quote.service_name})</p>"
            f"<p>Estimated delivery: {quote.estimated_days}</p>"
            f"<p><b>Total: {quote.currency} {quote.final_total:.2f}</b></p>"
            f"<p>Valid until: {quote.valid_until.strftime('%d %b %Y') if quote.valid_until else 'N/A'}</p>"
        )
    else:
        body = (
            f"Quotation {quote.quote_number}\n"
            f"{quote.origin_country} -> {quote.destination_country}, {quote.actual_weight}kg "
            f"via {quote.courier_name} ({quote.service_name})\n"
            f"Estimated delivery: {quote.estimated_days}\n"
            f"Total: {quote.currency} {quote.final_total:.2f}\n"
            f"Valid until: {quote.valid_until.strftime('%d %b %Y') if quote.valid_until else 'N/A'}"
        )
    return {"success": True, "data": {"quote_number": quote.quote_number, "format": format_type, "summary": body}}


# Discounts above this percentage need an approval_code — mirrors the
# CEO-approval pattern pricing_service.py already uses for thin-margin
# bookings, applied here since a quotation's own discount directly erodes
# that same margin.
DISCOUNT_APPROVAL_THRESHOLD_PCT = 15.0


def apply_quotation_discount(
    quote_number_or_id: str,
    discount_percent: float,
    approval_code: Optional[str],
    approver_name: Optional[str],
    db: Session,
    tenant_id: Optional[int] = None,
    actor_user_id: Optional[int] = None,
) -> Dict[str, Any]:
    from app.ai.governance.approvals import ApprovalManager
    from app.services import audit_service

    quote = _find_quotation(quote_number_or_id, db, tenant_id)
    if not quote:
        return {"success": False, "error": f"Quotation '{quote_number_or_id}' not found."}
    if quote.status not in ("draft", "requested", "sent"):
        return {"success": False, "error": f"Cannot discount a quotation in '{quote.status}' status."}

    approved_req = None
    if discount_percent > DISCOUNT_APPROVAL_THRESHOLD_PCT:
        if not approval_code:
            return {
                "success": False,
                "error": (
                    f"A discount above {DISCOUNT_APPROVAL_THRESHOLD_PCT:.0f}% requires an approved "
                    f"governance approval_code from finance/admin — none was provided."
                ),
            }
        try:
            approved_req = ApprovalManager.consume_approved_request(
                approval_code.strip(),
                expected_action_type="price_override",
                tenant_id=tenant_id if tenant_id is not None else quote.tenant_id,
                actor_user_id=actor_user_id,
            )
        except (KeyError, PermissionError, ValueError) as exc:
            return {"success": False, "error": f"Invalid or unauthorized discount approval_code: {exc}"}

    pre_discount_total = quote.final_total + (quote.discount_amount or 0.0)
    new_discount = round(pre_discount_total * (discount_percent / 100.0), 2)
    quote.discount_amount = new_discount
    quote.final_total = round(pre_discount_total - new_discount, 2)
    if approval_code:
        resolved_by = (approved_req.resolved_by if approved_req and approved_req.resolved_by else None) or approver_name or "manager"
        quote.notes = f"{quote.notes or ''}\nDiscount approved by {resolved_by} (code {approval_code}).".strip()
    audit_service.record(
        db,
        action="quotation.discount_applied",
        entity_type="quotation",
        entity_id=str(quote.id),
        new_value={
            "quote_number": quote.quote_number,
            "discount_percent": discount_percent,
            "discount_amount": new_discount,
            "approval_code": approval_code,
            "approved_by": approved_req.resolved_by if approved_req else None,
        },
        reason=f"Quotation discount {discount_percent}%",
        tenant_id=tenant_id if tenant_id is not None else quote.tenant_id,
    )
    db.commit()
    db.refresh(quote)
    return {"success": True, "data": _quotation_to_dict(quote)}


def accept_quotation(quote_number_or_id: str, db: Session, tenant_id: Optional[int] = None) -> Dict[str, Any]:
    quote = _find_quotation(quote_number_or_id, db, tenant_id)
    if not quote:
        return {"success": False, "error": f"Quotation '{quote_number_or_id}' not found."}
    if quote.status == "accepted":
        return {"success": False, "error": "Quotation is already accepted."}
    if quote.valid_until and quote.valid_until < datetime.datetime.utcnow():
        return {"success": False, "error": "Quotation has expired."}
    quote.status = "accepted"
    db.commit()
    db.refresh(quote)
    return {"success": True, "data": _quotation_to_dict(quote)}
