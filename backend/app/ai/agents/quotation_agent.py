"""
Sales & Quotation Agent for UniEx Express.

Turns a free-text shipping enquiry into a real, persisted CRM quotation:
extract -> validate -> create via the real quotation workflow
(`crm_service.create_customer_quote_request`, the same function the existing
public `POST /api/crm/quotes/request` form uses) -> return the backend's own
computed price. This agent never calculates a price itself and never writes
to the database itself — see app/ai/tools/quotation_tools.py and
app/services/{crm_service,pricing_service}.py for the only things that do
either.

Quote-to-booking conversion is deliberately out of scope here:
`crm_service.accept_quotation_and_book` is gated by `require_role(*_CRM_ROLES)`
at the API layer — i.e. the existing system treats that as a staff-only
action today, not a customer self-service one. A public/customer-facing
agent calling it directly would be inventing a new authorization path the
product doesn't have, not reusing an existing one.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import QUOTATION_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import QuotationExtraction

logger = logging.getLogger("icms.ai.agents.quotation_agent")

REQUIRED_FIELDS = ["customer_name", "customer_phone", "destination_country", "actual_weight"]


class QuotationSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.quote_id: Optional[int] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[QuotationExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output' and take the safe
    path (ask the customer to rephrase), never a partial/guessed quotation."""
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
        return QuotationExtraction(**data)
    except ValidationError as e:
        logger.warning("Quotation extraction output failed schema validation: %s", e)
        return None


class SalesQuotationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("quotation_agent", QuotationSession)

    def get_or_create_session(self, session_id: str) -> QuotationSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self, session_id: str, history: List[Dict[str, str]], collected: Dict[str, Any], quote_id: Optional[int],
    ) -> QuotationSession:
        """Seed this session from durable storage — see WebsiteAssistantAgent's
        identical rationale in agents/website_assistant.py."""
        session = QuotationSession(session_id)
        session.history = list(history)
        session.collected = dict(collected)
        session.quote_id = quote_id
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}, "quote_id": None}
        return {"collected": dict(session.collected), "quote_id": session.quote_id}

    def _missing_required_fields(self, collected: Dict[str, Any]) -> List[str]:
        return [f for f in REQUIRED_FIELDS if not collected.get(f)]

    @sync_agent_session
    async def request_quote(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = QUOTATION_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)

        # Real, configured LLM call — raises LLMProviderError on failure,
        # turned into an explicit "unavailable" result by the caller
        # (app/services/ai_quotation_service.py). No silent fallback.
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=600,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "Sorry, I didn't quite catch the shipment details — could you tell me the "
                "destination country, approximate weight, and your name and phone number?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "reply": reply,
                "quote_id": session.quote_id,
                "missing_fields": self._missing_required_fields(session.collected),
            }

        # A quote-number lookup ("what happened to quote QUO-...") is a
        # distinct, read-only path — never let an unrelated quotation's
        # details surface just because a string that looks like a quote
        # number appears in free text; only act on it if extraction found no
        # new shippable request and the message plausibly names one.
        quote_number_match = re.search(r"\bQUO-[A-Z0-9-]+\b", clean_input, re.IGNORECASE)
        if quote_number_match and not extraction.destination_country and not session.collected.get("destination_country"):
            lookup = await tool_registry.execute_tool(
                "find_crm_quotation_by_number",
                {"tenant_id": tenant_id, "quote_number": quote_number_match.group(0).upper()},
            )
            if lookup.get("success") and lookup.get("result", {}).get("found"):
                q = lookup["result"]
                reply = (
                    f"Quote {q['quote_number']} is currently '{q['status']}' — "
                    f"{q.get('courier_name') or 'courier to be confirmed'} to {q['destination_country']}, "
                    f"total {q.get('currency', 'INR')} {q.get('final_total')}."
                )
                session.add_message("assistant", reply)
                return {
                    "status": "recorded",
                    "reply": reply,
                    "quote_id": q["quote_id"],
                    "quote_number": q["quote_number"],
                    "final_total": q.get("final_total"),
                    "currency": q.get("currency"),
                    "courier_name": q.get("courier_name"),
                    "service_name": q.get("service_name"),
                    "estimated_days": q.get("estimated_days"),
                    "valid_until": q.get("valid_until"),
                    "missing_fields": [],
                }
            reply = f"I couldn't find a quote matching {quote_number_match.group(0).upper()} for your account — could you double-check the reference?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "quote_id": None, "missing_fields": []}

        if not extraction.is_shipping_quote_request and not session.collected:
            reply = (
                "I can put together a shipping quote for you — just tell me the destination, "
                "roughly how much it weighs, and your name and phone number."
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "quote_id": None,
                "missing_fields": REQUIRED_FIELDS,
            }

        extracted = extraction.model_dump(exclude={"is_shipping_quote_request", "follow_up_question"})
        for key, value in extracted.items():
            if value is not None and value != "":
                session.collected[key] = value

        missing = self._missing_required_fields(session.collected)
        if missing:
            reply = extraction.follow_up_question or (
                f"Could you share your {missing[0].replace('_', ' ')}?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "quote_id": session.quote_id,
                "missing_fields": missing,
            }

        mutation = await tool_registry.execute_tool(
            "create_shipment_quotation",
            {"tenant_id": tenant_id, "fields": session.collected},
        )

        if not mutation.get("success") or not mutation.get("result", {}).get("success"):
            error_detail = mutation.get("result", {}).get("error") or mutation.get("error")
            logger.error("CRM quotation creation failed: %s", error_detail)
            reply = (
                "I've got your shipment details, but I'm having trouble generating a quote right now — "
                "our team will follow up with you directly. Sorry for the inconvenience."
            )
            session.add_message("assistant", reply)
            return {
                "status": "unavailable",
                "reply": reply,
                "quote_id": None,
                "missing_fields": [],
            }

        result = mutation["result"]
        session.quote_id = result["quote_id"]

        if result.get("requires_margin_review"):
            reply = (
                f"Thanks! I've logged your quote request (Reference: {result['quote_number']}) for "
                f"{result['destination_country']} — this one needs a quick review from our pricing team "
                f"before we can confirm the final price. We'll be in touch shortly."
            )
        else:
            reply = (
                f"Here's your quote (Reference: {result['quote_number']}) for {result['destination_country']} "
                f"via {result.get('courier_name') or 'our recommended courier'}: "
                f"{result.get('currency', 'INR')} {result.get('final_total')}, "
                f"estimated {result.get('estimated_days') or '3-5 business days'}. "
                f"Our team will reach out to confirm and arrange pickup."
            )
        session.add_message("assistant", reply)

        return {
            "status": "recorded",
            "reply": reply,
            "quote_id": result["quote_id"],
            "quote_number": result["quote_number"],
            "final_total": result.get("final_total"),
            "currency": result.get("currency"),
            "courier_name": result.get("courier_name"),
            "service_name": result.get("service_name"),
            "estimated_days": result.get("estimated_days"),
            "valid_until": result.get("valid_until"),
            "missing_fields": [],
        }


sales_quotation_agent = SalesQuotationAgent()
