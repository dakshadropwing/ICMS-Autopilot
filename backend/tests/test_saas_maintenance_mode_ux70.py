"""Automated verification suite for UX-70 monolith maintenance mode middleware:
[SAAS-07] Platform Observability, Resilience, Scheduled Maintenance & Unified Live Support.

Verifies:
1. Scenario 1 (Gherkin): Maintenance Mode Traffic Interception:
   - When maintenance mode is active, non-superadmin user requests receive HTTP 503 Service Unavailable.
   - Response payload includes maintenance=True and maintenance message.
   - Header Retry-After: 300 is present.
2. Super Admin & Whitelist Bypasses:
   - Superadmin Bearer JWT bypasses maintenance mode.
   - Internal service-to-service endpoints (/internal/...) bypass maintenance mode so control-plane stays operable.
   - Health check endpoints bypass maintenance mode.
3. Restoration:
   - Disabling maintenance mode immediately restores normal traffic routing.
"""
import pytest
from jose import jwt as _jwt

from app.core.config import settings
from app.middleware.maintenance import set_maintenance_state, get_maintenance_state


class TestMonolithMaintenanceModeMiddleware:
    """Verifies MaintenanceMiddleware in the monolith."""

    def test_maintenance_mode_interception_and_bypass(self, client):
        msg = "Scheduled database maintenance in progress. Read operations only."

        # 1. Enable maintenance mode
        set_maintenance_state(enabled=True, message=msg, updated_by="ops@uniex.in")
        assert get_maintenance_state(use_cache=False)["enabled"] is True

        try:
            # 2. Regular unauthenticated or non-superadmin traffic is intercepted with 503
            res = client.get("/api/shipments")
            assert res.status_code == 503, res.text
            data = res.json()
            assert data["maintenance"] is True
            assert data["detail"] == msg
            assert res.headers.get("retry-after") == "300"

            # 3. Superadmin JWT bypasses maintenance mode
            sa_token = _jwt.encode({
                "sub": "1",
                "email": "sa@uniex.in",
                "role": "superadmin",
            }, settings.JWT_SECRET, algorithm="HS256")
            sa_res = client.get("/api/shipments", headers={"Authorization": f"Bearer {sa_token}"})
            # Should not be 503 (could be 200 or 400 depending on params, but definitely not 503)
            assert sa_res.status_code != 503

            # 4. Whitelisted paths bypass maintenance mode
            # /internal/maintenance
            secret = getattr(settings, "INTERNAL_SERVICE_SECRET", "local-dev-only-distinct-not-production-000000000000000000000000")
            int_res = client.get("/internal/maintenance", headers={"X-Internal-Secret": secret})
            assert int_res.status_code == 200

            # /api/health
            health_res = client.get("/api/health")
            assert health_res.status_code != 503

        finally:
            # 5. Restore: Disable maintenance mode
            set_maintenance_state(enabled=False, message=None, updated_by="ops@uniex.in")
            assert get_maintenance_state(use_cache=False)["enabled"] is False

        # 6. Verify normal traffic restored
        restored_res = client.get("/api/shipments")
        assert restored_res.status_code != 503
