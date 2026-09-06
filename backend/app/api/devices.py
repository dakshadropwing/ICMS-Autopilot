"""
Device Token Registration Router for Push Notifications (BE11).
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.user import User
from app.models.device import DeviceToken

router = APIRouter(prefix="/devices", tags=["devices"])


class DeviceRegisterRequest(BaseModel):
    device_token: str
    platform: Optional[str] = "android"  # android, ios, web


@router.post("/register")
def register_device_token(
    req: DeviceRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Register or refresh FCM/APNs push notification token."""
    existing = db.query(DeviceToken).filter(DeviceToken.device_token == req.device_token).first()
    if existing:
        existing.user_id = current_user.id
        existing.platform = req.platform or existing.platform
        existing.is_active = True
        db.commit()
        return {"message": "Device token updated", "token_id": existing.id}

    dev_token = DeviceToken(
        user_id=current_user.id,
        device_token=req.device_token,
        platform=req.platform or "android",
        is_active=True,
    )
    db.add(dev_token)
    db.commit()
    db.refresh(dev_token)
    return {"message": "Device token registered successfully", "token_id": dev_token.id}


@router.delete("/register/{device_token}")
def unregister_device_token(
    device_token: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deactivate device token on sign-out."""
    existing = db.query(DeviceToken).filter(
        DeviceToken.device_token == device_token,
        DeviceToken.user_id == current_user.id
    ).first()
    if existing:
        existing.is_active = False
        db.commit()
    return {"message": "Device token unregistered"}
