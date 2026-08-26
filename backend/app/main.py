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
from app.models import (
    User, Shipment, TrackingEvent, Address, KYCDocument,
    SupportTicket, SupportTicketReply, PricingConfig, CountryRateOverride, Coupon
)  # noqa: F401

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

# NOTE: Schema is managed by Alembic migrations — do NOT call create_all() here.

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

# 1. Structured audit logging — wraps everything, adds X-Request-ID
app.add_middleware(AuditLogMiddleware)

# 2. Security response headers
app.add_middleware(SecurityHeadersMiddleware)

# 3. CORS — outermost so all responses (including errors) receive CORS headers
allowed_origins = list(set(settings.ALLOWED_ORIGINS + [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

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
