"""Live support chat — REST + WebSocket.

Customers open a conversation and exchange messages in real time with support
staff. Messages persist to the database and stream to every participant over a
WebSocket room (see app/core/ws_manager.py). REST endpoints cover history,
listing, the staff inbox, sending (fallback when a socket isn't open), and
conversation lifecycle (assign / status).

Authorisation:
  * A customer may access only conversations they opened.
  * Staff (holders of the `support.view` permission) may access conversations
    within their tenant; `superadmin` sees all tenants.
"""
import datetime
import re
from typing import List, Optional

from fastapi import (
    APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect,
    status,
)
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.config import settings
from app.core.rbac import user_has_permission
from app.core import auth_cookies
from app.core.security import decode_access_token
from app.core.ws_manager import support_manager
from app.database import SessionLocal
from app.models.live_support import SupportConversation, SupportMessage
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.schemas.live_support import (
    AssignAgentRequest,
    ConversationCreate,
    ConversationDetail,
    ConversationOut,
    ConversationStatusUpdate,
    MessageCreate,
    MessageOut,
)

router = APIRouter(prefix="/support/live", tags=["live-support"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _is_staff(db: Session, user: User) -> bool:
    if user.role in ("superadmin", "admin", "operations", "crm", "marketing", "finance", "hub_manager", "support"):
        return True
    if user.role == "customer":
        return False
    return user_has_permission(db, user, "support.respond")


def _has_human_staff_replied(db: Session, conv: SupportConversation) -> bool:
    """Return True if a human (non-bot) staff agent has already sent a message in this conversation.
    Used to suppress bot replies once a live agent takes over the conversation.
    """
    return db.query(SupportMessage).filter(
        SupportMessage.conversation_id == conv.id,
        SupportMessage.is_staff == True,
        SupportMessage.sender_role != "bot",
    ).first() is not None


def _room(conversation_id: int) -> str:
    return f"support:{conversation_id}"


def _can_access(db: Session, user: User, conv: SupportConversation) -> bool:
    if conv.customer_id == user.id:
        return True
    if not _is_staff(db, user):
        return False
    if user.role == "superadmin":
        return True
    # Staff are scoped to their own tenant.
    return conv.tenant_id == user.tenant_id


def _enrich(db: Session, conv: SupportConversation, viewer: User) -> ConversationOut:
    out = ConversationOut.model_validate(conv)
    if conv.customer is not None:
        out.customer_name = conv.customer.full_name
        out.customer_email = conv.customer.email
    last = (
        db.query(SupportMessage)
        .filter(SupportMessage.conversation_id == conv.id)
        .order_by(SupportMessage.created_at.desc(), SupportMessage.id.desc())
        .first()
    )
    if last is not None:
        out.last_message_preview = (last.body[:120]) if last.body else None
    out.unread_count = _unread_count(db, conv, viewer)
    return out


def _unread_count(db: Session, conv: SupportConversation, viewer: User) -> int:
    """Unread messages for this viewer, tracked per participant.

    The customer's unread are staff/bot messages (is_staff=True) after their
    own read pointer; staff's unread are the customer's messages (is_staff=False)
    after the shared staff pointer. Using is_staff (not sender_id) also means bot
    replies — which are persisted under the customer's id — still count as unread
    for the customer.
    """
    is_customer = viewer.id == conv.customer_id
    pointer = conv.customer_last_read_at if is_customer else conv.staff_last_read_at
    q = db.query(SupportMessage).filter(SupportMessage.conversation_id == conv.id)
    q = q.filter(SupportMessage.is_staff.is_(True) if is_customer else SupportMessage.is_staff.is_(False))
    if pointer is not None:
        q = q.filter(SupportMessage.created_at > pointer)
    return q.count()


def _serialize_message(msg: SupportMessage) -> dict:
    return MessageOut.model_validate(msg).model_dump(mode="json")


# ---------------------------------------------------------------------------
# Bot Assistant Intelligence
# ---------------------------------------------------------------------------
def _generate_bot_reply(db: Session, customer: User, text: str) -> str:
    lower = text.lower().strip()
    
    # 1. Tracking query / AWB / Booking number
    found_awb = re.search(r'(?:AWB[:\s#-]*|BOOKING[:\s#-]*|TRACKING[:\s#-]*|\b)(UNX[-A-Z0-9]+|EXP[-A-Z0-9]+|[A-Z]{2,3}[0-9]{7,12}|[0-9]{8,14})\b', text, re.IGNORECASE)
    shipment = None
    if found_awb:
        code = found_awb.group(1).upper()
        # Look up by awb_number or booking_number.
        # Prefer matching customer's own shipment; fall back to tenant-scoped lookup if customer has none.
        shipment = db.query(Shipment).filter(
            or_(Shipment.awb_number == code, Shipment.booking_number == code),
            Shipment.customer_id == customer.id,
        ).first()
        if not shipment and customer.role in ("superadmin", "admin", "operations", "support"):
            shipment = db.query(Shipment).filter(
                or_(Shipment.awb_number == code, Shipment.booking_number == code)
            ).first()

    tracking_intent = any(w in lower for w in ("track", "status", "where", "awb", "courier", "parcel", "delivery update", "package", "consignment"))
    if tracking_intent or found_awb:
        if not shipment:
            shipment = db.query(Shipment).filter(
                Shipment.customer_id == customer.id
            ).order_by(Shipment.created_at.desc()).first()

        if shipment:
            latest_ev = db.query(TrackingEvent).filter(
                TrackingEvent.shipment_id == shipment.id
            ).order_by(TrackingEvent.timestamp.desc()).first()

            status_icons = {
                "delivered": "✅ DELIVERED",
                "out_for_delivery": "🚚 OUT FOR DELIVERY",
                "in_transit": "✈️ IN TRANSIT",
                "customs_cleared": "🛃 CUSTOMS CLEARED",
                "received_hub": "🏢 AT TRANSIT HUB",
                "picked_up": "📦 PICKED UP",
                "booked": "📝 BOOKING CONFIRMED",
                "ndr": "⚠️ DELIVERY EXCEPTION (ACTION NEEDED)",
                "on_hold": "⏳ HELD IN TRANSIT",
            }
            status_text = status_icons.get(shipment.status.lower(), f"📍 {shipment.status.replace('_', ' ').upper()}")
            ev_desc = latest_ev.description if latest_ev else f"Current state: {shipment.status.replace('_', ' ').title()}"
            ev_loc = f" ({latest_ev.location})" if latest_ev and latest_ev.location else ""
            ev_time = f" · {latest_ev.timestamp.strftime('%d %b, %H:%M IST')}" if latest_ev and latest_ev.timestamp else ""
            est_del = f"\n• 📅 **Estimated Delivery**: {shipment.estimated_delivery_date.strftime('%d %b %Y')}" if shipment.estimated_delivery_date else ""

            exception_note = ""
            if shipment.status.lower() in ("ndr", "on_hold"):
                exception_note = (
                    "\n\n⚠️ **Action Required**: Our delivery partner recorded an unfulfilled delivery attempt. "
                    "Our live operations desk has flagged this for immediate re-attempt. Please reply here if you'd like to update your delivery address or phone."
                )

            return (
                f"📦 **Live Shipment Telemetry Report**\n"
                f"• **Booking #**: `{shipment.booking_number}`\n"
                f"• **AWB #**: `{shipment.awb_number or 'Assigned upon flight manifest'}`\n"
                f"• **Route**: {shipment.sender_city or 'India'} → {shipment.receiver_city or shipment.receiver_country}\n"
                f"• **Carrier Partner**: {shipment.courier_name or 'International Air Express'}\n"
                f"• **Current Milestone**: {status_text}\n"
                f"• **Latest Activity**: {ev_desc}{ev_loc}{ev_time}"
                f"{est_del}"
                f"{exception_note}\n\n"
                f"⚡ *Automated Status by UniEx Telemetry Engine. Our live operations desk is also active in this room if you need further escalation.*"
            )
        else:
            return (
                "📦 **Track Your Shipment**\n"
                "I couldn't locate an active booking under your profile. Please provide your **AWB Number** (e.g. `UNX-1002`) or **Booking ID** so I can pull live flight and transit telemetry for you."
            )

            
    # 2. Rates / Pricing inquiry
    if any(w in lower for w in ("rate", "price", "tariff", "cost", "how much", "quote", "charge", "pricing")):
        return (
            "✈️ **UniEx Express Rates & Tariffs**\n"
            "• 🇺🇸 **United States**: from ₹1,672 (2–4 Days)\n"
            "• 🇬🇧 **United Kingdom**: from ₹1,750 (2–4 Days)\n"
            "• 🇦🇪 **United Arab Emirates**: from ₹1,450 (1–2 Days)\n"
            "• 🇨🇦 **Canada**: from ₹1,950 (3–5 Days)\n"
            "• 🇦🇺 **Australia**: from ₹1,850 (3–5 Days)\n"
            "• 🇩🇪 **Germany**: from ₹1,800 (2–4 Days)\n"
            "• 🇸🇬 **Singapore**: from ₹1,550 (1–3 Days)\n\n"
            "All bookings include **100% Free Doorstep Pickup** across India and automated **CSB-V Customs Filing**."
        )
        
    # 3. Customs / Prohibited items / Restrictions
    if any(w in lower for w in ("custom", "prohibited", "allowed", "permit", "sweet", "food", "medicine", "rx", "spice", "pickl")):
        return (
            "📋 **Customs & Permitted Courier Items Guidelines**\n"
            "• ✅ **Permitted**: Commercially packed shelf-stable sweets, roasted dry snacks & spices, stitched garments, university transcripts, business documents, electronics (no loose lithium batteries), prescription medicines (with doctor's Rx & chemist invoice).\n"
            "• ⚠️ **Strict Prohibitions**: Fresh perishable foods, raw seeds/soil, meat/poultry products, loose power banks/batteries.\n"
            "• 🛡️ **Customs Guarantee**: UniEx automatically generates itemized Performa Invoices with 6-digit HS codes and files Indian Customs CSB-V documentation."
        )
        
    # 4. Agent / Human request
    if any(w in lower for w in ("agent", "human", "person", "representative", "staff", "talk to", "support team")):
        return (
            "👤 **Connecting You to Live Operations Staff**\n"
            "I have notified our support desk in the Admin Portal. An agent will reply directly in this chat thread shortly. Feel free to share your booking or questions in the meantime!"
        )
        
    # 5. Greetings / Default
    if any(w in lower for w in ("hi", "hello", "hey", "help", "morning", "evening", "start", "need help")):
        return (
            f"👋 Hello {customer.full_name or 'there'}! Welcome to UniEx Live Support.\n\n"
            f"I am the UniEx Automated Assistant. How can I help you today?\n"
            f"• 📦 **Track Shipment** (Type your AWB or booking number)\n"
            f"• ✈️ **Check International Rates** (Ask for country rates)\n"
            f"• 📋 **Customs & Permitted Items** (Ask about food, clothes, medicines)\n"
            f"• 👤 **Live Support Agent** (Ask to speak with staff)\n\n"
            f"Our operations team in the Admin Portal is also actively monitoring this chat thread."
        )
        
    # Generic fallback
    return (
        "💬 Thank you for reaching out! I have logged your message and alerted our operations desk in the Admin Portal. A live support agent will respond here shortly. If you have an AWB or booking reference, please feel free to drop it below."
    )


def _persist_bot_reply(db: Session, conv: SupportConversation, customer: User, customer_text: str) -> Optional[SupportMessage]:
    now = datetime.datetime.utcnow() + datetime.timedelta(seconds=1)
    bot_text = _generate_bot_reply(db, customer, customer_text)
    if not bot_text:
        return None
    msg = SupportMessage(
        conversation_id=conv.id,
        sender_id=customer.id,
        sender_role="bot",
        sender_name="UniEx Assistant Bot",
        is_staff=True,
        body=bot_text,
        created_at=now,
    )
    conv.last_message_at = now
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


# ---------------------------------------------------------------------------
# REST — conversations
# ---------------------------------------------------------------------------
@router.post("/conversations", response_model=ConversationDetail, status_code=201)
async def create_conversation(
    body: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Open a new live-support conversation with an opening message."""
    user = current_user
    now = datetime.datetime.utcnow()
    conv = SupportConversation(
        tenant_id=user.tenant_id or (getattr(settings, "DEFAULT_TENANT_ID", 1) or 1),
        customer_id=user.id,
        subject=body.subject or "Support Request",
        status="open",
        priority=body.priority if body.priority in ("low", "normal", "high", "urgent") else "normal",
        created_at=now,
        last_message_at=now,
    )
    db.add(conv)
    db.flush()

    msg = SupportMessage(
        conversation_id=conv.id,
        sender_id=user.id,
        sender_role=user.role or "customer",
        sender_name=user.full_name,
        is_staff=False,
        body=body.message,
        created_at=now,
    )
    db.add(msg)
    db.commit()

    # Generate bot reply only if no human agent has responded yet
    bot_msg = None
    if not _is_staff(db, user) and not _has_human_staff_replied(db, conv):
        bot_msg = _persist_bot_reply(db, conv, user, body.message)

    db.refresh(conv)

    # Broadcast to room
    await support_manager.broadcast(
        _room(conv.id), {"type": "message", "message": _serialize_message(msg)}
    )
    if bot_msg:
        await support_manager.broadcast(
            _room(conv.id), {"type": "message", "message": _serialize_message(bot_msg)}
        )

    detail = ConversationDetail.model_validate(conv)
    detail.messages = [MessageOut.model_validate(m) for m in conv.messages]
    detail.customer_name = user.full_name
    detail.customer_email = user.email
    return detail


@router.get("/conversations", response_model=List[ConversationOut])
def list_conversations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List conversations. Staff see their tenant's; customers see their own."""
    user = current_user
    q = db.query(SupportConversation)
    if _is_staff(db, user):
        if user.role != "superadmin":
            q = q.filter(SupportConversation.tenant_id == user.tenant_id)
    else:
        q = q.filter(SupportConversation.customer_id == user.id)
    if status_filter:
        q = q.filter(SupportConversation.status == status_filter)
    convs = q.order_by(SupportConversation.last_message_at.desc()).limit(200).all()
    return [_enrich(db, c, user) for c in convs]


@router.get("/inbox", response_model=List[ConversationOut])
def staff_inbox(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Staff-only: open + pending conversations awaiting a response."""
    if not _is_staff(db, current_user):
        raise HTTPException(status_code=403, detail="Support staff only")
    q = db.query(SupportConversation).filter(
        SupportConversation.status.in_(["open", "pending"])
    )
    if current_user.role != "superadmin":
        q = q.filter(SupportConversation.tenant_id == current_user.tenant_id)
    convs = q.order_by(SupportConversation.last_message_at.desc()).limit(200).all()
    return [_enrich(db, c, current_user) for c in convs]


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user = current_user
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(db, user, conv):
        raise HTTPException(status_code=403, detail="Not permitted")

    # Mark everything read up to now for THIS participant only (per-participant
    # pointer — no longer clobbers the other side's unread count).
    now = datetime.datetime.utcnow()
    if user.id == conv.customer_id:
        conv.customer_last_read_at = now
    else:
        conv.staff_last_read_at = now
    db.commit()
    db.refresh(conv)

    detail = ConversationDetail.model_validate(conv)
    detail.messages = [MessageOut.model_validate(m) for m in conv.messages]
    if conv.customer is not None:
        detail.customer_name = conv.customer.full_name
        detail.customer_email = conv.customer.email
    return detail


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut, status_code=201)
async def post_message(
    conversation_id: int,
    body: MessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send a message via REST (fallback when no socket is open). Broadcasts."""
    user = current_user
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(db, user, conv):
        raise HTTPException(status_code=403, detail="Not permitted")
    if conv.status in ("resolved", "closed"):
        raise HTTPException(
            status_code=400,
            detail="This conversation has been marked as resolved and closed. Please open a new conversation.",
        )

    msg = _persist_message(db, conv, user, body.body, body.attachment_url)
    await support_manager.broadcast(
        _room(conv.id), {"type": "message", "message": _serialize_message(msg)}
    )
    if not _is_staff(db, user) and not _has_human_staff_replied(db, conv):
        bot_msg = _persist_bot_reply(db, conv, user, body.body)
        if bot_msg:
            await support_manager.broadcast(
                _room(conv.id), {"type": "message", "message": _serialize_message(bot_msg)}
            )
    return MessageOut.model_validate(msg)


@router.post("/conversations/{conversation_id}/status", response_model=ConversationOut)
async def update_status(
    conversation_id: int,
    body: ConversationStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    # Only staff change status, and only within their own tenant.
    if not _is_staff(db, current_user):
        raise HTTPException(status_code=403, detail="Only support staff can change conversation status.")
    if current_user.role != "superadmin" and conv.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    conv.status = body.status
    if body.status in ("resolved", "closed"):
        conv.closed_at = datetime.datetime.utcnow()
    else:
        conv.closed_at = None
    db.commit()
    db.refresh(conv)
    await support_manager.broadcast(
        _room(conv.id), {"type": "status", "status": conv.status, "closed_at": conv.closed_at.isoformat() if conv.closed_at else None}
    )
    return _enrich(db, conv, current_user)


@router.post("/conversations/{conversation_id}/assign", response_model=ConversationOut)
def assign_agent(
    conversation_id: int,
    body: AssignAgentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not _is_staff(db, current_user):
        raise HTTPException(status_code=403, detail="Support staff only")
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if current_user.role != "superadmin" and conv.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    agent = db.query(User).filter(User.id == body.agent_id).first()
    # The assignee must be a real support-staff member in the same tenant — never
    # a customer or a user from another tenant.
    if agent is None or not _is_staff(db, agent):
        raise HTTPException(status_code=404, detail="Agent not found")
    if current_user.role != "superadmin" and agent.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=400, detail="Agent must belong to your organisation.")
    conv.assigned_agent_id = agent.id
    if conv.status == "open":
        conv.status = "pending"
    db.commit()
    db.refresh(conv)
    return _enrich(db, conv, current_user)


# ---------------------------------------------------------------------------
# Persistence helper (shared by REST + WS)
# ---------------------------------------------------------------------------
def _safe_attachment_url(url: Optional[str]) -> Optional[str]:
    """Only allow http(s) attachment URLs — drop javascript:/data:/other schemes
    that would otherwise be stored and echoed to every participant (stored-XSS)."""
    if not url:
        return None
    u = url.strip()
    if u.lower().startswith("http://") or u.lower().startswith("https://"):
        return u
    return None


def _persist_message(
    db: Session, conv: SupportConversation, sender: User,
    body: str, attachment_url: Optional[str] = None,
) -> SupportMessage:
    now = datetime.datetime.utcnow()
    attachment_url = _safe_attachment_url(attachment_url)
    is_staff = _is_staff(db, sender) and sender.id != conv.customer_id
    msg = SupportMessage(
        conversation_id=conv.id,
        sender_id=sender.id,
        sender_role=sender.role or "customer",
        sender_name=sender.full_name,
        is_staff=is_staff,
        body=body,
        attachment_url=attachment_url,
        created_at=now,
    )
    conv.last_message_at = now
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------
@router.websocket("/ws/{conversation_id}")
async def support_ws(websocket: WebSocket, conversation_id: int, token: Optional[str] = Query(default=None)):
    """Real-time chat socket. Browser apps authenticate with their session cookie (?app=<portal|admin>, trusted
    Origin required); the legacy ?token=<JWT> form works only while AUTH_LEGACY_TOKEN_BODY is on.

    Inbound frames: {"type": "message", "body": "...", "attachment_url"?: "..."}
    Outbound frames: {"type": "message", "message": {...}} / {"type": "status", ...}
    """
    token = auth_cookies.websocket_token(websocket, token)
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    payload = decode_access_token(token)
    if payload is None or payload.get("sub") is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # Own DB session for the socket lifetime (get_db can't be used on WS).
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == int(payload["sub"])).first()
        if user is None or not user.is_active:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
        if conv is None or not _can_access(db, user, conv):
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return

        room = _room(conversation_id)
        await support_manager.connect(room, websocket)
        try:
            while True:
                data = await websocket.receive_json()
                if not isinstance(data, dict):
                    continue
                if data.get("type") == "ping":
                    await websocket.send_json({"type": "pong"})
                    continue
                if data.get("type") == "message":
                    text = (data.get("body") or "").strip()
                    if not text:
                        continue
                    # Reload conv to check current status
                    conv = db.query(SupportConversation).filter(
                        SupportConversation.id == conversation_id
                    ).first()
                    if conv is None or conv.status in ("resolved", "closed"):
                        await websocket.send_json({
                            "type": "error",
                            "message": "This conversation has been resolved and closed. Please open a new conversation.",
                        })
                        continue
                    msg = _persist_message(db, conv, user, text[:4000], data.get("attachment_url"))
                    await support_manager.broadcast(
                        room, {"type": "message", "message": _serialize_message(msg)}
                    )
                    if not _is_staff(db, user) and not _has_human_staff_replied(db, conv):
                        bot_msg = _persist_bot_reply(db, conv, user, text[:4000])
                        if bot_msg:
                            await support_manager.broadcast(
                                room, {"type": "message", "message": _serialize_message(bot_msg)}
                            )
        except WebSocketDisconnect:
            pass
        finally:
            await support_manager.disconnect(room, websocket)
    finally:
        db.close()
