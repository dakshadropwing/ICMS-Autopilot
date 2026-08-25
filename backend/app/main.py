"""
ICMS FastAPI application entry point.

Security layers added (session 6):
  - SecurityHeadersMiddleware  — X-Frame-Options, X-Content-Type-Options, etc.
  - AuditLogMiddleware         — structured JSON request log on every call
  - SlowAPI rate limiter       — IP-based, applied per-endpoint
  - CORS tightened to ALLOWED_ORIGINS (no more wildcard "*")
  - Logging configured: icms.audit → stdout JSON, icms.* → console
"""
import logging
import sys

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded

from app.database import engine, Base
from app.api.router import api_router
from app.core.config import settings
from app.middleware import (
    SecurityHeadersMiddleware,
    AuditLogMiddleware,
    limiter,
    rate_limit_handler,
)

# Import all models so SQLAlchemy can create tables
from app.models import User, Shipment, TrackingEvent, Address  # noqa: F401

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
_log_format = "%(asctime)s  %(levelname)-8s  %(name)s  %(message)s"
logging.basicConfig(
    level=logging.INFO,
    format=_log_format,
    handlers=[logging.StreamHandler(sys.stdout)],
)
# Silence noisy SQLAlchemy engine logs in dev (set to DEBUG to see queries)
logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)

# ---------------------------------------------------------------------------
# Database bootstrap
# ---------------------------------------------------------------------------
Base.metadata.create_all(bind=engine)

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(
    title="ICMS – International Courier Management System API",
    version="1.1.0",
    description="Backend API for UniEx Express International Courier",
    # Hide /docs and /redoc in production by setting docs_url=None
    docs_url="/docs",
    redoc_url="/redoc",
)

# Attach the SlowAPI rate-limiter state so decorators can find it
app.state.limiter = limiter

# ---------------------------------------------------------------------------
# Exception handlers
# ---------------------------------------------------------------------------
app.add_exception_handler(RateLimitExceeded, rate_limit_handler)

# ---------------------------------------------------------------------------
# Middleware  (applied bottom-to-top; outermost = last added)
# ---------------------------------------------------------------------------

# 1. CORS — tightened to explicit allowed origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=False,   # MUST remain False when not using cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    expose_headers=["X-Request-ID"],
)

# 2. Security response headers (added after CORS so they apply to all responses)
app.add_middleware(SecurityHeadersMiddleware)

# 3. Structured audit logging — wraps everything, adds X-Request-ID
app.add_middleware(AuditLogMiddleware)

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
app.include_router(api_router, prefix="/api")


@app.get("/", tags=["health"])
def root():
    return {
        "message": "ICMS API is running",
        "version": "1.1.0",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["health"])
def health():
    """Lightweight health-check for load-balancer / uptime monitors."""
    return {"status": "ok"}
