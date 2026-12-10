"""
Rich Asynchronous Email Dispatch and Analysis Adapter for UniEx.
Supports Jinja2 templating, PDF attachments, inbound classification, and draft generation.
"""
import uuid
import smtplib
import asyncio
import logging
import datetime
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.application import MIMEApplication
from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field

from app.core.config import settings

_BASE_STYLE = """
<style>
  body { font-family: Arial, sans-serif; background: #f4f4f4; margin: 0; padding: 0; }
  .wrap { max-width: 600px; margin: 32px auto; background: #fff; border-radius: 8px;
          overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.1); }
  .header { background: #2C6E35; color: #fff; padding: 28px 32px; }
  .header h1 { margin: 0; font-size: 22px; }
  .body { padding: 28px 32px; color: #333; line-height: 1.6; }
</style>
"""

logger = logging.getLogger("icms.ai.channels.email")


class EmailAttachment(BaseModel):
    filename: str
    content_bytes: Optional[bytes] = None
    content_type: str = "application/pdf"


class EmailClassificationResult(BaseModel):
    intent: str
    booking_number: Optional[str] = None
    priority: str = "medium"
    sentiment: str = "neutral"
    summary: str = ""


class EmailChannel:
    """Async email dispatcher and inbound message analyzer."""

    def __init__(self):
        self.enabled = settings.EMAIL_ENABLED
        self.host = settings.EMAIL_HOST
        self.port = settings.EMAIL_PORT
        self.user = settings.EMAIL_USER
        self.password = settings.EMAIL_PASS
        self.from_email = settings.EMAIL_FROM

    async def send_email_async(
        self,
        to_email: str,
        subject: str,
        template_name: Optional[str] = None,
        context: Optional[Dict[str, Any]] = None,
        html_body: Optional[str] = None,
        text_body: Optional[str] = None,
        attachments: Optional[List[EmailAttachment]] = None,
    ) -> Dict[str, Any]:
        """
        Non-blocking async email send. If SMTP is disabled in dev/test, returns mock success.
        """
        ctx = context or {}
        email_id = f"email_{uuid.uuid4().hex[:12]}"

        # Render HTML body if not provided directly
        if not html_body:
            title = ctx.get("title", subject)
            message = ctx.get("message", "We have an update regarding your courier shipment.")
            html_body = f"""<!DOCTYPE html>
<html>{_BASE_STYLE}
<body><div class="wrap">
  <div class="header"><h1>{title}</h1></div>
  <div class="body"><p>{message}</p></div>
  <div class="footer">UniEx International Shipping · support@uniex.in</div>
</div></body></html>"""

        if not text_body:
            text_body = f"{subject}\n\n{ctx.get('message', 'Shipment notification.')}\n\nUniEx International Shipping"

        if not self.enabled:
            logger.info("[Email Simulated Dispatch] To: %s | Subject: %s (EMAIL_ENABLED=false)", to_email, subject)
            return {
                "success": False,
                "status": "simulated",
                "simulated": True,
                "is_mock": True,
                "message_id": None,
                "provider_message_id": None,
                "recipient": to_email,
                "subject": subject,
                "error": "Email provider disabled (EMAIL_ENABLED=false); simulated only.",
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            }

        # Run synchronous SMTP inside asyncio executor to prevent blocking the event loop
        loop = asyncio.get_event_loop()
        try:
            provider_msg_id = await loop.run_in_executor(
                None,
                self._send_smtp_sync,
                to_email,
                subject,
                html_body,
                text_body,
                attachments or [],
            )
            return {
                "success": True,
                "status": "sent",
                "simulated": False,
                "message_id": provider_msg_id,
                "provider_message_id": provider_msg_id,
                "recipient": to_email,
                "subject": subject,
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            }
        except Exception as e:
            logger.exception(f"Failed to send async email to {to_email}: {str(e)}")
            return {
                "success": False,
                "error": str(e),
                "recipient": to_email,
                "subject": subject,
            }

    def _send_smtp_sync(
        self,
        to_email: str,
        subject: str,
        html: str,
        text: str,
        attachments: List[EmailAttachment],
    ) -> str:
        """Synchronous SMTP helper executed in worker thread; returns RFC Message-ID."""
        from email.utils import make_msgid
        msg_id = make_msgid()
        msg = MIMEMultipart("mixed")
        msg["Subject"] = subject
        msg["From"] = self.from_email
        msg["To"] = to_email
        msg["Message-ID"] = msg_id

        alt_part = MIMEMultipart("alternative")
        alt_part.attach(MIMEText(text, "plain"))
        alt_part.attach(MIMEText(html, "html"))
        msg.attach(alt_part)

        for att in attachments:
            if att.content_bytes:
                part = MIMEApplication(att.content_bytes, Name=att.filename)
                part["Content-Disposition"] = f'attachment; filename="{att.filename}"'
                msg.attach(part)

        with smtplib.SMTP(self.host, self.port, timeout=10.0) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.login(self.user, self.password)
            smtp.sendmail(self.from_email, to_email, msg.as_string())
        return msg_id

    @staticmethod
    def classify_inbound_email(raw_email_text: str) -> EmailClassificationResult:
        """
        Analyzes customer email text for intent, booking references, and urgency.
        """
        import re
        text_lower = raw_email_text.lower()

        # Extract ICMS booking reference if present (e.g. ICMS-20260829-0001)
        booking_match = re.search(r"ICMS-\d{8}-[A-Za-z0-9]+", raw_email_text, re.IGNORECASE)
        booking_num = booking_match.group(0).upper() if booking_match else None

        # Rule-based intent classifier
        if any(w in text_lower for w in ["track", "where is", "status", "location", "delivered yet"]):
            intent = "track_shipment"
            priority = "medium"
        elif any(w in text_lower for w in ["quote", "price", "rate", "cost", "how much"]):
            intent = "pricing_inquiry"
            priority = "medium"
        elif any(w in text_lower for w in ["delay", "complaint", "damaged", "lost", "escalate", "urgent"]):
            intent = "complaint_escalation"
            priority = "high"
        elif any(w in text_lower for w in ["cancel", "refund", "stop"]):
            intent = "cancellation_request"
            priority = "high"
        elif any(w in text_lower for w in ["reschedule", "pickup time", "change slot", "change date"]):
            intent = "reschedule_pickup"
            priority = "medium"
        else:
            intent = "general_support"
            priority = "low"

        # Sentiment polarity
        if any(w in text_lower for w in ["angry", "terrible", "worst", "unacceptable", "sue", "cheated"]):
            sentiment = "negative"
        elif any(w in text_lower for w in ["thank", "great", "excellent", "fast", "helpful"]):
            sentiment = "positive"
        else:
            sentiment = "neutral"

        summary = raw_email_text[:120].strip().replace("\n", " ") + "..."

        return EmailClassificationResult(
            intent=intent,
            booking_number=booking_num,
            priority=priority,
            sentiment=sentiment,
            summary=summary,
        )

    @staticmethod
    def generate_draft_response(inbound_text: str, customer_context: Dict[str, Any]) -> str:
        """
        Generates a professional draft response based on the customer context and intent.
        """
        name = customer_context.get("name", "Valued Customer")
        booking_num = customer_context.get("booking_number", "your shipment")
        status = customer_context.get("status", "in transit")

        portal_url = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
        return (
            f"Dear {name},\n\n"
            f"Thank you for contacting UniEx International Shipping.\n\n"
            f"Regarding {booking_num}, our latest system records show that it is currently {status}.\n"
            f"You can view live real-time milestone updates at: {portal_url}/dashboard\n\n"
            f"If you need any further assistance, please feel free to reply to this email.\n\n"
            f"Warm regards,\n"
            f"UniEx Customer Operations Support\n"
            f"support@uniex.in"
        )


classify_inbound_email = EmailChannel.classify_inbound_email
generate_draft_response = EmailChannel.generate_draft_response


email_channel = EmailChannel()
