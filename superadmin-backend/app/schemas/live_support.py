"""Pydantic schemas for platform live-support chat."""
import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


class MessageOut(BaseModel):
    id: int
    conversation_id: int
    sender_id: int
    sender_email: Optional[str] = None
    sender_role: str
    sender_name: Optional[str] = None
    is_staff: bool
    body: str
    attachment_url: Optional[str] = None
    created_at: datetime.datetime

    class Config:
        from_attributes = True


class ConversationOut(BaseModel):
    id: int
    tenant_id: Optional[int] = None
    requester_id: int
    requester_email: Optional[str] = None
    requester_name: Optional[str] = None
    subject: Optional[str] = None
    status: str
    priority: str
    assigned_agent_id: Optional[int] = None
    assigned_agent_email: Optional[str] = None
    created_at: datetime.datetime
    last_message_at: datetime.datetime
    unread_count: int = 0
    last_message_preview: Optional[str] = None

    class Config:
        from_attributes = True


class ConversationDetail(ConversationOut):
    messages: List[MessageOut] = Field(default_factory=list)


class ConversationCreate(BaseModel):
    subject: Optional[str] = Field(default=None, max_length=200)
    message: str = Field(min_length=1, max_length=4000)
    priority: str = Field(default="normal")
    tenant_id: Optional[int] = None


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    attachment_url: Optional[str] = None


class ConversationStatusUpdate(BaseModel):
    status: str = Field(pattern="^(open|pending|resolved|closed)$")
