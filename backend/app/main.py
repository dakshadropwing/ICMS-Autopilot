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

# Log records contain non-ASCII: the rupee sign in price messages, arrows and
# status emoji in notification templates. On Windows the console stream
# defaults to cp1252, which cannot encode any of them, so a booking would
# raise UnicodeEncodeError from inside the logging handler. Force UTF-8 and
# degrade gracefully rather than stripping the characters from the source --
# they are legitimate content, and ₹ in particular belongs in a customer
# message. No-op on Linux/Docker, where the stream is already UTF-8.
# stderr matters too: modules that log at import time (notification_service,
# payment_service) run before logging.basicConfig below, so those records go
# through logging's "handler of last resort", which writes to stderr.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    except (AttributeError, ValueError):  # replaced stream, e.g. pytest capture
        pass


import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import OperationalError, TimeoutError as SATimeoutError

from app.database import SessionLocal
from app.api.router import api_router
from app.api import internal as internal_router_module
from app.core.config import settings
from app.core.tenant_rate_limit import RateLimitExceededError
from app.core.file_access import is_sensitive_path, redact_sensitive_path
from app.core.upload_static import PublicUploadsStaticFiles
from app.middleware import (
    SecurityHeadersMiddleware,
    AuditLogMiddleware,
    MaintenanceMiddleware,
    limiter,
    rate_limit_handler,
    tenant_rate_limit_handler,
)

# Import all models so SQLAlchemy can create tables
from app.models import (
    User, Shipment, TrackingEvent, Address, KYCDocument,
    SupportTicket, SupportTicketReply, PricingConfig, CountryRateOverride, Coupon
)  # noqa: F401
from app.models.live_support import SupportConversation, SupportMessage  # noqa: F401
from app.models.rbac import Role, Permission, role_permissions  # noqa: F401

# NOTE: Schema is managed by Alembic migrations — do NOT call create_all()
# here, on any engine, ever. This has already been re-added and removed once
# this cycle: it rebuilds tables from model metadata, silently dropping
# migration-only constraints (e.g. the wallet idempotency partial-unique
# index) and leaving no alembic_version row. It's not even a usable dev
# bootstrap — the test harness (tests/conftest.py) builds its schema by
# running the real migration chain against a throwaway SQLite database, and
# a create_all() here — gated to SQLite or not — collides with that and
# breaks every test with "table X already exists". Run `alembic upgrade
# head` to bootstrap a database, on every engine, always.

def _seed_default_coupons():
    from app.models.coupon import Coupon
    db = SessionLocal()
    try:
        c = db.query(Coupon).filter(Coupon.code == "STUDENT30").first()
        if not c:
            c = Coupon(
                code="STUDENT30",
                description="Special 30% discount on University & Student Express shipments",
                discount_type="percentage",
                discount_value=30.0,
                min_order_amount=0.0,
                max_discount_amount=None,
                is_active=True,
                tenant_id=1,
            )
            db.add(c)
            db.commit()
    except Exception as e:
        db.rollback()
        logging.getLogger(__name__).warning("Failed to seed default coupons: %s", e)
    finally:
        db.close()

try:
    _seed_default_coupons()
except Exception:
    pass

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


@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.core.scheduler import start_scheduler, stop_scheduler
    start_scheduler()
    yield
    stop_scheduler()


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(
    lifespan=lifespan,
    title="ICMS – International Courier Management System API",
    version="1.1.0",
    description="Backend API for UniEx Express International Courier",
    # Hide /docs and /redoc in production by setting docs_url=None
    # Hidden in production unless ENABLE_DOCS is explicitly set.
    docs_url="/docs" if settings.ENABLE_DOCS else None,
    redoc_url="/redoc" if settings.ENABLE_DOCS else None,
    openapi_url="/openapi.json" if settings.ENABLE_DOCS else None,
)

# Attach the SlowAPI rate-limiter state so decorators can find it
app.state.limiter = limiter

from fastapi import HTTPException
from fastapi.responses import JSONResponse

# ---------------------------------------------------------------------------
# Exception handlers
# ---------------------------------------------------------------------------
app.add_exception_handler(RateLimitExceeded, rate_limit_handler)
app.add_exception_handler(RateLimitExceededError, tenant_rate_limit_handler)


# Database protection limits surface as clear, non-leaky responses instead of a bare 500:
#   statement_timeout hit (SQLSTATE 57014) -> 504;  connection pool exhausted -> 503 + Retry-After.
# Any other database error keeps its normal handling.
@app.exception_handler(OperationalError)
async def _database_operational_error(request, exc: OperationalError):
    if getattr(exc.orig, "pgcode", None) == "57014":
        logging.getLogger("icms.database").warning("statement timeout: %s %s", request.method, request.url.path)
        return JSONResponse(status_code=504, content={"detail": "The request took too long to complete. Please narrow the request and try again."})
    raise exc


@app.exception_handler(SATimeoutError)
async def _database_pool_exhausted(request, exc: SATimeoutError):
    logging.getLogger("icms.database").error("connection pool exhausted: %s %s", request.method, request.url.path)
    return JSONResponse(status_code=503, content={"detail": "The service is busy. Please retry shortly."}, headers={"Retry-After": "5"})

@app.exception_handler(HTTPException)
async def custom_http_exception_handler(request: Request, exc: HTTPException):
    origin = request.headers.get("origin")
    headers = dict(exc.headers or {})
    if origin:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    origin = request.headers.get("origin")
    headers: dict = {}
    if origin:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
    logging.getLogger("icms").error("Unhandled exception: %s", exc, exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers=headers,
    )

# ---------------------------------------------------------------------------
# Middleware  (applied bottom-to-top; outermost = last added)
# ---------------------------------------------------------------------------

# 1. Maintenance Mode — intercepts incoming traffic with 503 during scheduled maintenance
@app.middleware("http")
async def request_context_middleware(request, call_next):
    from app.services import session_service
    peer = request.client.host if request.client else None
    ip_token = session_service.request_ip.set(session_service.resolve_client_ip(request.headers, peer))
    ua_token = session_service.request_ua.set(request.headers.get("user-agent"))
    try:
        return await call_next(request)
    finally:
        session_service.request_ip.reset(ip_token)
        session_service.request_ua.reset(ua_token)


app.add_middleware(MaintenanceMiddleware)

# 2. Structured audit logging — wraps everything, adds X-Request-ID
app.add_middleware(AuditLogMiddleware)

# 3. Security response headers
app.add_middleware(SecurityHeadersMiddleware)

# 3. CORS — outermost so all responses (including errors) receive CORS headers
app.add_middleware(
    CORSMiddleware,
    # Credentialed CORS: only these exact origins (no wildcard, no regex). Production drops plain-http origins.
    allow_origins=settings.get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization", "Content-Type", "Accept", "X-API-Key", "X-Requested-With",
        "X-Tenant-ID", "X-Tenant-Slug", "X-UniEx-App", "X-CSRF-Token",
    ],
    expose_headers=["X-Request-ID", "Content-Disposition", "Retry-After"],
)

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
app.include_router(api_router, prefix="/api")

# Service-to-service only (superadmin-backend calling back for User/KYC data
# it doesn't own) — deliberately mounted OUTSIDE /api and gated by a shared
# secret header, not user auth. See app/api/internal.py.
app.include_router(internal_router_module.router)

# Serve uploaded files that are not private. KYC documents (and the OCR scratch area) are refused here
# and served only by the authorised endpoints under /api/kyc.
if settings.SERVE_UPLOADS:
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    app.mount("/uploads", PublicUploadsStaticFiles(directory=settings.UPLOAD_DIR), name="uploads")
    app.mount("/api/uploads", PublicUploadsStaticFiles(directory=settings.UPLOAD_DIR), name="api_uploads")


class _RedactDocumentPaths(logging.Filter):
    """uvicorn's access log prints the request path; keep document paths and signed links out of it."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            target = args[2]
            path = target.split("?", 1)[0]
            if is_sensitive_path(path):
                record.args = args[:2] + (redact_sensitive_path(path),) + args[3:]
        return True


logging.getLogger("uvicorn.access").addFilter(_RedactDocumentPaths())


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
