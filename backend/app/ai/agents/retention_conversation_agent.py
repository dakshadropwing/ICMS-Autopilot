"""Customer Retention Agent (conversational) — entirely read-only: real
customer risk scoring via the existing, untouched
`app.ai.agents.retention_agent.RetentionAgent` classifier, and listing
existing assessments. No tool it can call creates a campaign, changes the
inactivity threshold, or notifies anyone — see
`app.ai.tools.retention_tools`'s module docstring. Simpler than every other
conversational agent in this track because it has no mutating intent at
all, so there is no propose-then-confirm state machine to build.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import RETENTION_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import RetentionExtraction

logger = logging.getLogger("icms.ai.agents.retention_conversation_agent")


class RetentionSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[RetentionExtraction]:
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
        return RetentionExtraction(**data)
    except ValidationError as e:
        logger.warning("Retention extraction output failed schema validation: %s", e)
        return None


class RetentionConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("retention_agent", RetentionSession)

    def get_or_create_session(self, session_id: str) -> RetentionSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> RetentionSession:
        session = RetentionSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        return {"collected": dict(session.collected) if session else {}}

    @sync_agent_session
    async def handle_message(self, message: str, session_id: str, tenant_id: int) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = RETENTION_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=400,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if extraction.intent == "unclear" and not session.collected:
            reply = (
                "I can help with customer retention — score a specific customer's churn risk, or list "
                "existing assessments. I can't send anything myself; that always happens separately in "
                "the Retention workspace. What do you need?"
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        extracted = extraction.model_dump(exclude={"intent", "follow_up_question"})
        for key, value in extracted.items():
            if value is not None and value != "":
                session.collected[key] = value

        intent = extraction.intent if extraction.intent != "unclear" else "list_assessments"

        if intent == "score_customer":
            if not session.collected.get("customer_reference"):
                reply = extraction.follow_up_question or "Which customer (id, phone, or email)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["customer_reference"]}

            result = await tool_registry.execute_tool(
                "score_customer_retention",
                {"reference": session.collected["customer_reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find a customer matching '{session.collected['customer_reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            if data.get("has_insufficient_history"):
                reply = (
                    f"Not enough shipment history for customer #{data['customer_id']} to support a churn "
                    f"assessment ({data['inactive_days']}d since last activity, {data['frequency_count']} "
                    "shipment(s) on file)."
                )
            else:
                reply = (
                    f"Customer #{data['customer_id']}: {data['churn_risk_level']} risk "
                    f"({data['churn_probability']}), recommendation: {data['action_recommendation']}. "
                    f"{data['reasoning']}"
                )
                if data.get("consent_channel_eligible"):
                    reply += f" Reachable on {data['eligible_channel']} (current consent on file)."
                else:
                    reply += " No channel currently has valid consent on file."
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # list_assessments
        result = await tool_registry.execute_tool(
            "list_retention_assessments",
            {"tenant_id": tenant_id, "risk_level": session.collected.get("risk_level")},
        )
        data = result.get("result") or {}
        rows = data.get("assessments") or []
        reply = (
            f"{data.get('count', 0)} assessment(s):\n" + "\n".join(
                f"#{r['id']} customer {r['customer_id']} — {r['churn_risk_level'] or 'n/a'} risk, "
                f"{r['action_recommendation']} ({r['inactive_days']}d inactive)"
                for r in rows
            )
        ) if rows else "No retention assessments found."
        session.collected = {}
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


retention_conversation_agent = RetentionConversationAgent()
