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
from typing import List, Optional

from fastapi import (
    APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect,
    status,
)
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.rbac import user_has_permission
from app.core.security import decode_access_token
from app.core.ws_manager import support_manager
from app.database import SessionLocal
from app.models.live_support import SupportConversation, SupportMessage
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
    # The `customer` role holds `support.view` so a customer can see their OWN
    # chats — that does NOT make them support staff. Treating it as staff would
    # let a customer list/open other customers' conversations in the tenant.
    # Real staff are non-customer roles that carry the permission.
    if (user.role or "").lower() == "customer":
        return False
    return user_has_permission(db, user, "support.view")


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
        .order_by(SupportMessage.created_at.desc())
        .first()
    )
    if last is not None:
        out.last_message_preview = (last.body[:120]) if last.body else None
    # Unread = messages the viewer didn't send and hasn't been marked read.
    out.unread_count = (
        db.query(SupportMessage)
        .filter(
            SupportMessage.conversation_id == conv.id,
            SupportMessage.sender_id != viewer.id,
            SupportMessage.read_at.is_(None),
        )
        .count()
    )
    return out


def _serialize_message(msg: SupportMessage) -> dict:
    return MessageOut.model_validate(msg).model_dump(mode="json")


# ---------------------------------------------------------------------------
# REST — conversations
# ---------------------------------------------------------------------------
@router.post("/conversations", response_model=ConversationDetail, status_code=201)
def create_conversation(
    body: ConversationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Open a new live-support conversation with an opening message."""
    now = datetime.datetime.utcnow()
    conv = SupportConversation(
        tenant_id=current_user.tenant_id,
        customer_id=current_user.id,
        subject=body.subject,
        status="open",
        priority=body.priority if body.priority in ("low", "normal", "high", "urgent") else "normal",
        created_at=now,
        last_message_at=now,
    )
    db.add(conv)
    db.flush()

    msg = SupportMessage(
        conversation_id=conv.id,
        sender_id=current_user.id,
        sender_role=current_user.role or "customer",
        sender_name=current_user.full_name,
        is_staff=False,
        body=body.message,
        created_at=now,
    )
    db.add(msg)
    db.commit()
    db.refresh(conv)

    detail = ConversationDetail.model_validate(conv)
    detail.messages = [MessageOut.model_validate(m) for m in conv.messages]
    detail.customer_name = current_user.full_name
    detail.customer_email = current_user.email
    return detail


@router.get("/conversations", response_model=List[ConversationOut])
def list_conversations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List conversations. Staff see their tenant's; customers see their own."""
    q = db.query(SupportConversation)
    if _is_staff(db, current_user):
        if current_user.role != "superadmin":
            q = q.filter(SupportConversation.tenant_id == current_user.tenant_id)
    else:
        q = q.filter(SupportConversation.customer_id == current_user.id)
    if status_filter:
        q = q.filter(SupportConversation.status == status_filter)
    convs = q.order_by(SupportConversation.last_message_at.desc()).limit(200).all()
    return [_enrich(db, c, current_user) for c in convs]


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
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(db, current_user, conv):
        raise HTTPException(status_code=403, detail="Not permitted")

    # Mark inbound messages as read for this viewer.
    db.query(SupportMessage).filter(
        SupportMessage.conversation_id == conv.id,
        SupportMessage.sender_id != current_user.id,
        SupportMessage.read_at.is_(None),
    ).update({SupportMessage.read_at: datetime.datetime.utcnow()}, synchronize_session=False)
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
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(db, current_user, conv):
        raise HTTPException(status_code=403, detail="Not permitted")

    msg = _persist_message(db, conv, current_user, body.body, body.attachment_url)
    await support_manager.broadcast(
        _room(conv.id), {"type": "message", "message": _serialize_message(msg)}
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
    # Only staff change status (customers can close their own).
    if not _is_staff(db, current_user) and conv.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not permitted")
    conv.status = body.status
    if body.status in ("resolved", "closed"):
        conv.closed_at = datetime.datetime.utcnow()
    else:
        conv.closed_at = None
    db.commit()
    db.refresh(conv)
    await support_manager.broadcast(
        _room(conv.id), {"type": "status", "status": conv.status}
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
    agent = db.query(User).filter(User.id == body.agent_id).first()
    if agent is None:
        raise HTTPException(status_code=404, detail="Agent not found")
    conv.assigned_agent_id = agent.id
    if conv.status == "open":
        conv.status = "pending"
    db.commit()
    db.refresh(conv)
    return _enrich(db, conv, current_user)


# ---------------------------------------------------------------------------
# Persistence helper (shared by REST + WS)
# ---------------------------------------------------------------------------
def _persist_message(
    db: Session, conv: SupportConversation, sender: User,
    body: str, attachment_url: Optional[str] = None,
) -> SupportMessage:
    now = datetime.datetime.utcnow()
    is_staff = user_has_permission(db, sender, "support.view") and sender.id != conv.customer_id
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
    # A customer replying to a resolved chat reopens it.
    if not is_staff and conv.status in ("resolved", "closed"):
        conv.status = "open"
        conv.closed_at = None
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------
@router.websocket("/ws/{conversation_id}")
async def support_ws(websocket: WebSocket, conversation_id: int, token: Optional[str] = Query(default=None)):
    """Real-time chat socket. Authenticate via ?token=<JWT>.

    Inbound frames: {"type": "message", "body": "...", "attachment_url"?: "..."}
    Outbound frames: {"type": "message", "message": {...}} / {"type": "status", ...}
    """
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
                    # Reload conv to update last_message_at safely.
                    conv = db.query(SupportConversation).filter(
                        SupportConversation.id == conversation_id
                    ).first()
                    msg = _persist_message(db, conv, user, text[:4000], data.get("attachment_url"))
                    await support_manager.broadcast(
                        room, {"type": "message", "message": _serialize_message(msg)}
                    )
        except WebSocketDisconnect:
            pass
        finally:
            await support_manager.disconnect(room, websocket)
    finally:
        db.close()
