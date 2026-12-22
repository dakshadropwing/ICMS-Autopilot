"""
Intent routing for the admin console's Ops Assistant — staff-facing
counterpart to router.py. Classifies a staff member's message into one of
the eight simple, standalone staff tools (pricing/pickup/payment/accounts/
vendor/qa_exception/marketing/retention). Never answers the staff member
and never decides whether they're ALLOWED to use the classified tool — role
enforcement is ops_orchestrator.py's job, after classification.

Same "never for a sticky reply" rule as router.py: a turn continuing an
agent's own in-progress flow (it just asked a follow-up question or showed a
confirmation summary) is never reclassified here — see
ops_orchestrator.py's own docstring.
"""
import json
import logging
import re
from typing import Optional

from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import llm_client
from app.ai.prompts import OPS_CONCIERGE_INTENT_PROMPT
from app.schemas.ai import OpsConciergeIntentExtraction

logger = logging.getLogger("icms.ai.orchestrator.ops_router")

VALID_INTENTS = frozenset(
    [
        "pricing", "pickup", "payment", "accounts", "vendor", "qa_exception", "marketing", "retention",
        "hub", "cash", "kyc_review", "crm", "coupon", "cms", "ops_logistics", "general", "unclear",
    ]
)


def _parse_intent(raw_text: str) -> Optional[str]:
    """Same tolerant parse as router.py::_parse_intent — see that module for
    why. Returns None on any failure; the caller falls back to "pricing"
    rather than guessing."""
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        brace_match = re.search(r"\{[\s\S]*\}", text)
        if not brace_match:
            return None
        try:
            data = json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            return None
    try:
        extraction = OpsConciergeIntentExtraction(**data)
    except Exception:
        return None
    intent = extraction.intent.strip().lower()
    return intent if intent in VALID_INTENTS else None


async def classify_ops_intent(message: str) -> str:
    """Classify a fresh staff turn into one of VALID_INTENTS.

    Raises LLMProviderError on a real provider failure — the caller
    (app/services/ai_ops_concierge_service.py) turns that into the same
    explicit "unavailable" response every other agent gives on a provider
    failure. An unclassifiable (but successfully returned) response falls
    back to "pricing" — the single most general-purpose, read-only tool of
    the eight, same role "general" plays for the customer-facing router.
    """
    clean_input, _ = guardrail_engine.sanitize_input(message)
    prompt = OPS_CONCIERGE_INTENT_PROMPT.format(message=clean_input)

    llm_resp = await llm_client.generate_response(
        messages=[{"role": "user", "content": prompt}],
        temperature=0.0,
        max_tokens=50,
    )

    intent = _parse_intent(str(llm_resp))
    if intent is None:
        logger.info("Ops concierge router: unclassifiable response, defaulting to 'unclear'")
        return "unclear"
    return intent
