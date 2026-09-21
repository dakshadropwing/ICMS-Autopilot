import pytest
from app.core.config import settings
from app.services import address_validation_service as avs


class _FakeResponse:
    def __init__(self, status_code=200, payload=None, text=""):
        self.status_code = status_code
        self._payload = payload or {}
        self.text = text

    def json(self):
        return self._payload


class _FakeClient:
    """Stands in for httpx.Client(...) as a context manager, routing
    .post/.get to whatever the test configured."""

    def __init__(self, *, post_result=None, get_result=None, raise_on="none"):
        self.post_result = post_result
        self.get_result = get_result
        self.raise_on = raise_on

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def post(self, *args, **kwargs):
        if self.raise_on == "post":
            raise RuntimeError("simulated network failure")
        return self.post_result

    def get(self, *args, **kwargs):
        if self.raise_on == "get":
            raise RuntimeError("simulated network failure")
        return self.get_result


def _patch_client(monkeypatch, **kwargs):
    monkeypatch.setattr(avs.httpx, "Client", lambda *a, **k: _FakeClient(**kwargs))


def test_offline_format_check_rejects_before_any_network_call(monkeypatch):
    def _boom(*a, **k):
        raise AssertionError("should never reach the network for a malformed postal code")

    monkeypatch.setattr(avs.httpx, "Client", _boom)

    result = avs.validate_address(
        address_line1="1 Fake St", city="London", state="", postal_code="NOTAPOSTCODE", country="United Kingdom",
    )
    assert result["is_valid"] is False
    assert result["source"] == "offline"


def test_google_disabled_goes_straight_to_free_fallback(monkeypatch):
    monkeypatch.setattr(settings, "ADDRESS_VALIDATION_ENABLED", False)
    _patch_client(
        monkeypatch,
        get_result=_FakeResponse(200, [{
            "display_name": "10 Downing St, London, UK",
            "lat": "51.5033635", "lon": "-0.1276248",
            "address": {"city": "London", "state": "England", "postcode": "SW1A 1AA"},
        }]),
    )

    result = avs.validate_address(
        address_line1="10 Downing St", city="London", state="", postal_code="SW1A 1AA", country="United Kingdom",
    )
    assert result["source"] == "nominatim"
    assert result["is_valid"] is True
    assert result["city"] == "London"


def test_google_success_is_used_when_enabled_and_configured(monkeypatch):
    monkeypatch.setattr(settings, "ADDRESS_VALIDATION_ENABLED", True)
    monkeypatch.setattr(settings, "GOOGLE_ADDRESS_VALIDATION_API_KEY", "test-key")
    _patch_client(
        monkeypatch,
        post_result=_FakeResponse(200, {
            "result": {
                "verdict": {"addressComplete": True, "hasUnconfirmedComponents": False},
                "address": {
                    "formattedAddress": "10 Downing St, London SW1A 1AA, UK",
                    "addressComponents": [
                        {"componentType": "locality", "componentName": {"text": "London"}},
                        {"componentType": "administrative_area_level_1", "componentName": {"text": "England"}},
                        {"componentType": "postal_code", "componentName": {"text": "SW1A 1AA"}},
                    ],
                },
                "geocode": {"location": {"latitude": 51.5, "longitude": -0.12}},
            }
        }),
    )

    result = avs.validate_address(
        address_line1="10 Downing St", city="London", state="", postal_code="SW1A 1AA", country="United Kingdom",
    )
    assert result["source"] == "google"
    assert result["is_valid"] is True
    assert result["city"] == "London"


def test_google_failure_falls_back_to_free_backup(monkeypatch):
    monkeypatch.setattr(settings, "ADDRESS_VALIDATION_ENABLED", True)
    monkeypatch.setattr(settings, "GOOGLE_ADDRESS_VALIDATION_API_KEY", "test-key")

    # Google raises (simulated outage) -- the free backup must still answer.
    calls = {"n": 0}

    class _SwitchingClient:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, *a, **k):
            raise RuntimeError("google is down")

        def get(self, *a, **k):
            return _FakeResponse(200, [{
                "display_name": "10 Downing St, London, UK",
                "lat": "51.5", "lon": "-0.12",
                "address": {"city": "London", "state": "England", "postcode": "SW1A 1AA"},
            }])

    monkeypatch.setattr(avs.httpx, "Client", lambda *a, **k: _SwitchingClient())

    result = avs.validate_address(
        address_line1="10 Downing St", city="London", state="", postal_code="SW1A 1AA", country="United Kingdom",
    )
    assert result["source"] == "nominatim"
    assert result["is_valid"] is True


def test_free_backup_reports_not_found_honestly(monkeypatch):
    monkeypatch.setattr(settings, "ADDRESS_VALIDATION_ENABLED", False)
    _patch_client(monkeypatch, get_result=_FakeResponse(200, []))

    result = avs.validate_address(
        address_line1="Nowhere Ave", city="Nowhereville", state="", postal_code="600001", country="India",
    )
    assert result["is_valid"] is False
    assert result["source"] == "nominatim"


def test_validate_endpoint_requires_auth(client):
    resp = client.post("/api/address/validate", json={
        "address_line1": "1 Test St", "city": "Chennai", "postal_code": "600001", "country": "India",
    })
    assert resp.status_code in (401, 403)


def test_validate_endpoint_works_for_any_authenticated_role(client, make_user, monkeypatch):
    monkeypatch.setattr(settings, "ADDRESS_VALIDATION_ENABLED", False)
    _patch_client(
        monkeypatch,
        get_result=_FakeResponse(200, [{
            "display_name": "Anna Salai, Chennai, India",
            "lat": "13.06", "lon": "80.25",
            "address": {"city": "Chennai", "state": "Tamil Nadu", "postcode": "600032"},
        }]),
    )
    customer = make_user(role="customer")
    resp = client.post(
        "/api/address/validate",
        json={"address_line1": "Anna Salai", "city": "Chennai", "postal_code": "600032", "country": "India"},
        headers=customer["headers"],
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["is_valid"] is True
    assert body["source"] == "nominatim"
