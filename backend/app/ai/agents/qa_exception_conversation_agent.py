"""QA / Exception Agent (conversational) — completes the exception-management
surface for staff: real list/detail lookups over `Exception_`, AI-assisted
read-only triage prioritization, and conversational assign/escalate/resolve.
Distinct from `app.ai.agents.qa_exception_agent.QAExceptionAgent` (the
existing, untouched, stateless incident-classifier used by
`app.ai.tools.exception_tools.run_exception_triage` — no DB access itself,
left exactly as found).

Like `pickup_conversation_agent.py`, this agent never decides anything
itself — the model only classifies intent and extracts fields
(`QAExceptionExtraction`); every real check (current exception status,
assignee/escalation-target eligibility, high-impact resolution approval,
release-gate re-validation) lives in the registered tools
(`app/ai/tools/exception_tools.py`), which this agent's own Python code
calls only after an explicit staff confirmation for the three mutating
intents (assign, escalate, resolve). `list_exceptions`/`exception_detail`/
`triage_summary` are read-only and need no confirmation — triage is always
advisory, never a mutation.

Mirrors `pickup_conversation_agent.py`'s propose-then-confirm session shape:
a changed field after a summary was shown always invalidates the pending
confirmation, and an ambiguous or missing `confirmation_intent` never
executes anything.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import QA_EXCEPTION_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import QAExceptionExtraction

logger = logging.getLogger("icms.ai.agents.qa_exception_conversation_agent")

_MUTATING_INTENTS = {"assign_exception", "escalate_exception", "resolve_exception"}


class QAExceptionSession:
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


def _parse_extraction(raw_text: str) -> Optional[QAExceptionExtraction]:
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
        return QAExceptionExtraction(**data)
    except ValidationError as e:
        logger.warning("QA Exception extraction output failed schema validation: %s", e)
        return None


class QAExceptionConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("qa_exception_agent", QAExceptionSession)

    def get_or_create_session(self, session_id: str) -> QAExceptionSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> QAExceptionSession:
        session = QAExceptionSession(session_id)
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
        if intent == "assign_exception":
            return [f for f in ("reference", "target_staff_reference") if not collected.get(f)]
        if intent == "escalate_exception":
            return [f for f in ("reference", "target_staff_reference", "reason") if not collected.get(f)]
        if intent == "resolve_exception":
            return [f for f in ("reference", "resolution_note") if not collected.get(f)]
        if intent == "exception_detail":
            return [f for f in ("reference",) if not collected.get(f)]
        return []

    def _summary_for(self, intent: str, collected: Dict[str, Any]) -> str:
        if intent == "assign_exception":
            return (
                f"Assign exception {collected['reference']} to {collected['target_staff_reference']}.\n\n"
                "Shall I go ahead?"
            )
        if intent == "escalate_exception":
            return (
                f"Escalate exception {collected['reference']} to {collected['target_staff_reference']}. "
                f"Reason: {collected['reason']}.\n\nShall I go ahead?"
            )
        return (
            f"Resolve exception {collected['reference']} with note: \"{collected['resolution_note']}\".\n\n"
            "Shall I go ahead?"
        )

    @sync_agent_session
    async def handle_message(
        self, message: str, session_id: str, tenant_id: int, actor_user_id: int,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = QA_EXCEPTION_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=500,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase, including the exception or shipment reference?"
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
                "I can help with operational exceptions — list open exceptions, look up one's detail, "
                "run AI-assisted triage, or assign/escalate/resolve one. What do you need?"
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
            # "confirm") would get routed to the wrong intent's
            # missing-fields check instead of executing the pending action —
            # the exact bug this guards (observed live: a pending
            # assign_exception confirm got mis-routed to resolve_exception
            # and asked for a resolution note instead of assigning).
            intent = session.pending_intent
        elif extraction.intent != "unclear":
            intent = extraction.intent
        elif session.pending_intent:
            intent = session.pending_intent
        else:
            intent = "list_exceptions"

        # --- Read-only: list open exceptions ------------------------------
        if intent == "list_exceptions":
            result = await tool_registry.execute_tool(
                "list_open_exceptions",
                {"tenant_id": tenant_id, "severity": session.collected.get("severity_filter")},
            )
            data = result.get("result") or {}
            rows = data.get("exceptions") or []
            if not rows:
                reply = "No open exceptions right now" + (
                    f" at severity '{session.collected.get('severity_filter')}'." if session.collected.get("severity_filter") else "."
                )
            else:
                lines = [f"#{r['id']} [{r['severity']}] {r['title']}" for r in rows[:10]]
                reply = f"{data['count']} open exception(s):\n" + "\n".join(lines)
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # --- Read-only: exception detail -----------------------------------
        if intent == "exception_detail":
            missing = self._missing_for("exception_detail", session.collected)
            if missing:
                reply = extraction.follow_up_question or "Which exception or shipment (id, booking number, or AWB)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            result = await tool_registry.execute_tool(
                "get_exception_detail", {"reference": session.collected["reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find an exception matching '{session.collected['reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            reply = (
                f"#{data['id']} [{data['severity']}/{data['status']}] {data['title']} "
                f"(shipment {data.get('booking_number') or data.get('shipment_id') or 'n/a'}). "
                f"{data.get('detail') or ''}"
            ).strip()
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "exception_id": data.get("id"), "missing_fields": []}

        # --- Read-only: AI-assisted triage, never a mutation ----------------
        if intent == "triage_summary":
            result = await tool_registry.execute_tool("run_exception_triage", {"tenant_id": tenant_id})
            data = result.get("result") or {}
            incidents = data.get("incidents") or []
            top = incidents[:5]
            lines = [f"{i['priority_level']} [{i['severity']}] {i['title']} — {i['remediation_action']}" for i in top]
            reply = (data.get("executive_summary") or "No open anomalies detected.")
            if lines:
                reply += "\n\n" + "\n".join(lines)
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # --- Mutating, confirm-gated intents ------------------------------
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
                    reply = "No problem, I've cancelled that — no changes made."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    if intent == "assign_exception":
                        args = {
                            "reference": session.collected["reference"],
                            "assignee_reference": session.collected["target_staff_reference"],
                            "tenant_id": tenant_id, "actor_user_id": actor_user_id,
                        }
                        tool_name = "assign_exception"
                    elif intent == "escalate_exception":
                        args = {
                            "reference": session.collected["reference"],
                            "escalate_to_reference": session.collected["target_staff_reference"],
                            "reason": session.collected["reason"],
                            "tenant_id": tenant_id, "actor_user_id": actor_user_id,
                        }
                        tool_name = "escalate_exception"
                    else:
                        args = {
                            "reference": session.collected["reference"],
                            "resolution_note": session.collected["resolution_note"],
                            "tenant_id": tenant_id, "actor_user_id": actor_user_id,
                        }
                        tool_name = "resolve_exception"

                    result = await tool_registry.execute_tool(tool_name, args)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = f"Couldn't complete that: {data.get('error') or 'unknown error.'} Could you correct the detail in question?"
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "missing_fields": []}

                    exception_id = data.get("exception_id")
                    session.pending_confirmation = False
                    session.pending_intent = None
                    session.confirmed_snapshot = None
                    session.collected = {}

                    if intent == "assign_exception":
                        reply = f"Exception #{exception_id} assigned."
                    elif intent == "escalate_exception":
                        reply = f"Exception #{exception_id} escalated (severity now '{data.get('severity')}')."
                    else:
                        if data.get("already_resolved"):
                            reply = f"Exception #{exception_id} was already resolved — no change made."
                        else:
                            gate_ready = data.get("release_gate_ready")
                            reply = f"Exception #{exception_id} resolved."
                            if gate_ready is not None:
                                reply += (
                                    " The linked shipment's release gate now passes — it's ready for release."
                                    if gate_ready
                                    else " The linked shipment still has other release-gate conditions unmet, so it remains held."
                                )
                    session.add_message("assistant", reply)
                    return {"status": "action_taken", "reply": reply, "exception_id": exception_id, "missing_fields": []}

                summary = self._summary_for(intent, session.collected)
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            summary = self._summary_for(intent, session.collected)
            session.confirmed_snapshot = dict(session.collected)
            session.pending_confirmation = True
            session.pending_intent = intent
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do with this exception — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


qa_exception_conversation_agent = QAExceptionConversationAgent()
