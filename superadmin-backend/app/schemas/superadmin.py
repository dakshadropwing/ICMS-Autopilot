import json
import re
from typing import Optional, List, Any, Dict, Literal
from datetime import datetime
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


PHONE_RE = re.compile(r'^\+?[\d\s\-()]{7,20}$')
GSTIN_RE = re.compile(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}[Zz][0-9A-Z]{1}$')
GENERAL_TAX_ID_RE = re.compile(r'^[A-Za-z0-9\-_/]{4,24}$')


class TenantBase(BaseModel):
    company_name: str = Field(..., min_length=2, max_length=255)
    slug: str = Field(..., min_length=2, max_length=63, pattern=r'^[a-z0-9]+(?:-[a-z0-9]+)*$')
    legal_name: Optional[str] = Field(None, max_length=255)
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    address: Optional[str] = Field(None, max_length=500)
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = "India"
    gst_number: Optional[str] = Field(None, max_length=32)
    plan_id: Optional[int] = None

    @field_validator("company_name")
    @classmethod
    def validate_company_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Company name must be at least 2 characters")
        return s

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: str) -> str:
        s = v.strip().lower()
        if not re.match(r'^[a-z0-9]+(?:-[a-z0-9]+)*$', s):
            raise ValueError("Slug must be lowercase alphanumeric with hyphens only")
        return s

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        s = v.strip()
        if not s:
            return None
        if not PHONE_RE.match(s):
            raise ValueError("Invalid phone number format")
        digits = re.sub(r'\D', '', s)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("Phone number must contain between 7 and 15 digits")
        return s

    @field_validator("gst_number")
    @classmethod
    def validate_gst(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        s = v.strip().upper()
        if not s:
            return None
        if not (GSTIN_RE.match(s) or GENERAL_TAX_ID_RE.match(s)):
            raise ValueError("Invalid GSTIN / Tax ID format")
        return s


class TenantCreate(TenantBase):
    admin_name: str = Field(..., min_length=2, max_length=100)
    admin_email: EmailStr
    admin_password: str = Field(..., min_length=8)
    admin_phone: Optional[str] = None
    subscription_duration_months: Optional[int] = Field(1, ge=1, le=60)
    custom_monthly_price: Optional[float] = Field(None, ge=0)
    initial_features: Optional[List[str]] = None

    @field_validator("admin_name")
    @classmethod
    def validate_admin_name(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 2:
            raise ValueError("Admin name must be at least 2 characters")
        return s

    @field_validator("admin_phone")
    @classmethod
    def validate_admin_phone(cls, v: Optional[str]) -> Optional[str]:
        if not v:
            return None
        s = v.strip()
        if not s:
            return None
        if not PHONE_RE.match(s):
            raise ValueError("Invalid admin phone number format")
        digits = re.sub(r'\D', '', s)
        if len(digits) < 7 or len(digits) > 15:
            raise ValueError("Admin phone number must contain between 7 and 15 digits")
        return s


class TenantUpdate(BaseModel):
    company_name: Optional[str] = Field(None, max_length=255)
    legal_name: Optional[str] = Field(None, max_length=255)
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    address: Optional[str] = Field(None, max_length=500)
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None
    gst_number: Optional[str] = Field(None, max_length=32)
    plan_id: Optional[int] = None
    status: Optional[Literal["active", "trial", "suspended", "cancelled", "expired"]] = None
    is_active: Optional[bool] = None
    subscription_ends_at: Optional[datetime] = None
    grace_period_days: Optional[int] = None
    webhook_url: Optional[str] = None


class TenantStatusUpdate(BaseModel):
    status: Literal["active", "trial", "suspended", "cancelled", "expired"]
    reason: Optional[str] = None


class TenantOut(TenantBase):
    id: int
    status: str
    is_active: bool
    provisioning_status: str = "ready"
    provisioning_error: Optional[str] = None
    created_at: Optional[datetime] = None
    activation_date: Optional[datetime] = None
    subscription_ends_at: Optional[datetime] = None
    last_payment_date: Optional[datetime] = None
    is_expired: bool = False
    days_until_expiration: Optional[int] = None
    plan_name: Optional[str] = None
    users_count: int = 0
    shipments_count: int = 0
    customers_count: int = 0
    kyc_status: str = "not_started"
    features: Optional[List[Dict[str, Any]]] = None
    webhook_url: Optional[str] = None

    class Config:
        from_attributes = True


# Minimums every plan must meet. Prices must be a real, positive amount; a plan
# with no seats, shipments or customers could never be used.
PLAN_MIN_PRICE = 1.0
PLAN_MIN_USERS = 1
PLAN_MIN_SHIPMENTS = 1
PLAN_MIN_CUSTOMERS = 1
_PLAN_FEATURE_KEY = re.compile(r"^[a-z][a-z0-9_]{1,40}$")


def canonical_plan_features(raw: Optional[str]) -> str:
    """Normalise a plan's feature entitlements to a JSON object ``{"key": true}``.

    Older plans stored a bare list of keys; both shapes are accepted so editing
    them does not require hand-writing JSON, and the result is always an object.
    """
    if raw is None or not str(raw).strip():
        return "{}"
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        raise ValueError("features must be valid JSON")
    if isinstance(parsed, list):
        parsed = {k: True for k in parsed}
    if not isinstance(parsed, dict):
        raise ValueError("features must be an object or a list of feature keys")
    if len(parsed) > 60:
        raise ValueError("too many features")
    out: Dict[str, bool] = {}
    for key, value in parsed.items():
        if not isinstance(key, str) or not _PLAN_FEATURE_KEY.match(key):
            raise ValueError(f"invalid feature key {key!r}")
        if not isinstance(value, bool):
            raise ValueError(f"feature {key!r} must be true or false")
        out[key] = value
    return json.dumps(out)


class PlanCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=60)
    code: str = Field(..., pattern=r"^[a-z0-9][a-z0-9_-]{1,29}$")
    price_monthly: float = Field(..., ge=PLAN_MIN_PRICE)
    price_annual: float = Field(..., ge=PLAN_MIN_PRICE)
    max_users: int = Field(10, ge=PLAN_MIN_USERS)
    max_shipments_per_month: int = Field(500, ge=PLAN_MIN_SHIPMENTS)
    max_customers: int = Field(1000, ge=PLAN_MIN_CUSTOMERS)
    features: Optional[str] = "{}"
    is_active: Optional[bool] = True

    @field_validator("name")
    @classmethod
    def _strip_name(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Plan name must be at least 2 characters")
        return v

    @field_validator("features")
    @classmethod
    def _features_shape(cls, v: Optional[str]) -> str:
        return canonical_plan_features(v)

    @model_validator(mode="after")
    def _annual_not_below_monthly(self):
        if self.price_annual < self.price_monthly:
            raise ValueError("Annual price cannot be lower than one month's price")
        return self


class PlanUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=60)
    price_monthly: Optional[float] = Field(None, ge=PLAN_MIN_PRICE)
    price_annual: Optional[float] = Field(None, ge=PLAN_MIN_PRICE)
    max_users: Optional[int] = Field(None, ge=PLAN_MIN_USERS)
    max_shipments_per_month: Optional[int] = Field(None, ge=PLAN_MIN_SHIPMENTS)
    max_customers: Optional[int] = Field(None, ge=PLAN_MIN_CUSTOMERS)
    features: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def _strip_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Plan name must be at least 2 characters")
        return v

    @field_validator("features")
    @classmethod
    def _features_shape(cls, v: Optional[str]) -> Optional[str]:
        return None if v is None else canonical_plan_features(v)


class PlanOut(BaseModel):
    """What is stored, as-is. Deliberately not bound by the creation rules, so plans
    saved before those rules existed (e.g. a free tier) still load and can be fixed."""
    id: int
    name: str
    code: str
    price_monthly: float
    price_annual: float
    max_users: int
    max_shipments_per_month: int
    max_customers: int
    features: Optional[str] = "{}"
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class FeatureFlagUpdate(BaseModel):
    feature_key: str
    is_enabled: bool
    config: Optional[str] = "{}"

    @field_validator("config")
    @classmethod
    def validate_config_json(cls, v):
        if v is None:
            return v
        try:
            json.loads(v)
        except (ValueError, TypeError):
            raise ValueError("must be valid JSON")
        return v


class PlatformFeatureCreate(BaseModel):
    key: str = Field(..., min_length=2, max_length=64, pattern=r'^[a-z0-9_]+$')
    name: str = Field(..., min_length=2, max_length=120)
    description: Optional[str] = Field(None, max_length=500)
    category: str = Field("general", max_length=40)
    badge: Optional[str] = Field(None, max_length=30)
    default_enabled: bool = False
    is_active: bool = True
    parent_key: Optional[str] = Field(None, max_length=64, pattern=r'^[a-z0-9_]+$')


class PlatformFeatureUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=120)
    description: Optional[str] = Field(None, max_length=500)
    category: Optional[str] = Field(None, max_length=40)
    badge: Optional[str] = Field(None, max_length=30)
    default_enabled: Optional[bool] = None
    is_active: Optional[bool] = None
    parent_key: Optional[str] = Field(None, max_length=64, pattern=r'^[a-z0-9_]+$')


class PlatformFeatureOut(BaseModel):
    id: int
    key: str
    name: str
    description: Optional[str] = None
    category: str
    badge: Optional[str] = None
    default_enabled: bool
    is_active: bool
    parent_key: Optional[str] = None
    sort_order: int = 0
    created_at: datetime

    class Config:
        from_attributes = True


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
    environment: Optional[Literal["sandbox", "production"]] = None
    api_key: Optional[str] = None
    api_secret: Optional[str] = None
    account_number: Optional[str] = None
    meter_number: Optional[str] = None
    webhook_secret: Optional[str] = None
    credentials_json: Optional[str] = None
    supported_services: Optional[str] = None
    supported_countries: Optional[str] = None

    @field_validator("credentials_json")
    @classmethod
    def validate_credentials_json(cls, v):
        if v is None:
            return v
        try:
            json.loads(v)
        except (ValueError, TypeError):
            raise ValueError("must be valid JSON")
        return v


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
    simulated: bool = False


class GlobalMasterDataCreate(BaseModel):
    category: str
    code: str
    name: str
    parent_code: Optional[str] = None
    metadata_json: Optional[str] = "{}"

    @field_validator("metadata_json")
    @classmethod
    def validate_metadata_json(cls, v):
        if v is None:
            return v
        try:
            json.loads(v)
        except (ValueError, TypeError):
            raise ValueError("must be valid JSON")
        return v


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


class ProvisioningEventOut(BaseModel):
    step: str
    outcome: str
    message: Optional[str] = None
    created_at: Optional[datetime] = None


class TenantProvisioningOut(BaseModel):
    tenant_id: int
    provisioning_status: str
    provisioning_error: Optional[str] = None
    events: List[ProvisioningEventOut]


class AIReminderRequest(BaseModel):
    tenant_id: int
    channel: Literal["email", "whatsapp", "in_app", "all"] = "all"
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
    monolith_service: Optional[Dict[str, Any]] = None
    redis: Dict[str, Any]
    disk: Dict[str, Any]
    workers: Dict[str, Any]
    latency_ms: float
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


# ─── Tenant Users ───────────────────────────────────────────────────────────

class TenantUserOut(BaseModel):
    id: int
    email: str  # tenant staff are created in the core service; do not fail the whole list on one odd address
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: str
    is_active: bool = True
    is_verified: bool = False
    created_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class TenantUserInvite(BaseModel):
    email: EmailStr
    full_name: str
    role: Literal["admin", "pickup_executive", "customer"] = "admin"
    phone: Optional[str] = None
    password: Optional[str] = None  # auto-generated if omitted


class TenantUserUpdate(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None
    full_name: Optional[str] = None
    phone: Optional[str] = None
    password: Optional[str] = None


# ─── Subscription lifecycle ──────────────────────────────────────────────────

class SubscriptionExtend(BaseModel):
    months: int = Field(..., ge=1, le=24)
    reason: Optional[str] = Field(None, max_length=500)


class SubscriptionChangePlan(BaseModel):
    plan_id: int
    reason: Optional[str] = Field(None, max_length=500)


class SubscriptionCancel(BaseModel):
    reason: Optional[str] = Field(None, max_length=500)


class SubscriptionOut(BaseModel):
    id: int
    tenant_id: int
    plan_id: int
    plan_name: Optional[str] = None
    status: str
    billing_cycle: str
    duration_months: int
    amount: float
    currency: str
    start_date: Optional[datetime] = None
    renewal_date: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# ─── Audit logs (paginated) ──────────────────────────────────────────────────

class AuditLogOut(BaseModel):
    id: int
    tenant_id: Optional[int] = None
    actor_id: Optional[int] = None
    actor_email: Optional[str] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    old_value: Optional[str] = None
    new_value: Optional[str] = None
    reason: Optional[str] = None
    ip_address: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True


class AuditLogPage(BaseModel):
    items: List[AuditLogOut]
    total: int
    page: int
    page_size: int
    pages: int


# ─── KYC super-admin view ────────────────────────────────────────────────────

class KYCDocOut(BaseModel):
    id: int
    user_id: int
    user_email: Optional[str] = None
    doc_type: str
    status: str
    rejection_reason: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    reviewed_by_email: Optional[str] = None
    created_at: datetime
    file_url: Optional[str] = None
    mime_type: Optional[str] = None

    class Config:
        from_attributes = True


class KYCReviewIn(BaseModel):
    status: Literal["approved", "rejected"]
    rejection_reason: Optional[str] = Field(None, max_length=500)


# ─── Sessions ────────────────────────────────────────────────────────────────

class SuperAdminSessionOut(BaseModel):
    id: int
    user_id: int
    user_email: str
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    created_at: datetime
    last_activity_at: Optional[datetime] = None
    is_revoked: bool

    class Config:
        from_attributes = True


# ─── Operators / Access Control ──────────────────────────────────────────────

class OperatorOut(BaseModel):
    id: int
    email: str
    full_name: Optional[str] = None
    role: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class OperatorInvite(BaseModel):
    email: EmailStr
    full_name: str
    role: Literal["superadmin"] = "superadmin"  # only superadmin role for now
    password: Optional[str] = None  # auto-generated if omitted


class OperatorRoleUpdate(BaseModel):
    role: Optional[str] = None
    is_active: Optional[bool] = None


# ─── Billing ─────────────────────────────────────────────────────────────────

class BillingSubscriptionRow(BaseModel):
    tenant_id: int
    company_name: str
    slug: str
    plan_name: Optional[str] = None
    status: str
    amount: float
    currency: str
    billing_cycle: str
    start_date: Optional[datetime] = None
    renewal_date: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None


class BillingSummaryOut(BaseModel):
    total_subscription_revenue_inr: float
    active_subscriptions: int
    trial_subscriptions: int
    cancelled_subscriptions: int
    expired_subscriptions: int
    subscription_rows: List[BillingSubscriptionRow]


# ─── Tenant Integration Overrides ────────────────────────────────────────────

class TenantIntegrationOverrideOut(BaseModel):
    id: Optional[int] = None
    tenant_id: int
    provider_code: str
    provider_name: Optional[str] = None
    is_enabled: bool
    environment: str
    # NEVER include credentials_json raw
    has_custom_credentials: bool  # True if credentials_json != "{}"
    credentials_masked: dict  # e.g. {"api_key": "****abc123", "has_secret": true}
    config_json: Optional[str] = None
    last_tested_at: Optional[datetime] = None
    last_test_success: Optional[bool] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class TenantIntegrationOverrideUpdate(BaseModel):
    is_enabled: Optional[bool] = None
    environment: Optional[Literal["sandbox", "production"]] = None
    api_key: Optional[str] = None
    api_secret: Optional[str] = None
    account_number: Optional[str] = None
    webhook_secret: Optional[str] = None
    credentials: Optional[Dict[str, str]] = None   # provider-specific credential fields (see integration_specs)
    clear_fields: Optional[List[str]] = None       # stored credentials to remove
    config_json: Optional[str] = None

    @field_validator("config_json")
    @classmethod
    def validate_config_json(cls, v):
        if v is None:
            return v
        try:
            json.loads(v)
        except (ValueError, TypeError):
            raise ValueError("must be valid JSON")
        return v


class TenantIntegrationTestResult(BaseModel):
    success: bool
    provider_code: str
    message: str
    latency_ms: float


# ─── Master Data ─────────────────────────────────────────────────────────────

class GlobalMasterDataUpdate(BaseModel):
    name: Optional[str] = None
    is_active: Optional[bool] = None
    metadata_json: Optional[str] = None

    @field_validator("metadata_json")
    @classmethod
    def validate_metadata_json(cls, v):
        if v is None:
            return v
        try:
            json.loads(v)
        except (ValueError, TypeError):
            raise ValueError("must be valid JSON")
        return v
