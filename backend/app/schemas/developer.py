from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field, HttpUrl


class ApiKeyCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, description="Integration or system name (e.g. Shopify Connector)")
    scopes: List[str] = Field(default_factory=lambda: ["shipments:read", "rates:read"], description="Scoped permissions")
    expires_in_days: Optional[int] = Field(None, ge=1, le=365, description="Expiry duration in days")


class ApiKeyOut(BaseModel):
    id: int
    name: str
    key_prefix: str
    scopes: List[str]
    is_active: bool
    last_used_at: Optional[datetime] = None
    expires_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True


class ApiKeyCreatedOut(ApiKeyOut):
    raw_key: str = Field(..., description="Full secret API key. Only displayed once.")


class WebhookSubscriptionCreate(BaseModel):
    url: str = Field(..., description="Target HTTPS URL for outbound webhook POST payloads")
    description: Optional[str] = Field(None, max_length=255)
    events: List[str] = Field(
        default_factory=lambda: ["shipment.created", "shipment.status_updated", "shipment.delivered", "ndr.raised"],
        description="List of subscribed event names or ['*'] for all events",
    )


class WebhookSubscriptionUpdate(BaseModel):
    url: Optional[str] = None
    description: Optional[str] = None
    events: Optional[List[str]] = None
    is_active: Optional[bool] = None


class WebhookSubscriptionOut(BaseModel):
    id: int
    tenant_id: int
    url: str
    secret: str
    description: Optional[str] = None
    events: List[str]
    is_active: bool
    failure_count: int
    last_delivery_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class WebhookDeliveryLogOut(BaseModel):
    id: int
    subscription_id: int
    event_type: str
    payload: Dict[str, Any]
    response_status_code: Optional[int] = None
    response_body: Optional[str] = None
    execution_duration_ms: Optional[int] = None
    status: str
    attempt_number: int
    error_message: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class DeveloperOverviewOut(BaseModel):
    api_keys: List[ApiKeyOut]
    webhooks: List[WebhookSubscriptionOut]
    available_scopes: List[str]
    supported_events: List[str]
