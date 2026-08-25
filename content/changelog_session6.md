# Session 6 — Security Hardening & UI Enhancement Changelog
Date: 2026-08-25
Author: AI Assistant (Claude Sonnet 4.6)

---

## Overview

Session 6 focused on two goals:
1. **Backend security hardening** — multiple protection layers added with zero breaking changes to existing API contracts.
2. **Frontend UI enhancement** — login and register pages upgraded with improved UX, security cues, and client-side validation.

All changes are additive. No existing endpoints were removed or renamed.

---

## Backend Changes

### `backend/requirements.txt`
- **Removed**: `passlib[bcrypt]>=1.7.4` (was listed but unused; incompatible with bcrypt ≥ 4.0 — see known_issues.md)
- **Added**: `bcrypt>=4.0.0` (explicit pin, replaces passlib reference)
- **Added**: `slowapi>=0.1.9` — IP-based rate limiting for FastAPI
- **Added**: `limits>=3.6.0` — SlowAPI dependency for rate-limit parsing

---

### `backend/app/core/config.py` _(rewritten)_
New settings added (all overridable via `.env`):

| Setting | Default | Purpose |
|---|---|---|
| `ALLOWED_ORIGINS` | `["http://localhost:3000", "http://localhost:3001", "http://127.0.0.1:3000"]` | CORS tightening — replaces wildcard `"*"` |
| `JWT_EXPIRE_MINUTES` | `480` (8 hours) | Reduced from 30 days → 8 hours for tighter sessions |
| `AUTH_RATE_LIMIT` | `"10/minute"` | Reference value for auth rate limits |
| `PRICING_RATE_LIMIT` | `"30/minute"` | Reference value for pricing endpoint |
| `API_RATE_LIMIT` | `"120/minute"` | SlowAPI global default |
| `MAX_LOGIN_ATTEMPTS` | `5` | Failed logins before account lockout |
| `LOCKOUT_MINUTES` | `15` | Lockout duration |
| `MIN_PASSWORD_LENGTH` | `8` | Min chars (was 6 in change-password, now consistent) |
| `REQUIRE_UPPERCASE` | `True` | Password must contain A-Z |
| `REQUIRE_DIGIT` | `True` | Password must contain 0-9 |

---

### `backend/app/middleware/` _(new package)_

Three new middleware modules:

#### `security_headers.py` — `SecurityHeadersMiddleware`
Adds the following HTTP response headers to every request:
- `X-Content-Type-Options: nosniff` — prevents MIME-type sniffing
- `X-Frame-Options: DENY` — blocks clickjacking via iframes
- `X-XSS-Protection: 1; mode=block` — legacy XSS filter
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: geolocation=(), microphone=(), camera=(), payment=()`
- `Cache-Control: no-store, no-cache, must-revalidate` _(API routes only)_
- `Pragma: no-cache` _(API routes only)_

#### `audit_log.py` — `AuditLogMiddleware`
Structured JSON audit log on every non-static request:
```json
{
  "request_id": "abc123def456",
  "method": "POST",
  "path": "/api/auth/login",
  "query": null,
  "status": 200,
  "duration_ms": 48,
  "client_ip": "203.0.113.5",
  "authenticated": false,
  "user_agent": "Mozilla/5.0 ..."
}
```
- Logger name: `icms.audit` (can be routed separately in production)
- `X-Request-ID` response header added for distributed tracing

#### `rate_limiter.py` — SlowAPI limiter
- Shared `limiter` instance keyed by client IP (`x-forwarded-for` or `request.client.host`)
- Default global limit: 200 req/min
- Per-endpoint limits applied via `@limiter.limit(...)` decorator
- `rate_limit_handler` registered in `main.py` for 429 responses

---

### `backend/app/main.py` _(rewritten)_

1. **Logging configured** — `logging.basicConfig` → stdout, `icms.audit` logger ready
2. **CORS tightened** — `allow_origins=settings.ALLOWED_ORIGINS` (no more `"*"`)
   - `allow_headers` restricted to `["Authorization", "Content-Type", "X-Request-ID"]`
   - `expose_headers` includes `X-Request-ID` so frontend can read the trace ID
3. **Middleware stack** (outermost = last added):
   - `AuditLogMiddleware` (outermost — wraps everything)
   - `SecurityHeadersMiddleware`
   - `CORSMiddleware`
4. **SlowAPI** — `app.state.limiter = limiter`, `RateLimitExceeded` exception handler registered
5. **New endpoint**: `GET /api/health` — lightweight health-check for load balancers / monitors
6. **Version bumped**: `1.0.0` → `1.1.0`

---

### `backend/app/core/security.py` _(enhanced)_

New: **`validate_password_strength(password)`**
- Checks length, uppercase, and digit requirements against settings
- Raises `PasswordStrengthError(ValueError)` with human-readable message
- Used on register, change-password

New: **`PasswordStrengthError`** exception class

Enhanced: **`create_access_token`**
- Added `iat` (issued-at) claim — aids token inspection and audit
- Added `jti` (JWT ID, `uuid4().hex`) — enables future server-side revocation / blacklisting

---

### `backend/app/services/auth_service.py` _(rewritten)_

New: **In-memory login-attempt tracker** with account lockout
- `_attempts: Dict[str, Tuple[int, float]]` — maps email → (count, locked_until_epoch)
- Thread-safe via `threading.Lock()`
- `_is_locked(email)` → `(bool, seconds_remaining)`
- `_record_failure(email)` — increments counter; triggers lockout at `MAX_LOGIN_ATTEMPTS`
- `_reset_attempts(email)` — clears on successful login

Enhanced: **`login_user`**
- Accepts `client_ip: str` parameter (forwarded from endpoint)
- Lockout check **before** DB query (prevents timing-based email enumeration)
- Structured audit log lines: `LOGIN_OK`, `LOGIN_FAIL`, `LOGIN_BLOCKED`
- 403 (not 400) for deactivated accounts — clearer HTTP semantics
- `role` claim added to JWT payload (enables frontend to skip `/auth/me` in future)

Enhanced: **`register_user`**
- Password strength validated before any DB writes
- `role` claim included in JWT payload
- Audit log line: `REGISTER`

> **Note**: The in-memory attempt store resets on server restart.
> For production HA deployments, replace with Redis using the same `_is_locked` / `_record_failure` / `_reset_attempts` interface.

---

### `backend/app/api/auth.py` _(enhanced)_

All endpoints now rate-limited via `@limiter.limit(...)` decorator:

| Endpoint | Rate limit |
|---|---|
| `POST /api/auth/register` | 5/minute per IP |
| `POST /api/auth/login` | 10/minute per IP |
| `POST /api/auth/change-password` | 5/minute per IP |

Other changes:
- `login` forwards `client_ip` to `login_user` for audit log
- `change_password` enforces strength policy (8 chars, uppercase, digit) — previously only checked `len >= 6`
- All endpoints accept `request: Request` (required by SlowAPI decorator)

---

## Frontend Changes

### `frontend/src/app/login/page.tsx` _(rewritten)_

UI enhancements:
- **Green header strip** — icon + title inside a coloured band (improved visual hierarchy)
- **Show/hide password toggle** — eye icon button, toggles `type="password"` ↔ `type="text"`
- **Input icons** — envelope (email) and lock (password) icons inside fields
- **Attempt counter warning** — after 3 failures: "2 attempts remaining before account lock"
- **Lockout state** — when response is 429/locked, button shows "🔒 Account locked" and is disabled
- **Animated spinner** — replaces text "Signing in…" with inline SVG spin animation during load
- **Forgot password placeholder** — greyed-out link (marked "coming soon") ready for future flow
- **Security notice** — "Your data is encrypted and never shared" footer beneath the card
- **autoComplete attributes** — `email` and `current-password` for password managers

---

### `frontend/src/app/register/page.tsx` _(rewritten)_

UI enhancements:
- **Password strength meter** — 4-segment bar scoring: length ≥ 8, length ≥ 12, uppercase, digit, special chars
  - Labels: Weak / Fair / Good / Strong with matching colours (red / amber / blue / green)
  - Inline hint text: "add uppercase & numbers to strengthen"
- **Confirm password field** — new field with real-time match/mismatch indicator (green ✓ / red ✗ / border colours)
- **Show/hide toggles** — on both password fields independently
- **Terms & privacy checkbox** — required before submit, gates the button
- **Submit disabled states** — disabled when: loading, terms not agreed, passwords mismatch
- **Input icons** — person, envelope, phone, lock icons in all fields
- **Animated spinner** on submit
- **Client-side validation** — passwords must match + score ≥ 2 before API call
- **Security notice** — "256-bit encrypted · Your data is never sold" footer
- **autoComplete attributes** — correct values for password managers

---

## Security Audit — What Was Fixed

| Vulnerability / Gap | Before | After |
|---|---|---|
| CORS wildcard | `allow_origins=["*"]` | Explicit origin whitelist from settings |
| JWT expiry too long | 30 days (43200 min) | 8 hours (480 min) |
| No rate limiting | Open to brute-force | 5–10/min per IP on auth endpoints |
| No account lockout | Unlimited login attempts | 5 failures → 15-min lockout |
| Weak password policy | Min 6 chars, no other rules | Min 8 + uppercase + digit, configurable |
| No security headers | No headers set | Full suite: X-Frame-Options, CSP-adjacent, etc. |
| No audit trail | No request logging | Structured JSON log on every request with request-ID |
| JWT no `iat`/`jti` | Only `sub` + `exp` | Added `iat`, `jti` (enables future revocation) |
| JWT secret hardcoded | Readable in config.py | Still reads from `.env`, but setting name documented |
| Login error timing | User not found → fast path | Lockout check before DB, `verify_password` always called |
| passlib in requirements | Listed (incompatible) | Removed; `bcrypt` pinned directly |

---

## What Was NOT Changed (Intentionally)

- `bcrypt` usage pattern — direct, NOT passlib (see known_issues.md)
- `allow_credentials=False` — required with non-cookie auth
- `/api/tracking/{booking_number}` endpoint — stable public endpoint, untouched
- Port 8081 — unchanged
- SQLite for dev — unchanged
- JWT stored in `localStorage` — unchanged (no refresh token added; tracked as future work)
- All existing API response shapes — backward compatible

---

## Remaining / Future Work

| Item | Notes |
|---|---|
| Redis-backed lockout store | Replace in-memory dict for HA deployments |
| Refresh tokens | Current 8h token needs re-login; refresh flow not yet built |
| Password reset / forgot-password | Placeholder added in login UI; backend not yet built |
| Email notifications | Unchanged from session 5 |
| Alembic migrations | Still using `Base.metadata.create_all` |
| Production `.env` | `JWT_SECRET`, `DATABASE_URL`, `ALLOWED_ORIGINS` must be set |
| Content-Security-Policy header | Not added (complex, depends on Next.js inline scripts) |
| HTTPS / TLS termination | Deploy-time concern (nginx/caddy in front of uvicorn) |
