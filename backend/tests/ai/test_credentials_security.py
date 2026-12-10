"""
Automated validation suite for Third-Party Credential Configuration & Security Implementation.
Verifies:
1. Centralized safe credential check mechanism
2. Safe provider routing and fallback behavior
3. Optional integrations resilience (no crashing on missing optional keys)
4. WhatsApp webhook token and HMAC signature verification
5. Secret leak scanning across git-tracked repository files
"""

import hashlib
import hmac
import json
import os
import re
import subprocess
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.ai.channels.whatsapp import WhatsAppChannel, whatsapp_channel
from app.ai.channels.voice import VoiceEngine, voice_channel
from app.ai.channels.email import EmailChannel, email_channel
from app.core.redis_queue import RedisQueueManager
from app.main import app


@pytest.fixture
def client():
    return TestClient(app)


def test_credential_check_safety_and_statuses():
    """Verify check_ai_credentials returns safe status strings and never returns raw secrets."""
    statuses = settings.check_ai_credentials()
    assert isinstance(statuses, dict)
    assert len(statuses) >= 12

    # Check that required keys are tracked
    expected_keys = [
        "OPENAI_API_KEY",
        "ANTHROPIC_API_KEY",
        "GEMINI_API_KEY",
        "WHATSAPP_API_TOKEN",
        "WHATSAPP_PHONE_NUMBER_ID",
        "EMAIL_HOST",
        "TWILIO_ACCOUNT_SID",
        "REDIS_URL",
        "VECTOR_STORE",
    ]
    for key in expected_keys:
        assert key in statuses, f"Expected {key} in credential statuses"

    # Verify no raw secret values are returned
    for key, status_str in statuses.items():
        assert isinstance(status_str, str)
        assert any(
            valid_prefix in status_str
            for valid_prefix in ["PRESENT", "MISSING"]
        ), f"Unexpected status format '{status_str}' for {key}"
        # Ensure it doesn't look like an actual secret
        assert not status_str.startswith("sk-")
        assert not status_str.startswith("AC")
        assert len(status_str) < 80


def test_provider_specific_llm_validation():
    """Verify provider-specific validation flags requirements correctly."""
    # Test OpenAI provider mode
    openai_settings = Settings(
        LLM_PROVIDER="openai",
        OPENAI_API_KEY="",
        ANTHROPIC_API_KEY="",
        GEMINI_API_KEY="",
    )
    res_openai = openai_settings.check_ai_credentials()
    assert "REQUIRED for provider 'openai'" in res_openai["OPENAI_API_KEY"]
    assert "OPTIONAL" in res_openai["ANTHROPIC_API_KEY"]

    # Test Anthropic provider mode
    anthropic_settings = Settings(
        LLM_PROVIDER="anthropic",
        OPENAI_API_KEY="",
        ANTHROPIC_API_KEY="",
        GEMINI_API_KEY="",
    )
    res_anthropic = anthropic_settings.check_ai_credentials()
    assert "REQUIRED for provider 'anthropic'" in res_anthropic["ANTHROPIC_API_KEY"]
    assert "OPTIONAL" in res_anthropic["OPENAI_API_KEY"]

    # Test Mock mode
    mock_settings = Settings(
        LLM_PROVIDER="mock",
        OPENAI_API_KEY="",
        ANTHROPIC_API_KEY="",
    )
    res_mock = mock_settings.check_ai_credentials()
    assert res_mock["OPENAI_API_KEY"] == "MISSING (OPTIONAL)"
    assert res_mock["ANTHROPIC_API_KEY"] == "MISSING (OPTIONAL)"


@pytest.mark.asyncio
async def test_optional_integrations_resilience():
    """Verify that unconfigured optional third-party integrations do not crash the application."""
    # 1. WhatsApp unconfigured -> mock fallback
    unconfigured_wa = WhatsAppChannel(token="", phone_number_id="")
    dispatch_res = await unconfigured_wa.send_text("+919876543210", "Test message")
    assert dispatch_res["status"] == "simulated"
    assert dispatch_res.get("simulated") is True
    assert dispatch_res.get("is_mock") is True

    # 2. Voice unconfigured -> deterministic XML/turn processing
    engine = VoiceEngine()
    session = engine.create_session("+919876543210", intent="pickup_reschedule")
    response_text, should_transfer = engine.process_customer_turn(session, "Reschedule to morning")
    assert len(response_text) > 0
    assert should_transfer is False

    # 3. Email with EMAIL_ENABLED=False -> graceful skip
    email_chan = EmailChannel()
    email_chan.enabled = False
    quote_res = await email_chan.send_email_async(
        to_email="test@example.com",
        subject="Quotation QT-100",
        context={"message": "Your quote to USA via DHL Express is ready."},
    )
    assert quote_res["success"] is False
    assert quote_res["status"] == "simulated"
    assert quote_res.get("simulated") is True
    assert quote_res.get("is_mock") is True

    # 4. RedisQueueManager fallback to in-memory mode
    queue_mgr = RedisQueueManager(redis_url="redis://non-existent-host:6379/99")
    await queue_mgr.enqueue_task("test_queue", {"action": "ping"}, priority="HIGH")
    depth = await queue_mgr.get_queue_depth("test_queue", priority="HIGH")
    assert depth == 1
    task = await queue_mgr.dequeue_task("test_queue", priority="HIGH")
    assert task["action"] == "ping"


def test_whatsapp_webhook_token_verification(client):
    """Verify WhatsApp GET webhook verification handshake with configured token."""
    orig_token = settings.WHATSAPP_VERIFY_TOKEN
    try:
        verify_token = "test_custom_verify_token_12345"
        settings.WHATSAPP_VERIFY_TOKEN = verify_token

        # Correct token -> HTTP 200 and return challenge text
        challenge = "challenge_str_abc123"
        resp = client.get(
            f"/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge={challenge}&hub.verify_token={verify_token}"
        )
        assert resp.status_code == 200
        assert resp.text == challenge

        # Incorrect token -> HTTP 403 Forbidden
        resp_bad = client.get(
            f"/api/webhooks/whatsapp?hub.mode=subscribe&hub.challenge={challenge}&hub.verify_token=wrong_token"
        )
        assert resp_bad.status_code == 403
    finally:
        settings.WHATSAPP_VERIFY_TOKEN = orig_token


def test_whatsapp_webhook_hmac_signature(client):
    """Verify WhatsApp POST webhook rejects invalid HMAC signatures when secret is configured."""
    secret = "meta_test_app_secret_xyz"
    settings.WHATSAPP_APP_SECRET = secret

    payload = {"object": "whatsapp_business_account", "entry": []}
    payload_bytes = json.dumps(payload).encode("utf-8")

    # Valid signature
    valid_sig = "sha256=" + hmac.new(secret.encode(), payload_bytes, hashlib.sha256).hexdigest()
    resp_valid = client.post(
        "/api/webhooks/whatsapp",
        content=payload_bytes,
        headers={"X-Hub-Signature-256": valid_sig, "Content-Type": "application/json"},
    )
    assert resp_valid.status_code == 200

    # Invalid signature -> HTTP 403
    resp_invalid = client.post(
        "/api/webhooks/whatsapp",
        content=payload_bytes,
        headers={"X-Hub-Signature-256": "sha256=invalid_hash", "Content-Type": "application/json"},
    )
    assert resp_invalid.status_code == 403

    # Reset secret after test
    settings.WHATSAPP_APP_SECRET = ""


def test_repository_secret_leak_check():
    """Verify no hardcoded credentials exist in git-tracked source files."""
    try:
        tracked_files = subprocess.check_output(["git", "ls-files"]).decode("utf-8").splitlines()
    except Exception:
        pytest.skip("Git not available in environment")

    # Dangerous patterns
    patterns = [
        re.compile(r"""\b(?:sk-[a-zA-Z0-9]{24,})\b"""),
        re.compile(r"""\b(?:ghp_[a-zA-Z0-9]{30,})\b"""),
        re.compile(r"""\b(?:AKIA[0-9A-Z]{16})\b"""),
    ]

    leaks = []
    for filepath in tracked_files:
        if filepath.endswith((".png", ".jpg", ".jpeg", ".gif", ".pdf", ".docx", ".xlsx", ".aux", ".log", ".out", ".toc", ".ico")):
            continue
        if ".example" in filepath or "test_credentials_security.py" in filepath:
            continue
        if not os.path.isfile(filepath):
            continue

        with open(filepath, "r", encoding="utf-8", errors="ignore") as f:
            for line_no, line in enumerate(f, 1):
                clean_line = line.strip()
                if clean_line.startswith("#") or clean_line.startswith("//"):
                    continue
                for pat in patterns:
                    if pat.search(clean_line):
                        leaks.append(f"{filepath}:{line_no}")

    assert len(leaks) == 0, f"Potential real secret patterns detected in tracked files: {leaks}"
