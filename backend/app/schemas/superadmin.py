from typing import Optional, List, Any, Dict
from datetime import datetime
from pydantic import BaseModel, EmailStr


class TenantBase(BaseModel):
    company_name: str
    slug: str
    legal_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = "India"
    gst_number: Optional[str] = None
    plan_id: Optional[int] = None


class TenantCreate(TenantBase):
    admin_name: str
    admin_email: str
    admin_password: str
    admin_phone: Optional[str] = None
    subscription_duration_months: Optional[int] = 1
    custom_monthly_price: Optional[float] = None
    initial_features: Optional[List[str]] = None


class TenantUpdate(BaseModel):
    company_name: Optional[str] = None
    legal_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    gst_number: Optional[str] = None
    plan_id: Optional[int] = None
    status: Optional[str] = None
    is_active: Optional[bool] = None
    subscription_ends_at: Optional[datetime] = None
    grace_period_days: Optional[int] = None


class TenantStatusUpdate(BaseModel):
    status: str  # active, trial, suspended, cancelled, expired


class TenantOut(TenantBase):
    id: int
    status: str
    is_active: bool
    created_at: datetime
    activation_date: Optional[datetime] = None
    subscription_ends_at: Optional[datetime] = None
    last_payment_date: Optional[datetime] = None
    is_expired: bool = False
    days_until_expiration: Optional[int] = None
    plan_name: Optional[str] = None
    users_count: int = 0
    shipments_count: int = 0
    customers_count: int = 0
    features: Optional[List[Dict[str, Any]]] = None

    class Config:
        from_attributes = True


class PlanCreate(BaseModel):
    name: str
    code: str
    price_monthly: float
    price_annual: float
    max_users: int = 10
    max_shipments_per_month: int = 500
    max_customers: int = 1000
    features: Optional[str] = "{}"


class PlanUpdate(BaseModel):
    name: Optional[str] = None
    price_monthly: Optional[float] = None
    price_annual: Optional[float] = None
    max_users: Optional[int] = None
    max_shipments_per_month: Optional[int] = None
    max_customers: Optional[int] = None
    features: Optional[str] = None
    is_active: Optional[bool] = None


class PlanOut(PlanCreate):
    id: int
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class FeatureFlagUpdate(BaseModel):
    feature_key: str
    is_enabled: bool
    config: Optional[str] = "{}"


class GlobalIntegrationOut(BaseModel):
    id: int
    provider_code: str
    name: str
    category: str
    is_enabled: bool
    environment: str
    credentials_json: Optional[str] = "{}"
    supported_services: str
    supported_countries: str
    updated_at: datetime

    class Config:
        from_attributes = True


class GlobalIntegrationUpdate(BaseModel):
    name: Optional[str] = None
    is_enabled: Optional[bool] = None
    environment: Optional[str] = None
    api_key: Optional[str] = None
    api_secret: Optional[str] = None
    account_number: Optional[str] = None
    meter_number: Optional[str] = None
    webhook_secret: Optional[str] = None
    credentials_json: Optional[str] = None
    supported_services: Optional[str] = None
    supported_countries: Optional[str] = None


class IntegrationTestRequest(BaseModel):
    provider_code: Optional[str] = None
    environment: Optional[str] = "sandbox"
    api_key: Optional[str] = None
    api_secret: Optional[str] = None
    account_number: Optional[str] = None


class IntegrationTestResponse(BaseModel):
    success: bool
    provider_code: str
    message: str
    latency_ms: float
    details: Dict[str, Any]


class GlobalMasterDataCreate(BaseModel):
    category: str
    code: str
    name: str
    parent_code: Optional[str] = None
    metadata_json: Optional[str] = "{}"


class GlobalMasterDataOut(GlobalMasterDataCreate):
    id: int
    is_active: bool

    class Config:
        from_attributes = True


class ExpiringTenantOut(BaseModel):
    tenant_id: int
    company_name: str
    slug: str
    email: Optional[str]
    phone: Optional[str]
    status: str
    plan_name: str
    subscription_ends_at: Optional[datetime]
    days_remaining: int
    is_expired: bool
    reminder_sent_at: Optional[datetime]


class AIReminderRequest(BaseModel):
    tenant_id: int
    channel: str = "all"  # email, whatsapp, in_app, all
    custom_message: Optional[str] = None
    offer_discount_pct: Optional[float] = 0.0


class AIReminderResponse(BaseModel):
    success: bool
    tenant_id: int
    tenant_name: str
    channel: str
    message: str
    sent_at: datetime


class SuperAdminDashboardStats(BaseModel):
    total_tenants: int
    active_tenants: int
    trial_tenants: int
    suspended_tenants: int
    expired_tenants: int
    expiring_soon_tenants: int
    total_users: int
    total_customers: int
    total_shipments: int
    today_shipments: int
    monthly_shipments: int
    platform_revenue_inr: float
    active_integrations: int
    system_health_status: str
    tenant_growth: List[Dict[str, Any]]
    usage_by_tenant: List[Dict[str, Any]]
    expiring_tenants: List[ExpiringTenantOut]


class SystemHealthResponse(BaseModel):
    overall_status: str  # Healthy, Warning, Degraded, Down
    database: Dict[str, Any]
    api_server: Dict[str, Any]
    integrations: List[Dict[str, Any]]
    memory_usage_mb: float
    timestamp: datetime


class ImpersonateResponse(BaseModel):
    access_token: str
    token_type: str
    tenant_id: int
    tenant_name: str
    user_id: int
    email: str
    role: str


class ImpersonateExchangeResponse(BaseModel):
    """Returned by POST /superadmin/impersonate/{id}. Contains NO JWT."""
    exchange_code: str
    tenant_id: int
    tenant_name: str
    expires_in: int  # seconds until code expires
    audit_ref: str


class ImpersonateRedeemResponse(BaseModel):
    """Returned by POST /auth/impersonation/redeem. Contains the actual JWT."""
    access_token: str
    token_type: str = "bearer"
    tenant_id: int
    tenant_name: str
    audit_ref: str
