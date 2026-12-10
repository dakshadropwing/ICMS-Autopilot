"""Payment Agent for UniEx Express.

Reachable by both authenticated customers (their own shipments) and staff
(any shipment in their tenant) — the same dual-audience split
`app/api/payments.py`'s own routes already have. The model only ever
classifies intent and extracts a shipment reference (`PaymentExtraction`);
every real number/status comes from the registered tools in
`app/ai/tools/payment_tools.py` and `app/ai/tools/support_tools.py`, which
themselves only ever read real, persisted fields or call the real,
authoritative `payment_service.create_order` — this agent never computes a
payment status, never decides a payment succeeded, and has no tool that
could mark a shipment paid or touch gateway signature verification at all.

`wallet_balance` is a second read-only intent added alongside the three
reference-scoped ones: unlike `payment_status`/`invoice_detail`/
`ledger_summary`, it never needs (or accepts) a shipment reference — it
always reads the caller's own wallet, mirroring `GET /api/wallet/balance`
exactly via `app/ai/tools/payment_tools.py::get_wallet_balance`.

`mark_paid_request` is handled by always refusing honestly — there is no
tool call behind it. `create_payment_order` is the one mutating action, and
is gated to the shipment's own customer only (mirroring
`payment_service.create_order`'s own ownership filter exactly): a staff
caller gets an honest explanation rather than a silent failure or an
invented workaround. Like `booking_agent.py`, it requires an explicit
propose-then-confirm turn before calling the tool, and once this session has
created a real order it is reported back on any further message rather than
calling `create_payment_order` again — session-level idempotency, the same
pattern `booking_agent.py` and `pickup_conversation_agent.py` already use.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import PAYMENT_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import PaymentExtraction

logger = logging.getLogger("icms.ai.agents.payment_agent")

# Mirrors app/api/pricing.py::_STAFF_ROLES — only used here to word the
# ledger-summary/invoice reply slightly differently for staff vs a customer;
# the actual data scoping is enforced inside the tools themselves regardless
# of what this agent does or doesn't check.
STAFF_ROLES = ("superadmin", "admin", "finance", "operations")


class PaymentSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.pending_confirmation: bool = False
        self.confirmed_snapshot: Optional[Dict[str, Any]] = None
        self.order_result: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[PaymentExtraction]:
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
        return PaymentExtraction(**data)
    except ValidationError as e:
        logger.warning("Payment extraction output failed schema validation: %s", e)
        return None


class PaymentAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("payment_agent", PaymentSession)

    def get_or_create_session(self, session_id: str) -> PaymentSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> PaymentSession:
        session = PaymentSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.confirmed_snapshot = state.get("confirmed_snapshot")
        session.order_result = state.get("order_result")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}, "pending_confirmation": False, "confirmed_snapshot": None, "order_result": None}
        return {
            "collected": dict(session.collected),
            "pending_confirmation": session.pending_confirmation,
            "confirmed_snapshot": dict(session.confirmed_snapshot) if session.confirmed_snapshot else None,
            "order_result": dict(session.order_result) if session.order_result else None,
        }

    @sync_agent_session
    async def handle_message(
        self, message: str, session_id: str, tenant_id: int, user_id: int, role: str,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)

        if session.order_result:
            r = session.order_result
            reply = (
                f"A payment order for {r['booking_number']} is already in progress "
                f"({r['currency']} {r['amount'] / 100:.2f}, order {r['order_id']}) — "
                "use that to complete payment; I won't create another one for this conversation."
            )
            return {"status": "action_taken", "reply": reply, "missing_fields": [], "newly_created": False, **r}

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = PAYMENT_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=400,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase, including the shipment reference?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if extraction.intent == "mark_paid_request":
            reply = (
                "I can't mark a shipment as paid or confirm a payment myself — only a real, "
                "verified Razorpay payment (checkout, or a staff member's own manual mark-paid "
                "action with the real reference) can do that. I can check the real payment status "
                "for you, though."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if extraction.reference:
            session.collected["reference"] = extraction.reference

        if session.pending_confirmation and extraction.confirmation_intent in ("confirm", "cancel"):
            # Still inside an active propose-then-confirm flow for the one
            # mutating intent this agent has — a fresh per-turn intent guess
            # must never hijack a real confirm/cancel signal. Without this, a
            # terse confirmation reply that the model mis-classifies as
            # "payment_status"/"invoice_detail"/"ledger_summary" (even with
            # confirmation_intent correctly set) would get routed to a
            # read-only branch instead of executing/cancelling the pending
            # payment order — the same bug already found and fixed in
            # Pickup/QA-Exception/Marketing's identical intent-pinning shape.
            intent = "create_payment_order"
        else:
            intent = extraction.intent
        if intent == "unclear":
            if re.search(r"\b(?:refund|charged twice|double charge|duplicate)\b", clean_input, re.IGNORECASE):
                reply = (
                    "I cannot approve or issue an immediate refund automatically. Let's verify the real payment/transaction "
                    "record first — share your booking number (e.g., ICMS-...) and our support team can review any duplicate charge or refund request."
                )
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["reference"]}
            if session.pending_confirmation:
                intent = "create_payment_order"
            elif not session.collected.get("reference"):
                reply = (
                    "I can check a shipment's payment status or invoice details, give you a billing "
                    "summary, check your wallet balance, or start a payment for an unpaid shipment. "
                    "What do you need?"
                )
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": []}
            else:
                intent = "payment_status"

        # --- Wallet balance — never tied to a shipment reference, always the
        # caller's own wallet (mirrors GET /api/wallet/balance exactly; there
        # is no "whose wallet" concept, unlike the reference-scoped intents
        # below). Available to both customers and staff, same as the real
        # route — a staff caller simply sees their own wallet, same as
        # anyone else, since this system has no separate staff-wallet model.
        if intent == "wallet_balance":
            result = await tool_registry.execute_tool(
                "get_wallet_balance", {"tenant_id": tenant_id, "user_id": user_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = "I couldn't check your wallet right now — please try again shortly."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            reply = f"Your wallet balance is {data['currency']} {data['balance']:.2f}."
            recent = data.get("recent_transactions") or []
            if recent:
                items = "; ".join(
                    f"{t['transaction_type'].replace('_', ' ')} {data['currency']} {abs(t['amount']):.2f}"
                    for t in recent[:3]
                )
                reply += f" Recent activity: {items}."
            else:
                reply += " No transactions yet."
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # --- Read-only intents, available to both customers and staff ------
        if intent in ("payment_status", "invoice_detail", "ledger_summary"):
            if intent != "ledger_summary" and not session.collected.get("reference"):
                reply = extraction.follow_up_question or "Which shipment (booking number, AWB, or id)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["reference"]}

            if intent == "payment_status":
                result = await tool_registry.execute_tool(
                    "get_payment_status",
                    {"reference": session.collected["reference"], "tenant_id": tenant_id, "user_id": user_id},
                )
                data = result.get("result") or {}
                if not data.get("found"):
                    reply = f"I couldn't find a shipment matching '{session.collected['reference']}' on this account."
                    session.add_message("assistant", reply)
                    return {"status": "invalid_input", "reply": reply, "missing_fields": []}
                reply = f"{data['booking_number']}: payment status is **{data['payment_status']}**"
                if data.get("total_price"):
                    reply += f" (total: INR {data['total_price']:.2f})"
                reply += "."
                if re.search(r"\b(?:charged twice|double charge|duplicate)\b", clean_input, re.IGNORECASE):
                    reply += (
                        " Notice: our backend records a single invoice state above — if your bank statement shows two debits, "
                        "I cannot reverse charges automatically; please raise a billing dispute support ticket with the Razorpay/UTR reference."
                    )
                session.add_message("assistant", reply)
                return {
                    "status": "ok", "reply": reply, "shipment_id": data.get("shipment_id"),
                    "booking_number": data.get("booking_number"), "payment_status": data.get("payment_status"),
                    "total_price": data.get("total_price"), "missing_fields": [],
                }

            if intent == "invoice_detail":
                result = await tool_registry.execute_tool(
                    "get_payment_and_invoice_details",
                    {"booking_number": session.collected["reference"], "tenant_id": tenant_id, "user_id": user_id},
                )
                data = result.get("result") or {}
                if not data.get("found"):
                    reply = f"I couldn't find a shipment matching '{session.collected['reference']}' on this account."
                    session.add_message("assistant", reply)
                    return {"status": "invalid_input", "reply": reply, "missing_fields": []}
                reply = (
                    f"{data['booking_number']}: payment status **{data['payment_status']}**, "
                    f"total INR {data['total_price']:.2f}" if data.get("total_price") else
                    f"{data['booking_number']}: payment status **{data['payment_status']}**"
                )
                if data.get("payment_id"):
                    reply += f", payment reference {data['payment_id']}"
                reply += "."
                session.add_message("assistant", reply)
                return {
                    "status": "ok", "reply": reply, "booking_number": data.get("booking_number"),
                    "payment_status": data.get("payment_status"), "total_price": data.get("total_price"),
                    "missing_fields": [],
                }

            # ledger_summary — tool itself force-scopes a customer caller to
            # their own records regardless of what this agent passes.
            result = await tool_registry.execute_tool(
                "get_payment_ledger_summary",
                {"tenant_id": tenant_id, "user_id": user_id, "booking_number": session.collected.get("reference")},
            )
            data = result.get("result") or {}
            if not data.get("success"):
                reply = data.get("error") or "No billing records found."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            reply = (
                f"{data['shipment_count']} shipment(s), total billed INR {data['total_billed']:.2f}. "
                f"{sum(1 for i in data['items'] if i['payment_pending'])} still pending payment."
            )
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        # --- Mutating, confirm-gated, customer-only intent ------------------
        if intent == "create_payment_order":
            if role in STAFF_ROLES:
                reply = (
                    "Creating a payment order is a customer self-service action for their own "
                    "shipment — I can't do this on a customer's behalf. They can request it here "
                    "themselves, or use the booking payment flow."
                )
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": []}

            if not session.collected.get("reference"):
                reply = extraction.follow_up_question or "Which shipment would you like to pay for?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["reference"]}

            if session.pending_confirmation:
                if session.collected != session.confirmed_snapshot:
                    session.pending_confirmation = False
                    session.confirmed_snapshot = None
                elif extraction.confirmation_intent == "cancel":
                    session.pending_confirmation = False
                    session.confirmed_snapshot = None
                    reply = "No problem, I won't start that payment."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "missing_fields": []}
                elif extraction.confirmation_intent == "confirm":
                    result = await tool_registry.execute_tool(
                        "create_payment_order",
                        {"reference": session.collected["reference"], "customer_id": user_id, "tenant_id": tenant_id},
                    )
                    data = result.get("result") or {}
                    if not data.get("success"):
                        reply = f"Couldn't start that payment: {data.get('error') or 'unknown error.'}"
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "missing_fields": []}

                    session.order_result = {
                        "order_id": data["order_id"], "amount": data["amount"], "currency": data["currency"],
                        "booking_number": data["booking_number"], "shipment_id": data.get("shipment_id"),
                    }
                    session.pending_confirmation = False
                    session.confirmed_snapshot = None
                    reply = (
                        f"Payment order created for {data['booking_number']}: {data['currency']} "
                        f"{data['amount'] / 100:.2f}. Complete checkout with order id {data['order_id']}."
                    )
                    session.add_message("assistant", reply)
                    return {
                        "status": "action_taken", "reply": reply, "booking_number": data.get("booking_number"),
                        "shipment_id": data.get("shipment_id"), "order_id": data.get("order_id"),
                        "missing_fields": [], "newly_created": True,
                    }
                else:
                    pass  # ambiguous — fall through to re-show the same summary

                if session.pending_confirmation:
                    reply = (
                        f"Sorry, I didn't catch a clear yes or no. Shall I start a payment for "
                        f"{session.collected['reference']}?"
                    )
                    session.add_message("assistant", reply)
                    return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            # First time (or re-entered after a changed reference) — check
            # the real current status before proposing anything.
            status_check = await tool_registry.execute_tool(
                "get_payment_status",
                {"reference": session.collected["reference"], "tenant_id": tenant_id, "user_id": user_id},
            )
            status_data = status_check.get("result") or {}
            if not status_data.get("found"):
                reply = f"I couldn't find a shipment matching '{session.collected['reference']}' on this account."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            if status_data.get("payment_status") == "paid":
                reply = f"{status_data['booking_number']} is already paid — no payment needed."
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": []}

            session.confirmed_snapshot = dict(session.collected)
            session.pending_confirmation = True
            notice = ""
            if re.search(r"\b(?:partial|part payment|50%|installment|rest later|only\s+(?:inr|rs\.?|₹)?\s*\d+)\b", clean_input, re.IGNORECASE):
                notice += "Note: Partial payments are not supported on Razorpay checkout — the full INR invoice amount is required. "
            if re.search(r"\b(?:usd|eur|euros?|gbp|dollars?|pounds?)\b|\$|€|£", clean_input, re.IGNORECASE):
                notice += "Note: UniEx processes and settles all payments strictly in INR rather than USD/foreign currency. "
            reply = (
                f"{notice}{status_data['booking_number']}: INR {status_data.get('total_price') or 0:.2f} due. "
                "Shall I start a payment order now?"
            )
            session.add_message("assistant", reply)
            return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


payment_agent = PaymentAgent()
