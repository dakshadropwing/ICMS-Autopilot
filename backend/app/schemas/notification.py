import datetime
from typing import Optional, List
from pydantic import BaseModel


class NotificationCreate(BaseModel):
    user_id: int
    title: str
    message: str
    type: str = "system"  # shipment, support, compliance, system, promo
    reference_id: Optional[str] = None


class NotificationOut(BaseModel):
    id: int
    user_id: int
    title: str
    message: str
    type: str
    reference_id: Optional[str] = None
    is_read: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class NotificationListResponse(BaseModel):
    unread_count: int
    notifications: List[NotificationOut]
