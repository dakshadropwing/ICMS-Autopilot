import pytest
from starlette.testclient import TestClient
from app.main import app
from app.core.config import Settings, settings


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
    assert response.headers.get("access-control-allow-credentials") == "true"
    assert "authorization" in response.headers.get("access-control-allow-headers", "").lower()


def test_cors_preflight_booking_with_idempotency_key(client):
    response = client.options(
        "/api/shipments",
        headers={
            "Origin": "https://uniex.santhoshv.xyz",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,authorization,x-csrf-token,x-uniex-app,x-tenant-id,idempotency-key",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "https://uniex.santhoshv.xyz"
    assert response.headers.get("access-control-allow-credentials") == "true"
    allow_headers = response.headers.get("access-control-allow-headers", "").lower()
    assert "idempotency-key" in allow_headers


@pytest.mark.parametrize("origin", [
    "https://uniex.santhoshv.xyz",
    "https://adminuniex.santhoshv.xyz",
    "https://superadmin.santhoshv.xyz",
    "https://superadminuniex.santhoshv.xyz",
    "https://pickup.santhoshv.xyz",
    "https://pickupuniex.santhoshv.xyz",
    "https://uniexcourierandcargo.com",
])
def test_cors_preflight_all_verified_production_app_origins(client, origin):
    response = client.options(
        "/api/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin
    assert response.headers.get("access-control-allow-credentials") == "true"


@pytest.mark.parametrize("origin", [
    "http://uniex.santhoshv.xyz",
    "http://44.211.160.191:3000",
    "https://random.santhoshv.xyz",
    "https://staging.santhoshv.xyz",
    "https://attacker-domain.evil.com",
])
def test_cors_blocks_nonproduction_origins(client, origin):
    response = client.options(
        "/api/health",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in response.headers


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


def test_production_settings_exclude_development_and_unverified_origins():
    production = Settings.model_construct(
        ENV="production",
        ALLOWED_ORIGINS=["http://localhost:3000", "https://staging.santhoshv.xyz"],
        CORS_ORIGINS="https://random.santhoshv.xyz",
    )
    origins = production.get_allowed_origins()
    assert "https://uniex.santhoshv.xyz" in origins
    assert "https://admin.santhoshv.xyz" in origins
    assert "https://uniexcourierandcargo.com" in origins
    assert all(origin.startswith("https://") for origin in origins)
    assert "http://localhost:3000" not in origins
    assert "https://staging.santhoshv.xyz" not in origins
    assert "https://random.santhoshv.xyz" not in origins
