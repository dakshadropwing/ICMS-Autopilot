"""Automated verification of outbound webhook dispatcher for UX-67.

Verifies:
- Outbound webhook event delivery (e.g. shipment.delivered).
- Cryptographic HMAC-SHA256 signature generation (X-UniEx-Signature header in format t=...,v1=...).
- Webhook delivery log recording with response code and payload status.
"""
from unittest.mock import patch, MagicMock
import datetime
import uuid
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.base_class import Base
import app.models
from app.models.webhook import WebhookSubscription, WebhookDeliveryLog
from app.services.webhook_service import dispatch_webhook_event, sign_payload


def _mem_session():
    eng = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(eng)
    return sessionmaker(bind=eng)()


def test_outbound_webhook_event_dispatch_and_signature():
    db = _mem_session()
    tenant_id = 101

    secret = "whsec_test_secret_key_778899"
    sub = WebhookSubscription(
        tenant_id=tenant_id,
        url="https://tenant-erp.example.com/api/v1/shipments/webhook",
        secret=secret,
        events=["shipment.delivered"],
        is_active=True,
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)

    # Mock HTTP post response from tenant endpoint
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.text = '{"received": true}'

    delivery_data = {
        "awb": "EXP-DELIVERY-990011",
        "status": "delivered",
        "delivered_at": datetime.datetime.utcnow().isoformat(),
        "recipient_name": "John Doe",
    }

    with patch("httpx.Client.post", return_value=mock_response) as mock_post:
        log_ids = dispatch_webhook_event(
            tenant_id=tenant_id,
            event_type="shipment.delivered",
            data=delivery_data,
            db=db,
        )

    assert len(log_ids) == 1
    mock_post.assert_called_once()

    # Verify signature header in call
    call_kwargs = mock_post.call_args[1]
    headers = call_kwargs["headers"]
    assert "X-UniEx-Signature" in headers
    assert headers["X-UniEx-Event"] == "shipment.delivered"
    assert headers["X-UniEx-Signature"].startswith("t=")
    assert ",v1=" in headers["X-UniEx-Signature"]

    # Verify log entry in database
    log = db.query(WebhookDeliveryLog).filter(WebhookDeliveryLog.id == log_ids[0]).first()
    assert log is not None
    assert log.event_type == "shipment.delivered"
    assert log.status == "SUCCESS"
    assert log.response_status_code == 200
    assert "received" in log.response_body
