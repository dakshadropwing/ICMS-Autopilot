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
from fastapi.staticfiles import StaticFiles
from slowapi.errors import RateLimitExceeded

from app.database import SessionLocal
from app.api.router import api_router
from app.api import internal as internal_router_module
from app.core.config import settings
from app.middleware import (
    SecurityHeadersMiddleware,
    AuditLogMiddleware,
    MaintenanceMiddleware,
    limiter,
    rate_limit_handler,
)
from app.middleware.usage_metering import UsageMeteringMiddleware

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


# Sentry APM & Error Monitoring
if getattr(settings, "SENTRY_DSN", None):
    try:
        import sentry_sdk
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
        from sentry_sdk.integrations.celery import CeleryIntegration
        sentry_sdk.init(
            dsn=settings.SENTRY_DSN,
            environment=getattr(settings, "SENTRY_ENVIRONMENT", "production"),
            traces_sample_rate=getattr(settings, "SENTRY_TRACES_SAMPLE_RATE", 0.1),
            profiles_sample_rate=getattr(settings, "SENTRY_PROFILES_SAMPLE_RATE", 0.05),
            integrations=[
                FastApiIntegration(),
                SqlalchemyIntegration(),
                CeleryIntegration(),
            ],
            send_default_pii=False,
        )
        logging.getLogger("icms").info("Sentry APM successfully initialized")
    except Exception as exc:
        logging.getLogger("icms").warning("Failed to initialize Sentry: %s", exc)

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

    # 1. Capture exception in Sentry APM
    try:
        import sentry_sdk
        sentry_sdk.capture_exception(exc)
    except Exception:
        pass

    # 2. Dispatch P0 Ops Alert Webhook (Slack / Discord / Teams)
    alert_url = getattr(settings, "ALERT_WEBHOOK_URL", None)
    if alert_url:
        try:
            from app.tasks import task_send_ops_alert
            task_send_ops_alert.delay(f"{request.method} {request.url.path}", str(exc))
        except Exception:
            pass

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
    path_token = session_service.request_path.set(request.url.path)
    try:
        return await call_next(request)
    finally:
        session_service.request_ip.reset(ip_token)
        session_service.request_ua.reset(ua_token)
        session_service.request_path.reset(path_token)


app.add_middleware(UsageMeteringMiddleware)
app.add_middleware(MaintenanceMiddleware)

# 2. Structured audit logging — wraps everything, adds X-Request-ID
app.add_middleware(AuditLogMiddleware)

# 3. Security response headers
app.add_middleware(SecurityHeadersMiddleware)

# 3. CORS — outermost so all responses (including errors) receive CORS headers
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_allowed_origins(),
    allow_origin_regex=r"^https://.*\.santhoshv\.xyz$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
app.include_router(api_router, prefix="/api")

# Service-to-service only (superadmin-backend calling back for User/KYC data
# it doesn't own) — deliberately mounted OUTSIDE /api and gated by a shared
# secret header, not user auth. See app/api/internal.py.
app.include_router(internal_router_module.router)

# Serve uploaded files only when explicitly enabled and not using S3 object storage
if settings.SERVE_UPLOADS and settings.STORAGE_PROVIDER.lower() != "s3":
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="uploads")
    app.mount("/api/uploads", StaticFiles(directory=settings.UPLOAD_DIR), name="api_uploads")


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
