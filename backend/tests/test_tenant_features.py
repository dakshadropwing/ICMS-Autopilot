"""Monolith runtime guard test for multi-tenant feature flags.

Verifies:
- require_tenant_feature blocks access with 403 Forbidden when module flag is disabled for the tenant.
- require_tenant_feature permits access when module flag is enabled or default-allowed.
"""
import pytest
from fastapi import HTTPException, status

from app.core.tenant import assert_tenant_feature_enabled
from app.models.tenant import TenantFeature


def test_feature_disable_is_scoped_to_owning_tenant(db):
    from app.models.tenant import Tenant

    tenant_a = Tenant(company_name="Tenant A", slug="feature-a")
    tenant_b = Tenant(company_name="Tenant B", slug="feature-b")
    db.add_all([tenant_a, tenant_b])
    db.flush()
    db.add(TenantFeature(tenant_id=tenant_a.id, feature_key="invoices", is_enabled=False))
    db.commit()

    with pytest.raises(HTTPException) as exc_info:
        assert_tenant_feature_enabled(db, tenant_a.id, "invoices")
    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
    assert "FEATURE_DISABLED" in exc_info.value.detail

    # An explicit disabled row for A has no effect on B, which remains enabled
    # by default when it has no feature override.
    assert_tenant_feature_enabled(db, tenant_b.id, "invoices")


def test_unscoped_superadmin_feature_guard_exception():
    from app.core.tenant import require_tenant_feature
    from app.models.user import User

    guard = require_tenant_feature("pricing")
    superadmin = User(role="superadmin", tenant_id=None)
    assert guard(current_user=superadmin, db=None, x_tenant_id=None) is None
