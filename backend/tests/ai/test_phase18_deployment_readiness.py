import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.core.deps import get_current_user
from app.api.ai import require_admin
from app.models.user import User


@pytest.fixture
def test_client(db_session, sample_customer):
    """Test client with mocked authentication overrides."""
    def mock_get_current_user():
        return sample_customer

    def mock_require_admin():
        admin_user = User(
            id=999,
            email="admin@uniex.in",
            role="superadmin",
            phone="+919999999999",
            full_name="Super Admin",
            is_active=True,
            is_verified=True,
        )
        return admin_user

    app.dependency_overrides[get_current_user] = mock_get_current_user
    app.dependency_overrides[require_admin] = mock_require_admin

    client = TestClient(app)
    yield client
    app.dependency_overrides.clear()


def test_app_startup_and_openapi_generation(test_client):
    """Verifies that FastAPI application loads with full OpenAPI spec containing AI routes."""
    openapi = app.openapi()
    assert openapi["info"]["title"] == "ICMS – International Courier Management System API"
    paths = openapi["paths"]

    # Verify AI routes are registered in OpenAPI schema
    assert "/api/ai/events" in paths
    assert "/api/ai/pickup/analyze" in paths
    assert "/api/ai/accounts/audit" in paths
    assert "/api/ai/vendor/audit" in paths
    assert "/api/ai/qa/exceptions" in paths
    assert "/api/ai/marketing/qualify" in paths
    assert "/api/ai/retention/evaluate" in paths
    assert "/api/ai/document/validate" in paths
    assert "/api/ai/reporting/daily-brief" in paths
    assert "/api/ai/monitoring/telemetry" in paths
    assert "/api/ai/governance/pending" in paths


def test_health_check_endpoints(test_client):
    """Test health check endpoints."""
    res_root = test_client.get("/")
    assert res_root.status_code == 200
    assert res_root.json()["status"] if "status" in res_root.json() else "ICMS" in res_root.json()["message"]

    res_health = test_client.get("/api/health")
    assert res_health.status_code == 200
    assert res_health.json()["status"] == "ok"


def test_ai_api_pickup_endpoint(test_client):
    """Test /api/ai/pickup/analyze REST endpoint."""
    payload = {
        "shipment_id": 101,
        "booking_number": "ICMS-20260829-9999",
        "customer_id": 1,
        "customer_name": "Rajesh Kumar",
        "customer_phone": "+919876543210",
        "pickup_address": "123 MG Road",
        "pickup_pincode": "560038",
        "latest_remarks": "Customer phone was switched off",
        "failure_history": [],
    }
    res = test_client.post("/api/ai/pickup/analyze", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["failure_classification"] == "customer_unreachable"
    assert data["action_required"] == "auto_reschedule"


def test_ai_api_telemetry_endpoint(test_client):
    """Test /api/ai/monitoring/telemetry REST endpoint."""
    res = test_client.get("/api/ai/monitoring/telemetry")
    assert res.status_code == 200
    data = res.json()
    assert "aggregate_stats" in data
    assert "daily_spend_inr" in data
    assert "circuit_breaker_open" in data
