from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.address import Address
from app.schemas.user import AddressCreate, AddressUpdate, AddressOut, UserOut

router = APIRouter(prefix="/users", tags=["users"])


def _fingerprint_of(addr: Address) -> str:
    """Normalized fingerprint of a saved address (see address_normalize)."""
    from app.services.address_normalize import address_fingerprint
    return address_fingerprint(
        addr.address_line1, addr.city, addr.state, addr.pincode, addr.country
    )


class ProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    tracking_alerts: Optional[bool] = None


@router.get("/me", response_model=UserOut)
def get_profile(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserOut)
def update_profile(
    body: ProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Allow any authenticated user to update their own name, phone, and notification preferences."""
    if body.full_name is not None:
        current_user.full_name = body.full_name
    if body.phone is not None:
        # Normalise and enforce uniqueness: phone-OTP login resolves the account
        # by phone, so two accounts must never share one, and the value must be
        # stored in the same normalised form the login path looks up.
        from app.services.otp_service import _normalize_phone
        new_phone = _normalize_phone(body.phone) if body.phone.strip() else None
        if new_phone:
            clash = db.query(User).filter(User.phone == new_phone, User.id != current_user.id).first()
            if clash:
                raise HTTPException(status_code=409, detail="That phone number is already registered to another account.")
        current_user.phone = new_phone
    if body.tracking_alerts is not None:
        current_user.tracking_alerts = body.tracking_alerts
    db.commit()
    db.refresh(current_user)
    return current_user


@router.get("/addresses", response_model=List[AddressOut])
def list_addresses(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return db.query(Address).filter(Address.user_id == current_user.id).all()


@router.post("/addresses", response_model=AddressOut, status_code=201)
def save_address(
    req: AddressCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if req.is_default:
        db.query(Address).filter(Address.user_id == current_user.id).update({"is_default": False})
    address = Address(user_id=current_user.id, **req.model_dump())
    # Stamp a fingerprint so a later booking can reuse a prior Google validation
    # of this exact address without another paid call. New addresses start
    # UNVERIFIED; verification is attached when the address is validated.
    address.address_fingerprint = _fingerprint_of(address)
    if not address.verification_status:
        address.verification_status = "UNVERIFIED"
    db.add(address)
    db.commit()
    db.refresh(address)
    return address


@router.patch("/addresses/{address_id}", response_model=AddressOut)
def update_address(
    address_id: int,
    req: AddressUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an existing saved address."""
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == current_user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found")

    update_data = req.model_dump(exclude_unset=True)
    if update_data.get("is_default"):
        db.query(Address).filter(Address.user_id == current_user.id).update({"is_default": False})

    for field, val in update_data.items():
        setattr(addr, field, val)

    # If any address-identity field changed, the fingerprint changes and any
    # prior verification is stale → reset to UNVERIFIED (spec §17).
    new_fp = _fingerprint_of(addr)
    if new_fp != (addr.address_fingerprint or ""):
        addr.address_fingerprint = new_fp
        addr.verification_status = "UNVERIFIED"
        addr.validated_at = None

    db.commit()
    db.refresh(addr)
    return addr


@router.delete("/addresses/{address_id}", status_code=204)
def delete_address(
    address_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    addr = db.query(Address).filter(Address.id == address_id, Address.user_id == current_user.id).first()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found")
    db.delete(addr)
    db.commit()
    return None
