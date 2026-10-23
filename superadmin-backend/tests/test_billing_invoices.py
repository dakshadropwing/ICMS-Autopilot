"""Platform tax invoices: validation, tax split, numbering, isolation, PDF output."""
import concurrent.futures
import re

import pytest

from app.database import SessionLocal
from app.models.audit_log import AuditLog
from app.models.tenant import Plan, Tenant, TenantSubscription

PROFILE = {
    "legal_name": "UniEx Test Seller Pvt Ltd",
    "gstin": "33AABCU9603R1ZM",
    "address": "1 Test Street, Chennai",
    "state": "Tamil Nadu",
    "pincode": "600001",
    "email": "billing@example.com",
    "phone": "+91 44 0000 0000",
    "invoice_prefix": "INV",
    "default_gst_rate": "18",
}
@pytest.fixture()
def sa_headers():
    from conftest import _sa_headers
    return _sa_headers()


@pytest.fixture()
def tenant_headers():
    from conftest import _tenant_headers
    return _tenant_headers()


NUMBER = re.compile(r"^INV/\d{4}-\d{2}/\d{5}$")


def _seed_tenant(db, state="Tamil Nadu", with_address=True):
    import uuid
    tag = uuid.uuid4().hex[:8]
    tenant = Tenant(
        company_name=f"Buyer {tag}", slug=f"buyer-{tag}",
        legal_name=f"Buyer {tag} Logistics LLP",
        address="22 Buyer Road, Madurai" if with_address else None,
        state=state, email=f"buyer-{tag}@example.com", gst_number=None,
    )
    db.add(tenant)
    db.flush()
    return tenant


def _seed_subscription(db, tenant, amount="1000"):
    import uuid
    plan = Plan(name="Starter", code=f"starter-{uuid.uuid4().hex[:6]}", price_monthly=1000.0)
    db.add(plan)
    db.flush()
    sub = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id, amount=float(amount),
                             billing_cycle="monthly", duration_months=1)
    db.add(sub)
    db.flush()
    return sub


def _set_profile(client, headers, **overrides):
    body = {**PROFILE, **overrides}
    res = client.put("/api/superadmin/billing/seller-profile", json=body, headers=headers)
    assert res.status_code == 200, res.text
    return res.json()


def test_issue_refused_when_seller_details_missing(client, db, sa_headers):
    tenant = _seed_tenant(db)
    db.commit()
    client.put("/api/superadmin/billing/seller-profile", json={"invoice_prefix": "INV"}, headers=sa_headers)
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers,
                      json={"tenant_id": tenant.id, "line_items": [{"description": "Fee", "unit_price": "100"}]})
    assert res.status_code == 422
    missing = res.json()["detail"]["missing"]
    assert {"seller.legal_name", "seller.gstin", "seller.address", "seller.state", "seller.default_gst_rate"} <= set(missing)


def test_invalid_gstin_is_rejected(client, sa_headers):
    res = client.put("/api/superadmin/billing/seller-profile", headers=sa_headers,
                     json={**PROFILE, "gstin": "NOT-A-GSTIN"})
    assert res.status_code == 422


def test_intra_state_supply_splits_cgst_and_sgst(client, db, sa_headers):
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db, state="tamil nadu")
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers, json={
        "tenant_id": tenant.id,
        "line_items": [{"description": "Freight software", "quantity": "2", "unit_price": "500"}],
    })
    assert res.status_code == 201, res.text
    inv = res.json()
    assert NUMBER.match(inv["invoice_number"])
    assert inv["tax_treatment"] == "intra_state"
    assert (inv["subtotal"], inv["cgst_amount"], inv["sgst_amount"], inv["igst_amount"], inv["total"]) == \
        ("1000.00", "90.00", "90.00", "0.00", "1180.00")


def test_inter_state_supply_uses_igst(client, db, sa_headers):
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db, state="Karnataka")
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers, json={
        "tenant_id": tenant.id,
        "line_items": [{"description": "Fee", "unit_price": "1000"}],
    })
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["tax_treatment"] == "inter_state"
    assert (inv["cgst_amount"], inv["sgst_amount"], inv["igst_amount"], inv["total"]) == \
        ("0.00", "0.00", "180.00", "1180.00")


def test_subscription_must_belong_to_tenant(client, db, sa_headers):
    _set_profile(client, sa_headers)
    owner = _seed_tenant(db)
    other = _seed_tenant(db)
    sub = _seed_subscription(db, owner)
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers,
                      json={"tenant_id": other.id, "subscription_id": sub.id})
    assert res.status_code == 404


def test_subscription_default_line_item_and_pdf(client, db, sa_headers):
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db)
    sub = _seed_subscription(db, tenant, amount="2500")
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers,
                      json={"tenant_id": tenant.id, "subscription_id": sub.id})
    assert res.status_code == 201, res.text
    inv = res.json()
    assert inv["line_items"][0]["amount"] == "2500.00"
    assert inv["total"] == "2950.00"  # 2500 + 18% (intra-state default fixture buyer is Madurai, Tamil Nadu)

    pdf = client.get(f"/api/superadmin/billing/invoices/{inv['id']}/pdf", headers=sa_headers)
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF")


def test_numbers_are_unique_under_concurrency(db, sa_headers, client):
    from app.services import billing_invoice_service as svc
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db)
    db.commit()
    tenant_id = tenant.id

    def issue(_):
        session = SessionLocal()
        try:
            inv = svc.generate_invoice(
                session, tenant_id=tenant_id, subscription_id=None,
                line_items=[{"description": "Fee", "quantity": "1", "unit_price": "100"}],
                due_date=None, notes=None, actor_email="test@example.com", actor_role="superadmin",
            )
            return inv.invoice_number
        finally:
            session.close()

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        numbers = list(pool.map(issue, range(12)))
    assert len(set(numbers)) == len(numbers), numbers


def test_issuing_writes_audit_row(client, db, sa_headers):
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db)
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=sa_headers,
                      json={"tenant_id": tenant.id, "line_items": [{"description": "Fee", "unit_price": "10"}]})
    assert res.status_code == 201
    session = SessionLocal()
    try:
        row = session.query(AuditLog).filter(AuditLog.action == "invoice_issued",
                                             AuditLog.entity_id == res.json()["invoice_number"]).first()
        assert row is not None and row.tenant_id == tenant.id
    finally:
        session.close()


def test_non_superadmin_cannot_issue_or_read(client, db, tenant_headers, sa_headers):
    _set_profile(client, sa_headers)
    tenant = _seed_tenant(db)
    db.commit()
    res = client.post("/api/superadmin/billing/invoices", headers=tenant_headers,
                      json={"tenant_id": tenant.id, "line_items": [{"description": "Fee", "unit_price": "10"}]})
    assert res.status_code in (401, 403)
    assert client.get("/api/superadmin/billing/invoices", headers=tenant_headers).status_code in (401, 403)
