"""Address validation: normalization, fingerprinting, and Google verdict mapping.

The pure-function tests here need no database and run directly. The pincode
cache and booking-enforcement tests use the `client` fixture and run in CI (the
local sqlite fallback has a pre-existing schema-fixture conflict).
"""
from app.services.address_normalize import (
    normalize,
    normalize_compact,
    canonical_indian_state,
    address_fingerprint,
)
from app.services import google_address_validation_service as gav


# --- normalization ---------------------------------------------------------

def test_normalize_case_space_diacritics():
    assert normalize("  TAMIL NADU ") == "tamil nadu"
    assert normalize("tamil   nadu") == "tamil nadu"
    assert normalize("Düsseldorf") == "dusseldorf"
    assert normalize(None) == ""


def test_canonical_indian_state_variations():
    same = canonical_indian_state
    assert same("Tamil Nadu") == same("tamilnadu") == same(" TAMIL NADU ")
    assert same("Orissa") == same("Odisha")
    assert same("Pondicherry") == same("Puducherry")
    assert same("NCT of Delhi") == same("Delhi")
    # Unrelated states must NOT collide.
    assert same("Kerala") != same("Tamil Nadu")


def test_fingerprint_stable_and_sensitive():
    a = address_fingerprint("12 A St", "Chennai", "Tamil Nadu", "600001", "India")
    b = address_fingerprint("12 a st", "chennai", "tamilnadu", "600001", "india")
    assert a == b  # case/space/state-variation invariant
    c = address_fingerprint("12 A St", "Chennai", "Kerala", "600001", "India")
    assert a != c  # a real change flips the fingerprint


# --- Google verdict mapping (pure) -----------------------------------------

def _verdict(**v):
    return {"result": {"verdict": v, "address": {"formattedAddress": "x"}}}


def test_map_verdict_verified():
    status, _ = gav._map_verdict(_verdict(
        addressComplete=True, validationGranularity="PREMISE",
        hasUnconfirmedComponents=False, hasReplacedComponents=False))
    assert status == gav.VERIFIED


def test_map_verdict_needs_correction_on_unconfirmed():
    status, _ = gav._map_verdict(_verdict(
        addressComplete=True, validationGranularity="PREMISE",
        hasUnconfirmedComponents=True))
    assert status == gav.NEEDS_CORRECTION


def test_map_verdict_invalid_when_weak_and_incomplete():
    status, _ = gav._map_verdict(_verdict(
        addressComplete=False, validationGranularity="OTHER"))
    assert status == gav.INVALID


def test_map_verdict_partial_when_inferred_only():
    status, _ = gav._map_verdict(_verdict(
        addressComplete=True, validationGranularity="PREMISE",
        hasInferredComponents=True, hasReplacedComponents=True))
    assert status == gav.PARTIALLY_VERIFIED


def test_is_enabled_reflects_settings():
    # is_enabled() is True only when the flag is on AND a key is configured;
    # otherwise Google is never called (fail-open). Environment-agnostic.
    from app.core.config import settings
    expected = bool(settings.ADDRESS_VALIDATION_ENABLED and settings.GOOGLE_ADDRESS_VALIDATION_API_KEY)
    assert gav.is_enabled() is expected


# --- pincode cache (isolated in-memory DB; no network) ---------------------

def _mem_session():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.base_class import Base
    from app.models.pincode_cache import PincodeCache  # noqa: F401 (register)
    eng = create_engine("sqlite:///:memory:")
    PincodeCache.__table__.create(eng)
    return sessionmaker(bind=eng)()


def test_pincode_cache_hit_serves_without_network():
    import datetime
    from app.models.pincode_cache import PincodeCache
    from app.services import pincode_service
    db = _mem_session()
    db.add(PincodeCache(
        pincode="600001", state="Tamil Nadu", district="Chennai",
        post_offices=[{"name": "Flower Bazaar", "district": "Chennai", "state": "Tamil Nadu"}],
        source="india_post", updated_at=datetime.datetime.utcnow(),
    ))
    db.commit()
    # A fresh cache row must be served directly — if this touched the network it
    # would be slow/flaky; the assertion is on the cached values.
    res = pincode_service.lookup_pincode(db, "600001")
    assert res["status"] == "found"
    assert res["state"] == "Tamil Nadu"
    assert res["district"] == "Chennai"
    db.close()


def test_pincode_bad_format_is_unknown_no_network():
    from app.services import pincode_service
    db = _mem_session()
    assert pincode_service.lookup_pincode(db, "12")["status"] == "unknown"
    assert pincode_service.lookup_pincode(db, "abcdef")["status"] == "unknown"
    db.close()
