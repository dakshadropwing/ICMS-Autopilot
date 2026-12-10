"""Vendor/Carrier Performance Agent (conversational) — wires the existing,
untouched `app.ai.agents.vendor_agent.VendorAgent` scorecard logic to real,
persisted carrier performance data instead of caller-supplied dicts.

Read-only, staff-only, no confirmation flow — there is nothing to mutate.
Every real number comes from
`app/ai/tools/vendor_tools.py::get_carrier_performance_scorecard`, which
itself delegates to `app/services/carrier_performance_service.py` — the only
place real `Shipment`/`ProofOfDelivery`/`VendorBill` data is queried.

Financial masking: `VendorAgent.audit_vendor_performance` already masks
overbilled/tariff-overcharge detail for non-financial roles at compute time
(the persisted snapshot always stores the real, unmasked figures, computed
once with full visibility). This agent re-applies that same masking rule at
reply time, based on the ACTUAL viewing staff member's role — never trusting
a role the model might extract or infer.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import VENDOR_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import VendorExtraction

logger = logging.getLogger("icms.ai.agents.vendor_conversation_agent")

# Mirrors VendorAgent.audit_vendor_performance's own is_financial_role check.
_FINANCIAL_ROLES = ("superadmin", "finance")

_DEFAULT_PERIOD_DAYS = 30


class VendorSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[VendorExtraction]:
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
        return VendorExtraction(**data)
    except ValidationError as e:
        logger.warning("Vendor extraction output failed schema validation: %s", e)
        return None


class VendorConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("vendor_agent", VendorSession)

    def get_or_create_session(self, session_id: str) -> VendorSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> VendorSession:
        session = VendorSession(session_id)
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
    async def handle_message(
        self, message: str, session_id: str, tenant_id: int, actor_user_id: int, actor_role: str,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = VENDOR_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=300,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — which carrier's performance would you like to see?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        if extraction.vendor_reference:
            session.collected["vendor_reference"] = extraction.vendor_reference
        if extraction.period_days:
            session.collected["period_days"] = extraction.period_days

        intent = extraction.intent
        if intent == "unclear":
            if session.collected.get("vendor_reference"):
                intent = "performance_scorecard"
            else:
                reply = "I can pull a real performance scorecard (on-time rate, transit time, billing summary) for any carrier — which one?"
                session.add_message("assistant", reply)
                return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent != "performance_scorecard":
            reply = "I'm not sure what you'd like me to look up — could you clarify?"
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if not session.collected.get("vendor_reference"):
            reply = extraction.follow_up_question or "Which carrier (code or name)?"
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "missing_fields": ["vendor_reference"]}

        period_days = session.collected.get("period_days") or _DEFAULT_PERIOD_DAYS
        result = await tool_registry.execute_tool(
            "get_carrier_performance_scorecard",
            {
                "vendor_reference": session.collected["vendor_reference"], "tenant_id": tenant_id,
                "period_days": period_days, "actor_user_id": actor_user_id,
            },
        )
        data = result.get("result") or {}
        if not data.get("found"):
            reply = data.get("error") or f"No carrier matching '{session.collected['vendor_reference']}'."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        is_financial = actor_role in _FINANCIAL_ROLES

        if data.get("on_time_eligible_count", 0) == 0:
            reply = (
                f"Insufficient evidence for {data['vendor_name']} ({data['period_start']} to {data['period_end']}): "
                f"{data['total_shipments']} shipment(s) found, but none have both a confirmed delivery and a real "
                "promised delivery date to measure on-time performance against — no rate can be honestly reported."
            )
            session.add_message("assistant", reply)
            return {
                "status": "ok", "reply": reply, "vendor_code": data.get("vendor_code"),
                "sample_count": data.get("total_shipments"), "missing_fields": [],
            }

        reply = (
            f"{data['vendor_name']} ({data['period_start']} to {data['period_end']}): grade **{data['scorecard_grade']}**, "
            f"on-time rate {data['sla_on_time_rate']}% across {data['on_time_eligible_count']} measurable shipments "
            f"(of {data['total_shipments']} total), avg transit {data['average_transit_days']} days. "
            f"{data['delivered_count']} delivered, {data['cancelled_count']} cancelled, {data['rto_count']} RTO, "
            f"{data['ndr_count']} NDR."
        )
        if data.get("bill_count"):
            reply += f" Billing: INR {data['total_billed_amount']:,.2f} billed across {data['bill_count']} bill(s)."
        if is_financial:
            bill_summary = await tool_registry.execute_tool(
                "get_vendor_bill_summary",
                {"vendor_reference": session.collected["vendor_reference"], "tenant_id": tenant_id},
            )
            bill_data = bill_summary.get("result") or {}
            if bill_data.get("found") and bill_data.get("outstanding_bill_count"):
                reply += (
                    f" Outstanding: {bill_data['outstanding_bill_count']} unpaid bill(s) totalling "
                    f"INR {bill_data['total_outstanding_amount']:,.2f}"
                )
                if bill_data.get("overdue_bill_count"):
                    reply += f", {bill_data['overdue_bill_count']} overdue"
                reply += "."
        if not data.get("weight_discrepancy_data_available") or not data.get("tariff_discrepancy_data_available"):
            reply += (
                " Per-shipment carrier billing/weight discrepancy detection isn't available — this system doesn't "
                "track per-shipment carrier invoices, so overcharge/weight-discrepancy figures can't be verified."
            )
        elif is_financial and data.get("total_overbilled_inr"):
            reply += f" Potential overbilling: INR {data['total_overbilled_inr']:,.2f}."

        session.add_message("assistant", reply)
        return {
            "status": "ok", "reply": reply, "vendor_code": data.get("vendor_code"),
            "sla_on_time_rate": data.get("sla_on_time_rate"), "sample_count": data.get("on_time_eligible_count"),
            "scorecard_grade": data.get("scorecard_grade"), "missing_fields": [],
        }


vendor_conversation_agent = VendorConversationAgent()
