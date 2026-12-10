"""Pricing Agent for UniEx Express.

A read-only conversational wrapper around the existing, authoritative
`app.services.pricing_service` engine — extract -> validate -> call the real
pricing functions through `app.ai.tools.pricing_tools.get_pricing_quote` ->
return the backend's own computed numbers. This agent never calculates a
price itself, never persists a CRM/business record (unlike the Sales &
Quotation agent, this is an instant calculator, not a quote-request intake
form), and never decides whether a flagged quote is approved.

Margin-floor / CEO-approval honesty is the core constraint this file exists
to enforce: `requires_ceo_approval`/margin figures come straight from the
pricing engine's own `CourierOption` (see pricing_tools.get_pricing_quote).
There is no persisted approval workflow anywhere in this codebase today
(`app/ai/governance/approvals.py::ApprovalManager` is an in-memory-only dict
with no DB table and no route that calls it) — so when a quote trips the
floor, this agent always says so plainly and always states it cannot approve
the exception itself, rather than silently proceeding as if it were fine or
fabricating an approval step that doesn't exist.
"""
import json
import logging
import re
from typing import Any, Dict, List, Optional

from pydantic import ValidationError

from app.ai.llm_client import llm_client
from app.ai.prompts import PRICING_EXTRACTION_PROMPT
from app.ai.tools.registry import tool_registry
from app.ai.governance.guardrails import guardrail_engine
from app.core.redis_state import SharedSessionStore, sync_agent_session
from app.schemas.ai import PricingExtraction
from app.schemas.pricing import (
    detect_negative_measurement_in_text,
    normalize_extracted_boxes,
    validate_shipment_measurements,
)

logger = logging.getLogger("icms.ai.agents.pricing_agent")

REQUIRED_FIELDS = ["destination_country", "actual_weight"]

# Fields a non-staff caller can never inject via chat — discount_percentage
# is a staff-only what-if lever (app/api/pricing.py already restricts it the
# same way at the HTTP layer via its staff-only /calculate/breakdown route),
# and customer_id must always come from the authenticated caller's own
# identity, never from free text, or one customer could probe another's
# negotiated CustomerPricingRule by guessing their id.
_STAFF_ONLY_FIELDS = ("discount_percentage", "customer_id")


class PricingSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected: Dict[str, Any] = {}

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


def _parse_extraction(raw_text: str) -> Optional[PricingExtraction]:
    """Parse and validate the model's output. Returns None on any failure —
    the caller must treat that as 'invalid model output' and take the safe
    path (ask the customer to rephrase), never a partial/guessed quote."""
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
        return PricingExtraction(**data)
    except ValidationError as e:
        logger.warning("Pricing extraction output failed schema validation: %s", e)
        return None


class PricingAgent:
    def __init__(self):
        self._sessions = SharedSessionStore("pricing_agent", PricingSession)

    def get_or_create_session(self, session_id: str) -> PricingSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(
        self, session_id: str, history: List[Dict[str, str]], collected: Dict[str, Any],
    ) -> PricingSession:
        """Seed this session from durable storage — see SalesQuotationAgent's
        identical rationale in agents/quotation_agent.py."""
        session = PricingSession(session_id)
        session.history = list(history)
        session.collected = dict(collected)
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    def get_session_state(self, session_id: str) -> Dict[str, Any]:
        session = self._sessions.get(session_id)
        if not session:
            return {"collected": {}}
        return {"collected": dict(session.collected)}

    def _missing_required_fields(self, collected: Dict[str, Any]) -> List[str]:
        missing: List[str] = []
        if not collected.get("destination_country"):
            missing.append("destination_country")
        has_dims = all(collected.get(d) for d in ("length", "width", "height"))
        if not collected.get("actual_weight") and not collected.get("boxes") and not has_dims:
            missing.append("actual_weight")
        return missing

    @sync_agent_session
    async def request_pricing(
        self,
        message: str,
        session_id: str,
        is_staff: bool,
        customer_id: Optional[int],
        tenant_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        session = self.get_or_create_session(session_id)

        clean_input, _ = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        neg_err = detect_negative_measurement_in_text(clean_input)
        if neg_err:
            session.add_message("assistant", neg_err)
            return {
                "status": "invalid_input",
                "reply": neg_err,
                "missing_fields": [],
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        if re.search(r"\b(?:royal\s+mail|india\s+post|speed\s+post|bluedart|delhivery|dtdc)\b", clean_input, re.IGNORECASE):
            reply = (
                "Sorry, UniEx Express only provides rates for our supported international partner carriers "
                "(DHL, FedEx, UPS, Atlantic, and Aramex) — we do not quote domestic/external carriers like Royal Mail or India Post."
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "reply": reply,
                "missing_fields": [],
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        known_fields_str = json.dumps(session.collected, default=str) if session.collected else "(none yet)"
        prompt = PRICING_EXTRACTION_PROMPT.format(known_fields=known_fields_str, message=clean_input)

        # Real, configured LLM call — raises LLMProviderError on failure,
        # turned into an explicit "unavailable" result by the caller
        # (app/services/ai_pricing_service.py). No silent fallback.
        llm_resp = await llm_client.generate_response(
            messages=[{"role": "user", "content": prompt}],
            temperature=0.1,
            max_tokens=500,
        )

        extraction = _parse_extraction(str(llm_resp))
        if extraction is None:
            reply = (
                "Sorry, I didn't quite catch the shipment details — could you tell me the "
                "destination country and the approximate weight?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "reply": reply,
                "missing_fields": self._missing_required_fields(session.collected),
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        if not extraction.is_pricing_request and not session.collected:
            reply = (
                "I can calculate a shipping price for you — just tell me the destination "
                "country and roughly how much the shipment weighs."
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "missing_fields": REQUIRED_FIELDS,
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        extracted = extraction.model_dump(exclude={"is_pricing_request", "follow_up_question"})
        if extracted.get("boxes"):
            extracted["boxes"] = normalize_extracted_boxes(extracted["boxes"])
        if not is_staff:
            for field in _STAFF_ONLY_FIELDS:
                extracted.pop(field, None)
        validation_error = validate_shipment_measurements(extracted)
        if validation_error:
            session.add_message("assistant", validation_error)
            return {
                "status": "invalid_input",
                "reply": validation_error,
                "missing_fields": [],
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }
        # Reset stale package/category/box state when customer starts a distinct
        # new shipment quote (changed destination country or supplied a new
        # complete quote after an earlier one) to prevent cross-shipment bleed.
        prev_country = (session.collected.get("destination_country") or "").strip().lower()
        new_country = (extracted.get("destination_country") or "").strip().lower()
        had_complete_quote = bool(
            prev_country and (session.collected.get("actual_weight") or session.collected.get("boxes"))
        )
        is_fresh_quote = bool(new_country and (extracted.get("actual_weight") or extracted.get("boxes")))
        if (prev_country and new_country and new_country != prev_country) or (had_complete_quote and is_fresh_quote):
            session.collected.clear()
        elif extracted.get("boxes"):
            for k in ("length", "width", "height", "actual_weight"):
                session.collected.pop(k, None)
        elif extracted.get("actual_weight") is not None and "boxes" not in extracted or (
            extracted.get("actual_weight") is not None and not extracted.get("boxes")
        ):
            session.collected.pop("boxes", None)

        for key, value in extracted.items():
            if value is not None and value != "":
                session.collected[key] = value
        if extracted.get("boxes") and extracted.get("actual_weight") is None:
            session.collected["actual_weight"] = round(
                sum(float(b.get("actual_weight") or 0.0) for b in session.collected["boxes"]),
                3,
            )

        missing = self._missing_required_fields(session.collected)
        if missing:
            # Destinationless volumetric/chargeable weight queries shouldn't block on destination country
            has_single_dims = all(session.collected.get(d) for d in ("length", "width", "height"))
            has_boxes = bool(session.collected.get("boxes"))
            if (
                missing == ["destination_country"]
                and (has_single_dims or has_boxes)
                and re.search(r"\b(?:volumetric|chargeable|billed|divisor|dimensional)\b", clean_input, re.IGNORECASE)
            ):
                if has_single_dims:
                    vr_wrap = await tool_registry.execute_tool(
                        "calculate_volumetric_weight",
                        {
                            "length_cm": float(session.collected["length"]),
                            "width_cm": float(session.collected["width"]),
                            "height_cm": float(session.collected["height"]),
                            "actual_weight_kg": float(session.collected.get("actual_weight") or 0.0),
                            "unit": "cm",
                        },
                    )
                    vr = vr_wrap.get("result") or {}
                    if "error" not in vr and vr:
                        reply = (
                            f"📦 **Volumetric Weight ({vr['dimensions_cm']}, IATA divisor 5000):** "
                            f"Actual weight **{vr['actual_weight_kg']} kg**, Volumetric weight **{vr['volumetric_weight_kg']} kg** "
                            f"→ Chargeable weight **{vr['chargeable_weight_kg']} kg** before carrier slab rounding. "
                            "Let me know the destination country if you would also like shipping rates."
                        )
                        session.add_message("assistant", reply)
                        return {
                            "status": "ok",
                            "reply": reply,
                            "missing_fields": [],
                            "chargeable_weight": vr["chargeable_weight_kg"],
                            "options": [],
                            "staff_breakdown": [],
                            "requires_ceo_approval": False,
                        }
                elif has_boxes:
                    total_actual = 0.0
                    total_vol = 0.0
                    total_chg = 0.0
                    for box in session.collected["boxes"]:
                        bw = float(box.get("actual_weight") or 0.0)
                        bl, bwi, bh = box.get("length"), box.get("width"), box.get("height")
                        bvol = (float(bl) * float(bwi) * float(bh) / 5000.0) if (bl and bwi and bh) else 0.0
                        total_actual += bw
                        total_vol += bvol
                        total_chg += max(bw, bvol)
                    reply = (
                        f"📦 **Multi-Box Volumetric Calculation ({len(session.collected['boxes'])} boxes, IATA divisor 5000):** "
                        f"Total actual weight **{round(total_actual, 3)} kg**, Total volumetric weight **{round(total_vol, 3)} kg** "
                        f"→ Combined chargeable weight **{round(total_chg, 3)} kg** before carrier slab rounding. "
                        "Let me know the destination country if you would also like shipping rates."
                    )
                    session.add_message("assistant", reply)
                    return {
                        "status": "ok",
                        "reply": reply,
                        "missing_fields": [],
                        "chargeable_weight": round(total_chg, 3),
                        "options": [],
                        "staff_breakdown": [],
                        "requires_ceo_approval": False,
                    }
            reply = extraction.follow_up_question or (
                f"Could you share the {missing[0].replace('_', ' ')}?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "needs_more_info",
                "reply": reply,
                "missing_fields": missing,
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        effective_customer_id = customer_id
        if is_staff and session.collected.get("customer_id"):
            try:
                effective_customer_id = int(session.collected["customer_id"])
            except (TypeError, ValueError):
                pass

        tool_result = await tool_registry.execute_tool(
            "get_pricing_quote",
            {
                "fields": session.collected,
                "customer_id": effective_customer_id,
                "is_staff": is_staff,
                "tenant_id": tenant_id,
            },
        )

        if not tool_result.get("success") or not tool_result.get("result", {}).get("success"):
            error_detail = tool_result.get("result", {}).get("error") or tool_result.get("error")
            logger.error("Pricing quote calculation failed: %s", error_detail)
            if isinstance(error_detail, str) and error_detail.startswith("validation_failed:"):
                reply = (
                    "Please check your package measurements — weight, dimensions, and declared "
                    "value must be positive."
                )
                session.add_message("assistant", reply)
                return {
                    "status": "invalid_input",
                    "reply": reply,
                    "missing_fields": [],
                    "options": [],
                    "staff_breakdown": [],
                    "requires_ceo_approval": False,
                }
            reply = (
                "I'm having trouble calculating a price for that right now — please try again "
                "shortly, or contact our team directly."
            )
            session.add_message("assistant", reply)
            return {
                "status": "unavailable",
                "reply": reply,
                "missing_fields": [],
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        result = tool_result["result"]
        options = result.get("options") or []
        destination = result.get("destination_country")
        chargeable_weight = result.get("chargeable_weight")

        if not options:
            reply = (
                f"Sorry, we don't currently have serviceable rates for "
                f"{destination or session.collected.get('destination_country')}. Could you "
                "double-check the destination, or try a different country?"
            )
            session.add_message("assistant", reply)
            return {
                "status": "invalid_input",
                "reply": reply,
                "missing_fields": [],
                "destination_country": destination,
                "chargeable_weight": chargeable_weight,
                "options": [],
                "staff_breakdown": [],
                "requires_ceo_approval": False,
            }

        cheapest = options[0]  # calculate_pricing sorts safe options first, cheapest within each tier
        requires_ceo_approval = bool(result.get("requires_ceo_approval"))

        if is_staff and requires_ceo_approval:
            reply = (
                f"Pricing for {destination} ({chargeable_weight}kg chargeable): cheapest option is "
                f"{cheapest['courier_name']} {cheapest['service_name']} at {cheapest['currency']} "
                f"{cheapest['total']:.2f}. This falls below the configured margin floor and is flagged "
                "RED_MARGIN_RISK / requires CEO approval — I cannot approve this myself, and there is "
                "currently no automated approval workflow wired into this system, so this price cannot "
                "be offered or finalized without manual sign-off from someone authorized to grant the "
                "exception."
            )
        else:
            reply = (
                f"Pricing for {destination} ({chargeable_weight}kg chargeable): "
                f"{cheapest['courier_name']} {cheapest['service_name']} — {cheapest['currency']} "
                f"{cheapest['total']:.2f} (incl. fuel surcharge & GST {cheapest['gst']:.2f}), "
                f"est. {cheapest.get('estimated_days') or 'a few business days'}."
            )
            if len(options) > 1:
                distinct = []
                seen_keys = {(cheapest.get("courier_name"), cheapest.get("service_name"))}
                for opt in options[1:]:
                    k = (opt.get("courier_name"), opt.get("service_name"))
                    if k not in seen_keys:
                        seen_keys.add(k)
                        distinct.append(
                            f"{opt['courier_name']} {opt['service_name']} — {opt['currency']} {opt['total']:.2f} ({opt.get('estimated_days') or 'express'})"
                        )
                    if len(distinct) >= 2:
                        break
                if distinct:
                    reply += " Other options: " + "; ".join(distinct) + "."
            if re.search(r"\b(?:usd|eur|euros?|gbp|pounds?|dollars?)\b|\$|€|£", clean_input, re.IGNORECASE):
                reply += " Note: All UniEx rates and checkout invoices are billed in INR."
        session.add_message("assistant", reply)

        return {
            "status": "quoted",
            "reply": reply,
            "destination_country": destination,
            "chargeable_weight": chargeable_weight,
            "options": options,
            "staff_breakdown": result.get("staff_breakdown") if is_staff else [],
            "requires_ceo_approval": requires_ceo_approval if is_staff else False,
            "missing_fields": [],
        }


pricing_agent = PricingAgent()
