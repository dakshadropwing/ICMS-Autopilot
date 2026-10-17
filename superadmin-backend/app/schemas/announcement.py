import datetime
from typing import Optional, Literal
from pydantic import BaseModel, Field


class AnnouncementCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    message: str = Field(..., min_length=2)
    severity: Literal["info", "warning", "critical", "maintenance"] = "info"
    target_tenant_id: Optional[int] = None
    target_role: Optional[str] = None
    is_active: bool = True
    is_dismissible: bool = True
    link_url: Optional[str] = None
    link_label: Optional[str] = None
    starts_at: Optional[datetime.datetime] = None
    expires_at: Optional[datetime.datetime] = None


class AnnouncementPatch(BaseModel):
    title: Optional[str] = None
    message: Optional[str] = None
    severity: Optional[Literal["info", "warning", "critical", "maintenance"]] = None
    target_tenant_id: Optional[int] = None
    target_role: Optional[str] = None
    is_active: Optional[bool] = None
    is_dismissible: Optional[bool] = None
    link_url: Optional[str] = None
    link_label: Optional[str] = None
    starts_at: Optional[datetime.datetime] = None
    expires_at: Optional[datetime.datetime] = None


class AnnouncementOut(BaseModel):
    id: int
    title: str
    message: str
    severity: str
    target_tenant_id: Optional[int] = None
    target_role: Optional[str] = None
    is_active: bool
    is_dismissible: bool
    link_url: Optional[str] = None
    link_label: Optional[str] = None
    starts_at: datetime.datetime
    expires_at: Optional[datetime.datetime] = None
    created_by: Optional[str] = None
    created_at: datetime.datetime
    updated_at: datetime.datetime

    class Config:
        from_attributes = True
