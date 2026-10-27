import pytest
from starlette.testclient import TestClient
from app.main import app
from app.core.config import settings


@pytest.fixture
def client():
    return TestClient(app)


def test_cors_preflight_localhost(client):
    response = client.options(
        "/api/admin/addresses",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "GET" in response.headers.get("access-control-allow-methods", "")


def test_cors_preflight_127_0_0_1(client):
    response = client.options(
        "/api/admin/addresses",
        headers={
            "Origin": "http://127.0.0.1:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://127.0.0.1:3000"


def test_cors_preflight_production_origin(client):
    response = client.options(
        "/api/admin/addresses",
        headers={
            "Origin": "https://admin.santhoshv.xyz",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "https://admin.santhoshv.xyz"


def test_cors_untrusted_origin_blocked(client):
    response = client.options(
        "/api/admin/addresses",
        headers={
            "Origin": "https://attacker-domain.evil.com",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    # Untrusted origins must NOT receive Access-Control-Allow-Origin
    assert "access-control-allow-origin" not in response.headers


def test_cors_authenticated_get_request(client):
    response = client.get(
        "/api/health",
        headers={
            "Origin": "http://localhost:3000",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_settings_allowed_origins_parsing():
    origins = settings.get_allowed_origins()
    assert "http://localhost:3000" in origins
    assert "http://127.0.0.1:3000" in origins
    assert "https://admin.santhoshv.xyz" in origins
    assert "*" not in origins
