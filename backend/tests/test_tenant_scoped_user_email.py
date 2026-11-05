import importlib.util
import os
import uuid

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError

from app.models.tenant import Tenant
from app.models.user import User
from app.core.security import get_password_hash
from app.schemas.auth import LoginRequest, RegisterRequest
from app.services.auth_service import login_user, register_user, resolve_email_account


def _tenant(db, label):
    tenant = Tenant(company_name=label, slug=f"{label.lower()}-{uuid.uuid4().hex[:10]}")
    db.add(tenant)
    db.commit()
    db.refresh(tenant)
    return tenant


def test_same_email_can_register_and_login_independently_per_tenant(db):
    tenant_a = _tenant(db, "Email Scope A")
    tenant_b = _tenant(db, "Email Scope B")
    email = f"shared-{uuid.uuid4().hex[:10]}@example.com"

    user_a = register_user(
        db, RegisterRequest(email=email, password="TenantAPassword123!"), tenant_a.id
    )
    user_b = register_user(
        db, RegisterRequest(email=email, password="TenantBPassword123!"), tenant_b.id
    )
    assert user_a.user_id != user_b.user_id

    auth_a = login_user(
        db, LoginRequest(email=email, password="TenantAPassword123!"),
        request_tenant_id=tenant_a.id,
    )
    auth_b = login_user(
        db, LoginRequest(email=email, password="TenantBPassword123!"),
        request_tenant_id=tenant_b.id,
    )
    assert auth_a.user_id == user_a.user_id
    assert auth_b.user_id == user_b.user_id
    assert resolve_email_account(db, email, None) is None
    assert resolve_email_account(db, email, tenant_a.id).id == user_a.user_id

    with pytest.raises(HTTPException) as wrong_tenant:
        login_user(
            db, LoginRequest(email=email, password="TenantAPassword123!"),
            request_tenant_id=tenant_b.id,
        )
    assert wrong_tenant.value.status_code == 401
    assert wrong_tenant.value.detail == "Invalid email or password"

    with pytest.raises(HTTPException) as duplicate:
        register_user(
            db, RegisterRequest(email=email, password="AnotherPassword123!"), tenant_a.id
        )
    assert duplicate.value.status_code == 400
    assert duplicate.value.detail == "Email already registered"


def test_tenantless_superadmin_remains_unique_and_can_login(db):
    tenant = _tenant(db, "Operator Login Tenant")
    email = f"operator-{uuid.uuid4().hex[:10]}@example.com"
    operator = User(
        tenant_id=None,
        email=email,
        hashed_password=get_password_hash("OperatorPassword123!"),
        role="superadmin",
        is_active=True,
    )
    db.add(operator)
    db.commit()

    result = login_user(
        db,
        LoginRequest(email=email, password="OperatorPassword123!"),
        request_tenant_id=tenant.id,
    )
    assert result.user_id == operator.id


def _load_email_migration():
    path = os.path.join(
        os.path.dirname(os.path.dirname(__file__)), "alembic", "versions",
        "y0078_tenant_scoped_user_emails.py",
    )
    spec = importlib.util.spec_from_file_location("tenant_user_email_migration", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    return migration


def _legacy_email_schema():
    engine = create_engine("sqlite:///:memory:")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE users (id INTEGER PRIMARY KEY, tenant_id INTEGER, email VARCHAR NOT NULL)"))
        conn.execute(text("CREATE UNIQUE INDEX ix_users_email ON users(email)"))
        conn.execute(text("CREATE TABLE email_otps (id INTEGER PRIMARY KEY, email VARCHAR NOT NULL)"))
    return engine


def test_email_migration_upgrade_and_safe_downgrade():
    migration = _load_email_migration()
    engine = _legacy_email_schema()
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            migration.upgrade()
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (1,10,'shared@example.com')"))
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (2,20,'shared@example.com')"))
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (3,NULL,'operator@example.com')"))
        with pytest.raises(IntegrityError):
            conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (4,10,'shared@example.com')"))
        with pytest.raises(IntegrityError):
            conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (5,NULL,'operator@example.com')"))
        with Operations.context(MigrationContext.configure(conn)):
            with pytest.raises(RuntimeError, match="duplicate email records"):
                migration.downgrade()
    engine.dispose()


def test_email_migration_refuses_preexisting_tenant_duplicates():
    migration = _load_email_migration()
    engine = _legacy_email_schema()
    with engine.begin() as conn:
        conn.execute(text("DROP INDEX ix_users_email"))
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (1,10,'duplicate@example.com')"))
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (2,10,'duplicate@example.com')"))
        with Operations.context(MigrationContext.configure(conn)):
            with pytest.raises(RuntimeError, match=r"duplicate \(tenant_id, email\)"):
                migration.upgrade()
        columns = {row[1] for row in conn.execute(text("PRAGMA table_info(email_otps)"))}
        assert "user_id" not in columns
    engine.dispose()


def test_email_migration_downgrade_restores_global_uniqueness_when_possible():
    migration = _load_email_migration()
    engine = _legacy_email_schema()
    with engine.begin() as conn:
        with Operations.context(MigrationContext.configure(conn)):
            migration.upgrade()
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (1,10,'a@example.com')"))
        conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (2,20,'b@example.com')"))
        with Operations.context(MigrationContext.configure(conn)):
            migration.downgrade()
        with pytest.raises(IntegrityError):
            conn.execute(text("INSERT INTO users(id,tenant_id,email) VALUES (3,30,'a@example.com')"))
    engine.dispose()
