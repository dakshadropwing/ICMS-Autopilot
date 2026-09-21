"""India Post pincode lookup with a shared server-side cache.

Layer 2/3 of the address-validation stack. The first time any customer enters
a given pincode we hit the free India Post community API
(``https://api.postalpincode.in/pincode/{pin}``) and persist the result in the
``pincode_cache`` table; every later lookup of that pincode — by any customer —
is served from the cache until it expires (``PINCODE_CACHE_TTL_DAYS``). At scale
this collapses thousands of repeated lookups into one external call per pincode
per TTL window.

Fail-open: any network/parse error returns ``status="unknown"`` so callers fall
back to format-only validation rather than blocking the user.
"""
from __future__ import annotations

import datetime
import re
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.pincode_cache import PincodeCache

_INDIA_POST_BASE = "https://api.postalpincode.in/pincode"
_PIN_RE = re.compile(r"^[1-9][0-9]{5}$")


def _fresh(row: PincodeCache) -> bool:
    if row.updated_at is None:
        return False
    ttl = datetime.timedelta(days=max(1, int(settings.PINCODE_CACHE_TTL_DAYS or 30)))
    return (datetime.datetime.utcnow() - row.updated_at) < ttl


def _parse_india_post(data: Any) -> Optional[Dict[str, Any]]:
    """Pure parser for the India Post response. Returns a dict with state,
    district and post_offices, or None when the pincode is not found.
    Raises nothing meaningful — callers treat exceptions as 'unknown'."""
    if not isinstance(data, list) or not data:
        return None
    first = data[0]
    if not isinstance(first, dict):
        return None
    status = str(first.get("Status", "")).lower()
    offices = first.get("PostOffice")
    if status == "success" and isinstance(offices, list) and offices:
        pos: List[Dict[str, str]] = []
        for po in offices:
            if isinstance(po, dict):
                pos.append({
                    "name": str(po.get("Name", "")).strip(),
                    "district": str(po.get("District", "")).strip(),
                    "state": str(po.get("State", "")).strip(),
                })
        first_po = pos[0] if pos else {}
        return {
            "state": first_po.get("state") or None,
            "district": first_po.get("district") or None,
            "post_offices": pos,
        }
    # "Error" / "No records found" → a definitively non-existent pincode.
    return {"state": None, "district": None, "post_offices": [], "not_found": True}


def lookup_pincode(db: Session, pincode: str) -> Dict[str, Any]:
    """Cache-first India Post lookup.

    Returns ``{status, state, district, post_offices}`` where status is one of
    ``found`` | ``not_found`` | ``unknown``.
    """
    pin = (pincode or "").strip()
    if not _PIN_RE.match(pin):
        return {"status": "unknown", "state": None, "district": None, "post_offices": []}

    row = db.get(PincodeCache, pin)
    if row is not None and _fresh(row):
        status = "found" if (row.source or "") != "not_found" else "not_found"
        return {
            "status": status,
            "state": row.state,
            "district": row.district,
            "post_offices": row.post_offices or [],
        }

    # Cache miss / stale → fetch from India Post (fail-open).
    try:
        with httpx.Client(timeout=6.0, headers={"Accept": "application/json"}) as client:
            resp = client.get(f"{_INDIA_POST_BASE}/{pin}")
            resp.raise_for_status()
            parsed = _parse_india_post(resp.json())
    except Exception:
        # Serve a stale cache row if we have one; else 'unknown'.
        if row is not None:
            status = "found" if (row.source or "") != "not_found" else "not_found"
            return {
                "status": status,
                "state": row.state,
                "district": row.district,
                "post_offices": row.post_offices or [],
            }
        return {"status": "unknown", "state": None, "district": None, "post_offices": []}

    if parsed is None:
        return {"status": "unknown", "state": None, "district": None, "post_offices": []}

    not_found = bool(parsed.get("not_found"))
    _upsert(db, pin, parsed, source="not_found" if not_found else "india_post")
    return {
        "status": "not_found" if not_found else "found",
        "state": parsed.get("state"),
        "district": parsed.get("district"),
        "post_offices": parsed.get("post_offices") or [],
    }


def _upsert(db: Session, pin: str, parsed: Dict[str, Any], source: str) -> None:
    try:
        row = db.get(PincodeCache, pin)
        if row is None:
            row = PincodeCache(pincode=pin)
            db.add(row)
        row.state = parsed.get("state")
        row.district = parsed.get("district")
        row.post_offices = parsed.get("post_offices") or []
        row.source = source
        row.updated_at = datetime.datetime.utcnow()
        db.commit()
    except Exception:
        db.rollback()
