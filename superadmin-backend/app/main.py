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

from app.api.router import api_router
from app.core.config import settings
from app.middleware import (
    SecurityHeadersMiddleware,
    AuditLogMiddleware,
    limiter,
    rate_limit_handler,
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

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, rate_limit_handler)


def _allowed_cors_headers(request: Request) -> dict:
    origin = request.headers.get("origin")
    if origin and origin in settings.get_allowed_origins():
        return {"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin"}
    return {}


@app.exception_handler(HTTPException)
async def custom_http_exception_handler(request: Request, exc: HTTPException):
    headers = {**dict(exc.headers or {}), **_allowed_cors_headers(request)}
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=headers,
    )

@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    headers = _allowed_cors_headers(request)
    logging.getLogger("superadmin").error("Unhandled exception: %s", exc, exc_info=True)

    try:
        import sentry_sdk
        sentry_sdk.capture_exception(exc)
    except Exception:
        pass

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
    allow_origins=settings.get_allowed_origins(),
    allow_credentials=True,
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
        "message": "UniEx Super Admin Service is running",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/api/health", tags=["health"])
def health():
    """Lightweight health-check for load-balancer / uptime monitors."""
    return {"status": "ok"}
