"""Superadmin service -- standalone FastAPI app.

A sibling to the monolith (backend/), NOT a module of it. Owns its own
Postgres database (tenants, plans, subscriptions, feature flags, global
integrations, master data, audit logs) and verifies monolith-issued JWTs by
signature only -- no local User table, no login endpoint here.
"""
import logging
import sys

for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="backslashreplace")
    except (AttributeError, ValueError):
        pass

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import OperationalError, TimeoutError as SATimeoutError

from app.api.router import api_router
from app.core import observability, request_context
from app.core.config import settings
from app.core.tenant_rate_limit import RateLimitExceededError
from app.middleware import (
    SecurityHeadersMiddleware,
    AuditLogMiddleware,
    limiter,
    rate_limit_handler,
    tenant_rate_limit_handler,
)

# Import all models so SQLAlchemy's metadata is fully populated (harmless at
# import time -- schema itself is owned by Alembic, see app/database.py).
from app.models import (  # noqa: F401
    Tenant, TenantDomain, TenantBranding, Plan, TenantSubscription,
    TenantFeature, PlatformFeature, GlobalIntegration, TenantIntegrationOverride,
    GlobalMasterData, AuditLog, Role, Permission, SupportConversation, SupportMessage,
    TenantProvisioningEvent, TenantUsage,
)

_log_format = "%(asctime)s  %(levelname)-8s  %(name)s  %(message)s"
logging.basicConfig(level=logging.INFO, format=_log_format, handlers=[logging.StreamHandler(sys.stdout)])
logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)


def _seed_feature_catalog_in_background() -> None:
    """Make sure the feature catalog (and every tenant's flags) exist; never delays or breaks startup."""
    import threading
    if not settings.SEED_FEATURE_CATALOG_ON_STARTUP:
        return

    def run():
        from app.database import SessionLocal
        from app.services import feature_taxonomy
        db = SessionLocal()
        try:
            feature_taxonomy.ensure_feature_catalog(db)
        except Exception:
            logging.getLogger("superadmin").exception("Feature catalog seeding failed")
        finally:
            db.close()

    threading.Thread(target=run, daemon=True, name="seed-feature-catalog").start()


# Sentry APM & Error Monitoring
if getattr(settings, "SENTRY_DSN", None):
    try:
        import sentry_sdk
        from sentry_sdk.integrations.fastapi import FastApiIntegration
        from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
        sentry_sdk.init(
            dsn=settings.SENTRY_DSN,
            environment=getattr(settings, "SENTRY_ENVIRONMENT", "production"),
            traces_sample_rate=getattr(settings, "SENTRY_TRACES_SAMPLE_RATE", 0.1),
            integrations=[
                FastApiIntegration(),
                SqlalchemyIntegration(),
            ],
            send_default_pii=False,
        )
        logging.getLogger("superadmin").info("Sentry APM initialized for superadmin-backend")
    except Exception as exc:
        logging.getLogger("superadmin").warning("Failed to initialize Sentry: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.core.scheduler import start_scheduler, stop_scheduler
    start_scheduler()
    _seed_feature_catalog_in_background()
    yield
    stop_scheduler()


app = FastAPI(
    lifespan=lifespan,
    title="UniEx Super Admin Service",
    version="1.0.0",
    description="Standalone platform-administration API: tenants, plans, billing, feature flags, "
                 "global integrations, master data, and audit logs. Verifies monolith-issued JWTs; "
                 "delegates User/KYC operations to the monolith's internal API.",
    docs_url="/docs" if settings.ENABLE_DOCS else None,
    redoc_url="/redoc" if settings.ENABLE_DOCS else None,
    openapi_url="/openapi.json" if settings.ENABLE_DOCS else None,
)

class _RedactAccessQuery(logging.Filter):
    """uvicorn's access log prints the request target: mask the values of credential-like query parameters."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            path, sep, query = args[2].partition("?")
            if sep:
                record.args = args[:2] + (path + "?" + (request_context.redact_query(query) or ""),) + args[3:]
        return True


logging.getLogger("uvicorn.access").addFilter(_RedactAccessQuery())

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_handler)
app.add_exception_handler(RateLimitExceededError, tenant_rate_limit_handler)


# Database protection limits surface as clear, non-leaky responses instead of a bare 500:
#   statement_timeout hit (SQLSTATE 57014) -> 504;  connection pool exhausted -> 503 + Retry-After.
@app.exception_handler(OperationalError)
async def _database_operational_error(request: Request, exc: OperationalError):
    if getattr(exc.orig, "pgcode", None) == "57014":
        logging.getLogger("superadmin.database").warning("statement timeout: %s %s", request.method, request.url.path)
        observability.report_exception(request, exc, status=504, level="warning")
        return JSONResponse(status_code=504, content={"detail": "The request took too long to complete. Please narrow the request and try again."})
    raise exc


@app.exception_handler(SATimeoutError)
async def _database_pool_exhausted(request: Request, exc: SATimeoutError):
    logging.getLogger("superadmin.database").error("connection pool exhausted: %s %s", request.method, request.url.path)
    observability.report_exception(request, exc, status=503, level="error")
    return JSONResponse(status_code=503, content={"detail": "The service is busy. Please retry shortly."}, headers={"Retry-After": "5"})


def _allowed_cors_headers(request: Request) -> dict:
    origin = request.headers.get("origin")
    if origin and origin in settings.get_allowed_origins():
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
    event = observability.report_exception(request, exc, status=500)
    logging.getLogger("superadmin").error("Unhandled exception: %s", observability.redact(exc), exc_info=False,
                                          extra={"fingerprint": event.get("fingerprint")})
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"},
        headers=headers,
    )


# ---------------------------------------------------------------------------
# Middleware (applied bottom-to-top; outermost = last added)
# ---------------------------------------------------------------------------

# 1. Structured audit logging -- wraps everything, adds X-Request-ID
app.add_middleware(AuditLogMiddleware)

# 2. Security response headers
app.add_middleware(SecurityHeadersMiddleware)

# 3. Response compression (performance requirement)
app.add_middleware(GZipMiddleware, minimum_size=1024)

# 4. CORS -- outermost so all responses (including errors) receive CORS headers
app.add_middleware(
    CORSMiddleware,
    # Credentialed CORS: only these exact origins (no wildcard, no regex). Production drops plain-http origins.
    allow_origins=settings.get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization", "Content-Type", "Accept", "X-Requested-With", "X-System-Health-Key",
        "X-Tenant-ID", "X-Tenant-Slug", "X-UniEx-App", "X-CSRF-Token",
    ],
    expose_headers=["X-Request-ID", "Content-Disposition", "Retry-After"],
)

# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------
app.include_router(api_router, prefix="/api")


@app.get("/", tags=["health"])
def root():
    return {
        "message": "UniEx Super Admin Service is running",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["health"])
def health():
    """Liveness: the process is up and answering (Docker health check, uptime monitors). Says nothing about the database."""
    return {"status": "ok"}


def _check_database() -> None:
    from sqlalchemy import text
    from app.database import engine
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))


@app.get("/api/health/ready", tags=["health"])
async def readiness():
    """Readiness: 200 {"status":"ready"} when the database answers, 503 {"status":"not_ready"} when it does not or is too
    slow. No versions, hostnames, component names or error text in the response; details go to the server log."""
    import anyio
    headers = {"Cache-Control": "no-store"}
    try:
        with anyio.fail_after(3):
            await anyio.to_thread.run_sync(_check_database, abandon_on_cancel=True)
    except BaseException as exc:  # noqa: BLE001 - includes the timeout
        if isinstance(exc, (KeyboardInterrupt, SystemExit)):
            raise
        logging.getLogger("superadmin.health").warning("readiness: database check failed: %s", type(exc).__name__)
        return JSONResponse(status_code=503, content={"status": "not_ready"}, headers={**headers, "Retry-After": "5"})
    return JSONResponse(content={"status": "ready"}, headers=headers)
