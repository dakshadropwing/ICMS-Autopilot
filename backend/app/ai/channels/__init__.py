"""
Communication channels package (WhatsApp, Email, Voice).
"""
from app.ai.channels.whatsapp import WhatsAppChannel, WhatsAppMessageBuilder, whatsapp_channel
from app.ai.channels.email import EmailChannel, EmailAttachment, classify_inbound_email, generate_draft_response, email_channel
from app.ai.channels.voice import VoiceEngine, VoiceCallSession, voice_channel

__all__ = [
    "WhatsAppChannel",
    "WhatsAppMessageBuilder",
    "whatsapp_channel",
    "EmailChannel",
    "EmailAttachment",
    "classify_inbound_email",
    "generate_draft_response",
    "email_channel",
    "VoiceEngine",
    "VoiceCallSession",
    "voice_channel",
]
