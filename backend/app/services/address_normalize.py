"""Shared address normalization + fingerprinting.

Mirrors the Flutter client's `AddressNormalizer` (packages/uniex_core/lib/
address/address_normalizer.dart) EXACTLY so that a fingerprint computed on the
device equals the one computed here — that equality is what lets the
address-validation cache be reused across client and server and across
customers.

Two jobs:
  * normalize(value)            -> collapse case/space/punctuation/diacritics
  * canonical_indian_state(v)   -> fold reasonable state-name variations
  * address_fingerprint(...)    -> stable sha256 cache key for an address

Deliberately conservative: we fold only well-known exact variations, never
fuzzy-match, so an unrelated state/city is never silently accepted.
"""
from __future__ import annotations

import hashlib
import re
import unicodedata
from typing import Optional

__all__ = [
    "normalize",
    "normalize_compact",
    "canonical_indian_state",
    "address_fingerprint",
]


def normalize(value: Optional[str]) -> str:
    """Lower-case, strip diacritics, drop non-alphanumerics to spaces, collapse
    whitespace. "St. Louis" -> "st louis", " Düsseldorf " -> "dusseldorf"."""
    if not value:
        return ""
    s = unicodedata.normalize("NFKD", value)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def normalize_compact(value: Optional[str]) -> str:
    """Normalized with spaces removed — for state comparison where
    "tamil nadu" and "tamilnadu" must be equal."""
    return normalize(value).replace(" ", "")


# Canonical Indian state/UT variations → canonical compact key. Keys and values
# are compared with normalize_compact(). Only exact, well-known aliases; no
# fuzzy matching. Mirror this table in the Dart AddressNormalizer.
_INDIA_STATE_ALIASES = {
    "tamilnadu": "tamilnadu",
    "orissa": "odisha",
    "odisha": "odisha",
    "pondicherry": "puducherry",
    "puducherry": "puducherry",
    "uttaranchal": "uttarakhand",
    "uttarakhand": "uttarakhand",
    "nctofdelhi": "delhi",
    "nationalcapitalterritoryofdelhi": "delhi",
    "newdelhi": "delhi",
    "delhi": "delhi",
    "jammukashmir": "jammuandkashmir",
    "jammuandkashmir": "jammuandkashmir",
    "jkashmir": "jammuandkashmir",
    "andamannicobar": "andamanandnicobarislands",
    "andamanandnicobar": "andamanandnicobarislands",
    "andamanandnicobarislands": "andamanandnicobarislands",
    "dadranagarhaveli": "dadraandnagarhavelianddamananddiu",
    "dadraandnagarhaveli": "dadraandnagarhavelianddamananddiu",
    "damananddiu": "dadraandnagarhavelianddamananddiu",
}


def canonical_indian_state(value: Optional[str]) -> str:
    """Fold an Indian state/UT name to a canonical compact key for comparison.
    Unknown values pass through as their compact normalized form (so a genuine
    but un-aliased state still compares equal to itself)."""
    key = normalize_compact(value)
    return _INDIA_STATE_ALIASES.get(key, key)


def address_fingerprint(
    line: Optional[str],
    city: Optional[str],
    state: Optional[str],
    pincode: Optional[str],
    country: Optional[str],
) -> str:
    """Stable cache key for an address. NOT proof of correctness — only an
    identity for reusing a prior validation result."""
    parts = "|".join([
        normalize_compact(line),
        normalize_compact(city),
        normalize_compact(state),
        normalize_compact(pincode),
        normalize_compact(country),
    ])
    return hashlib.sha256(parts.encode("utf-8")).hexdigest()
