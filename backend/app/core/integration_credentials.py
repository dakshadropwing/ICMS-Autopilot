"""Resolve tenant carrier credentials without cross-tenant fallback."""
import base64
import hashlib
import json
import logging
from typing import Optional

from app.core.config import settings

logger = logging.getLogger("icms.integrations")


def decrypt_tenant_credentials(ciphertext: Optional[str]) -> dict:
    if not ciphertext:
        return {}
    # Local development fixtures may use plain JSON. Production writes use the
    # same Fernet key derivation as superadmin-backend.
    try:
        parsed = json.loads(ciphertext)
        if isinstance(parsed, dict):
            return parsed
    except (TypeError, ValueError):
        pass
    if not settings.INTEGRATION_ENCRYPTION_KEY:
        logger.error("Tenant integration credentials unavailable: encryption key is not configured")
        return {}
    try:
        from cryptography.fernet import Fernet

        key = base64.urlsafe_b64encode(hashlib.sha256(settings.INTEGRATION_ENCRYPTION_KEY.encode()).digest())
        decrypted = Fernet(key).decrypt(ciphertext.encode()).decode()
        value = json.loads(decrypted)
        return value if isinstance(value, dict) else {}
    except Exception:
        # Never log ciphertext or provider values.
        logger.error("Tenant integration credentials could not be decrypted")
        return {}


def tenant_carrier_credentials(db, tenant_id: Optional[int], provider_code: str) -> tuple[bool, bool, bool, dict]:
    """Return (override_exists, enabled, credential_payload_present, credentials).

    `has_enabled_override` is false when there is no row. A disabled row is
    separately represented by an enabled empty credential set and callers must
    fail closed; it never authorizes using another tenant's credentials.
    """
    if tenant_id is None:
        return False, True, False, {}
    from app.models.tenant import TenantIntegrationOverride

    override = db.query(TenantIntegrationOverride).filter(
        TenantIntegrationOverride.tenant_id == tenant_id,
        TenantIntegrationOverride.provider_code == provider_code,
    ).first()
    if not override:
        return False, True, False, {}
    if not override.is_enabled:
        return True, False, bool(override.credentials_json and override.credentials_json != "{}"), {}
    configured = bool(override.credentials_json and override.credentials_json != "{}")
    return True, True, configured, decrypt_tenant_credentials(override.credentials_json)
