"""
WhatsApp Channel Adapter for Meta Cloud API and BSP integrations.
Supports template messages, session messaging, interactive buttons, media documents,
and inbound webhook parsing.
"""
import uuid
import datetime
import logging
from typing import Optional, Dict, Any, List, Tuple
import httpx

from app.core.config import settings

logger = logging.getLogger("icms.ai.channels.whatsapp")


class WhatsAppMessageBuilder:
    """Helper to build standardized WhatsApp payload dictionaries."""

    @staticmethod
    def build_template_payload(
        to_phone: str,
        template_name: str,
        components: List[Dict[str, Any]],
        language: str = "en",
    ) -> Dict[str, Any]:
        return {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", ""),
            "type": "template",
            "template": {
                "name": template_name,
                "language": {"code": language},
                "components": components,
            },
        }

    @staticmethod
    def build_text_payload(
        to_phone: str,
        text: str,
        preview_url: bool = False,
    ) -> Dict[str, Any]:
        return {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", ""),
            "type": "text",
            "text": {
                "preview_url": preview_url,
                "body": text,
            },
        }

    @staticmethod
    def build_interactive_buttons_payload(
        to_phone: str,
        body_text: str,
        buttons: List[Tuple[str, str]],  # [(button_id, title)]
    ) -> Dict[str, Any]:
        button_objs = []
        for btn_id, title in buttons[:3]:  # WhatsApp max 3 quick reply buttons
            button_objs.append({
                "type": "reply",
                "reply": {
                    "id": btn_id,
                    "title": title[:20],
                },
            })

        return {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", ""),
            "type": "interactive",
            "interactive": {
                "type": "button",
                "body": {"text": body_text},
                "action": {"buttons": button_objs},
            },
        }

    @staticmethod
    def build_document_payload(
        to_phone: str,
        document_url: str,
        filename: str,
        caption: Optional[str] = None,
    ) -> Dict[str, Any]:
        doc_obj: Dict[str, Any] = {
            "link": document_url,
            "filename": filename,
        }
        if caption:
            doc_obj["caption"] = caption

        return {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone.replace("+", ""),
            "type": "document",
            "document": doc_obj,
        }


class WhatsAppChannel:
    """Meta Cloud API client adapter for UniEx WhatsApp communication."""

    def __init__(
        self,
        token: Optional[str] = None,
        phone_number_id: Optional[str] = None,
    ):
        self.token = token or getattr(settings, "WHATSAPP_API_TOKEN", "")
        self.phone_number_id = phone_number_id or getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "")
        self.api_url = f"https://graph.facebook.com/v20.0/{self.phone_number_id}/messages" if self.phone_number_id else ""

    async def send_template(
        self,
        to_phone: str,
        template_name: str,
        components: Optional[List[Dict[str, Any]]] = None,
        language: str = "en",
    ) -> Dict[str, Any]:
        """Dispatch an approved HSM template message."""
        payload = WhatsAppMessageBuilder.build_template_payload(
            to_phone=to_phone,
            template_name=template_name,
            components=components or [],
            language=language,
        )
        return await self._dispatch(payload)

    async def send_text(
        self,
        to_phone: str,
        message: str,
        preview_url: bool = False,
    ) -> Dict[str, Any]:
        """Dispatch a 24-hour session text message."""
        payload = WhatsAppMessageBuilder.build_text_payload(
            to_phone=to_phone,
            text=message,
            preview_url=preview_url,
        )
        return await self._dispatch(payload)

    async def send_interactive_buttons(
        self,
        to_phone: str,
        body: str,
        buttons: List[Tuple[str, str]],
    ) -> Dict[str, Any]:
        """Dispatch interactive quick-reply buttons (e.g. Reschedule Slot selection)."""
        payload = WhatsAppMessageBuilder.build_interactive_buttons_payload(
            to_phone=to_phone,
            body_text=body,
            buttons=buttons,
        )
        return await self._dispatch(payload)

    async def send_document(
        self,
        to_phone: str,
        document_url: str,
        filename: str,
        caption: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatch a PDF document (AWB, invoice, shipping label)."""
        payload = WhatsAppMessageBuilder.build_document_payload(
            to_phone=to_phone,
            document_url=document_url,
            filename=filename,
            caption=caption,
        )
        return await self._dispatch(payload)

    async def _dispatch(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Dispatch via Meta Cloud API. Never fabricate a sent status or provider ID when unconfigured."""
        if not self.token or not self.phone_number_id:
            logger.info("[WhatsApp Simulated Dispatch] To: %s | Type: %s (unconfigured)", payload.get("to"), payload.get("type"))
            return {
                "success": False,
                "status": "simulated",
                "simulated": True,
                "is_mock": True,
                "message_id": None,
                "provider_message_id": None,
                "recipient": payload.get("to"),
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            }

        headers = {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(self.api_url, json=payload, headers=headers)
                if resp.status_code in (200, 201):
                    data = resp.json()
                    messages = data.get("messages") or []
                    msg_id = messages[0].get("id") if isinstance(messages, list) and messages else None
                    if not msg_id:
                        logger.error("WhatsApp Meta API HTTP %s returned without delivery message ID", resp.status_code)
                        return {
                            "status": "failed",
                            "simulated": False,
                            "message_id": None,
                            "provider_message_id": None,
                            "error": "Meta API returned 2xx without a delivery message ID",
                            "recipient": payload.get("to"),
                        }
                    return {
                        "status": "sent",
                        "simulated": False,
                        "message_id": msg_id,
                        "provider_message_id": msg_id,
                        "recipient": payload.get("to"),
                        "response": data,
                    }
                else:
                    logger.error(f"WhatsApp Meta API Error {resp.status_code}: {resp.text}")
                    return {
                        "status": "failed",
                        "simulated": False,
                        "message_id": None,
                        "provider_message_id": None,
                        "error": f"Meta API HTTP {resp.status_code}: {resp.text}",
                        "recipient": payload.get("to"),
                    }
        except Exception as e:
            logger.exception(f"Exception during WhatsApp dispatch: {str(e)}")
            return {
                "status": "failed",
                "error": str(e),
                "recipient": payload.get("to"),
            }

    @staticmethod
    def parse_inbound_webhook(payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        Parses Meta WhatsApp Cloud API inbound webhook payload.
        Extracts sender phone, message text, button replies, message ID, and timestamp.
        """
        result = {
            "is_valid": False,
            "sender_phone": None,
            "message_id": None,
            "type": None,
            "text": None,
            "button_payload": None,
            "timestamp": None,
        }

        try:
            entry = payload.get("entry", [{}])[0]
            change = entry.get("changes", [{}])[0]
            value = change.get("value", {})
            contacts = value.get("contacts", [{}])
            messages = value.get("messages", [{}])

            if messages and len(messages) > 0:
                msg = messages[0]
                result["is_valid"] = True
                result["sender_phone"] = "+" + msg.get("from", "")
                result["message_id"] = msg.get("id")
                result["timestamp"] = msg.get("timestamp")
                msg_type = msg.get("type")
                result["type"] = msg_type

                if msg_type == "text":
                    result["text"] = msg.get("text", {}).get("body", "")
                elif msg_type == "interactive":
                    interactive = msg.get("interactive", {})
                    if interactive.get("type") == "button_reply":
                        result["button_payload"] = interactive.get("button_reply", {}).get("id")
                        result["text"] = interactive.get("button_reply", {}).get("title")

        except Exception as e:
            logger.error(f"Failed to parse inbound WhatsApp webhook: {str(e)}")

        return result


whatsapp_channel = WhatsAppChannel()
