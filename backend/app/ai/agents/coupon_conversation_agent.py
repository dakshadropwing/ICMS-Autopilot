"""Coupon Agent (conversational) — staff-only coupon management.

Supports `list_active_coupons` (read-only) and `create_coupon` with strict
numeric validation, genuine persisted manager approval verification for
high-impact/uncapped coupons, and a mandatory server-bound two-phase
confirmation flow (`needs_confirmation` -> explicit confirm -> atomic creation).
"""
import datetime
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.governance.confirmation import (
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.ai.llm_client import llm_client
from app.ai.prompts import COUPON_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.database import SessionLocal
from app.models.coupon import Coupon, CouponApproval
from app.models.user import User
from app.schemas.ai import CouponExtraction
from app.services import coupon_service
from app.services.coupon_service import CouponValidationError

logger = logging.getLogger("icms.ai.agents.coupon_conversation_agent")


class CouponSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        self.pending_confirmation: bool = False
        self.pending_intent: Optional[str] = None
        self.pending_confirmation_record: Optional[Dict[str, Any]] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[CouponExtraction]:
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
        return CouponExtraction(**data)
    except ValidationError as e:
        logger.warning("Coupon extraction output failed schema validation: %s", e)
        return None


def _build_coupon_payload(collected: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "code": str(collected.get("code") or "").strip().upper(),
        "discount_type": str(collected.get("discount_type") or "").strip().lower(),
        "discount_value": collected.get("discount_value"),
        "min_order_amount": collected.get("min_order_amount") if collected.get("min_order_amount") is not None else 0.0,
        "max_uses": collected.get("max_uses"),
        "valid_days": collected.get("valid_days") if collected.get("valid_days") is not None else 30,
        "approval_code": (str(collected["approval_code"]).strip().upper() if collected.get("approval_code") else None),
    }


def _precheck_coupon_request(
    tenant_id: int,
    actor_user_id: Optional[int],
    payload: Dict[str, Any],
) -> Optional[str]:
    """Validate numeric bounds, duplicate code, and persisted manager approval BEFORE proposing confirmation."""
    try:
        cleaned = coupon_service.validate_coupon_definition(
            code=payload["code"],
            discount_type=payload["discount_type"],
            discount_value=payload["discount_value"],
            min_order_amount=payload["min_order_amount"],
            max_uses=payload["max_uses"],
            valid_days=payload["valid_days"],
        )
    except CouponValidationError as e:
        return e.message

    db = SessionLocal()
    try:
        dup = (
            db.query(Coupon)
            .filter(Coupon.tenant_id == tenant_id, Coupon.code == cleaned["code"])
            .first()
        )
        if dup:
            return f"Coupon code '{cleaned['code']}' already exists for this tenant."

        if coupon_service.requires_manager_approval(
            discount_type=cleaned["discount_type"],
            discount_value=cleaned["discount_value"],
            max_uses=cleaned["max_uses"],
        ):
            code = (payload.get("approval_code") or "").strip().upper()
            if not code or not actor_user_id:
                return (
                    f"A percentage discount above {coupon_service.APPROVAL_THRESHOLD_PCT:.0f}% (including 100%), "
                    "or a coupon with no max_uses cap, requires a genuine persisted manager approval_code "
                    "from an authorized finance/admin/superadmin manager before it can be created."
                )
            p_hash = coupon_service.compute_coupon_payload_hash(
                tenant_id=tenant_id,
                code=cleaned["code"],
                discount_type=cleaned["discount_type"],
                discount_value=cleaned["discount_value"],
                min_order_amount=cleaned["min_order_amount"],
                max_uses=cleaned["max_uses"],
                valid_days=cleaned["valid_days"],
            )
            now = datetime.datetime.utcnow()
            approval = (
                db.query(CouponApproval)
                .filter(
                    CouponApproval.tenant_id == tenant_id,
                    CouponApproval.approval_code == code,
                )
                .first()
            )
            if not approval:
                return "Invalid approval_code — obtain a genuine manager approval record first."
            if approval.requested_by_user_id != actor_user_id:
                return "This approval_code is bound to a different requesting employee."
            if approval.payload_hash != p_hash:
                return "Coupon parameters do not match the approved payload."
            if approval.status != "approved" or approval.expires_at <= now:
                return "This approval_code is expired or has already been used."
            approver = db.query(User).filter(User.id == approval.approved_by_user_id).first()
            if not approver or not approver.is_active or approver.role not in coupon_service.COUPON_APPROVER_ROLES:
                return "Issuing manager is no longer authorized."
        return None
    finally:
        db.close()


def _format_summary(payload: Dict[str, Any]) -> str:
    disc_str = (
        f"{payload['discount_value']}%"
        if payload["discount_type"] == "percentage"
        else f"INR {payload['discount_value']:.2f}"
    )
    cap_str = f"{payload['max_uses']} use(s)" if payload.get("max_uses") is not None else "uncapped (manager-approved)"
    min_str = f"min order INR {float(payload.get('min_order_amount') or 0.0):.2f}"
    return (
        f"Confirm creating ACTIVE coupon **{payload['code']}**: {disc_str} off, "
        f"{min_str}, cap {cap_str}, valid for {payload['valid_days']} day(s). "
        "Customers can immediately redeem this at checkout. Proceed?"
    )


class CouponConversationAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("coupon_agent", CouponSession)

    def get_or_create_session(self, session_id: str) -> CouponSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any]) -> CouponSession:
        session = CouponSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.pending_intent = state.get("pending_intent")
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
                "collected": {},
                "pending_confirmation": False,
                "pending_intent": None,
                "pending_confirmation_record": None,
            }
        return {
            "collected": dict(session.collected),
            "pending_confirmation": session.pending_confirmation,
            "pending_intent": session.pending_intent,
            "pending_confirmation_record": session.pending_confirmation_record,
        }

    def _clear_pending(self, session: CouponSession) -> None:
        session.pending_confirmation = False
        session.pending_intent = None
        session.pending_confirmation_record = None

    @sync_agent_session
    async def handle_message(
        self,
        message: str,
        session_id: str,
        tenant_id: int,
        actor_user_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = COUPON_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            message=clean_input,
        )
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}], temperature=0.1, max_tokens=300,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = "Sorry, I didn't catch that — want to see active coupons, or create a new one?"
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        # Abandon pending confirmation if user clearly switches away without confirming/cancelling
        if (
            session.pending_confirmation
            and extraction.intent not in ("unclear", session.pending_intent)
            and extraction.confirmation_intent is None
        ):
            self._clear_pending(session)
            session.collected = {}

        changed = False
        for field in ("code", "discount_type", "discount_value", "min_order_amount", "max_uses", "valid_days", "approval_code"):
            value = getattr(extraction, field, None)
            if value is not None and session.collected.get(field) != value:
                session.collected[field] = value
                changed = True

        if session.pending_confirmation and changed:
            self._clear_pending(session)

        if session.pending_confirmation and session.pending_intent:
            intent = session.pending_intent
        else:
            intent = extraction.intent

        if intent == "unclear":
            reply = "Would you like to see active coupons, or create a new one?"
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "list_coupons":
            result = await tool_registry.execute_tool("list_active_coupons", {"tenant_id": tenant_id})
            data = result.get("result") or {}
            count = data.get("count") or 0
            if count == 0:
                reply = "No active coupons right now."
            else:
                lines = [
                    f"- {c['code']}: {c['discount_value']}{'%' if c['discount_type'] == 'percentage' else ' INR'} off, "
                    f"{c['usage_count']}/{c['max_uses'] if c['max_uses'] is not None else '∞'} used"
                    for c in (data.get("coupons") or [])[:10]
                ]
                reply = f"{count} active coupon(s):\n" + "\n".join(lines)
            session.add_message("assistant", reply)
            return {"status": "ok", "reply": reply, "missing_fields": []}

        if intent == "create_coupon":
            missing = []
            if not session.collected.get("code"):
                missing.append("code")
            if not session.collected.get("discount_type"):
                missing.append("discount_type")
            if session.collected.get("discount_value") is None:
                missing.append("discount_value")
            if missing:
                reply = extraction.follow_up_question or "What coupon code, discount type (percentage/fixed), and discount value?"
                session.add_message("assistant", reply)
                return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

            payload = _build_coupon_payload(session.collected)

            # Handle Phase 2 explicit confirmation or cancellation
            if session.pending_confirmation and session.pending_intent == "create_coupon":
                if extraction.confirmation_intent == "cancel":
                    self._clear_pending(session)
                    session.collected = {}
                    reply = "No problem, cancelled — no coupon was created."
                    session.add_message("assistant", reply)
                    return {"status": "cancelled", "reply": reply, "coupon_id": None, "missing_fields": []}

                if extraction.confirmation_intent == "confirm":
                    ok, reason = validate_pending_confirmation(
                        session.pending_confirmation_record,
                        user_id=actor_user_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        agent_type="coupon_agent",
                        action="create_coupon",
                        payload=payload,
                    )
                    if not ok:
                        self._clear_pending(session)
                        reply = reason or "Confirmation verification failed."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "coupon_id": None, "missing_fields": []}

                    result = await tool_registry.execute_tool(
                        "create_coupon",
                        {
                            "tenant_id": tenant_id,
                            "actor_user_id": actor_user_id,
                            "code": payload["code"],
                            "discount_type": payload["discount_type"],
                            "discount_value": payload["discount_value"],
                            "min_order_amount": payload["min_order_amount"],
                            "max_uses": payload["max_uses"],
                            "valid_days": payload["valid_days"],
                            "approval_code": payload["approval_code"],
                        },
                    )
                    data = result.get("result") or {}
                    session.pending_confirmation_record = mark_confirmation_consumed(
                        session.pending_confirmation_record
                    )
                    self._clear_pending(session)

                    if not data.get("success"):
                        reply = data.get("error") or "Couldn't create that coupon."
                        session.add_message("assistant", reply)
                        return {"status": "invalid_input", "reply": reply, "coupon_id": None, "missing_fields": []}

                    unit_str = "%" if data["discount_type"] == "percentage" else " INR"
                    reply = (
                        f"Created coupon {data['code']}: {data['discount_value']}{unit_str} off, "
                        f"valid until {data['valid_until']}."
                    )
                    session.add_message("assistant", reply)
                    session.collected = {}
                    return {"status": "action_taken", "reply": reply, "coupon_id": data["coupon_id"], "missing_fields": []}

                summary = _format_summary(payload)
                reply = "Sorry, I didn't catch a clear yes or no. " + summary
                session.add_message("assistant", reply)
                return {"status": "needs_confirmation", "reply": reply, "missing_fields": []}

            # Phase 1: Validate strictly + check manager approval BEFORE proposing confirmation
            err = _precheck_coupon_request(tenant_id, actor_user_id, payload)
            if err:
                session.add_message("assistant", err)
                return {"status": "invalid_input", "reply": err, "coupon_id": None, "missing_fields": []}

            session.pending_confirmation_record = issue_pending_confirmation(
                user_id=actor_user_id,
                tenant_id=tenant_id,
                session_id=session_id,
                agent_type="coupon_agent",
                action="create_coupon",
                payload=payload,
            )
            session.pending_confirmation = True
            session.pending_intent = "create_coupon"
            summary = _format_summary(payload)
            session.add_message("assistant", summary)
            return {"status": "needs_confirmation", "reply": summary, "missing_fields": []}

        reply = "I'm not sure what you'd like me to do — could you clarify?"
        session.add_message("assistant", reply)
        return {"status": "ok", "reply": reply, "missing_fields": []}


coupon_conversation_agent = CouponConversationAgent()
