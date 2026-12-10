"""
Unified LLM Client abstraction supporting Google Gemini, OpenAI, Anthropic, Local LLMs, and Mock fallback.
"""

import asyncio
import contextvars
import os
import json
import logging
import re
import time
from typing import List, Dict, Any, Optional, Tuple
import httpx

from app.ai.config import ai_settings
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.cost_tracker import CostTracker
from app.core.config import settings as core_settings

_CURRENT_AI_TENANT_ID: contextvars.ContextVar[Optional[int]] = contextvars.ContextVar(
    "current_ai_tenant_id",
    default=None,
)


def set_ai_tenant_context(tenant_id: Optional[int]):
    """Bind tenant_id for automatic LLM usage attribution and budget isolation."""
    return _CURRENT_AI_TENANT_ID.set(tenant_id)


def reset_ai_tenant_context(token) -> None:
    _CURRENT_AI_TENANT_ID.reset(token)


def get_ai_tenant_context() -> Optional[int]:
    return _CURRENT_AI_TENANT_ID.get()

logger = logging.getLogger("icms.ai.llm_client")

_RETRYABLE_STATUS_CODES = frozenset({429, 502, 503, 504})
_FAILOVER_STATUS_CODES = frozenset({402, 429, 502, 503, 504})


def _emit_critical_ops_alert(event_type: str, detail: str) -> None:
    """Emit structured critical ops alert for billing/quota exhaustion or provider failure."""
    logger.critical("[ALERT][LLM:%s] %s", event_type, detail)


class LLMProviderError(Exception):
    """Raised when the configured real provider fails to answer.

    Previously any exception here was swallowed and silently replaced with
    `_generate_mock_response()`'s hardcoded canned text — a customer asking
    about a real shipment could get a fabricated answer with no indication it
    wasn't from a real model (see UNIEX_AI_INTEGRATION_AUDIT.md §2.7). This
    carries enough detail for server-side logging while the caller decides
    what safe, explicit "unavailable" message to show the user — it must
    never be shown to the user verbatim (it may contain upstream error text).
    """

    def __init__(self, provider: str, detail: str):
        self.provider = provider
        self.detail = detail
        super().__init__(f"{provider} provider call failed: {detail}")


class LLMResponse:
    def __init__(
        self,
        content: Optional[str],
        model: str,
        provider: str,
        tool_calls: Optional[List[Dict[str, Any]]] = None,
        raw: Optional[Any] = None,
        usage: Optional[Dict[str, int]] = None,
        cost_inr: float = 0.0,
    ):
        self.content = "" if content is None else str(content)
        self.model = model
        self.provider = provider
        self.tool_calls = tool_calls or []
        self.raw = raw
        self.usage = usage or {}
        self.cost_inr = cost_inr

    def __str__(self):
        return self.content or ""


class LLMClient:
    def __init__(self, provider: Optional[str] = None):
        self.provider = provider or ai_settings.LLM_PROVIDER
        self.gemini_key = ai_settings.GEMINI_API_KEY or core_settings.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY")
        self.openai_key = ai_settings.OPENAI_API_KEY or core_settings.OPENAI_API_KEY or os.getenv("OPENAI_API_KEY")
        self.anthropic_key = ai_settings.ANTHROPIC_API_KEY or core_settings.ANTHROPIC_API_KEY or os.getenv("ANTHROPIC_API_KEY")

    async def _invoke_provider(
        self,
        provider: str,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        temperature: float,
        max_tokens: int,
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        if provider == "gemini":
            if not self.gemini_key:
                raise LLMProviderError("gemini", "GEMINI_API_KEY is not configured.")
            return await self._call_gemini(messages, system_prompt, temperature, max_tokens, tools)
        if provider == "openai":
            if not self.openai_key:
                raise LLMProviderError("openai", "OPENAI_API_KEY is not configured.")
            return await self._call_openai(messages, system_prompt, temperature, max_tokens, tools)
        if provider == "anthropic":
            if not self.anthropic_key:
                raise LLMProviderError("anthropic", "ANTHROPIC_API_KEY is not configured.")
            return await self._call_anthropic(messages, system_prompt, temperature, max_tokens, tools)
        if provider == "local":
            return await self._call_local(messages, system_prompt, temperature, max_tokens, tools)
        raise LLMProviderError(provider, f"Unknown LLM_PROVIDER '{provider}'.")

    def _fallback_provider(self, primary: str) -> Optional[str]:
        fb = (getattr(ai_settings, "LLM_FALLBACK_PROVIDER", None) or os.getenv("LLM_FALLBACK_PROVIDER") or "").strip().lower()
        if not fb or fb == primary:
            return None
        if fb == "gemini" and not self.gemini_key:
            return None
        if fb == "openai" and not self.openai_key:
            return None
        if fb == "anthropic" and not self.anthropic_key:
            return None
        return fb

    async def generate_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str] = None,
        temperature: float = 0.3,
        max_tokens: int = 1500,
        tools: Optional[List[Dict[str, Any]]] = None,
        tenant_id: Optional[int] = None,
    ) -> LLMResponse:
        """Generate a response using the configured provider with quota alerting and bounded failover.

        `LLM_PROVIDER=mock` is a deliberate, explicit dev/test configuration —
        blocked in production (`settings.is_production`). Any other configured provider
        is real: enforces per-tenant/global AI budget limits before calling, and if
        retries exhaust or quota returns HTTP 402, attempts `LLM_FALLBACK_PROVIDER`;
        if no backup succeeds, raises `LLMProviderError`.
        """
        provider = self.provider.lower()
        effective_tenant_id = tenant_id if tenant_id is not None else get_ai_tenant_context()

        from app.core.feature_flags import is_global_ai_enabled
        if not is_global_ai_enabled():
            raise LLMProviderError(provider, "AI capabilities are disabled globally via kill switch.")

        if provider == "mock":
            env_name = (getattr(core_settings, "ENV", "development") or "development").strip().lower()
            if (
                core_settings.is_production
                or env_name == "staging"
                or not getattr(core_settings, "AI_ALLOW_MOCK_PROVIDER", True)
            ):
                raise LLMProviderError("mock", f"Mock LLM provider cannot be used in {env_name} or when disabled.")
            return self._generate_mock_response(messages, system_prompt, tools)

        if not AICircuitBreaker.check_budget_available(tenant_id=effective_tenant_id):
            _emit_critical_ops_alert(
                "BUDGET_CIRCUIT_OPEN",
                f"provider={provider} tenant_id={effective_tenant_id} daily budget exceeded",
            )
            raise LLMProviderError(provider, "AI daily budget limit exceeded (circuit breaker open).")

        started = time.monotonic()
        try:
            resp = await self._invoke_provider(provider, messages, system_prompt, temperature, max_tokens, tools)
            return self._record_telemetry(resp, started, tenant_id=effective_tenant_id)
        except Exception as primary_exc:
            status_code = getattr(getattr(primary_exc, "response", None), "status_code", None)
            if status_code == 402:
                _emit_critical_ops_alert("QUOTA_402", f"Primary provider '{provider}' returned HTTP 402 Payment Required")
            else:
                logger.error("%s provider call failed: %s", provider, primary_exc, exc_info=True)

            fb = self._fallback_provider(provider)
            if fb:
                logger.warning("[LLM] Failing over from primary=%s to fallback=%s", provider, fb)
                try:
                    fb_started = time.monotonic()
                    fb_resp = await self._invoke_provider(fb, messages, system_prompt, temperature, max_tokens, tools)
                    return self._record_telemetry(fb_resp, fb_started, tenant_id=effective_tenant_id)
                except Exception as fb_exc:
                    _emit_critical_ops_alert("FAILOVER_FAILED", f"primary={provider} fallback={fb} err={fb_exc}")
                    raise LLMProviderError(provider, f"{primary_exc}; fallback {fb} also failed: {fb_exc}") from fb_exc

            raise LLMProviderError(provider, str(primary_exc)) from primary_exc

    async def _post_with_retry(
        self,
        url: str,
        *,
        json_payload: Dict[str, Any],
        headers: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        """Execute outbound LLM POST bounded by both per-attempt timeout and total retry wall-clock budget."""
        per_attempt = float(getattr(ai_settings, "LLM_TIMEOUT_SECONDS", 12.0) or 12.0)
        max_total = float(getattr(ai_settings, "LLM_MAX_TOTAL_SECONDS", 20.0) or 20.0)
        max_retries = max(0, int(getattr(ai_settings, "LLM_MAX_RETRIES", 2)))
        base_delay = max(0.0, float(getattr(ai_settings, "LLM_RETRY_BASE_SECONDS", 0.5)))
        deadline = time.monotonic() + max_total

        async with httpx.AsyncClient(timeout=min(per_attempt, max_total)) as client:
            for attempt in range(max_retries + 1):
                remaining = deadline - time.monotonic()
                if remaining <= 0.05:
                    raise httpx.TimeoutException(f"LLM total retry wall-clock budget ({max_total}s) exceeded")
                try:
                    res = await client.post(url, json=json_payload, headers=headers)
                    if res.status_code == 402:
                        res.raise_for_status()
                    if res.status_code in _RETRYABLE_STATUS_CODES and attempt < max_retries:
                        retry_after_hdr = res.headers.get("Retry-After") if res.headers else None
                        delay = base_delay * (2 ** attempt)
                        if retry_after_hdr:
                            try:
                                delay = min(float(retry_after_hdr), 5.0)
                            except ValueError:
                                pass
                        rem_after = deadline - time.monotonic()
                        if delay >= rem_after:
                            res.raise_for_status()
                        logger.warning(
                            "[LLM] Transient HTTP %s on attempt %s/%s; retrying in %.2fs",
                            res.status_code,
                            attempt + 1,
                            max_retries + 1,
                            delay,
                        )
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    res.raise_for_status()
                    return res.json()
                except (httpx.TimeoutException, httpx.ConnectError) as exc:
                    rem_after = deadline - time.monotonic()
                    if attempt < max_retries and rem_after > 0.15:
                        delay = min(base_delay * (2 ** attempt), max(0.0, rem_after - 0.15))
                        logger.warning(
                            "[LLM] %s on attempt %s/%s; retrying in %.2fs",
                            type(exc).__name__,
                            attempt + 1,
                            max_retries + 1,
                            delay,
                        )
                        if delay > 0:
                            await asyncio.sleep(delay)
                        continue
                    raise
        raise RuntimeError("Unreachable retry loop exit")

    @staticmethod
    def _extract_tokens(provider: str, raw: Any) -> Tuple[int, int]:
        if not isinstance(raw, dict):
            return 0, 0
        if provider == "gemini":
            meta = raw.get("usageMetadata") or {}
            return int(meta.get("promptTokenCount") or 0), int(meta.get("candidatesTokenCount") or 0)
        if provider == "anthropic":
            usage = raw.get("usage") or {}
            return int(usage.get("input_tokens") or 0), int(usage.get("output_tokens") or 0)
        usage = raw.get("usage") or {}
        return int(usage.get("prompt_tokens") or 0), int(usage.get("completion_tokens") or 0)

    def _record_telemetry(
        self,
        resp: LLMResponse,
        started: float,
        tenant_id: Optional[int] = None,
    ) -> LLMResponse:
        prompt_tokens, completion_tokens = self._extract_tokens(resp.provider, resp.raw)
        cost_inr = 0.0
        if prompt_tokens > 0 or completion_tokens > 0:
            cost_inr = CostTracker.record_usage(
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                agent_name=resp.provider,
                tenant_id=tenant_id,
                model=resp.model,
            )
            AICircuitBreaker.check_budget_available(tenant_id=tenant_id)
        resp.usage = {
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
        }
        resp.cost_inr = cost_inr
        latency_ms = round((time.monotonic() - started) * 1000.0, 1)
        logger.info(
            "[LLM] tenant_id=%s provider=%s model=%s prompt_tokens=%s completion_tokens=%s cost_inr=%.6f latency_ms=%.1f",
            tenant_id,
            resp.provider,
            resp.model,
            prompt_tokens,
            completion_tokens,
            cost_inr,
            latency_ms,
        )
        return resp

    async def _call_gemini(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        temperature: float,
        max_tokens: int,
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{ai_settings.GEMINI_MODEL}:generateContent"
        headers = {
            "x-goog-api-key": self.gemini_key,
            "Content-Type": "application/json",
        }
        contents = []
        for m in messages:
            role = "user" if m["role"] in ["user", "system"] else "model"
            contents.append({"role": role, "parts": [{"text": m["content"]}]})

        payload = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            }
        }
        if system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}

        data = await self._post_with_retry(url, json_payload=payload, headers=headers)
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return LLMResponse(content=text, model=ai_settings.GEMINI_MODEL, provider="gemini", raw=data)

    async def _call_openai(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        temperature: float,
        max_tokens: int,
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        url = ai_settings.OPENAI_BASE_URL.rstrip("/") + "/chat/completions"
        formatted_messages = []
        if system_prompt:
            formatted_messages.append({"role": "system", "content": system_prompt})
        formatted_messages.extend(messages)

        effective_max_tokens = max_tokens
        if "openrouter" in ai_settings.OPENAI_BASE_URL.lower() and (
            ai_settings.OPENAI_MODEL == "openrouter/free" or ai_settings.OPENAI_MODEL.endswith(":free")
        ):
            effective_max_tokens = max(max_tokens, 300)

        payload = {
            "model": ai_settings.OPENAI_MODEL,
            "messages": formatted_messages,
            "temperature": temperature,
            "max_tokens": effective_max_tokens,
        }

        headers = {
            "Authorization": f"Bearer {self.openai_key}",
            "Content-Type": "application/json",
        }

        data = await self._post_with_retry(url, json_payload=payload, headers=headers)
        msg = data["choices"][0].get("message") or {}
        content = msg.get("content") or ""
        return LLMResponse(content=content, model=ai_settings.OPENAI_MODEL, provider="openai", raw=data)

    async def _call_anthropic(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        temperature: float,
        max_tokens: int,
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        url = "https://api.anthropic.com/v1/messages"
        payload = {
            "model": ai_settings.ANTHROPIC_MODEL,
            "messages": [m for m in messages if m["role"] != "system"],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        if system_prompt:
            payload["system"] = system_prompt

        headers = {
            "x-api-key": self.anthropic_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }

        data = await self._post_with_retry(url, json_payload=payload, headers=headers)
        content = data["content"][0]["text"]
        return LLMResponse(content=content, model=ai_settings.ANTHROPIC_MODEL, provider="anthropic", raw=data)

    async def _call_local(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        temperature: float,
        max_tokens: int,
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        url = f"{ai_settings.LOCAL_LLM_URL}/chat/completions"
        formatted_messages = []
        if system_prompt:
            formatted_messages.append({"role": "system", "content": system_prompt})
        formatted_messages.extend(messages)

        payload = {
            "model": "llama3",
            "messages": formatted_messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }

        data = await self._post_with_retry(url, json_payload=payload)
        content = data["choices"][0]["message"].get("content", "")
        return LLMResponse(content=content, model="local-llama", provider="local", raw=data)

    def _generate_mock_response(
        self,
        messages: List[Dict[str, str]],
        system_prompt: Optional[str],
        tools: Optional[List[Dict[str, Any]]],
    ) -> LLMResponse:
        """High-fidelity conversational mock generator that reasons using retrieved context and message history."""
        last_user_msg = ""
        for m in reversed(messages):
            if m["role"] == "user":
                last_user_msg = m["content"]
                break

        query = last_user_msg.lower()

        # Check if system prompt contains RAG retrieved context
        rag_context = ""
        if system_prompt and "RETRIEVED KNOWLEDGE CONTEXT" in system_prompt:
            rag_context = system_prompt.split("RETRIEVED KNOWLEDGE CONTEXT")[-1]

        # Conversational matching
        if any(w in query for w in ["hi", "hello", "hey", "good morning", "good evening"]):
            text = (
                "Hello! Welcome to **UniEx Express International Courier**. ✈️📦\n\n"
                "I am your AI Assistant. How can I assist you today?\n"
                "- 💰 **Get Instant Shipping Rates** (DHL, FedEx, UPS, Atlantic)\n"
                "- 📍 **Check Pincode Serviceability & Branches**\n"
                "- 📦 **Track an Existing Shipment**\n"
                "- 🚫 **Verify Prohibited / Customs Items**\n"
                "- 📅 **Book a Doorstep Pickup**"
            )
        elif "rate" in query or "quote" in query or "cost" in query or "price" in query or "how much" in query:
            text = (
                "I can help you calculate the exact shipping rates! 💰\n\n"
                "To get the best rate across **DHL, FedEx, UPS, and Atlantic**, please provide:\n"
                "1. **Destination Country** (e.g., USA, UK, UAE, Canada, Germany)\n"
                "2. **Package Weight** (in kg)\n"
                "3. **Dimensions** (Length × Width × Height in cm, if volumetric)\n"
                "4. **Sender Pincode** (in India)\n\n"
                "Or simply type: `Calculate rate for 2.5 kg parcel from Mumbai to USA`."
            )
        elif "track" in query or "status" in query or "where is my" in query or "awb" in query:
            text = (
                "Shipment tracking must be checked against live tracking records via the tracking tool. "
                "Please provide your Booking Number (e.g., `BK-...`) or AWB number to run a real lookup."
            )
        elif "prohibit" in query or "allow" in query or "battery" in query or "liquid" in query or "medicine" in query or "customs" in query:
            text = (
                "📋 **UniEx Customs & Prohibited Goods Guidelines**\n\n"
                "**Strictly Prohibited Items:**\n"
                "- ❌ Loose lithium batteries / power banks without device certification\n"
                "- ❌ Flammable liquids, perfumes, aerosols, and explosive materials\n"
                "- ❌ Currency notes, negotiable instruments, precious bullion\n"
                "- ❌ Unlabeled chemicals or narcotics\n\n"
                "**Permitted with Documentation (KYC & Doctor Prescription):**\n"
                "- ✅ Commercial samples & branded garments\n"
                "- ✅ Personal medicines (requires Doctor Prescription + Original Purchase Invoice)\n"
                "- ✅ Homemade snacks & non-perishable foods (packaged with commercial labeling)\n\n"
                "Would you like to verify a specific item or destination country customs rules?"
            )
        elif "volumetric" in query or "dimension" in query or "formula" in query:
            text = (
                "📐 **Volumetric (Dimensional) Weight Calculation**\n\n"
                "International couriers charge based on the **higher** of actual weight and volumetric weight.\n\n"
                "**Formula:**\n"
                "$$\\text{Volumetric Weight (kg)} = \\frac{\\text{Length (cm)} \\times \\text{Width (cm)} \\times \\text{Height (cm)}}{5000}$$\n\n"
                "*Example:* A box of 50cm × 40cm × 30cm = $60,000 / 5000 = \\mathbf{12.0\\text{ kg}}$. If the actual weight is 5 kg, billing is done on 12 kg."
            )
        elif "branch" in query or "office" in query or "location" in query or "hub" in query:
            text = (
                "📍 **UniEx Main Hubs & Branch Locations**\n\n"
                "1. **Mumbai Central HQ**: Unit 402, Logistics Park, Andheri East, Mumbai 400069 | 📞 +91 22 2830 1122\n"
                "2. **Bangalore Tech Hub**: 100 Ft Rd, Indiranagar, Bengaluru 560038 | 📞 +91 80 4123 8899\n"
                "3. **Delhi Cargo Hub**: IGI Cargo Terminal 2, New Delhi 110037 | 📞 +91 11 2565 4400\n"
                "4. **Chennai Express Centre**: Guindy Industrial Estate, Chennai 600032 | 📞 +91 44 2250 1100\n"
                "5. **Hyderabad Hub**: HITEC City Main Rd, Hyderabad 500081 | 📞 +91 40 6677 3322\n\n"
                "We provide **free doorstep pickup** across all serviceable metro pincodes!"
            )
        elif "pickup" in query or "schedule" in query:
            text = (
                "📦 **UniEx Doorstep Pickup Service**\n\n"
                "We offer hassle-free doorstep pickup with free packaging assistance.\n"
                "- **Same-day Pickup:** Book before 2:00 PM.\n"
                "- **Slots Available:** Morning (10:00 AM - 1:00 PM), Afternoon (2:00 PM - 5:00 PM), Evening (5:00 PM - 8:00 PM).\n\n"
                "To schedule, simply give your pickup address, preferred date/time slot, and approximate weight!"
            )
        elif "human" in query or "agent" in query or "representative" in query or "escalat" in query or "complaint" in query or "talk to person" in query:
            text = (
                "I can connect you with our human support team — please use the support escalation option "
                "so a real ticket reference is created."
            )
        else:
            if rag_context:
                text = (
                    f"Based on UniEx policies and operational data:\n\n"
                    f"{rag_context[:600]}...\n\n"
                    f"Let me know if you would like more details or if you need assistance with booking, rate calculation, or tracking!"
                )
            else:
                text = (
                    "Thank you for contacting **UniEx Courier Support**. 📦\n\n"
                    "I can assist you with rate quotations, international air freight, prohibited items verification, "
                    "live parcel tracking, and scheduling doorstep pickups.\n\n"
                    "How can I help you today?"
                )

        return LLMResponse(content=text, model="mock-uniex-ai", provider="mock")


llm_client = LLMClient()
