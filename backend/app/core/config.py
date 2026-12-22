import hashlib
import os
import json
from typing import Any, Dict, List, Optional, Union
from pydantic_settings import BaseSettings
from pydantic import model_validator


# Development/test placeholders that ship in version control. They are NOT credentials: they exist so local
# runs and the test suite work without a secret manager, and production refuses to start with any of them.
_INSECURE_DEFAULTS = {
    "JWT_SECRET": "local-dev-only-not-for-production-00000000000000000000000000000000",
    "INTERNAL_SERVICE_SECRET": "local-dev-only-distinct-not-production-000000000000000000000000",
}

_LEGACY_INSECURE_DEFAULTS = {
    "JWT_SECRET": {"icms-secret-key-change-in-production-2024"},
    "INTERNAL_SERVICE_SECRET": {"change-me-internal-secret-shared-with-superadmin-backend"},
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
    "https://shippysoft.santhoshv.xyz",
    "https://admin.santhoshv.xyz",
    "https://adminuniex.santhoshv.xyz",
    "https://superadmin.santhoshv.xyz",
    "https://superadminuniex.santhoshv.xyz",
    "https://pickup.santhoshv.xyz",
    "https://pickupuniex.santhoshv.xyz",
    "https://uniexcourierandcargo.com",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
    "http://localhost:3003",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "http://127.0.0.1:3002",
    "http://127.0.0.1:3003",
]


class Settings(BaseSettings):
    # Webhook targets must be public https:// hosts; this switch (development/tests only) allows http and private addresses.
    WEBHOOK_ALLOW_PRIVATE: bool = False

    # Deployment environment: "development" | "staging" | "production".
    # Production enables hard startup guards (see _guard_production below).
    ENV: str = "development"

    DATABASE_URL: str = "postgresql://uniex:changeme@localhost:15432/uniex?sslmode=require"

    # Development convenience: if DATABASE_URL is unreachable, fall back to a
    # local SQLite file. Forced off in production — a silent fallback there
    # would write live data to a throwaway file.
    ALLOW_SQLITE_FALLBACK: bool = False
    SQLITE_FALLBACK_URL: str = "sqlite:///./icms.db"

    # External carrier HTTP timeout budgets; connect stays short while operation reads are bounded by expected work.
    CARRIER_CONNECT_TIMEOUT_SECONDS: float = 3.0
    CARRIER_RATE_READ_TIMEOUT_SECONDS: float = 8.0
    CARRIER_TRACKING_READ_TIMEOUT_SECONDS: float = 8.0
    CARRIER_SHIPMENT_READ_TIMEOUT_SECONDS: float = 45.0
    CARRIER_LABEL_READ_TIMEOUT_SECONDS: float = 15.0
    CARRIER_AUTH_READ_TIMEOUT_SECONDS: float = 8.0
    CARRIER_HEALTH_READ_TIMEOUT_SECONDS: float = 5.0
    CARRIER_BILLING_READ_TIMEOUT_SECONDS: float = 15.0
    # --- PostgreSQL connection management (see docs/operations/DATABASE_AND_RATE_LIMITS.md) ---
    # SQLAlchemy pool, per uvicorn worker process. The defaults are SQLAlchemy's own (5 + 10 overflow), so
    # upgrading changes nothing; tune them against the connection budget in the document above.
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_TIMEOUT: int = 30      # seconds to wait for a free connection before the request fails with 503
    DB_POOL_RECYCLE: int = 300
    DB_POOL_PRE_PING: bool = True
    # Server-side cap on any single SQL statement, applied to every pooled connection (so to every query and
    # transaction the app runs). 0 disables it. Legitimate long jobs (bulk exports, backfills, one-off scripts)
    # raise it for their own transaction with app.database.set_statement_timeout(db, ms); they do not need a
    # global exception.
    DB_STATEMENT_TIMEOUT_MS: int = 30000
    # Connection budget inputs (informational + startup warning): uvicorn workers in this service, connections
    # other processes sharing this PostgreSQL may open (e.g. a Celery worker), the server's max_connections and
    # the headroom kept free for administration (psql, backups, migrations, superuser_reserved_connections).
    DB_WORKERS: int = 2
    DB_OTHER_CONNECTIONS: int = 0
    DB_POSTGRES_MAX_CONNECTIONS: int = 100
    DB_RESERVED_CONNECTIONS: int = 10

    # Optional read-cache (app/core/cache.py). Blank disables caching outright
    # — every cache_get() call becomes a no-op miss rather than an error, so
    # leaving this unset is always safe, just slower on cache-eligible reads.
    REDIS_URL: str = ""

    # Tenant a self-service customer is assigned to when the request carries no
    # tenant context (mobile app / direct API, i.e. an unmapped domain). The
    # strict domain resolver still returns None; only customer signup/login fall
    # back to this so the customer app is not locked out of tenant-scoped routes.
    DEFAULT_TENANT_ID: int = 1
    JWT_SECRET: str = "local-dev-only-not-for-production-00000000000000000000000000000000"
    JWT_ALGORITHM: str = "HS256"
    # Key for encrypting MFA TOTP secrets at rest (app/core/crypto.py). If unset,
    # a key is derived from JWT_SECRET -- set this explicitly in production so
    # rotating JWT_SECRET doesn't also silently re-key (and lock out) MFA secrets.
    MFA_ENCRYPTION_KEY: Optional[str] = None
    # Shared with superadmin-backend so tenant carrier integration overrides
    # can be decrypted by the service that makes the carrier request.
    INTEGRATION_ENCRYPTION_KEY: str = ""
    # Reduced from 30 days → 8 hours for tighter session security.
    # Staff / ops sessions should not persist for a month.
    JWT_EXPIRE_MINUTES: int = 480
    # Comma-separated IPs/CIDRs of reverse proxies or tunnels whose forwarded client-IP headers are trusted.
    TRUSTED_PROXY_IPS: str = ""
    # Refresh tokens let the 8-hour access token stay short without forcing
    # a mobile user to sign in again every working day.
    REFRESH_TOKEN_DAYS: int = 30

    FRONTEND_URL: str = "http://localhost:3000"
    # Admin and super-admin apps' own public URLs — used to build Google
    # OAuth2 redirect targets (see app/api/auth_google.py) so each app's
    # sign-in lands back on that same app, not the customer portal.
    ADMIN_URL: str = "http://localhost:3001"
    SUPERADMIN_URL: str = "http://localhost:3002"

    # --- Internal service-to-service auth (superadmin-backend <-> this monolith) ---
    # Shared secret checked on every /internal/* route. Must match the same-named
    # var in superadmin-backend/.env exactly, or every internal call gets a 403.
    # These routes are never mounted behind CORS/public docs — they exist purely
    # for the separate superadmin-backend service to reach User/KYCDocument data
    # that still lives in this database after the tenant/plan/billing tables moved
    # out to their own service and database.
    INTERNAL_SERVICE_SECRET: str = "local-dev-only-distinct-not-production-000000000000000000000000"

    # --- CORS ---
    # Tightened: explicit trusted-origin allowlist. Add your production domain via .env:
    #   ALLOWED_ORIGINS='["https://uniex.in","http://localhost:3000"]'
    # or comma-separated:
    #   CORS_ORIGINS="http://localhost:3000,http://127.0.0.1:3000,https://admin.uniex.in"
    ALLOWED_ORIGINS: Union[List[str], str] = []
    CORS_ORIGINS: Optional[str] = None
    # Extra CSP frame-ancestors sources for document previews (hosts the CORS regex in main.py also trusts).
    FRAME_ANCESTOR_SOURCES: List[str] = ["https://*.santhoshv.xyz"]

    # --- Cookie-based browser authentication (see docs/security/COOKIE_AUTH_ROLLOUT.md) ---
    # The portal, admin and super-admin apps send `X-UniEx-App: portal|admin|super-admin`; for those requests the
    # access/refresh tokens travel only in httpOnly cookies. Clients without that header (mobile, API) keep Bearer.
    AUTH_COOKIES_ENABLED: bool = True
    # Secure flag. Blank = on in production/staging, off otherwise (plain-http local development).
    AUTH_COOKIE_SECURE: Optional[bool] = None
    # "lax" works for the santhoshv.xyz apps (same site, different subdomains). "none" is only for white-label
    # tenant domains on another site and requires Secure; browsers that block third-party cookies will still fail.
    AUTH_COOKIE_SAMESITE: str = "lax"
    # Cookie Domain. Leave blank for host-only cookies. Set to the shared parent (e.g. ".santhoshv.xyz") so the
    # super-admin session cookie also reaches superadmin-backend on a sibling host.
    AUTH_COOKIE_DOMAIN: Optional[str] = None
    # Rollout flag: while true, clients that do NOT send X-UniEx-App still receive tokens in the JSON body
    # (old cached frontends, mobile). Set to false once every browser app is on the cookie release.
    AUTH_LEGACY_TOKEN_BODY: bool = True

    @property
    def auth_cookie_secure(self) -> bool:
        if self.AUTH_COOKIE_SECURE is not None:
            return bool(self.AUTH_COOKIE_SECURE)
        return self.ENV.strip().lower() in ("production", "staging")

    def get_allowed_origins(self) -> List[str]:
        base_origins = _PRODUCTION_ORIGINS if self.is_production else [
            *_DEVELOPMENT_ORIGINS,
            *_PRODUCTION_ORIGINS,
        ]
        raw_origins: List[str] = list(base_origins)

        # 1. Parse ALLOWED_ORIGINS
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

        # 2. Parse CORS_ORIGINS if provided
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

        # Normalize (strip trailing slashes, remove quotes and empty items, deduplicate)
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
            # Deployment overrides may narrow the allowlist or repeat a
            # verified app origin, but cannot add staging, HTTP, IP, or
            # arbitrary hosts to production CORS.
            cleaned = [origin for origin in cleaned if origin in _PRODUCTION_ORIGINS]

        return cleaned

    # --- Email (optional — set EMAIL_ENABLED=true + SMTP creds to activate) ---
    EMAIL_ENABLED: bool = False
    EMAIL_HOST: str = "smtp.gmail.com"
    EMAIL_PORT: int = 587
    EMAIL_USER: str = ""
    EMAIL_PASS: str = ""
    EMAIL_FROM: str = "UniEx <noreply@uniex.in>"
    ADMIN_NOTIFICATION_EMAIL: str = "uniex@gmail.com"

    # --- Uploads ---
    UPLOAD_DIR: str = os.path.abspath(os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "uploads"))
    MAX_UPLOAD_MB: float = 10.0
    # Serve uploaded files from the app. Turn off when a CDN/S3 fronts them.
    SERVE_UPLOADS: bool = True
    
    # --- Media Storage (S3 / R2) ---
    STORAGE_PROVIDER: str = "local" # local, s3
    AWS_ACCESS_KEY_ID: Optional[str] = None
    AWS_SECRET_ACCESS_KEY: Optional[str] = None
    AWS_REGION: Optional[str] = None
    AWS_BUCKET_NAME: Optional[str] = None
    AWS_S3_ENDPOINT_URL: Optional[str] = None
    AWS_S3_CUSTOM_DOMAIN: Optional[str] = None
    AWS_S3_PRESIGNED_EXPIRY_SECONDS: int = 900  # 15 minutes default for presigned URLs

    # --- AWS Textract (rate-card import) ---
    AWS_TEXTRACT_S3_PREFIX: str = "rate-card-imports/"

    # --- Payments ---
    # Opt-in ONLY. When on (and Razorpay keys are absent) payments are
    # marked paid without signature verification. Refused in production.
    PAYMENT_MOCK_MODE: bool = False
    # Read through Settings so .env is honoured; these were os.getenv at
    # module import, which ignored the .env file unless the variable was
    # also exported into the real process environment.
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    # Webhook secret from Razorpay dashboard — required for /api/payments/webhook.
    # Set this in .env; leave blank to disable webhook endpoint.
    RAZORPAY_WEBHOOK_SECRET: str = ""
    # Stripe Billing & Subscriptions
    STRIPE_API_KEY: str = ""
    STRIPE_WEBHOOK_SECRET: str = ""

    # --- Custom Domains & Automated SSL (Cloudflare for SaaS / Caddy) ---
    CLOUDFLARE_API_TOKEN: str = ""
    CLOUDFLARE_ZONE_ID: str = ""
    CUSTOM_DOMAIN_CNAME_TARGET: str = "edge.santhoshv.xyz"

    # --- Sentry APM & Centralized Alerting (UX-153) ---
    SENTRY_DSN: str = ""
    SENTRY_ENVIRONMENT: str = "production"
    SENTRY_TRACES_SAMPLE_RATE: float = 0.1
    SENTRY_PROFILES_SAMPLE_RATE: float = 0.05
    ALERT_WEBHOOK_URL: str = ""  # Slack / Discord webhook for instant P0 alerts

    # --- Shiprocket ---
    SHIPROCKET_EMAIL: str = ""
    SHIPROCKET_PASSWORD: str = ""

    # --- Google OAuth2 (shared by the portal, admin, and super-admin apps) ---
    # From Google Cloud Console → APIs & Services → Credentials. Leave blank
    # to keep the feature disabled (GET /api/auth/google/status reports
    # enabled: false, and every app hides its "Sign in with Google" button).
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    # Must exactly match an "Authorized redirect URI" in the Google Cloud
    # Console client — the backend's own public callback URL, e.g.
    # https://apiuniex.example.com/api/auth/google/callback
    GOOGLE_REDIRECT_URI: str = ""

    # --- Google Address Validation (with a free Nominatim/OSM fallback) ---
    # From Google Cloud Console → APIs & Services → "Address Validation API".
    # Leave ADDRESS_VALIDATION_ENABLED false or the key blank to skip Google
    # entirely and go straight to the free fallback — address_validation_service
    # always has a working path either way.
    GOOGLE_ADDRESS_VALIDATION_API_KEY: str = ""
    ADDRESS_VALIDATION_ENABLED: bool = False

    # --- Notifications / Twilio / 2Factor ---
    TWILIO_ACCOUNT_SID: str = ""
    TWILIO_AUTH_TOKEN: str = ""
    TWILIO_WHATSAPP_FROM: str = "whatsapp:+14155238886"
    # Plain-SMS sender: a Twilio-purchased phone number (E.164, e.g. +1415...)
    # or an approved alphanumeric sender ID. Distinct from TWILIO_WHATSAPP_FROM
    # — WhatsApp and SMS are sent from different Twilio identities. Previously
    # this was read via getattr(settings, "TWILIO_SMS_FROM", "UniEx") in
    # otp_service.py without being declared here, so `extra = "ignore"" below
    # silently dropped it from .env and the fallback literal "UniEx" (not a
    # valid Twilio From value) was sent every time.
    TWILIO_SMS_FROM: str = ""
    TWOFACTOR_API_KEY: str = ""
    TWOFACTOR_SENDER_ID: str = "UNIEX"

    # --- AI voice/WhatsApp channels (app/ai/channels/) ---
    WHATSAPP_API_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_BUSINESS_ACCOUNT_ID: str = ""
    WHATSAPP_VERIFY_TOKEN: str = ""
    WHATSAPP_APP_SECRET: str = ""

    # --- AI configuration (read by app/ai/*) ---
    OPENAI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    LLM_PROVIDER: str = "mock"
    EMBEDDING_PROVIDER: str = "local"
    VECTOR_STORE_PATH: str = "backend/app/ai/rag/knowledge_store.json"
    AI_CONFIDENCE_THRESHOLD: float = 0.85
    AI_DAILY_BUDGET_INR: float = 5000.0
    AI_TENANT_DAILY_BUDGET_INR: float = 1000.0
    AI_TENANT_DAILY_TOKEN_LIMIT: int = 1_000_000
    AI_TIMEOUT_SECONDS: int = 15
    AI_GLOBAL_ENABLED: bool = True
    AI_ALLOW_MOCK_PROVIDER: bool = True
    AI_PILOT_TENANT_IDS: str = ""
    ENABLE_GUARDRAILS: bool = True
    ENABLE_PII_MASKING: bool = True
    TWILIO_PHONE_NUMBER: str = ""
    AI_VOICE_SUPPORT_FALLBACK_PHONE: str = "+919600879666"
    ENABLE_IN_PROCESS_SCHEDULER: bool = True
    DEEPGRAM_API_KEY: str = ""
    ELEVENLABS_API_KEY: str = ""

    # Sales & Quotation Agent scheduled drip follow-ups
    QUOTATION_FOLLOWUP_THRESHOLD_HOURS: int = 24
    QUOTATION_FOLLOWUP_SCAN_INTERVAL_MINUTES: int = 60

    # --- Carrier API credentials (optional — rate-card mode used if absent) ---
    DHL_API_KEY: str = ""
    DHL_API_SECRET: str = ""
    FEDEX_API_KEY: str = ""
    FEDEX_SECRET_KEY: str = ""
    ARAMEX_USERNAME: str = ""
    ARAMEX_PASSWORD: str = ""
    ARAMEX_ACCOUNT_NUMBER: str = ""
    ARAMEX_ACCOUNT_PIN: str = ""
    UPS_CLIENT_ID: str = ""
    UPS_CLIENT_SECRET: str = ""
    UPS_ACCOUNT_NUMBER: str = ""
    DHL_ACCOUNT_NUMBER: str = ""
    DHL_BASE_URL: str = "https://express.api.dhl.com/mydhlapi/test"
    FEDEX_ACCOUNT_NUMBER: str = ""
    FEDEX_BASE_URL: str = "https://apis-sandbox.fedex.com"
    ARAMEX_ACCOUNT_ENTITY: str = ""
    ARAMEX_ACCOUNT_COUNTRY_CODE: str = "IN"
    DPD_DELIS_ID: str = ""
    DPD_PASSWORD: str = ""
    # Shiprocket (email+password auth — token auto-refreshed every 24 h)
    SHIPROCKET_EMAIL: str = ""
    SHIPROCKET_PASSWORD: str = ""
    # Atlantic Courier (Cloud Partner API)
    ATLANTIC_API_BASE_URL: str = "https://cloud.atlanticcourier.net"
    ATLANTIC_USERNAME: str = ""
    ATLANTIC_PASSWORD: str = ""
    ATLANTIC_CUSTOMER_CODE: str = ""
    ATLANTIC_COMPANY_CODE: str = "ACS"
    ATLANTIC_VENDOR_CODE: str = "TC1"
    ATLANTIC_DEFAULT_SERVICE: str = "FEDEX"
    # Skynet
    SKYNET_EMAIL: str = ""
    SKYNET_PASSWORD: str = ""
    # AfterShip (Universal Multi-Carrier Tracking API & Webhooks)
    AFTERSHIP_API_KEY: str = ""
    AFTERSHIP_WEBHOOK_SECRET: str = ""
    AFTERSHIP_BASE_URL: str = "https://api.aftership.com/v4"

    # --- Carrier webhooks ---
    # JSON map of carrier code -> shared secret, e.g.
    #   CARRIER_WEBHOOK_SECRETS='{"fedex":"s1","dhl":"s2"}'
    # A carrier with no secret configured cannot post checkpoints.
    CARRIER_WEBHOOK_SECRETS: str = "{}"

    # --- Cash on pickup & Pickup OTP ---
    PICKUP_OTP_LENGTH: int = 6
    PICKUP_OTP_TTL_MINUTES: int = 15
    CASH_OTP_LENGTH: int = 4
    CASH_OTP_TTL_MINUTES: int = 15
    CASH_OTP_TTL_HOURS: int = 48
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_COOLDOWN_SECONDS: int = 30
    OTP_MAX_RESENDS: int = 3

    # --- Booking confirmation OTP ---
    # When True, POST /shipments requires an `otp_code` verified against an OTP
    # issued by POST /shipments/booking-otp/send.
    #
    # TEMPORARY COMPATIBILITY DEFAULT: this is False because the Flutter
    # customer app does not yet send `otp_code`, and enforcing it unconditionally
    # makes every mobile booking fail with 400. Flip this to True (and set it in
    # production config) once the clients implement the OTP step — the
    # verification path itself is unchanged and still runs whenever a code is
    # supplied.
    REQUIRE_BOOKING_OTP: bool = False

    # --- Cancellation / refunds ---
    # Cancelling before pickup is free. Once a shipment has been picked up (or is
    # further along), this percentage of the shipment total is withheld as a
    # cancellation fee and the remainder is refunded to the customer's wallet.
    # Default 0.0 == full refund even after pickup; set to the desired policy
    # value (e.g. 10.0 for 10%) to actually charge a fee.
    CANCELLATION_FEE_PERCENT_AFTER_PICKUP: float = 0.0

    # --- OTP ---
    # Log the OTP code for local development. Ignored in production; the
    # code must never be logged or returned to the caller there.
    OTP_DEBUG_LOG: bool = False

    # --- Rate limiting (auth endpoints) ---
    # Format: "<count>/<period>" — e.g. "10/minute"
    AUTH_RATE_LIMIT: str = "10/minute"
    PRICING_RATE_LIMIT: str = "30/minute"
    API_RATE_LIMIT: str = "120/minute"
    # Rate limiting is keyed by client IP; an automated test suite is a
    # single IP and would throttle itself. Never disable in production.
    RATE_LIMITS_ENABLED: bool = True
    # These were declared but never referenced; endpoints hardcoded literals.
    AUTH_STRICT_RATE_LIMIT: str = "5/minute"   # register, OTP, password change
    TRACKING_RATE_LIMIT: str = "20/minute"
    WEBHOOK_RATE_LIMIT: str = "120/minute"

    # --- Observability (docs/operations/MONITORING_AND_ALERTING.md) ---
    SERVICE_NAME: str = "backend"
    # Deployed version (git SHA): set by the deploy workflow through the RELEASE environment variable.
    RELEASE: str = "unknown"
    ERROR_REPORTING_ENABLED: bool = True
    # Incoming webhook (Slack/Teams/Discord compatible JSON) for error notifications. It contains a secret token:
    # set it only through the environment/secret manager; it is never logged. Unset = errors are logged only.
    ALERT_WEBHOOK_URL: Optional[str] = None
    ERROR_ALERT_COOLDOWN_SECONDS: int = 600
    CLIENT_ERRORS_ENABLED: bool = True

    # --- Per-tenant rate limits (in addition to the per-IP limits above) ---
    # Counted per tenant for authenticated requests (tenant taken from the verified user, never from a header),
    # shared across workers through REDIS_URL when set. Several windows may be combined: "50/second;1200/minute".
    # Super-admins, health checks, internal routes and anonymous traffic are not counted here.
    TENANT_RATE_LIMITS_ENABLED: bool = True
    TENANT_RATE_LIMIT: str = "1200/minute"
    # Optional per-tenant overrides, server-side only: JSON like {"12": "5000/minute"}.
    TENANT_RATE_LIMIT_OVERRIDES: str = ""

    # Expose /docs and /redoc. Off by default; enable explicitly in dev via .env.
    ENABLE_DOCS: bool = False
    ALLOW_DEV_OTP: bool = False

    # Third-party vendor selection is manual. A tenant's `carrier_assignment_mode = "auto"` only
    # takes effect when this opt-in flag is also enabled (off by default).
    AUTO_VENDOR_ASSIGNMENT_ENABLED: bool = False

    # --- Account lockout after repeated failed logins ---
    MAX_LOGIN_ATTEMPTS: int = 8
    LOCKOUT_MINUTES: int = 5

    # --- Password policy ---
    MIN_PASSWORD_LENGTH: int = 8
    REQUIRE_UPPERCASE: bool = True
    REQUIRE_DIGIT: bool = True

    @property
    def is_production(self) -> bool:
        return self.ENV.strip().lower() == "production"

    @model_validator(mode="after")
    def _guard_production(self):
        if not self.is_production:
            return self

        problems = []
        for field, insecure in _INSECURE_DEFAULTS.items():
            val = getattr(self, field, None)
            if val == insecure or val in _LEGACY_INSECURE_DEFAULTS.get(field, set()):
                problems.append(f"{field} is still the committed default value")
        if self.AUTH_COOKIES_ENABLED and not self.auth_cookie_secure:
            problems.append("AUTH_COOKIE_SECURE must not be false in production")
        if str(self.AUTH_COOKIE_SAMESITE).lower() not in ("lax", "strict", "none"):
            problems.append("AUTH_COOKIE_SAMESITE must be lax, strict or none")
        if str(self.AUTH_COOKIE_SAMESITE).lower() == "none" and not self.auth_cookie_secure:
            problems.append("AUTH_COOKIE_SAMESITE=none requires Secure cookies")
        if "changeme" in self.DATABASE_URL or "uniex_pass" in self.DATABASE_URL:
            problems.append("DATABASE_URL still contains a placeholder password")
        if len(self.INTERNAL_SERVICE_SECRET or "") < 16:
            problems.append("INTERNAL_SERVICE_SECRET must be set explicitly (at least 16 characters); it is no longer derived from JWT_SECRET")
        if len(self.JWT_SECRET) < 32:
            problems.append("JWT_SECRET must be at least 32 characters")

        # Refuse PAYMENT_MOCK_MODE in production — it bypasses signature verification.
        if getattr(self, "PAYMENT_MOCK_MODE", False):
            problems.append("PAYMENT_MOCK_MODE must be False in production")

        # Refuse SQLite fallback in production — data loss risk on container restart.
        if getattr(self, "ALLOW_SQLITE_FALLBACK", False):
            problems.append("ALLOW_SQLITE_FALLBACK must be False in production")

        # Refuse ALLOW_DEV_OTP in production — it leaks dev OTPs in responses.
        if getattr(self, "ALLOW_DEV_OTP", False):
            problems.append("ALLOW_DEV_OTP must be False in production")

        # D-2: Refuse mock LLM in production and require the configured provider's API key.
        llm_provider = (getattr(self, "LLM_PROVIDER", "mock") or "mock").strip().lower()
        if llm_provider == "mock":
            problems.append("LLM_PROVIDER cannot be 'mock' in production; configure 'gemini', 'openai', 'anthropic', or 'local'")
        elif llm_provider == "gemini" and not (getattr(self, "GEMINI_API_KEY", "") or "").strip():
            problems.append("GEMINI_API_KEY is required in production when LLM_PROVIDER='gemini'")
        elif llm_provider == "openai" and not (getattr(self, "OPENAI_API_KEY", "") or "").strip():
            problems.append("OPENAI_API_KEY is required in production when LLM_PROVIDER='openai'")
        elif llm_provider == "anthropic" and not (getattr(self, "ANTHROPIC_API_KEY", "") or "").strip():
            problems.append("ANTHROPIC_API_KEY is required in production when LLM_PROVIDER='anthropic'")
        elif llm_provider == "local" and not (getattr(self, "LOCAL_LLM_URL", "http://localhost:11434/v1") or "").strip():
            problems.append("LOCAL_LLM_URL is required in production when LLM_PROVIDER='local'")
        elif llm_provider not in ("gemini", "openai", "anthropic", "local"):
            problems.append(f"Unsupported LLM_PROVIDER '{llm_provider}' in production")

        if problems:
            sep = chr(10) + "  - "
            raise ValueError(
                "Refusing to start in production:" + sep + sep.join(problems)
            )
        return self

    def check_ai_credentials(self) -> Dict[str, str]:
        """Audit configuration status for third-party AI/channel credentials without exposing secrets."""
        results: Dict[str, str] = {}
        provider = (self.LLM_PROVIDER or "mock").lower()
        for env_key, provider_name in (
            ("OPENAI_API_KEY", "openai"),
            ("ANTHROPIC_API_KEY", "anthropic"),
            ("GEMINI_API_KEY", "gemini"),
        ):
            present = bool(getattr(self, env_key, ""))
            if present:
                results[env_key] = "PRESENT"
            elif provider == provider_name:
                results[env_key] = f"MISSING (REQUIRED for provider '{provider_name}')"
            else:
                results[env_key] = "MISSING (OPTIONAL)"

        for env_key in (
            "WHATSAPP_API_TOKEN",
            "WHATSAPP_PHONE_NUMBER_ID",
            "WHATSAPP_VERIFY_TOKEN",
            "WHATSAPP_APP_SECRET",
            "TWILIO_ACCOUNT_SID",
            "TWILIO_AUTH_TOKEN",
            "TWILIO_PHONE_NUMBER",
            "DEEPGRAM_API_KEY",
            "ELEVENLABS_API_KEY",
            "REDIS_URL",
        ):
            results[env_key] = "PRESENT" if getattr(self, env_key, "") else "MISSING (OPTIONAL)"

        results["VECTOR_STORE"] = "PRESENT (LOCAL JSON - NO THIRD-PARTY API KEY REQUIRED)"
        return results

    def print_credential_status(self) -> None:
        """Prints safe credential status table with zero secrets exposed."""
        statuses = self.check_ai_credentials()
        print("\n" + "=" * 55)
        print("AI CONFIGURATION CHECK")
        print("=" * 55)
        for key, status in statuses.items():
            print(f"{key:<26} {status}")
        print("=" * 55 + "\n")

    class Config:
        env_file = (".env", "backend/.env")
        extra = "ignore"


settings = Settings()
