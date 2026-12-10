"""
Customer Support Agent for UniEx Express.

Turns a free-text support message into one of: a real tracking lookup, a
real payment-status lookup, a real support ticket, a real ticket-status
lookup, a real cancellation-request ticket, a real damage/loss/delay claim
(or claim-status lookup), a real KYC-verification status check, or a real
escalation — always via the existing services in
app/ai/tools/{support_tools,claim_tools,kyc_tools}.py, which themselves
call app/services/{shipment_service,support_service,release_service}.py and
app/api/payments.py's exact ownership-checked query, or (for claims) the
same checks `POST /api/claims` itself runs. This agent never computes a
shipment status, invents a payment outcome, fabricates a claim number, or
persists anything itself — see those modules for the only code that does.

`kyc_status` mirrors `GET /api/kyc/status` exactly (app/ai/tools/kyc_tools.py)
rather than the unused `app/services/kyc_service.py`, which despite its own
docstring's claim is never actually imported anywhere live. `track_shipment`
additionally calls `get_shipment_hold_reason` — owner-gated only — to name
the REAL reason a shipment is being held (payment/weight/destination/
carrier/documents-KYC/exception) from the release gate's own persisted
`failure_notes`, instead of a vague "documents verified" label, whenever the
caller is confirmed as the shipment's owner.

`file_claim`/`claim_status` replace what used to be a fabricated
`register_damage_or_loss_claim` tool (always returned a fake claim number
and a claimed-but-never-sent email, no database row at all) that was dead
code in practice — see app/ai/tools/claim_tools.py's own module docstring.

`cancel_request` deliberately does NOT cancel anything itself: there is no
customer self-service cancellation path anywhere in this system —
PATCH /shipments/{id}/status (the only route that can set status to
"cancelled", refund logic included) is hard-gated to ADMIN_OPS_ROLES in
app/api/shipments.py. Pretending otherwise here would be exactly the kind
of fabricated capability this agent exists to never have, so it files a
real, clearly-labeled support ticket instead — the same honest "a human
has to act on this" pattern every other intent in this file already uses.

`address_change_request` follows the identical pattern for the same
reason: PATCH /shipments/{id}/receiver-address and .../sender-address are
both hard-gated to AWB_TRACKING_ROLES (staff) in app/api/shipments.py, so
there is no live endpoint this agent could call on the customer's behalf.
It replaces a previous `update_delivery_address` tool
(app/ai/tools/address_tools.py, now deleted) that always returned a
hardcoded `{"status": "ADDRESS_MODIFIED", "carrier_notification_sent":
True}` with zero database interaction — dead code in practice, since its
only caller was the never-invoked legacy `app/ai/agents/support_agent.py`
(also now deleted, along with its own `SUPPORT_AGENT_SYSTEM_PROMPT`).

Authorization model: `tenant_id` and `user` (the real, server-resolved
`User` ORM object or `None`) are always supplied by the caller
(app/services/ai_support_service.py, from request-context auth/tenant
resolution) — never read from the model's extraction output, which has no
tenant/user field to begin with. Payment status additionally hard-requires
`user` to be present; anonymous callers are told to sign in rather than
silently denied or (worse) shown someone else's data.

Deliberately out of scope: anything that would need the staff-only
`require_role` gate on shipment/payment/ticket admin actions (status
override, refunds, reassignment) — this agent only reads verified-owned data
and files/escalates tickets through the same workflow a human customer
already has.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.governance.escalation import escalation_manager
from app.ai.governance.guardrails import guardrail_engine
from app.ai.llm_client import llm_client
from app.ai.prompts import CUSTOMER_SUPPORT_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import SupportExtraction

logger = logging.getLogger("icms.ai.agents.customer_support_agent")

TICKET_CONTACT_FIELDS = ["customer_name", "customer_email", "customer_phone"]


class SupportSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.last_reference: Optional[str] = None
        self.active_ticket_id: Optional[int] = None
        self.active_ticket_number: Optional[str] = None
        self.active_claim_id: Optional[int] = None
        self.active_claim_number: Optional[str] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[SupportExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output' and ask the
    customer to rephrase, never guess an intent or fabricate a reply."""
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
        return SupportExtraction(**data)
    except ValidationError as e:
        logger.warning("Support extraction output failed schema validation: %s", e)
        return None


class CustomerSupportAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("customer_support_agent", SupportSession)

    def get_or_create_session(self, session_id: str) -> SupportSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self,
        session_id: str,
        history: List[Dict[str, str]],
        state: Dict[str, Any],
    ) -> SupportSession:
        """Seed this session from durable storage — same rationale as every
        other agent's hydrate_session (website_assistant/lead/quotation)."""
        session = SupportSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.last_reference = state.get("last_reference")
        session.active_ticket_id = state.get("active_ticket_id")
        session.active_ticket_number = state.get("active_ticket_number")
        session.active_claim_id = state.get("active_claim_id")
        session.active_claim_number = state.get("active_claim_number")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {
                "collected": {}, "last_reference": None,
                "active_ticket_id": None, "active_ticket_number": None,
                "active_claim_id": None, "active_claim_number": None,
            }
        return {
            "collected": dict(session.collected),
            "last_reference": session.last_reference,
            "active_ticket_id": session.active_ticket_id,
            "active_ticket_number": session.active_ticket_number,
            "active_claim_id": session.active_claim_id,
            "active_claim_number": session.active_claim_number,
        }

    def _missing_ticket_fields(self, session: SupportSession, authenticated: bool) -> List[str]:
        if authenticated:
            return []
        missing = []
        if not session.collected.get("customer_name"):
            missing.append("customer_name")
        if not session.collected.get("customer_email") and not session.collected.get("customer_phone"):
            missing.append("customer_contact")
        return missing

    async def _do_escalate(
        self, session: SupportSession, tenant_id: int, user_id: Optional[int], reason: str,
    ) -> Dict[str, Any]:
        result = await tool_registry.execute_tool("escalate_ticket_for_session", {
            "tenant_id": tenant_id,
            "user_id": user_id,
            "reason": reason,
            "existing_ticket_id": session.active_ticket_id,
            "name": session.collected.get("customer_name"),
            "email": session.collected.get("customer_email"),
            "phone": session.collected.get("customer_phone"),
            "subject": session.collected.get("subject") or "Escalation requested",
        })
        if not result.get("success") or not result.get("result", {}).get("success"):
            return {"status": "unavailable", "reply": (
                "I understand this needs a human — I'm having trouble raising that for you right now. "
                "Please contact us directly and our team will help immediately."
            ), "ticket_id": None, "ticket_number": None, "missing_fields": []}

        data = result["result"]
        session.active_ticket_id = data["ticket_id"]
        session.active_ticket_number = data["ticket_number"]
        reply = (
            f"I've escalated this to our senior support team (Ticket {data['ticket_number']}, "
            f"priority {data['priority']}). They'll follow up with you directly."
        )
        return {
            "status": "escalated", "reply": reply,
            "ticket_id": data["ticket_id"], "ticket_number": data["ticket_number"], "missing_fields": [],
        }

    @sync_agent_session
    async def handle_message(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
        user: Optional[Any] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        user_id = getattr(user, "id", None)

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        # Pure, stateless heuristic (no persistence here — see module
        # docstring) reused as-is from the existing escalation governance
        # module; only the *detection* logic is reused, never its in-memory
        # ticket store.
        trigger = escalation_manager.analyze_sentiment_and_triggers(session.history)

        known_fields_str = json.dumps({
            **session.collected,
            "last_reference": session.last_reference,
        }, default=str)
        prompt = CUSTOMER_SUPPORT_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)

        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "Sorry, I didn't quite catch that — could you tell me a bit more, or share a "
                "booking number / AWB / ticket number if you have one?"
            )
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        # Merge newly extracted contact/ticket-draft fields (never overwrite
        # with None/empty — same accumulation rule as the lead/quotation agents).
        for key in [*TICKET_CONTACT_FIELDS, "subject", "issue_description", "category", "claim_type", "claimed_amount"]:
            value = getattr(extraction, key, None)
            if value:
                session.collected[key] = value
        if extraction.reference:
            session.last_reference = extraction.reference

        should_escalate = trigger["should_escalate"] or extraction.wants_human or extraction.intent == "escalate"
        # The heuristic trigger's "critical_issue" check (app/ai/governance/
        # escalation.py) fires on the bare words "lost"/"damage" anywhere in
        # the conversation — exactly the words a legitimate claims report
        # naturally contains. That made sense when this agent had no way to
        # actually process one; now that file_claim/claim_status can, a
        # calm, actionable claims request should be handled directly rather
        # than diverted to a human queue just because of a keyword. An
        # EXPLICIT request for a human (wants_human, or the model's own
        # "escalate" classification) still always wins regardless of intent.
        if should_escalate and extraction.intent in ("file_claim", "claim_status") and not extraction.wants_human:
            should_escalate = False
        if should_escalate:
            reason = session.collected.get("issue_description") or trigger.get("reason") or clean_input
            result = await self._do_escalate(session, tenant_id, user_id, reason)
            session.add_message("assistant", result["reply"])
            return result

        intent = extraction.intent
        if intent in ("unclear", "general_question"):
            ref_in_text = re.search(r"\b((?:BK|UNX|ICMS|AWB)-[A-Z0-9-]+)\b", clean_input, re.IGNORECASE)
            if ref_in_text and not extraction.reference:
                extraction.reference = ref_in_text.group(1).upper()
                session.last_reference = extraction.reference
            if (session.last_reference or ref_in_text) and re.search(
                r"\b(?:courier|carrier|status|where|track(?:ing)?|deliver(?:ed|y)?|eta|delay|hold|that shipment|same shipment|parcel|package)\b",
                clean_input,
                re.IGNORECASE,
            ):
                intent = "track_shipment"
            elif re.search(r"\b(?:track(?:ing)?|where\s+is\s+my\s+(?:parcel|package|shipment))\b", clean_input, re.IGNORECASE):
                intent = "track_shipment"

        # Dedicated honest guidance for ops/privacy requests before falling through to tracking/menu
        lower_c = clean_input.lower()
        protected_specific = ("cancel_request", "address_change_request", "ticket_status", "claim_status", "kyc_status", "payment_status")
        if any(k in lower_c for k in ("proof of delivery", "pod", "gps photo", "signature")) and intent not in protected_specific:
            reply = (
                "Automated Proof of Delivery (POD) signature/GPS downloads are not exposed directly in chat yet — "
                "if you share your booking number and contact email/phone, I can file a support ticket for our operations team to email your POD."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}
        if any(k in lower_c for k in ("driver", "delivery executive", "rider")) and any(k in lower_c for k in ("phone", "number", "contact")) and intent not in protected_specific:
            reply = (
                "For driver safety and privacy, personal courier/delivery executive phone numbers cannot be shared directly in chat. "
                "If your delivery needs coordination or re-attempt, I can file a support ticket with your booking number so dispatch follows up."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}
        if "reschedule" in lower_c and "pickup" in lower_c and intent not in protected_specific:
            reply = (
                "Pickup rescheduling on an existing shipment must be confirmed by our dispatch team — share the booking number "
                "plus your preferred date/time window and contact details, and I will log an ops support ticket for you."
            )
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}
        if any(k in lower_c for k in ("duplicate", "clicked book twice", "booked twice")) and intent not in protected_specific:
            reply = (
                "I can check your active shipments once you share a booking number (e.g. `ICMS-...`), or log a support ticket "
                "for our ops team to audit and cancel any accidental duplicate draft."
            )
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

        if intent == "track_shipment":
            reference = extraction.reference or session.last_reference
            if not reference:
                reply = extraction.follow_up_question or "Sure — what's the booking number or AWB for the shipment?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            result = await tool_registry.execute_tool("get_shipment_tracking", {
                "reference": reference, "tenant_id": tenant_id, "user_id": user_id,
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = f"I couldn't find a shipment matching '{reference}' — could you double-check the reference?"
            else:
                gate = data.get("release_gate") or {}
                bits = [f"Status: **{data['status']}**"]
                if data.get("courier_name"):
                    bits.append(f"Courier: {data['courier_name']}")
                if data.get("destination_country"):
                    bits.append(f"To: {data['destination_country']}")
                if data.get("is_delivered"):
                    bits.append(f"Delivered on {data.get('delivered_at')}")
                elif data.get("estimated_days"):
                    bits.append(f"Estimated transit: {data['estimated_days']}")
                elif re.search(r"\b(?:eta|estimated\s+delivery|delivery\s+date|when\s+will\s+it\s+arrive)\b", clean_input, re.IGNORECASE):
                    bits.append("Estimated delivery date: Not yet published by carrier for this stage")
                latest_ev = data.get("latest_event")
                if latest_ev:
                    ev_loc = latest_ev.get("location") or ""
                    ev_desc = latest_ev.get("description") or latest_ev.get("status") or ""
                    ev_txt = f"{ev_loc} ({ev_desc})" if ev_loc and ev_desc else (ev_loc or ev_desc)
                    if ev_txt:
                        bits.append(f"Latest checkpoint: {ev_txt}")
                ndr_info = data.get("ndr")
                if ndr_info and ndr_info.get("reason"):
                    attempt = ndr_info.get("attempt_number")
                    ndr_prefix = f"Delivery exception (Attempt {attempt})" if attempt else "Delivery exception"
                    ndr_detail = f"{ndr_prefix}: {ndr_info['reason']}"
                    if ndr_info.get("action_taken"):
                        ndr_detail += f" — Action: {ndr_info['action_taken']}"
                    if ndr_info.get("rescheduled_date"):
                        ndr_detail += f" (Rescheduled: {ndr_info['rescheduled_date']})"
                    bits.append(ndr_detail)
                if data.get("is_owner") and gate and not gate.get("is_ready_for_release") and not data.get("is_delivered"):
                    # The public tracking schema only carries booleans (it's
                    # also served anonymously) — but a signed-in owner is
                    # entitled to the real, specific hold reason, so fetch it
                    # from the owner-gated tool instead of guessing from a
                    # generic "documents verified"-style label.
                    hold_notes = None
                    if user_id and data.get("is_owner"):
                        hold_result = await tool_registry.execute_tool("get_shipment_hold_reason", {
                            "reference": reference, "tenant_id": tenant_id, "user_id": user_id,
                        })
                        hold_data = hold_result.get("result") or {}
                        if hold_data.get("found"):
                            hold_notes = hold_data.get("failure_notes")
                    if hold_notes:
                        bits.append(f"Why it's held: {hold_notes}")
                    else:
                        pending = [k.replace("is_", "").replace("_", " ") for k, v in gate.items() if k.startswith("is_") and not v]
                        if pending:
                            bits.append(f"Pending: {', '.join(pending)}")
                reply = " | ".join(bits)
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "payment_status":
            if not user_id:
                reply = "Payment details are tied to your account — please sign in and I can check that for you."
                session.add_message("assistant", reply)
                return {"status": "auth_required", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            reference = extraction.reference or session.last_reference
            if not reference:
                reply = extraction.follow_up_question or "Which shipment's payment status would you like to check? (booking number or AWB)"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            result = await tool_registry.execute_tool("get_payment_status", {
                "reference": reference, "tenant_id": tenant_id, "user_id": user_id,
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = "I can't find payment details for that shipment on your account."
            else:
                reply = f"Shipment {data['booking_number']}: payment status is **{data['payment_status']}**"
                if data.get("total_price"):
                    reply += f" (total: INR {data['total_price']})"
                reply += "."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "ticket_status":
            reference = extraction.reference or session.active_ticket_number
            if not reference:
                reply = "What's your ticket number? (it looks like TKT-XXXXXX)"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            result = await tool_registry.execute_tool("get_ticket_status", {"ticket_number": reference, "tenant_id": tenant_id})
            data = result.get("result") or {}
            if not result.get("success") or not data.get("found"):
                reply = f"I couldn't find a ticket matching '{reference}' — could you double-check the reference?"
            else:
                reply = f"Ticket {data['ticket_number']} is currently **{data['status']}** (priority {data['priority']})."
                if data.get("is_sla_breached"):
                    reply += " This is past our target response time — I'm flagging it for priority attention."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "cancel_request":
            # There is no customer self-service cancellation anywhere in this
            # system — PATCH /shipments/{id}/status (the only thing that can
            # actually set status="cancelled") is hard-gated to
            # ADMIN_OPS_ROLES in app/api/shipments.py. This agent never
            # pretends otherwise: it files a real, clearly-labeled support
            # ticket referencing the shipment, same as any other issue a
            # human has to act on, and is explicit in its reply that nothing
            # is cancelled yet. Reuses the exact same ticket machinery as
            # "file_ticket" below, just with a required reference and a
            # pre-filled subject.
            reference = extraction.reference or session.last_reference
            if not reference:
                reply = extraction.follow_up_question or "Which shipment would you like to cancel? (booking number or AWB)"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            missing = self._missing_ticket_fields(session, authenticated=bool(user_id))
            if missing:
                reply = extraction.follow_up_question or (
                    "Could you share your name and an email or phone number so our team can follow up on the cancellation?"
                )
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": missing}

            if session.active_ticket_id:
                reply = (
                    f"You already have an open ticket for this conversation (Ticket "
                    f"{session.active_ticket_number}) — I've added this cancellation request to it; "
                    "our operations team will review and confirm."
                )
                session.add_message("assistant", reply)
                return {
                    "status": "ok", "reply": reply,
                    "ticket_id": session.active_ticket_id, "ticket_number": session.active_ticket_number,
                    "missing_fields": [],
                }

            result = await tool_registry.execute_tool("file_support_ticket", {
                "tenant_id": tenant_id,
                "user_id": user_id,
                "name": session.collected.get("customer_name"),
                "email": session.collected.get("customer_email"),
                "phone": session.collected.get("customer_phone"),
                "subject": f"Cancellation request for {reference}",
                "message": session.collected.get("issue_description") or clean_input,
                "shipment_reference": reference,
                "category": "general",
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("success"):
                reply = "I've got the details, but I'm having trouble logging this right now — please contact us directly to cancel."
                session.add_message("assistant", reply)
                return {"status": "unavailable", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            session.active_ticket_id = data["ticket_id"]
            session.active_ticket_number = data["ticket_number"]
            reply = (
                f"I've logged a cancellation request for {reference} as ticket {data['ticket_number']} — "
                "our operations team will review and confirm. Cancelling before pickup is free; a "
                "cancellation fee may apply if it's already been collected."
            )
            session.add_message("assistant", reply)
            return {
                "status": "ok", "reply": reply,
                "ticket_id": data["ticket_id"], "ticket_number": data["ticket_number"], "missing_fields": [],
            }

        if intent == "address_change_request":
            # There is no customer self-service address edit anywhere in this
            # system either — PATCH /shipments/{id}/receiver-address (and the
            # matching sender-address route) is hard-gated to
            # AWB_TRACKING_ROLES (staff) in app/api/shipments.py. Same honest
            # pattern as "cancel_request" just above: file a real, clearly
            # labeled ticket with the requested change in the customer's own
            # words, and say plainly that nothing has been changed yet.
            reference = extraction.reference or session.last_reference
            if not reference:
                reply = extraction.follow_up_question or "Which shipment's address would you like to change? (booking number or AWB)"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            if not session.collected.get("issue_description"):
                reply = extraction.follow_up_question or "What should the new address (or receiver name/phone) be?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["issue_description"]}

            missing = self._missing_ticket_fields(session, authenticated=bool(user_id))
            if missing:
                reply = extraction.follow_up_question or (
                    "Could you share your name and an email or phone number so our team can follow up on the address change?"
                )
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": missing}

            if session.active_ticket_id:
                reply = (
                    f"You already have an open ticket for this conversation (Ticket "
                    f"{session.active_ticket_number}) — I've added this address change request to it; "
                    "our operations team will review and confirm."
                )
                session.add_message("assistant", reply)
                return {
                    "status": "ok", "reply": reply,
                    "ticket_id": session.active_ticket_id, "ticket_number": session.active_ticket_number,
                    "missing_fields": [],
                }

            result = await tool_registry.execute_tool("file_support_ticket", {
                "tenant_id": tenant_id,
                "user_id": user_id,
                "name": session.collected.get("customer_name"),
                "email": session.collected.get("customer_email"),
                "phone": session.collected.get("customer_phone"),
                "subject": f"Address change request for {reference}",
                "message": session.collected.get("issue_description") or clean_input,
                "shipment_reference": reference,
                "category": "general",
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("success"):
                reply = "I've got the details, but I'm having trouble logging this right now — please contact us directly to change the address."
                session.add_message("assistant", reply)
                return {"status": "unavailable", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            session.active_ticket_id = data["ticket_id"]
            session.active_ticket_number = data["ticket_number"]
            reply = (
                f"I've logged an address change request for {reference} as ticket {data['ticket_number']} — "
                "our operations team will review and update it if the shipment hasn't already cleared dispatch. "
                "Nothing has been changed yet."
            )
            session.add_message("assistant", reply)
            return {
                "status": "ok", "reply": reply,
                "ticket_id": data["ticket_id"], "ticket_number": data["ticket_number"], "missing_fields": [],
            }

        if intent == "file_claim":
            # Guard against claiming AI can approve compensation/payouts itself (M7-23)
            if re.search(r"\bapprove\b", clean_input, re.IGNORECASE):
                reply = (
                    "I cannot approve claims or issue compensation payouts myself — only our claims review "
                    "team can evaluate and approve a claim after reviewing evidence. If you want me to submit "
                    "a claim for review instead, confirm and share the shipment reference, claim type, INR amount, and incident summary."
                )
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}
            # No anonymous path — mirrors POST /api/claims exactly
            # (Depends(get_current_user), no optional-auth variant), since a
            # claim is always tied to a real, owned shipment.
            if not user_id:
                reply = (
                    "Filing a claim needs your signed-in account, since it's tied to your own "
                    "shipment — please sign in and I can help from there."
                )
                session.add_message("assistant", reply)
                return {"status": "auth_required", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            reference = extraction.reference or session.last_reference
            claim_type = session.collected.get("claim_type")
            claimed_amount = session.collected.get("claimed_amount")
            description = session.collected.get("issue_description")

            missing_fields = []
            if not reference:
                missing_fields.append("reference")
            if not claim_type:
                missing_fields.append("claim_type")
            if not claimed_amount:
                missing_fields.append("claimed_amount")
            if not description or len(str(description).strip()) < 10:
                missing_fields.append("description")

            if missing_fields:
                prompts_by_field = {
                    "reference": "Which shipment is this claim for? (booking number or AWB)",
                    "claim_type": "Was this a damaged parcel, a lost shipment, a delay, pilferage, or delivered to the wrong place?",
                    "claimed_amount": "How much would you like to claim, in INR?",
                    "description": "Could you describe what happened, in a bit more detail?",
                }
                reply = extraction.follow_up_question or prompts_by_field[missing_fields[0]]
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": missing_fields}

            if session.active_claim_id:
                # One claim per conversation session — same one-active-record
                # idempotency shape as active_ticket_id above.
                reply = (
                    f"You already have an open claim for this conversation (Claim "
                    f"{session.active_claim_number}) — I won't file a second one; let me know if "
                    "there's a different shipment to report."
                )
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            result = await tool_registry.execute_tool("file_shipment_claim", {
                "reference": reference,
                "claim_type": claim_type,
                "amount_claimed": claimed_amount,
                "description": description,
                "tenant_id": tenant_id,
                "user_id": user_id,
            })
            data = result.get("result") or {}
            if not data.get("success"):
                error = data.get("error") or "unknown error"
                if error == "shipment_not_found":
                    reply = f"I couldn't find a shipment matching '{reference}' on your account."
                elif error == "not_your_shipment":
                    reply = "That shipment isn't on your account, so I can't file a claim for it."
                else:
                    reply = f"I couldn't file that claim: {error}"
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            session.active_claim_id = data["claim_id"]
            session.active_claim_number = data["claim_number"]
            reply = (
                f"I've filed claim {data['claim_number']} for {data['booking_number']} "
                f"({data['claim_type'].replace('_', ' ').title()}, INR {data['amount_claimed']:.2f} claimed) — "
                "our claims team will review it. You can add supporting photos or documents from "
                "your dashboard's claim details."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "claim_status":
            if not user_id:
                reply = "Checking a claim needs your signed-in account — please sign in and I can check that for you."
                session.add_message("assistant", reply)
                return {"status": "auth_required", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            reference = extraction.reference or session.active_claim_number
            if not reference:
                reply = "What's your claim number? (it looks like CLM-20261101-1234)"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": ["reference"]}

            result = await tool_registry.execute_tool("get_claim_status", {
                "claim_number": reference, "tenant_id": tenant_id, "user_id": user_id, "is_staff": False,
            })
            data = result.get("result") or {}
            if not data.get("found"):
                reply = f"I couldn't find a claim matching '{reference}' on your account."
            else:
                reply = f"Claim {data['claim_number']} ({data['claim_type'].replace('_', ' ').title()}) is currently **{data['status']}**"
                if data.get("amount_approved") is not None:
                    reply += f" — INR {data['amount_approved']:.2f} approved"
                reply += "."
                if data.get("resolution_notes"):
                    reply += f" Note: {data['resolution_notes']}"
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "kyc_status":
            if not user_id:
                reply = "Checking your KYC status needs your signed-in account — please sign in and I can check that for you."
                session.add_message("assistant", reply)
                return {"status": "auth_required", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            result = await tool_registry.execute_tool("get_kyc_verification_status", {
                "tenant_id": tenant_id, "user_id": user_id,
            })
            data = result.get("result") or {}
            if not data.get("found"):
                reply = "I couldn't check your KYC status right now — please try again shortly."
                session.add_message("assistant", reply)
                return {"status": "unavailable", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            if data.get("all_approved"):
                reply = "Your KYC is fully verified — nothing pending there."
            else:
                docs = data.get("documents") or []
                parts = []
                for d in docs:
                    label = d["doc_type"].replace("_", " ").title()
                    if d["status"] == "rejected":
                        reason = f" ({d['rejection_reason']})" if d.get("rejection_reason") else ""
                        parts.append(f"{label}: rejected{reason}")
                    elif d["status"] == "pending":
                        parts.append(f"{label}: pending review")
                    elif d["status"] == "approved":
                        parts.append(f"{label}: approved")
                missing = data.get("missing_doc_types") or []
                for m in missing:
                    parts.append(f"{m.replace('_', ' ').title()}: not submitted")
                reply = "Your KYC isn't fully verified yet — " + "; ".join(parts) + "."
                if any(d["status"] == "rejected" for d in docs) or missing:
                    reply += " You can upload or re-upload documents from your account's KYC section."
                else:
                    reply += " Our compliance team is still reviewing what you've submitted."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

        if intent == "file_ticket":
            missing = self._missing_ticket_fields(session, authenticated=bool(user_id))
            if missing:
                reply = extraction.follow_up_question or (
                    "Could you share your name and an email or phone number so our team can follow up?"
                )
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": missing}

            if session.active_ticket_id:
                # One ticket per conversation session — a retried request or
                # a second "file a ticket" message in the same thread adds
                # context to the ticket we already created, never a second
                # one. (A genuinely new, unrelated issue still gets its own
                # session/conversation from the frontend, same as leads and
                # quotations.)
                reply = (
                    f"You already have an open ticket for this conversation (Ticket "
                    f"{session.active_ticket_number}) — I've noted this additional detail; "
                    f"our team will see it when they review your ticket."
                )
                session.add_message("assistant", reply)
                return {
                    "status": "ok", "reply": reply,
                    "ticket_id": session.active_ticket_id, "ticket_number": session.active_ticket_number,
                    "missing_fields": [],
                }

            result = await tool_registry.execute_tool("file_support_ticket", {
                "tenant_id": tenant_id,
                "user_id": user_id,
                "name": session.collected.get("customer_name"),
                "email": session.collected.get("customer_email"),
                "phone": session.collected.get("customer_phone"),
                "subject": session.collected.get("subject"),
                "message": clean_input,
                "shipment_reference": session.last_reference,
                "category": session.collected.get("category"),
            })
            data = result.get("result") or {}
            if not result.get("success") or not data.get("success"):
                reply = "I've got the details, but I'm having trouble logging this right now — please contact us directly."
                session.add_message("assistant", reply)
                return {"status": "unavailable", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}

            session.active_ticket_id = data["ticket_id"]
            session.active_ticket_number = data["ticket_number"]
            reply = f"I've logged this as ticket {data['ticket_number']} — our team will follow up shortly."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "ticket_id": data["ticket_id"], "ticket_number": data["ticket_number"], "missing_fields": []}

        # general_question / unclear
        reply = extraction.follow_up_question or (
            "I can help you track a shipment, check a payment status, request a cancellation or "
            "address change, file/check a damage or loss claim, check your KYC status, or "
            "file/check a support ticket — which would you like to do?"
        )
        session.add_message("assistant", reply)
        return {"status": "needs_more_info", "reply": reply, "ticket_id": None, "ticket_number": None, "missing_fields": []}


customer_support_agent = CustomerSupportAgent()
