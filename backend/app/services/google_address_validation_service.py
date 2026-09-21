"""Google Address Validation — server-side, fingerprint-cached, fail-open.

Layer 4 of the address-validation stack, used for the (always international)
receiver address as the stronger final check. Cost controls:

  * Feature-flagged: only ever calls Google when ``ADDRESS_VALIDATION_ENABLED``
    is True AND ``GOOGLE_ADDRESS_VALIDATION_API_KEY`` is set. Otherwise returns
    ``UNAVAILABLE`` immediately (fail-open) and no call is made.
  * Cache-first: the exact address (by normalized fingerprint) is validated at
    most once — later bookings / saved-address reuse hit ``address_validation_cache``.
  * The API key lives ONLY on the server (settings/.env), never in the app.

We inspect the verdict (addressComplete, unconfirmed/inferred/replaced
components, validation granularity) rather than trusting HTTP 200, and map it
to an internal status.
"""
from __future__ import annotations

import datetime
from typing import Any, Dict, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.address_validation_cache import AddressValidationCache
from app.services.address_normalize import address_fingerprint

_ENDPOINT = "https://addressvalidation.googleapis.com/v1:validateAddress"

# Internal statuses (also used by the client).
VERIFIED = "VERIFIED"
PARTIALLY_VERIFIED = "PARTIALLY_VERIFIED"
NEEDS_CORRECTION = "NEEDS_CORRECTION"
INVALID = "INVALID"
UNAVAILABLE = "UNAVAILABLE"


def is_enabled() -> bool:
    return bool(settings.ADDRESS_VALIDATION_ENABLED and settings.GOOGLE_ADDRESS_VALIDATION_API_KEY)


def compute_fingerprint(line: str, city: str, state: str, pincode: str, country: str) -> str:
    return address_fingerprint(line, city, state, pincode, country)


def validate_address(
    db: Session,
    *,
    line: str,
    city: str,
    state: str,
    pincode: str,
    country: str,
    region_code: Optional[str] = None,
) -> Dict[str, Any]:
    """Validate an address, cache-first. Returns
    ``{status, fingerprint, source, result}``. Never raises."""
    fp = compute_fingerprint(line, city, state, pincode, country)

    cached = db.get(AddressValidationCache, fp)
    if cached is not None:
        return {"status": cached.status, "fingerprint": fp, "source": "cache", "result": cached.result or {}}

    if not is_enabled():
        # Do not call Google; do not cache a non-verdict.
        return {"status": UNAVAILABLE, "fingerprint": fp, "source": "disabled", "result": {}}

    try:
        payload = {
            "address": {
                "regionCode": (region_code or "").upper() or None,
                "postalCode": pincode or None,
                "administrativeArea": state or None,
                "locality": city or None,
                "addressLines": [line] if line else [],
            }
        }
        # Drop null fields Google would reject.
        payload["address"] = {k: v for k, v in payload["address"].items() if v not in (None, [], "")}
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(
                _ENDPOINT,
                params={"key": settings.GOOGLE_ADDRESS_VALIDATION_API_KEY},
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
    except Exception:
        # Network/timeout/quota → fail open; do NOT cache (retry later).
        return {"status": UNAVAILABLE, "fingerprint": fp, "source": "error", "result": {}}

    status, trimmed = _map_verdict(data)
    _cache(db, fp, status, trimmed)
    return {"status": status, "fingerprint": fp, "source": "google", "result": trimmed}


def _map_verdict(data: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
    """Map a Google Address Validation response to an internal status.

    Signals used (docs: v1:validateAddress → result.verdict / result.address):
      * verdict.addressComplete
      * verdict.hasUnconfirmedComponents / hasInferredComponents / hasReplacedComponents
      * verdict.validationGranularity (PREMISE/SUB_PREMISE = strong;
        ROUTE/BLOCK = partial; OTHER/GRANULARITY_UNSPECIFIED = weak)
    """
    result = (data or {}).get("result", {}) or {}
    verdict = result.get("verdict", {}) or {}
    address = result.get("address", {}) or {}

    complete = bool(verdict.get("addressComplete"))
    has_unconfirmed = bool(verdict.get("hasUnconfirmedComponents"))
    has_inferred = bool(verdict.get("hasInferredComponents"))
    has_replaced = bool(verdict.get("hasReplacedComponents"))
    granularity = str(verdict.get("validationGranularity", "")).upper()
    input_granularity = str(verdict.get("inputGranularity", "")).upper()

    trimmed = {
        "formatted": address.get("formattedAddress"),
        "granularity": granularity,
        "inputGranularity": input_granularity,
        "addressComplete": complete,
        "hasUnconfirmedComponents": has_unconfirmed,
        "hasInferredComponents": has_inferred,
        "hasReplacedComponents": has_replaced,
        "missingComponentTypes": address.get("missingComponentTypes", []),
        "unconfirmedComponentTypes": address.get("unconfirmedComponentTypes", []),
    }

    weak = granularity in ("", "OTHER", "GRANULARITY_UNSPECIFIED")

    # Unresolvable / nonsense address.
    if weak and not complete:
        return INVALID, trimmed
    # Complete, nothing unconfirmed/replaced → strongest.
    if complete and not has_unconfirmed and not has_replaced:
        return VERIFIED, trimmed
    # Missing or unconfirmed pieces that the user should look at.
    if has_unconfirmed or trimmed["missingComponentTypes"]:
        return NEEDS_CORRECTION, trimmed
    # Otherwise Google inferred/normalized minor bits but it's usable.
    return PARTIALLY_VERIFIED, trimmed


def _cache(db: Session, fingerprint: str, status: str, result: Dict[str, Any]) -> None:
    # Never cache a fail-open non-verdict.
    if status == UNAVAILABLE:
        return
    try:
        row = db.get(AddressValidationCache, fingerprint)
        if row is None:
            row = AddressValidationCache(fingerprint=fingerprint)
            db.add(row)
        row.status = status
        row.result = result
        row.source = "google_address_validation"
        row.validated_at = datetime.datetime.utcnow()
        db.commit()
    except Exception:
        db.rollback()
