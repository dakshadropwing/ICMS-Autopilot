# KYC and uploaded-file exposure: review, fixes and access-log review

**Date:** 2026-10-27 · **Branch:** `feature/manifest-hub-ownership` · **Status:** fixed in code and tested; **not yet deployed**, so the live backend still has every exposure listed in section 2 until it is rebuilt.

Handling note: this report contains no document contents, storage paths, tokens, addresses or user identifiers. Requested paths are referred to only by class.

## 1. Scope and sources

Reviewed: authentication and role/tenant dependencies (`app/core/deps.py`), `GET /api/kyc/file/{path}` and the other KYC routes (`app/api/kyc.py`), shipment document routes (`app/api/documents.py`), the service-to-service routes (`app/api/internal.py`), the `/uploads` and `/api/uploads` mounts (`app/main.py`), file storage (`app/core/storage.py`, `UPLOAD_DIR`, `STORAGE_PROVIDER`), CORS and security-header middleware, request logging, and Docker log retention for `uniex_backend`.

**"UniEx Multi-Tenant Infrastructure Strategy and Revised Plan" (2026-10-23): not found.** It is not in the repository or the home directory, so nothing here is checked against it. If it sets rules for document storage, signed URLs, log retention or incident escalation, they still need to be compared with this report.

Facts about the system that matter below: authentication is a Bearer header only (no cookie), so a browser new tab, iframe or `<img>` cannot authenticate; storage flattens a sub-directory such as `kyc/21` to the single folder `kyc_21`, so live KYC files sit in `uploads/kyc_<user id>/<uuid>.<ext>`; the live volume currently holds a `kyc_21` folder and a `manifests` folder.

## 2. Paths that could expose KYC documents or other uploads (before the fix)

| # | Path | Problem |
|---|---|---|
| 1 | `GET /api/kyc/file/{path}` | No authentication at all. Containment used `startswith` on a normalised path (a sibling directory such as `<uploads>_x` passes) and did not resolve symlinks. It served any file under the upload root, not only KYC, and when a `*.pdf` path containing "kyc" did not exist it **created** a sample PDF there. Replied with `Access-Control-Allow-Origin: *` and `frame-ancestors *`. |
| 2 | `/uploads/**` and `/api/uploads/**` (static mounts) | Public, unauthenticated, over the whole upload directory: KYC (`kyc_<id>/`), OCR scratch uploads (`ocr_temp/`, ID images), shipment documents and photos, proof-of-delivery, vendor bills, manifests, branding and CMS media. Names are random UUIDs, but the URLs are returned by APIs and stored in the database. |
| 3 | `GET /api/kyc/view/{id}`, `GET /api/kyc/{id}/download` | Authenticated, but any admin or operations user of **any tenant** could read **any tenant's** document by integer id (cross-tenant IDOR). Wildcard CORS and `frame-ancestors *`. Generated and wrote a fallback PDF to a path taken from the database. |
| 4 | `GET /api/shipments/{id}/kyc`, `.../documents/merged`, `.../download-all`, `.../all-documents` | Reachable **without logging in** by supplying `booking_number` (printed on labels, shared in tracking links). The merged pack embeds the customer's KYC document. Any staff role in the tenant (finance, pickup executive, driver) was also allowed. |
| 5 | `/api/internal/kyc/{id}/view` | Shared-secret protected (service-to-service); built the file path from stored values without containment. |
| 6 | `SecurityHeadersMiddleware` | For `/uploads/`, `/api/uploads/`, `/api/kyc/` and shipment documents: `Access-Control-Allow-Origin: *`, `Content-Security-Policy: frame-ancestors *`, `Cross-Origin-Resource-Policy: cross-origin`, `X-Frame-Options` removed. |
| 7 | Request logs | The request-log middleware wrote full paths and query strings, including document paths and any token; uvicorn's access log did the same. |
| 8 | Docker logs | `json-file` driver with no `max-size` / `max-file`: retention is unbounded and lasts only as long as the container (lost when it is recreated). |
| 9 | S3 / R2 backend | Not in use on the live stack (`STORAGE_PROVIDER=local`, `SERVE_UPLOADS=true`). If it is ever enabled, object access depends on the bucket policy and `AWS_S3_CUSTOM_DOMAIN`, which were not reviewed. |

## 3. What changed

| Requirement | Change |
|---|---|
| 1. Auth + tenant/role, 401 / 403 | All KYC file routes require a valid token (**401** otherwise). Access is the file's **owner**, a **superadmin**, or **admin/operations of the owner's own tenant**; everyone else, including staff of another tenant, gets **403** (`decide_kyc_access`, one rule used everywhere). `/{id}/kyc` and the merged pack use the same rule; a booking number alone no longer unlocks KYC (the pack is still available to guests, **without** the KYC page). |
| 2. No public static KYC | `PublicUploadsStaticFiles` (new) refuses `kyc`, `kyc_*` and `ocr_temp` on both mounts with 404, checked on the **resolved** path, so `media/../kyc_1/x.pdf` and a symlink into the KYC tree do not work. Because browsers cannot send the Bearer header, the KYC list endpoints (`/api/kyc/`, `/status`, `/admin/all`, `/admin/pending`, `/update-requests`, `/admin/update-requests`, Customer 360) now return a **signed link** in `file_url`: `/api/kyc/signed/<token>/<name>`, HMAC-signed, valid 10 minutes, bound to the user it was issued to and their tenant. Using it re-checks the issuer (still active, same tenant, still allowed to read that document). The admin and portal pages needed no change: they already open `<api base> + file_url`, and the link keeps a `.pdf` / `.jpg` ending. |
| 3. Safe path resolution | `resolve_in_root` (new, `app/core/file_access.py`): rejects empty paths, control/NUL characters, any `%` (double-encoded traversal), backslashes, absolute paths and drive letters, `.`/`..`/empty segments, then resolves symlinks with `realpath` and requires the result to be inside the root by **path component** (`commonpath`, so `<root>_x` is outside). `/api/kyc/file/` additionally accepts only the KYC tree and only a path that belongs to a KYC record the caller may read. Stored `storage_path` values and the internal route use `is_within_root`. The fallback PDF is no longer written to disk. |
| 4. Headers | Wildcard CORS and `frame-ancestors *` removed everywhere (a test scans the code base for them). Documents: `frame-ancestors 'self'` plus the configured application origins and `FRAME_ANCESTOR_SOURCES` (default `https://*.santhoshv.xyz`, the host the CORS regex already trusts), `Cross-Origin-Resource-Policy: same-site`, `Cache-Control: no-store`, no `X-Frame-Options` (it cannot name several origins). CORS for documents is answered only by the CORS middleware for allowed origins. Public assets (branding, CMS media, generated PDFs) keep `cross-origin` resource policy. |
| 5. Logging | Every allowed and denied access writes an `audit_logs` row (`KYC_FILE_ACCESS_ALLOWED` / `_DENIED`): actor id and role, tenant ids, document id, reason code (`owner`, `staff_same_tenant`, `cross_tenant`, `unauthenticated`, `path_rejected`, `invalid_or_expired_link`, ...), route, request id and client IP. **No** actor name or email, file name, storage path, token, URL or file content; a requested path is recorded only as a 16-character hash. The request log and uvicorn's access log now print `/api/kyc/file/[redacted]`, `/api/kyc/signed/[redacted]`, `/uploads/[redacted]` and drop the query string. |

Not changed on purpose: `/api/shipments/{id}/documents` and the other upload categories (see section 6); the broad CORS regex for `*.santhoshv.xyz` (with credentials and `allow_headers=*`); S3 settings.

## 4. Verification

* `backend/tests/test_kyc_file_access_security.py`: 38 tests. 401 on every KYC route; owner, same-tenant admin/operations and superadmin allowed; other customers, finance and pickup executives, and staff of another tenant refused (403) on every route; non-probeable unknown paths; traversal, double-encoded, absolute, backslash, NUL, drive-letter paths; sibling-prefix and symlink escapes (`resolve_in_root` unit test); a stored path outside the root is never streamed; both static mounts refuse `kyc`, `kyc_*`, `KYC_*`, `ocr_temp` including via `..` and via a symlink; public branding assets still served; signed links work without a header, expire, reject tampering and a swapped payload, stop when the issuer changes tenant or is disabled; no storage path in any listing; headers; audit rows contain no content or personal data; request log is redacted; legacy `data:` documents; update-request files; a real upload through `/api/kyc/upload` ends up protected.
* Full backend suite compared with the committed code: see section 7.

## 5. Access-log review

* **Period:** 2026-10-24 15:44 UTC to 2026-10-27 07:47 UTC, about 2.7 days. That is the whole life of the current `uniex_backend` container; nothing older exists (the Docker log is lost when the container is recreated, and no rotation or shipping is configured).
* **Sources reviewed:** `docker logs uniex_backend` only: 6,964 request records (the JSON line written per request, with status, authenticated flag, client address and user agent) and 7,277 uvicorn access lines. **Not available or not reviewed:** Cloudflare edge/tunnel logs, host reverse-proxy logs, the other containers, and the `audit_logs` table in the live database (not queried, to keep to the rule of not touching production data). The monolith's request log records **no user id or tenant**, so cross-tenant access cannot be established from it.
* **Method:** parsed every request record, classified the path (static KYC, static OCR, other static uploads, `/api/kyc/file`, `/api/kyc/view`, `/download`, `/api/shipments/<id>/kyc`, shipment pack, internal KYC), and tabulated status, authenticated flag and whether the source address is private/loopback or external. Counts and hashed source counts only; no path, address or identifier was copied out. The working copy of the log was deleted afterwards.
* **Findings:**
  * No request to `/uploads/` or `/api/uploads/` of any kind in the window, and no uvicorn access line for a document path.
  * No request to `/api/kyc/file/`, `/api/kyc/view/`, a KYC `download`, or `/api/shipments/<id>/kyc`.
  * One request to a shipment document pack: authenticated, status 200, external source. Whose pack it was, and whether it included KYC, cannot be told from the log.
  * 13 requests to `/api/kyc/admin/*` listings and a few to `/api/kyc/` and `/status` (listings, not files). No unauthenticated 200 and no 401/403 on a document path.
  * **Result: no evidence of external or cross-tenant access to KYC documents in the available log window.**
* **Limits that matter:** the window is short; the exposures in section 2 existed in the deployed code for as long as it has run, so an absence of access in 2.7 days says nothing about earlier periods or about edge-level logs. The review also cannot show cross-tenant use of `/view/{id}` because requests carry no user identity.

## 6. Escalation and open items

* **Escalation:** the logs I could review do **not** confirm that anyone accessed KYC documents improperly, so no escalation to the CEO or legal was triggered by this review, and nobody has been contacted. The code-level exposures in section 2 are confirmed, though. Whether they warrant an assessment (for example whether earlier edge logs should be pulled, or whether the exposure itself must be reported under your policy) is a decision for the CEO/legal process and for you, and the strategy document that may define it was not available.
* **Preserve the evidence first:** the current Docker log is the only request log and is deleted when the container is recreated, which a deployment does. Export it (and any Cloudflare logs) before deploying.
* **Still public after this change (needs a decision, follow-up work):** `shipments_*`, `pod_*`, vendor-bill and manifest files stay on the public static mount because the admin and portal pages link to them directly; the shipment document list endpoint also accepts a booking number. Moving them to signed links is the same pattern as KYC.
* **Retention:** set `max-size` / `max-file` (or ship the logs to storage with a defined retention period) for the containers, once the retention rule is agreed. Doing it silently could delete the evidence in the item above, so it was not changed.
* **Signed links use a key derived from `JWT_SECRET`.** The live value is not the repository default (checked as a yes/no comparison only; the secret was not read). Rotating it invalidates outstanding links, which is harmless (10 minutes).
* **Browsers:** links last 10 minutes, so a KYC page left open longer needs a reload to preview a document again.
* **Deploy:** the live backend runs the old code. Rebuilding the backend image is also blocked by the migration-chain issue noted earlier (live database at `y0071_maintenance_schedule_bypass`).

## 7. Regression run

Full backend suite (scratch copy in the container, SQLite) compared with the committed code:

* The same 19 pre-existing failures appear in both runs (pickup OTP, manifest booking, tenant isolation, carrier outage, vendor slabs, and the UX-54 tests, which fail in the container only because the rate sheets are not in the image).
* Two tests that my change affected were updated and now pass: `test_fulfilment.py::test_real_multipart_upload` (a KYC upload now returns a signed link instead of a `/uploads/` path) and the log-redaction test, which now reads the request logger directly.
* The unassigned-alert, cash-ledger and carrier-webhook tests are order-dependent in this shared-database suite: different ones fail from run to run, including on the committed code, and they pass when run together with the new KYC tests in alphabetical order. The new KYC fixture deactivates the staff users it creates so it does not add recipients to those alerts.
