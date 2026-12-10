from pydantic import BaseModel
from typing import Optional, List

class TenantDomainBase(BaseModel):
    domain: str
    is_primary: Optional[bool] = False

class TenantDomainCreate(TenantDomainBase):
    pass

class TenantDomainOut(TenantDomainBase):
    id: int
    is_verified: bool
    ssl_status: str

    model_config = {"from_attributes": True}


class TenantBrandingBase(BaseModel):
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: Optional[str] = "#000000"
    secondary_color: Optional[str] = "#FFFFFF"
    theme_css: Optional[str] = None
    white_label_portal_name: Optional[str] = None

class TenantBrandingUpdate(TenantBrandingBase):
    pass

class TenantBrandingOut(TenantBrandingBase):
    id: int
    tenant_id: int

    model_config = {"from_attributes": True}


class TenantSubscriptionOverviewOut(BaseModel):
    tenant_id: int
    company_name: str
    status: str
    is_active: bool
    plan_id: Optional[int] = None
    plan_name: str
    plan_code: str
    price_monthly: float
    billing_cycle: str
    subscription_ends_at: Optional[str] = None
    days_remaining: Optional[int] = None
    grace_period_days: int
    max_users: int
    current_users_count: int
    max_shipments_per_month: int
    current_month_shipments: int
    max_customers: int
    current_customers_count: int
    features: dict = {}


class UpgradeRequestIn(BaseModel):
    target_plan_code: str
    contact_phone: Optional[str] = None
    notes: Optional[str] = None


class PlanItemOut(BaseModel):
    id: int
    name: str
    code: str
    price_monthly: float
    price_annual: float
    max_users: int
    max_shipments_per_month: int
    max_customers: int
    features: dict = {}
    is_active: bool

    model_config = {"from_attributes": True}


class SmtpConfigIn(BaseModel):
    is_enabled: bool = True
    host: str
    port: int = 587
    user: str
    password: Optional[str] = None
    from_email: Optional[str] = None
    from_name: Optional[str] = None


class SmtpConfigOut(BaseModel):
    is_enabled: bool = False
    host: Optional[str] = None
    port: int = 587
    user: Optional[str] = None
    from_email: Optional[str] = None
    from_name: Optional[str] = None
    password_set: bool = False
    last_tested_at: Optional[str] = None
    last_test_success: Optional[bool] = None


class SmtpTestIn(BaseModel):
    test_email: str


class RazorpayConfigIn(BaseModel):
    is_enabled: bool = True
    key_id: str
    key_secret: Optional[str] = None
    webhook_secret: Optional[str] = None


class RazorpayConfigOut(BaseModel):
    is_enabled: bool = False
    key_id: Optional[str] = None
    key_secret_set: bool = False
    webhook_secret_set: bool = False
    last_tested_at: Optional[str] = None
    last_test_success: Optional[bool] = None

class PluginItemOut(BaseModel):
    code: str
    key: str
    name: str
    description: str
    category: str
    price_monthly: float
    currency: str = "INR"
    icon: str
    features: List[str]
    default_config: dict = {}
    config: dict = {}
    is_enabled: bool
    included_in_plan: bool
    is_addon: bool
    requires_setup: bool = False
    setup_route: Optional[str] = None
    plugin_type: str = "software"
    parent_key: Optional[str] = None
    blocked_reason: Optional[str] = None


class PluginToggleIn(BaseModel):
    enabled: bool
    config: Optional[dict] = None


class PluginConfigUpdateIn(BaseModel):
    config: dict
