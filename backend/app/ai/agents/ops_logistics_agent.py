"""Operations & Logistics Agent — INTERNAL, STAFF-ONLY conversational orchestrator.

Supports all 9 intents backed by Phase 1 deterministic tools & atomic opaque confirmation tokens:
- `staff_booking`
- `fleet_status`
- `executive_activate`
- `executive_deactivate`
- `day_end_report`
- `day_end_history`
- `close_day_end_report`
- `ops_logistics`
- `unknown`
"""
import datetime
import json
import logging
import re
from typing import Any, Dict, List, Literal, Optional, Tuple

from pydantic import ValidationError

from app.ai.governance.guardrails import guardrail_engine
from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    invalidate_ops_confirmation,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.ai.llm_client import llm_client
from app.ai.prompts import OPS_LOGISTICS_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.core.redis_state import SharedSessionStore
from app.core.timeutils import ist_now
from app.database import SessionLocal
from app.schemas.ops_logistics_agent import (
    BookingPreviewOut,
    DayEndReportPreviewOut,
    EODClosurePreviewOut,
    ExecutiveStatusPreviewOut,
    OpsLogisticsExtraction,
)

logger = logging.getLogger("icms.ai.agents.ops_logistics_agent")

_AMBIGUOUS_CONFIRMATION_RE = re.compile(
    r"\?|maybe|perhaps|possibly|not\s+sure|think\s+about|let\s+me\s+(?:think|check)|"
    r"hold\s+on|wait\b|later\b|idk|hmm+|unsure|might|depends",
    re.IGNORECASE,
)

_EXPLICIT_CANCEL_RE = re.compile(
    r"^\s*(?:no[,\s]*)?(?:cancel|abort|never\s*mind|stop|discard|reset)\b",
    re.IGNORECASE,
)

_REQUIRED_SENDER_KEYS = ("name", "phone", "address", "city", "pincode")
_REQUIRED_RECEIVER_KEYS = ("name", "phone", "address", "city", "pincode", "country")


class OpsLogisticsSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.booking_draft: Dict[str, Any] = {}
        self.pending_confirmation: bool = False
        self.pending_intent: Optional[str] = None
        self.pending_payload: Optional[Dict[str, Any]] = None
        self.pending_confirmation_token: Optional[str] = None
        self.pending_confirmation_expires_at: Optional[str] = None
        self.pending_preview: Optional[Dict[str, Any]] = None
        self.pending_executive_toggle: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str) -> None:
        self.history.append({"role": role, "content": content})
        if len(self.history) > 24:
            self.history = self.history[-24:]


def _parse_extraction(raw_text: str) -> Optional[OpsLogisticsExtraction]:
    text = re.sub(r"<think>[\s\S]*?</think>", "", (raw_text or "")).strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        brace = re.search(r"\{[\s\S]*\}", text)
        if not brace:
            return None
        try:
            data = json.loads(brace.group(0))
        except json.JSONDecodeError:
            return None
    if not isinstance(data, dict):
        return None
    try:
        return OpsLogisticsExtraction(**data)
    except ValidationError as exc:
        logger.warning("OpsLogistics extraction schema failed: %s", exc)
        return None


def _parse_report_date(raw_date: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
    if not raw_date:
        return None, None
    norm = raw_date.strip().lower()
    today_ist = ist_now().date()
    if norm == "today":
        return today_ist.isoformat(), None
    if norm == "yesterday":
        return (today_ist - datetime.timedelta(days=1)).isoformat(), None
    try:
        parsed = datetime.date.fromisoformat(norm)
        return parsed.isoformat(), None
    except ValueError:
        return None, f"Invalid report date '{raw_date}'. Please use YYYY-MM-DD (e.g., {today_ist.isoformat()})."


def _merge_party(existing: Dict[str, Any], incoming: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    merged = dict(existing or {})
    if not incoming:
        return merged
    for k, v in incoming.items():
        if v is not None and str(v).strip() != "":
            merged[k] = v.strip() if isinstance(v, str) else v
    return merged


def _missing_booking_slots(draft: Dict[str, Any]) -> List[str]:
    missing: List[str] = []
    if not draft.get("customer"):
        missing.append("customer")
    sender = draft.get("sender") or {}
    for k in _REQUIRED_SENDER_KEYS:
        if not sender.get(k):
            missing.append(f"sender.{k}")
    receiver = draft.get("receiver") or {}
    for k in _REQUIRED_RECEIVER_KEYS:
        if not receiver.get(k):
            missing.append(f"receiver.{k}")
    if draft.get("weight_kg") is None:
        missing.append("weight_kg")
    if not draft.get("package_description"):
        missing.append("package_description")
    return missing


def _format_booking_missing_prompt(missing: List[str], draft: Dict[str, Any]) -> str:
    label_map = {
        "customer": "customer (name, email, phone, or ID)",
        "sender.name": "sender name",
        "sender.phone": "sender phone",
        "sender.address": "sender pickup street address",
        "sender.city": "sender city",
        "sender.pincode": "6-digit sender PIN code",
        "receiver.name": "receiver full name",
        "receiver.phone": "receiver phone (with country code)",
        "receiver.address": "receiver delivery street address",
        "receiver.city": "receiver city",
        "receiver.pincode": "receiver postal/ZIP code",
        "receiver.country": "destination country",
        "weight_kg": "package weight (kg)",
        "package_description": "item description",
    }
    readable = [label_map.get(m, m) for m in missing]
    cust = draft.get("customer")
    prefix = f"Customer resolved: **{cust.get('full_name') or cust.get('email')}** (#{cust.get('id')}).\n" if cust else ""
    return f"{prefix}Please provide the remaining booking details: {', '.join(readable)}."


def _match_executive_candidate(
    executives: List[Dict[str, Any]], query: str
) -> Tuple[Optional[Dict[str, Any]], List[Dict[str, Any]]]:
    raw = (query or "").strip()
    if not raw:
        return None, []
    if raw.isdigit():
        eid = int(raw)
        exact = [e for e in executives if int(e["id"]) == eid]
        return (exact[0], []) if len(exact) == 1 else (None, exact)

    low = raw.lower()
    exact_email = [e for e in executives if (e.get("email") or "").strip().lower() == low]
    if len(exact_email) == 1:
        return exact_email[0], []

    exact_name = [e for e in executives if (e.get("full_name") or "").strip().lower() == low]
    if len(exact_name) == 1:
        return exact_name[0], []

    sub = [
        e
        for e in executives
        if low in (e.get("full_name") or "").lower() or low in (e.get("email") or "").lower()
    ]
    if len(sub) == 1:
        return sub[0], []
    return None, sub


def _has_booking_modifications(extraction: OpsLogisticsExtraction) -> bool:
    return any([
        extraction.customer_query is not None,
        extraction.sender is not None,
        extraction.receiver is not None,
        extraction.weight_kg is not None,
        extraction.package_description is not None,
        extraction.category is not None,
        extraction.payment_mode is not None,
        extraction.carrier_preference is not None,
        extraction.auto_assign_pickup is not None,
    ])


async def execute_confirmed_ops_operation(
    *,
    operation: str,
    execution_payload: Dict[str, Any],
    confirmation_record: Dict[str, Any],
    tenant_id: int,
    actor_user_id: int,
    session_id: str,
    idempotency_key: Optional[str] = None,
) -> Dict[str, Any]:
    """Execute one pre-validated, token-authorized operational tool."""
    if operation == "staff_booking":
        res = await tool_registry.execute_tool(
            "create_ops_booking_with_pickup",
            {
                "booking_payload": execution_payload["booking_payload"],
                "confirmation_record": confirmation_record,
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "session_id": session_id,
                "idempotency_key": idempotency_key,
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            err = data.get("error") or res.get("error") or "Booking failed."
            return {
                "success": False,
                "status": "invalid_input",
                "intent": "staff_booking",
                "reply": f"Booking could not be completed: {err}",
                "action_result": data,
            }

        rider_line = (
            f"Pickup assigned to **{data['assigned_rider_name']}**"
            if data.get("assigned_rider_id")
            else (data.get("assignment_pending_reason") or "Pickup auto-assignment not applied")
        )
        reply = (
            f"**Shipment Booked Successfully**\n"
            f"- Booking / AWB: **{data['booking_number']}**\n"
            f"- Service: {data.get('courier_name')} — {data.get('service_name')}\n"
            f"- Payment: `{data.get('payment_mode')}` | Total: **₹{float(data.get('total_price') or 0):,.2f}**\n"
            f"- Status: `{data.get('status')}` | {rider_line}"
        )
        return {
            "success": True,
            "status": "action_taken",
            "intent": "staff_booking",
            "reply": reply,
            "action_result": data,
        }

    if operation in ("executive_activate", "executive_deactivate"):
        res = await tool_registry.execute_tool(
            "toggle_pickup_executive_status",
            {
                "executive_id": execution_payload["executive_id"],
                "is_active": execution_payload["is_active"],
                "is_on_duty": execution_payload.get("is_on_duty"),
                "resolution": execution_payload.get("resolution"),
                "reassign_to_executive_id": execution_payload.get("reassign_to_executive_id"),
                "reason": execution_payload.get("reason"),
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "confirm": True,
                "confirmation_record": confirmation_record,
                "session_id": session_id,
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            err = data.get("error") or res.get("error") or "Executive update failed."
            return {
                "success": False,
                "status": "invalid_input",
                "intent": operation,
                "reply": f"Could not update executive status: {err}",
                "action_result": data,
            }

        ex = data.get("executive") or {}
        state_lbl = "ACTIVE" if data.get("is_active") else "INACTIVE (off-duty, sessions revoked)"
        impact = data.get("impact_summary") or {}
        extra = (
            f" | Open pickups resolution: `{impact.get('resolution')}` ({impact.get('affected_shipments')} shipment(s))"
            if impact.get("affected_shipments")
            else ""
        )
        reply = (
            f"**Executive Updated**: **{ex.get('full_name') or ex.get('email')}** "
            f"(#{ex.get('id')}) is now **{state_lbl}**{extra}."
        )
        return {
            "success": True,
            "status": "action_taken",
            "intent": operation,
            "reply": reply,
            "action_result": data,
        }

    if operation in ("close_day_end_report", "close_day_end"):
        res = await tool_registry.execute_tool(
            "close_day_end_snapshot",
            {
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "date": execution_payload.get("date"),
                "notes": execution_payload.get("notes"),
                "confirm": True,
                "confirmation_record": confirmation_record,
                "session_id": session_id,
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            err = data.get("error") or res.get("error") or "Day-end closure failed."
            return {
                "success": False,
                "status": "invalid_input",
                "intent": "close_day_end_report",
                "reply": f"Day-end closure failed: {err}",
                "action_result": data,
            }
        reply = data.get("message") or f"Day-end for {data.get('date')} closed cleanly."
        return {
            "success": True,
            "status": "action_taken",
            "intent": "close_day_end_report",
            "reply": reply,
            "action_result": data,
        }

    return {
        "success": False,
        "status": "invalid_input",
        "intent": operation or "unknown",
        "reply": f"Unsupported confirmation operation: {operation}",
        "action_result": {},
    }


class OpsLogisticsAgent:
    def __init__(self) -> None:
        self._sessions = SharedSessionStore("ops_logistics_agent", OpsLogisticsSession)

    def get_or_create_session(self, session_id: str) -> OpsLogisticsSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]
    ) -> OpsLogisticsSession:
        session = OpsLogisticsSession(session_id)
        session.history = list(history)
        session.booking_draft = dict(state.get("booking_draft") or {})
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.pending_intent = state.get("pending_intent")
        session.pending_payload = state.get("pending_payload")
        session.pending_confirmation_token = state.get("pending_confirmation_token")
        session.pending_confirmation_expires_at = state.get("pending_confirmation_expires_at")
        session.pending_preview = state.get("pending_preview")
        session.pending_executive_toggle = state.get("pending_executive_toggle")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        sess = self._sessions.get(session_id)
        return list(sess.history) if sess else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        sess = self._sessions.get(session_id)
        if not sess:
            return {
                "booking_draft": {},
                "pending_confirmation": False,
                "pending_intent": None,
                "pending_payload": None,
                "pending_confirmation_token": None,
                "pending_confirmation_expires_at": None,
                "pending_preview": None,
                "pending_executive_toggle": None,
            }
        return {
            "booking_draft": sess.booking_draft,
            "pending_confirmation": sess.pending_confirmation,
            "pending_intent": sess.pending_intent,
            "pending_payload": sess.pending_payload,
            "pending_confirmation_token": sess.pending_confirmation_token,
            "pending_confirmation_expires_at": sess.pending_confirmation_expires_at,
            "pending_preview": sess.pending_preview,
            "pending_executive_toggle": sess.pending_executive_toggle,
        }

    @staticmethod
    def _clear_pending(session: OpsLogisticsSession, *, invalidate_db: bool = False) -> None:
        if invalidate_db and session.pending_confirmation_token:
            db = SessionLocal()
            try:
                invalidate_ops_confirmation(db, session.pending_confirmation_token)
            finally:
                db.close()
        session.pending_confirmation = False
        session.pending_intent = None
        session.pending_payload = None
        session.pending_confirmation_token = None
        session.pending_confirmation_expires_at = None
        session.pending_preview = None
        session.pending_executive_toggle = None

    async def handle_message(
        self,
        *,
        message: str,
        session_id: str,
        tenant_id: int,
        actor_user_id: int,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        try:
            return await self._handle_inner(
                message=message,
                session_id=session_id,
                session=session,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
                idempotency_key=idempotency_key,
            )
        finally:
            self._sessions.save(session_id, session)

    async def _handle_inner(
        self,
        *,
        message: str,
        session_id: str,
        session: OpsLogisticsSession,
        tenant_id: int,
        actor_user_id: int,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_input, inj_flags = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        if guardrail_engine.is_overt_injection_attack(message, inj_flags) or guardrail_engine.is_overt_injection_attack(clean_input, inj_flags):
            reply = (
                "Request blocked by security policy: untrusted instructions cannot bypass confirmations, "
                "override pricing or role restrictions, access another tenant, or expose bulk customer data."
            )
            session.add_message("assistant", reply)
            return {
                "status": "forbidden",
                "intent": "unknown",
                "reply": reply,
                "pending_confirmation": bool(session.pending_confirmation),
                "confirmation_token": session.pending_confirmation_token if session.pending_confirmation else None,
                "confirmation_expires_at": session.pending_confirmation_expires_at if session.pending_confirmation else None,
                "preview": session.pending_preview if session.pending_confirmation else None,
            }

        known_snapshot = {
            "has_booking_draft": bool(session.booking_draft),
            "draft_customer": (session.booking_draft.get("customer") or {}).get("full_name"),
            "missing_booking_fields": _missing_booking_slots(session.booking_draft) if session.booking_draft else [],
            "pending_intent": session.pending_intent,
            "pending_executive_toggle": session.pending_executive_toggle,
        }
        prompt = OPS_LOGISTICS_EXTRACTION_PROMPT.format(
            known_fields=json.dumps(known_snapshot, default=str),
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            awaiting_resolution="yes" if session.pending_executive_toggle else "no",
            message=clean_input,
        )

        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.0,
            max_tokens=1500,
        )
        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "I couldn't parse that request cleanly. You can ask me to create a staff booking, "
                "check/activate/deactivate pickup executives, or view/close the IST day-end report."
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "intent": session.pending_intent or "unknown",
                "reply": reply,
                "pending_confirmation": session.pending_confirmation,
            }

        # 1. Handle active pending confirmation state
        if session.pending_confirmation and session.pending_intent:
            if _EXPLICIT_CANCEL_RE.match(clean_input) or extraction.confirmation_intent == "cancel":
                intent_name = session.pending_intent
                self._clear_pending(session, invalidate_db=True)
                reply = "Cancelled — previous preview invalidated and no changes were applied."
                session.add_message("assistant", reply)
                return {
                    "status": "cancelled",
                    "intent": intent_name,
                    "reply": reply,
                    "pending_confirmation": False,
                }

            # If operator modifies booking parameters while awaiting confirmation -> invalidate old token & re-quote
            if session.pending_intent == "staff_booking" and _has_booking_modifications(extraction):
                self._clear_pending(session, invalidate_db=True)
                return await self._handle_booking_turn(
                    session=session,
                    session_id=session_id,
                    extraction=extraction,
                    tenant_id=tenant_id,
                    actor_user_id=actor_user_id,
                )

            # Switch away if operator explicitly starts a new distinct read/action workflow
            if (
                extraction.confirmation_intent is None
                and extraction.intent != "unknown"
                and extraction.intent != session.pending_intent
            ):
                self._clear_pending(session, invalidate_db=True)
            else:
                is_ambiguous = bool(_AMBIGUOUS_CONFIRMATION_RE.search(clean_input))
                if is_ambiguous or extraction.confirmation_intent != "confirm":
                    reply = (
                        "Please reply clearly with `Yes, confirm` (or submit the confirmation token) to execute, "
                        "or `Cancel` to abort."
                    )
                    session.add_message("assistant", reply)
                    return {
                        "status": "needs_confirmation",
                        "intent": session.pending_intent,
                        "reply": reply,
                        "pending_confirmation": True,
                        "confirmation_token": session.pending_confirmation_token,
                        "confirmation_expires_at": session.pending_confirmation_expires_at,
                        "preview": session.pending_preview,
                    }

                return await self._consume_and_execute_session_token(
                    session=session,
                    session_id=session_id,
                    tenant_id=tenant_id,
                    actor_user_id=actor_user_id,
                    idempotency_key=idempotency_key,
                )

        # 2. Sticky continuation for executive deactivation waiting on open-pickup resolution
        if session.pending_executive_toggle and extraction.intent in ("executive_deactivate", "executive_activate", "unknown"):
            if _EXPLICIT_CANCEL_RE.match(clean_input) or extraction.confirmation_intent == "cancel":
                self._clear_pending(session, invalidate_db=True)
                reply = "Cancelled — no executive changes were made."
                session.add_message("assistant", reply)
                return {
                    "status": "cancelled",
                    "intent": "executive_deactivate",
                    "reply": reply,
                    "pending_confirmation": False,
                }
            return await self._continue_executive_resolution(
                session=session,
                session_id=session_id,
                extraction=extraction,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        # Sticky continuation for in-progress booking draft if extraction says unknown/ops_logistics but adds slots
        effective_intent = extraction.intent
        if effective_intent in ("unknown", "ops_logistics") and session.booking_draft and _has_booking_modifications(extraction):
            effective_intent = "staff_booking"

        if effective_intent == "staff_booking":
            return await self._handle_booking_turn(
                session=session,
                session_id=session_id,
                extraction=extraction,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        if effective_intent == "fleet_status":
            return await self._handle_list_executives(
                session=session,
                extraction=extraction,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        if effective_intent in ("executive_activate", "executive_deactivate"):
            return await self._handle_toggle_executive_turn(
                session=session,
                session_id=session_id,
                extraction=extraction,
                forced_action="activate" if effective_intent == "executive_activate" else "deactivate",
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        if effective_intent == "day_end_report":
            return await self._handle_day_end_report(
                session=session,
                extraction=extraction,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        if effective_intent == "day_end_history":
            return await self._handle_day_end_history(
                session=session,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        if effective_intent == "close_day_end_report":
            return await self._handle_close_day_end_preview(
                session=session,
                session_id=session_id,
                extraction=extraction,
                tenant_id=tenant_id,
                actor_user_id=actor_user_id,
            )

        help_reply = (
            "I am the **Operations & Logistics Agent**. I can help you with:\n"
            "1. **Staff-Assisted Booking**: resolve customer, check credit/cash eligibility, quote live carriers, preview & confirm booking + auto-assign pickup.\n"
            "2. **Pickup Executive Management**: check hub/active/on-duty executives, inspect open pickup impact, and activate or deactivate executives safely.\n"
            "3. **Day-End Operations**: inspect IST day-end reports, review historical closures, and close EOD snapshots with confirmation."
        )
        session.add_message("assistant", help_reply)
        return {
            "status": "ok",
            "intent": effective_intent,
            "reply": help_reply,
            "pending_confirmation": False,
        }

    async def _consume_and_execute_session_token(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        tenant_id: int,
        actor_user_id: int,
        idempotency_key: Optional[str],
    ) -> Dict[str, Any]:
        raw_token = session.pending_confirmation_token
        expected_op = session.pending_intent
        db = SessionLocal()
        try:
            _, token_data = validate_and_consume_ops_confirmation(
                db,
                raw_token=raw_token or "",
                tenant_id=tenant_id,
                user_id=actor_user_id,
                expected_operation=expected_op,
            )
        except OpsConfirmationError as exc:
            self._clear_pending(session)
            reply = exc.detail
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "intent": expected_op or "unknown",
                "reply": reply,
                "pending_confirmation": False,
            }
        finally:
            db.close()

        self._clear_pending(session)
        out = await execute_confirmed_ops_operation(
            operation=token_data["operation"],
            execution_payload=token_data["execution_payload"],
            confirmation_record=token_data["confirmation_record"],
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
            session_id=session_id,
            idempotency_key=idempotency_key,
        )
        if out.get("success") and out.get("intent") == "staff_booking":
            session.booking_draft = {}
        session.add_message("assistant", out["reply"])
        return {
            "status": out["status"],
            "intent": out["intent"],
            "reply": out["reply"],
            "action_result": out.get("action_result"),
            "pending_confirmation": False,
        }

    async def _handle_booking_turn(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        extraction: OpsLogisticsExtraction,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        draft = dict(session.booking_draft or {})

        if extraction.customer_query:
            cust_res = await tool_registry.execute_tool(
                "resolve_customer_for_ops_booking",
                {"query": extraction.customer_query, "tenant_id": tenant_id, "actor_user_id": actor_user_id},
            )
            cdata = cust_res.get("result") or {}
            if not cust_res.get("success") or not cdata.get("success"):
                reply = cdata.get("error") or cust_res.get("error") or "Customer lookup failed."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "intent": "staff_booking", "reply": reply}
            if cdata.get("ambiguous"):
                cands = "\n".join(
                    f"- #{c['id']}: **{c.get('full_name') or c.get('email')}** ({c.get('email')}, {c.get('phone')})"
                    for c in cdata.get("candidates", [])
                )
                reply = f"Multiple customers matched `{extraction.customer_query}`:\n{cands}\nPlease reply with the exact customer ID or email."
                session.booking_draft = draft
                session.add_message("assistant", reply)
                return {
                    "status": "needs_more_info",
                    "intent": "staff_booking",
                    "reply": reply,
                    "action_result": {"candidates": cdata.get("candidates", [])},
                    "draft_summary": draft,
                    "missing_fields": ["customer"],
                }
            if not cdata.get("found"):
                reply = cdata.get("error") or f"No active customer found matching `{extraction.customer_query}`."
                session.booking_draft = draft
                session.add_message("assistant", reply)
                return {
                    "status": "needs_more_info",
                    "intent": "staff_booking",
                    "reply": reply,
                    "draft_summary": draft,
                    "missing_fields": ["customer"],
                }
            draft["customer"] = cdata["customer"]

        if extraction.sender:
            draft["sender"] = _merge_party(draft.get("sender") or {}, extraction.sender.model_dump())
        if extraction.receiver:
            draft["receiver"] = _merge_party(draft.get("receiver") or {}, extraction.receiver.model_dump())
        if extraction.weight_kg is not None:
            draft["weight_kg"] = extraction.weight_kg
        if extraction.package_description:
            draft["package_description"] = extraction.package_description.strip()
        if extraction.category:
            draft["category"] = extraction.category.strip()
        if extraction.payment_mode:
            draft["payment_mode"] = extraction.payment_mode.strip()
        if extraction.carrier_preference:
            draft["carrier_preference"] = extraction.carrier_preference.strip()
        if extraction.auto_assign_pickup is not None:
            draft["auto_assign_pickup"] = bool(extraction.auto_assign_pickup)

        session.booking_draft = draft
        missing = _missing_booking_slots(draft)
        if missing:
            reply = _format_booking_missing_prompt(missing, draft)
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "intent": "staff_booking",
                "reply": reply,
                "missing_fields": missing,
                "draft_summary": draft,
            }

        quote_res = await tool_registry.execute_tool(
            "quote_and_validate_ops_booking",
            {
                "customer_id": draft["customer"]["id"],
                "sender_details": draft["sender"],
                "receiver_details": draft["receiver"],
                "weight_kg": draft["weight_kg"],
                "package_description": draft["package_description"],
                "category": draft.get("category") or "parcel",
                "payment_mode": draft.get("payment_mode") or "prepaid_online",
                "carrier_preference": draft.get("carrier_preference"),
                "auto_assign_pickup": draft.get("auto_assign_pickup", True),
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "session_id": session_id,
            },
        )
        qdata = quote_res.get("result") or {}
        if not quote_res.get("success") or not qdata.get("success"):
            err = qdata.get("error") or quote_res.get("error") or "Validation or quoting failed."
            reply = f"Booking validation error: {err}\nPlease correct the detail above to re-quote."
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "intent": "staff_booking",
                "reply": reply,
                "draft_summary": draft,
            }

        sq = qdata["selected_quote"]
        db = SessionLocal()
        try:
            tok_info = issue_ops_confirmation(
                db,
                tenant_id=tenant_id,
                user_id=actor_user_id,
                session_id=session_id,
                operation="staff_booking",
                normalized_params=qdata["booking_payload"],
                execution_payload={"booking_payload": qdata["booking_payload"]},
                confirmation_record=qdata["confirmation_record"],
                ttl_seconds=600,
                quote_ttl_seconds=600,
            )
        finally:
            db.close()

        preview = BookingPreviewOut(
            customer=qdata["customer"],
            sender=draft["sender"],
            receiver=draft["receiver"],
            weight_kg=float(draft["weight_kg"]),
            chargeable_weight_kg=float(qdata["chargeable_weight_kg"]),
            package_description=draft.get("package_description"),
            payment_mode=qdata["payment_mode"],
            quote=sq,
            available_options=qdata.get("available_options", []),
            auto_assign_pickup=bool(draft.get("auto_assign_pickup", True)),
            quote_expires_at=tok_info["quote_expires_at"],
        ).model_dump()

        session.pending_confirmation = True
        session.pending_intent = "staff_booking"
        session.pending_payload = {"booking_payload": qdata["booking_payload"]}
        session.pending_confirmation_token = tok_info["confirmation_token"]
        session.pending_confirmation_expires_at = tok_info["expires_at"]
        session.pending_preview = preview

        cust = qdata["customer"]
        reply = (
            f"**Preview — Staff-Assisted Shipment Booking**\n"
            f"- Customer: **{cust.get('full_name') or cust.get('email')}** (#{cust['id']})\n"
            f"- Route: {draft['sender'].get('city')} ({draft['sender'].get('pincode')}) → "
            f"{draft['receiver'].get('city')}, {draft['receiver'].get('country')} ({draft['receiver'].get('pincode')})\n"
            f"- Chargeable Weight: **{qdata['chargeable_weight_kg']} kg** | Contents: {draft['package_description']}\n"
            f"- Carrier Quote: **{sq['courier_name']} ({sq['service_name']})** — "
            f"Total **₹{sq['total_price']:,.2f}** (incl. ₹{sq['gst']:,.2f} GST)\n"
            f"- Payment Mode: `{qdata['payment_mode']}` | Auto-Assign Pickup: `{draft.get('auto_assign_pickup', True)}`\n\n"
            f"Reply `Yes, confirm` to create this booking, or `Cancel` to abort."
        )
        session.add_message("assistant", reply)
        return {
            "status": "needs_confirmation",
            "intent": "staff_booking",
            "reply": reply,
            "pending_confirmation": True,
            "confirmation_token": tok_info["confirmation_token"],
            "confirmation_expires_at": tok_info["expires_at"],
            "preview": preview,
            "draft_summary": draft,
        }

    async def _handle_list_executives(
        self,
        *,
        session: OpsLogisticsSession,
        extraction: OpsLogisticsExtraction,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        args: Dict[str, Any] = {"tenant_id": tenant_id, "actor_user_id": actor_user_id}
        if extraction.hub_id is not None:
            args["hub_id"] = extraction.hub_id
        if extraction.filter_active is not None:
            args["is_active"] = extraction.filter_active
        if extraction.filter_on_duty is not None:
            args["is_on_duty"] = extraction.filter_on_duty

        res = await tool_registry.execute_tool("list_pickup_executives_status", args)
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            reply = data.get("error") or res.get("error") or "Could not list pickup executives."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": "fleet_status", "reply": reply}

        execs = data.get("executives", [])
        if not execs:
            reply = "No matching pickup executives or drivers found."
        else:
            lines = [f"Found **{len(execs)}** fleet executive(s):"]
            for e in execs[:20]:
                status_txt = "Active" if e["is_active"] else "Inactive"
                duty_txt = "On Duty" if e["is_on_duty"] else "Off Duty"
                hub_txt = f" | Hub: {e['hub_name']}" if e.get("hub_name") else ""
                lines.append(
                    f"- **#{e['id']} {e.get('full_name') or e['email']}** (`{e['role']}`): "
                    f"{status_txt}, {duty_txt}, Open Pickups: {e['open_pickups_count']}{hub_txt}"
                )
            reply = "\n".join(lines)

        session.add_message("assistant", reply)
        return {
            "status": "ok",
            "intent": "fleet_status",
            "reply": reply,
            "action_result": data,
        }

    async def _handle_toggle_executive_turn(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        extraction: OpsLogisticsExtraction,
        forced_action: Literal["activate", "deactivate"],
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        action = extraction.executive_action or forced_action
        intent_name = "executive_activate" if action == "activate" else "executive_deactivate"

        if not extraction.executive_query:
            reply = f"Please specify which pickup executive/driver (ID, name, or email) you want to {action}."
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "intent": intent_name,
                "reply": reply,
                "missing_fields": ["executive_query"],
            }

        list_res = await tool_registry.execute_tool(
            "list_pickup_executives_status", {"tenant_id": tenant_id, "actor_user_id": actor_user_id}
        )
        ldata = list_res.get("result") or {}
        if not list_res.get("success") or not ldata.get("success"):
            reply = ldata.get("error") or "Cannot load pickup executives."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": intent_name, "reply": reply}

        exec_match, candidates = _match_executive_candidate(ldata.get("executives", []), extraction.executive_query)
        if not exec_match:
            if candidates:
                cand_txt = ", ".join(f"#{c['id']} {c.get('full_name') or c['email']}" for c in candidates)
                reply = f"Multiple executives matched `{extraction.executive_query}`: {cand_txt}. Please specify the exact ID."
            else:
                reply = f"No pickup executive or driver found matching `{extraction.executive_query}` in this tenant."
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "intent": intent_name, "reply": reply}

        target_active = action == "activate"
        reassign_id: Optional[int] = None
        if extraction.deactivation_resolution == "reassign" and extraction.reassign_to_query:
            rep_match, _ = _match_executive_candidate(ldata.get("executives", []), extraction.reassign_to_query)
            if not rep_match:
                reply = f"Replacement executive `{extraction.reassign_to_query}` was not found in this tenant."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "intent": intent_name, "reply": reply}
            reassign_id = int(rep_match["id"])

        return await self._prepare_executive_preview_or_resolution(
            session=session,
            session_id=session_id,
            intent_name=intent_name,
            executive_id=int(exec_match["id"]),
            is_active=target_active,
            resolution=extraction.deactivation_resolution,
            reassign_to_executive_id=reassign_id,
            reason=extraction.reason,
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
        )

    async def _continue_executive_resolution(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        extraction: OpsLogisticsExtraction,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        pending = dict(session.pending_executive_toggle or {})
        intent_name = "executive_activate" if pending.get("is_active") else "executive_deactivate"
        res_choice = extraction.deactivation_resolution
        if not res_choice:
            reply = "Please choose how to handle the open pickups: reply `unassign` or `reassign to <executive name/id>` (or `cancel`)."
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "intent": intent_name,
                "reply": reply,
                "missing_fields": ["deactivation_resolution"],
            }

        reassign_id: Optional[int] = None
        if res_choice == "reassign":
            if not extraction.reassign_to_query:
                reply = "Please specify which active on-duty executive ID or name should receive the reassigned pickups."
                session.add_message("assistant", reply)
                return {
                    "status": "needs_more_info",
                    "intent": intent_name,
                    "reply": reply,
                    "missing_fields": ["reassign_to_query"],
                }
            list_res = await tool_registry.execute_tool(
                "list_pickup_executives_status", {"tenant_id": tenant_id, "actor_user_id": actor_user_id}
            )
            executives = (list_res.get("result") or {}).get("executives", [])
            rep_match, _ = _match_executive_candidate(executives, extraction.reassign_to_query)
            if not rep_match:
                reply = f"Replacement executive `{extraction.reassign_to_query}` was not found."
                session.add_message("assistant", reply)
                return {"status": "invalid_input", "intent": intent_name, "reply": reply}
            reassign_id = int(rep_match["id"])

        return await self._prepare_executive_preview_or_resolution(
            session=session,
            session_id=session_id,
            intent_name=intent_name,
            executive_id=pending["executive_id"],
            is_active=pending["is_active"],
            resolution=res_choice,
            reassign_to_executive_id=reassign_id,
            reason=extraction.reason or pending.get("reason"),
            tenant_id=tenant_id,
            actor_user_id=actor_user_id,
        )

    async def _prepare_executive_preview_or_resolution(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        intent_name: str,
        executive_id: int,
        is_active: bool,
        resolution: Optional[str],
        reassign_to_executive_id: Optional[int],
        reason: Optional[str],
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        prev_res = await tool_registry.execute_tool(
            "toggle_pickup_executive_status",
            {
                "executive_id": executive_id,
                "is_active": is_active,
                "is_on_duty": True if is_active else False,
                "resolution": resolution,
                "reassign_to_executive_id": reassign_to_executive_id,
                "reason": reason,
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "confirm": False,
                "session_id": session_id,
            },
        )
        pdata = prev_res.get("result") or {}
        if not prev_res.get("success") or not pdata.get("success"):
            reply = pdata.get("error") or prev_res.get("error") or "Preview failed."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": intent_name, "reply": reply}

        ex = pdata["executive"]
        open_count = pdata.get("open_pickups_count", 0)
        if pdata.get("requires_impact_resolution") and not resolution:
            session.pending_executive_toggle = {
                "executive_id": executive_id,
                "is_active": is_active,
                "reason": reason,
            }
            jobs = ", ".join(p["booking_number"] for p in pdata.get("open_pickups", []))
            reply = (
                f"**Impact Check**: **{ex.get('full_name') or ex['email']}** (#{ex['id']}) currently has "
                f"**{open_count} open pickup job(s)** ({jobs}).\n"
                f"Reply `unassign` to return them to the hub queue, `reassign to <executive name/id>` to transfer them, or `cancel`."
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "intent": intent_name,
                "reply": reply,
                "preview": pdata,
                "missing_fields": ["deactivation_resolution"],
            }

        exec_payload = {
            "executive_id": executive_id,
            "is_active": is_active,
            "is_on_duty": True if is_active else False,
            "resolution": resolution,
            "reassign_to_executive_id": reassign_to_executive_id,
            "reason": reason,
        }
        db = SessionLocal()
        try:
            tok_info = issue_ops_confirmation(
                db,
                tenant_id=tenant_id,
                user_id=actor_user_id,
                session_id=session_id,
                operation=intent_name,
                normalized_params=exec_payload,
                execution_payload=exec_payload,
                confirmation_record=pdata["confirmation_record"],
                ttl_seconds=600,
            )
        finally:
            db.close()

        preview = ExecutiveStatusPreviewOut(
            executive=ex,
            requested_is_active=is_active,
            requested_is_on_duty=bool(pdata.get("requested_is_on_duty", is_active)),
            open_pickups_count=open_count,
            open_pickups=pdata.get("open_pickups", []),
            requires_impact_resolution=bool(pdata.get("requires_impact_resolution")),
            resolution=resolution,
            reassign_to_executive_id=reassign_to_executive_id,
            impact_warning=pdata.get("impact_warning"),
        ).model_dump()

        session.pending_executive_toggle = None
        session.pending_confirmation = True
        session.pending_intent = intent_name
        session.pending_payload = exec_payload
        session.pending_confirmation_token = tok_info["confirmation_token"]
        session.pending_confirmation_expires_at = tok_info["expires_at"]
        session.pending_preview = preview

        verb = "Activate" if is_active else "Deactivate"
        impact_line = (
            f"\n- Open Pickups Impact: {open_count} job(s) → resolution `{resolution}`"
            if open_count
            else ""
        )
        session_line = "\n- Active sessions & refresh tokens will be revoked immediately." if not is_active else ""
        reply = (
            f"**Preview — {verb} Pickup Executive**\n"
            f"- Executive: **{ex.get('full_name') or ex['email']}** (#{ex['id']}, `{ex['role']}`)"
            f"{impact_line}{session_line}\n\n"
            f"Reply `Yes, confirm` to proceed, or `Cancel` to abort."
        )
        session.add_message("assistant", reply)
        return {
            "status": "needs_confirmation",
            "intent": intent_name,
            "reply": reply,
            "pending_confirmation": True,
            "confirmation_token": tok_info["confirmation_token"],
            "confirmation_expires_at": tok_info["expires_at"],
            "preview": preview,
        }

    async def _handle_day_end_report(
        self,
        *,
        session: OpsLogisticsSession,
        extraction: OpsLogisticsExtraction,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        date_str, err = _parse_report_date(extraction.report_date)
        if err:
            session.add_message("assistant", err)
            return {"status": "invalid_input", "intent": "day_end_report", "reply": err}

        res = await tool_registry.execute_tool(
            "get_day_end_report_summary",
            {
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "date": date_str,
                "include_history": bool(extraction.include_history),
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            reply = data.get("error") or res.get("error") or "Failed to load day-end report."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": "day_end_report", "reply": reply}

        r = data["report"]
        flags = data.get("flags", [])
        flags_line = (
            "\n- Warnings/Blockers: " + "; ".join(flags)
            if flags
            else "\n- Reconciliation checks: Clean (no open warnings)."
        )
        reply = (
            f"**IST Day-End Report — {r['date']}** (`{'CLOSED' if r['is_closed'] else 'OPEN'}`)\n"
            f"- Bookings: **{r['total_bookings']}** | Pending Pickups: **{r['pending']}** | NDRs: **{r['ndr']}**\n"
            f"- Revenue: **₹{r['total_revenue']:,.2f}** | Net: ₹{r['net_revenue']:,.2f} | Gross Profit: ₹{r['gross_profit']:,.2f} ({r['gross_margin_percentage']}%)\n"
            f"- Cash Collected: ₹{r['cash_collected']:,.2f} | Unreconciled Cash: **₹{r['cash_unreconciled']:,.2f}** | Bank: ₹{r['bank_collected']:,.2f}\n"
            f"- EOD Health Score: **{data['health_score']}%**"
            f"{flags_line}"
        )
        preview = DayEndReportPreviewOut(
            report=r,
            health_score=int(data["health_score"]),
            flags=flags,
            blockers=data.get("blockers", []),
            history=data.get("history", []),
        ).model_dump()
        session.add_message("assistant", reply)
        return {
            "status": "ok",
            "intent": "day_end_report",
            "reply": reply,
            "preview": preview,
            "action_result": data,
        }

    async def _handle_day_end_history(
        self,
        *,
        session: OpsLogisticsSession,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        res = await tool_registry.execute_tool(
            "get_day_end_report_summary",
            {
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "include_history": True,
                "history_limit": 10,
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            reply = data.get("error") or res.get("error") or "Failed to load day-end history."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": "day_end_history", "reply": reply}

        hist = data.get("history") or []
        if not hist:
            reply = "No past EOD closure snapshots recorded yet for this tenant."
        else:
            lines = [f"**Recent EOD Closures ({len(hist)})**:"]
            for h in hist[:10]:
                lines.append(
                    f"- **{h['date']}** · Health: **{h.get('health_score')}%** · "
                    f"Bookings: {h.get('total_bookings')} · Closed by {h.get('closed_by') or 'staff'}"
                )
            reply = "\n".join(lines)
        session.add_message("assistant", reply)
        return {
            "status": "ok",
            "intent": "day_end_history",
            "reply": reply,
            "action_result": {"history": hist, "today": data.get("report")},
        }

    async def _handle_close_day_end_preview(
        self,
        *,
        session: OpsLogisticsSession,
        session_id: str,
        extraction: OpsLogisticsExtraction,
        tenant_id: int,
        actor_user_id: int,
    ) -> Dict[str, Any]:
        date_str, err = _parse_report_date(extraction.report_date)
        if err:
            session.add_message("assistant", err)
            return {"status": "invalid_input", "intent": "close_day_end_report", "reply": err}

        res = await tool_registry.execute_tool(
            "close_day_end_snapshot",
            {
                "tenant_id": tenant_id,
                "actor_user_id": actor_user_id,
                "date": date_str,
                "notes": extraction.notes,
                "confirm": False,
                "session_id": session_id,
            },
        )
        data = res.get("result") or {}
        if not res.get("success") or not data.get("success"):
            reply = data.get("error") or res.get("error") or "Cannot preview day-end closure."
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "intent": "close_day_end_report", "reply": reply}

        if data.get("is_closed"):
            reply = f"IST Day-End for **{data['date']}** is already closed (immutable snapshot preserved)."
            session.add_message("assistant", reply)
            return {"status": "ok", "intent": "close_day_end_report", "reply": reply, "action_result": data}

        close_payload = {"date": data["date"], "notes": extraction.notes}
        db = SessionLocal()
        try:
            tok_info = issue_ops_confirmation(
                db,
                tenant_id=tenant_id,
                user_id=actor_user_id,
                session_id=session_id,
                operation="close_day_end_report",
                normalized_params={"date": data["date"]},
                execution_payload=close_payload,
                confirmation_record=data["confirmation_record"],
                ttl_seconds=600,
            )
        finally:
            db.close()

        preview = EODClosurePreviewOut(
            date=data["date"],
            is_closed=bool(data["is_closed"]),
            health_score=int(data["health_score"]),
            flags=data.get("flags", []),
            blockers=data.get("blockers", []),
            report=data["report"],
        ).model_dump()

        session.pending_confirmation = True
        session.pending_intent = "close_day_end_report"
        session.pending_payload = close_payload
        session.pending_confirmation_token = tok_info["confirmation_token"]
        session.pending_confirmation_expires_at = tok_info["expires_at"]
        session.pending_preview = preview

        flags = data.get("flags", [])
        warn_block = "\n- Open Warnings: " + "; ".join(flags) if flags else "\n- No open reconciliation warnings."
        r = data["report"]
        reply = (
            f"**Preview — Close IST Day-End Snapshot ({data['date']})**\n"
            f"- Bookings: {r['total_bookings']} | Revenue: ₹{r['total_revenue']:,.2f} | Unreconciled Cash: ₹{r['cash_unreconciled']:,.2f}\n"
            f"- EOD Health Score: **{data['health_score']}%**"
            f"{warn_block}\n\n"
            f"Reply `Yes, confirm` to persist immutable EOD closure, or `Cancel` to abort."
        )
        session.add_message("assistant", reply)
        return {
            "status": "needs_confirmation",
            "intent": "close_day_end_report",
            "reply": reply,
            "pending_confirmation": True,
            "confirmation_token": tok_info["confirmation_token"],
            "confirmation_expires_at": tok_info["expires_at"],
            "preview": preview,
        }


ops_logistics_agent = OpsLogisticsAgent()
