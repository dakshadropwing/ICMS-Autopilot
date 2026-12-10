"""
Lead Qualification Agent for UniEx Express.

Turns a free-text sales enquiry into a structured, deduplicated CRM lead:
extract -> validate -> look up -> create-or-update via the real CRM service
-> return the platform's own scoring result. It never computes a score
itself and never writes to the database itself — see app/ai/tools/lead_tools.py
and app/services/crm_service.py for the only things that do either.
"""
import datetime
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import LEAD_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import LeadExtraction

logger = logging.getLogger("icms.ai.agents.lead_agent")

REQUIRED_FIELDS = ["full_name", "phone"]


class LeadQualificationSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        # Fields accumulated across turns — a later turn only ever adds or
        # corrects a field, never silently erases one the customer already gave.
        self.collected: Dict[str, Any] = {}
        self.lead_id: Optional[int] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[LeadExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output' and take the safe
    path (ask the customer to rephrase), never a partial/guessed write."""
    text = raw_text.strip()
    # Models occasionally wrap JSON in a markdown fence despite instructions not to.
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        # Last resort: grab the first {...} block in case of leading/trailing prose.
        brace_match = re.search(r"\{[\s\S]*\}", text)
        if not brace_match:
            return None
        try:
            data = json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            return None
    try:
        return LeadExtraction(**data)
    except ValidationError as e:
        logger.warning("Lead extraction output failed schema validation: %s", e)
        return None


class LeadQualificationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("lead_agent", LeadQualificationSession)

    def get_or_create_session(self, session_id: str) -> LeadQualificationSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self, session_id: str, history: List[Dict[str, str]], collected: Dict[str, Any], lead_id: Optional[int],
    ) -> LeadQualificationSession:
        """Seed this session from durable storage — see WebsiteAssistantAgent's
        identical rationale in agents/website_assistant.py."""
        session = LeadQualificationSession(session_id)
        session.history = list(history)
        session.collected = dict(collected)
        session.lead_id = lead_id
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}, "lead_id": None}
        return {"collected": dict(session.collected), "lead_id": session.lead_id}

    def _missing_required_fields(self, collected: Dict[str, Any]) -> List[str]:
        return [f for f in REQUIRED_FIELDS if not collected.get(f)]

    @sync_agent_session
    async def qualify(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
        created_by_user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prior_turns = session.history[:-1][-6:]
        recent_history = (
            "\n".join(f"{t['role']}: {t['content']}" for t in prior_turns)
            if prior_turns
            else "(first message)"
        )
        prompt = LEAD_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            recent_history=recent_history,
            message=clean_input,
        )

        # Real, configured LLM call — raises LLMProviderError on failure,
        # which the caller (app/services/ai_lead_service.py) turns into an
        # explicit "unavailable" result. No silent fallback, no mock text.
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=600,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "Sorry, I didn't quite catch the details of your shipping enquiry — "
                "could you tell me your name, phone number, and roughly how often you ship?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "reply": reply,
                "lead_id": session.lead_id,
                "created": False,
                "missing_fields": self._missing_required_fields(session.collected),
            }

        if not extraction.is_shipping_enquiry and not session.collected:
            reply = (
                "I'm the sales assistant for shipping enquiries — tell me a bit about what "
                "you're looking to ship (destination, how often, roughly how much) and I'll get you set up."
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "lead_id": None,
                "created": False,
                "missing_fields": REQUIRED_FIELDS,
            }

        # Merge: a new real value may add or correct a field; null/absent
        # never erases something the customer already told us.
        extracted = extraction.model_dump(exclude={"is_shipping_enquiry", "follow_up_question"})
        for key, value in extracted.items():
            if value is not None and value != "":
                session.collected[key] = value

        missing = self._missing_required_fields(session.collected)
        if missing:
            reply = extraction.follow_up_question or (
                f"Could you share your {' and '.join(missing).replace('full_name', 'full name')}?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "lead_id": session.lead_id,
                "created": False,
                "missing_fields": missing,
            }

        # Real CRM lookup — decides create vs. update. Never trusts a claimed
        # identity; matches only on the phone/email this conversation itself
        # provided, server-side, within the caller's own resolved tenant.
        lookup = await tool_registry.execute_tool(
            "find_crm_lead_by_contact",
            {
                "tenant_id": tenant_id,
                "phone": session.collected.get("phone"),
                "email": session.collected.get("email"),
            },
        )
        existing_lead_id = None
        if lookup.get("success") and lookup.get("result", {}).get("found"):
            existing_lead_id = lookup["result"]["lead_id"]
            session.lead_id = existing_lead_id

        mutation = await tool_registry.execute_tool(
            "create_or_update_crm_lead",
            {
                "tenant_id": tenant_id,
                "existing_lead_id": existing_lead_id,
                "fields": session.collected,
                "created_by_user_id": created_by_user_id,
            },
        )

        if not mutation.get("success"):
            logger.error("CRM lead mutation failed: %s", mutation.get("error"))
            reply = (
                "I've got your details, but I'm having trouble saving them right now — "
                "our team will reach out to you directly. Sorry for the inconvenience."
            )
            session.add_message("assistant", reply)
            return {
                "status": "unavailable",
                "reply": reply,
                "lead_id": None,
                "created": False,
                "missing_fields": [],
            }

        result = mutation["result"]
        session.lead_id = result["lead_id"]

        if result["created"]:
            reply = (
                f"Thanks {session.collected.get('full_name', '')}! I've logged your enquiry — "
                f"our team will reach out shortly."
            )
        else:
            reply = (
                f"Thanks — I've updated your enquiry with the new details. "
                f"Our team will follow up."
            )
        session.add_message("assistant", reply)

        return {
            "status": "recorded",
            "reply": reply,
            "lead_id": result["lead_id"],
            "created": result["created"],
            "lead_score": result.get("lead_score"),
            "score_category": result.get("score_category"),
            "pipeline_stage": result.get("pipeline_stage"),
            "missing_fields": [],
        }


lead_qualification_agent = LeadQualificationAgent()
