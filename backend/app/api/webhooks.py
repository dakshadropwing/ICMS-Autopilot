"""
UniEx ICMS - Webhooks API Router
Handles incoming webhooks for WhatsApp Business API, Razorpay Payment Gateway, and Voice IVR.
"""

from __future__ import annotations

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
            amount_paise = payment_entity.get("amount", 0)
            amount_inr = round(amount_paise / 100.0, 2)
            method = payment_entity.get("method", "UPI")
            notes = payment_entity.get("notes", {})
            booking_number = notes.get("booking_number")

            if booking_number:
                record_payment_transaction(
                    booking_number=booking_number,
                    transaction_id=txn_id,
                    payment_method=f"Razorpay-{method.upper()}",
                    amount_paid=amount_inr,
                    gateway="Razorpay",
                    notes="Payment captured via automated webhook",
                    db=db,
                )
                logger.info(f"Recorded payment for booking {booking_number}: Rs {amount_inr}")

        return {"status": "ok"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error handling Razorpay webhook: {str(e)}")
        return {"status": "error", "message": str(e)}


# ── Voice / IVR Webhooks ──────────────────────────────────────────────────────

@router.post("/voice", summary="Twilio / Exotel Inbound Voice IVR")
async def handle_voice_webhook(request: Request):
    """
    Returns IVR menu XML for inbound voice calls.
    """
    form_data = await request.form()
    caller = form_data.get("From", "Unknown")
    digits = form_data.get("Digits")

    if not digits:
        res = voice_channel.generate_inbound_ivr_menu(caller_phone=caller)
        return Response(content=res["twiml_xml"], media_type="application/xml")
    elif digits == "1":
        speech = "Please speak or enter your 16-character booking reference after the beep."
        twiml = f"<Response><Say voice='Polly.Aditi'>{speech}</Say><Gather numDigits='8' timeout='5'></Gather></Response>"
        return Response(content=twiml, media_type="application/xml")
    elif digits == "0":
        twiml = "<Response><Say voice='Polly.Aditi'>Connecting you to a UniEx customer support executive.</Say><Dial>+919600879666</Dial></Response>"
        return Response(content=twiml, media_type="application/xml")
    else:
        twiml = "<Response><Say voice='Polly.Aditi'>Thank you for calling UniEx. Goodbye.</Say><Hangup/></Response>"
        return Response(content=twiml, media_type="application/xml")
