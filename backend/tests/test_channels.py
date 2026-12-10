"""
UniEx ICMS - Multi-Channel Communication Tests
Tests WhatsApp, Email, and Voice channels directly. Providers are unconfigured
here, so every channel must use its explicit mock path and never reach out.
"""
import pytest

from app.ai.channels import email_channel, voice_channel
from app.ai.channels.whatsapp import WhatsAppChannel


@pytest.mark.asyncio
async def test_whatsapp_channel():
    channel = WhatsAppChannel(token="", phone_number_id="")

    res_txt = await channel.send_text(to_phone="+919840012345", message="Test message")
    assert res_txt["status"] == "simulated"
    assert res_txt.get("simulated") is True
    assert res_txt.get("is_mock") is True

    res_btn = await channel.send_interactive_buttons(
        to_phone="+919840012345",
        body="Choose an option",
        buttons=[("btn_1", "Option 1")],
    )
    assert res_btn["status"] == "simulated"
    assert res_btn.get("simulated") is True


@pytest.mark.asyncio
async def test_email_channel():
    res = await email_channel.send_email_async(
        to_email="customer@example.com",
        subject="Your quotation QT-20260829-0001",
        context={"title": "Quotation", "message": "Your quote for the United States is ready."},
    )
    assert res["success"] is False
    assert res["status"] == "simulated"
    assert res.get("simulated") is True
    assert res.get("is_mock") is True
    assert res["recipient"] == "customer@example.com"


def test_voice_channel():
    res_ivr = voice_channel.generate_inbound_ivr_menu("+919840012345")
    assert res_ivr["caller_phone"] == "+919840012345"
    assert "Polly.Aditi" in res_ivr["twiml_xml"]
    assert res_ivr["twiml_xml"].startswith("<?xml")

    transfer = voice_channel.generate_transfer_twiml()
    assert "<Dial>" in transfer or "Dial" in transfer
