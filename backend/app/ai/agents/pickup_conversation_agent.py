"""Pickup Agent (conversational) — completes the pickup-management surface
for staff: real status lookups, conversational rescheduling, manual
executive assignment, and a pass-through to the existing, already-safe
auto-assignment tool. Distinct from `app.ai.agents.pickup_agent.PickupAgent`
(the existing, untouched, stateless NDR-failure classifier used only by the
evaluation benchmark harness — no DB access, no tool calls, left exactly as
found) and distinct from `operations_agent`'s own `assign_pickup` intent
(which this agent reuses as-is via the same `trigger_pickup_auto_assignment`
tool, never reimplementing it).

Like `operations_agent.py`, this agent never decides anything itself — the
model only classifies intent and extracts fields (`PickupExtraction`); every
real check (state transition, KYC, sender address, rider eligibility, tenant
match) lives in the registered tools (`app/ai/tools/pickup_tools.py`), which
this agent's own Python code calls only after an explicit staff
confirmation for the two mutating actions (reschedule, manual assignment).
Auto-assignment needs no confirmation step — it is already idempotent and
can never override an existing assignment (`force=False`, enforced inside
the tool itself), the same invariant `operations_agent.py` already relies on.

Mirrors `app/ai/agents/booking_agent.py`'s propose-then-confirm session
shape for the two mutating intents: a changed field after a summary was
shown always invalidates the pending confirmation, and an ambiguous or
missing `confirmation_intent` never executes anything.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import PICKUP_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import PickupExtraction

logger = logging.getLogger("icms.ai.agents.pickup_conversation_agent")

_MUTATING_INTENTS = {"reschedule_pickup", "assign_pickup_executive"}


class PickupSession:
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


def _parse_extraction(raw_text: str) -> Optional[PickupExtraction]:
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
        return PickupExtraction(**data)
    except ValidationError as e:
        logger.warning("Pickup extraction output failed schema validation: %s", e)
        return None


class PickupConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("pickup_agent", PickupSession)

    def get_or_create_session(self, session_id: str) -> PickupSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> PickupSession:
        session = PickupSession(session_id)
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
        if intent == "reschedule_pickup":
            return [f for f in ("reference", "new_date", "new_slot", "reason") if not collected.get(f)]
        if intent == "assign_pickup_executive":
            return [f for f in ("reference", "executive_reference") if not collected.get(f)]
        return [f for f in ("reference",) if not collected.get(f)]

    def _summary_for(self, intent: str, collected: Dict[str, Any]) -> str:
        if intent == "reschedule_pickup":
            return (
                f"Reschedule pickup for {collected['reference']} to {collected['new_date']} "
                f"({collected['new_slot']}). Reason: {collected['reason']}.\n\nShall I go ahead?"
            )
        return (
            f"Assign pickup executive '{collected['executive_reference']}' to {collected['reference']}.\n\n"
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
        prompt = PICKUP_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=500,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase, including the shipment reference?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        # An unrelated new intent abandons any stale pending confirmation
        # rather than trying to reinterpret it as a confirm/cancel of the
        # old one.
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
                "I can help with pickups — check a shipment's pickup status, reschedule a pickup, "
                "manually assign an executive, or auto-assign the nearest available one. What do you need?"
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
            # "confirm") would silently fall through past the confirm/cancel
            # dispatch below and get treated as a brand-new request instead
            # of executing the pending action — the exact bug this guards.
            intent = session.pending_intent
        elif extraction.intent != "unclear":
            intent = extraction.intent
        elif session.collected.get("new_date") or session.collected.get("reason"):
            intent = "reschedule_pickup"
        elif session.collected.get("executive_reference"):
            intent = "assign_pickup_executive"
        else:
            intent = "pickup_status"

        # --- Read-only: pickup status -----------------------------------
        if intent == "pickup_status":
            missing = self._missing_for("pickup_status", session.collected)
            if missing:
                reply = extraction.follow_up_question or "Which shipment (booking number, AWB, or id)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            result = await tool_registry.execute_tool(
                "get_pickup_details", {"reference": session.collected["reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find a shipment matching '{session.collected['reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            hist_res = await tool_registry.execute_tool(
                "get_pickup_failure_history", {"reference": session.collected["reference"], "tenant_id": tenant_id},
            )
            hist_data = hist_res.get("result") or {}
            failures = hist_data.get("total_attempts") or 0

            reply = (
                f"{data['booking_number']}: status '{data['status']}', pickup "
                f"{data.get('pickup_date') or 'not yet scheduled'} ({data.get('pickup_slot') or 'no slot set'}), "
                f"executive: {data.get('assigned_rider') or 'unassigned'}"
                + (f" ({data['assignment_pending_reason']})" if data.get("assignment_pending_reason") else "")
                + (f", prior pickup failure/reschedule events: {failures}" if failures else "")
                + "."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "shipment_id": data.get("shipment_id"), "missing_fields": []}

        # --- Already-safe, idempotent auto-assignment --------------------
        if intent == "auto_assign":
            missing = self._missing_for("pickup_status", session.collected)
            if missing:
                reply = extraction.follow_up_question or "Which shipment should I auto-assign a pickup executive to?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            result = await tool_registry.execute_tool(
                "trigger_pickup_auto_assignment",
                {"reference": session.collected["reference"], "tenant_id": tenant_id, "actor_user_id": actor_user_id},
            )
            data = result.get("result") or {}
            if not data.get("success"):
                reply = f"Couldn't auto-assign: {data.get('error') or 'shipment not found.'}"
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            if data.get("already_assigned"):
                reply = f"'{session.collected['reference']}' already has a pickup executive assigned ({data.get('rider_name') or 'unknown'}) — no change made."
            elif data.get("rider_name"):
                reply = f"Assigned pickup executive {data['rider_name']} to '{session.collected['reference']}'."
            else:
                reply = f"No eligible pickup executive available right now: {data.get('reason')}"
            session.collected = {}
            session.add_message("assistant", reply)
            return {"status": "action_taken", "reply": reply, "missing_fields": []}

        # --- Mutating, confirm-gated intents ------------------------------
        if intent in _MUTATING_INTENTS:
            missing = self._missing_for(intent, session.collected)
            if missing:
                reply = extraction.follow_up_question or f"Could you share the {missing[0].replace('_', ' ')}?"
                if intent == "reschedule_pickup" and "new_slot" in missing and session.collected.get("reference"):
                    pickup_info = await tool_registry.execute_tool(
                        "get_pickup_details", {"reference": session.collected["reference"], "tenant_id": tenant_id},
                    )
                    pincode = ((pickup_info.get("result") or {}).get("sender_pincode") or "").strip()
                    if pincode:
                        slots_res = await tool_registry.execute_tool(
                            "get_available_pickup_slots",
                            {"pincode": pincode, "target_date": session.collected.get("new_date")},
                        )
                        slots = (slots_res.get("result") or {}).get("available_slots") or []
                        if slots:
                            reply += f" Available slots for {pincode}: {', '.join(slots)}."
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
                    tool_name = "reschedule_pickup" if intent == "reschedule_pickup" else "assign_pickup_executive"
                    if intent == "reschedule_pickup":
                        args = {
                            "tenant_id": tenant_id,
                            "reference": session.collected["reference"],
                            "new_date": session.collected["new_date"],
                            "new_slot": session.collected["new_slot"],
                            "reason": session.collected["reason"],
                        }
                    else:
                        args = {
                            "tenant_id": tenant_id,
                            "reference": session.collected["reference"],
                            "executive_reference": session.collected["executive_reference"],
                        }
                    result = await tool_registry.execute_tool(tool_name, args)
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = f"Couldn't complete that: {data.get('error') or 'unknown error.'} Could you correct the detail in question?"
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "missing_fields": []}

                    session.pending_confirmation = False
                    session.pending_intent = None
                    session.confirmed_snapshot = None
                    session.collected = {}
                    if intent == "reschedule_pickup":
                        reply = (
                            f"Pickup for {data['booking_number']} rescheduled to {data['pickup_date']} "
                            f"({data['pickup_slot']})." if not data.get("idempotent")
                            else f"Pickup for {data['booking_number']} is already set to {data['pickup_date']} ({data['pickup_slot']}) — no change needed."
                        )
                    else:
                        reply = (
                            f"{data['executive_name']} assigned to {args.get('reference')}."
                            if not data.get("idempotent")
                            else f"{data['executive_name']} is already assigned to this shipment — no change needed."
                        )
                    session.add_message("assistant", reply)
                    return {"status": "action_taken", "reply": reply, "shipment_id": data.get("shipment_id"), "missing_fields": []}

                # Ambiguous or missing confirmation_intent — never act on it.
                summary = self._summary_for(intent, session.collected)
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            # First time all fields are present — show the summary and wait.
            summary = self._summary_for(intent, session.collected)
            session.confirmed_snapshot = dict(session.collected)
            session.pending_confirmation = True
            session.pending_intent = intent
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do with this pickup — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


pickup_conversation_agent = PickupConversationAgent()
