"""
UniEx ICMS - Webhooks API Router
Handles incoming webhooks for WhatsApp Business API, Razorpay Payment Gateway, and Voice IVR.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from app.ai.automation.engine import automation_engine
from app.ai.channels.voice import voice_channel
from app.ai.channels.whatsapp import whatsapp_channel
from app.ai.tools.payment_tools import record_payment_transaction
from app.ai.tools.tracking_tools import get_tracking_timeline
from app.core.config import settings
from app.database import SessionLocal

logger = logging.getLogger("icms.webhooks")
router = APIRouter(prefix="/webhooks", tags=["External Webhooks"])


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ── WhatsApp Webhooks ─────────────────────────────────────────────────────────

@router.get("/whatsapp", summary="WhatsApp Cloud API Webhook Verification")
def verify_whatsapp_webhook(
    hub_mode: Optional[str] = Query(None, alias="hub.mode"),
    hub_challenge: Optional[str] = Query(None, alias="hub.challenge"),
    hub_verify_token: Optional[str] = Query(None, alias="hub.verify_token"),
):
    """WhatsApp Cloud API webhook handshake."""
    expected_token = (getattr(settings, "WHATSAPP_VERIFY_TOKEN", "") or "").strip()
    if not expected_token:
        return Response(content="Webhook not configured", status_code=503)
    if hub_mode == "subscribe" and hub_verify_token and hmac.compare_digest(hub_verify_token, expected_token):
        return Response(content=hub_challenge, media_type="text/plain")
    return Response(content="Verification failed", status_code=403)


@router.post("/whatsapp", summary="WhatsApp Inbound Message & Button Callback")
async def handle_whatsapp_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Processes incoming WhatsApp messages, interactive button clicks, and location shares.
    """
    try:
        raw_body = await request.body()
        whatsapp_secret = (getattr(settings, "WHATSAPP_APP_SECRET", "") or "").strip()
        if not whatsapp_secret:
            # Fail closed: without a secret the sender cannot be authenticated.
            raise HTTPException(status_code=503, detail="Webhook not configured")
        expected_sig = "sha256=" + hmac.new(
            whatsapp_secret.encode(), raw_body, hashlib.sha256
        ).hexdigest()
        actual_sig = request.headers.get("X-Hub-Signature-256", "")
        if not actual_sig or not hmac.compare_digest(expected_sig, actual_sig):
            logger.warning("WhatsApp webhook signature mismatch — rejecting.")
            raise HTTPException(status_code=403, detail="Invalid webhook signature")

        body = json.loads(raw_body) if raw_body else {}
        logger.info(f"Incoming WhatsApp webhook: {json.dumps(body)}")

        from app.core.deps import resolve_tenant_from_request
        from app.core.tenant import has_tenant_feature
        tid = resolve_tenant_from_request(request, db)
        if tid is None and not settings.is_production:
            tid = settings.DEFAULT_TENANT_ID
        if tid is not None and not has_tenant_feature(db, tid, "whatsapp_api"):
            logger.info("WhatsApp webhook skipped for tenant %s: MOD-NOTIF (whatsapp_api) disabled.", tid)
            return {"status": "ignored", "reason": "FEATURE_DISABLED: whatsapp_api"}

        entries = body.get("entry", [])
        for entry in entries:
            for change in entry.get("changes", []):
                value = change.get("value", {})
                messages = value.get("messages", [])
                for msg in messages:
                    sender_phone = msg.get("from")
                    msg_type = msg.get("type")

                    # Handle Interactive Quick-Reply Button Clicks
                    if msg_type == "interactive":
                        button_reply = msg.get("interactive", {}).get("button_reply", {})
                        button_id = button_reply.get("id", "")

                        if button_id.startswith("book_QT-"):
                            quote_no = button_id.replace("book_", "")
                            await whatsapp_channel.send_text(
                                sender_phone,
                                f"🚀 Converting quote {quote_no} to booking. Please share pickup address.",
                            )
                        elif button_id.startswith("track_ICMS-"):
                            booking_no = button_id.replace("track_", "")
                            timeline = get_tracking_timeline(booking_no, db=db)
                            if timeline["success"]:
                                latest = timeline["data"]["latest_update"]
                                await whatsapp_channel.send_text(
                                    sender_phone,
                                    f"📍 Shipment {booking_no}: Status is *{timeline['data']['status'].upper()}* at {latest.get('location')}.",
                                )
                        elif button_id.startswith("rating_"):
                            parts = button_id.split("_")
                            rating = parts[1]
                            booking_no = parts[2] if len(parts) > 2 else ""
                            await whatsapp_channel.send_text(
                                sender_phone,
                                f"🙏 Thank you for giving us a {rating}-star rating for shipment {booking_no}!",
                            )

        return {"status": "received"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error handling WhatsApp webhook: {str(e)}")
        return {"status": "error", "message": str(e)}


# ── Razorpay Payment Webhooks ─────────────────────────────────────────────────

@router.post("/razorpay", summary="Razorpay Payment Capture Webhook")
async def handle_razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Processes Razorpay payment.captured event and records invoice payment automatically.
    """
    try:
        raw_body = await request.body()

        # Verify Razorpay HMAC signature if secret is configured
        razorpay_secret = (getattr(settings, "RAZORPAY_WEBHOOK_SECRET", "") or "").strip()
        if not razorpay_secret or razorpay_secret.startswith("your_"):
            # Fail closed: an unsigned call must never record a payment.
            raise HTTPException(status_code=503, detail="Webhook not configured")
        expected_sig = hmac.new(
            razorpay_secret.encode(), raw_body, hashlib.sha256
        ).hexdigest()
        actual_sig = request.headers.get("X-Razorpay-Signature", "")
        if not hmac.compare_digest(expected_sig, actual_sig):
            logger.warning("Razorpay webhook signature mismatch — rejecting.")
            raise HTTPException(status_code=400, detail="Invalid webhook signature")

        body = json.loads(raw_body)
        event = body.get("event")
        logger.info(f"Razorpay webhook event: {event}")

        if event == "payment.captured":
            payment_entity = body.get("payload", {}).get("payment", {}).get("entity", {})
            txn_id = payment_entity.get("id")
            order_id = payment_entity.get("order_id")
            amount_paise = payment_entity.get("amount", 0)
            amount_inr = round(amount_paise / 100.0, 2)
            method = payment_entity.get("method", "UPI")
            notes = payment_entity.get("notes", {})
            booking_number = notes.get("booking_number")

            if booking_number:
                from app.models.shipment import Shipment
                shipment = db.query(Shipment).filter(Shipment.booking_number == booking_number).first()
                if shipment and order_id and shipment.razorpay_order_id and shipment.razorpay_order_id != order_id:
                    logger.warning(
                        "Razorpay webhook order_id mismatch for booking %s (tenant=%s)",
                        booking_number,
                        shipment.tenant_id,
                    )
                    raise HTTPException(status_code=400, detail="Payment order mismatch")
                record_payment_transaction(
                    booking_number=booking_number,
                    transaction_id=txn_id,
                    payment_method=f"Razorpay-{method.upper()}",
                    amount_paid=amount_inr,
                    gateway="Razorpay",
                    notes="Payment captured via automated webhook",
                    db=db,
                )
                logger.info(
                    "Recorded payment for booking %s (tenant=%s): Rs %s",
                    booking_number,
                    getattr(shipment, "tenant_id", None),
                    amount_inr,
                )

        return {"status": "ok"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error handling Razorpay webhook: {str(e)}")
        return {"status": "error", "message": str(e)}


# ── Voice / IVR Webhooks ──────────────────────────────────────────────────────

def _verify_twilio_signature(request: Request, form_params: Dict[str, Any]) -> None:
    """Validate Twilio X-Twilio-Signature (HMAC-SHA1 over full URL + sorted form params). Fail closed."""
    auth_token = (getattr(settings, "TWILIO_AUTH_TOKEN", "") or "").strip()
    if not auth_token:
        raise HTTPException(status_code=503, detail="Voice webhook not configured")
    actual_sig = (request.headers.get("X-Twilio-Signature", "") or "").strip()
    if not actual_sig:
        raise HTTPException(status_code=403, detail="Invalid voice webhook signature")

    payload = str(request.url) + "".join(
        f"{k}{form_params[k]}" for k in sorted(form_params.keys())
    )
    expected_sig = base64.b64encode(
        hmac.new(auth_token.encode("utf-8"), payload.encode("utf-8"), hashlib.sha1).digest()
    ).decode("ascii")
    if not hmac.compare_digest(expected_sig, actual_sig):
        logger.warning("Twilio voice webhook signature mismatch — rejecting.")
        raise HTTPException(status_code=403, detail="Invalid voice webhook signature")


def _resolve_voice_support_phone(db: Session, tenant_id: Optional[int] = None) -> str:
    """Resolve support transfer number from tenant record or config fallback."""
    if tenant_id is not None:
        from app.models.tenant import Tenant
        t_phone = db.query(Tenant.phone).filter(Tenant.id == int(tenant_id)).scalar()
        if t_phone and str(t_phone).strip():
            return str(t_phone).strip()
    return (getattr(settings, "AI_VOICE_SUPPORT_FALLBACK_PHONE", "") or "").strip() or "+919600879666"


@router.post("/voice", summary="Twilio / Exotel Inbound Voice IVR")
async def handle_voice_webhook(request: Request, db: Session = Depends(get_db)):
    """
    Returns IVR menu XML for inbound voice calls after verifying Twilio HMAC signature.
    """
    form_data = await request.form()
    form_dict = {k: str(v) for k, v in form_data.items()}
    _verify_twilio_signature(request, form_dict)

    caller = form_dict.get("From", "Unknown")
    digits = form_dict.get("Digits")
    tenant_id = None
    raw_tid = request.query_params.get("tenant_id") or form_dict.get("tenant_id")
    if raw_tid and str(raw_tid).isdigit():
        tenant_id = int(raw_tid)

    if not digits:
        res = voice_channel.generate_inbound_ivr_menu(caller_phone=caller)
        return Response(content=res["twiml_xml"], media_type="application/xml")
    elif digits == "1":
        speech = "Please speak or enter your 16-character booking reference after the beep."
        twiml = f"<Response><Say voice='Polly.Aditi'>{speech}</Say><Gather numDigits='8' timeout='5'></Gather></Response>"
        return Response(content=twiml, media_type="application/xml")
    elif digits == "0":
        support_phone = _resolve_voice_support_phone(db, tenant_id=tenant_id)
        twiml = f"<Response><Say voice='Polly.Aditi'>Connecting you to a UniEx customer support executive.</Say><Dial>{support_phone}</Dial></Response>"
        return Response(content=twiml, media_type="application/xml")
    else:
        twiml = "<Response><Say voice='Polly.Aditi'>Thank you for calling UniEx. Goodbye.</Say><Hangup/></Response>"
        return Response(content=twiml, media_type="application/xml")
