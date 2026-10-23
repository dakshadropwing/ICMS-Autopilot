"""Settings endpoints used by the admin portal's Settings page."""
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, require_role
from app.models.user import User
from app.services import settings_store as store

router = APIRouter(prefix="/settings", tags=["settings"])

ADMIN_ROLES = ("admin", "superadmin")


class WebhookTestIn(BaseModel):
    url: Optional[str] = None


def _validation_message(exc: ValidationError) -> str:
    messages = []
    for err in exc.errors():
        msg = str(err.get("msg", "Invalid value."))
        messages.append(msg.replace("Value error, ", ""))
    return " ".join(messages) or "Invalid value."


def _tenant_or_400(user: User) -> int:
    if not user.tenant_id:
        raise HTTPException(status_code=400, detail="This account is not attached to an organisation.")
    return user.tenant_id


def _staff_only(user: User) -> None:
    if user.role == "customer":
        raise HTTPException(status_code=403, detail="Insufficient permissions")


@router.get("/tenant/{key}")
def get_tenant_setting(key: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    _staff_only(current_user)
    tenant_id = _tenant_or_400(current_user)
    return store.public_view(key, store.read_tenant(db, tenant_id, key))


@router.put("/tenant/{key}")
def put_tenant_setting(
    key: str,
    payload: dict = Body(...),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    tenant_id = _tenant_or_400(current_user)
    try:
        if key == "ip_allowlist":
            entries = store.IpAllowList.model_validate(payload).ips
            store.check_allowlist_update(db, current_user, entries)
        return store.write_tenant(db, current_user, key, payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=_validation_message(exc))


@router.get("/me/{key}")
def get_my_setting(key: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return store.read_user(db, current_user.id, key).model_dump()


@router.put("/me/{key}")
def put_my_setting(
    key: str,
    payload: dict = Body(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return store.write_user(db, current_user, key, payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=_validation_message(exc))


@router.post("/webhook/test")
def test_webhook(
    body: WebhookTestIn = Body(default_factory=WebhookTestIn),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    tenant_id = _tenant_or_400(current_user)
    if body.url is not None and body.url.strip():
        try:
            store.WebhookSettings.model_validate({"url": body.url})
        except ValidationError as exc:
            raise HTTPException(status_code=422, detail=_validation_message(exc))
    return store.send_test_event(db, current_user, body.url)
