import datetime
import secrets
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.core.tenant import require_tenant_feature
from app.models.user import User
from app.models.api_key import ApiKey
from app.models.webhook import WebhookSubscription, WebhookDeliveryLog
from app.services.api_key_service import create_api_key, ALL_SCOPES
from app.services.webhook_service import (
    dispatch_webhook_event,
    SUPPORTED_EVENTS,
    validate_webhook_url,
    WebhookUrlError,
)
from app.schemas.developer import (
    ApiKeyCreate,
    ApiKeyOut,
    ApiKeyCreatedOut,
    WebhookSubscriptionCreate,
    WebhookSubscriptionUpdate,
    WebhookSubscriptionOut,
    WebhookDeliveryLogOut,
    DeveloperOverviewOut,
)

router = APIRouter(
    prefix="/developer",
    tags=["developer"],
    dependencies=[Depends(require_tenant_feature("developer_webhooks"))],
)

ADMIN_ROLES = ("superadmin", "admin")


def _check_events(events) -> None:
    unknown = [e for e in (events or []) if e != "*" and e not in SUPPORTED_EVENTS]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown event(s): {', '.join(unknown)}")


# ---------------------------------------------------------------------------
# Overview
# ---------------------------------------------------------------------------

@router.get("/overview", response_model=DeveloperOverviewOut)
def get_developer_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Get developer dashboard overview including keys, webhooks, and catalogs."""
    keys = db.query(ApiKey).filter(ApiKey.tenant_id == tenant_id).order_by(desc(ApiKey.created_at)).all()
    webhooks = db.query(WebhookSubscription).filter(WebhookSubscription.tenant_id == tenant_id).order_by(desc(WebhookSubscription.created_at)).all()

    return DeveloperOverviewOut(
        api_keys=[ApiKeyOut.model_validate(k) for k in keys],
        webhooks=[WebhookSubscriptionOut.model_validate(w) for w in webhooks],
        available_scopes=ALL_SCOPES,
        supported_events=SUPPORTED_EVENTS,
    )


# ---------------------------------------------------------------------------
# API Keys Management
# ---------------------------------------------------------------------------

@router.get("/api-keys", response_model=List[ApiKeyOut])
def list_api_keys(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """List tenant developer API keys."""
    keys = db.query(ApiKey).filter(ApiKey.tenant_id == tenant_id).order_by(desc(ApiKey.created_at)).all()
    return [ApiKeyOut.model_validate(k) for k in keys]


@router.post("/api-keys", response_model=ApiKeyCreatedOut, status_code=status.HTTP_201_CREATED)
def generate_new_api_key(
    payload: ApiKeyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Create a scoped API key. The raw_key will only be shown once in this response."""
    record, raw_key = create_api_key(
        tenant_id=tenant_id,
        user_id=current_user.id,
        name=payload.name,
        scopes=payload.scopes,
        expires_in_days=payload.expires_in_days,
        db=db,
    )

    return ApiKeyCreatedOut(
        id=record.id,
        name=record.name,
        key_prefix=record.key_prefix,
        scopes=record.scopes or [],
        is_active=record.is_active,
        last_used_at=record.last_used_at,
        expires_at=record.expires_at,
        created_at=record.created_at,
        raw_key=raw_key,
    )


@router.delete("/api-keys/{id}", status_code=status.HTTP_204_NO_CONTENT)
def revoke_api_key(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Revoke and permanently delete an API key."""
    record = db.query(ApiKey).filter(
        ApiKey.id == id,
        ApiKey.tenant_id == tenant_id,
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="API key not found")

    db.delete(record)
    db.commit()
    return None


@router.patch("/api-keys/{id}/toggle", response_model=ApiKeyOut)
def toggle_api_key_status(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Enable or disable an API key without deleting it."""
    record = db.query(ApiKey).filter(
        ApiKey.id == id,
        ApiKey.tenant_id == tenant_id,
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="API key not found")

    record.is_active = not record.is_active
    db.commit()
    db.refresh(record)
    return ApiKeyOut.model_validate(record)


# ---------------------------------------------------------------------------
# Outbound Webhook Subscriptions Management
# ---------------------------------------------------------------------------

@router.get("/webhooks", response_model=List[WebhookSubscriptionOut])
def list_webhooks(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """List all configured webhook subscriptions."""
    webhooks = db.query(WebhookSubscription).filter(
        WebhookSubscription.tenant_id == tenant_id,
    ).order_by(desc(WebhookSubscription.created_at)).all()
    return [WebhookSubscriptionOut.model_validate(w) for w in webhooks]


@router.post("/webhooks", response_model=WebhookSubscriptionOut, status_code=status.HTTP_201_CREATED)
def create_webhook(
    payload: WebhookSubscriptionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Register a new outbound webhook endpoint."""
    try:
        url = validate_webhook_url(payload.url)
    except WebhookUrlError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    _check_events(payload.events)

    secret = f"whsec_{secrets.token_hex(24)}"
    sub = WebhookSubscription(
        tenant_id=tenant_id,
        url=url,
        secret=secret,
        description=payload.description.strip() if payload.description else None,
        events=payload.events or ["*"],
        is_active=True,
    )
    db.add(sub)
    db.commit()
    db.refresh(sub)
    return WebhookSubscriptionOut.model_validate(sub)


@router.put("/webhooks/{id}", response_model=WebhookSubscriptionOut)
def update_webhook(
    id: int,
    payload: WebhookSubscriptionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Update webhook URL, event filters, or active state."""
    sub = db.query(WebhookSubscription).filter(
        WebhookSubscription.id == id,
        WebhookSubscription.tenant_id == tenant_id,
    ).first()

    if not sub:
        raise HTTPException(status_code=404, detail="Webhook subscription not found")

    if payload.url is not None:
        try:
            sub.url = validate_webhook_url(payload.url)
        except WebhookUrlError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
    if payload.description is not None:
        sub.description = payload.description.strip()
    if payload.events is not None:
        _check_events(payload.events)
        sub.events = payload.events
    if payload.is_active is not None:
        sub.is_active = payload.is_active
        if payload.is_active:
            sub.failure_count = 0  # reset on manual reactivation

    db.commit()
    db.refresh(sub)
    return WebhookSubscriptionOut.model_validate(sub)


@router.delete("/webhooks/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_webhook(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Delete a webhook subscription and its history."""
    sub = db.query(WebhookSubscription).filter(
        WebhookSubscription.id == id,
        WebhookSubscription.tenant_id == tenant_id,
    ).first()

    if not sub:
        raise HTTPException(status_code=404, detail="Webhook subscription not found")

    db.delete(sub)
    db.commit()
    return None


@router.post("/webhooks/{id}/regenerate-secret", response_model=WebhookSubscriptionOut)
def regenerate_webhook_secret(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Regenerate the HMAC signing secret for a webhook subscription."""
    sub = db.query(WebhookSubscription).filter(
        WebhookSubscription.id == id,
        WebhookSubscription.tenant_id == tenant_id,
    ).first()

    if not sub:
        raise HTTPException(status_code=404, detail="Webhook subscription not found")

    sub.secret = f"whsec_{secrets.token_hex(24)}"
    db.commit()
    db.refresh(sub)
    return WebhookSubscriptionOut.model_validate(sub)


@router.get("/webhooks/{id}/logs", response_model=List[WebhookDeliveryLogOut])
def get_webhook_delivery_logs(
    id: int,
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve recent delivery logs for a specific webhook."""
    sub = db.query(WebhookSubscription).filter(
        WebhookSubscription.id == id,
        WebhookSubscription.tenant_id == tenant_id,
    ).first()

    if not sub:
        raise HTTPException(status_code=404, detail="Webhook subscription not found")

    logs = db.query(WebhookDeliveryLog).filter(
        WebhookDeliveryLog.subscription_id == id,
        WebhookDeliveryLog.tenant_id == tenant_id,
    ).order_by(desc(WebhookDeliveryLog.created_at)).limit(limit).all()

    return [WebhookDeliveryLogOut.model_validate(l) for l in logs]


@router.post("/webhooks/{id}/test-ping", response_model=List[WebhookDeliveryLogOut])
def send_test_webhook_ping(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Trigger a real test.ping event to the webhook URL to verify network connectivity and signature handling."""
    sub = db.query(WebhookSubscription).filter(
        WebhookSubscription.id == id,
        WebhookSubscription.tenant_id == tenant_id,
    ).first()

    if not sub:
        raise HTTPException(status_code=404, detail="Webhook subscription not found")

    data = {
        "message": "Ping test payload from UniEx Developer Ecosystem",
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "subscription_id": sub.id,
        "target_url": sub.url,
    }

    log_ids = dispatch_webhook_event(
        tenant_id=tenant_id,
        event_type="test.ping",
        data=data,
        db=db,
        only_subscription_id=sub.id,
    )

    logs = db.query(WebhookDeliveryLog).filter(WebhookDeliveryLog.id.in_(log_ids)).all()
    return [WebhookDeliveryLogOut.model_validate(l) for l in logs]
