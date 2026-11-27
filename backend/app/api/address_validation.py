from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional

from app.core.deps import get_current_user_optional
from app.models.user import User
from app.services.address_validation_service import validate_address

router = APIRouter(prefix="/address", tags=["Address Validation"])


class AddressValidationRequest(BaseModel):
    address_line1: str = ""
    address_line2: Optional[str] = None
    city: str = ""
    state: str = ""
    postal_code: str = ""
    country: str = ""


class AddressValidationOut(BaseModel):
    is_valid: bool
    source: str
    message: str
    formatted_address: str = ""
    city: str = ""
    state: str = ""
    postal_code: str = ""
    country: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_remote: bool = False
    remote_surcharge: float = 0.0
    unconfirmed_components: bool = False


@router.post("/validate", response_model=AddressValidationOut)
def validate_address_endpoint(
    req: AddressValidationRequest,
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Validate a shipment address: Google Address Validation when
    configured, a free Nominatim/OpenStreetMap lookup otherwise or on any
    Google failure. Read-only, no tenant-scoped data involved — any
    authenticated user (customer included) may call this from a booking
    form."""
    return validate_address(
        address_line1=req.address_line1,
        address_line2=req.address_line2,
        city=req.city,
        state=req.state,
        postal_code=req.postal_code,
        country=req.country,
    )
