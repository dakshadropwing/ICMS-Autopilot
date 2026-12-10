"""Marketing REST API (app/api/marketing.py) — self-service opt-in/opt-out,
staff-only consent/campaign management, role-gated approval, and HTTP-level
status codes. Service-level correctness is covered by
test_marketing_consent_service.py / test_marketing_campaign_service.py.
"""
import random
import uuid

from app.models.user import User


def _email():
    return f"api-{uuid.uuid4().hex[:10]}@example.com"


def _phone():
    return "9" + "".join(str(random.randint(0, 9)) for _ in range(9))


def test_customer_can_opt_out_their_own_identifier(client, db, make_user):
    customer = make_user(role="customer")
    resp = client.post(
        "/api/marketing/consents/opt-out",
        json={"channel": "email", "reason": "no thanks"},
        headers=customer["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "opted_out"
    assert body["source"] == "customer_self_service"
    assert body["identifier"] == customer["email"].lower()


def test_customer_can_opt_in_then_out_and_it_round_trips(client, db, make_user):
    customer = make_user(role="customer")
    headers = customer["headers"]
    opt_in = client.post("/api/marketing/consents/opt-in", json={"channel": "email"}, headers=headers)
    assert opt_in.status_code == 200
    assert opt_in.json()["status"] == "opted_in"

    opt_out = client.post("/api/marketing/consents/opt-out", json={"channel": "email"}, headers=headers)
    assert opt_out.status_code == 200
    assert opt_out.json()["status"] == "opted_out"


def test_staff_opt_out_on_behalf_requires_identifier(client, db, make_user):
    staff = make_user(role="marketing")
    resp = client.post("/api/marketing/consents/opt-out", json={"channel": "email"}, headers=staff["headers"])
    assert resp.status_code == 400


def test_staff_can_record_opt_in_for_a_lead(client, db, make_user):
    staff = make_user(role="marketing")
    email = _email()
    resp = client.post(
        "/api/marketing/consents/opt-in",
        json={"channel": "email", "identifier": email, "reason": "signed up at trade show"},
        headers=staff["headers"],
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["identifier"] == email
    assert body["source"] == "staff_manual_entry"


def test_unauthenticated_cannot_list_consents(client, db):
    resp = client.get("/api/marketing/consents")
    assert resp.status_code in (401, 403)


def test_customer_cannot_list_consents(client, db, make_user):
    customer = make_user(role="customer")
    resp = client.get("/api/marketing/consents", headers=customer["headers"])
    assert resp.status_code == 403


def test_create_campaign_requires_subject_for_email(client, db, make_user):
    staff = make_user(role="marketing")
    resp = client.post(
        "/api/marketing/campaigns",
        json={"name": f"c-{uuid.uuid4().hex[:6]}", "channel": "email", "body_template": "hi"},
        headers=staff["headers"],
    )
    assert resp.status_code == 400


def test_full_campaign_lifecycle_via_rest(client, db, make_user):
    # A unique tenant_id, isolated from other tests in this file that create
    # tenant_id=1 customers via make_user(role="customer") — otherwise this
    # test's "empty audience" preview would pick up their real rows too.
    staff = make_user(role="marketing")
    staff_row = db.query(User).filter(User.id == staff["user_id"]).first()
    staff_row.tenant_id = uuid.uuid4().int % 100000 + 900000
    db.commit()
    headers = staff["headers"]
    name = f"c-{uuid.uuid4().hex[:6]}"

    created = client.post(
        "/api/marketing/campaigns",
        json={"name": name, "channel": "whatsapp", "body_template": "Hi {{name}}!"},
        headers=headers,
    )
    assert created.status_code == 200
    campaign_id = created.json()["id"]
    assert created.json()["status"] == "draft"

    preview = client.get(f"/api/marketing/campaigns/{campaign_id}/preview", headers=headers)
    assert preview.status_code == 200
    assert preview.json()["total_candidates"] == 0

    approved = client.post(f"/api/marketing/campaigns/{campaign_id}/approve", headers=headers)
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"

    sent = client.post(f"/api/marketing/campaigns/{campaign_id}/send", headers=headers)
    assert sent.status_code == 200
    assert sent.json()["campaign_status"] == "completed"

    recipients = client.get(f"/api/marketing/campaigns/{campaign_id}/recipients", headers=headers)
    assert recipients.status_code == 200


def test_crm_role_cannot_approve_campaign_via_rest(client, db, make_user):
    crm_staff = make_user(role="crm")
    headers = crm_staff["headers"]
    name = f"c-{uuid.uuid4().hex[:6]}"
    created = client.post(
        "/api/marketing/campaigns",
        json={"name": name, "channel": "whatsapp", "body_template": "hi"},
        headers=headers,
    )
    assert created.status_code == 200
    campaign_id = created.json()["id"]

    resp = client.post(f"/api/marketing/campaigns/{campaign_id}/approve", headers=headers)
    assert resp.status_code == 403


def test_operations_role_cannot_create_campaign(client, db, make_user):
    ops = make_user(role="operations")
    resp = client.post(
        "/api/marketing/campaigns",
        json={"name": f"c-{uuid.uuid4().hex[:6]}", "channel": "whatsapp", "body_template": "hi"},
        headers=ops["headers"],
    )
    assert resp.status_code == 403


def test_duplicate_campaign_returns_409(client, db, make_user):
    staff = make_user(role="marketing")
    name = f"c-{uuid.uuid4().hex[:6]}"
    body = {"name": name, "channel": "whatsapp", "body_template": "hi"}
    first = client.post("/api/marketing/campaigns", json=body, headers=staff["headers"])
    assert first.status_code == 200
    second = client.post("/api/marketing/campaigns", json=body, headers=staff["headers"])
    assert second.status_code == 409


def test_tenant_isolation_get_campaign(client, db, make_user):
    staff_a = make_user(role="marketing")
    staff_b_other_tenant = make_user(role="superadmin")  # superadmin can override tenant header

    created = client.post(
        "/api/marketing/campaigns",
        json={"name": f"c-{uuid.uuid4().hex[:6]}", "channel": "whatsapp", "body_template": "hi"},
        headers=staff_a["headers"],
    )
    campaign_id = created.json()["id"]

    # A superadmin explicitly overriding to a different tenant must not see it.
    cross_tenant_headers = dict(staff_b_other_tenant["headers"])
    cross_tenant_headers["X-Tenant-ID"] = "999999"
    resp = client.get(f"/api/marketing/campaigns/{campaign_id}", headers=cross_tenant_headers)
    assert resp.status_code == 404
