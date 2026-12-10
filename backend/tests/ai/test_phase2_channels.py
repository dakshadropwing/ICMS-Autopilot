import pytest
import datetime
from app.ai.channels.whatsapp import WhatsAppChannel, WhatsAppMessageBuilder
from app.ai.channels.email import EmailChannel, EmailAttachment, EmailClassificationResult
from app.ai.channels.voice import VoiceEngine, VoiceCallSession


# ---------------------------------------------------------------------------
# WhatsApp Channel Tests
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_whatsapp_builder_and_dispatch():
    channel = WhatsAppChannel()

    # 1. Template Payload
    tpl = WhatsAppMessageBuilder.build_template_payload(
        to_phone="+919876543210",
        template_name="booking_confirmation",
        components=[{"type": "body", "parameters": [{"type": "text", "text": "ICMS-001"}]}],
    )
    assert tpl["type"] == "template"
    assert tpl["template"]["name"] == "booking_confirmation"

    # 2. Interactive Buttons Payload
    btn_payload = WhatsAppMessageBuilder.build_interactive_buttons_payload(
        to_phone="+919876543210",
        body_text="Choose a pickup slot:",
        buttons=[("slot_1", "10 AM - 1 PM"), ("slot_2", "1 PM - 4 PM")],
    )
    assert btn_payload["type"] == "interactive"
    assert len(btn_payload["interactive"]["action"]["buttons"]) == 2

    # 3. Document Payload
    doc_payload = WhatsAppMessageBuilder.build_document_payload(
        to_phone="+919876543210",
        document_url="https://uniex.in/docs/invoice.pdf",
        filename="invoice.pdf",
        caption="Your commercial invoice",
    )
    assert doc_payload["type"] == "document"
    assert doc_payload["document"]["filename"] == "invoice.pdf"

    # 4. Async Dispatch
    res = await channel.send_text("+919876543210", "Hello from UniEx WhatsApp!")
    assert res["status"] == "success"
    assert "message_id" in res


def test_whatsapp_webhook_parsing():
    # Inbound text webhook
    mock_webhook = {
        "entry": [{
            "changes": [{
                "value": {
                    "contacts": [{"wa_id": "919876543210", "profile": {"name": "Rajesh"}}],
                    "messages": [{
                        "from": "919876543210",
                        "id": "wamid.HBgL...",
                        "timestamp": "1724912345",
                        "type": "text",
                        "text": {"body": "Where is my package ICMS-20260829-0001?"},
                    }],
                }
            }]
        }]
    }

    parsed = WhatsAppChannel.parse_inbound_webhook(mock_webhook)
    assert parsed["is_valid"] is True
    assert parsed["sender_phone"] == "+919876543210"
    assert "ICMS-20260829-0001" in parsed["text"]

    # Inbound interactive button webhook
    button_webhook = {
        "entry": [{
            "changes": [{
                "value": {
                    "messages": [{
                        "from": "919876543210",
                        "id": "wamid.BTN...",
                        "type": "interactive",
                        "interactive": {
                            "type": "button_reply",
                            "button_reply": {"id": "slot_morning", "title": "Morning Slot"},
                        },
                    }],
                }
            }]
        }]
    }
    btn_parsed = WhatsAppChannel.parse_inbound_webhook(button_webhook)
    assert btn_parsed["is_valid"] is True
    assert btn_parsed["button_payload"] == "slot_morning"


# ---------------------------------------------------------------------------
# Email Channel Tests
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_email_channel_async_dispatch():
    channel = EmailChannel()
    attachment = EmailAttachment(
        filename="invoice.pdf",
        content_bytes=b"%PDF-1.4 sample binary",
    )

    res = await channel.send_email_async(
        to_email="test@example.com",
        subject="UniEx Status Alert",
        context={"title": "Shipment Picked Up", "message": "Courier has picked up your package."},
        attachments=[attachment],
    )
    assert res["success"] is True
    assert res["recipient"] == "test@example.com"


def test_email_classification_and_drafting():
    # Classification test
    inbound_text = "Hello, my shipment ICMS-20260829-0001 is delayed and customer service is terrible! Please escalate immediately."
    classified = EmailChannel.classify_inbound_email(inbound_text)

    assert classified.intent == "complaint_escalation"
    assert classified.booking_number == "ICMS-20260829-0001"
    assert classified.priority == "high"
    assert classified.sentiment == "negative"

    # Draft test
    draft = EmailChannel.generate_draft_response(
        inbound_text,
        customer_context={"name": "Rajesh", "booking_number": "ICMS-20260829-0001", "status": "out for delivery"},
    )
    assert "Dear Rajesh" in draft
    assert "ICMS-20260829-0001" in draft
    assert "out for delivery" in draft


# ---------------------------------------------------------------------------
# Voice Channel Tests
# ---------------------------------------------------------------------------

def test_voice_engine_turn_loop_and_transfer():
    engine = VoiceEngine()
    session = engine.create_session(
        recipient_phone="+919876543210",
        intent="ndr_recovery",
    )
    assert session.status == "active"

    # Turn 1: Bot greets and asks about address reattempt
    resp1, transfer1 = engine.process_customer_turn(
        session,
        "Hello, who is this?",
        shipment_context={"booking_number": "ICMS-001", "status": "delivery failed"},
    )
    assert transfer1 is False
    assert "UniEx" in resp1

    # Turn 2: Customer confirms address
    resp2, transfer2 = engine.process_customer_turn(
        session,
        "Yes, the address is correct, please deliver today.",
        shipment_context={"booking_number": "ICMS-001"},
    )
    assert transfer2 is False
    assert "reattempt delivery" in resp2

    # Turn 3: Customer asks for human operator
    resp3, transfer3 = engine.process_customer_turn(
        session,
        "Actually, let me talk to a human agent right now.",
    )
    assert transfer3 is True
    assert session.status == "transferred"
    assert "connecting you with an operations specialist" in resp3

    # TwiML Transfer XML
    twiml = engine.generate_transfer_twiml("+918045678900")
    assert "<Dial" in twiml
    assert "+918045678900" in twiml

    # Finalize session
    summary = engine.end_session(session)
    assert summary["turn_count"] >= 3
    assert summary["status"] == "transferred"
    assert summary["duration_seconds"] > 0
