"""
Website Customer Assistant Agent for UniEx Express.
Answers visitor queries about services, rates, transit times, prohibited goods, and branches.
Performs autonomous tool calling and RAG knowledge retrieval.
"""

import json
import logging
import re
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field

from app.ai.prompts import WEBSITE_ASSISTANT_SYSTEM_PROMPT
from app.ai.llm_client import llm_client
from app.ai.rag.retriever import retriever
from app.ai.tools.registry import tool_registry
from app.ai.tools.volumetric_tools import (
    calculate_cylindrical_volumetric_weight,
    has_incomplete_dimensions,
    parse_cylinder_dimensions,
    parse_dimensions_and_units,
)
from app.ai.governance.guardrails import guardrail_engine
from app.ai.governance.escalation import escalation_manager
from app.core.redis_state import SharedSessionStore

logger = logging.getLogger("icms.ai.agents.website_assistant")


class ChatMessage(BaseModel):
    role: str  # "user", "assistant", "system"
    content: str


class WebsiteAssistantSession:
    def __init__(self, session_id: str):
        self.session_id = session_id
        self.history: List[Dict[str, str]] = []
        self.collected_data: Dict[str, Any] = {}

    def add_message(self, role: str, content: str):
        self.history.append({"role": role, "content": content})
        if len(self.history) > 20:
            self.history = self.history[-20:]


class WebsiteAssistantAgent:
    def __init__(self):
        self.system_prompt = WEBSITE_ASSISTANT_SYSTEM_PROMPT
        self.tools = [
            "calculate_shipping_rates",
            "check_pincode_serviceability",
            "estimate_transit_time",
            "check_item_customs_compliance",
            "calculate_volumetric_weight",
            "find_nearest_branch",
            "get_shipment_tracking",
        ]
        self._sessions = SharedSessionStore("website_assistant", WebsiteAssistantSession)

    def get_or_create_session(self, session_id: str) -> WebsiteAssistantSession:
        return self._sessions.get_or_create(session_id)

    def hydrate_session(self, session_id: str, history: List[Dict[str, str]]) -> WebsiteAssistantSession:
        """Seed this session's history from durable storage and sync to Redis."""
        session = WebsiteAssistantSession(session_id)
        session.history = list(history)
        self._sessions.save(session_id, session)
        return session

    def get_session_history(self, session_id: str) -> List[Dict[str, str]]:
        """Return a copy of this session's current in-memory history.

        Used by the caller to find which turns `chat()` actually appended
        (sanitized user message, and — only on success — the assistant
        reply) so only those get persisted, never a reconstructed/fabricated
        turn.
        """
        session = self._sessions.get(session_id)
        return list(session.history) if session else []

    async def chat(
        self,
        message: str,
        session_id: str = "default_session",
        user_metadata: Optional[Dict[str, Any]] = None,
        tenant_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Process user message, retrieve RAG context, execute tools if required, and generate response."""
        effective_tenant_id = tenant_id if tenant_id is not None else (
            user_metadata.get("tenant_id") if isinstance(user_metadata, dict) else None
        )
        session = self.get_or_create_session(session_id)
        try:
            return await self._chat_inner(
                message=message,
                session_id=session_id,
                session=session,
                user_metadata=user_metadata,
                effective_tenant_id=effective_tenant_id,
            )
        finally:
            self._sessions.save(session_id, session)

    async def _chat_inner(
        self,
        *,
        message: str,
        session_id: str,
        session: WebsiteAssistantSession,
        user_metadata: Optional[Dict[str, Any]],
        effective_tenant_id: Optional[int],
    ) -> Dict[str, Any]:

        # 1. Guardrail input sanitization
        clean_input, injection_flags = guardrail_engine.sanitize_input(message)
        session.add_message("user", clean_input)

        # 2. Check for human escalation trigger
        escalation_analysis = escalation_manager.analyze_sentiment_and_triggers(session.history)
        if escalation_analysis["should_escalate"]:
            ticket = await escalation_manager.create_escalation_ticket(
                messages=session.history,
                customer_name=user_metadata.get("name") if user_metadata else None,
                category="HUMAN_HANDOFF",
                custom_reason=escalation_analysis.get("reason"),
                tenant_id=effective_tenant_id,
            )
            response_text = (
                f"🚨 **Connecting you with a Senior UniEx Support Specialist**\n\n"
                f"I have raised an escalation ticket for you (**Ticket ID: `{ticket.ticket_id}`**).\n"
                f"- **Status**: Priority Live Queue\n"
                f"- **Reason**: {ticket.issue_summary}\n"
                f"- **Estimated Wait Time**: Under 2 minutes\n\n"
                f"A team member will join this conversation shortly. You may also reach us directly at **+91 1800 209 8899**."
            )
            session.add_message("assistant", response_text)
            return {
                "response": response_text,
                "session_id": session_id,
                "escalated": True,
                "escalation_ticket": ticket.model_dump(),
                "tool_results": [],
                "sources": [],
            }

        # 3. Autonomous intent & tool dispatch detection
        tool_results: List[Dict[str, Any]] = []
        lower_msg = clean_input.lower()

        # Parse dimensions (cm, mm, inches, meters, mixed) & weight cleanly
        parsed_dims = parse_dimensions_and_units(clean_input)
        parsed_cyl = parse_cylinder_dimensions(clean_input)
        incomplete_dims = has_incomplete_dimensions(clean_input)
        weight_match = re.search(r"(-?\d+(?:\.\d+)?)\s*(?:kg|kilos|kilograms?)", lower_msg)
        parsed_weight = float(weight_match.group(1)) if weight_match else None

        is_rate_query = any(w in lower_msg for w in ["rate", "quote", "cost", "price", "how much"]) and any(
            c in lower_msg for c in ["usa", "united states", "uk", "united kingdom", "uae", "emirates", "dubai", "canada", "germany", "australia", "singapore"]
        )

        if parsed_dims and "error" in parsed_dims:
            err_msg = parsed_dims["error"]
            session.add_message("assistant", err_msg)
            return {
                "response": err_msg,
                "session_id": session_id,
                "escalated": False,
                "tool_results": [],
                "sources": [],
            }
        if parsed_cyl and "error" in parsed_cyl:
            err_msg = parsed_cyl["error"]
            session.add_message("assistant", err_msg)
            return {
                "response": err_msg,
                "session_id": session_id,
                "escalated": False,
                "tool_results": [],
                "sources": [],
            }
        if incomplete_dims and any(w in lower_msg for w in ["volumetric", "chargeable", "dimensional", "box", "weight"]):
            dim_pair, unit = incomplete_dims
            if dim_pair == "INVALID":
                err_msg = unit
            else:
                err_msg = (
                    f"To calculate the volumetric weight accurately, I need all three dimensions "
                    f"(Length × Width × Height). You shared **{dim_pair}** — what is the height (in {unit})?"
                )
            session.add_message("assistant", err_msg)
            return {
                "response": err_msg,
                "session_id": session_id,
                "escalated": False,
                "tool_results": [],
                "sources": [],
            }
        if parsed_weight is not None and (parsed_weight < 0 or (parsed_weight == 0 and is_rate_query)):
            err_msg = "Package weight must be greater than 0 kg. Please share a valid positive weight."
            session.add_message("assistant", err_msg)
            return {
                "response": err_msg,
                "session_id": session_id,
                "escalated": False,
                "tool_results": [],
                "sources": [],
            }

        if re.search(r"\b(?:royal\s+mail|india\s+post|speed\s+post|bluedart|delhivery|dtdc)\b", lower_msg):
            err_msg = (
                "Sorry, UniEx Express only quotes and ships via our supported international partner carriers "
                "(DHL, FedEx, UPS, Atlantic, and Aramex) — we do not provide rate cards for Royal Mail or India Post."
            )
            session.add_message("assistant", err_msg)
            return {
                "response": err_msg,
                "session_id": session_id,
                "escalated": False,
                "tool_results": [],
                "sources": [],
            }

        # Deterministic cylindrical calculation (avoids LLM arithmetic errors)
        cyl_result: Optional[Dict[str, Any]] = None
        if parsed_cyl and "error" not in parsed_cyl:
            cyl_result = calculate_cylindrical_volumetric_weight(
                length_cm=parsed_cyl["length_cm"],
                diameter_cm=parsed_cyl["diameter_cm"],
                actual_weight_kg=parsed_weight if parsed_weight is not None else 0.0,
            )
            tool_results.append({
                "tool_name": "calculate_volumetric_weight",
                "success": True,
                "result": cyl_result,
            })

        # Volumetric weight check (runs whenever dimensions are given with volumetric keywords
        # or dimensions are given without a shipping rate country)
        if parsed_dims and ("error" not in parsed_dims) and (
            any(w in lower_msg for w in ["volumetric", "dimensional", "chargeable", "volume", "cft", "divisor"])
            or not is_rate_query
        ):
            vol_res = await tool_registry.execute_tool(
                "calculate_volumetric_weight",
                {
                    "length_cm": parsed_dims["length_cm"],
                    "width_cm": parsed_dims["width_cm"],
                    "height_cm": parsed_dims["height_cm"],
                    "actual_weight_kg": parsed_weight if parsed_weight is not None else 0.0,
                    "unit": "cm",
                },
            )
            if vol_res.get("success"):
                tool_results.append(vol_res)

        # Rate check extraction: e.g. "rate to USA for 2.5 kg"
        if is_rate_query:
            weight = parsed_weight if parsed_weight is not None else 1.0

            # Extract destination
            dest = "United States"
            if "uk" in lower_msg or "united kingdom" in lower_msg:
                dest = "United Kingdom"
            elif "uae" in lower_msg or "emirates" in lower_msg or "dubai" in lower_msg:
                dest = "United Arab Emirates"
            elif "canada" in lower_msg:
                dest = "Canada"
            elif "germany" in lower_msg:
                dest = "Germany"
            elif "australia" in lower_msg:
                dest = "Australia"
            elif "singapore" in lower_msg:
                dest = "Singapore"

            l = parsed_dims["length_cm"] if parsed_dims else None
            w = parsed_dims["width_cm"] if parsed_dims else None
            h = parsed_dims["height_cm"] if parsed_dims else None

            pricing_args: Dict[str, Any] = {
                "destination_country": dest,
                "weight_kg": weight,
                "length_cm": l,
                "width_cm": w,
                "height_cm": h,
            }
            if effective_tenant_id is not None:
                pricing_args["tenant_id"] = effective_tenant_id
            pricing_res = await tool_registry.execute_tool(
                "calculate_shipping_rates",
                pricing_args,
            )
            if pricing_res.get("success"):
                tool_results.append(pricing_res)

        # Customs check
        if any(w in lower_msg for w in ["can i send", "allowed", "prohibited", "medicine", "battery", "perfume", "food", "pickle", "laptop"]):
            customs_res = await tool_registry.execute_tool(
                "check_item_customs_compliance",
                {"item_description": clean_input}
            )
            if customs_res.get("success"):
                tool_results.append(customs_res)

        # Branch locator (scoped to caller's tenant so another tenant's branches never leak)
        if any(w in lower_msg for w in ["branch", "office", "hub", "location", "address in"]):
            city_match = next((c for c in ["mumbai", "delhi", "bengaluru", "bangalore", "chennai", "hyderabad", "pune"] if c in lower_msg), "Mumbai")
            branch_args: Dict[str, Any] = {"city_or_pincode": city_match}
            if effective_tenant_id is not None:
                branch_args["tenant_id"] = int(effective_tenant_id)
            branch_res = await tool_registry.execute_tool("find_nearest_branch", branch_args)
            if branch_res.get("success"):
                tool_results.append(branch_res)

        # Grounded shipment tracking: tracking answers MUST come strictly from
        # `get_shipment_tracking` tool output, never from LLM guesses or mock text.
        ref_match = re.search(r"\b((?:BK|UNX|ICMS|AWB)-[A-Z0-9-]+)\b", clean_input, re.IGNORECASE)
        is_tracking_query = bool(
            re.search(
                r"\b(?:track(?:ing)?|where\s+is\s+my\s+(?:parcel|package|shipment|order)|shipment\s+status|awb\s+status)\b",
                lower_msg,
            )
            or (ref_match and any(w in lower_msg for w in ("status", "where", "track", "deliver", "awb", "checkpoint", "eta")))
        )
        if is_tracking_query:
            tracking_ref = ref_match.group(1).upper() if ref_match else None
            if not tracking_ref:
                num_ref = re.search(r"\b(\d{8,14})\b", clean_input)
                tracking_ref = num_ref.group(1) if num_ref else None
            if not tracking_ref:
                ask_msg = (
                    "Please share your Booking Number (e.g., `BK-...`) or AWB number so I can look up "
                    "the real-time status from our tracking records."
                )
                session.add_message("assistant", ask_msg)
                return {
                    "response": ask_msg,
                    "session_id": session_id,
                    "escalated": False,
                    "tool_results": [],
                    "sources": [],
                }
            uid = user_metadata.get("user_id") if isinstance(user_metadata, dict) else None
            track_res = await tool_registry.execute_tool(
                "get_shipment_tracking",
                {
                    "reference": tracking_ref,
                    "tenant_id": effective_tenant_id if effective_tenant_id is not None else 1,
                    "user_id": uid,
                },
            )
            tool_results.append(track_res)
            tdata = track_res.get("result") or {}
            if not track_res.get("success") or not tdata.get("found"):
                track_reply = f"I couldn't find a shipment matching '{tracking_ref}' in our tracking records — could you double-check the booking or AWB number?"
            else:
                parts = [f"Tracking `{tdata.get('booking_number') or tracking_ref}` — Status: **{tdata['status']}**"]
                if tdata.get("courier_name"):
                    parts.append(f"Courier: {tdata['courier_name']}")
                if tdata.get("destination_country"):
                    parts.append(f"Destination: {tdata['destination_country']}")
                if tdata.get("is_delivered") and tdata.get("delivered_at"):
                    parts.append(f"Delivered: {tdata['delivered_at']}")
                elif tdata.get("estimated_days"):
                    parts.append(f"Estimated transit: {tdata['estimated_days']}")
                latest_ev = tdata.get("latest_event")
                if latest_ev:
                    ev_loc = latest_ev.get("location") or ""
                    ev_desc = latest_ev.get("description") or latest_ev.get("status") or ""
                    ev_txt = f"{ev_loc} ({ev_desc})" if ev_loc and ev_desc else (ev_loc or ev_desc)
                    if ev_txt:
                        parts.append(f"Latest checkpoint: {ev_txt}")
                track_reply = " | ".join(parts)
            safe_track = guardrail_engine.sanitize_output(track_reply)
            session.add_message("assistant", safe_track)
            return {
                "response": safe_track,
                "session_id": session_id,
                "escalated": False,
                "tool_results": tool_results,
                "sources": [],
            }

        # Pincode check
        pin_match = re.search(r"\b([1-9][0-9]{5})\b", lower_msg)
        if pin_match and any(w in lower_msg for w in ["pickup", "serviceable", "service", "available"]):
            pin_res = await tool_registry.execute_tool(
                "check_pincode_serviceability",
                {"origin_pincode": pin_match.group(1)}
            )
            if pin_res.get("success"):
                tool_results.append(pin_res)

        # 4. RAG Knowledge Base Retrieval (strictly scoped to caller's tenant)
        retrieval_results = await retriever.retrieve(
            query=clean_input,
            top_k=3,
            tenant_id=int(effective_tenant_id) if effective_tenant_id is not None else None,
        )
        context_str = retriever.format_context_for_prompt(retrieval_results)

        # 5. Build prompt with context and tool outputs
        effective_system_prompt = self.system_prompt
        if context_str:
            effective_system_prompt += f"\n\n### RETRIEVED KNOWLEDGE CONTEXT:\n{context_str}"

        if tool_results:
            tools_json = json.dumps([t["result"] for t in tool_results], indent=2)
            effective_system_prompt += f"\n\n### REAL-TIME VERIFIED TOOL OUTPUTS:\n{tools_json}"

        # 6. Call LLM
        llm_resp = await llm_client.generate_response(
            messages=session.history,
            system_prompt=effective_system_prompt,
            temperature=0.3,
        )

        final_text = str(llm_resp)

        # Inject canonical carrier billing/rounding rules when asked about rounding or slabs
        if re.search(r"\bround(?:ed|ing)?\b|\bslab\b|\bincrement", lower_msg) and any(
            w in lower_msg for w in ["weight", "kg", "volumetric", "chargeable", "billed", "billing"]
        ):
            rounding_note = (
                "📏 **Authoritative UniEx Chargeable Weight & Carrier Rounding Policy**\n"
                "- **Chargeable Weight**: Higher of Actual Weight and Volumetric Weight (`(L × W × H in cm) / 5000`).\n"
                "- **DHL Express**: Rounds **up** to the next **0.5 kg** increment up to **20.0 kg** (e.g., `3.12 kg → 3.5 kg`), "
                "and to the next **1.0 kg** increment between **20.0 kg and 30.0 kg**; shipments **above 30.0 kg** are billed continuously per kg (e.g., `31.2 kg → 31.2 kg`).\n"
                "- **Atlantic Courier**: Billed continuously per kg with a **0.5 kg** minimum."
            )
            final_text = rounding_note
        elif cyl_result is not None:
            cyl_block = (
                f"📦 **Cylindrical Package Calculation (Length {cyl_result['length_cm']} cm, Diameter {cyl_result['diameter_cm']} cm, Radius {cyl_result['radius_cm']} cm)**\n"
                f"- **Geometric Cylinder Volume** (`π × r² × L`): `{cyl_result['cylinder_volume_cubic_cm']:,.2f} cm³`\n"
                f"- **Geometric Volumetric Weight** (`÷ 5000`): **`{cyl_result['cylinder_volumetric_weight_kg']} kg`**\n"
                f"- **Carrier Bounding-Box Volumetric Weight** (`L × D × D ÷ 5000`, if packed/measured as a rectangular carton): `{cyl_result['bounding_cuboid_volumetric_weight_kg']} kg`"
            )
            final_text = cyl_block
        else:
            # Enrich formatted text if pricing or volumetric tool executed
            for tr in tool_results:
                if tr.get("tool_name") == "calculate_volumetric_weight" and tr.get("result") and "error" not in tr["result"]:
                    vr = tr["result"]
                    vol_str = str(vr["volumetric_weight_kg"])
                    if vol_str not in final_text:
                        vol_block = (
                            f"📦 **Volumetric Weight Breakdown ({vr['dimensions_cm']}, IATA divisor 5000)**\n"
                            f"- Actual Weight: {vr['actual_weight_kg']} kg\n"
                            f"- Volumetric Weight: {vr['volumetric_weight_kg']} kg\n"
                            f"- **Chargeable Weight**: {vr['chargeable_weight_kg']} kg\n"
                            f"- Billing Note: {vr['billing_policy_note']}"
                        )
                        final_text = f"{vol_block}\n\n{final_text}" if final_text else vol_block
                if tr.get("tool_name") == "calculate_shipping_rates" and tr.get("result"):
                    res = tr["result"]
                    options = res.get("all_carrier_options", [])
                    if options and "Cheapest Courier" not in final_text and "Recommended" not in final_text:
                        opt_lines = "\n".join(
                            f"- **{o['courier']} ({o['service']})**: ₹{o['total_inr']:,.2f} | ⏱️ {o['estimated_days']}"
                            for o in options
                        )
                        rates_block = (
                            f"💰 **Live Shipping Rates for {res['destination_country']} ({res['chargeable_weight_kg']} kg)**\n\n"
                            f"{opt_lines}\n\n"
                            f"*Rates include all-in freight, fuel surcharge, and 18% GST.*\n\n"
                            f"👉 Would you like to **Book a Free Doorstep Pickup** for this shipment?"
                        )
                        llm_body = final_text.strip()
                        final_text = f"{rates_block}\n\n{llm_body}" if llm_body else rates_block

        # Guard authoritative insurance & customs duty facts if user asserts or asks about them
        if any(k in lower_msg for k in ["insurance", "insured", "liability", "coverage"]) and "1.5%" not in final_text:
            ins_note = (
                "ℹ️ **Transit Insurance Policy:** UniEx provides basic transit liability up to "
                "**₹50,000** ($1,000 USD) per shipment; full/unlimited free insurance is not included. "
                "Optional enhanced coverage is available at **1.5% of declared invoice value** (up to ₹10,00,000)."
            )
            final_text = f"{ins_note}\n\n{final_text}" if final_text else ins_note
        if any(k in lower_msg for k in ["customs", "duty", "duties", "import tax", "ddp", "dap"]) and "dap" not in lower_msg and "DAP" not in final_text:
            duty_note = (
                "ℹ️ **Customs Duty Policy (DAP/DDU):** Standard UniEx shipments travel under **DAP (Delivered at Place)** "
                "terms — destination customs duties and import VAT are NOT included or zero-rated and are payable by the receiver upon delivery."
            )
            final_text = f"{duty_note}\n\n{final_text}" if final_text else duty_note

        # 7. Apply output guardrails
        verification = guardrail_engine.verify_against_facts(
            final_text,
            tool_results=tool_results,
            retrieved_context=context_str,
        )
        safe_response = verification["sanitized_response"]
        session.add_message("assistant", safe_response)

        return {
            "response": safe_response,
            "session_id": session_id,
            "escalated": False,
            # Full {tool_name, success, result} objects, not just the inner
            # result — callers (app/services/ai_assistant_service.py) need
            # tool_name/success to write an honest audit record of which
            # tools actually ran and whether they succeeded.
            "tool_results": tool_results,
            "sources": [r.to_dict() for r in retrieval_results],
        }


website_assistant_agent = WebsiteAssistantAgent()
