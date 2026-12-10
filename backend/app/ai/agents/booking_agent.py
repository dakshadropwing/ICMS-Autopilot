"""Booking Agent for UniEx Express.

The only agent in this subsystem that mutates a real, billable business
record (a `Shipment`) through a genuine two-phase propose-then-confirm flow:
collect -> reprice via the real engine -> show a summary -> wait for the
customer's own explicit next-turn confirmation -> only then call
`app.ai.tools.booking_tools.create_shipment_booking`, which itself calls
nothing but the existing, authoritative `shipment_service.create_shipment`
pipeline. This agent never computes a price, never invents an AWB/booking
number, never decides a shipment's status, and never books from an
ambiguous reply — an unclear or missing `confirmation_intent` always
re-shows the same summary and asks again rather than proceeding.

Security-critical invariant: if any collected field changes after a summary
was shown (the customer corrects an address, changes the weight, etc.), the
pending confirmation is invalidated and a fresh summary (with a freshly
recomputed price) is shown — a stale "yes" can never confirm details that
have since changed. See `_fields_changed_since_summary` below.

Coupon codes: `coupon_code` was already extracted and forwarded to the
pricing tool, but the pricing engine itself ignores it by design (see
`app/services/shipment_service.py::evaluate_coupon`'s own docstring) — only
the real booking-creation call actually redeems one. That meant a coupon
silently had no visible effect in the summary and could only fail (e.g. the
student-email restriction) *after* the customer had already said "yes."
`_reprice` now also calls the new, non-consuming
`app/ai/tools/booking_tools.py::preview_coupon_discount` tool whenever a
coupon_code is collected, so `_format_summary` can show the real discounted
total — or the real eligibility error — before asking for confirmation.

Saved addresses: "use my office address" / "ship to my usual address" is
resolved via `_resolve_saved_address` against the customer's real, existing
saved addresses (`app/ai/tools/booking_tools.py::list_saved_addresses`,
reading the same `addresses` table `GET /api/users/addresses` does) — never
a fabricated address. An unresolvable request (nothing saved, no label
match, or ambiguous with no default) asks the customer honestly rather than
guessing.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import BOOKING_EXTRACTION_PROMPT
from app.ai.tools.customs_tools import check_item_customs_compliance
from app.ai.tools.registry import tool_registry
from app.ai.governance.confirmation import (
    issue_booking_approval_token,
    revoke_booking_approval_token,
    verify_and_consume_booking_approval_token,
)
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore
from app.schemas.ai import BookingExtraction
from app.schemas.pricing import (
    detect_negative_measurement_in_text,
    normalize_extracted_boxes,
    validate_shipment_measurements,
)
from app.services.postal_verification_service import verify_postal_code

logger = logging.getLogger("icms.ai.agents.booking_agent")

REQUIRED_FIELDS = [
    "sender_name", "sender_phone", "sender_address", "sender_city", "sender_pincode",
    "receiver_name", "receiver_phone", "receiver_address", "receiver_city", "receiver_pincode",
    "receiver_country", "actual_weight",
]

_DEFAULT_PAYMENT_MODE = "cash_on_pickup"


_CANCEL_BOOKING_RE = re.compile(
    r"^(?:no[,.\s]*)?(?:please\s+)?(?:cancel(?:\s+(?:this|the|my)?\s*(?:booking|draft|shipment|request|order))?|abort|never\s*mind|stop(?:\s+booking)?)\.?$",
    re.IGNORECASE,
)

# Server-side guard preventing ambiguous/hedging phrasing from ever booking even if LLM
# over-eagerly classifies an unclear turn as confirmation_intent="confirm" (D-4).
_AMBIGUOUS_CONFIRMATION_RE = re.compile(
    r"\?|maybe|perhaps|possibly|not\s+sure|think\s+about|let\s+me\s+(?:think|check)|"
    r"hold\s+on|wait\b|later\b|idk|hmm+|unsure|might|depends",
    re.IGNORECASE,
)


_FIELD_PROMPTS = {
    "sender_name": "What is the sender's full name? (first and last name, e.g., Rahul Sharma)",
    "sender_phone": "What is the sender's phone number? (10-digit mobile or with country code, e.g., +91 9876543210)",
    "sender_address": "What is the sender's full pickup street address? (house/flat no., building & street/area — e.g., 12 MG Road, Kothrud)",
    "sender_city": "What is the sender's city? (e.g., Pune, Mumbai)",
    "sender_pincode": "What is the sender's PIN code? (6-digit Indian PIN code, e.g., 411038)",
    "receiver_country": "What is the destination country? (international destinations from India only, e.g., United Kingdom, United States, UAE, Singapore)",
    "receiver_name": "What is the receiver's full name? (first and last name, e.g., John Smith)",
    "receiver_phone": "What is the receiver's phone number? (include country code, e.g., +44 7700 900123)",
    "receiver_address": "What is the receiver's full delivery street address? (house/flat no., street & area — e.g., 221B Baker Street, Marylebone)",
    "receiver_city": "What is the receiver's city? (e.g., London, New York)",
    "receiver_pincode": "What is the receiver's postal/ZIP code? (e.g., SW1A 2AA for UK, 10001 for USA, 00000 for UAE)",
    "actual_weight": "What is the package weight in kg? (positive number in kg, e.g., 2.5 kg)",
}

_FIELD_FORMAT_HINTS = {
    "sender_name": "(first and last name, e.g., Rahul Sharma)",
    "sender_phone": "(10-digit mobile or with country code, e.g., +91 9876543210)",
    "sender_address": "(house/flat no., building & street/area — e.g., 12 MG Road, Kothrud)",
    "sender_city": "(city name, e.g., Pune, Mumbai)",
    "sender_pincode": "(6-digit Indian PIN code, e.g., 411038)",
    "receiver_country": "(international country from India only, e.g., United Kingdom, United States, UAE, Singapore)",
    "receiver_name": "(first and last name, e.g., John Smith)",
    "receiver_phone": "(include country code, e.g., +44 7700 900123)",
    "receiver_address": "(house/flat no., street & area — e.g., 221B Baker Street, Marylebone)",
    "receiver_city": "(city name, e.g., London, New York)",
    "receiver_pincode": "(country postal/ZIP code, e.g., SW1A 2AA for UK, 10001 for USA)",
    "actual_weight": "(positive number in kg, e.g., 2.5 kg)",
}


def _validate_single_field_early(field: str, collected: Dict[str, Any]) -> Optional[str]:
    """Validate phone, PIN/postal code, and international destination immediately as entered."""
    if field in ("sender_phone", "receiver_phone"):
        raw = str(collected.get(field) or "").strip()
        digits = re.sub(r"\D", "", raw)
        if len(digits) < 7 or len(digits) > 15 or len(set(digits)) <= 1:
            collected.pop(field, None)
            side = "sender" if field == "sender_phone" else "receiver"
            return (
                f"'{raw}' doesn't look like a valid {side} phone number "
                f"(must be 7–15 digits, e.g., {'+91 9876543210' if side == 'sender' else '+44 7700 900123'}). "
                f"Please enter a valid {side} phone number."
            )
    elif field == "sender_pincode":
        pin = str(collected.get("sender_pincode") or "").strip()
        chk = verify_postal_code("India", pin)
        if not chk.get("is_valid"):
            collected.pop("sender_pincode", None)
            return (
                f"'{pin}' is not a valid sender PIN code ({chk.get('message')}). "
                "Please enter a 6-digit Indian PIN code (e.g., 411038)."
            )
    elif field == "receiver_country":
        country = str(collected.get("receiver_country") or "").strip().lower()
        if country in ("india", "in", "bharat"):
            collected.pop("receiver_country", None)
            return (
                "UniEx Express currently supports international shipments from India only — domestic India-to-India "
                "deliveries are not serviceable yet. Please share an international destination country "
                "(e.g., United Kingdom, United States, UAE, Singapore), or type 'cancel' to abort."
            )
    elif field == "receiver_pincode":
        pin = str(collected.get("receiver_pincode") or "").strip()
        dest = str(collected.get("receiver_country") or "").strip()
        if dest:
            chk = verify_postal_code(dest, pin)
            if not chk.get("is_valid"):
                collected.pop("receiver_pincode", None)
                return (
                    f"'{pin}' is not a valid postal/ZIP code for {dest} ({chk.get('message')}). "
                    "Please re-enter the receiver postal/ZIP code (e.g., SW1A 2AA for UK, 10001 for USA)."
                )
        elif not (2 <= len(pin) <= 12 and re.match(r"^[A-Z0-9\s\-]+$", pin.upper())):
            collected.pop("receiver_pincode", None)
            return (
                f"'{pin}' doesn't look like a valid postal/ZIP code. "
                "Please share the receiver postal/ZIP code (e.g., SW1A 2AA for UK, 10001 for USA)."
            )
    return None


def _validate_booking_contacts_and_pincodes(collected: Dict[str, Any]) -> Optional[str]:
    """Validate phone numbers and country-aware postal codes before confirmation summary."""
    for side in ("sender", "receiver"):
        phone_key = f"{side}_phone"
        raw_phone = str(collected.get(phone_key) or "").strip()
        digits = re.sub(r"\D", "", raw_phone)
        if len(digits) < 7 or len(digits) > 15 or len(set(digits)) <= 1:
            collected.pop(phone_key, None)
            return f"Please share a valid {side} phone number (at least 7 digits, including country/area code if international)."

    sender_pin = str(collected.get("sender_pincode") or "").strip()
    sender_check = verify_postal_code("India", sender_pin)
    if not sender_check.get("is_valid"):
        collected.pop("sender_pincode", None)
        return f"Please share a valid 6-digit Indian sender PIN code ({sender_check.get('message')})."

    dest_country = str(collected.get("receiver_country") or "").strip()
    recv_pin = str(collected.get("receiver_pincode") or "").strip()
    if dest_country:
        recv_check = verify_postal_code(dest_country, recv_pin)
        if not recv_check.get("is_valid"):
            collected.pop("receiver_pincode", None)
            return f"Please share a valid receiver postal/ZIP code for {dest_country} ({recv_check.get('message')})."
    return None


class BookingSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}
        # Snapshot of `collected` at the moment a summary was last shown —
        # compared against the live `collected` dict to detect a post-summary
        # edit. None whenever no summary is currently pending confirmation.
        self.confirmed_snapshot: Optional[Dict[str, Any]] = None
        self.quoted_snapshot: Optional[Dict[str, Any]] = None
        self.approval_token: Optional[str] = None
        self.pending_confirmation: bool = False
        # Once set, this session has already created a real shipment — every
        # subsequent turn short-circuits to re-reporting it, never calling
        # the booking tool again (session-level idempotency).
        self.shipment_result: Optional[Dict[str, Any]] = None
        self.lead_id: Optional[int] = None
        self.last_asked_field: Optional[str] = None

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[BookingExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output' and take the safe
    path (ask the customer to rephrase), never a partial/guessed booking."""
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        text = fence_match.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        brace_match = re.search(r"\{[\s\S]*\}", text)
        if not brace_match:
            return None
        try:
            data = json.loads(brace_match.group(0))
        except json.JSONDecodeError:
            return None
    try:
        return BookingExtraction(**data)
    except ValidationError as e:
        logger.warning("Booking extraction output failed schema validation: %s", e)
        return None


def _fields_changed_since_summary(collected: Dict[str, Any], snapshot: Dict[str, Any]) -> bool:
    return collected != snapshot


def _build_quoted_snapshot(collected: Dict[str, Any], price_result: Dict[str, Any]) -> Dict[str, Any]:
    options = price_result.get("options") or []
    cheapest = options[0] if options else {}
    coupon_preview = price_result.get("coupon_preview") or {}
    return {
        "fields": dict(collected),
        "quote": {
            "total": cheapest.get("total"),
            "currency": cheapest.get("currency"),
            "courier_name": cheapest.get("courier_name"),
            "service_name": cheapest.get("service_name"),
            "coupon_valid": bool(coupon_preview.get("valid")) if coupon_preview else None,
            "coupon_discount": coupon_preview.get("discount_amount") if coupon_preview else None,
        },
    }


def _format_summary(collected: Dict[str, Any], price_result: Dict[str, Any]) -> str:
    options = price_result.get("options") or []
    cheapest = options[0] if options else None
    payment_mode = collected.get("payment_mode") or _DEFAULT_PAYMENT_MODE
    payment_label = "Cash on Pickup" if payment_mode == "cash_on_pickup" else "Prepaid (pay online)"
    price_line = (
        f"{cheapest['currency']} {cheapest['total']:.2f} via {cheapest['courier_name']} {cheapest['service_name']} "
        f"(est. {cheapest.get('estimated_days') or 'a few business days'})"
        if cheapest else "price unavailable for this destination"
    )
    # Real, non-consuming coupon preview (see BookingAgent._reprice) — never
    # a client-computed discount. A valid coupon shows the actual discounted
    # total the real booking will charge; an invalid one is surfaced here,
    # before confirmation, instead of only failing after the customer says
    # "yes" (see app/ai/tools/booking_tools.py::preview_coupon_discount).
    coupon_line = ""
    coupon_preview = price_result.get("coupon_preview")
    if coupon_preview and cheapest:
        code = collected.get("coupon_code")
        if coupon_preview.get("valid"):
            discount = coupon_preview.get("discount_amount") or 0.0
            discounted_total = max(0.0, cheapest["total"] - discount)
            coupon_line = (
                f"\nCoupon {code}: -{cheapest['currency']} {discount:.2f} → "
                f"{cheapest['currency']} {discounted_total:.2f} after discount"
            )
        else:
            coupon_line = f"\nCoupon {code}: couldn't be applied — {coupon_preview.get('error') or 'not eligible'}"
    return (
        f"Pickup: {collected.get('sender_name')}, {collected.get('sender_address')}, "
        f"{collected.get('sender_city')} {collected.get('sender_pincode')} ({collected.get('sender_phone')})\n"
        f"Deliver to: {collected.get('receiver_name')}, {collected.get('receiver_address')}, "
        f"{collected.get('receiver_city')} {collected.get('receiver_pincode')}, "
        f"{collected.get('receiver_country')} ({collected.get('receiver_phone')})\n"
        f"Weight: {collected.get('actual_weight')}kg"
        + (f", {collected.get('category')}" if collected.get("category") else "")
        + f"\nPrice: {price_line}"
        + coupon_line
        + f"\nPayment: {payment_label}\n\n"
        "Shall I go ahead and book this?"
    )


class BookingAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("booking_agent", BookingSession)

    def get_or_create_session(self, session_id: str) -> BookingSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self, session_id: str, history: List[Dict[str, str]], state: Dict[str, Any],
    ) -> BookingSession:
        """Seed this session from durable storage — see PricingAgent's
        identical rationale in agents/pricing_agent.py."""
        session = BookingSession(session_id)
        session.history = list(history)
        session.collected = dict(state.get("collected") or {})
        session.confirmed_snapshot = state.get("confirmed_snapshot")
        session.quoted_snapshot = state.get("quoted_snapshot")
        session.approval_token = state.get("approval_token")
        session.pending_confirmation = bool(state.get("pending_confirmation"))
        session.shipment_result = state.get("shipment_result")
        session.lead_id = state.get("lead_id")
        session.last_asked_field = state.get("last_asked_field")
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}, "confirmed_snapshot": None, "quoted_snapshot": None, "approval_token": None, "pending_confirmation": False, "shipment_result": None, "lead_id": None, "last_asked_field": None}
        return {
            "collected": dict(session.collected),
            "confirmed_snapshot": dict(session.confirmed_snapshot) if session.confirmed_snapshot else None,
            "quoted_snapshot": dict(session.quoted_snapshot) if session.quoted_snapshot else None,
            "approval_token": session.approval_token,
            "pending_confirmation": session.pending_confirmation,
            "shipment_result": dict(session.shipment_result) if session.shipment_result else None,
            "lead_id": session.lead_id,
            "last_asked_field": session.last_asked_field,
        }

    def _missing_required_fields(self, collected: Dict[str, Any]) -> List[str]:
        missing = [f for f in REQUIRED_FIELDS if not collected.get(f)]
        if "actual_weight" in missing and collected.get("boxes"):
            missing.remove("actual_weight")
        return missing

    async def _resolve_saved_address(
        self, side: str, label_hint: str, customer_id: int, collected: Dict[str, Any],
    ) -> Optional[str]:
        """Resolve a "use my saved address" request against the customer's
        real saved addresses. Writes the resolved fields straight into
        `collected` (exactly as if the customer had typed them out) and
        returns None on success, or an honest follow-up message to show the
        customer when resolution didn't succeed (none saved, no label
        match, or ambiguous with no default) — never a guessed address."""
        result = await tool_registry.execute_tool(
            "list_saved_addresses", {"customer_id": customer_id, "address_type": side},
        )
        addresses = (result.get("result") or {}).get("addresses") or []
        if not addresses:
            return f"You don't have any saved {side} addresses yet — could you share the full {side} address?"

        match = None
        if label_hint and label_hint.strip().lower() != "any":
            needle = label_hint.strip().lower()
            match = next((a for a in addresses if (a.get("label") or "").strip().lower() == needle), None)
            if match is None:
                labels = ", ".join(a["label"] for a in addresses if a.get("label")) or "none labeled"
                return (
                    f"I couldn't find a saved {side} address labeled '{label_hint}' ({labels}). "
                    f"Which saved {side} address would you like to use, or should I take a new one?"
                )
        elif len(addresses) == 1:
            match = addresses[0]
        else:
            match = next((a for a in addresses if a.get("is_default")), None)
            if match is None:
                labels = ", ".join(a.get("label") or f"#{a['id']}" for a in addresses)
                return f"Which saved {side} address would you like to use? ({labels})"

        collected[f"{side}_name"] = match["full_name"]
        collected[f"{side}_phone"] = match.get("phone")
        collected[f"{side}_address"] = match["address_line1"]
        collected[f"{side}_city"] = match["city"]
        collected[f"{side}_state"] = match.get("state")
        collected[f"{side}_pincode"] = match.get("pincode")
        if side == "receiver" and match.get("country"):
            collected["receiver_country"] = match["country"]
        return None

    async def _capture_crm_lead(
        self,
        session: BookingSession,
        customer_id: Optional[int],
        tenant_id: Optional[int],
    ) -> None:
        """Record a real CRM lead once sender name and phone are collected so sales sees prospective bookings."""
        if not tenant_id or session.lead_id is not None:
            return
        name = (session.collected.get("sender_name") or "").strip()
        raw_phone = str(session.collected.get("sender_phone") or "").strip()
        if not name or not raw_phone:
            return
        digits = re.sub(r"\D", "", raw_phone)
        if len(digits) < 10:
            return
        try:
            from app.services.notification_service import normalize_phone_e164
            clean_phone = normalize_phone_e164(raw_phone) or raw_phone
            lookup = await tool_registry.execute_tool(
                "find_crm_lead_by_contact",
                {"tenant_id": tenant_id, "phone": clean_phone},
            )
            found_data = lookup.get("result") or {}
            existing_id = found_data.get("lead_id") if found_data.get("found") else None
            if existing_id:
                session.lead_id = existing_id
                return
            dest = session.collected.get("receiver_country")
            notes = f"Customer started booking/shipment enquiry via UniEx Assistant"
            if dest:
                notes += f" (Destination: {dest})"
            res = await tool_registry.execute_tool(
                "create_or_update_crm_lead",
                {
                    "tenant_id": tenant_id,
                    "fields": {
                        "full_name": name,
                        "phone": clean_phone,
                        "preferred_destination_countries": dest,
                        "notes": notes,
                    },
                    "created_by_user_id": customer_id,
                },
            )
            inner = res.get("result") or {}
            if res.get("success") and inner.get("lead_id"):
                session.lead_id = inner["lead_id"]
        except Exception as exc:
            logger.warning("Non-fatal CRM lead capture during booking skipped: %s", exc)

    async def _reprice(self, collected: Dict[str, Any], customer_id: Optional[int], tenant_id: Optional[int] = None) -> Dict[str, Any]:
        pricing_fields = {
            "destination_country": collected.get("receiver_country"),
            "boxes": collected.get("boxes"),
            "actual_weight": collected.get("actual_weight"),
            "length": collected.get("length"),
            "width": collected.get("width"),
            "height": collected.get("height"),
            "category": collected.get("category"),
            "declared_value": collected.get("declared_value"),
            # Forwarded for parity with the tool's own field list, but the
            # pricing engine itself ignores coupon_code by design (see
            # app/services/shipment_service.py::evaluate_coupon's docstring)
            # — the real discount preview below is what actually reflects it.
            "coupon_code": collected.get("coupon_code"),
        }
        result = await tool_registry.execute_tool(
            "get_pricing_quote", {"fields": pricing_fields, "customer_id": customer_id, "is_staff": False},
        )
        if not result.get("success"):
            return {"success": False}
        price_result = result["result"]

        # Real, non-consuming coupon preview — same eligibility rules
        # (expiry, usage caps, student-email restriction, minimum order
        # amount) that will be enforced again, for real, when the booking is
        # actually created, so a problem is visible in the summary rather
        # than only surfacing after the customer has already said "yes."
        coupon_code = collected.get("coupon_code")
        options = price_result.get("options") or []
        if coupon_code and options and tenant_id is not None:
            subtotal = options[0].get("total")
            if subtotal is not None:
                preview = await tool_registry.execute_tool(
                    "preview_coupon_discount",
                    {"code": coupon_code, "subtotal": subtotal, "tenant_id": tenant_id, "customer_id": customer_id},
                )
                price_result["coupon_preview"] = preview.get("result") or {"valid": False, "error": "Couldn't check that coupon right now."}

        return price_result

    async def _kyc_heads_up(self, customer_id: int, tenant_id: int) -> str:
        """Appended to a successful booking reply. Booking creation itself
        never checks KYC (there's no gate for it at that stage — see
        app/services/shipment_service.py::create_shipment), but
        assign_rider_for_hub/assign_rider_proximity_fallback silently stall
        pickup assignment on an unverified customer, only ever recording
        `shipment.assignment_pending_reason` for staff to see. A customer
        would otherwise have no way to know a real, already-booked shipment
        is about to stall for a reason that has nothing to do with the
        booking itself. Honest and additive only — booking never blocks,
        and this never fabricates a review decision; it just surfaces the
        real current state from `get_kyc_verification_status`
        (app/ai/tools/kyc_tools.py)."""
        try:
            result = await tool_registry.execute_tool(
                "get_kyc_verification_status", {"tenant_id": tenant_id, "user_id": customer_id},
            )
            data = result.get("result") or {}
            if not data.get("found") or data.get("all_approved"):
                return ""
            rejected = [d for d in (data.get("documents") or []) if d["status"] == "rejected"]
            missing = data.get("missing_doc_types") or []
            if rejected or missing:
                return (
                    " Heads up — your KYC isn't verified yet, so pickup assignment will be held "
                    "until that's sorted. Ask me for your KYC status for details."
                )
            return (
                " Heads up — your KYC documents are still under review, so pickup assignment "
                "will be held until they're approved."
            )
        except Exception:
            # Never let this best-effort note block or break a real,
            # already-successful booking confirmation.
            return ""

    async def request_booking(
        self,
        message: str,
        session_id: str,
        customer_id: int,
        tenant_id: int,
        approval_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)
        try:
            return await self._request_booking_inner(
                message=message,
                session_id=session_id,
                session=session,
                customer_id=customer_id,
                tenant_id=tenant_id,
                approval_token=approval_token,
            )
        finally:
            self._sessions.save(session_id, session)

    async def _request_booking_inner(
        self,
        *,
        message: str,
        session_id: str,
        session: BookingSession,
        customer_id: int,
        tenant_id: int,
        approval_token: Optional[str] = None,
    ) -> Dict[str, Any]:

        # Session-level idempotency: once this session has produced a real
        # shipment, never call the booking tool again for it — every further
        # turn just re-reports the existing booking.
        if session.shipment_result:
            r = session.shipment_result
            reply = (
                f"You've already booked this — booking number {r['booking_number']} "
                f"({r['currency']} {r['total_price']:.2f} via {r.get('courier_name') or 'our recommended courier'})."
            )
            return {"status": "already_booked", "reply": reply, "missing_fields": [], **r}

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        if (session.collected or session.pending_confirmation) and _CANCEL_BOOKING_RE.match(clean_input.strip()):
            revoke_booking_approval_token(session.approval_token)
            session.pending_confirmation = False
            session.confirmed_snapshot = None
            session.quoted_snapshot = None
            session.approval_token = None
            session.collected.clear()
            reply = "No problem, I've cancelled that booking. Let me know if you'd like to start over."
            session.add_message("assistant", reply)
            return {"status": "cancelled", "reply": reply, "missing_fields": []}

        neg_err = detect_negative_measurement_in_text(clean_input)
        if neg_err:
            session.add_message("assistant", neg_err)
            return {
                "status": "invalid_input",
                "reply": neg_err,
                "missing_fields": self._missing_required_fields(session.collected),
            }

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prior_turns = session.history[:-1][-6:]
        recent_history = (
            "\n".join(f"{t['role']}: {t['content']}" for t in prior_turns)
            if prior_turns
            else "(first message)"
        )
        prompt = BOOKING_EXTRACTION_PROMPT.format(
            known_fields=known_fields_str,
            awaiting_confirmation="yes" if session.pending_confirmation else "no",
            recent_history=recent_history,
            message=clean_input,
        )

        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=700,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "Sorry, I didn't quite catch that — could you tell me more about the shipment "
                "you'd like to book?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input", "reply": reply,
                "missing_fields": self._missing_required_fields(session.collected),
            }

        if not extraction.is_booking_request and not session.collected:
            reply = (
                "I can help you book a shipment — tell me the pickup and delivery addresses and "
                "the approximate weight, and I'll get you a price and take it from there."
            )
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "missing_fields": REQUIRED_FIELDS}

        extracted = extraction.model_dump(exclude={
            "is_booking_request", "follow_up_question", "confirmation_intent",
            "use_saved_sender_address", "use_saved_receiver_address",
        })
        if extracted.get("boxes"):
            extracted["boxes"] = normalize_extracted_boxes(extracted["boxes"])
        validation_error = validate_shipment_measurements(extracted)
        if validation_error:
            session.add_message("assistant", validation_error)
            return {
                "status": "invalid_input",
                "reply": validation_error,
                "missing_fields": self._missing_required_fields(session.collected),
            }

        scrubbed_input = re.sub(
            r"\b(?:cash\s+on\s+(?:pickup|delivery)|collect\s+on\s+delivery|cod(?:\s+payment|\s+mode)?)\b",
            " ",
            clean_input,
            flags=re.IGNORECASE,
        )
        scrubbed_input = re.sub(
            r"\b(?:phone|mobile|tel|contact)\s*(?:no\.?|number|is|:)?\s*[+\d][\d\s\-]{1,20}",
            " ",
            scrubbed_input,
            flags=re.IGNORECASE,
        )
        compliance_desc = " ".join(
            str(part)
            for part in (
                extracted.get("category"),
                extracted.get("special_instructions"),
                scrubbed_input,
                session.collected.get("category"),
                session.collected.get("special_instructions"),
            )
            if part
        ).strip()
        compliance = None
        if compliance_desc:
            compliance = check_item_customs_compliance(
                item_description=compliance_desc,
                destination_country=str(
                    extracted.get("receiver_country")
                    or session.collected.get("receiver_country")
                    or "United States"
                ),
            )
            if compliance.get("status") == "PROHIBITED":
                session.pending_confirmation = False
                session.confirmed_snapshot = None
                reply = (
                    f"Sorry, we cannot accept this shipment for international courier booking: "
                    f"{compliance['recommendation']}"
                )
                session.add_message("assistant", reply)
                return {
                    "status": "invalid_input",
                    "reply": reply,
                    "missing_fields": [],
                }

        # Fallback slot assignment when user replies concisely to a specific asked field (e.g. '4035043')
        if (
            session.last_asked_field in ("sender_pincode", "receiver_pincode")
            and not extracted.get(session.last_asked_field)
            and re.fullmatch(r"[A-Za-z0-9\-\s]{2,14}", clean_input.strip())
        ):
            extracted[session.last_asked_field] = clean_input.strip()

        newly_saved: List[str] = []
        changed_this_turn = False
        for key, value in extracted.items():
            if value is not None and value != "" and session.collected.get(key) != value:
                session.collected[key] = value
                changed_this_turn = True
                if key in ("sender_city", "sender_state", "receiver_city", "receiver_country", "sender_pincode", "receiver_pincode"):
                    newly_saved.append(f"{key.replace('_', ' ')}: {value}")

        # Early single-field validation so invalid phone/PIN/domestic-India stops immediately with clear format hints
        for check_field in ("receiver_country", "sender_phone", "receiver_phone", "sender_pincode", "receiver_pincode"):
            if extracted.get(check_field) is not None or (
                check_field == "receiver_pincode" and extracted.get("receiver_country") is not None and session.collected.get("receiver_pincode")
            ):
                early_err = _validate_single_field_early(check_field, session.collected)
                if early_err:
                    session.last_asked_field = check_field
                    session.add_message("assistant", early_err)
                    return {
                        "status": "invalid_input",
                        "reply": early_err,
                        "missing_fields": self._missing_required_fields(session.collected),
                    }
        if extracted.get("boxes") and extracted.get("actual_weight") is None:
            summed_w = round(sum(float(b.get("actual_weight") or 0.0) for b in session.collected["boxes"]), 3)
            if summed_w > 0:
                session.collected["actual_weight"] = summed_w

        # "Use my saved address" — resolved against the customer's real
        # saved addresses (app/ai/tools/booking_tools.py::list_saved_addresses),
        # never fabricated. A resolution failure (none saved, ambiguous, no
        # label match) short-circuits this turn with an honest question,
        # same as any other missing-field case.
        if extraction.use_saved_sender_address:
            err = await self._resolve_saved_address(
                "sender", extraction.use_saved_sender_address, customer_id, session.collected,
            )
            if err:
                session.add_message("assistant", err)
                return {"status": "needs_more_info", "reply": err, "missing_fields": self._missing_required_fields(session.collected)}
            changed_this_turn = True
        if extraction.use_saved_receiver_address:
            err = await self._resolve_saved_address(
                "receiver", extraction.use_saved_receiver_address, customer_id, session.collected,
            )
            if err:
                session.add_message("assistant", err)
                return {"status": "needs_more_info", "reply": err, "missing_fields": self._missing_required_fields(session.collected)}
            changed_this_turn = True

        # A field changed while a confirmation was pending — the summary the
        # customer approved (if any) no longer describes the real booking.
        # Invalidate it unconditionally; a "confirm" in this SAME message
        # must never be honored against stale details.
        if session.pending_confirmation and (
            changed_this_turn or _fields_changed_since_summary(session.collected, session.confirmed_snapshot or {})
        ):
            revoke_booking_approval_token(session.approval_token)
            session.pending_confirmation = False
            session.confirmed_snapshot = None
            session.quoted_snapshot = None
            session.approval_token = None

        await self._capture_crm_lead(session, customer_id, tenant_id)

        missing = self._missing_required_fields(session.collected)
        if missing:
            target_field = missing[0]
            base_q = extraction.follow_up_question or _FIELD_PROMPTS.get(
                target_field, f"Could you share the {target_field.replace('_', ' ')}?"
            )
            if "(" not in base_q and target_field in _FIELD_FORMAT_HINTS:
                base_q = f"{base_q.rstrip()} {_FIELD_FORMAT_HINTS[target_field]}"
            if session.last_asked_field == target_field:
                if newly_saved:
                    reply = f"Got it (saved {', '.join(newly_saved)}). Now, {base_q[0].lower()}{base_q[1:]}"
                else:
                    reply = f"I still need the {target_field.replace('_', ' ')} — {base_q}"
            else:
                reply = base_q
            session.last_asked_field = target_field
            session.add_message("assistant", reply)
            return {"status": "needs_more_info", "reply": reply, "missing_fields": missing}

        session.last_asked_field = None

        if not session.pending_confirmation:
            contact_err = _validate_booking_contacts_and_pincodes(session.collected)
            if contact_err:
                session.add_message("assistant", contact_err)
                return {
                    "status": "invalid_input",
                    "reply": contact_err,
                    "missing_fields": self._missing_required_fields(session.collected),
                }

        if session.pending_confirmation:
            if extraction.confirmation_intent == "cancel":
                revoke_booking_approval_token(session.approval_token)
                session.pending_confirmation = False
                session.confirmed_snapshot = None
                session.quoted_snapshot = None
                session.approval_token = None
                reply = "No problem, I've cancelled that booking. Let me know if you'd like to start over."
                session.add_message("assistant", reply)
                return {"status": "cancelled", "reply": reply, "missing_fields": []}

            is_ambiguous_reply = bool(_AMBIGUOUS_CONFIRMATION_RE.search(clean_input))
            if extraction.confirmation_intent == "confirm" and not is_ambiguous_reply:
                candidate_token = approval_token if approval_token is not None else session.approval_token
                tok_ok, tok_err = verify_and_consume_booking_approval_token(
                    candidate_token,
                    user_id=customer_id,
                    tenant_id=tenant_id,
                    session_id=session_id,
                    quoted_snapshot=session.quoted_snapshot,
                    consume=False,
                )
                if not tok_ok:
                    reply = (
                        f"Your booking confirmation couldn't be verified ({tok_err}). "
                        "Let me refresh the quote summary before confirming."
                    )
                    price_result = await self._reprice(session.collected, customer_id, tenant_id)
                    summary = _format_summary(session.collected, price_result)
                    session.confirmed_snapshot = dict(session.collected)
                    session.quoted_snapshot = _build_quoted_snapshot(session.collected, price_result)
                    session.approval_token = issue_booking_approval_token(
                        user_id=customer_id,
                        tenant_id=tenant_id,
                        session_id=session_id,
                        quoted_snapshot=session.quoted_snapshot,
                    )
                    session.add_message("assistant", summary)
                    return {
                        "status": "needs_confirmation",
                        "reply": reply + "\n\n" + summary,
                        "summary": summary,
                        "approval_token": session.approval_token,
                        "missing_fields": [],
                    }

                tool_result = await tool_registry.execute_tool(
                    "create_shipment_booking",
                    {
                        "fields": session.collected,
                        "customer_id": customer_id,
                        "tenant_id": tenant_id,
                        "approval_token": candidate_token,
                        "quoted_snapshot": session.quoted_snapshot,
                        "session_id": session_id,
                    },
                )
                inner = tool_result.get("result") or {}
                if not tool_result.get("success") or not inner.get("success"):
                    error_detail = inner.get("error") or tool_result.get("error")
                    logger.error("Booking creation failed: %s", error_detail)
                    reply = (
                        f"I couldn't complete that booking: {error_detail}. "
                        "Could you correct the detail in question?"
                    )
                    session.add_message("assistant", reply)
                    return {"status": "invalid_input", "reply": reply, "missing_fields": []}

                session.shipment_result = {
                    "shipment_id": inner["shipment_id"],
                    "booking_number": inner["booking_number"],
                    "awb_number": inner["awb_number"],
                    "courier_name": inner.get("courier_name"),
                    "total_price": inner.get("total_price"),
                    "currency": inner.get("currency"),
                    "estimated_days": inner.get("estimated_days"),
                }
                session.pending_confirmation = False
                session.confirmed_snapshot = None
                session.quoted_snapshot = None
                session.approval_token = None
                awb_part = f" (AWB {inner['awb_number']})" if inner.get("awb_number") else ""
                reply = (
                    f"Booked! Your booking number is {inner['booking_number']}"
                    f"{awb_part} via {inner.get('courier_name') or 'our recommended courier'} — "
                    f"{inner.get('currency', 'INR')} {inner.get('total_price'):.2f}, "
                    f"est. {inner.get('estimated_days') or 'a few business days'}."
                )
                reply += await self._kyc_heads_up(customer_id, tenant_id)
                session.add_message("assistant", reply)
                return {"status": "booked", "reply": reply, "missing_fields": [], **session.shipment_result}

            # Ambiguous or missing confirmation_intent — never book on an
            # unclear reply. Preserve the unconsumed token bound to the quoted snapshot
            # when summary price hasn't changed, or rotate if snapshot changed.
            price_result = await self._reprice(session.collected, customer_id, tenant_id)
            new_qsnap = _build_quoted_snapshot(session.collected, price_result)
            if not session.approval_token or new_qsnap != session.quoted_snapshot:
                revoke_booking_approval_token(session.approval_token)
                session.quoted_snapshot = new_qsnap
                session.approval_token = issue_booking_approval_token(
                    user_id=customer_id,
                    tenant_id=tenant_id,
                    session_id=session_id,
                    quoted_snapshot=new_qsnap,
                )
            summary = _format_summary(session.collected, price_result)
            reply = "Sorry, I didn't catch a clear yes or no. " + summary
            session.add_message("assistant", reply)
            return {
                "status": "needs_confirmation",
                "reply": reply,
                "summary": summary,
                "approval_token": session.approval_token,
                "missing_fields": [],
            }

        # All required fields present, nothing pending yet (or just
        # invalidated above) — (re)price and present a fresh summary.
        price_result = await self._reprice(session.collected, customer_id, tenant_id)
        if not price_result.get("success", True) or not (price_result.get("options") or []):
            reply = (
                f"Sorry, we don't currently have serviceable rates for "
                f"{session.collected.get('receiver_country')}. Could you double-check the "
                "destination, or try a different country?"
            )
            session.add_message("assistant", reply)
            return {"status": "invalid_input", "reply": reply, "missing_fields": []}

        summary = _format_summary(session.collected, price_result)
        if compliance and compliance.get("status") == "CONDITIONALLY_ALLOWED":
            notes = "; ".join(
                f"{g['item_type']}: {g['requirement']}"
                for g in (compliance.get("restricted_guidelines") or [])
            )
            if notes:
                summary = f"Compliance Note ({notes})\n\n" + summary
        session.confirmed_snapshot = dict(session.collected)
        session.quoted_snapshot = _build_quoted_snapshot(session.collected, price_result)
        session.approval_token = issue_booking_approval_token(
            user_id=customer_id,
            tenant_id=tenant_id,
            session_id=session_id,
            quoted_snapshot=session.quoted_snapshot,
        )
        session.pending_confirmation = True
        session.add_message("assistant", summary)
        return {
            "status": "needs_confirmation",
            "reply": summary,
            "summary": summary,
            "approval_token": session.approval_token,
            "missing_fields": [],
        }


booking_agent = BookingAgent()
