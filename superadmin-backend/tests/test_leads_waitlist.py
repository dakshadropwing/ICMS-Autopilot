"""Website waitlist sign-ups (for example ICMS Autopilot): lighter than a demo or quote enquiry."""
import pytest

from conftest import sa_headers

SECRET = "test-lead-secret-0123456789abcdef"


def _envelope(**lead_overrides):
    lead = {
        "intent": "waitlist",
        "fullName": "Asha Rao",
        "email": "asha@example.com",
        "company": "Example Couriers",
        "jobTitle": "",
        "website": "",
        "country": "",
        "volume": "",
        "improve": "",
        "contactMethod": "",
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


def test_waitlist_signup_needs_no_country_or_notes(client, secret, db):
    from app.models.lead import MarketingLead

    res = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret})
    assert res.status_code == 201
    row = db.query(MarketingLead).filter(MarketingLead.id == res.json()["lead_id"]).one()
    assert row.intent == "waitlist"
    assert row.country == "" and row.improvement_notes == ""
    assert row.status == "new"


def test_waitlist_signup_keeps_optional_notes_when_given(client, secret, db):
    from app.models.lead import MarketingLead

    res = client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(improve="Answer calls after hours first.", email="notes@example.com"),
        headers={"X-Lead-Secret": secret},
    )
    assert res.status_code == 201
    row = db.query(MarketingLead).filter(MarketingLead.id == res.json()["lead_id"]).one()
    assert row.improvement_notes == "Answer calls after hours first."


def test_other_enquiries_still_require_country_and_notes(client, secret):
    headers = {"X-Lead-Secret": secret}
    for intent in ("demo", "quote", "contact"):
        missing_country = _envelope(intent=intent, improve="Something to improve.")
        assert client.post("/api/superadmin/leads/inbound", json=missing_country, headers=headers).status_code == 422
        missing_notes = _envelope(intent=intent, country="India")
        assert client.post("/api/superadmin/leads/inbound", json=missing_notes, headers=headers).status_code == 422
        complete = _envelope(intent=intent, country="India", improve="Something to improve.", email=f"{intent}@example.com")
        assert client.post("/api/superadmin/leads/inbound", json=complete, headers=headers).status_code == 201


def test_waitlist_still_needs_consent_and_a_valid_email(client, secret):
    headers = {"X-Lead-Secret": secret}
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(consent=False), headers=headers).status_code == 422
    assert client.post("/api/superadmin/leads/inbound", json=_envelope(email="nope"), headers=headers).status_code == 422


def test_waitlist_can_be_filtered_in_the_triage_list(client, secret):
    headers = {"X-Lead-Secret": secret}
    client.post("/api/superadmin/leads/inbound", json=_envelope(email="list-me@example.com"), headers=headers)
    client.post(
        "/api/superadmin/leads/inbound",
        json=_envelope(intent="demo", email="demo-only@example.com", country="India", improve="Run demo."),
        headers=headers,
    )
    rows = client.get("/api/superadmin/leads?intent=waitlist", headers=sa_headers()).json()
    assert rows
    assert {r["intent"] for r in rows} == {"waitlist"}
    assert "list-me@example.com" in {r["email"] for r in rows}
    assert "demo-only@example.com" not in {r["email"] for r in rows}


def test_waitlist_alert_email_says_so_and_skips_empty_rows(client, secret, monkeypatch):
    from app.core.config import settings

    sent = []
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test")
    monkeypatch.setattr(
        "app.services.lead_service.send_operational_email", lambda to, subject, body: sent.append((subject, body)) or True
    )
    res = client.post("/api/superadmin/leads/inbound", json=_envelope(), headers={"X-Lead-Secret": secret})
    assert res.status_code == 201
    subject, body = sent[0]
    assert subject == "New ShippySoft waitlist signup: Example Couriers"
    assert "asha@example.com" in body
    assert "Country" not in body and "Improvement notes" not in body
