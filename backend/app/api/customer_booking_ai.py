"""FastAPI Router for the Unified Customer AI & Synchronized Booking Engine (/api/booking-assistant/*)."""
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.core.config import settings
from app.core import redis_state, tenant_rate_limit
from app.core.deps import (
    get_current_user,
    get_current_user_optional,
    get_db,
    get_tenant_id,
    resolve_tenant_from_request,
)
from app.core.tenant import require_public_tenant_feature, require_tenant_feature
from app.core.idempotency import get_cached_idempotency_response, save_idempotency_response
from app.customer_ai.fulfillment_sync import confirm_and_initiate_fulfillment
from app.customer_ai.orchestrator import (
    get_or_create_booking_session,
    get_owned_booking_session,
    handle_booking_message,
    patch_booking_session,
    serialize_booking_session,
)
from app.customer_ai.validation import get_authoritative_categories
from app.middleware import limiter
from app.models.customer_booking import Order
from app.models.user import User
from app.schemas.customer_booking_ai import (
    BookingMessageTurnOut,
    BookingSessionConfirmIn,
    BookingSessionCreateIn,
    BookingSessionMessageIn,
    BookingSessionPatchIn,
    CustomerBookingSessionOut,
    OrderSummaryOut,
)

router = APIRouter(prefix="/booking-assistant", tags=["Customer AI Booking Assistant"])


def _resolve_tenant(request: Request, db: Session, user: Optional[User]) -> int:
    tid = None
    if user is not None and getattr(user, "tenant_id", None) is not None:
        tid = user.tenant_id
    if tid is None:
        tid = resolve_tenant_from_request(request, db)
    if tid is None and not settings.is_production:
        tid = settings.DEFAULT_TENANT_ID
    if tid is None:
        raise HTTPException(status_code=400, detail="Unable to resolve tenant context.")
    return int(tid)


@router.get("/countries")
def list_booking_countries():
    from app.core.country_registry import list_countries_public
    return {"countries": list_countries_public()}


@router.get("/categories")
def list_booking_categories(
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    if current_user is None and request.headers.get("authorization"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    tid = _resolve_tenant(request, db, current_user)
    return {"categories": get_authoritative_categories(db, tid)}


def _enforce_booking_guards(request: Request, tenant_id: int, user: Optional[User]) -> None:
    """Enforce per-tenant API rate limiting for verified users."""
    tenant_rate_limit.enforce(request, tenant_id, user.role if user else None)


def _enforce_anonymous_draft_cap(request: Request, tenant_id: int, user: Optional[User], force_new: bool) -> None:
    """Bound anonymous draft session creation per IP + tenant to prevent unauthenticated DB/quota abuse."""
    if user is not None or not force_new or not getattr(settings, "RATE_LIMITS_ENABLED", True):
        return
    ip = request.client.host if request.client else "unknown"
    key = f"booking_assistant:anon_drafts:{tenant_id}:{ip}"
    count = int(redis_state.incr_float(key, 1.0, ttl_seconds=3600))
    max_anon = int(getattr(settings, "BOOKING_ANON_DRAFT_MAX_PER_HOUR", 25))
    if count > max_anon:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many guest draft booking sessions created. Please sign in or retry shortly.",
        )


@router.post(
    "/session",
    response_model=CustomerBookingSessionOut,
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)
@limiter.limit(settings.API_RATE_LIMIT)
def create_or_resume_session(
    request: Request,
    req: BookingSessionCreateIn = BookingSessionCreateIn(),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    if current_user is None and request.headers.get("authorization"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    tid = _resolve_tenant(request, db, current_user)
    _enforce_booking_guards(request, tid, current_user)
    _enforce_anonymous_draft_cap(request, tid, current_user, req.force_new)
    cbs = get_or_create_booking_session(
        db,
        tenant_id=tid,
        user=current_user,
        session_id=req.session_id,
        conversation_session_id=req.conversation_session_id,
        force_new=req.force_new,
    )
    return serialize_booking_session(db, cbs)


@router.get(
    "/session/{session_id}",
    response_model=CustomerBookingSessionOut,
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)
def get_booking_session(
    session_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    if current_user is None and request.headers.get("authorization"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    tid = _resolve_tenant(request, db, current_user)
    _enforce_booking_guards(request, tid, current_user)
    cbs = get_owned_booking_session(db, session_id=session_id, tenant_id=tid, user=current_user)
    return serialize_booking_session(db, cbs)


@router.patch(
    "/session/{session_id}",
    response_model=CustomerBookingSessionOut,
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)
@limiter.limit(settings.API_RATE_LIMIT)
def update_booking_session(
    session_id: str,
    request: Request,
    req: BookingSessionPatchIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    if current_user is None and request.headers.get("authorization"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    tid = _resolve_tenant(request, db, current_user)
    _enforce_booking_guards(request, tid, current_user)
    cbs = get_owned_booking_session(db, session_id=session_id, tenant_id=tid, user=current_user)
    return patch_booking_session(db, session=cbs, patch=req, user=current_user)


@router.post(
    "/session/{session_id}/message",
    response_model=BookingMessageTurnOut,
    dependencies=[Depends(require_public_tenant_feature("ai_customer_concierge"))],
)
@limiter.limit(settings.API_RATE_LIMIT)
async def send_booking_message(
    session_id: str,
    request: Request,
    req: BookingSessionMessageIn,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    if current_user is None and request.headers.get("authorization"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")
    tid = _resolve_tenant(request, db, current_user)
    _enforce_booking_guards(request, tid, current_user)
    budget_ok = AICircuitBreaker.check_budget_available(tenant_id=tid)
    cbs = get_owned_booking_session(db, session_id=session_id, tenant_id=tid, user=current_user)
    if req.conversation_session_id and not cbs.conversation_session_id:
        cbs.conversation_session_id = req.conversation_session_id
        db.commit()
    return await handle_booking_message(
        db,
        session=cbs,
        message=req.message,
        user=current_user,
        idempotency_key=req.idempotency_key,
        ip_address=request.client.host if request.client else None,
        allow_llm=budget_ok,
    )


@router.post(
    "/session/{session_id}/confirm",
    dependencies=[Depends(require_tenant_feature("ai_customer_concierge"))],
)
@limiter.limit(settings.API_RATE_LIMIT)
def confirm_booking_session(
    session_id: str,
    request: Request,
    req: BookingSessionConfirmIn = BookingSessionConfirmIn(),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
    idempotency_key: Optional[str] = Header(None, alias="Idempotency-Key"),
):
    _enforce_booking_guards(request, tenant_id, current_user)
    if not req.confirm:
        raise HTTPException(status_code=400, detail="Explicit confirmation (confirm=true) is required.")

    eff_key = idempotency_key or req.idempotency_key
    endpoint = f"POST /booking-assistant/session/{session_id}/confirm"
    body_bytes = req.model_dump_json().encode("utf-8")
    if eff_key:
        cached = get_cached_idempotency_response(db, current_user.id, endpoint, eff_key, body_bytes)
        if cached:
            _, data = cached
            return data

    cbs = get_owned_booking_session(db, session_id=session_id, tenant_id=tenant_id, user=current_user)
    res = confirm_and_initiate_fulfillment(
        db,
        cbs,
        user=current_user,
        payment_mode=req.payment_mode,
        use_wallet=req.use_wallet,
        coupon_code=req.coupon_code,
        idempotency_key=eff_key,
    )
    sess_out = serialize_booking_session(db, cbs)
    ship = res["shipment"]
    payload: Dict[str, Any] = {
        "reused": bool(res.get("reused")),
        "session": sess_out.model_dump(mode="json"),
        "shipment_id": ship.id,
        "booking_number": ship.booking_number,
        "awb_number": ship.awb_number,
        "payment_status": ship.payment_status,
        "payment_checkout": res.get("payment_checkout"),
    }
    if eff_key:
        save_idempotency_response(db, current_user.id, endpoint, eff_key, body_bytes, 200, payload)
    return payload


@router.get(
    "/orders",
    response_model=List[OrderSummaryOut],
    dependencies=[Depends(require_tenant_feature("ai_customer_concierge"))],
)
def list_customer_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    rows = (
        db.query(Order)
        .filter(Order.tenant_id == tenant_id, Order.customer_id == current_user.id)
        .order_by(Order.created_at.desc())
        .limit(30)
        .all()
    )
    return [
        OrderSummaryOut(
            order_id=o.id,
            order_number=o.order_number,
            status=o.status,
            booking_number=o.booking_number,
            awb_number=o.awb_number,
            courier_name=o.courier_name,
            service_name=o.service_name,
            final_amount=o.final_amount,
            currency=o.currency,
            payment_mode=o.payment_mode,
            payment_reference=o.payment_reference,
            razorpay_order_id=o.razorpay_order_id,
            shipment_id=o.shipment_id,
        )
        for o in rows
    ]
