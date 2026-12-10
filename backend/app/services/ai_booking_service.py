"""Booking Agent — centralized request/service entry point.

Mirrors app/services/ai_pricing_service.py's shape (resolve/create the
durable conversation, hydrate the agent, invoke it, persist only what it
actually produced, audit the real mutation). Two differences from every
other agent's service layer here:

1. Hard authentication only — there is no optional-auth/anonymous branch.
   `shipment_service.create_shipment` always needs a real `customer_id`, and
   the real booking form (`POST /shipments`) itself hard-requires
   `Depends(get_current_user)` — this agent preserves that exactly rather
   than inventing an anonymous-booking path the product doesn't have.
2. The phone-on-file guard `book_shipment` performs at the route level
   (app/api/shipments.py) is reproduced here, once, before the agent ever
   runs — not inside the booking tool, which never receives a `User` object
   (see app/ai/tools/booking_tools.py's module docstring).

HTTP-level Idempotency-Key handling (protecting against a literal duplicate
HTTP submission racing the session-level check in `agent_state`) lives in
the route (app/api/ai_booking.py), reusing app/core/idempotency.py exactly
as app/api/fulfilment.py already does — not reimplemented here.
"""
import datetime
import logging
import uuid
from typing import Optional

from sqlalchemy.orm import Session

from app.ai.agents.booking_agent import booking_agent
from app.ai.llm_client import LLMProviderError, reset_ai_tenant_context, set_ai_tenant_context
from app.models.ai_conversation import AIConversation, AIMessage
from app.models.user import User
from app.schemas.ai import BookingAgentResponse
from app.services import audit_service

logger = logging.getLogger("icms.ai.booking_service")

AGENT_TYPE = "booking_agent"


def _get_or_create_conversation(
    db: Session, session_id: str, tenant_id: Optional[int], user: User,
) -> AIConversation:
    conv = (
        db.query(AIConversation)
        .filter(
            AIConversation.session_id == session_id,
            AIConversation.agent_type == AGENT_TYPE,
            AIConversation.tenant_id == tenant_id,
        )
        .order_by(AIConversation.id.desc())
        .first()
    )
    if conv is not None and conv.user_id is not None and conv.user_id != user.id:
        # A different authenticated identity reusing this session_id — never
        # continue someone else's in-progress booking (could otherwise leak
        # their collected sender/receiver addresses, or let a second user's
        # "confirm" book a shipment against the first user's account).
        conv = None
    if conv is None:
        conv = AIConversation(
            tenant_id=tenant_id,
            user_id=user.id,
            session_id=session_id,
            agent_type=AGENT_TYPE,
            agent_state={},
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
    return conv


def _load_history(db: Session, conversation: AIConversation):
    rows = (
        db.query(AIMessage)
        .filter(AIMessage.conversation_id == conversation.id)
        .order_by(AIMessage.created_at.asc(), AIMessage.id.asc())
        .limit(40)
        .all()
    )
    return [{"role": r.role, "content": r.content} for r in rows]


def _persist_new_turns(db: Session, conversation: AIConversation, history_before, session_id: str):
    full_history = booking_agent.get_session_history(session_id)
    new_turns = full_history[len(history_before):]
    for turn in new_turns:
        db.add(AIMessage(conversation_id=conversation.id, role=turn["role"], content=turn["content"]))
    conversation.last_message_at = datetime.datetime.utcnow()


async def handle_booking_request(
    db: Session,
    *,
    message: str,
    session_id: Optional[str],
    tenant_id: int,
    user: User,
    ip_address: Optional[str] = None,
    approval_token: Optional[str] = None,
) -> BookingAgentResponse:
    # Mirrors book_shipment's own guard (app/api/shipments.py) exactly — a
    # contact number must be on file before any booking, conversational or
    # not, since ops/pickup/notifications all depend on it existing.
    if not user.phone:
        return BookingAgentResponse(
            session_id=session_id or uuid.uuid4().hex,
            status="unavailable",
            reply="Please add a mobile number to your account before booking — you can update it in your profile.",
        )

    session_id = session_id or uuid.uuid4().hex
    conversation = _get_or_create_conversation(db, session_id, tenant_id, user)
    history_before = _load_history(db, conversation)
    booking_agent.hydrate_session(session_id, history_before, conversation.agent_state or {})

    tenant_ctx_tok = set_ai_tenant_context(tenant_id)
    try:
        result = await booking_agent.request_booking(
            message=message, session_id=session_id, customer_id=user.id, tenant_id=tenant_id,
            approval_token=approval_token,
        )
    except LLMProviderError as e:
        _persist_new_turns(db, conversation, history_before, session_id)
        audit_service.record(
            db, action="ai.provider_failure", actor=user,
            entity_type="ai_conversation", entity_id=conversation.id,
            reason=f"provider={e.provider}: {e.detail}"[:500],
            tenant_id=tenant_id, ip_address=ip_address,
        )
        db.commit()
        logger.error("Booking agent provider failure (session=%s, tenant=%s): %s", session_id, tenant_id, e)
        return BookingAgentResponse(
            session_id=session_id,
            status="unavailable",
            reply="I'm temporarily unable to process bookings — please try again shortly, or use the booking form directly.",
        )
    finally:
        reset_ai_tenant_context(tenant_ctx_tok)

    state = booking_agent.get_session_state(session_id)
    conversation.agent_state = state
    if result["status"] in ("booked",) and result.get("shipment_id") and not conversation.linked_entity_id:
        conversation.linked_entity_type = "shipment"
        conversation.linked_entity_id = result["shipment_id"]

    if result["status"] == "booked":
        audit_service.record(
            db, action="ai.shipment_booked", actor=user,
            entity_type="shipment", entity_id=result["shipment_id"],
            new_value={
                "booking_number": result.get("booking_number"),
                "awb_number": result.get("awb_number"),
                "total_price": result.get("total_price"),
                "currency": result.get("currency"),
            },
            reason=f"booking_agent session={session_id}",
            tenant_id=tenant_id, ip_address=ip_address,
        )

    _persist_new_turns(db, conversation, history_before, session_id)
    db.commit()

    return BookingAgentResponse(
        session_id=session_id,
        status=result["status"],
        reply=result["reply"],
        summary=result.get("summary"),
        approval_token=result.get("approval_token"),
        shipment_id=result.get("shipment_id"),
        booking_number=result.get("booking_number"),
        awb_number=result.get("awb_number"),
        courier_name=result.get("courier_name"),
        total_price=result.get("total_price"),
        currency=result.get("currency"),
        estimated_days=result.get("estimated_days"),
        missing_fields=result.get("missing_fields", []),
    )
