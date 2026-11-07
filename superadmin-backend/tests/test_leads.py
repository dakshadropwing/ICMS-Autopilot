"""Marketing enquiries from the ShippySoft website: intake, triage and alerts."""
import pytest

from conftest import sa_headers, tenant_headers

SECRET = "test-lead-secret-0123456789abcdef"
PRIORITY_BAND = "Over 50,000 shipments a month"


def _envelope(**lead_overrides):
    lead = {
        "intent": "demo",
        "fullName": "Asha Rao",
        "email": "asha@example.com",
        "company": "Example Couriers",
        "jobTitle": "Head of Operations",
        "website": "example.com",
        "country": "India",
        "volume": "1,000 to 10,000 shipments a month",
        "improve": "Coordinating our delivery teams.",
        "contactMethod": "Email",
        "phone": "",
        "consent": True,
    }
    lead.update(lead_overrides)
    return {"source": "shippysoft-website", "submittedAt": "2026-10-19T04:10:00Z", "lead": lead}


@pytest.fixture()
def secret(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "LEAD_WEBHOOK_SECRET", SECRET)
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "")
    return SECRET


def test_intake_rejects_missing_or_wrong_secret(client, secret):
    assert client.post("/api/superadmin/leads/inbound", json=_envelope()).status_code == 401
    bad = {"X-Lead-Secret": "not-the-secret"}
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(), headers=bad).status_code == 401


def test_intake_fails_closed_when_no_secret_is_configured(client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "LEAD_WEBHOOK_SECRET", "")
    res = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": ""})
    assert res.status_code == 401


def test_intake_accepts_raw_and_bearer_secret_and_stores_the_lead(client, secret, db):
    from app.models.lead import MarketingLead

    raw = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret})
    assert raw.status_code == 201
    body = raw.json()
    assert body["status"] == "received" and body["lead_id"] and body["received_at"]

    bearer = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(email="second@example.com"),
        headers={"X-Lead-Secret": f"Bearer {secret}"},
    )
    assert bearer.status_code == 201

    row = db.query(MarketingLead).filter(MarketingLead.id == body["lead_id"]).one()
    assert row.email == "asha@example.com"
    assert row.status == "new"
    assert row.is_priority is False
    assert row.source == "shippysoft-website"


def test_intake_rejects_invalid_payloads(client, secret):
    headers = {"X-Lead-Secret": secret}
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(consent=False), headers=headers).status_code == 422
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(email="nope"), headers=headers).status_code == 422
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(intent="superadmin"), headers=headers).status_code == 422


def test_highest_volume_band_is_flagged_as_priority(client, secret, db):
    from app.models.lead import MarketingLead

    res = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(volume=PRIORITY_BAND, email="big@example.com"),
        headers={"X-Lead-Secret": secret},
    )
    assert res.status_code == 201
    row = db.query(MarketingLead).filter(MarketingLead.id == res.json()["lead_id"]).one()
    assert row.is_priority is True


def test_listing_requires_a_superadmin_session(client, secret):
    assert client.get("/api/superadmin/leads").status_code == 401
    assert client.get("/api/superadmin/leads", headers=tenant_headers()).status_code == 403


def test_triage_list_filters_and_status_change_is_audited(client, secret, db):
    from app.models.audit_log import AuditLog

    quote = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(intent="quote", email="quote@example.com"),
        headers={"X-Lead-Secret": secret},
    ).json()["lead_id"]

    listed = client.get("/api/superadmin/leads?intent=quote", headers=sa_headers())
    assert listed.status_code == 200
    assert [r["id"] for r in listed.json()] == [quote]
    assert client.get("/api/superadmin/leads?status=closed_won", headers=sa_headers()).json() == []

    patched = client.patch(
        f"/api/superadmin/leads/{quote}/status", json={"status": "qualified"}, headers=sa_headers()
    )
    assert patched.status_code == 200
    assert patched.json()["status"] == "qualified"

    audit = (
        db.query(AuditLog)
        .filter(AuditLog.action == "lead_status_changed", AuditLog.entity_id == quote)
        .one()
    )
    assert audit.old_value == "new" and audit.new_value == "qualified"


def test_triage_rejects_unknown_status_and_unknown_lead(client, secret):
    lead = client.post(
        "/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret}
    ).json()["lead_id"]
    bad_status = client.patch(f"/api/superadmin/leads/{lead}/status", json={"status": "won"}, headers=sa_headers())
    assert bad_status.status_code == 422
    missing = client.patch("/api/superadmin/leads/does-not-exist/status", json={"status": "contacted"}, headers=sa_headers())
    assert missing.status_code == 404


def test_new_enquiry_is_emailed_to_every_sales_inbox(client, secret, monkeypatch):
    from app.core.config import settings

    sent = []

    def fake_send(to, subject, body):
        sent.append((to, subject, body))
        return True

    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test, ops@example.test")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", fake_send)
    res = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(volume=PRIORITY_BAND),
        headers={"X-Lead-Secret": secret},
    )
    assert res.status_code == 201
    assert [to for to, _s, _b in sent] == ["sales@example.test", "ops@example.test"]
    _to, subject, body = sent[0]
    assert subject == f"New ShippySoft enquiry: Example Couriers ({PRIORITY_BAND})"
    assert "asha@example.com" in body
    assert "Priority" in body


def test_no_email_is_sent_when_no_recipients_are_configured(client, secret, monkeypatch):
    from app.core.config import settings

    sent = []
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", lambda *a: sent.append(a) or True)
    res = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret})
    assert res.status_code == 201
    assert sent == []


def test_user_text_is_escaped_in_the_alert_email(client, secret, monkeypatch):
    from app.core.config import settings

    sent = []
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", lambda to, s, b: sent.append(b) or True)
    res = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(improve="<script>alert(1)</script>"),
        headers={"X-Lead-Secret": secret},
    )
    assert res.status_code == 201
    assert "<script>" not in sent[0]
    assert "&lt;script&gt;" in sent[0]


def test_a_failed_email_never_fails_the_intake(client, secret, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", lambda *a: False)
    res = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret})
    assert res.status_code == 201
