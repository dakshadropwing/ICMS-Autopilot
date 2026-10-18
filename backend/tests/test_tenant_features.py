"""Monolith runtime guard test for multi-tenant feature flags.

Verifies:
- require_tenant_feature blocks access with 403 Forbidden when module flag is disabled for the tenant.
- require_tenant_feature permits access when module flag is enabled or default-allowed.
"""
from unittest.mock import MagicMock
import pytest
from fastapi import HTTPException, status

from app.core.tenant import require_tenant_feature
from app.models.tenant import Tenant, TenantFeature


def test_require_tenant_feature_guard_enforcement():
    mock_tenant = MagicMock(spec=Tenant)
    mock_tenant.id = 100

    # 1. Explicitly disabled feature -> 403 Forbidden
    mock_db = MagicMock()
    disabled_feature = MagicMock(spec=TenantFeature)
    disabled_feature.is_enabled = False
    mock_db.query().filter().first.return_value = disabled_feature

    guard = require_tenant_feature("module_courier_aggregation")

    with pytest.raises(HTTPException) as exc_info:
        guard(tenant=mock_tenant, db=mock_db)
    assert exc_info.value.status_code == status.HTTP_403_FORBIDDEN
    assert "module_courier_aggregation" in exc_info.value.detail

    # 2. Explicitly enabled feature -> passes through
    enabled_feature = MagicMock(spec=TenantFeature)
    enabled_feature.is_enabled = True
    mock_db.query().filter().first.return_value = enabled_feature

    result = guard(tenant=mock_tenant, db=mock_db)
    assert result == mock_tenant

    # 3. Absent feature row (default enabled) -> passes through
    mock_db.query().filter().first.return_value = None
    result_default = guard(tenant=mock_tenant, db=mock_db)
    assert result_default == mock_tenant
