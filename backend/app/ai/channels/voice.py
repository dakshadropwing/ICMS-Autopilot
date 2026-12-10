"""
Voice AI Channel and Conversational Turn Loop Engine for Telephony Integrations (Twilio / LiveKit).
Manages audio stream handling, STT transcription, LLM reasoning, TTS synthesis,
and human staff escalation bridging.
"""
import uuid
import json
import base64
import asyncio
import logging
import datetime
from typing import Optional, Dict, Any, List, Tuple
from pydantic import BaseModel, Field

from app.core.config import settings
from app.core import redis_state

logger = logging.getLogger("icms.ai.channels.voice")


class VoiceCallSession(BaseModel):
    call_sid: str
    tenant_id: Optional[int] = None
    recipient_phone: str
    direction: str = "outbound"  # "inbound" | "outbound"
    intent: str
    status: str = "active"  # "active", "completed", "transferred", "failed"
    transcript: List[Dict[str, str]] = Field(default_factory=list)  # [{"speaker": "agent|customer", "text": "..."}]
    start_time: datetime.datetime = Field(default_factory=lambda: datetime.datetime.now(datetime.timezone.utc))
    end_time: Optional[datetime.datetime] = None
    duration_seconds: float = 0.0
    sentiment: str = "neutral"
    audio_recording_url: Optional[str] = None


class VoiceEngine:
    """Manages real-time voice conversations over WebSockets."""

    def __init__(self):
        self.twilio_sid = getattr(settings, "TWILIO_ACCOUNT_SID", "")
        self.twilio_token = getattr(settings, "TWILIO_AUTH_TOKEN", "")
        self.twilio_number = getattr(settings, "TWILIO_PHONE_NUMBER", "")
        self.deepgram_key = getattr(settings, "DEEPGRAM_API_KEY", "")
        self.elevenlabs_key = getattr(settings, "ELEVENLABS_API_KEY", "")

    @staticmethod
    def _session_key(call_sid: str, tenant_id: Optional[int] = None) -> str:
        t_part = str(int(tenant_id)) if tenant_id is not None else "global"
        return f"ai:voice:session:{t_part}:{call_sid}"

    def _save_session(self, session: VoiceCallSession) -> None:
        redis_state.set_json(
            self._session_key(session.call_sid, session.tenant_id),
            session.model_dump(mode="json"),
            ttl_seconds=3600,
        )

    def get_session(self, call_sid: str, tenant_id: Optional[int] = None) -> Optional[VoiceCallSession]:
        raw = redis_state.get_json(self._session_key(call_sid, tenant_id))
        if isinstance(raw, dict):
            return VoiceCallSession(**raw)
        return None

    def create_session(
        self,
        recipient_phone: str,
        intent: str,
        direction: str = "outbound",
        call_sid: Optional[str] = None,
        tenant_id: Optional[int] = None,
    ) -> VoiceCallSession:
        """Initialize a new voice call session and persist to Redis."""
        sid = call_sid or f"CA_{uuid.uuid4().hex[:16]}"
        session = VoiceCallSession(
            call_sid=sid,
            tenant_id=tenant_id,
            recipient_phone=recipient_phone,
            direction=direction,
            intent=intent,
        )
        self._save_session(session)
        return session

    def process_customer_turn(
        self,
        session: VoiceCallSession,
        transcript_text: str,
        shipment_context: Optional[Dict[str, Any]] = None,
    ) -> Tuple[str, bool]:
        """
        Processes a customer spoken turn, detects intent, and generates a conversational response.
        Returns: (agent_response_text, should_transfer_to_human)
        """
        session.transcript.append({
            "speaker": "customer",
            "text": transcript_text,
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        })

        lower_text = transcript_text.lower()
        ctx = shipment_context or {}
        booking_num = ctx.get("booking_number", "your shipment")
        status = ctx.get("status", "in transit")

        # 1. Check for human transfer request
        if any(w in lower_text for w in ["human", "agent", "representative", "operator", "talk to a person", "executive"]):
            session.status = "transferred"
            response = "I understand. I am immediately connecting you with an operations specialist. Please stay on the line."
            session.transcript.append({
                "speaker": "agent",
                "text": response,
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            })
            self._save_session(session)
            return response, True

        # 2. Intent-specific dialog logic
        if "ndr" in session.intent or "address" in lower_text or "delivery" in lower_text:
            if any(w in lower_text for w in ["yes", "correct", "right", "same"]):
                response = f"Thank you for confirming your address for {booking_num}. We have notified our delivery courier to reattempt delivery today."
            elif any(w in lower_text for w in ["no", "change", "new address", "wrong"]):
                response = "Could you please tell me your updated building name, street, or alternate contact phone number?"
            else:
                response = f"Hello, this is UniEx regarding your shipment {booking_num}. Our driver was unable to deliver earlier. Would you like us to reattempt delivery today?"

        elif "pickup" in session.intent:
            if "morning" in lower_text or "10" in lower_text:
                response = "Great! Your pickup has been rescheduled for tomorrow between 10 AM and 1 PM. Our executive will arrive then."
            elif "afternoon" in lower_text or "2" in lower_text:
                response = "Noted! Your pickup is scheduled for tomorrow between 1 PM and 4 PM."
            else:
                response = f"Hello from UniEx. We noticed your pickup for {booking_num} was missed. Would morning (10 AM to 1 PM) or afternoon (1 PM to 4 PM) work better for you?"

        else:
            # General Tracking
            response = f"Your shipment {booking_num} is currently {status}. Is there anything specific you would like to know?"

        session.transcript.append({
            "speaker": "agent",
            "text": response,
            "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        })
        self._save_session(session)
        return response, False

    def generate_transfer_twiml(self, transfer_phone_number: str = "+918045678900") -> str:
        """
        Generates standard TwiML XML to dial and bridge call to human staff queue.
        """
        return f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Say voice="Polly.Aditi">Please hold while we transfer your call to a customer operations executive.</Say>
    <Dial timeout="30" record="record-from-answer">
        <Number>{transfer_phone_number}</Number>
    </Dial>
</Response>"""

    def generate_twiml_media_stream(self, websocket_url: str) -> str:
        """
        Generates TwiML connecting inbound/outbound call audio to our WebSocket stream.
        """
        return f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Connect>
        <Stream url="{websocket_url}" />
    </Connect>
</Response>"""

    def generate_inbound_ivr_menu(self, caller_phone: str) -> Dict[str, Any]:
        """Top-level IVR greeting for an inbound call with no digits pressed
        yet (app/api/webhooks.py's /voice/inbound). Menu: 1 = track a
        shipment, 0 = speak to a human support executive, anything else
        repeats/hangs up per that route's own digit handling."""
        twiml = (
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
            "<Response>"
            "<Say voice=\"Polly.Aditi\">Thank you for calling UniEx International Courier. "
            "Press 1 to track a shipment. Press 0 to speak with a support executive.</Say>"
            "<Gather numDigits=\"1\" timeout=\"6\"></Gather>"
            "</Response>"
        )
        logger.info(f"Generated inbound IVR menu for caller {caller_phone}")
        return {"caller_phone": caller_phone, "twiml_xml": twiml}

    def end_session(self, session: VoiceCallSession) -> Dict[str, Any]:
        """Finalize call session and compute duration and telemetry."""
        session.end_time = datetime.datetime.now(datetime.timezone.utc)
        session.duration_seconds = max(1.0, (session.end_time - session.start_time).total_seconds())
        if session.status == "active":
            session.status = "completed"
        self._save_session(session)

        return {
            "call_sid": session.call_sid,
            "recipient_phone": session.recipient_phone,
            "status": session.status,
            "duration_seconds": round(session.duration_seconds, 1),
            "turn_count": len(session.transcript),
            "transcript": session.transcript,
        }


voice_channel = VoiceEngine()
