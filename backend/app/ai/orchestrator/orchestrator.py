"""
Central AI orchestrator: receives a request, selects the agent, and drives the run to completion.

This is the dispatch half of the Concierge (see router.py for the
classification half). It never implements agent logic itself — every
intent maps straight onto one of the seven existing, untouched
`app.services.ai_*_service.handle_*` functions, called exactly the way that
agent's own dedicated route already calls it. The only things genuinely new
here are:

1. **Sticky routing** — a turn continuing an agent's own in-progress flow
   (it just asked a follow-up question, showed a confirmation summary, or a
   human has taken over) is never reclassified; see `_is_sticky` below.
2. **Context handoff** — when the customer's topic genuinely changes
   (e.g. "what would 5kg to Dubai cost" -> "ok book that"), a short,
   best-effort natural-language note of what's already known (destination,
   weight, name, phone, email) is prefixed onto the first message handed to
   the new agent, so it doesn't re-ask something the customer already said
   to a different tab. This is intentionally lightweight: it nudges the new
   agent's own extraction step via plain text, never writes directly into
   that agent's structured fields.

Auth-gating for Payment/Booking (both hard-require a real signed-in
customer, see app/api/ai_payment.py / app/api/ai_booking.py) happens here,
before either service function is ever called — calling either with
`user=None` would be a programming error on their non-Optional `user: User`
parameter, not a handled case.
"""
import logging
import re
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.ai.llm_client import reset_ai_tenant_context, set_ai_tenant_context
from app.ai.orchestrator.base import AgentExecutionContext, AgentExecutionResult
from app.ai.orchestrator.router import classify_intent
from app.models.ai_conversation import AIConversation
from app.models.user import User
from app.services import (
    ai_assistant_service,
    ai_booking_service,
    ai_lead_service,
    ai_payment_service,
    ai_pricing_service,
    ai_quotation_service,
    ai_support_service,
)

logger = logging.getLogger("icms.ai.orchestrator")

# A turn landing on one of these statuses means the agent that produced it
# is mid-flow and explicitly waiting on the customer's very next message —
# that next message (often just "yes"/"no"/a correction) carries no topic
# signal, so it must go straight back to the same agent rather than through
# the classifier again.
STICKY_STATUSES = frozenset(
    ["needs_more_info", "needs_confirmation", "pending_human", "human_assigned"]
)

# Mirrors the sign-in prompts the widget itself used to show client-side
# before this change — see apps/unified-portal/src/components/
# WebsiteAssistantWidget.tsx's pre-Concierge `sendMessage` guard. Kept
# word-for-word so returning visitors see the same copy they always have.
SIGNIN_REQUIRED_REPLY = {
    "payment": (
        "Please sign in to your UniEx account to check or start a payment — "
        "this needs a real account so we can scope it to your own shipments."
    ),
    "booking": (
        "Please sign in to your UniEx account to book a shipment — booking "
        "needs a real account so we can send tracking updates and invoices."
    ),
}

# agent_type string each service keys its AIConversation rows under — see
# each module's own AGENT_TYPE constant. "general" has no such constant to
# import: app/services/ai_assistant_service.py inlines "website_assistant"
# directly (it predates every other agent here), so it's hardcoded once,
# in exactly that one place, rather than invented as a new shared constant.
AGENT_TYPE_BY_INTENT = {
    "general": "website_assistant",
    "lead": ai_lead_service.AGENT_TYPE,
    "quotation": ai_quotation_service.AGENT_TYPE,
    "pricing": ai_pricing_service.AGENT_TYPE,
    "support": ai_support_service.AGENT_TYPE,
    "payment": ai_payment_service.AGENT_TYPE,
    "booking": ai_booking_service.AGENT_TYPE,
}

HANDLERS = {
    "general": ai_assistant_service.handle_chat_message,
    "lead": ai_lead_service.handle_lead_qualification_message,
    "quotation": ai_quotation_service.handle_quotation_request,
    "pricing": ai_pricing_service.handle_pricing_request,
    "support": ai_support_service.handle_support_request,
    "payment": ai_payment_service.handle_payment_request,
    "booking": ai_booking_service.handle_booking_request,
}

# Canonical, agent-agnostic field names the handoff note is built from, and
# how each agent's own `agent_state` staging dict (see AIConversation's own
# docstring) spells the same concept. Deliberately small and best-effort —
# booking's full pickup/delivery address fields are NOT included here, since
# a one-line text hint can usefully nudge a name/phone/destination/weight
# extraction but isn't a substitute for the real, required address fields
# any booking still has to collect properly.
_FIELD_SOURCE_BY_AGENT = {
    "lead_agent": {"full_name": "name", "phone": "phone", "email": "email"},
    "quotation_agent": {
        "customer_name": "name",
        "customer_phone": "phone",
        "customer_email": "email",
        "destination_country": "destination_country",
        "actual_weight": "actual_weight",
    },
    "pricing_agent": {
        "destination_country": "destination_country",
        "actual_weight": "actual_weight",
    },
    "booking_agent": {
        "sender_name": "name",
        "sender_phone": "phone",
        "receiver_country": "destination_country",
        "actual_weight": "actual_weight",
    },
    "customer_support_agent": {
        "last_reference": "last_reference",
    },
}

_FIELD_LABELS = {
    "name": "name",
    "phone": "phone number",
    "email": "email",
    "destination_country": "destination country",
    "actual_weight": "weight (kg)",
    "last_reference": "last shipment reference",
}

_HUMAN_TAKEOVER_STATUSES = frozenset(["pending_human", "human_assigned"])
_ABANDON_PATTERN = re.compile(
    r"\b(?:forget it|nevermind|never mind|start over|switch to|change topic|something else|stop booking)\b",
    re.IGNORECASE,
)
_KNOWN_DESTINATIONS = (
    "United States", "United Kingdom", "United Arab Emirates", "Germany",
    "Canada", "Australia", "Singapore", "France", "Netherlands", "Saudi Arabia", "Japan",
)


def _extract_known_country_from_text(text: str) -> Optional[str]:
    low = (text or "").lower()
    alias_map = {
        "usa": "United States",
        "uk": "United Kingdom",
        "uae": "United Arab Emirates",
        "dubai": "United Arab Emirates",
    }
    for alias, canonical in alias_map.items():
        if re.search(rf"\b{alias}\b", low):
            return canonical
    for c in _KNOWN_DESTINATIONS:
        if c.lower() in low:
            return c
    return None


def _is_sticky(last_intent: Optional[str], last_status: Optional[str]) -> bool:
    return bool(last_intent) and last_status in STICKY_STATUSES


def _should_break_sticky(message: str, last_intent: str, last_status: Optional[str]) -> bool:
    """Allow customers to escape mid-flow slot filling/confirmation when they
    explicitly cancel/switch topics or introduce a distinct domain question.
    Human takeover sessions remain sticky until resolved.
    """
    if last_status in _HUMAN_TAKEOVER_STATUSES:
        return False
    text = (message or "").strip()
    if not text:
        return False
    if _ABANDON_PATTERN.search(text):
        return True
    if last_intent != "support" and re.search(
        r"\bBK-[A-Z0-9-]+\b|\b(?:track(?:ing)?|where is my parcel|where is my package|support ticket|file a ticket|complaint)\b",
        text,
        re.IGNORECASE,
    ):
        return True
    if last_intent != "general" and re.search(
        r"\b(?:prohibited|restricted|customs duty|gst|volumetric|insurance|branch|office|hub|can i send|what is the divisor)\b",
        text,
        re.IGNORECASE,
    ):
        return True
    if last_intent != "pricing" and re.search(
        r"\b(?:just (?:check|get) (?:a )?(?:rate|price|quote)|how much (?:does it|would it|to ship)|(?:tell me|what(?:'s| is)|get|give me)\s+(?:the\s+)?(?:shipping\s+)?(?:rate|price|cost|quote)\s+(?:for|to))\b",
        text,
        re.IGNORECASE,
    ):
        return True
    if last_intent == "quotation" and re.match(
        r"^(?:no[,.\s]*)?(?:please\s+)?cancel(?:\s+(?:this|the|my)?\s*(?:quotation|quote|draft))?\.?$",
        text,
        re.IGNORECASE,
    ):
        return True
    return False


def _build_handoff_message(message: str, known_fields: Dict[str, Any]) -> str:
    parts = [f"{_FIELD_LABELS.get(k, k)}: {v}" for k, v in known_fields.items() if v]
    if not parts:
        return message
    note = "(Already told us earlier in this chat — " + "; ".join(parts) + ".) "
    return note + message


def _harvest_known_fields(
    db: Session,
    intent: str,
    session_id: str,
    tenant_id: Optional[int],
    known_fields: Dict[str, Any],
    result: Any = None,
) -> None:
    """Best-effort: read back whatever the specialist just extracted into its
    own AIConversation.agent_state and fold the recognized keys into the
    concierge's canonical known_fields dict (mutated in place), so a later
    switch to a *different* agent can hand them forward. Never raises —
    a lookup miss just means nothing to harvest this turn."""
    if intent == "booking" and result is not None and getattr(result, "booking_number", None):
        known_fields["last_reference"] = result.booking_number

    agent_type = AGENT_TYPE_BY_INTENT.get(intent)
    field_map = _FIELD_SOURCE_BY_AGENT.get(agent_type or "")
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == agent_type,
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    state = conv.agent_state if conv is not None else None
    if not isinstance(state, dict):
        return
    if intent == "payment":
        ref = (state.get("collected") or {}).get("reference")
        if ref:
            known_fields["last_reference"] = ref
    if not field_map:
        return
    for source_key, canonical_key in field_map.items():
        value = state.get(source_key)
        if value:
            known_fields[canonical_key] = value


def _normalize_result(intent: str, result: Any) -> Dict[str, Any]:
    """Map each agent's own response schema onto the Concierge's unified,
    superset response shape. `general`'s field is literally named
    `response`, not `reply` (AIAssistantChatResponse predates every other
    agent here) — this is the one place that difference is papered over."""
    normalized: Dict[str, Any] = {
        "status": result.status,
        "reply": result.response if intent == "general" else result.reply,
    }
    if intent == "quotation":
        normalized["quote_number"] = result.quote_number
        normalized["final_total"] = result.final_total
    elif intent == "pricing":
        normalized["options"] = result.options
    elif intent == "support":
        normalized["ticket_number"] = result.ticket_number
        normalized["missing_fields"] = result.missing_fields
    elif intent == "payment":
        normalized["payment_status"] = result.payment_status
        normalized["order_id"] = result.order_id
        normalized["total_price"] = result.total_price
        normalized["missing_fields"] = result.missing_fields
    elif intent == "booking":
        normalized["summary"] = result.summary
        normalized["approval_token"] = getattr(result, "approval_token", None)
        normalized["booking_number"] = result.booking_number
        normalized["awb_number"] = result.awb_number
        normalized["courier_name"] = result.courier_name
        normalized["total_price"] = result.total_price
        normalized["currency"] = result.currency
        normalized["estimated_days"] = result.estimated_days
        normalized["shipment_id"] = result.shipment_id
        normalized["missing_fields"] = result.missing_fields
    return normalized


async def route_and_dispatch(
    db: Session,
    *,
    message: str,
    tenant_id: Optional[int],
    user: Optional[User],
    ip_address: Optional[str],
    child_sessions: Dict[str, str],
    known_fields: Dict[str, Any],
    last_intent: Optional[str],
    last_status: Optional[str],
) -> Dict[str, Any]:
    """Classify (or stick with) an intent, dispatch to that agent's existing
    handler, and return a dict of the normalized fields a
    ConciergeMessageResponse needs (everything except `session_id`, which is
    the concierge's own session, not any child's).

    `child_sessions` and `known_fields` are mutated in place — the caller
    (app/services/ai_concierge_service.py) persists them back onto the
    concierge's own AIConversation.agent_state after this returns.
    """
    tenant_ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        if _is_sticky(last_intent, last_status) and not _should_break_sticky(message, last_intent, last_status):
            intent = last_intent
        elif (
            last_intent == "booking"
            and last_status == "unavailable"
            and known_fields.get("destination_country")
            and re.search(r"\b\d+(?:\.\d+)?\s*(?:kg|kilos?|kilograms?|lbs?|pounds?|g)\b", message or "", re.IGNORECASE)
            and not re.search(r"\b(?:book|sender|receiver|pickup address)\b", message or "", re.IGNORECASE)
        ):
            intent = "pricing"
        elif (
            last_intent == "pricing"
            and last_status == "quoted"
            and re.search(r"(?:\d+\s*(?:x|\*|×|by)\s*\d+|\b\d+(?:\.\d+)?\s*(?:kg|cm|mm|in|lbs)\b)", message or "", re.IGNORECASE)
            and not re.search(r"\b(?:quotation|formal quote|save that|email|phone|book)\b", message or "", re.IGNORECASE)
        ):
            intent = "pricing"
        else:
            if _is_sticky(last_intent, last_status) and _ABANDON_PATTERN.search(message or ""):
                child_sessions.pop(last_intent, None)
            intent = await classify_intent(message)

        if intent in ("payment", "booking") and (user is None or tenant_id is None):
            if intent == "booking":
                dest_hint = _extract_known_country_from_text(message)
                if dest_hint:
                    known_fields["destination_country"] = dest_hint
            return {
                "intent": intent,
                "status": "unavailable",
                "reply": SIGNIN_REQUIRED_REPLY[intent],
                "options": [],
                "missing_fields": [],
            }

        is_first_turn_with_agent = child_sessions.get(intent) is None
        needs_pronoun_ref_handoff = (
            not is_first_turn_with_agent
            and intent in ("support", "payment")
            and bool(known_fields.get("last_reference"))
            and not re.search(r"\bBK-[A-Z0-9-]+\b|\b[A-Z]{2,5}\d{5,}\b", message or "", re.IGNORECASE)
            and bool(re.search(r"\b(?:it|its|that|this|the shipment|my shipment|the parcel|the package|the booking|same)\b", message or "", re.IGNORECASE))
        )
        if is_first_turn_with_agent:
            effective_message = _build_handoff_message(message, known_fields)
        elif needs_pronoun_ref_handoff:
            effective_message = (
                f"(Already told us earlier in this chat — last shipment reference: {known_fields['last_reference']}.) "
                + message
            )
        else:
            effective_message = message

        handler = HANDLERS[intent]
        result = await handler(
            db,
            message=effective_message,
            session_id=child_sessions.get(intent),
            tenant_id=tenant_id,
            user=user,
            ip_address=ip_address,
        )

        child_sessions[intent] = result.session_id
        _harvest_known_fields(db, intent, result.session_id, tenant_id, known_fields, result=result)

        normalized = _normalize_result(intent, result)
        normalized["intent"] = intent
        normalized.setdefault("options", [])
        normalized.setdefault("missing_fields", [])
        return normalized
    finally:
        reset_ai_tenant_context(tenant_ctx_tok)


class CentralAIOrchestrator:
    """Single-shot orchestration entry point for `/api/ai` (app/api/ai.py).

    Distinct from `route_and_dispatch` above: that one threads multi-turn
    conversation state (child_sessions, known_fields, sticky intent) for the
    stateful Concierge widgets. This is the simpler one-shot form `/api/ai`'s
    `/chat` and `/orchestrator/agents` routes were already written against —
    every call starts a fresh child session and classifies fresh (no
    sticky-intent carry-over), but it dispatches to the exact same real
    HANDLERS as route_and_dispatch, never a fabricated response.
    """

    def list_agents(self) -> list:
        return list(HANDLERS.keys())

    async def process_turn(
        self,
        message: str,
        context: AgentExecutionContext,
        db: Session,
    ) -> AgentExecutionResult:
        import time
        start = time.monotonic()

        user = db.query(User).filter(User.id == context.user_id).first() if context.user_id else None
        tenant_id = user.tenant_id if user else None

        tenant_ctx_tok = set_ai_tenant_context(tenant_id)
        try:
            intent = await classify_intent(message)

            if intent in ("payment", "booking") and (user is None or tenant_id is None):
                return AgentExecutionResult(
                    agent_name=intent,
                    response_text=SIGNIN_REQUIRED_REPLY[intent],
                    session_id=context.session_id,
                    latency_ms=(time.monotonic() - start) * 1000,
                )

            handler = HANDLERS[intent]
            result = await handler(
                db,
                message=message,
                session_id=None,
                tenant_id=tenant_id,
                user=user,
                ip_address=None,
            )
        finally:
            reset_ai_tenant_context(tenant_ctx_tok)
        normalized = _normalize_result(intent, result)

        return AgentExecutionResult(
            agent_name=intent,
            response_text=normalized.get("reply", ""),
            session_id=result.session_id,
            tool_results=[],
            sources=[],
            escalated=bool(getattr(result, "status", None) == "pending_human"),
            latency_ms=(time.monotonic() - start) * 1000,
        )


orchestrator = CentralAIOrchestrator()
