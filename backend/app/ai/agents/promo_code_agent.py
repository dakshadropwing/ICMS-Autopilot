"""Dedicated AI Promo Code Generation Agent embedded inside Promo Coupons (/coupons).

Converts natural-language campaign instructions into validated promo code proposals
with unique generated codes, business timezone window calculation, conflict checks,
and explicit two-phase confirmation tokens — never inventing budgets or silently
activating unapproved high-discount campaigns.
"""
import datetime
import json
import re
import uuid
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.models.coupon import Coupon
from app.models.idempotency import IdempotencyRecord
from app.models.user import User
from app.services import coupon_management_service
from app.services.coupon_management_service import CouponMgmtError
from app.services.coupon_service import APPROVAL_THRESHOLD_PCT, COUPON_APPROVER_ROLES

BUSINESS_TIMEZONE = "Asia/Kolkata"


def _draft_key(tenant_id: int, user_id: int, session_id: str) -> str:
    return f"promo_agent_draft:{tenant_id}:{user_id}:{session_id}"


def _load_draft(db: Session, tenant_id: int, user_id: int, session_id: str) -> Optional[Dict[str, Any]]:
    rec = (
        db.query(IdempotencyRecord)
        .filter(IdempotencyRecord.key == _draft_key(tenant_id, user_id, session_id), IdempotencyRecord.response_status == 0)
        .first()
    )
    if not rec or not rec.response_body:
        return None
    try:
        return json.loads(rec.response_body)
    except Exception:
        return None


def _save_draft(db: Session, tenant_id: int, user_id: int, session_id: str, draft: Optional[Dict[str, Any]]) -> None:
    key = _draft_key(tenant_id, user_id, session_id)
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first()
    if draft is None:
        if rec:
            rec.response_status = 200
            db.commit()
        return
    body = json.dumps(draft, default=str)
    if rec:
        rec.response_body = body
        rec.response_status = 0
    else:
        db.add(
            IdempotencyRecord(
                key=key,
                user_id=user_id,
                endpoint="promo_agent_draft",
                request_hash="draft",
                response_status=0,
                response_body=body,
            )
        )
    db.commit()


def _parse_nl_campaign(text: str) -> Dict[str, Any]:
    low = (text or "").lower()
    pct_match = re.search(r"\b(\d+(?:\.\d+)?)\s*(?:%|percent\b|percentage\b)", low)
    fixed_match = re.search(r"(?:rs\.?|inr|₹|\$)\s*(\d+(?:\.\d+)?)", low)
    days_match = re.search(r"(?:(?:for\s+)?(?:the\s+)?next|for|within)\s+(\d+)\s*days?\b", low)
    uses_match = re.search(r"(?:max(?:imum)?\s+(?:of\s+)?|cap\s+(?:of\s+)?|limit\s+(?:of\s+)?)(\d+)\s*(?:redemptions?|uses?)?\b", low)
    min_order_match = re.search(r"(?:min(?:imum)?\s+(?:order|transaction|spend)\s*(?:of\s+)?(?:rs\.?|inr|₹)?\s*)(\d+(?:\.\d+)?)", low)
    cap_match = re.search(r"(?:cap(?:ped)?\s+at|max(?:imum)?\s+discount\s*(?:of\s+)?)(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)", low)
    code_match = re.search(r"\bcode\s*(?:is|named|as|:)?\s*([A-Z0-9][A-Z0-9_-]{2,25})\b", text or "")

    discount_type: Optional[str] = None
    discount_value: Optional[float] = None
    if pct_match:
        discount_type = "percentage"
        discount_value = float(pct_match.group(1))
    elif fixed_match:
        discount_type = "fixed"
        discount_value = float(fixed_match.group(1))

    cust_elig = "all"
    if "new customer" in low or "first order" in low:
        cust_elig = "new_customer"
    elif "existing customer" in low or "returning customer" in low:
        cust_elig = "existing_customer"

    service = "all"
    for srv in ("domestic", "international", "express", "standard", "freight"):
        if srv in low:
            service = srv
            break

    return {
        "code": code_match.group(1).upper() if code_match else None,
        "discount_type": discount_type,
        "discount_value": discount_value,
        "valid_days": int(days_match.group(1)) if days_match else None,
        "max_uses": int(uses_match.group(1)) if uses_match else None,
        "min_order_amount": float(min_order_match.group(1)) if min_order_match else 0.0,
        "max_discount_amount": float(cap_match.group(1)) if cap_match else None,
        "customer_eligibility_type": cust_elig,
        "applicable_service": service,
        "conflict_both_customer_types": ("new customer" in low and "existing customer" in low),
    }


def _suggest_campaign_name(parsed: Dict[str, Any]) -> str:
    parts: List[str] = []
    if parsed.get("customer_eligibility_type") == "new_customer":
        parts.append("New Customer")
    elif parsed.get("customer_eligibility_type") == "existing_customer":
        parts.append("Existing Customer")
    if parsed.get("applicable_service") and parsed["applicable_service"] != "all":
        parts.append(parsed["applicable_service"].title())
    if parsed.get("discount_type") == "percentage" and parsed.get("discount_value"):
        parts.append(f"{parsed['discount_value']:g}% Off")
    elif parsed.get("discount_type") == "fixed" and parsed.get("discount_value"):
        parts.append(f"INR {parsed['discount_value']:g} Off")
    parts.append("Campaign")
    return " ".join(parts)


def process_promo_agent_message(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    message: str,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    coupon_management_service._assert_coupon_role(actor, tenant_id)
    sid = (session_id or "").strip() or f"promo-{uuid.uuid4().hex[:12]}"
    text = (message or "").strip()
    low = text.lower()

    # 1. Lookup / Explain existing coupon eligibility
    m_code = re.search(r"\b([A-Z0-9]{3,20}(?:-[A-Z0-9]{2,12})?)\b", text)
    if any(k in low for k in ("explain", "detail", "eligibility", "restriction")) and m_code:
        cand = m_code.group(1).upper()
        found = db.query(Coupon).filter(Coupon.tenant_id == tenant_id, Coupon.code == cand).first()
        if found:
            user_map, red_totals = coupon_management_service._load_coupon_maps(db, tenant_id, [found])
            item = coupon_management_service._serialize_coupon(found, user_map=user_map, redemption_totals=red_totals)
            return {
                "intent": "explain_coupon",
                "reply": (
                    f"{item['code']} ({item['campaign_name']}): {item['discount_type']} {item['discount_value']} | "
                    f"Status: {item['status']} | Eligibility: {item['customer_eligibility_type']} | "
                    f"Service: {item['applicable_service']} | Usage: {item['usage_count']}/{item['max_uses'] or 'unlimited'} | "
                    f"Min order: {item['min_order_amount']} | Valid until: {(item['valid_until'] or '')[:10]}"
                ),
                "requires_confirmation": False,
                "data": item,
                "session_id": sid,
            }

    # 2. Analytics / Expiring / Exhausted queries
    if any(k in low for k in ("analytic", "performance", "top", "most used", "summary", "overview")):
        ov = coupon_management_service.get_coupon_overview(db, tenant_id=tenant_id, actor=actor)
        an = coupon_management_service.get_coupon_analytics(db, tenant_id=tenant_id, actor=actor)
        top_names = ", ".join(f"{t['code']} ({t['usage_count']} uses)" for t in an["most_used"][:4])
        return {
            "intent": "coupon_analytics_summary",
            "reply": (
                f"Promo Summary: {ov['total_promo_codes']} codes ({ov['active_promo_codes']} active, "
                f"{ov['scheduled_promo_codes']} scheduled, {ov['expired_promo_codes']} expired, "
                f"{ov['exhausted_promo_codes']} exhausted). Total redemptions: {ov['total_redemptions']} "
                f"(Total discount redeemed: ₹{ov['total_discount_redeemed']:,.2f})."
                + (f" Top codes: {top_names}." if top_names else "")
            ),
            "requires_confirmation": False,
            "data": {"overview": ov, "analytics": an},
            "session_id": sid,
        }

    # 3. Create / Suggest promo campaign flow
    existing_draft = _load_draft(db, tenant_id, actor.id, sid)
    parsed = _parse_nl_campaign(text)
    if existing_draft:
        for k, v in parsed.items():
            if v is not None and (existing_draft.get(k) is None or k in ("code", "discount_type", "discount_value", "valid_days", "max_uses")):
                existing_draft[k] = v
        parsed = existing_draft

    if parsed.get("conflict_both_customer_types"):
        return {
            "intent": "conflict_detected",
            "reply": "Conflicting eligibility rule detected: a campaign cannot target both 'new customers' and 'existing customers' simultaneously.",
            "requires_confirmation": False,
            "data": {"conflict": "customer_eligibility_type"},
            "session_id": sid,
        }

    missing: List[str] = []
    if not parsed.get("discount_type") or not parsed.get("discount_value"):
        missing.append("discount_type and discount_value (e.g., 10% or ₹200)")
    if not parsed.get("valid_days"):
        missing.append("validity duration (e.g., valid for next 30 days)")

    if missing:
        _save_draft(db, tenant_id, actor.id, sid, parsed)
        return {
            "intent": "collect_campaign_details",
            "reply": f"Please specify: {', '.join(missing)} so I can validate constraints and generate a campaign preview.",
            "requires_confirmation": False,
            "data": {"draft": parsed, "missing_fields": missing},
            "session_id": sid,
        }

    prefix = (
        ("NEW" if parsed.get("customer_eligibility_type") == "new_customer" else "")
        + (parsed.get("applicable_service", "PROMO")[:3].upper() if parsed.get("applicable_service") != "all" else "PROMO")
        + (str(int(parsed["discount_value"])) if parsed.get("discount_value") else "")
    )
    suggested_code = parsed.get("code") or coupon_management_service.generate_unique_coupon_code(db, tenant_id, prefix=prefix)
    tz_now = datetime.datetime.now(ZoneInfo(BUSINESS_TIMEZONE))
    utc_from = tz_now.astimezone(ZoneInfo("UTC")).replace(tzinfo=None)
    valid_days = int(parsed["valid_days"])
    utc_until = utc_from + datetime.timedelta(days=valid_days)

    is_approver = (actor.role or "").lower() in COUPON_APPROVER_ROLES
    high_pct = parsed["discount_type"] == "percentage" and parsed["discount_value"] > APPROVAL_THRESHOLD_PCT
    preview_status = (
        "pending_approval" if (high_pct and not is_approver)
        else "active"
    )

    campaign_payload = {
        "code": suggested_code,
        "campaign_name": _suggest_campaign_name(parsed),
        "description": text[:280],
        "discount_type": parsed["discount_type"],
        "discount_value": parsed["discount_value"],
        "max_discount_amount": parsed.get("max_discount_amount"),
        "min_order_amount": parsed.get("min_order_amount", 0.0),
        "customer_eligibility_type": parsed.get("customer_eligibility_type", "all"),
        "applicable_service": parsed.get("applicable_service", "all"),
        "applicable_shipment_type": "all",
        "valid_from": utc_from.isoformat(),
        "valid_until": utc_until.isoformat(),
        "valid_days": valid_days,
        "max_uses": parsed.get("max_uses"),
        "campaign_budget": None,  # Never invented by agent
        "currency": "INR",
        "is_active": preview_status == "active",
        "save_as_draft": False,
    }

    try:
        coupon_management_service._validate_campaign_rules(
            discount_type=campaign_payload["discount_type"],
            discount_value=campaign_payload["discount_value"],
            min_order_amount=campaign_payload["min_order_amount"],
            max_discount_amount=campaign_payload["max_discount_amount"],
            max_uses=campaign_payload["max_uses"],
            max_uses_per_user=None,
            campaign_budget=None,
            valid_from=utc_from,
            valid_until=utc_until,
        )
    except CouponMgmtError as exc:
        return {
            "intent": "validation_error",
            "reply": f"Configuration conflict: {exc.detail}",
            "requires_confirmation": False,
            "data": {},
            "session_id": sid,
        }

    conf = issue_ops_confirmation(
        db,
        tenant_id=tenant_id,
        user_id=actor.id,
        session_id=sid,
        operation="promo_create",
        normalized_params=campaign_payload,
        execution_payload=campaign_payload,
        confirmation_record={
            "summary": f"Create {campaign_payload['code']} ({campaign_payload['campaign_name']})",
            "timezone": BUSINESS_TIMEZONE,
        },
    )
    _save_draft(db, tenant_id, actor.id, sid, None)

    return {
        "intent": "promo_create_preview",
        "reply": (
            f"Prepared promo campaign '{campaign_payload['campaign_name']}' with unique code {suggested_code} "
            f"({campaign_payload['discount_type']} {campaign_payload['discount_value']}, valid {valid_days}d until {utc_until.date().isoformat()} UTC [{BUSINESS_TIMEZONE}], "
            f"max redemptions: {campaign_payload['max_uses'] or 'unlimited'}, budget: unset). Confirm to save."
        ),
        "requires_confirmation": True,
        "confirmation_token": conf["confirmation_token"],
        "expires_at": conf["expires_at"],
        "preview": {
            "operation": "promo_create",
            "title": "Confirm Promo Code Campaign Creation",
            "timezone": BUSINESS_TIMEZONE,
            "projected_status": preview_status,
            "payload": campaign_payload,
        },
        "data": campaign_payload,
        "session_id": sid,
    }


def confirm_promo_agent_action(
    db: Session, *, tenant_id: int, actor: User, confirmation_token: str
) -> Dict[str, Any]:
    coupon_management_service._assert_coupon_role(actor, tenant_id)
    try:
        _, ctx = validate_and_consume_ops_confirmation(
            db,
            raw_token=confirmation_token,
            tenant_id=tenant_id,
            user_id=actor.id,
            expected_operation="promo_create",
        )
    except OpsConfirmationError as exc:
        raise CouponMgmtError(exc.status_code, exc.detail)

    payload = dict(ctx["execution_payload"] or {})
    if isinstance(payload.get("valid_from"), str):
        payload["valid_from"] = datetime.datetime.fromisoformat(payload["valid_from"])
    if isinstance(payload.get("valid_until"), str):
        payload["valid_until"] = datetime.datetime.fromisoformat(payload["valid_until"])

    created = coupon_management_service.create_promo_campaign(
        db, tenant_id=tenant_id, actor=actor, payload=payload
    )
    return {
        "executed": True,
        "operation": "promo_create",
        "message": f"Promo campaign '{created['campaign_name']}' ({created['code']}) saved cleanly.",
        "result": {"coupon": created},
    }
