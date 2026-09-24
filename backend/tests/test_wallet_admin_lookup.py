"""Tests for GET /api/wallet/admin/lookup — the admin/finance wallet
lookup endpoint, distinct from the customer self-service wallet routes."""
from app.models.tenant import Tenant
from app.models.user import User
from app.services import wallet_service


def test_lookup_by_numeric_id(client, make_user, db):
    finance_user = make_user(role="finance")
    customer = make_user(role="customer")
    wallet_service.get_or_create_wallet(db, customer["user_id"], tenant_id=1)

    resp = client.get(f"/api/wallet/admin/lookup?q={customer['user_id']}", headers=finance_user["headers"])
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["user_id"] == customer["user_id"]
    assert data["email"] == customer["email"]
    assert data["balance"] == 0.0


def test_lookup_by_email_substring(client, make_user, db):
    finance_user = make_user(role="finance")
    customer = make_user(role="customer", email="unique.wallet.lookup@uniex.in")
    wallet_service.get_or_create_wallet(db, customer["user_id"], tenant_id=1)

    resp = client.get("/api/wallet/admin/lookup?q=unique.wallet.lookup", headers=finance_user["headers"])
    assert resp.status_code == 200, resp.text
    assert resp.json()["user_id"] == customer["user_id"]


def test_lookup_by_phone_substring(client, make_user, db):
    finance_user = make_user(role="finance")
    customer = make_user(role="customer")
    u = db.query(User).filter(User.id == customer["user_id"]).first()
    u.phone = "+919876500123"
    db.commit()
    wallet_service.get_or_create_wallet(db, customer["user_id"], tenant_id=1)

    resp = client.get("/api/wallet/admin/lookup?q=9876500123", headers=finance_user["headers"])
    assert resp.status_code == 200, resp.text
    assert resp.json()["user_id"] == customer["user_id"]


def test_lookup_returns_credited_balance_and_transactions(client, make_user, db):
    finance_user = make_user(role="finance")
    customer = make_user(role="customer")
    wallet_service.credit_wallet(
        db, user_id=customer["user_id"], amount=500.0, transaction_type="credit",
        description="Test credit", tenant_id=1,
    )

    resp = client.get(f"/api/wallet/admin/lookup?q={customer['user_id']}", headers=finance_user["headers"])
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["balance"] == 500.0
    assert len(data["transactions"]) == 1
    assert data["transactions"][0]["transaction_type"] == "credit"


def test_lookup_404_for_no_match(client, make_user):
    finance_user = make_user(role="finance")
    resp = client.get("/api/wallet/admin/lookup?q=no-such-user-at-all-xyz", headers=finance_user["headers"])
    assert resp.status_code == 404


def test_lookup_rejects_non_staff_role(client, make_user):
    customer = make_user(role="customer")
    resp = client.get(f"/api/wallet/admin/lookup?q={customer['user_id']}", headers=customer["headers"])
    assert resp.status_code == 403


def test_lookup_is_tenant_isolated_for_non_superadmin(client, make_user, db):
    t1 = db.query(Tenant).filter(Tenant.id == 1).first()
    if not t1:
        db.add(Tenant(id=1, company_name="Tenant One", slug="tenant-1", status="active", is_active=True))
    t2 = db.query(Tenant).filter(Tenant.id == 2).first()
    if not t2:
        db.add(Tenant(id=2, company_name="Tenant Two", slug="tenant-2", status="active", is_active=True))
    db.commit()

    finance_t1 = make_user(role="finance", email="finance.t1.walletlookup@uniex.in")
    fu = db.query(User).filter(User.id == finance_t1["user_id"]).first()
    fu.tenant_id = 1
    db.commit()

    customer_t2 = make_user(role="customer", email="customer.t2.walletlookup@uniex.in")
    cu = db.query(User).filter(User.id == customer_t2["user_id"]).first()
    cu.tenant_id = 2
    db.commit()
    wallet_service.get_or_create_wallet(db, customer_t2["user_id"], tenant_id=2)

    resp = client.get("/api/wallet/admin/lookup?q=customer.t2.walletlookup", headers=finance_t1["headers"])
    assert resp.status_code == 404, "A tenant-1 finance user must not be able to look up a tenant-2 customer's wallet."
