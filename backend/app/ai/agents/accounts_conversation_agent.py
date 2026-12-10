"""Accounts Agent (conversational) — completes the existing, pure
`app.ai.agents.accounts_agent.AccountsAgent` billing-analysis engine by
wiring it to real, tenant-scoped financial data instead of caller-supplied
`ledger_entries`.

Read-only, staff-only, no confirmation flow — there is nothing to confirm
because there is nothing to mutate. Every real number comes from
`app/ai/tools/payment_tools.py`'s `get_customer_account_summary` (which
itself builds verified `ledger_entries` from real `Shipment` rows before
handing them to the untouched, existing `AccountsAgent.audit_customer_ledger`)
and `get_invoice_status` (a direct, read-only query against the real
`Invoice` model). Invoice confirmation/reopening/editing stay exclusively in
`app/api/admin_invoices.py` — this agent has no tool that could perform any
of those actions.

UniEx has no general ledger or double-entry accounting system. This agent
never claims otherwise: a `ledger_reconciliation_request` intent is always
answered with an honest refusal, and every real response explicitly carries
`is_general_ledger=False`.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import ACCOUNTS_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import AccountsExtraction

logger = logging.getLogger("icms.ai.agents.accounts_conversation_agent")

_LEDGER_REFUSAL = (
    "UniEx doesn't have a general ledger or double-entry accounting system — I can't produce "
    "journal entries, a trial balance, or a formal reconciliation. What I can give you is a real "
    "billing/payment summary derived from shipment and invoice records (outstanding balance, aging, "
    "overdue status) — would that help?"
)


class AccountsSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[AccountsExtraction]:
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
        return AccountsExtraction(**data)
    except ValidationError as e:
        logger.warning("Accounts extraction output failed schema validation: %s", e)
        return None


class AccountsConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("accounts_agent", AccountsSession)

    def get_or_create_session(self, session_id: str) -> AccountsSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> AccountsSession:
        session = AccountsSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}}
        return {"collected": dict(session.collected)}

    @sync_agent_session
    async def handle_message(self, message: str, session_id: str, tenant_id: int) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = ACCOUNTS_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=400,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — could you rephrase, including the customer or shipment reference?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if extraction.customer_reference:
            session.collected["customer_reference"] = extraction.customer_reference
        if extraction.reference:
            session.collected["reference"] = extraction.reference

        intent = extraction.intent
        if intent == "unclear":
            if session.collected.get("customer_reference"):
                intent = "account_summary"
            elif session.collected.get("reference"):
                intent = "invoice_status"
            else:
                reply = (
                    "I can give you a customer's billing/payment summary, or check a specific "
                    "shipment's invoice status. Which do you need, and for whom?"
                )
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "ledger_reconciliation_request":
            session.add_message("assistant", _LEDGER_REFUSAL)
            return {"status": "ok", "reply": _LEDGER_REFUSAL, "missing_fields": [], "is_general_ledger": False}

        if intent == "account_summary":
            if not session.collected.get("customer_reference"):
                reply = extraction.follow_up_question or "Which customer (id, email, or phone)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["customer_reference"]}

            result = await tool_registry.execute_tool(
                "get_customer_account_summary",
                {"customer_reference": session.collected["customer_reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = data.get("error") or f"No account records found for '{session.collected['customer_reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}

            aging = data.get("aging_summary") or {}
            overdue_bits = ", ".join(f"{k.replace('_', ' ')}: INR {v:,.2f}" for k, v in aging.items() if v)
            reply = (
                f"{data['shipment_count']} shipment(s) on file. Total billed INR {data['total_billed']:,.2f}, "
                f"paid INR {data['total_paid']:,.2f}, outstanding INR {data['total_outstanding']:,.2f}."
            )
            if overdue_bits:
                reply += f" Aging: {overdue_bits}."
            if data.get("anomalies"):
                reply += f" {len(data['anomalies'])} anomaly(ies) flagged for review."
            reply += (
                " (This is a shipment-billing summary, not a general ledger or formal reconciliation — "
                "UniEx has no such system.)"
            )
            session.add_message("assistant", reply)
            return {
                "status": "ok", "reply": reply,
                "total_billed": data.get("total_billed"), "total_outstanding": data.get("total_outstanding"),
                "is_general_ledger": False, "missing_fields": [],
            }

        if intent == "invoice_status":
            if not session.collected.get("reference"):
                reply = extraction.follow_up_question or "Which shipment (booking number, AWB, or id)?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": ["reference"]}

            result = await tool_registry.execute_tool(
                "get_invoice_status", {"reference": session.collected["reference"], "tenant_id": tenant_id},
            )
            data = result.get("result") or {}
            if not data.get("found"):
                reply = data.get("error") or f"Shipment not found for '{session.collected['reference']}'."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "reply": reply, "missing_fields": []}
            if not data.get("has_invoice"):
                reply = f"{data['booking_number']} has no Performa Invoice yet."
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": [], "is_general_ledger": False}

            reply = (
                f"{data['booking_number']}: invoice {data['invoice_number']} is **{data['status']}**"
                + (f", total INR {data['grand_total']:,.2f}" if data.get("grand_total") else "")
                + "."
            )
            session.add_message("assistant", reply)
            return {
                "status": "ok", "reply": reply, "invoice_status": data.get("status"),
                "is_general_ledger": False, "missing_fields": [],
            }

        reply = "I'm not sure what you'd like me to look up — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


accounts_conversation_agent = AccountsConversationAgent()
