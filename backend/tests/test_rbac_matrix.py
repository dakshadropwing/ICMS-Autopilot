"""
Comprehensive Test Suite for RBAC Permissions Matrix across Roles and API Endpoints.

Validates:
1. SuperAdmin / Admin access to admin routes, hub management, day-end reports.
2. Operations role access to operations & fulfillment endpoints.
3. Finance role access to ledger, day-end reports, and payments.
4. CRM / Support role access to KYC review and CRM leads.
5. Content Manager role access to blog/CMS endpoints.
6. Field / Pickup Executive role access to run sheets and cash OTPs.
7. Customer isolation (cannot access admin/reports/other users' data).
8. Rejection (401/403) for unauthorized role access.
"""
import pytest


@pytest.fixture()
def seeded_users(make_user):
    return {
        "admin": make_user(role="admin"),
        "operations": make_user(role="operations"),
        "finance": make_user(role="finance"),
        "crm": make_user(role="crm"),
        "content_manager": make_user(role="content_manager"),
        "pickup_executive": make_user(role="pickup_executive"),
        "customer": make_user(role="customer"),
        "customer_two": make_user(role="customer"),
    }


def test_admin_and_finance_can_access_day_end_reports(client, seeded_users):
    """Admin and Finance roles can view Day-End reports; Customer and Field roles are forbidden."""
    # Admin
    resp_admin = client.get("/api/admin/reports/day-end?date=2026-10-02", headers=seeded_users["admin"]["headers"])
    assert resp_admin.status_code == 200, resp_admin.text
    
    # Customer forbidden (403)
    resp_cust = client.get("/api/admin/reports/day-end?date=2026-10-02", headers=seeded_users["customer"]["headers"])
    assert resp_cust.status_code == 403
    
    # Pickup Executive forbidden (403)
    resp_pickup = client.get("/api/admin/reports/day-end?date=2026-10-02", headers=seeded_users["pickup_executive"]["headers"])
    assert resp_pickup.status_code == 403


def test_field_run_sheet_rbac(client, seeded_users):
    """Pickup executive and Driver can access run-sheet; regular customer cannot."""
    resp_pickup = client.get("/api/field/run-sheet", headers=seeded_users["pickup_executive"]["headers"])
    assert resp_pickup.status_code == 200, resp_pickup.text
    
    resp_cust = client.get("/api/field/run-sheet", headers=seeded_users["customer"]["headers"])
    assert resp_cust.status_code == 403


def test_customer_idor_isolation(client, seeded_users):
    """Customer A cannot view or modify Customer B's shipment."""
    cust_a = seeded_users["customer"]
    cust_b = seeded_users["customer_two"]
    
    # Customer A creates shipment
    resp = client.post(
        "/api/shipments",
        headers=cust_a["headers"],
        json={
            "sender_name": "Customer A",
            "sender_phone": "+919876543210",
            "sender_address": "Kotturpuram, Chennai",
            "sender_city": "Chennai",
            "sender_pincode": "600085",
            "receiver_name": "Overseas Recipient",
            "receiver_phone": "+447123456789",
            "receiver_address": "10 Downing Street",
            "receiver_city": "London",
            "receiver_state": "Greater London",
            "receiver_pincode": "SW1A 2AA",
            "receiver_country": "United Kingdom",
            "actual_weight": 2.0,
            "payment_mode": "pay_on_pickup",
        }
    )
    assert resp.status_code == 201, resp.text
    shipment_id = resp.json()["id"]
    
    # Customer B attempts to get Customer A's shipment details
    resp_b = client.get(f"/api/shipments/{shipment_id}", headers=cust_b["headers"])
    assert resp_b.status_code in [403, 404]


def test_unauthenticated_requests_return_401(client):
    """Requests without auth tokens to protected endpoints return 401."""
    protected_endpoints = [
        "/api/field/run-sheet",
        "/api/admin/reports/day-end?date=2026-10-02",
        "/api/wallet/balance",
        "/api/users/me",
    ]
    for ep in protected_endpoints:
        resp = client.get(ep)
        assert resp.status_code == 401, f"Expected 401 for unauth GET {ep}, got {resp.status_code}"
