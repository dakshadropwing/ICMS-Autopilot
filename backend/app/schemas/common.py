from pydantic import BaseModel
from typing import Optional

# UniEx is an India-outbound international courier only — pickup is always
# India, destination must always be abroad. Nothing previously enforced this
# server-side; the frontend dropdowns just happened to omit India from their
# hardcoded lists, which a CMS-managed country list or a free-text field
# (like /pricing's destination input) doesn't protect against at all.
_DOMESTIC_DESTINATION_ALIASES = {
    "india", "in", "bharat", "hindustan", "republic of india",
}


def reject_domestic_destination(country: Optional[str]) -> Optional[str]:
    """Raise ValueError if *country* resolves to India (any common alias).

    Call from a Pydantic field_validator on any "destination_country" /
    "receiver_country" field. Returns the value unchanged so it can be used
    directly as a validator body.
    """
    if country and country.strip().lower() in _DOMESTIC_DESTINATION_ALIASES:
        raise ValueError(
            "UniEx ships internationally only — the destination must be outside India."
        )
    return country


class MessageResponse(BaseModel):
    message: str


class PaginatedResponse(BaseModel):
    total: int
    page: int
    size: int
    items: list
