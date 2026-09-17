"""Tests for the serviceable-country catalogue exposed to the customer app.

The customer app's destination picker is generated from this same catalogue
(see customer_app/.../supported_countries.dart), so these lock the count and
the friendly-name normalisation to prevent silent drift.
"""
from app.core.carrier_data import get_supported_countries, get_dhl_zone

EXPECTED_COUNT = 233


def test_catalogue_shape():
    countries = get_supported_countries()
    assert len(countries) == EXPECTED_COUNT
    # Every entry has a name, an ISO alpha-2 code, and a valid DHL zone.
    for c in countries:
        assert c["name"], c
        assert isinstance(c["code"], str) and len(c["code"]) == 2, c
        assert 1 <= int(c["zone"]) <= 14, c
    # Sorted by name and de-duplicated by code.
    names = [c["name"] for c in countries]
    assert names == sorted(names)
    codes = [c["code"] for c in countries]
    assert len(codes) == len(set(codes))


def test_friendly_names_still_resolve():
    """Overridden display names must resolve back to their original zone so a
    quote echoing the name as destination_country prices identically."""
    by_code = {c["code"]: c for c in get_supported_countries()}
    for code, expected_name, expected_zone in [
        ("US", "United States", 12),
        ("RU", "Russia", 11),
        ("MD", "Moldova", 11),
        ("HK", "Hong Kong", 2),
        ("MO", "Macau", 5),
    ]:
        assert by_code[code]["name"] == expected_name
        assert get_dhl_zone(expected_name) == expected_zone


def test_endpoint_returns_full_catalogue(client):
    r = client.get("/api/pricing/countries")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["count"] == EXPECTED_COUNT
    assert len(body["countries"]) == EXPECTED_COUNT
    names = {c["name"] for c in body["countries"]}
    # A spread of destinations outside the app's former 9-lane list.
    for name in ("Japan", "Brazil", "Nigeria", "Fiji", "United States"):
        assert name in names
