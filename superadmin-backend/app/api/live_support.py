"""Platform live-support chat — REST + WebSocket.

A real-time channel between a tenant-side requester (a tenant admin/operator)
and a platform support agent (a super-admin). Mounted at
/api/superadmin/support.

Identity comes from the monolith JWT claims (`sub`, `email`, `role`). A caller
whose `role` claim is `superadmin` is treated as a platform agent (sees every
conversation); anyone else is a requester and may access only conversations
they opened.
"""
import datetime
from typing import List, Optional

from fastapi import (
    APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect,
    status,
)
from sqlalchemy.orm import Session

from app.core.deps import get_current_claims, get_db
from app.core import auth_cookies
from app.core.security import decode_access_token
from app.core.ws_manager import support_manager
from app.database import SessionLocal
from app.models.live_support import SupportConversation, SupportMessage
from app.schemas.live_support import (
    ConversationCreate,
    ConversationDetail,
    ConversationOut,
    ConversationStatusUpdate,
    MessageCreate,
    MessageOut,
)

router = APIRouter(prefix="/superadmin/support", tags=["Platform Live Support"])


# ---------------------------------------------------------------------------
# Claim helpers
# ---------------------------------------------------------------------------
def _claim_user_id(claims: dict) -> int:
    sub = claims.get("sub")
    try:
        return int(sub)
    except (TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Invalid token subject")


def _is_agent(claims: dict) -> bool:
    return claims.get("role") == "superadmin"


def _room(conversation_id: int) -> str:
    return f"psupport:{conversation_id}"


def _can_access(claims: dict, conv: SupportConversation) -> bool:
    if _is_agent(claims):
        return True
    return conv.requester_id == _claim_user_id(claims)


def _enrich(db: Session, conv: SupportConversation, viewer_id: int) -> ConversationOut:
    out = ConversationOut.model_validate(conv)
    last = (
        db.query(SupportMessage)
        .filter(SupportMessage.conversation_id == conv.id)
        .order_by(SupportMessage.created_at.desc())
        .first()
    )
    if last is not None and last.body:
        out.last_message_preview = last.body[:120]
    out.unread_count = (
        db.query(SupportMessage)
        .filter(
            SupportMessage.conversation_id == conv.id,
            SupportMessage.sender_id != viewer_id,
            SupportMessage.read_at.is_(None),
        )
        .count()
    )
    return out


def _serialize_message(msg: SupportMessage) -> dict:
    return MessageOut.model_validate(msg).model_dump(mode="json")


def _persist_message(db: Session, conv: SupportConversation, claims: dict,
                     body: str, attachment_url: Optional[str] = None) -> SupportMessage:
    now = datetime.datetime.utcnow()
    is_staff = _is_agent(claims)
    msg = SupportMessage(
        conversation_id=conv.id,
        sender_id=_claim_user_id(claims),
        sender_email=claims.get("email"),
        sender_role=claims.get("role") or "user",
        sender_name=claims.get("email"),
        is_staff=is_staff,
        body=body,
        attachment_url=attachment_url,
        created_at=now,
    )
    conv.last_message_at = now
    if not is_staff and conv.status in ("resolved", "closed"):
        conv.status = "open"
        conv.closed_at = None
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg


# ---------------------------------------------------------------------------
# REST
# ---------------------------------------------------------------------------
@router.post("/conversations", response_model=ConversationDetail, status_code=201)
def create_conversation(
    body: ConversationCreate,
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    now = datetime.datetime.utcnow()
    conv = SupportConversation(
        tenant_id=body.tenant_id or (int(claims["tenant_id"]) if claims.get("tenant_id") else None),
        requester_id=_claim_user_id(claims),
        requester_email=claims.get("email"),
        requester_name=claims.get("email"),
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
        sender_id=_claim_user_id(claims),
        sender_email=claims.get("email"),
        sender_role=claims.get("role") or "user",
        sender_name=claims.get("email"),
        is_staff=_is_agent(claims),
        body=body.message,
        created_at=now,
    )
    db.add(msg)
    db.commit()
    db.refresh(conv)
    detail = ConversationDetail.model_validate(conv)
    detail.messages = [MessageOut.model_validate(m) for m in conv.messages]
    return detail


@router.get("/conversations", response_model=List[ConversationOut])
def list_conversations(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    q = db.query(SupportConversation)
    if not _is_agent(claims):
        q = q.filter(SupportConversation.requester_id == _claim_user_id(claims))
    if status_filter:
        q = q.filter(SupportConversation.status == status_filter)
    convs = q.order_by(SupportConversation.last_message_at.desc()).limit(200).all()
    viewer = _claim_user_id(claims)
    return [_enrich(db, c, viewer) for c in convs]


@router.get("/inbox", response_model=List[ConversationOut])
def agent_inbox(
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    if not _is_agent(claims):
        raise HTTPException(status_code=403, detail="Platform agents only")
    convs = (
        db.query(SupportConversation)
        .filter(SupportConversation.status.in_(["open", "pending"]))
        .order_by(SupportConversation.last_message_at.desc())
        .limit(200)
        .all()
    )
    viewer = _claim_user_id(claims)
    return [_enrich(db, c, viewer) for c in convs]


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: int,
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(claims, conv):
        raise HTTPException(status_code=403, detail="Not permitted")
    viewer = _claim_user_id(claims)
    db.query(SupportMessage).filter(
        SupportMessage.conversation_id == conv.id,
        SupportMessage.sender_id != viewer,
        SupportMessage.read_at.is_(None),
    ).update({SupportMessage.read_at: datetime.datetime.utcnow()}, synchronize_session=False)
    db.commit()
    db.refresh(conv)
    detail = ConversationDetail.model_validate(conv)
    detail.messages = [MessageOut.model_validate(m) for m in conv.messages]
    return detail


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut, status_code=201)
async def post_message(
    conversation_id: int,
    body: MessageCreate,
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(claims, conv):
        raise HTTPException(status_code=403, detail="Not permitted")
    # An agent answering claims the conversation.
    if _is_agent(claims) and conv.assigned_agent_id is None:
        conv.assigned_agent_id = _claim_user_id(claims)
        conv.assigned_agent_email = claims.get("email")
        if conv.status == "open":
            conv.status = "pending"
    msg = _persist_message(db, conv, claims, body.body, body.attachment_url)
    await support_manager.broadcast(
        _room(conv.id), {"type": "message", "message": _serialize_message(msg)}
    )
    return MessageOut.model_validate(msg)


@router.post("/conversations/{conversation_id}/status", response_model=ConversationOut)
async def update_status(
    conversation_id: int,
    body: ConversationStatusUpdate,
    claims: dict = Depends(get_current_claims),
    db: Session = Depends(get_db),
):
    conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
    if conv is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if not _can_access(claims, conv):
        raise HTTPException(status_code=403, detail="Not permitted")
    conv.status = body.status
    conv.closed_at = datetime.datetime.utcnow() if body.status in ("resolved", "closed") else None
    db.commit()
    db.refresh(conv)
    await support_manager.broadcast(_room(conv.id), {"type": "status", "status": conv.status})
    return _enrich(db, conv, _claim_user_id(claims))


# ---------------------------------------------------------------------------
# WebSocket
# ---------------------------------------------------------------------------
@router.websocket("/ws/{conversation_id}")
async def support_ws(websocket: WebSocket, conversation_id: int, token: Optional[str] = Query(default=None)):
    token = auth_cookies.websocket_token(websocket, token)
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    claims = decode_access_token(token)
    if claims is None or claims.get("sub") is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    if claims.get("mfa_pending"):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    from app.core.revocation import is_revoked
    if is_revoked(claims.get("jti")):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    db = SessionLocal()
    try:
        conv = db.query(SupportConversation).filter(SupportConversation.id == conversation_id).first()
        if conv is None or not _can_access(claims, conv):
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
                    conv = db.query(SupportConversation).filter(
                        SupportConversation.id == conversation_id
                    ).first()
                    if _is_agent(claims) and conv.assigned_agent_id is None:
                        conv.assigned_agent_id = _claim_user_id(claims)
                        conv.assigned_agent_email = claims.get("email")
                    msg = _persist_message(db, conv, claims, text[:4000], data.get("attachment_url"))
                    await support_manager.broadcast(
                        room, {"type": "message", "message": _serialize_message(msg)}
                    )
        except WebSocketDisconnect:
            pass
        finally:
            await support_manager.disconnect(room, websocket)
    finally:
        db.close()
