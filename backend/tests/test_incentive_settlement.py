"""Tests for POST /api/incentives/admin/{id}/settle — settling an incentive
must actually credit the staff member's wallet, not just flip its status.
Before this, "Paid" in the finance UI meant nothing had actually moved."""
from app.models.tenant import Tenant
from app.models.user import User
from app.services import incentive_service, wallet_service


def test_settle_credits_the_staff_members_wallet(client, make_user, db):
    finance_user = make_user(role="finance")
    rider = make_user(role="pickup_executive")

    incentive = incentive_service.award_incentive(
        db, user_id=rider["user_id"], event_type="pickup_completed",
    )

    balance_before = wallet_service.get_or_create_wallet(db, rider["user_id"], tenant_id=1).balance
    assert balance_before == 0.0

    resp = client.post(f"/api/incentives/admin/{incentive.id}/settle", headers=finance_user["headers"])
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "paid"

    wallet = wallet_service.get_or_create_wallet(db, rider["user_id"], tenant_id=1)
    assert wallet.balance == balance_before + 50.0

    history = wallet_service.get_wallet_history(db, rider["user_id"], tenant_id=1)
    assert any(t.transaction_type == "incentive_payout" and t.amount == 50.0 for t in history)


def test_settle_is_idempotent_and_does_not_double_credit(client, make_user, db):
    finance_user = make_user(role="finance")
    rider = make_user(role="pickup_executive")
    incentive = incentive_service.award_incentive(
        db, user_id=rider["user_id"], event_type="delivery_completed",
    )

    first = client.post(f"/api/incentives/admin/{incentive.id}/settle", headers=finance_user["headers"])
    assert first.status_code == 200, first.text

    second = client.post(f"/api/incentives/admin/{incentive.id}/settle", headers=finance_user["headers"])
    assert second.status_code == 400

    wallet = wallet_service.get_or_create_wallet(db, rider["user_id"], tenant_id=1)
    assert wallet.balance == 75.0


def test_settle_rejects_another_tenants_incentive(client, make_user, db):
    t1 = db.query(Tenant).filter(Tenant.id == 1).first()
    if not t1:
        db.add(Tenant(id=1, company_name="Tenant One", slug="tenant-1", status="active", is_active=True))
    t2 = db.query(Tenant).filter(Tenant.id == 2).first()
    if not t2:
        db.add(Tenant(id=2, company_name="Tenant Two", slug="tenant-2", status="active", is_active=True))
    db.commit()

    finance_t1 = make_user(role="finance", email="finance.t1.settle@uniex.in")
    fu = db.query(User).filter(User.id == finance_t1["user_id"]).first()
    fu.tenant_id = 1
    db.commit()

    rider_t2 = make_user(role="pickup_executive", email="rider.t2.settle@uniex.in")
    ru = db.query(User).filter(User.id == rider_t2["user_id"]).first()
    ru.tenant_id = 2
    db.commit()

    incentive = incentive_service.award_incentive(
        db, user_id=rider_t2["user_id"], event_type="pickup_completed",
    )

    resp = client.post(f"/api/incentives/admin/{incentive.id}/settle", headers=finance_t1["headers"])
    assert resp.status_code == 404
