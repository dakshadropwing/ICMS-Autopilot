"""
Ops Assistant orchestrator — dispatch half of the admin console's single
staff-facing entry point for the eight simple, standalone staff tools
(Pricing, Pickup, Payment, Accounts, Vendor Performance, QA & Exception,
Marketing, Retention). Mirrors orchestrator.py's shape exactly (classify,
check access, dispatch to the existing, untouched `handle_*_request`
function) with one real difference: **per-intent role enforcement**.

Each of these eight already hard-gates its own dedicated route to its own
staff role tuple (`Depends(require_role(*TUPLE))`) — see each agent's own
`app/api/ai_*.py`. Calling their `handle_*_request` service functions
directly, in-process, bypasses that FastAPI dependency entirely, so
ROLE_REQUIREMENTS below re-implements the exact same check that dependency
would have made, BEFORE ever dispatching. Every tuple here is copied
verbatim from its own route's own tuple (see the comment on each) — never
loosened, narrowed, or invented. Pricing and Payment have no entry here
because neither route restricts by role beyond "authenticated" — and the
admin console's own route-level gate on POST /ai/ops-concierge/message (see
app/api/ai_ops_concierge.py) already guarantees `user` is SOME kind of
staff, not a plain customer, before orchestration ever starts.

Sticky routing is the same mechanism as orchestrator.py's: a turn
continuing an agent's own in-progress flow (QA/Pickup's own confirm-gated
mutations, Marketing's confirm-gated draft creation) must never be
reclassified by a bare "yes"/"no" reply.
"""
import logging
import re
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import reset_ai_tenant_context, set_ai_tenant_context

from app.ai.orchestrator.ops_router import classify_ops_intent
from app.models.user import User
from app.services import (
    ai_accounts_service,
    ai_exception_service,
    ai_marketing_service,
    ai_pickup_service,
    ai_pricing_service,
    ai_payment_service,
    ai_retention_service,
    ai_vendor_service,
    ai_hub_service,
    ai_cash_service,
    ai_kyc_review_service,
    ai_crm_service,
    ai_coupon_service,
    ai_cms_service,
    ai_ops_logistics_service,
)
from app.services.exception_service import EXCEPTION_STAFF_ROLES
from app.services.marketing_campaign_service import MARKETING_STAFF_ROLES
from app.services.retention_service import RETENTION_STAFF_ROLES

logger = logging.getLogger("icms.ai.orchestrator.ops")

STICKY_STATUSES = frozenset(["needs_more_info", "needs_confirmation"])

HANDLERS = {
    "pricing": ai_pricing_service.handle_pricing_request,
    "pickup": ai_pickup_service.handle_pickup_request,
    "payment": ai_payment_service.handle_payment_request,
    "accounts": ai_accounts_service.handle_accounts_request,
    "vendor": ai_vendor_service.handle_vendor_request,
    "qa_exception": ai_exception_service.handle_exception_request,
    "marketing": ai_marketing_service.handle_marketing_request,
    "retention": ai_retention_service.handle_retention_request,
    "hub": ai_hub_service.handle_hub_request,
    "cash": ai_cash_service.handle_cash_request,
    "kyc_review": ai_kyc_review_service.handle_kyc_review_request,
    "crm": ai_crm_service.handle_crm_request,
    "coupon": ai_coupon_service.handle_coupon_request,
    "cms": ai_cms_service.handle_cms_request,
    "ops_logistics": ai_ops_logistics_service.handle_ops_logistics_message,
}

AGENT_TYPE_BY_INTENT = {
    "pricing": ai_pricing_service.AGENT_TYPE,
    "pickup": ai_pickup_service.AGENT_TYPE,
    "payment": ai_payment_service.AGENT_TYPE,
    "accounts": ai_accounts_service.AGENT_TYPE,
    "vendor": ai_vendor_service.AGENT_TYPE,
    "qa_exception": ai_exception_service.AGENT_TYPE,
    "marketing": ai_marketing_service.AGENT_TYPE,
    "retention": ai_retention_service.AGENT_TYPE,
    "hub": ai_hub_service.AGENT_TYPE,
    "cash": ai_cash_service.AGENT_TYPE,
    "kyc_review": ai_kyc_review_service.AGENT_TYPE,
    "crm": ai_crm_service.AGENT_TYPE,
    "coupon": ai_coupon_service.AGENT_TYPE,
    "cms": ai_cms_service.AGENT_TYPE,
    "ops_logistics": ai_ops_logistics_service.AGENT_TYPE,
}

# Every tuple below is copied verbatim from the one real route it mirrors —
# changing a value here without changing the source route (or vice versa)
# is a real access-control bug, not a style issue.
ROLE_REQUIREMENTS = {
    # Pricing quote lookup (internal margin breakdown is separately gated inside ai_pricing_service)
    "pricing": ("superadmin", "admin", "finance", "operations", "crm"),
    # Payment/invoice lookup — strictly financial/admin/ops roles (never marketing/crm/hub_manager/generic staff)
    "payment": ("superadmin", "admin", "finance", "operations"),
    # Mirrors app/api/ai_pickup.py::OPS_ROLES exactly.
    "pickup": ("superadmin", "admin", "operations", "hub_manager"),
    # Mirrors app/api/ai_accounts.py::ALLOWED_INVOICE_ROLES exactly.
    "accounts": ("superadmin", "admin", "operations", "finance", "hub_manager"),
    # Mirrors app/api/ai_vendor.py::ALLOWED_ROLES exactly.
    "vendor": ("superadmin", "admin", "finance", "operations"),
    # Mirrors app/services/exception_service.py::EXCEPTION_STAFF_ROLES
    "qa_exception": EXCEPTION_STAFF_ROLES,
    "marketing": MARKETING_STAFF_ROLES,
    "retention": RETENTION_STAFF_ROLES,
    "hub": ("superadmin", "admin", "operations", "hub_manager"),
    "cash": ("superadmin", "admin", "operations", "finance", "hub_manager"),
    "kyc_review": ("superadmin", "admin", "operations"),
    "crm": ("superadmin", "admin", "operations", "crm"),
    "coupon": ("superadmin", "admin", "marketing", "finance"),
    "cms": ("superadmin", "admin", "marketing", "crm"),
    "ops_logistics": ai_ops_logistics_service.OPS_LOGISTICS_ROLES,
}

FORBIDDEN_REPLY = {
    "pricing": "Rate quoting via Staff Tools needs a Finance, Operations, CRM, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "payment": "Payment & invoice lookups need a Finance, Operations, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "pickup": "Pickup management needs an Operations, Hub Manager, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "accounts": "Accounts needs a Finance, Operations, Hub Manager, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "vendor": "Vendor Performance needs a Finance, Operations, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "qa_exception": "QA & Exceptions needs an Operations, Hub Manager, Finance, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "marketing": "Marketing needs a Marketing, CRM, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "retention": "Retention needs a Marketing, CRM, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "hub": "Hub summaries need an Operations, Hub Manager, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "cash": "Cash reconciliation needs a Finance, Operations, Hub Manager, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "kyc_review": "KYC review needs an Operations, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "crm": "CRM pipeline management needs a CRM, Operations, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "coupon": "Coupon management needs a Marketing, Finance, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "cms": "Content drafting needs a Marketing, CRM, Admin, or Superadmin role — your account doesn't have access to this tool.",
    "ops_logistics": "Operations & Logistics Agent needs an Operations, Hub Manager, Admin, or Superadmin role — your account doesn't have access to this tool.",
}


_CONFIRM_OR_CANCEL_RE = re.compile(
    r"^\s*(?:yes|yeah|yep|confirm|proceed|go\s+ahead|ok|okay|sure|no|nope|cancel|abort|stop|never\s*mind)\b",
    re.IGNORECASE,
)
_EXPLICIT_CANCEL_RE = re.compile(
    r"^\s*(?:no[,\s]*)?(?:cancel|abort|never\s*mind|stop|reset)\b",
    re.IGNORECASE,
)


def _is_sticky(last_intent: Optional[str], last_status: Optional[str]) -> bool:
    return bool(last_intent) and last_status in STICKY_STATUSES


FEATURE_REQUIREMENTS = {
    "pricing": "ai_ops_copilot",
    "pickup": "ai_ops_copilot",
    "hub": "ai_ops_copilot",
    "vendor": "ai_ops_copilot",
    "qa_exception": "ai_ops_copilot",
    "kyc_review": "ai_ops_copilot",
    "payment": "ai_finance_copilot",
    "accounts": "ai_finance_copilot",
    "cash": "ai_finance_copilot",
    "marketing": "ai_growth_crm",
    "retention": "ai_growth_crm",
    "crm": "ai_growth_crm",
    "coupon": "ai_growth_crm",
    "cms": "ai_growth_crm",
    "ops_logistics": "ai_ops_copilot",
}


def _has_feature(db: Session, tenant_id: int, intent: str) -> Optional[str]:
    """Return missing plugin key when an intent's AI/domain module is disabled, else None."""
    from app.core.tenant import has_tenant_feature

    if intent == "ops_logistics" and not has_tenant_feature(db, tenant_id, "ai_agent"):
        return "ai_agent"
    req_flag = FEATURE_REQUIREMENTS.get(intent)
    if req_flag and not has_tenant_feature(db, tenant_id, req_flag):
        return req_flag
    if intent == "crm" and not has_tenant_feature(db, tenant_id, "crm"):
        return "crm"
    if intent == "cash" and not has_tenant_feature(db, tenant_id, "branch_cod_reconciliation"):
        return "branch_cod_reconciliation"
    return None


def _has_role(user: User, intent: str) -> bool:
    """Deny-by-default RBAC check. Missing/unknown intent or unknown role is denied."""
    required = ROLE_REQUIREMENTS.get(intent)
    if not required or not getattr(user, "role", None):
        return False
    return user.role in required


def _role_help_reply(user: User) -> str:
    allowed = [intent for intent, roles in ROLE_REQUIREMENTS.items() if user.role in roles]
    labels = ", ".join(sorted(allowed)) if allowed else "none configured for your role"
    return (
        "Hi! I'm the UniEx Staff Tools Assistant. I can help with internal operations rather than general "
        f"chat — your role (`{user.role}`) currently has access to: {labels}."
    )


def _normalize_result(intent: str, result: Any) -> Dict[str, Any]:
    """Map each agent's own response schema onto the Ops Concierge's
    unified, superset response shape."""
    normalized: Dict[str, Any] = {"status": result.status, "reply": result.reply}
    if intent == "pricing":
        normalized["options"] = result.options
        normalized["staff_breakdown"] = result.staff_breakdown
        normalized["requires_ceo_approval"] = result.requires_ceo_approval
        normalized["destination_country"] = result.destination_country
        normalized["chargeable_weight"] = result.chargeable_weight
        normalized["missing_fields"] = result.missing_fields
    elif intent == "pickup":
        normalized["shipment_id"] = result.shipment_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "payment":
        normalized["shipment_id"] = result.shipment_id
        normalized["booking_number"] = result.booking_number
        normalized["payment_status"] = result.payment_status
        normalized["total_price"] = result.total_price
        normalized["order_id"] = result.order_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "accounts":
        normalized["total_billed"] = result.total_billed
        normalized["total_outstanding"] = result.total_outstanding
        normalized["invoice_status"] = result.invoice_status
        normalized["is_general_ledger"] = result.is_general_ledger
        normalized["missing_fields"] = result.missing_fields
    elif intent == "vendor":
        normalized["vendor_code"] = result.vendor_code
        normalized["sla_on_time_rate"] = result.sla_on_time_rate
        normalized["sample_count"] = result.sample_count
        normalized["scorecard_grade"] = result.scorecard_grade
    elif intent == "qa_exception":
        normalized["exception_id"] = result.exception_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "marketing":
        normalized["campaign_id"] = result.campaign_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "retention":
        normalized["missing_fields"] = result.missing_fields
    elif intent in ("hub", "cash", "kyc_review"):
        pass  # zero-slot agents — reply/status only, no extra fields.
    elif intent == "crm":
        normalized["lead_id"] = result.lead_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "coupon":
        normalized["coupon_id"] = result.coupon_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "cms":
        normalized["post_id"] = result.post_id
        normalized["section_id"] = result.section_id
        normalized["missing_fields"] = result.missing_fields
    elif intent == "ops_logistics":
        normalized["ops_logistics_intent"] = getattr(result, "intent", None)
        normalized["pending_confirmation"] = bool(getattr(result, "pending_confirmation", False))
        normalized["confirmation_token"] = getattr(result, "confirmation_token", None)
        normalized["confirmation_expires_at"] = getattr(result, "confirmation_expires_at", None)
        normalized["preview"] = getattr(result, "preview", None)
        normalized["action_result"] = getattr(result, "action_result", None)
        normalized["missing_fields"] = getattr(result, "missing_fields", []) or []
    return normalized


async def route_and_dispatch(
    db: Session,
    *,
    message: str,
    tenant_id: int,
    user: User,
    ip_address: Optional[str],
    child_sessions: Dict[str, str],
    last_intent: Optional[str],
    last_status: Optional[str],
) -> Dict[str, Any]:
    """Classify (or stick with) an intent, enforce that intent's own role
    requirement, dispatch to that agent's existing handler, and return a
    dict of the normalized fields an OpsConciergeMessageResponse needs
    (everything except `session_id`, which is the concierge's own).

    `child_sessions` is mutated in place — the caller
    (app/services/ai_ops_concierge_service.py) persists it back onto the
    concierge's own AIConversation.agent_state after this returns.
    """
    tenant_ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        if _is_sticky(last_intent, last_status):
            if last_status == "needs_more_info" and _EXPLICIT_CANCEL_RE.match(message or ""):
                return {
                    "intent": "general",
                    "status": "cancelled",
                    "reply": "Pending action cancelled — let me know what you'd like to do next.",
                    "options": [],
                    "staff_breakdown": [],
                    "missing_fields": [],
                }
            if last_status == "needs_confirmation" and _CONFIRM_OR_CANCEL_RE.match(message or ""):
                intent = last_intent
            else:
                fresh_intent = await classify_ops_intent(message)
                if fresh_intent not in ("unclear", "general", last_intent):
                    intent = fresh_intent
                else:
                    intent = last_intent
        else:
            intent = await classify_ops_intent(message)

        if intent in ("general", "unclear"):
            return {
                "intent": intent,
                "status": "ok",
                "reply": _role_help_reply(user),
                "options": [],
                "staff_breakdown": [],
                "missing_fields": [],
            }

        if not _has_role(user, intent):
            return {
                "intent": intent,
                "status": "forbidden",
                "reply": FORBIDDEN_REPLY.get(
                    intent,
                    f"Your role (`{user.role}`) is not authorized to access `{intent}`.",
                ),
                "options": [],
                "staff_breakdown": [],
                "missing_fields": [],
            }

        missing_feature = _has_feature(db, tenant_id, intent)
        if missing_feature:
            return {
                "intent": intent,
                "status": "feature_disabled",
                "reply": (
                    f"Module `{missing_feature}` is disabled for your organization. "
                    "An administrator can enable it under Plugins & Add-ons."
                ),
                "options": [],
                "staff_breakdown": [],
                "missing_fields": [],
            }

        handler = HANDLERS[intent]
        result = await handler(
            db,
            message=message,
            session_id=child_sessions.get(intent),
            tenant_id=tenant_id,
            user=user,
            ip_address=ip_address,
        )

        child_sessions[intent] = result.session_id

        normalized = _normalize_result(intent, result)
        normalized["intent"] = intent
        normalized.setdefault("options", [])
        normalized.setdefault("staff_breakdown", [])
        normalized.setdefault("missing_fields", [])
        if normalized.get("reply"):
            # Mask credentials/tokens/secrets unconditionally; mask contact PII for non-CRM/pickup replies
            mask_contacts = intent not in ("crm", "pickup", "kyc_review", "ops_logistics")
            normalized["reply"] = guardrail_engine.sanitize_output(
                normalized["reply"], mask_contact_pii=mask_contacts, role=user.role,
            )
        return normalized
    finally:
        reset_ai_tenant_context(tenant_ctx_tok)
