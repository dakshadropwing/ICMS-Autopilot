import os
import json
from typing import List, Optional, Union
from pydantic_settings import BaseSettings
from pydantic import model_validator


# Values that ship in version control and must never reach production.
_INSECURE_DEFAULTS = {
    "JWT_SECRET": "local-dev-only-not-for-production-00000000000000000000000000000000",
    "INTERNAL_SERVICE_SECRET": "local-dev-only-distinct-not-production-000000000000000000000000",
}


_DEVELOPMENT_ORIGINS: List[str] = [
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "http://127.0.0.1:3002",
    "http://44.211.160.191",
    "http://44.211.160.191:3000",
    "http://44.211.160.191:3001",
    "http://44.211.160.191:3002",
    "http://44.211.160.191:8000",
    "http://44.211.160.191:8100",
    "https://customer.santhoshv.xyz",
    "https://admins.santhoshv.xyz",
    "https://superadmins.santhoshv.xyz",
]

# Exact HTTPS origins serving production browser apps. Both hostname forms are
# documented as live; the custom domain serves the customer portal.
_PRODUCTION_ORIGINS: List[str] = [
    "https://uniex.santhoshv.xyz",
    "https://admin.santhoshv.xyz",
    "https://adminuniex.santhoshv.xyz",
    "https://superadmin.santhoshv.xyz",
    "https://superadminuniex.santhoshv.xyz",
    "https://pickup.santhoshv.xyz",
    "https://pickupuniex.santhoshv.xyz",
    "https://uniexcourierandcargo.com",
]


class Settings(BaseSettings):
    # Deployment environment: "development" | "staging" | "production".
    ENV: str = "development"

    # This service owns its OWN database -- a sibling to the monolith's,
    # never the same one. Tables here (tenants, plans, audit_logs, ...) are
    # managed by this service's own Alembic revision chain.
    DATABASE_URL: str = "postgresql://uniex:local-dev-only-db-password@localhost:5432/uniex_superadmin"

    # --- SQLAlchemy connection pool (performance requirement) ---
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_TIMEOUT: int = 30      # seconds to wait for a free connection before the request fails with 503
    DB_POOL_RECYCLE: int = 300
    DB_POOL_PRE_PING: bool = True
    # Server-side cap on any single SQL statement for every pooled connection (0 disables). Long jobs raise it
    # for their own transaction with app.database.set_statement_timeout(db, ms).
    DB_STATEMENT_TIMEOUT_MS: int = 30000
    # Connection budget inputs (see docs/operations/DATABASE_AND_RATE_LIMITS.md): uvicorn workers, connections
    # other processes sharing this PostgreSQL may open, the server's max_connections, and admin headroom.
    DB_WORKERS: int = 2
    DB_OTHER_CONNECTIONS: int = 0
    DB_POSTGRES_MAX_CONNECTIONS: int = 100
    DB_RESERVED_CONNECTIONS: int = 10

    # --- JWT (verification only -- this service never mints tokens) ---
    # MUST be byte-for-byte identical to the monolith's JWT_SECRET/JWT_ALGORITHM.
    # This service never queries a User table; it trusts the monolith's
    # signature and reads role/sub claims directly off the token.
    JWT_SECRET: str = "local-dev-only-not-for-production-00000000000000000000000000000000"
    JWT_ALGORITHM: str = "HS256"

    # --- Monolith internal API (for the 5 sub-domains this service does not own) ---
    MONOLITH_INTERNAL_URL: str = "http://localhost:8000"
    # Shared secret -- same env var name/value must exist in the monolith's
    # .env so it can authenticate calls from this service.
    INTERNAL_SERVICE_SECRET: str = "local-dev-only-distinct-not-production-000000000000000000000000"
    MONOLITH_HTTP_TIMEOUT_SECONDS: float = 10.0

    FRONTEND_URL: str = "http://localhost:3000"

    # --- Live container log streaming (super-admin "Monitor Logs" page) ---
    # Points at a `tecnativa/docker-socket-proxy` sidecar, NEVER at the raw
    # host docker.sock directly -- this service must not hold a credential
    # that can create/exec/kill containers, only list them and read logs.
    # Empty string disables the feature entirely (containers list/stream
    # endpoints respond 503) rather than silently falling back to a
    # dangerous default.
    DOCKER_LOG_PROXY_URL: str = ""

    # --- Cookie-based browser authentication (mirrors backend/app/core/config.py) ---
    # This service never issues cookies; it reads the access cookie the monolith set (same JWT secret) when the
    # super-admin app sends `X-UniEx-App`. The cookie reaches this host because the monolith sets it with
    # AUTH_COOKIE_DOMAIN (e.g. ".santhoshv.xyz") in production.
    AUTH_COOKIES_ENABLED: bool = True
    # While true, a `?token=` query token is still accepted on WebSockets (old cached frontends).
    AUTH_LEGACY_TOKEN_BODY: bool = True
    # Must match the monolith's value; REFRESH_TOKEN_DAYS bounds CSRF token validity the same way.
    REFRESH_TOKEN_DAYS: int = 30

    # --- CORS ---
    ALLOWED_ORIGINS: Union[List[str], str] = []
    CORS_ORIGINS: Optional[str] = None

    def get_allowed_origins(self) -> List[str]:
        base_origins = _PRODUCTION_ORIGINS if self.is_production else [
            *_DEVELOPMENT_ORIGINS,
            *_PRODUCTION_ORIGINS,
        ]
        raw_origins: List[str] = list(base_origins)

        if isinstance(self.ALLOWED_ORIGINS, list):
            raw_origins.extend(self.ALLOWED_ORIGINS)
        elif isinstance(self.ALLOWED_ORIGINS, str):
            val = self.ALLOWED_ORIGINS.strip()
            if val.startswith("[") and val.endswith("]"):
                try:
                    parsed = json.loads(val)
                    if isinstance(parsed, list):
                        raw_origins.extend([str(x) for x in parsed])
                except Exception:
                    raw_origins.extend([x.strip() for x in val.strip("[]").split(",") if x.strip()])
            else:
                raw_origins.extend([x.strip() for x in val.split(",") if x.strip()])

        if self.CORS_ORIGINS:
            val = self.CORS_ORIGINS.strip()
            if val.startswith("[") and val.endswith("]"):
                try:
                    parsed = json.loads(val)
                    if isinstance(parsed, list):
                        raw_origins.extend([str(x) for x in parsed])
                except Exception:
                    raw_origins.extend([x.strip() for x in val.strip("[]").split(",") if x.strip()])
            else:
                raw_origins.extend([x.strip() for x in val.split(",") if x.strip()])

        cleaned: List[str] = []
        seen = set()
        for item in raw_origins:
            if not item:
                continue
            origin = str(item).strip().strip("\"'").rstrip("/")
            if not origin or origin in seen or origin == "*" or "*" in origin:
                continue  # credentialed CORS: never a wildcard
            if self.is_production and origin.startswith("http://"):
                continue  # production cookies are Secure; plain-http origins are not trusted
            seen.add(origin)
            cleaned.append(origin)

        if self.is_production:
            # Deployment overrides cannot add staging, HTTP, IP, or
            # arbitrary hosts to the production CORS allowlist.
            cleaned = [origin for origin in cleaned if origin in _PRODUCTION_ORIGINS]

        return cleaned

    # --- Credential encryption ---
    # 32+ char random string used to derive the Fernet key for carrier/payment
    # API keys stored in credentials_json columns.  Empty string disables
    # encryption (plaintext JSON fallback — only acceptable for local dev).
    ENCRYPTION_KEY: str = ""

    # --- Sentry APM & Observability (UX-153) ---
    SENTRY_DSN: str = ""
    SENTRY_ENVIRONMENT: str = "production"
    SENTRY_TRACES_SAMPLE_RATE: float = 0.1
    ALERT_WEBHOOK_URL: str = ""

    # --- Email (MSG91 or SMTP fallback) ---
    MSG91_AUTH_KEY: str = ""
    MSG91_TEMPLATE_ID_INVITE: str = ""
    MSG91_TEMPLATE_ID_REMINDER: str = ""
    MSG91_TEMPLATE_ID_KYC: str = ""
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = "noreply@uniex.in"

    # --- Self-service signup ---
    TRIAL_PLAN_CODE: str = "starter"
    TRIAL_DURATION_MONTHS: int = 1
    PUBLIC_SIGNUP_ENABLED: bool = True

    # --- Razorpay ---
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    # --- Marketing enquiries from the ShippySoft website ---
    # Shared secret the website sends as X-Lead-Secret. Empty = the intake refuses every request.
    LEAD_WEBHOOK_SECRET: str = ""
    # Comma-separated sales inboxes that get an email for each new enquiry (needs SMTP configured).
    # Empty = no email is sent; the enquiry is still stored.
    LEAD_NOTIFY_EMAILS: str = ""

    # --- Outbound webhooks (tenant lifecycle events) ---
    WEBHOOK_SIGNING_SECRET: str = ""
    # Webhook targets must be public https:// endpoints; these switches exist for local development and tests only.
    # Create the feature catalog and every tenant's flags at startup (switched off in tests, which seed their own data).
    SEED_FEATURE_CATALOG_ON_STARTUP: bool = True
    WEBHOOK_ALLOW_PRIVATE: bool = False
    WEBHOOK_ALLOW_INSECURE: bool = False

    # --- Observability (docs/operations/MONITORING_AND_ALERTING.md; same meaning as in the monolith) ---
    SERVICE_NAME: str = "superadmin-backend"
    RELEASE: str = "unknown"          # git SHA, set by the deploy workflow
    ERROR_REPORTING_ENABLED: bool = True
    ALERT_WEBHOOK_URL: Optional[str] = None   # contains a secret token: environment/secret manager only; never logged
    ERROR_ALERT_COOLDOWN_SECONDS: int = 600

    # --- Rate limiting ---
    API_RATE_LIMIT: str = "120/minute"
    MUTATION_RATE_LIMIT: str = "30/minute"
    RATE_LIMITS_ENABLED: bool = True

    # Per-tenant limit for authenticated non-super-admin callers (tenant from the verified token's claim), shared
    # across workers via REDIS_URL. Several windows: "50/second;1200/minute". Super-admins are not counted.
    TENANT_RATE_LIMITS_ENABLED: bool = True
    TENANT_RATE_LIMIT: str = "1200/minute"
    TENANT_RATE_LIMIT_OVERRIDES: str = ""  # server-side JSON, e.g. {"12": "5000/minute"}

    # Optional Redis URL for health-check probe (redis://host:port/0).
    # Leave empty to report Redis as "Not configured" on the health page.
    REDIS_URL: str = ""

    # Expose /docs and /redoc. Off by default; enable explicitly in dev via .env.
    ENABLE_DOCS: bool = False

    @property
    def is_production(self) -> bool:
        return self.ENV.strip().lower() == "production"

    @model_validator(mode="after")
    def _guard_production(self):
        """Refuse to boot in production with committed placeholder secrets."""
        if not self.is_production:
            return self

        problems = []
        for field, insecure in _INSECURE_DEFAULTS.items():
            if getattr(self, field, None) == insecure:
                problems.append(f"{field} is still the committed default value")
        if "changeme" in self.DATABASE_URL or "local-dev-only-db-password" in self.DATABASE_URL:
            problems.append("DATABASE_URL still contains a placeholder password")
        if len(self.JWT_SECRET) < 32:
            problems.append("JWT_SECRET must be at least 32 characters")
        if len(self.INTERNAL_SERVICE_SECRET) < 16:
            problems.append("INTERNAL_SERVICE_SECRET must be at least 16 characters")
        if not self.ENCRYPTION_KEY:
            problems.append("ENCRYPTION_KEY must be set: carrier and payment credentials would be stored in plaintext")
        if (self.RAZORPAY_KEY_ID or self.RAZORPAY_KEY_SECRET) and not self.RAZORPAY_WEBHOOK_SECRET:
            problems.append(
                "RAZORPAY_WEBHOOK_SECRET must be set when Razorpay is configured — "
                "without it, webhook signature verification is silently skipped"
            )

        if problems:
            sep = chr(10) + "  - "
            raise ValueError(
                "Refusing to start in production:" + sep + sep.join(problems)
            )
    class Config:
        env_file = (
            os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), ".env"),
            "superadmin-backend/.env",
            ".env",
        )
        extra = "ignore"


settings = Settings()
