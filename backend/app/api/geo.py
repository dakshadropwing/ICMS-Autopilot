"""Geo / address-validation endpoints.

Thin HTTP layer over the shared address-validation services. The app calls
these instead of talking to India Post / Google directly, so:
  * the India Post cache is shared across all customers, and
  * the Google Address Validation API key stays server-side only.
"""
from typing import Optional
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.services import pincode_service, google_address_validation_service as gav

router = APIRouter(prefix="/geo", tags=["geo"])


class AddressValidateRequest(BaseModel):
    address_line: str = ""
    city: str = ""
    state: str = ""
    pincode: str = ""
    country: str = ""
    region_code: Optional[str] = None  # ISO-2 (e.g. "US") — improves Google accuracy


@router.get("/pincode/{pincode}")
def get_pincode(pincode: str, db: Session = Depends(get_db)):
    """Public: resolve an Indian pincode to state/district/post-offices,
    cache-first. Returns ``{status, state, district, post_offices}`` where
    status is found | not_found | unknown."""
    return pincode_service.lookup_pincode(db, pincode)


@router.post("/validate-address")
def validate_address(
    req: AddressValidateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Authenticated: strong (Google) validation for a receiver address,
    fingerprint cache-first and fail-open. Returns
    ``{status, fingerprint, source, result}``."""
    return gav.validate_address(
        db,
        line=req.address_line,
        city=req.city,
        state=req.state,
        pincode=req.pincode,
        country=req.country,
        region_code=req.region_code,
    )
