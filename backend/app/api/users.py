from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.address import Address
from app.schemas.user import AddressCreate, AddressUpdate, AddressOut, UserOut

router = APIRouter(prefix="/users", tags=["users"])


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


from app.services.address_validation_service import validate_address
from app.services.postal_verification_service import verify_postal_code


@router.post("/addresses", response_model=AddressOut, status_code=201)
def save_address(
    req: AddressCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    addr_type = (req.address_type or "sender").lower()
    country = "India" if addr_type == "sender" else (req.country or "India")
    pincode = (req.pincode or "").strip()

    if addr_type == "sender":
        if not pincode or len(pincode) != 6 or not pincode.isdigit():
            raise HTTPException(status_code=422, detail="Sender address requires a valid 6-digit Indian PIN code.")
    elif pincode:
        postal_res = verify_postal_code(country, pincode)
        if not postal_res.get("is_valid", False):
            raise HTTPException(status_code=422, detail=postal_res.get("message", "Invalid destination Postal/ZIP code."))

    val_res = validate_address(
        address_line1=req.address_line1 or "",
        city=req.city or "",
        state=req.state or "",
        postal_code=pincode,
        country=country,
    )
    if not val_res.get("is_valid", False):
        raise HTTPException(status_code=422, detail=val_res.get("message", "Could not verify address details."))

    req_data = req.model_dump()
    if req_data.get("latitude") is None and val_res.get("latitude") is not None:
        req_data["latitude"] = val_res.get("latitude")
    if req_data.get("longitude") is None and val_res.get("longitude") is not None:
        req_data["longitude"] = val_res.get("longitude")

    if req.is_default:
        db.query(Address).filter(Address.user_id == current_user.id).update({"is_default": False})
    address = Address(user_id=current_user.id, **req_data)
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
    addr_type = (update_data.get("address_type") or addr.address_type or "sender").lower()
    country = "India" if addr_type == "sender" else (update_data.get("country") or addr.country or "India")
    pincode = (update_data.get("pincode") or addr.pincode or "").strip()

    if addr_type == "sender" and pincode:
        if len(pincode) != 6 or not pincode.isdigit():
            raise HTTPException(status_code=422, detail="Sender address requires a valid 6-digit Indian PIN code.")

    val_res = validate_address(
        address_line1=update_data.get("address_line1") or addr.address_line1 or "",
        city=update_data.get("city") or addr.city or "",
        state=update_data.get("state") or addr.state or "",
        postal_code=pincode,
        country=country,
    )
    if val_res.get("latitude") is not None and "latitude" not in update_data:
        update_data["latitude"] = val_res.get("latitude")
    if val_res.get("longitude") is not None and "longitude" not in update_data:
        update_data["longitude"] = val_res.get("longitude")

    if update_data.get("is_default"):
        db.query(Address).filter(Address.user_id == current_user.id).update({"is_default": False})

    for field, val in update_data.items():
        setattr(addr, field, val)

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
