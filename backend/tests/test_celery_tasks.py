"""Tests for Celery worker task discovery and dispatch."""
from app.core.celery_app import celery_app
from app.tasks import task_send_whatsapp, task_send_sms, task_send_email


def test_celery_task_registration():
    celery_app.loader.import_default_modules()
    task_keys = celery_app.tasks.keys()
    assert "notifications.send_whatsapp" in task_keys
    assert "notifications.send_sms" in task_keys
    assert "notifications.send_email" in task_keys


def test_celery_task_call_direct(monkeypatch):
    called = []

    def mock_branded(phone, msg):
        called.append((phone, msg))

    monkeypatch.setattr("app.services.notification_service._send_branded_notification", mock_branded)
    task_send_whatsapp("+919876543210", "Test WhatsApp")
    assert len(called) == 1
    assert called[0] == ("+919876543210", "Test WhatsApp")
