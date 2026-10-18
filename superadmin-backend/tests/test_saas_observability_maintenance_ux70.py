"""Automated verification suite for UX-70:
[SAAS-07] Platform Observability, Resilience, Scheduled Maintenance & Unified Live Support.

Verifies:
1. Scenario 1: Infrastructure & System Health Observability:
   - /api/superadmin/system-health endpoint access via Super Admin Bearer JWT and X-System-Health-Key.
   - Unauthorized access rejection (401).
   - Component status reporting (database, api_server, monolith_service, integrations, memory_usage).
2. Scenario 2 (Gherkin): Scheduled Maintenance Mode:
   - Super admin toggles maintenance mode with custom banner message (/api/superadmin/maintenance/toggle).
   - Audit trail captures maintenance_mode_toggled mutation.
   - Read of maintenance state (/api/superadmin/maintenance).
3. Scenario 3: Platform Live Support Operations:
   - Ticket conversation creation (/api/superadmin/support/conversations).
   - Agent inbox retrieval (/api/superadmin/support/inbox).
   - Message exchange and automatic agent assignment (/api/superadmin/support/conversations/{id}/messages).
   - Status transitions (open -> pending -> resolved/closed).
4. Scenario 4: Platform Log Container Discovery:
   - Container inventory (/api/superadmin/logs/containers).
"""
import datetime
import json
import uuid
from unittest.mock import patch, MagicMock

import pytest
from conftest import sa_headers, _mint_token


class TestSystemHealthAndObservability:
    """Microservice & Platform Infrastructure Health Checks."""

    def test_system_health_authenticated_and_api_key(self, client):
        from app.core.config import settings

        # 1. Access with Super Admin Bearer token
        headers = sa_headers()
        with patch("app.services.monolith_client.check_monolith_health", return_value={"status": "Online", "reachable": True}):
            res = client.get("/api/superadmin/system-health", headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["overall_status"] in ("Healthy", "Degraded", "Down")
        assert data["database"]["status"] == "Connected"
        assert data["api_server"]["status"] == "Online"
        assert "memory_usage_mb" in data

        # 2. Access with X-System-Health-Key header
        with patch("app.services.monolith_client.check_monolith_health", return_value={"status": "Online", "reachable": True}):
            res_key = client.get("/api/superadmin/system-health", headers={"x-system-health-key": settings.JWT_SECRET})
        assert res_key.status_code == 200

        # 3. Unauthenticated access rejected with 401
        res_unauth = client.get("/api/superadmin/system-health")
        assert res_unauth.status_code == 401


class TestScheduledMaintenanceControl:
    """Acceptance Scenario 1 (Gherkin): Scheduled Maintenance Mode."""

    def test_maintenance_mode_toggle_and_audit(self, client, db):
        from app.models.audit_log import AuditLog

        headers = sa_headers(email="ops-lead@uniex.in")

        # 1. Enable maintenance mode with custom message
        toggle_payload = {
            "enabled": True,
            "message": "Scheduled core database upgrades from 02:00 to 04:00 UTC.",
        }
        with patch("app.services.monolith_client.set_maintenance_mode", return_value={"enabled": True, "message": toggle_payload["message"]}):
            res = client.post("/api/superadmin/maintenance/toggle", json=toggle_payload, headers=headers)
        assert res.status_code == 200, res.text
        assert res.json()["enabled"] is True

        # Verify audit log
        audit = db.query(AuditLog).filter(
            AuditLog.action == "maintenance_mode_toggled",
            AuditLog.actor_email == "ops-lead@uniex.in",
        ).first()
        assert audit is not None
        assert "02:00 to 04:00 UTC" in audit.new_value

        # 2. Query maintenance mode
        with patch("app.services.monolith_client.get_maintenance_mode", return_value={"enabled": True, "message": toggle_payload["message"]}):
            get_res = client.get("/api/superadmin/maintenance", headers=headers)
        assert get_res.status_code == 200
        assert get_res.json()["enabled"] is True

        # 3. Disable maintenance mode
        with patch("app.services.monolith_client.set_maintenance_mode", return_value={"enabled": False, "message": None}):
            off_res = client.post("/api/superadmin/maintenance/toggle", json={"enabled": False}, headers=headers)
        assert off_res.status_code == 200
        assert off_res.json()["enabled"] is False


class TestUnifiedLiveSupportDesk:
    """Cross-Tenant Live Support Desk & Real-Time Messaging."""

    def test_live_support_ticket_lifecycle(self, client, db):
        from app.models.live_support import SupportConversation, SupportMessage

        agent_headers = sa_headers(sub="1", email="support-agent@uniex.in")
        user_token = _mint_token(sub="99", role="customer", email="tenant-admin@acme.com")
        user_headers = {"Authorization": f"Bearer {user_token}"}

        # 1. Customer / Tenant Admin opens support conversation
        create_payload = {
            "subject": "Urgent: AWB Label Generation Failing",
            "message": "We are getting carrier timeout errors on Bluedart dispatch.",
            "priority": "urgent",
            "tenant_id": 5,
        }
        create_res = client.post("/api/superadmin/support/conversations", json=create_payload, headers=user_headers)
        assert create_res.status_code == 201, create_res.text
        conv_data = create_res.json()
        conv_id = conv_data["id"]
        assert conv_data["subject"] == create_payload["subject"]
        assert conv_data["priority"] == "urgent"
        assert conv_data["status"] == "open"
        assert len(conv_data["messages"]) == 1

        # 2. Platform Agent views inbox
        inbox_res = client.get("/api/superadmin/support/inbox", headers=agent_headers)
        assert inbox_res.status_code == 200
        inbox = inbox_res.json()
        assert any(c["id"] == conv_id for c in inbox)

        # 3. Platform Agent retrieves conversation detail (marks messages as read)
        detail_res = client.get(f"/api/superadmin/support/conversations/{conv_id}", headers=agent_headers)
        assert detail_res.status_code == 200
        assert detail_res.json()["id"] == conv_id

        # 4. Platform Agent posts a reply
        reply_payload = {
            "body": "Our carrier engineering team has mitigated the upstream timeout. Please retry.",
        }
        reply_res = client.post(f"/api/superadmin/support/conversations/{conv_id}/messages", json=reply_payload, headers=agent_headers)
        assert reply_res.status_code == 201
        reply_data = reply_res.json()
        assert reply_data["is_staff"] is True
        assert reply_data["sender_email"] == "support-agent@uniex.in"

        # Check that agent was auto-assigned
        conv_row = db.query(SupportConversation).filter(SupportConversation.id == conv_id).first()
        assert conv_row.assigned_agent_id == 1
        assert conv_row.assigned_agent_email == "support-agent@uniex.in"

        # 5. Transition ticket to resolved
        status_res = client.post(
            f"/api/superadmin/support/conversations/{conv_id}/status",
            json={"status": "resolved"},
            headers=agent_headers,
        )
        assert status_res.status_code == 200
        assert status_res.json()["status"] == "resolved"

        db.refresh(conv_row)
        assert conv_row.status == "resolved"
        assert conv_row.closed_at is not None


class TestPlatformLogMonitoring:
    """Platform Container Log Discovery."""

    def test_log_containers_inventory(self, client):
        headers = sa_headers()
        with patch("app.services.log_service.list_loggable_containers", return_value=[
            {"id": "c1", "name": "icms-backend-1", "image": "uniex/backend:latest", "status": "running"},
            {"id": "c2", "name": "icms-superadmin-api-1", "image": "uniex/superadmin:latest", "status": "running"},
        ]):
            res = client.get("/api/superadmin/logs/containers", headers=headers)
        assert res.status_code == 200
        containers = res.json()
        assert len(containers) == 2
        assert any(c["name"] == "icms-backend-1" for c in containers)
