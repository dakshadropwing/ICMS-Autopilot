import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_user_optional
from app.models.user import User
from app.middleware import limiter
from app.schemas.tracking import PublicTrackingOut
from app.services.carrier_sync_service import (
    carrier_secret,
    ingest_checkpoint,
    verify_signature,
)
from app.services.shipment_service import get_public_tracking

router = APIRouter(prefix="/tracking", tags=["tracking"])


@router.get("/{query}", response_model=PublicTrackingOut)
@limiter.limit(settings.TRACKING_RATE_LIMIT)
def track_shipment(
    request: Request,
    query: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Public tracking by booking number, AWB, invoice number or id.

    Returns status and route only — no PII, no pricing.

    Rate limited because booking numbers are guessable (ICMS-YYYYMMDD-NNNN,
    10,000 combinations per day) and this endpoint needs no authentication.
    """
    from app.core.deps import resolve_tenant_from_request
    tenant_id = resolve_tenant_from_request(request, db)
    if tenant_id is None and not settings.is_production:
        host = request.headers.get("host", "").split(":")[0].strip().lower()
        origin = request.headers.get("origin", "")
        origin_domain = ""
        if origin:
            import urllib.parse
            origin_domain = (urllib.parse.urlparse(origin).netloc or "").split(":")[0].strip().lower()

        req_domain = origin_domain or host
        if not req_domain or req_domain in ("localhost", "127.0.0.1", "testclient", "testserver"):
            tenant_id = settings.DEFAULT_TENANT_ID

    if tenant_id is None:
        # Unknown or invalid domain
        raise HTTPException(status_code=404, detail="Shipment not found")

    return get_public_tracking(db, query, tenant_id=tenant_id, current_user=current_user)


# ---------------------------------------------------------------------------
# Carrier webhook ingestion
# ---------------------------------------------------------------------------

class CarrierCheckpoint(BaseModel):
    awb: str
    status: str
    occurred_at: Optional[datetime.datetime] = None
    location: Optional[str] = None
    description: Optional[str] = None


class CarrierWebhookIn(BaseModel):
    checkpoints: List[CarrierCheckpoint]


@router.post("/webhook/{carrier}")
@limiter.limit(settings.WEBHOOK_RATE_LIMIT)
async def carrier_webhook(
    request: Request,
    carrier: str,
    x_uniex_signature: str = Header(None),
    db: Session = Depends(get_db),
):
    """Receive tracking checkpoints from a carrier.

    Requires an `X-Uniex-Signature` header: HMAC-SHA256 of the raw request
    body using that carrier's shared secret. Checkpoints are deduplicated by
    hash, so carrier retries are safe.
    """
    raw = await request.body()

    if not carrier_secret(carrier):
        raise HTTPException(status_code=404, detail="Unknown carrier.")
    if not verify_signature(carrier, raw, x_uniex_signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature.")

    try:
        payload = CarrierWebhookIn.model_validate_json(raw)
    except Exception:
        raise HTTPException(status_code=422, detail="Malformed webhook payload.")

    results = {"accepted": 0, "duplicate": 0, "unknown_awb": 0}
    for checkpoint in payload.checkpoints:
        outcome, _ = ingest_checkpoint(
            db, carrier, checkpoint.awb, checkpoint.status,
            occurred_at=checkpoint.occurred_at,
            location=checkpoint.location,
            description=checkpoint.description,
        )
        results[outcome] = results.get(outcome, 0) + 1

    return results
