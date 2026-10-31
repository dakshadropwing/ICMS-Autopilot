"""
Unit tests for Sentry APM, Centralized Logging & P0 Ops Alerting (UX-153).
"""
from unittest.mock import patch, MagicMock
import pytest
from starlette.requests import Request
from starlette.responses import Response

from app.middleware.audit_log import AuditLogMiddleware
from app.tasks import task_send_ops_alert
from app.core.config import settings


def test_audit_log_middleware_tags_sentry():
    """Verifies that AuditLogMiddleware injects Sentry tags and request_id."""
    import asyncio

    async def _test():
        middleware = AuditLogMiddleware(app=None)
        mock_request = MagicMock()
        mock_request.url.path = "/api/test/path"
        mock_request.url.query = ""
        mock_request.method = "GET"
        mock_request.headers = {"host": "test.uniex.in"}
        mock_request.client = MagicMock()
        mock_request.client.host = "127.0.0.1"
        mock_request.state = MagicMock()

        async def mock_call_next(req):
            resp = Response(content="ok", status_code=200)
            return resp

        with patch("sentry_sdk.set_tag") as mock_set_tag:
            resp = await middleware.dispatch(mock_request, mock_call_next)
            assert resp.status_code == 200
            assert "X-Request-ID" in resp.headers
            assert mock_set_tag.called

    asyncio.run(_test())


def test_ops_alert_task_dispatch():
    """Verifies that task_send_ops_alert dispatches formatted webhook payload."""
    with patch("requests.post") as mock_post, \
         patch.object(settings, "ALERT_WEBHOOK_URL", "https://hooks.slack.com/services/TEST/123"):
        task_send_ops_alert("/api/test-endpoint", "Simulated Database Connection Timeout")
        assert mock_post.called
        args, kwargs = mock_post.call_args
        assert kwargs["json"]["text"] is not None
        assert "P0 CRITICAL ALERT" in kwargs["json"]["text"]
        assert "/api/test-endpoint" in kwargs["json"]["text"]
