"""Verification tests for Priority 2 — Step 2 (C-6, C-8, D-6, E-3, E-4, F-3)."""
import asyncio
import datetime
import os
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.ai.channels.email import EmailChannel
from app.ai.channels.whatsapp import WhatsAppChannel
from app.ai.llm_client import LLMClient
from app.ai.rag.embeddings import EmbeddingService
from app.ai.tools.communication_tools import send_email_notification, send_whatsapp_message
from app.carriers.registry import carrier_registry
from app.carriers.base import CarrierShipmentRequest, CredentialStatus
from app.core import auth_cookies
from app.core.celery_app import celery_app
from app.core.config import settings
from app.models.carrier import CarrierShipment
from app.models.cash import Exception_
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.lane_rate import DestinationLane, LaneCountry, LaneRate
from app.models.shipment import Shipment
from app.services import notification_service
from app.tasks import task_health_ping, task_send_ops_alert


# ---------------------------------------------------------------------------
# C-6: Header-only Gemini API key & no query-string auth tokens
# ---------------------------------------------------------------------------

def test_c6_gemini_key_sent_only_in_header_never_url():
    client = LLMClient()
    client.gemini_key = "test-gemini-secret-key"

    captured = {}

    async def fake_post(url, json_payload, headers=None, provider="gemini"):
        captured["llm_url"] = url
        captured["llm_headers"] = headers or {}
        return {"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}

    client._post_with_retry = fake_post
    res = asyncio.run(client._call_gemini([{"role": "user", "content": "hi"}], None, 0.2, 64, None))
    assert res.content == "ok"
    assert "key=" not in captured["llm_url"]
    assert client.gemini_key not in captured["llm_url"]
    assert captured["llm_headers"].get("x-goog-api-key") == "test-gemini-secret-key"

    emb = EmbeddingService()
    emb.gemini_key = "test-gemini-embed-key"
    mock_http_resp = MagicMock()
    mock_http_resp.raise_for_status = MagicMock()
    mock_http_resp.json.return_value = {"embedding": {"values": [0.1, 0.2]}}

    mock_async_client = MagicMock()
    mock_async_client.__aenter__ = AsyncMock(return_value=mock_async_client)
    mock_async_client.__aexit__ = AsyncMock(return_value=False)
    mock_async_client.post = AsyncMock(return_value=mock_http_resp)

    with patch("app.ai.rag.embeddings.httpx.AsyncClient", return_value=mock_async_client):
        vec = asyncio.run(emb._get_gemini_embeddings(["hello"]))
    assert vec == [[0.1, 0.2]]
    post_call = mock_async_client.post.call_args
    embed_url = post_call.args[0]
    assert "key=" not in embed_url
    assert emb.gemini_key not in embed_url
    assert post_call.kwargs["headers"].get("x-goog-api-key") == "test-gemini-embed-key"


def test_c6_websocket_rejects_query_string_tokens(monkeypatch):
    class _FakeWS:
        def __init__(self, query=None, headers=None, cookies=None):
            self.query_params = query or {}
            self.headers = headers or {}
            self.cookies = cookies or {}

    monkeypatch.setattr(settings, "AUTH_LEGACY_TOKEN_BODY", True)
    # Even with AUTH_LEGACY_TOKEN_BODY=True, query-string tokens must never be honored
    assert auth_cookies.websocket_token(_FakeWS(query={"token": "secret.jwt"}), "secret.jwt") is None
    assert auth_cookies.websocket_token(_FakeWS(query={"access_token": "secret.jwt"})) is None

    # Bearer header and trusted-origin cookie auth still work
    assert auth_cookies.websocket_token(_FakeWS(headers={"authorization": "Bearer hdr.jwt"})) == "hdr.jwt"
    origin = settings.get_allowed_origins()[0]
    assert (
        auth_cookies.websocket_token(
            _FakeWS(query={"app": "portal"}, headers={"origin": origin}, cookies={"uniex_portal_at": "ck.jwt"})
        )
        == "ck.jwt"
    )


# ---------------------------------------------------------------------------
# C-8: Field POD enforcement & release-gate dispatch blocking
# ---------------------------------------------------------------------------

def _make_shipment_row(db, customer_id: int, **overrides) -> Shipment:
    bk = f"BK-C8-{uuid.uuid4().hex[:8].upper()}"
    fields = dict(
        tenant_id=1,
        booking_number=bk,
        awb_number=bk,
        customer_id=customer_id,
        sender_name="Sender Co",
        sender_phone="+919840012345",
        sender_address="10 Anna Salai, Guindy",
        sender_city="Chennai",
        sender_pincode="600032",
        receiver_name="Receiver Co",
        receiver_phone="+14155550199",
        receiver_address="100 Market St, Suite 2",
        receiver_city="San Francisco",
        receiver_country="United States",
        receiver_pincode="94107",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name="DHL",
        carrier_assignment_status="admin_assigned",
        service_name="Express",
        payment_mode="prepaid_online",
        payment_status="paid",
        status="out_for_delivery",
    )
    fields.update(overrides)
    s = Shipment(**fields)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def test_c8_field_roles_blocked_from_marking_delivered_without_pod(client, make_user, db):
    cust = make_user(role="customer")
    driver = make_user(role="driver")
    pickup_exec = make_user(role="pickup_executive")

    s = _make_shipment_row(db, cust["user_id"], status="out_for_delivery")

    for actor in (driver, pickup_exec):
        res = client.patch(
            f"/api/shipments/{s.id}/status",
            json={"status": "delivered"},
            headers=actor["headers"],
        )
        assert res.status_code == 403, res.text
        assert "POD" in res.json()["detail"] or "field roles" in res.json()["detail"].lower()

    # Recording real POD succeeds and marks shipment delivered
    pod_res = client.post(
        f"/api/shipments/{s.id}/pod",
        json={"receiver_name": "Receiver Co", "receiver_phone": "+14155550199"},
        headers=driver["headers"],
    )
    assert pod_res.status_code == 201, pod_res.text
    db.expire_all()
    assert db.query(Shipment).filter(Shipment.id == s.id).first().status == "delivered"


def test_c8_dispatch_blocked_when_release_gate_prerequisites_missing(client, make_user, db):
    cust = make_user(role="customer")
    admin = make_user(role="admin")
    hub = Hub(tenant_id=1, name="C8 Hub", code=f"C8H-{uuid.uuid4().hex[:4]}", is_active=True)
    db.add(hub)
    if not db.query(LaneCountry).filter(LaneCountry.country_name == "united states").first():
        if not db.query(DestinationLane).filter(DestinationLane.code == "C8-US").first():
            db.add(DestinationLane(code="C8-US", name="US Express", carrier="DHL", is_active=True))
            db.add(LaneRate(lane_code="C8-US", zone="DEFAULT", upto_weight_kg=50.0, rate_per_kg=500.0, is_active=True))
        db.add(LaneCountry(country_name="united states", lane_code="C8-US"))
    db.commit()

    # Missing KYC -> ReleaseGate is_documents_verified=False
    s = _make_shipment_row(
        db, cust["user_id"], status="awb_generated", hub_id=hub.id, carrier_code="DHL",
    )

    blocked = client.post(
        "/api/manifest/dispatch",
        json={"shipment_ids": [s.id], "carrier_code": "DHL", "hub_id": hub.id},
        headers=admin["headers"],
    )
    assert blocked.status_code == 400
    assert "release gate" in blocked.json()["detail"].lower()

    status_blocked = client.patch(
        f"/api/shipments/{s.id}/status",
        json={"status": "dispatched"},
        headers=admin["headers"],
    )
    assert status_blocked.status_code == 400
    assert "release gate" in status_blocked.json()["detail"].lower()

    # Approve KYC -> release gate clears and dispatch succeeds
    db.add(KYCDocument(user_id=cust["user_id"], doc_type="pan", status="approved", is_superseded=False, file_url="/p.jpg", file_name="p.jpg"))
    db.commit()

    ok = client.patch(
        f"/api/shipments/{s.id}/status",
        json={"status": "dispatched"},
        headers=admin["headers"],
    )
    assert ok.status_code == 200, ok.text
    assert ok.json()["status"] in ("dispatched", "vendor_allocated")


# ---------------------------------------------------------------------------
# D-6: Honest message delivery reporting
# ---------------------------------------------------------------------------

def test_d6_simulated_messages_never_marked_sent_and_require_provider_id(monkeypatch):
    monkeypatch.setattr(settings, "TWILIO_ACCOUNT_SID", "")
    monkeypatch.setattr(settings, "TWILIO_AUTH_TOKEN", "")
    wa = WhatsAppChannel(token="", phone_number_id="")
    wa_res = asyncio.run(wa.send_text("+919840012345", "Test"))
    assert wa_res["status"] == "simulated"
    assert wa_res["simulated"] is True
    assert wa_res["provider_message_id"] is None

    email = EmailChannel()
    email.enabled = False
    em_res = asyncio.run(email.send_email_async(to_email="u@example.com", subject="Hi", text_body="Test"))
    assert em_res["success"] is False
    assert em_res["status"] == "simulated"
    assert em_res["simulated"] is True
    assert em_res["provider_message_id"] is None

    tool_wa = send_whatsapp_message("+919840012345", "Test")
    assert tool_wa.success is False
    assert tool_wa.data["status"] == "simulated"
    assert tool_wa.data["simulated"] is True
    assert tool_wa.data["provider_message_id"] is None

    tool_email = send_email_notification("u@example.com", "Subj", "<p>Body</p>")
    assert tool_email.success is False
    assert tool_email.data["status"] == "simulated"
    assert tool_email.data["simulated"] is True

    # Real provider returning a delivery ID marks status="sent"
    with patch("app.services.notification_service.send_twilio_whatsapp", return_value={
        "success": True, "status": "SENT", "channel": "whatsapp", "message_id": "SM1234567890", "error": None,
    }):
        real_wa = send_whatsapp_message("+919840012345", "Real delivery test")
    assert real_wa.success is True
    assert real_wa.data["status"] == "sent"
    assert real_wa.data["simulated"] is False
    assert real_wa.data["provider_message_id"] == "SM1234567890"

    # Twilio 2xx missing message sid must fail rather than mark SENT
    mock_tw = MagicMock(is_success=True)
    mock_tw.json.return_value = {}
    mock_http = MagicMock()
    mock_http.__enter__ = MagicMock(return_value=mock_http)
    mock_http.__exit__ = MagicMock(return_value=False)
    mock_http.post.return_value = mock_tw
    with patch.object(settings, "TWILIO_ACCOUNT_SID", "AC123"), \
         patch.object(settings, "TWILIO_AUTH_TOKEN", "tok123"), \
         patch("app.services.notification_service.httpx.Client", return_value=mock_http):
        no_id = notification_service.send_twilio_whatsapp("+919840012345", "Hello")
    assert no_id["success"] is False
    assert no_id["status"] == "FAILED"


# ---------------------------------------------------------------------------
# E-3: Honest carrier results — error + exception ticket instead of fake AWB
# ---------------------------------------------------------------------------

def test_e3_non_live_or_failed_carrier_errors_and_creates_exception_ticket(client, make_user, db):
    cust = make_user(role="customer")
    ops = make_user(role="operations")
    s = _make_shipment_row(db, cust["user_id"], status="received_hub", carrier_code="DHL", courier_name="DHL")

    req = CarrierShipmentRequest(
        shipment_id=s.id,
        booking_number=s.booking_number,
        master_awb=s.awb_number,
        sender_name="Sender",
        sender_phone="+919840012345",
        sender_address="10 Anna Salai",
        sender_city="Chennai",
        sender_pincode="600032",
        receiver_name="Receiver",
        receiver_phone="+14155550199",
        receiver_address="100 Market St",
        receiver_city="San Francisco",
        receiver_country="United States",
        actual_weight=2.0,
        chargeable_weight=2.0,
        idempotency_key=f"e3-{s.id}",
    )
    reg_res = carrier_registry.create_shipment_with_fallback("dhl", req, fallback_to_shiprocket=False, db=db, tenant_id=1)
    assert reg_res.success is False
    assert reg_res.carrier_awb == ""
    assert reg_res.integration_mode != "MOCK"

    # Calling endpoint with non-live carrier returns 502 and logs an open Exception_ row
    dhl = carrier_registry.get("dhl")
    orig_caps = dhl.get_capabilities
    from app.carriers.base import CarrierCapabilities
    try:
        # Force non-live credential check so no external network call occurs
        with patch.object(dhl, "get_credential_status", return_value=CredentialStatus.RATE_CARD_ONLY):
            api_res = client.post(f"/api/carriers/shipments/{s.id}/create-shipment", headers=ops["headers"])
        assert api_res.status_code in (400, 502)
        assert "exception ticket" in api_res.json()["detail"].lower()

        exc = db.query(Exception_).filter(
            Exception_.shipment_id == s.id,
            Exception_.exception_type == "carrier_failure",
            Exception_.status == "open",
        ).first()
        assert exc is not None
        db.refresh(s)
        assert s.carrier_awb is None
        assert db.query(CarrierShipment).filter(CarrierShipment.shipment_id == s.id).count() == 0
    finally:
        dhl.get_capabilities = orig_caps


# ---------------------------------------------------------------------------
# E-4: Celery worker, beat schedule & health endpoint
# ---------------------------------------------------------------------------

def test_e4_celery_worker_and_beat_schedule(client):
    celery_app.loader.import_default_modules()
    beat = celery_app.conf.beat_schedule or {}
    assert len(beat) >= 4
    for entry in beat.values():
        assert entry["task"] in celery_app.tasks

    ping_res = task_health_ping()
    assert ping_res["status"] == "ok"

    # task_send_ops_alert uses httpx cleanly (not missing requests module)
    with patch.object(settings, "ALERT_WEBHOOK_URL", "https://hooks.example.test/abc"), \
         patch("httpx.post") as mock_post:
        task_send_ops_alert("/api/test", "Sample error")
        mock_post.assert_called_once()

    health_res = client.get("/api/health/worker")
    assert health_res.status_code == 200
    data = health_res.json()
    assert data["tasks_registered"] >= 8
    assert data["beat_jobs"] >= 4


# ---------------------------------------------------------------------------
# F-3: Frontend CSS sanitization & no developer domains in templates
# ---------------------------------------------------------------------------

def test_f3_css_sanitization_and_domain_config():
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    checked_paths = [
        "apps/super-admin/src/contexts/TenantConfigContext.tsx",
        "packages/tenant-config/src/utils.ts",
    ]
    for rel in checked_paths:
        text = open(os.path.join(repo_root, rel), encoding="utf-8").read()
        assert "sanitizeThemeCss" in text
        assert "javascript:" in text
        assert "innerHTML" not in text

    # No hardcoded santhoshv.xyz in app notification/email/receipt templates
    template_paths = [
        "backend/app/services/email_service.py",
        "backend/app/ai/automation/workflows.py",
        "backend/app/ai/channels/email.py",
        "backend/app/ai/reporting/daily_brief.py",
        "apps/unified-portal/src/app/dashboard/shipments/[id]/page.tsx",
    ]
    for rel in template_paths:
        text = open(os.path.join(repo_root, rel), encoding="utf-8").read()
        assert "santhoshv.xyz" not in text, f"Found hardcoded developer domain in {rel}"
