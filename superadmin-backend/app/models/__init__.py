"""Import every model so SQLAlchemy's metadata (and Alembic autogenerate) sees
all tables owned by this service.

This service's database owns ONLY the platform/tenant-lifecycle tables. It
deliberately does NOT own `User`, `KYCDocument`, `SuperAdminSession`, or
`ImpersonationCode` -- those stay in the monolith's database. See the
module docstring in app/services/monolith_client.py for the internal HTTP
contract this service uses instead of local joins/queries for that data.
"""
from app.models.tenant import (
    Tenant,
    TenantDomain,
    TenantBranding,
    Plan,
    TenantSubscription,
    TenantFeature,
    PlatformFeature,
    GlobalIntegration,
    TenantIntegrationOverride,
    GlobalMasterData,
)
from app.models.audit_log import AuditLog
from app.models.rbac import Role, Permission
from app.models.live_support import SupportConversation, SupportMessage
from app.models.provisioning import TenantProvisioningEvent
from app.models.usage import TenantUsage
from app.models.announcement import SystemAnnouncement
from app.models.lead import MarketingLead

__all__ = [
    "MarketingLead",
    "TenantProvisioningEvent",
    "Role",
    "Permission",
    "SupportConversation",
    "SupportMessage",
    "Tenant",
    "TenantDomain",
    "TenantBranding",
    "Plan",
    "TenantSubscription",
    "TenantFeature",
    "PlatformFeature",
    "GlobalIntegration",
    "TenantIntegrationOverride",
    "GlobalMasterData",
    "AuditLog",
    "TenantUsage",
    "SystemAnnouncement",
]
from app.models.billing import BillingSellerProfile, InvoiceSequence, Invoice  # noqa: F401
from app.models.webhook import WebhookDelivery  # noqa: F401
