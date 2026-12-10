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

from app.database import SessionLocal, engine
from app.api.router import api_router
from app.api import internal as internal_router_module
from app.core.config import settings
from app.core import observability, request_context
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
app.add_exception_handler(RateLimitExceededError, tenant_rate_limit_handler)


# Database protection limits surface as clear, non-leaky responses instead of a bare 500:
#   statement_timeout hit (SQLSTATE 57014) -> 504;  connection pool exhausted -> 503 + Retry-After.
# Any other database error keeps its normal handling.
@app.exception_handler(OperationalError)
async def _database_operational_error(request, exc: OperationalError):
    if getattr(exc.orig, "pgcode", None) == "57014":
        logging.getLogger("icms.database").warning("statement timeout: %s %s", request.method, request.url.path)
        observability.report_exception(request, exc, status=504, level="warning")
        return JSONResponse(status_code=504, content={"detail": "The request took too long to complete. Please narrow the request and try again."})
    raise exc


@app.exception_handler(SATimeoutError)
async def _database_pool_exhausted(request, exc: SATimeoutError):
    logging.getLogger("icms.database").error("connection pool exhausted: %s %s", request.method, request.url.path)
    observability.report_exception(request, exc, status=503, level="error")
    return JSONResponse(status_code=503, content={"detail": "The service is busy. Please retry shortly."}, headers={"Retry-After": "5"})

def _allowed_cors_headers(request: Request) -> dict:
    """Credentialed CORS headers for error responses: only for an explicitly trusted origin (never echo any Origin)."""
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/").lower() in {o.lower() for o in settings.get_allowed_origins()}:
        return {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin"}
    return {}


@app.exception_handler(HTTPException)
async def custom_http_exception_handler(request: Request, exc: HTTPException):
    headers = {**dict(exc.headers or {}), **_allowed_cors_headers(request)}
    if exc.status_code >= 500:
        observability.report_exception(request, exc, status=exc.status_code, level="warning")
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    headers = _allowed_cors_headers(request)
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        headers["X-Request-ID"] = request_id  # 500s are built outside the logging middleware: keep the correlation id
    # One structured, sanitized event (service, environment, release, request id, tenant id) + a de-duplicated alert.
    event = observability.report_exception(request, exc, status=500)
    logging.getLogger("icms").error("Unhandled exception: %s", observability.redact(exc), exc_info=False,
                                    extra={"fingerprint": event.get("fingerprint")})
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
    # Credentialed CORS: only these exact origins (no wildcard, no regex). Production drops plain-http origins.
    allow_origins=settings.get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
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
if settings.SERVE_UPLOADS and settings.STORAGE_PROVIDER.lower() != "s3":
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    app.mount("/uploads", PublicUploadsStaticFiles(directory=settings.UPLOAD_DIR), name="uploads")
    app.mount("/api/uploads", PublicUploadsStaticFiles(directory=settings.UPLOAD_DIR), name="api_uploads")


class _RedactDocumentPaths(logging.Filter):
    """uvicorn's access log prints the request target: keep document paths and signed links out of it, and mask the values of
    credential-like query parameters (token, password, email, ... see request_context.redact_query)."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            path, sep, query = args[2].partition("?")
            if is_sensitive_path(path):
                record.args = args[:2] + (redact_sensitive_path(path),) + args[3:]
            elif sep:
                record.args = args[:2] + (path + "?" + (request_context.redact_query(query) or ""),) + args[3:]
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
    """Liveness: the process is up and answering. Cheap on purpose (Docker health check, uptime monitors).
    It says nothing about the database; use /api/health/ready for that."""
    return {"status": "ok"}


@app.get("/api/metrics", tags=["health"])
def prometheus_metrics():
    """Prometheus scrape endpoint exporting server errors, scheduler heartbeat, LLM spend, and queue depth (E-5)."""
    from fastapi.responses import PlainTextResponse
    from app.core.metrics import generate_prometheus_metrics
    return PlainTextResponse(
        content=generate_prometheus_metrics(),
        media_type="text/plain; version=0.0.4; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )


def _check_database() -> None:
    from sqlalchemy import text
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))


def _check_redis() -> bool:
    if not settings.REDIS_URL:
        return True  # optional infrastructure: not configured is not a failure
    try:
        import redis
        redis.from_url(settings.REDIS_URL, socket_connect_timeout=1, socket_timeout=1).ping()
        return True
    except Exception:  # noqa: BLE001
        return False


@app.get("/api/health/ready", tags=["health"])
async def readiness():
    """Readiness: can this instance do real work? 200 {"status":"ready"} (database reachable), 200 {"status":"degraded"}
    (database fine, optional cache down), 503 {"status":"not_ready"} (database unreachable or too slow).
    The response never contains versions, hostnames, component names or error text; details go to the server log."""
    import anyio
    headers = {"Cache-Control": "no-store"}
    try:
        with anyio.fail_after(3):
            await anyio.to_thread.run_sync(_check_database, abandon_on_cancel=True)
    except BaseException as exc:  # noqa: BLE001 - includes the timeout
        if isinstance(exc, (KeyboardInterrupt, SystemExit)):
            raise
        logging.getLogger("icms.health").warning("readiness: database check failed: %s", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "not_ready"}, headers={**headers, "Retry-After": "5"})
    if not await anyio.to_thread.run_sync(_check_redis):
        logging.getLogger("icms.health").warning("readiness: optional cache unavailable")
        return JSONResponse(content={"status": "degraded"}, headers=headers)
    return JSONResponse(content={"status": "ready"}, headers=headers)


@app.get("/api/health/worker", tags=["health"])
async def worker_health():
    """Verify Celery app task/beat configuration and broker worker connectivity."""
    import anyio
    from app.core.celery_app import celery_app

    celery_app.loader.import_default_modules()
    task_count = len([k for k in celery_app.tasks if not k.startswith("celery.")])
    beat_count = len(celery_app.conf.beat_schedule or {})

    redis_ok = await anyio.to_thread.run_sync(_check_redis)
    worker_alive = False
    if redis_ok and settings.REDIS_URL:
        try:
            def _ping():
                res = celery_app.control.inspect(timeout=0.5).ping()
                return bool(res)
            worker_alive = await anyio.to_thread.run_sync(_ping)
        except Exception:
            worker_alive = False

    status_label = "ready" if (redis_ok and worker_alive) else ("configured" if not settings.is_production or not settings.REDIS_URL else "degraded")
    return JSONResponse(
        content={
            "status": status_label,
            "tasks_registered": task_count,
            "beat_jobs": beat_count,
            "broker_reachable": redis_ok,
            "worker_responding": worker_alive,
        },
        headers={"Cache-Control": "no-store"},
    )
