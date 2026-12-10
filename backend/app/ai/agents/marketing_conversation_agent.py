"""Marketing Agent (conversational) — completes the marketing surface for
staff: real lead/customer scoring via the existing, untouched
`app.ai.agents.marketing_agent.MarketingAgent` classifier, campaign listing,
real-time audience/consent previews, and confirm-gated DRAFT creation only.

No tool reachable from this agent can approve, send, or cancel a campaign —
see `app.ai.tools.marketing_tools`'s module docstring for why. This is the
architectural enforcement of "do not automatically contact customers just
because an AI model identifies them as a promising audience": the model can
recommend and draft, a human must separately approve and send through
`app/api/marketing.py`.

Mirrors `pickup_conversation_agent.py`'s propose-then-confirm session shape
for the one mutating intent (draft_campaign): a changed field after a
summary was shown always invalidates the pending confirmation, and an
ambiguous or missing `confirmation_intent` never executes anything.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import MARKETING_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import MarketingExtraction

logger = logging.getLogger("icms.ai.agents.marketing_conversation_agent")

_MUTATING_INTENTS = {"draft_campaign"}


class MarketingSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.pending_intent: Optional[str] = None
        self.confirmed_snapshot: Optional[Dict[str, Any]] = None
        self.pending_confirmation: bool = False

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[MarketingExtraction]:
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
        return MarketingExtraction(**data)
    except ValidationError as e:
        logger.warning("Marketing extraction output failed schema validation: %s", e)
        return None


class MarketingConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("marketing_agent", MarketingSession)

    def get_or_create_session(self, session_id: str) -> MarketingSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> MarketingSession:
        session = MarketingSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.pending_intent = state.get("pending_intent")
        session.confirmed_snapshot = state.get("confirmed_snapshot")
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}, "pending_intent": None, "confirmed_snapshot": None, "pending_confirmation": False}
        return {
            "collected": dict(session.collected),
            "pending_intent": session.pending_intent,
            "confirmed_snapshot": dict(session.confirmed_snapshot) if session.confirmed_snapshot else None,
            "pending_confirmation": session.pending_confirmation,
        }

    def _missing_for(self, intent: str, collected: Dict[str, Any]) -> List[str]:
        if intent == "draft_campaign":
            required = ["campaign_name", "channel", "body_template"]
            if collected.get("channel") == "email":
                required.append("subject")
            return [f for f in required if not collected.get(f)]
        if intent == "score_lead":
            return [f for f in ("lead_reference",) if not collected.get(f)]
        if intent == "preview_audience":
            return [f for f in ("campaign_reference",) if not collected.get(f)]
        return []

    def _summary_for(self, collected: Dict[str, Any]) -> str:
        subj = f" Subject: {collected['subject']}." if collected.get("subject") else ""
        return (
            f"Draft campaign '{collected['campaign_name']}' on {collected['channel']}.{subj}\n"
            f"Copy: \"{collected['body_template']}\"\n\n"
            "This only creates a draft — nothing is sent. Shall I save it?"
        )

    @sync_agent_session
    async def handle_message(
        self, message: str, session_id: str, tenant_id: int, actor_user_id: int,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = MARKETING_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=600,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if (
            session.pending_confirmation
            and extraction.intent not in ("unclear", session.pending_intent)
            and extraction.confirmation_intent is None
        ):
            session.pending_confirmation = False
            session.pending_intent = None
            session.confirmed_snapshot = None
            session.collected = {}

        if extraction.intent == "unclear" and not session.collected and not session.pending_confirmation:
            reply = (
                "I can help with marketing — score a lead/customer, list campaigns, preview a campaign's "
                "real eligible audience, or draft a new campaign (approval and sending always happen "
                "separately in the Marketing workspace). What do you need?"
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        extracted = extraction.model_dump(exclude={"intent", "follow_up_question", "confirmation_intent"})
        changed = False
        for key, value in extracted.items():
            if value is not None and value != "" and session.collected.get(key) != value:
                session.collected[key] = value
                changed = True

        if session.pending_confirmation and changed:
            session.pending_confirmation = False
            session.confirmed_snapshot = None

        if session.pending_confirmation and session.pending_intent:
            # Still inside an active propose-then-confirm flow for the
            # ORIGINAL intent (the abandonment check above already reset
            # pending_confirmation to False if this turn was genuinely an
            # unrelated new request) — a fresh per-turn intent guess must
            # never hijack it. Without this, a terse confirmation reply like
            # "Yes, confirm." that the model mis-classifies as some other
            # intent (even with confirmation_intent correctly set to
            # "confirm") would get routed to the wrong branch instead of
            # executing the pending draft — the same bug already found and
            # fixed in Pickup/QA-Exception's identical intent-pinning shape.
            intent = session.pending_intent
        elif extraction.intent != "unclear":
            intent = extraction.intent
        elif session.pending_intent:
            intent = session.pending_intent
        else:
            intent = "list_campaigns"

        # --- Read-only intents ------------------------------------------
        if intent == "score_lead":
            missing = self._missing_for(intent, session.collected)
            if missing:
                reply = extraction.follow_up_question or "Which lead or customer (id, phone, or email)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            result = await tool_registry.execute_tool(
                "score_marketing_lead", {"reference": session.collected["lead_reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find a lead or customer matching '{session.collected['lead_reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            reply = (
                f"Score: {data['lead_score']} ({data['lead_qualification']}), segment: {data['rfm_segment']}. "
                f"{' '.join(data.get('compliance_notes') or [])}"
            )
            if data.get("whatsapp_copy_draft"):
                reply += f"\n\nDraft WhatsApp copy: \"{data['whatsapp_copy_draft']}\""
            if data.get("email_copy_draft"):
                reply += f"\n\nDraft email copy: \"{data['email_copy_draft']}\""
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "list_campaigns":
            result = await tool_registry.execute_tool("list_marketing_campaigns", {"tenant_id": tenant_id})
            data = result.get("result") or {}
            rows = data.get("campaigns") or []
            reply = (
                f"{data.get('count', 0)} campaign(s):\n" + "\n".join(
                    f"#{r['id']} {r['name']} ({r['channel']}, {r['status']}, {r['total_recipients']} recipients)" for r in rows
                )
            ) if rows else "No campaigns yet."
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "preview_audience":
            missing = self._missing_for(intent, session.collected)
            if missing:
                reply = extraction.follow_up_question or "Which campaign (id or name)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            result = await tool_registry.execute_tool(
                "preview_marketing_audience",
                {"campaign_reference": session.collected["campaign_reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find a campaign matching '{session.collected['campaign_reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            reply = f"{data['total_candidates']} candidate(s) in the audience, {data['eligible_count']} currently have valid consent on file."
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # --- Mutating, confirm-gated: draft_campaign only ------------------
        if intent in _MUTATING_INTENTS:
            missing = self._missing_for(intent, session.collected)
            if missing:
                reply = extraction.follow_up_question or f"Could you share the {missing[0].replace('_', ' ')}?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            if session.pending_confirmation and session.pending_intent == intent:
                if extraction.confirmation_intent == "cancel":
                    session.pending_confirmation = False
                    session.pending_intent = None
                    session.confirmed_snapshot = None
                    reply = "No problem, I haven't saved anything."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    args = {
                        "tenant_id": tenant_id, "actor_user_id": actor_user_id,
                        "name": session.collected["campaign_name"], "channel": session.collected["channel"],
                        "body_template": session.collected["body_template"],
                        "audience_type": session.collected.get("audience_type") or "customers",
                        "subject": session.collected.get("subject"),
                        "discount_code": session.collected.get("discount_code"),
                    }
                    result = await tool_registry.execute_tool("draft_marketing_campaign", args)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = f"Couldn't create that draft: {data.get('error') or 'unknown error.'}"
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "missing_fields": []}

                    campaign_id = data.get("campaign_id")
                    session.pending_confirmation = False
                    session.pending_intent = None
                    session.confirmed_snapshot = None
                    session.collected = {}
                    reply = (
                        f"Draft campaign #{campaign_id} saved. Review and approve it in the Marketing "
                        "workspace when you're ready — it won't send on its own."
                    )
                    session.add_message("assistant", reply)
                    return {"status": "action_taken", "reply": reply, "campaign_id": campaign_id, "missing_fields": []}

                summary = self._summary_for(session.collected)
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            summary = self._summary_for(session.collected)
            session.confirmed_snapshot = dict(session.collected)
            session.pending_confirmation = True
            session.pending_intent = intent
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


marketing_conversation_agent = MarketingConversationAgent()
