"""
Operations & Shipment Agent for UniEx Express — INTERNAL, STAFF-ONLY.

This agent is never reachable anonymously and never exposed through the
public customer-facing assistant (see app/api/ai_operations.py's hard
`require_role` gate — there is no optional-auth path here, unlike Agents
1-4). It turns a free-text operations question into one of: a real shipment
operations summary, a real release-readiness check, a real NDR
classification/recommendation, a real (idempotent) pickup auto-assignment,
or a real internal notification flagging a shipment for review — always via
app/ai/tools/operations_tools.py, which itself calls the real
shipment_service/release_service functions. This agent never computes a
shipment status, a release decision, or an NDR outcome itself.

Deliberately out of scope (see operations_tools.py's module docstring for
the full reasoning): any direct `shipment.status` write, NDR logging, POD
submission, manifest dispatch, carrier booking, or release-gate override.
Those stay exactly where they are today — in the existing, role-gated
admin/field endpoints — because the master instructions classify
shipment-release overrides and similar actions as RED (management-approval
only), and because several of those existing endpoints already bypass the
codebase's own `validate_status_transition` state machine; exposing them
through a conversational AI surface would make that gap worse, not better.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import OPERATIONS_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore
from app.schemas.ai import OperationsExtraction

logger = logging.getLogger("icms.ai.agents.operations_agent")


class OperationsSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.last_reference: Optional[str] = None
        self.pending_confirmation: bool = False
        self.pending_intent: Optional[str] = None
        self.pending_payload: Optional[Dict[str, Any]] = None
        self.pending_confirmation_record: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[OperationsExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output', never a guessed
    shipment reference or fabricated operational fact."""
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
        return OperationsExtraction(**data)
    except ValidationError as e:
        logger.warning("Operations extraction output failed schema validation: %s", e)
        return None


_GATE_LABELS = {
    "is_payment_verified": "payment not verified",
    "is_weight_verified": "weight not verified",
    "is_destination_valid": "destination not serviceable",
    "is_carrier_assigned": "no carrier/AWB assigned",
    "is_documents_verified": "documents pending",
    "is_no_exception_hold": "open exception hold",
}


class OperationsAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("operations_agent", OperationsSession)

    def get_or_create_session(self, session_id: str) -> OperationsSession:
        return self._sessions.get_or_create(session_id)

    @staticmethod
    def _clear_pending(session: OperationsSession) -> None:
        session.pending_confirmation = False
        session.pending_intent = None
        session.pending_payload = None
        session.pending_confirmation_record = None

    @staticmethod
    def _summary_for(intent: str, payload: Dict[str, Any]) -> str:
        ref = payload.get("reference")
        if intent == "assign_pickup":
            return (
                f"**Preview — Assign Pickup Executive**\n"
                f"- Shipment: **{ref}**\n"
                f"Reply `Yes, confirm` to trigger automatic pickup executive assignment, or `Cancel` to abort."
            )
        return (
            f"**Preview — Flag Shipment for Review**\n"
            f"- Shipment: **{ref}**\n"
            f"- Note: {payload.get('note')}\n"
            f"Reply `Yes, confirm` to notify operations staff, or `Cancel` to abort."
        )

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> OperationsSession:
        session = OperationsSession(session_id)
        session.history = list(history)
        session.last_reference = state.get("last_reference")
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.pending_intent = state.get("pending_intent")
        session.pending_payload = state.get("pending_payload")
        session.pending_confirmation_record = state.get("pending_confirmation_record")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {
                "last_reference": None,
                "pending_confirmation": False,
                "pending_intent": None,
                "pending_payload": None,
                "pending_confirmation_record": None,
            }
        return {
            "last_reference": session.last_reference,
            "pending_confirmation": session.pending_confirmation,
            "pending_intent": session.pending_intent,
            "pending_payload": session.pending_payload,
            "pending_confirmation_record": session.pending_confirmation_record,
        }

    async def handle_message(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
        actor_user_id: int,
        default_reference: Optional[str] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        try:
            return await self._handle_message_inner(
                message=message,
                session_id=session_id,
                session=session,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
                default_reference=default_reference,
            )
        finally:
            self._sessions.save(session_id, session)

    async def _handle_message_inner(
        self,
        *,
        message: str,
        session_id: str,
        session: OperationsSession,
        tenant_id: int,
        actor_user_id: int,
        default_reference: Optional[str] = None,
    ) -> Dict[str, Any]:
        if default_reference and not session.last_reference:
            session.last_reference = default_reference

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps({"last_reference": session.last_reference}, default=str)
        prompt = OPERATIONS_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )

        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "I didn't catch that — could you share the booking number, AWB, or shipment id?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "shipment_id": None, "missing_fields": []}

        if extraction.reference:
            session.last_reference = extraction.reference

        # An unrelated read-only query abandons any stale pending write confirmation.
        if (
            session.pending_confirmation
            and extraction.confirmation_intent is None
            and extraction.intent in ("shipment_status", "release_readiness", "ndr_classification")
        ):
            self._clear_pending(session)

        reference = extraction.reference or session.last_reference
        intent = session.pending_intent if (session.pending_confirmation and session.pending_intent) else extraction.intent

        # Handle two-phase confirmation resolution for mutating actions before any write.
        if session.pending_confirmation and session.pending_intent in ("assign_pickup", "flag_for_review"):
            pending_intent = session.pending_intent
            payload = dict(session.pending_payload or {})
            if extraction.confirmation_intent == "cancel":
                self._clear_pending(session)
                reply = "Cancelled — no operational change was made."
                session.add_message("assistant", reply)
                return {"status": "cancelled", "reply": reply, "shipment_id": None, "missing_fields": []}

            if extraction.confirmation_intent != "confirm":
                reply = "Sorry, I didn't catch a clear yes or no.\n\n" + self._summary_for(pending_intent, payload)
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "shipment_id": None, "missing_fields": []}

            ok, reason = validate_pending_confirmation(
                session.pending_confirmation_record,
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="operations_agent",
                action=pending_intent,
                payload=payload,
            )
            if not ok:
                self._clear_pending(session)
                reply = reason or "Confirmation verification failed — please restate your request."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "shipment_id": None, "missing_fields": []}

            session.pending_confirmation_record = mark_confirmation_consumed(session.pending_confirmation_record)
            self._clear_pending(session)

            if pending_intent == "assign_pickup":
                result = await tool_registry.execute_tool("trigger_pickup_auto_assignment", {
                    "reference": payload["reference"], "tenant_id": tenant_id, "actor_user_id": actor_user_id,
                })
                data = result.get("result") or {}
                if not result.get("success") or data.get("found") is False:
                    reply = f"I couldn't find a shipment matching '{payload['reference']}', or assignment failed."
                    session.add_message("assistant", reply)
                    return {"status": "unavailable", "reply": reply, "shipment_id": None, "missing_fields": []}

                if data.get("already_assigned"):
                    reply = f"'{payload['reference']}' already has a pickup executive assigned ({data.get('rider_name') or 'unknown'}) — no change made."
                elif data.get("rider_name"):
                    reply = f"Assigned pickup executive **{data['rider_name']}** to '{payload['reference']}'."
                else:
                    reply = f"No eligible pickup executive available for '{payload['reference']}' right now: {data.get('reason')}"
                session.add_message("assistant", reply)
                return {"status": "action_taken", "reply": reply, "shipment_id": None, "missing_fields": []}

            # pending_intent == "flag_for_review"
            result = await tool_registry.execute_tool("create_operational_flag", {
                "reference": payload["reference"], "tenant_id": tenant_id, "note": payload["note"], "actor_user_id": actor_user_id,
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("success"):
                reply = f"I couldn't flag '{payload['reference']}' — {data.get('error') or 'no operations staff found for this tenant'}."
                session.add_message("assistant", reply)
                return {"status": "unavailable", "reply": reply, "shipment_id": None, "missing_fields": []}
            reply = f"Flagged '{payload['reference']}' for review — notified {data['notified_count']} operations staff member(s)."
            session.add_message("assistant", reply)
            return {"status": "action_taken", "reply": reply, "shipment_id": None, "missing_fields": []}

        if intent in ("shipment_status", "release_readiness", "ndr_classification", "assign_pickup", "flag_for_review") and not reference:
            reply = extraction.follow_up_question or "Which shipment? (booking number, AWB, or shipment id)"
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "shipment_id": None, "missing_fields": ["reference"]}

        if intent == "shipment_status":
            result = await tool_registry.execute_tool("get_shipment_operations_summary", {"reference": reference, "tenant_id": tenant_id})
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = f"I couldn't find a shipment matching '{reference}' in this tenant."
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "shipment_id": None, "missing_fields": []}

            bits = [f"**{data['booking_number']}** — status: **{data['status']}**"]
            if data.get("courier_name"):
                bits.append(f"Carrier: {data['courier_name']}")
            if data.get("assigned_rider"):
                bits.append(f"Rider: {data['assigned_rider']}")
            elif data.get("assignment_pending_reason"):
                bits.append(f"Pickup pending: {data['assignment_pending_reason']}")
            if data["open_exceptions"]:
                bits.append(f"{len(data['open_exceptions'])} open exception(s): " + ", ".join(e["type"] for e in data["open_exceptions"]))
            gate = data["release_gate"]
            bits.append("Ready for release" if gate["is_ready_for_release"] else "NOT ready for release")
            reply = " | ".join(bits)
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "shipment_id": data["shipment_id"], "missing_fields": []}

        if intent == "release_readiness":
            result = await tool_registry.execute_tool("get_shipment_operations_summary", {"reference": reference, "tenant_id": tenant_id})
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = f"I couldn't find a shipment matching '{reference}' in this tenant."
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "shipment_id": None, "missing_fields": []}

            gate = data["release_gate"]
            if gate["is_ready_for_release"]:
                reply = f"**{data['booking_number']}** is ready for release — all 6 conditions pass."
            else:
                blockers = [label for key, label in _GATE_LABELS.items() if not gate.get(key)]
                reply = f"**{data['booking_number']}** is NOT ready for release. Blocked by: {', '.join(blockers)}."
                if gate.get("failure_notes"):
                    reply += f" ({gate['failure_notes']})"
                if gate.get("is_overridden"):
                    reply += " Note: this gate has been manually overridden."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "shipment_id": data["shipment_id"], "missing_fields": []}

        if intent == "ndr_classification":
            result = await tool_registry.execute_tool("classify_ndr_and_recommend_action", {"reference": reference, "tenant_id": tenant_id})
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = f"I couldn't find a shipment matching '{reference}' in this tenant."
            elif not data.get("has_ndr"):
                reply = f"No NDR has been logged for '{reference}'."
            else:
                reply = (
                    f"Attempt #{data['latest_attempt_number']} ({data['attempt_count']} total): "
                    f"reason **{data['latest_reason']}**, last action **{data['latest_action_taken']}**. "
                    f"Recommended next step: **{data['recommended_next_action']}** "
                    f"(staff judgment required — this is a suggestion, not an automatic action)."
                )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "shipment_id": None, "missing_fields": []}

        if intent in ("assign_pickup", "flag_for_review"):
            payload = {"reference": reference}
            if intent == "flag_for_review":
                payload["note"] = extraction.note or clean_input
            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="operations_agent",
                action=intent,
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = intent
            session.pending_payload = payload
            reply = self._summary_for(intent, payload)
            session.add_message("assistant", reply)
            return {"status": "needs_confirmation", "reply": reply, "shipment_id": None, "missing_fields": []}

        # unclear
        reply = extraction.follow_up_question or (
            "I can check a shipment's status, release-readiness, NDR history, trigger pickup "
            "auto-assignment, or flag a shipment for review — which would you like?"
        )
        session.add_message("assistant", reply)
        return {"status": "needs_more_info", "reply": reply, "shipment_id": None, "missing_fields": []}


operations_agent = OperationsAgent()
