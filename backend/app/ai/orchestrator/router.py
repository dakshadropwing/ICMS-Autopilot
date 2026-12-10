"""
Intent routing: decides which agent handles an incoming request.

This is the classification half of the Concierge (see orchestrator.py for
the dispatch half). It never answers the customer and never extracts
business fields itself — it only picks one of the seven customer-facing
agent types for app/services/ai_concierge_service.py to hand the turn to.

"Sticky" routing lives in orchestrator.py, not here: a turn that is
continuing an agent's own in-progress flow (it just asked a follow-up
question, or showed a confirmation summary, or a human has taken over the
conversation) is never re-classified — "yes", "no", or a one-word
correction has no topic signal for this classifier to work with, and
reclassifying it risks silently abandoning a customer mid-booking or
mid-human-handoff. classify_intent() below is only ever called for a fresh
topic turn.
"""
import json
import logging
import re
from typing import Optional

from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import llm_client
from app.ai.prompts import CONCIERGE_INTENT_PROMPT
from app.schemas.ai import ConciergeIntentExtraction

logger = logging.getLogger("icms.ai.orchestrator.router")

VALID_INTENTS = frozenset(
    ["general", "lead", "quotation", "pricing", "support", "payment", "booking"]
)


def _parse_intent(raw_text: str) -> Optional[str]:
    """Same tolerant parse used by every other agent's extraction step
    (strip a markdown fence if the model added one anyway, fall back to the
    first {...} block) — see app/ai/agents/lead_agent.py::_parse_extraction.
    Returns None on any failure; the caller treats that as 'unclassifiable'
    and falls back to "general" rather than guessing."""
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
        extraction = ConciergeIntentExtraction(**data)
    except Exception:
        return None
    intent = extraction.intent.strip().lower()
    return intent if intent in VALID_INTENTS else None


async def classify_intent(message: str) -> str:
    """Classify a fresh customer turn into one of VALID_INTENTS.

    Raises LLMProviderError on a real provider failure — the caller
    (app/services/ai_concierge_service.py) turns that into the same
    explicit "unavailable" response every other agent already gives on a
    provider failure, never a silent fallback. An unclassifiable (but
    successfully returned) response falls back to "general" — the
    Website Assistant is the safe default for a message the router
    genuinely can't place, same role "GENERAL_FAQ" plays in
    WEBSITE_ASSISTANT_SYSTEM_PROMPT's own intent list.
    """
    clean_input, _ = guardrail_engine.sanitize_input(message)
    prompt = CONCIERGE_INTENT_PROMPT.format(message=clean_input)

    llm_resp = await llm_client.generate_response(
        messages=[{"role": "user", "content": prompt}],
        temperature=0.0,
        max_tokens=50,
    )

    intent = _parse_intent(str(llm_resp))
    if intent is None:
        logger.info("Concierge router: unclassifiable response, defaulting to 'general'")
        return "general"
    return intent
