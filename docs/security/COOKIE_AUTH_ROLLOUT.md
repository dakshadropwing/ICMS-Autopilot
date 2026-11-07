# Cookie-based browser authentication: design, configuration and rollout

The portal, admin and super-admin apps no longer hold access or refresh tokens in JavaScript or `localStorage`. The backend issues them as `httpOnly` cookies. No secret value appears in this document.

## 1. How it works

| Item | Behaviour |
|---|---|
| App id | Each app sends `X-UniEx-App: portal \| admin \| super-admin` on every API call. Cookies are per app (`uniex_<app>_at`, `uniex_<app>_rt`), so signing in to the admin app does not replace a customer session in the same browser. |
| Access cookie | `uniex_<app>_at`, `Path=/`, `Max-Age` = `JWT_EXPIRE_MINUTES`. Read by both backends (same JWT secret). |
| Refresh cookie | `uniex_<app>_rt`, `Path=/api/auth` (only sent to auth endpoints), `Max-Age` = `REFRESH_TOKEN_DAYS`. Rotated on every refresh; reuse of an old one revokes the whole family and clears the cookies. |
| Attributes | `HttpOnly`; `Secure` automatically in `production`/`staging`; `SameSite` from `AUTH_COOKIE_SAMESITE` (default `lax`); `Domain` from `AUTH_COOKIE_DOMAIN` (blank = host-only). |
| Login / register / OTP / MFA / Google verify / impersonation redeem | Set the cookies. The JSON body has `csrf_token` and **no tokens** for cookie clients. |
| `GET /api/auth/session` | Session restoration: the signed-in user plus the CSRF token. |
| `POST /api/auth/refresh` | Reads the refresh cookie (no body), rotates both cookies, returns a new `csrf_token`. Requires a trusted `Origin`. |
| `POST /api/auth/logout` | Revokes the refresh token and session, clears both cookies even if the token is already gone. Requires a trusted `Origin`. |
| Bearer / API keys / mobile | Unchanged: clients that do not send `X-UniEx-App` keep using `Authorization: Bearer`. |

### CSRF

Cookie-authenticated `POST/PUT/PATCH/DELETE` requests (every route that uses `get_current_user` or superadmin-backend's claims dependencies) must pass **both**:

1. `Origin` (or, if absent, `Referer`) is one of the configured trusted origins, and
2. `X-CSRF-Token` is a valid token bound to the authenticated user and app (HMAC-signed with a key derived from `JWT_SECRET`; valid as long as the refresh token).

Safe methods are never checked. Bearer requests are not checked (no ambient credential). A 401 from a missing/expired cookie is not a CSRF error. `/auth/refresh` and `/auth/logout` carry no CSRF token (a reloaded page may not have one) but require the trusted `Origin`, the `X-UniEx-App` header, and rely on the path-scoped `SameSite` refresh cookie. The CORS allow-list means a cross-site page cannot send the custom headers, which forces a pre-flight that it fails.

### CORS

`allow_origins` is the explicit list from `ALLOWED_ORIGINS` / `CORS_ORIGINS` plus built-in defaults (the `customer.`, `admins.` and `superadmins.santhoshv.xyz` hosts and local dev ports). There is **no wildcard and no regex** (the former `*.santhoshv.xyz` regex was removed). `allow_credentials=true`, explicit methods and headers. In production `http://` origins are dropped. The 503 maintenance response only echoes trusted origins.

### Google SSO (redirect flow)

* `/api/auth/google/login` sets a short-lived `httpOnly` `uniex_oauth_state` cookie holding the state nonce and signs an **expiring** state (10 minutes).
* `/api/auth/google/callback` rejects: bad or expired state signature, a nonce that does not match the browser's cookie (login CSRF / replay), a post-login origin that is not exactly in the trusted list (falls back to the app's configured URL), and the existing account rules (verified email, staff-only apps, MFA accounts blocked).
* On success it sets the session cookies and redirects to `<app>/auth/sso-callback?provider=google&tenant_id=<id>`. **No token is ever in the URL, fragment or history**; the app then calls `GET /api/auth/session`.
* If `AUTH_COOKIES_ENABLED=false` the redirect flow is unavailable (`error=sso_unavailable`); it never falls back to a URL token.

WebSockets (live support, log stream): the browser sends the cookie on the handshake; the URL carries `?app=<id>` only, and the handshake `Origin` must be trusted. The old `?token=` form works only while `AUTH_LEGACY_TOKEN_BODY=true`.

## 2. Configuration per environment (both backends unless noted)

| Setting | Development | Staging | Production |
|---|---|---|---|
| `ENV` | `development` | `staging` | `production` |
| `AUTH_COOKIES_ENABLED` | `true` | `true` | `true` |
| `AUTH_COOKIE_SECURE` | blank (off over http) | blank (on) | blank (on); the app refuses to start with `false` |
| `AUTH_COOKIE_SAMESITE` | `lax` | `lax` | `lax` (use `none` only for cross-site white-label domains; requires Secure) |
| `AUTH_COOKIE_DOMAIN` | blank (cookies are shared across `localhost` ports; per-app names keep them apart) | shared parent, e.g. `.staging.example.com` | shared parent of the app and API hosts, e.g. `.santhoshv.xyz`; **required** for the super-admin app so the cookie reaches `superapi.` as well as `mainapi.` |
| `ALLOWED_ORIGINS` | defaults include `localhost:3000-3002` | the staging app origins | every production app origin, `https` only |
| `FRONTEND_URL`, `ADMIN_URL`, `SUPERADMIN_URL`, `GOOGLE_REDIRECT_URI` | localhost | staging URLs | production URLs; the Google console must list the exact redirect URI |
| `AUTH_LEGACY_TOKEN_BODY` | `true` | `true`, then `false` when validated | `true` during rollout, then `false` (section 3) |
| `REFRESH_TOKEN_DAYS`, `JWT_SECRET` | identical on both backends | identical | identical |

Constraints of the current deployment (Cloudflare tunnel, hosts `customer.`, `admins.`, `superadmins.`, `mainapi.`, `superapi.santhoshv.xyz`): app and API hosts share the registrable domain, so `SameSite=Lax` cookies are sent on credentialed fetches. A `Domain=.santhoshv.xyz` cookie is also sent to every other subdomain of that domain: do not host untrusted content there. **White-label tenant domains on another registrable domain are cross-site**: they need `SameSite=None; Secure` and a browser that allows third-party cookies, or an API hostname under the tenant's own domain. That is not solved here and must be validated per tenant before relying on it.

## 3. Rollout plan

Order matters: **backends first, then frontends; roll back in the reverse order.**

0. **Staging validation** (before production): deploy both backends and the three apps to staging with the staging values above. Check, in a real browser: login, refresh after the access cookie expires (shorten `JWT_EXPIRE_MINUTES` for the test), logout (cookies cleared in dev tools), a POST without the CSRF header is rejected, Google sign-in for each app leaves no token in the address bar or history, impersonation from super-admin into admin, live-support WebSocket, and a cookie session from the super-admin app against `superapi.`.
1. **Confirm the origin list.** The wildcard regex is gone: before deploying, make sure every origin that calls the APIs is in `ALLOWED_ORIGINS` or the defaults, otherwise browsers get CORS failures.
2. **Deploy both backends** with `AUTH_COOKIES_ENABLED=true` and `AUTH_LEGACY_TOKEN_BODY=true`. Old, cached frontends keep working with Bearer tokens; nothing changes for mobile/API clients.
3. **Deploy the three frontends** (they bake in `NEXT_PUBLIC_API_URL`). Existing browser sessions are **not migrated**: users sign in once again, which is deliberate (it replaces a token that JavaScript could read). On first load each app deletes any `icms_token` / `icms_refresh_token` left in `localStorage`.
4. **Watch the request log** (`auth_mode` field: `cookie`, `bearer`, `none`). When browser traffic with `auth_mode=bearer` has stopped (only API-key / mobile clients remain) and cached old bundles have aged out, set `AUTH_LEGACY_TOKEN_BODY=false` on both backends. From then on no endpoint returns tokens in a body and the WebSocket `?token=` form is refused. **Blocker to check first:** any mobile or script client that signs in with email/password and reads `access_token` from the response must move to API keys or send `X-UniEx-App` (it would then receive cookies, not tokens); this change cannot determine whether such clients exist.
5. **Revoke legacy sessions.** Refresh tokens issued before the migration were stored in browsers and stay valid for `REFRESH_TOKEN_DAYS`. After step 4, revoke them (for example `UPDATE refresh_tokens SET revoked_at = now() WHERE revoked_at IS NULL` after taking a backup, or rotate `JWT_SECRET` following `SECRETS_AND_ROTATION.md`, which also signs everyone out). Do this in a quiet period.

### Rollback

* **Frontend problem:** redeploy the previous frontend images. They use Bearer tokens and work against the new backend while `AUTH_LEGACY_TOKEN_BODY=true`.
* **Backend problem:** roll back the **frontends first**, then the backends. A previous backend ignores `X-UniEx-App` and returns tokens in the body, which the new frontends discard, so new frontends cannot sign in against an old backend.
* **Emergency switch:** `AUTH_COOKIES_ENABLED=false` stops issuing/reading cookies and disables the Google redirect flow; use it only together with a frontend rollback.
* Cookies already issued are harmless to old code (it never reads them) and expire on their own.

### Not covered / limits

Verified locally with automated tests (backend, superadmin-backend, api-client) and typechecks/builds. **Not verified in a real browser against the live hosts:** cross-site cookie behaviour on Safari/iOS (ITP), the Cloudflare tunnel's handling of `Set-Cookie`, tenant custom domains, and the live Google console configuration. Do the staging validation in step 0.
