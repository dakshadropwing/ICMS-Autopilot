"""Hardening of the website enquiry intake: dedupe, rate limit, erasure, header safety, migrations."""
import datetime
import os
import smtplib

import pytest

from conftest import sa_headers, tenant_headers
from test_leads import SECRET, _envelope, secret  # noqa: F401  (secret is a fixture)

H = {"X-Lead-Secret": SECRET}
URL = "/api/superadmin/leads/inbound"


def test_inbound_requires_secret_and_rejects_bad_one(client, secret):
    assert client.post(URL, json=_envelope()).status_code == 401
    assert client.post(URL, json=_envelope(), headers={"X-Lead-Secret": "nope"}).status_code == 401


def test_inbound_validation(client, secret):
    assert client.post(URL, json=_envelope(email="bad"), headers=H).status_code == 422
    assert client.post(URL, json=_envelope(company=""), headers=H).status_code == 422


def test_identical_submission_within_window_is_deduplicated(client, secret, db, monkeypatch):
    from app.core.config import settings
    from app.models.lead import MarketingLead

    sent = []
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", lambda *a: sent.append(a) or True)
    first = client.post(URL, json=_envelope(), headers=H)
    again = client.post(URL, json=_envelope(email="ASHA@example.com", company="example couriers"), headers=H)
    assert first.status_code == 201 and again.status_code == 200
    assert again.json()["lead_id"] == first.json()["lead_id"]
    assert db.query(MarketingLead).count() == 1
    assert len(sent) == 1  # no second email for the duplicate


def test_submission_after_window_or_other_company_is_stored(client, secret, db):
    from app.models.lead import MarketingLead

    first = client.post(URL, json=_envelope(), headers=H).json()["lead_id"]
    other = client.post(URL, json=_envelope(company="Different Ltd"), headers=H)
    assert other.status_code == 201
    row = db.query(MarketingLead).filter(MarketingLead.id == first).one()
    row.created_at = datetime.datetime.utcnow() - datetime.timedelta(minutes=11)
    db.commit()
    later = client.post(URL, json=_envelope(), headers=H)
    assert later.status_code == 201 and later.json()["lead_id"] != first


def test_inbound_route_has_a_rate_limit_registered():
    from app.middleware import limiter

    names = [k for k in limiter._route_limits if k.endswith("receive_lead")]
    assert names, "receive_lead has no slowapi limit"
    assert any("30 per 1 minute" in str(lim.limit) for lim in limiter._route_limits[names[0]])


def test_delete_requires_permission_and_is_audited(client, secret, db):
    from app.models.audit_log import AuditLog
    from app.models.lead import MarketingLead

    lid = client.post(URL, json=_envelope(), headers=H).json()["lead_id"]
    path = f"/api/superadmin/leads/{lid}"
    assert client.delete(path).status_code == 401
    assert client.delete(path, headers=tenant_headers()).status_code == 403
    assert db.query(MarketingLead).filter(MarketingLead.id == lid).count() == 1

    assert client.delete(path, headers=sa_headers()).status_code == 204
    db.expire_all()
    assert db.query(MarketingLead).filter(MarketingLead.id == lid).count() == 0
    audit = db.query(AuditLog).filter(AuditLog.action == "lead_deleted", AuditLog.entity_id == lid).one()
    assert "asha@example.com" not in f"{audit.old_value}{audit.new_value}"
    assert client.delete(path, headers=sa_headers()).status_code == 404


def test_delete_permission_is_leads_manage():
    from app.core.rbac import PERMISSION_CATALOG

    keys = {k for k, _d, _g in PERMISSION_CATALOG}
    assert {"leads.view", "leads.manage", "billing.invoice"} <= keys


def test_subject_has_no_newlines(client, secret, monkeypatch):
    from app.core.config import settings

    sent = []
    monkeypatch.setattr(settings, "LEAD_NOTIFY_EMAILS", "sales@example.test")
    monkeypatch.setattr("app.services.lead_service.send_operational_email", lambda to, s, b: sent.append(s) or True)
    res = client.post(URL, json=_envelope(company="Evil\r\nBcc: x@evil.test"), headers=H)
    assert res.status_code == 201
    assert "\r" not in sent[0] and "\n" not in sent[0]


def test_smtp_helper_cannot_inject_headers(monkeypatch):
    from app.core.config import settings
    from app.services import email_service

    captured = {}

    class FakeSMTP:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def ehlo(self): pass
        def starttls(self): pass
        def login(self, *a): pass
        def send_message(self, msg): captured["raw"] = msg.as_bytes().decode()

    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.test")
    monkeypatch.setattr(settings, "SMTP_USER", "u")
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    ok = email_service._send_via_smtp("a@b.test\r\nBcc: x@evil.test", "Hi\r\nBcc: y@evil.test", "<p>x</p>")
    assert ok
    header_block = captured["raw"].split("\n\n", 1)[0]
    assert not any(line.lower().startswith("bcc:") for line in header_block.splitlines())


def test_single_alembic_head_chained_after_tenant_ops():
    from alembic.config import Config
    from alembic.script import ScriptDirectory

    base = os.path.join(os.path.dirname(__file__), "..")
    cfg = Config(os.path.join(base, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(base, "alembic"))
    script = ScriptDirectory.from_config(cfg)
    assert script.get_heads() == ["0009_marketing_leads"]
    assert script.get_revision("0009_marketing_leads").down_revision == "0008_tenant_ops_hardening"
