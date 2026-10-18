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


@asynccontextmanager
async def lifespan(app: FastAPI):
    from app.core.scheduler import start_scheduler, stop_scheduler
    start_scheduler()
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
    logging.getLogger("superadmin").error("Unhandled exception: %s", exc, exc_info=True)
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
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1|44\.211\.160\.191|.*\.santhoshv\.xyz)(:\d+)?",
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
