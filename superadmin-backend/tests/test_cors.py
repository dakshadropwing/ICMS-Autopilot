from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app


client = TestClient(app)


def test_production_app_origin_preflight_supports_credentials_and_headers():
    response = client.options(
        "/api/health",
        headers={
            "Origin": "https://superadminuniex.santhoshv.xyz",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "https://superadminuniex.santhoshv.xyz"
    assert response.headers.get("access-control-allow-credentials") == "true"
    assert "GET" in response.headers.get("access-control-allow-methods", "")
    assert "authorization" in response.headers.get("access-control-allow-headers", "")


def test_production_cors_rejects_http_ip_wildcard_and_staging_origins():
    for origin in (
        "http://superadmin.santhoshv.xyz",
        "http://44.211.160.191:3002",
        "https://random.santhoshv.xyz",
        "https://staging.santhoshv.xyz",
    ):
        response = client.options(
            "/api/health",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "GET",
            },
        )
        assert "access-control-allow-origin" not in response.headers


def test_production_settings_exclude_local_and_unverified_origins():
    production = Settings.model_construct(
        ENV="production",
        ALLOWED_ORIGINS=["http://localhost:3000", "https://staging.santhoshv.xyz"],
        CORS_ORIGINS="https://random.santhoshv.xyz",
    )
    origins = production.get_allowed_origins()
    assert "https://superadmin.santhoshv.xyz" in origins
    assert "https://superadminuniex.santhoshv.xyz" in origins
    assert "https://uniexcourierandcargo.com" in origins
    assert all(origin.startswith("https://") for origin in origins)
    assert "http://localhost:3000" not in origins
    assert "https://staging.santhoshv.xyz" not in origins
    assert "https://random.santhoshv.xyz" not in origins
