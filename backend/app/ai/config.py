"""
Configuration module for UniEx Conversational AI and RAG system.
"""

import os
from pathlib import Path
from typing import List, Optional
from pydantic_settings import BaseSettings

_BACKEND_ROOT = Path(__file__).resolve().parents[2]
_DEFAULT_VECTOR_STORE = str(_BACKEND_ROOT / "app" / "ai" / "rag" / "knowledge_store.json")


def resolve_vector_store_path(raw_path: Optional[str]) -> str:
    """Resolve VECTOR_STORE_PATH without duplicating `backend/backend/...` when CWD is `backend/`."""
    candidate = (raw_path or "").strip() or _DEFAULT_VECTOR_STORE
    p = Path(candidate)
    if p.is_absolute():
        return str(p)
    normalized = candidate.replace("\\", "/")
    if normalized.startswith("backend/"):
        normalized = normalized[len("backend/"):]
    return str(_BACKEND_ROOT / normalized)


class AIConfig(BaseSettings):
    # LLM Provider: "gemini", "openai", "anthropic", "local", or "mock" (default fallback)
    LLM_PROVIDER: str = "mock"
    GEMINI_API_KEY: Optional[str] = None
    OPENAI_API_KEY: Optional[str] = None
    ANTHROPIC_API_KEY: Optional[str] = None

    # Model names
    GEMINI_MODEL: str = "gemini-1.5-flash"
    OPENAI_MODEL: str = "gpt-4o-mini"
    # Base URL for the "openai" provider's chat-completions call. Defaults to
    # the real OpenAI API; set to an OpenAI-compatible gateway (e.g.
    # OpenRouter, Azure OpenAI, a self-hosted proxy) to route there instead.
    # Previously undeclared here: with `extra = "ignore"` below, a configured
    # OPENAI_BASE_URL in .env was silently dropped and every call went to
    # api.openai.com regardless — the same failure mode already documented for
    # TWILIO_SMS_FROM in app/core/config.py.
    OPENAI_BASE_URL: str = "https://api.openai.com/v1"
    ANTHROPIC_MODEL: str = "claude-3-5-sonnet-20241022"
    LOCAL_LLM_URL: str = "http://localhost:11434/v1"

    # Embedding settings
    EMBEDDING_PROVIDER: str = "local"  # "openai", "gemini", or "local"
    EMBEDDING_MODEL: str = "text-embedding-3-small"
    VECTOR_STORE_PATH: str = _DEFAULT_VECTOR_STORE

    # RAG parameters
    RAG_TOP_K: int = 4
    RAG_SIMILARITY_THRESHOLD: float = 0.25
    RAG_HYBRID_SEARCH: bool = True
    RAG_CHUNK_SIZE: int = 500
    RAG_CHUNK_OVERLAP: int = 50

    # Conversational Agent parameters.
    # Field name matches the real env var (AI_TEMPERATURE) — it was
    # previously declared as DEFAULT_TEMPERATURE, which pydantic-settings
    # never matches against an AI_TEMPERATURE env entry, so a configured
    # value was silently ignored.
    AI_TEMPERATURE: float = 0.3
    MAX_TOKENS: int = 1500
    MAX_HISTORY_TURNS: int = 10

    # HTTP & resilience parameters for outbound LLM provider calls.
    LLM_TIMEOUT_SECONDS: float = 12.0
    LLM_MAX_TOTAL_SECONDS: float = 20.0
    LLM_MAX_RETRIES: int = 2
    LLM_RETRY_BASE_SECONDS: float = 0.5
    LLM_FALLBACK_PROVIDER: Optional[str] = None
    LLM_FALLBACK_MODEL: Optional[str] = None

    # Guardrails & Escalation
    ENABLE_GUARDRAILS: bool = True
    SENTIMENT_ESCALATION_THRESHOLD: float = -0.6
    ENABLE_PII_MASKING: bool = True

    class Config:
        env_file = ".env"
        extra = "ignore"


ai_settings = AIConfig()

try:
    from app.core.config import settings as _core_settings
    if not ai_settings.GEMINI_API_KEY and getattr(_core_settings, "GEMINI_API_KEY", ""):
        ai_settings.GEMINI_API_KEY = _core_settings.GEMINI_API_KEY
    if not ai_settings.OPENAI_API_KEY and getattr(_core_settings, "OPENAI_API_KEY", ""):
        ai_settings.OPENAI_API_KEY = _core_settings.OPENAI_API_KEY
    if not ai_settings.ANTHROPIC_API_KEY and getattr(_core_settings, "ANTHROPIC_API_KEY", ""):
        ai_settings.ANTHROPIC_API_KEY = _core_settings.ANTHROPIC_API_KEY
    if ai_settings.LLM_PROVIDER == "mock" and getattr(_core_settings, "LLM_PROVIDER", "mock") != "mock":
        ai_settings.LLM_PROVIDER = _core_settings.LLM_PROVIDER
except Exception:
    pass

# Auto-detect provider if keys are present
if ai_settings.GEMINI_API_KEY and ai_settings.LLM_PROVIDER == "mock":
    ai_settings.LLM_PROVIDER = "gemini"
elif ai_settings.OPENAI_API_KEY and ai_settings.LLM_PROVIDER == "mock":
    ai_settings.LLM_PROVIDER = "openai"
elif ai_settings.ANTHROPIC_API_KEY and ai_settings.LLM_PROVIDER == "mock":
    ai_settings.LLM_PROVIDER = "anthropic"
