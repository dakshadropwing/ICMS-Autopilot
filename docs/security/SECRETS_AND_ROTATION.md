# Secrets: where they live, how deployment checks them, and how to rotate them

No secret value appears in this document, in the repository, or in CI output. Names only.

## 1. Rules

1. **Real credentials live only in the deployment environment or the secret manager.** For the GitHub Actions deploy that is **GitHub Actions secrets** (Settings → Secrets and variables → Actions); on the Raspberry Pi stack it is the server-side, untracked, `chmod 600` `.env` files; the documented target for a managed setup is **AWS Secrets Manager / SSM** (`docs/BACKEND_ARCHITECTURE.md`).
2. **No literal fallback anywhere.** Compose files use `${NAME:?message}`, which stops `docker compose` with a clear message that names the variable and prints no value. The deploy workflow has no `|| 'literal'` defaults and checks every required secret first (section 3).
3. **Production refuses placeholders.** `backend/app/core/config.py` and `superadmin-backend/app/core/config.py` refuse to start with `ENV=production` if `JWT_SECRET` or `INTERNAL_SERVICE_SECRET` is a committed default, if `DATABASE_URL` still has a placeholder password, or if a secret is too short. `INTERNAL_SERVICE_SECRET` is no longer derived from `JWT_SECRET`.
4. **Development and tests** use the clearly named placeholders in `*.env.example` (`CHANGE_ME_…`, the `icms-secret-key-change-in-production-…` development default) and per-run random values (`backend/start_dev.sh`). They are not credentials and production rejects them. Test fixtures that look like keys are allow-listed in `.gitleaks.toml` for the test directories only.
5. **Git history is not rewritten** by this change. Anything already committed is treated as exposed and is handled by **rotation** (section 5). A history rewrite would change every commit hash for everyone and needs an explicit decision and coordination from the repository owners.

## 2. Required secret names

Set each of these as a **GitHub Actions secret** for the deploy workflow (`.github/workflows/deploy.yml`) and, for the Pi stack, in the server's root `.env` (compose) and `backend/.env` / `superadmin-backend/.env` (the services). The `.env.example` files list every name.

| Name | Used by | Notes |
|---|---|---|
| `POSTGRES_PASSWORD` | compose, `postgres` service, backend `DATABASE_URL` | URL-safe characters only (it is embedded in a URL), e.g. `openssl rand -hex 24` |
| `POSTGRES_SUPERADMIN_PASSWORD` | compose, `postgres-superadmin`, superadmin-backend `DATABASE_URL` | different from the one above |
| `DATABASE_URL` | monolith backend (workflow secret) | built from `POSTGRES_PASSWORD` |
| `JWT_SECRET` | both backends (must be identical) | at least 32 characters |
| `INTERNAL_SERVICE_SECRET` | both backends (must be identical) | at least 16 characters, different from `JWT_SECRET` |
| `ENCRYPTION_KEY` | superadmin-backend (encrypts stored carrier/payment credentials) | **do not rotate by replacing**, see 5.4 |
| `MFA_ENCRYPTION_KEY` | monolith (superadmin MFA secrets) | optional; if unset it is derived from `JWT_SECRET` |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | portal build (browser key) | restrict by HTTP referrer in Google Cloud |
| `GOOGLE_MAPS_API_KEY`, `GOOGLE_ADDRESS_VALIDATION_API_KEY` | monolith `.env` (server keys) | restrict by API and IP |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | payments | |
| `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` | SMTP for both backends | |
| `ATLANTIC_USERNAME`, `ATLANTIC_PASSWORD`, `ATLANTIC_CUSTOMER_CODE` | Atlantic carrier API | `ATLANTIC_API_BASE_URL` has a public default |
| `CARRIER_WEBHOOK_SECRETS` | carrier webhook verification | |
| `EC2_HOST`, `EC2_USERNAME`, `EC2_SSH_KEY` | deploy job | |
| Optional integrations | | `TWILIO_ACCOUNT_SID/AUTH_TOKEN/WHATSAPP_FROM`, `TWOFACTOR_API_KEY`, `MSG91_API_KEY/TEMPLATE_BOOKING`, `DHL_API_KEY/SECRET`, `FEDEX_API_KEY/SECRET_KEY`, `SKYNET_EMAIL/PASSWORD`, `ARAMEX_*`, `UPS_CLIENT_ID/SECRET`, `SHIPROCKET_EMAIL/PASSWORD` |

## 3. How deployment fails when a secret is missing

* **GitHub deploy:** the first step, "Verify required secrets are configured", lists the **names** of any missing required secret and exits non-zero before anything is built, copied or restarted. Values are never echoed (they are also masked by GitHub). On the server, the workflow stops if the environment files did not arrive; there is no generated fallback file.
* **Compose (Pi or EC2):** `docker compose …` stops with `required variable NAME is missing a value: NAME is required (set it in the deployment environment or secret manager; no default is provided)`.
* **Backends:** in production they exit at start-up listing the problem ("JWT_SECRET is still the committed default value"), never the value.

## 4. Secret scanning in CI

`.github/workflows/secret-scan.yml` runs **gitleaks** (pinned image, config `.gitleaks.toml`) on every push to `main`, every pull request, weekly, and on demand:

* **Current files:** no baseline; any finding fails the job.
* **Full git history:** fails on any finding **not** in `.gitleaks-baseline.json`. The baseline holds the 89 findings already in history (fingerprints, file, commit, line; the secret and match fields are redacted). Entries leave the baseline only by being rotated and then regenerated: `gitleaks git . -c .gitleaks.toml --redact -r .gitleaks-baseline.json`.
* Output is redacted (`--redact`); a failing run prints rule, file and line, not the value.

gitleaks was chosen because no scanner was documented as approved in the repository. If the owners approve a different one, replace the two jobs; the rest of this process stays the same.

Run locally: `docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:v8.21.2 dir /repo -c /repo/.gitleaks.toml --redact`.

## 5. Rotation

Rotation is done with the service that issued the credential. Order matters: **create the new credential, deploy it to every consumer, confirm they work with it, only then revoke the old one, and finally confirm the old one is rejected.** Do one credential at a time and keep the previous value available until the check in step 4 of that credential passes.

### 5.1 Which credentials were exposed

Found by the history scan (counts of findings; values deliberately not listed):

| Where it was committed | Credential type | Rotate with |
|---|---|---|
| `docker-compose.yml`, `docker-compose.pi.yml` (several commits) | PostgreSQL passwords (two databases), `JWT_SECRET`, `INTERNAL_SERVICE_SECRET` defaults, a Google Maps browser key | 5.2, 5.3, 5.5 |
| `.github/workflows/deploy.yml` (4 commits) | Atlantic carrier username/password/customer code defaults, SMTP password default, `ENCRYPTION_KEY` default, JWT/internal secret defaults | 5.6, 5.7, 5.4, 5.2 |
| `backend/.env` (1 commit, since removed from tracking) | whatever the file held at that time: JWT/internal secrets, encryption keys, Google API keys, database URL | rotate everything in that file's variable list |
| `apps/unified-portal/src/lib/pincode.ts`, `backend/.env` | Google API keys | 5.5 |
| `apps/admin/src/app/(portal)/components/SettingsSection.tsx` (3 commits) | a Stripe-style key; may be a sample, confirm in the Stripe dashboard | 5.8 |
| `old/payment/config.php`, `application/old/payment/config.php`, `application/old/*.php`, `application/views/*.php` | legacy payment-gateway and API credentials, sample JWTs | 5.8 (issuer of each) |
| `uniex-pi-deploy/ssl/key.pem` (1 commit) | a TLS private key | re-issue the certificate with a new key and revoke the old certificate |
| `UNIEX_COMPLETE_PLATFORM_AUDIT.md`, `docs/workflows/*`, `UniEx_ICMS_Feature_Review.log`, `scripts/capture_full_golden_flow.py`, `backend/start_dev.sh` | documentation samples and dev values (current files now redacted) | confirm none was ever real; rotate if it was |

### 5.2 `JWT_SECRET` (both backends, must match)

1. Generate: `python -c "import secrets; print(secrets.token_hex(32))"`.
2. Store in GitHub secret `JWT_SECRET` and in the Pi `.env` files of both backends.
3. Restart both backends together. **All users are signed out** (every access and refresh token becomes invalid): do it in a quiet period.
4. Verify: an old token returns 401, a new login works, superadmin-backend to monolith calls succeed.

### 5.3 `INTERNAL_SERVICE_SECRET` (both backends)

1. Generate a different 64-hex value. 2. Set it for both services. 3. Restart monolith and superadmin-backend together; between the two restarts internal calls briefly fail. 4. Verify: a request to an `/api/internal/...` route with the old value returns 401/403, with the new value 200.

### 5.4 `ENCRYPTION_KEY` (superadmin-backend)

It encrypts stored carrier and payment credentials. Replacing it makes them unreadable. Rotate the **credentials it protects** (5.6, 5.8) first, then change the key and re-enter them through the superadmin UI, or write a one-off re-encryption script that reads with the old key and writes with the new key before the old key is removed.

### 5.5 Google API keys

Create a new key in Google Cloud (browser key restricted by referrer; server keys restricted by API and IP), put it in `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` / `GOOGLE_MAPS_API_KEY` / `GOOGLE_ADDRESS_VALIDATION_API_KEY`, redeploy (the browser key is baked into the portal build), then **delete the old key** in the console. Verify: a request with the old key returns `REQUEST_DENIED`.

### 5.6 Atlantic carrier credentials

Ask Atlantic to issue new credentials (or reset the password) for the account, set `ATLANTIC_USERNAME`, `ATLANTIC_PASSWORD`, `ATLANTIC_CUSTOMER_CODE`, deploy, create a test booking or rate call, then have Atlantic disable the old password. Verify the old one is rejected.

### 5.7 SMTP password

Reset the mailbox password with the mail provider, set `EMAIL_PASS` (and `SMTP_PASSWORD` for superadmin-backend), deploy, send a test email, confirm the old password fails to authenticate.

### 5.8 Payment and other third parties

Razorpay: roll the key secret and webhook secret in the dashboard (it keeps the old key active during the roll window), deploy, place a test payment and webhook, then revoke the old key. Stripe / legacy gateway keys: revoke in the issuer's dashboard if they were ever live.

### 5.9 PostgreSQL passwords (two databases)

1. Generate the new password (URL-safe). 2. With the old password still working: `ALTER USER uniex WITH PASSWORD '<new>';` on each database. 3. Update `POSTGRES_PASSWORD` / `POSTGRES_SUPERADMIN_PASSWORD` in the root `.env`, `DATABASE_URL` in `backend/.env` and `superadmin-backend/.env` (and the GitHub secrets). 4. Restart the backends. 5. Verify the old password is rejected (`psql` with it fails) and the app works. The postgres container's `POSTGRES_PASSWORD` variable only matters when the data directory is first created; changing it does not change the existing user, hence step 2.

### 5.10 After rotating

* Regenerate the baseline (section 4) so rotated entries leave it, and keep the old values out of every file.
* Record the date and who rotated what in the team's secret register (names and dates only).
* If any exposed credential could have been used (provider logs show use you did not make), follow the incident process; for KYC data see `docs/security/KYC_FILE_EXPOSURE_REVIEW_2026-10-27.md`.
