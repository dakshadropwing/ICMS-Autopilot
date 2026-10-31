"""Tests for PostgreSQL Row-Level Security tenant context manager."""
from unittest.mock import MagicMock
from app.core import tenant_context


def test_tenant_context_postgresql():
    db = MagicMock()
    bind = MagicMock()
    bind.dialect.name = "postgresql"
    db.get_bind.return_value = bind

    # 1. Tenant session
    tenant_context.set_db_tenant_context(db, tenant_id=42, is_superadmin=False)
    executed_statements = [str(call[0][0]) for call in db.execute.call_args_list]
    assert any("SET LOCAL app.current_tenant_id = '42'" in s for s in executed_statements)
    assert any("SET LOCAL app.is_superadmin = 'off'" in s for s in executed_statements)
    assert any("SET LOCAL app.bypass_rls = 'off'" in s for s in executed_statements)

    db.execute.reset_mock()

    # 2. Superadmin session
    tenant_context.set_db_tenant_context(db, tenant_id=None, is_superadmin=True)
    executed_super = [str(call[0][0]) for call in db.execute.call_args_list]
    assert any("SET LOCAL app.is_superadmin = 'on'" in s for s in executed_super)

    db.execute.reset_mock()

    # 3. Bypass session (migrations / background scripts)
    tenant_context.set_db_tenant_context(db, bypass=True)
    executed_bypass = [str(call[0][0]) for call in db.execute.call_args_list]
    assert any("SET LOCAL app.bypass_rls = 'on'" in s for s in executed_bypass)


def test_tenant_context_sqlite_noop():
    db = MagicMock()
    bind = MagicMock()
    bind.dialect.name = "sqlite"
    db.get_bind.return_value = bind

    tenant_context.set_db_tenant_context(db, tenant_id=1, is_superadmin=False)
    db.execute.assert_not_called()
