"""SecurityHeadersMiddleware — OWASP-hardened HTTP security headers.

Covers OWASP API Security Top 10 headers:
  - Content-Security-Policy (XSS mitigation)
  - Strict-Transport-Security (HSTS — force HTTPS)
  - X-Content-Type-Options (MIME sniffing)
  - X-Frame-Options (clickjacking)
  - Referrer-Policy
  - Permissions-Policy
  - Cache-Control (no caching of sensitive API responses)
  - X-Request-ID (traceability — set by AuditLogMiddleware, echoed here)
"""
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


from app.core.config import settings

# Document responses are rendered in iframes by the admin/portal apps (a different origin from the API), so
# they cannot be 'DENY'/'SAMEORIGIN'. They may be framed only by the application's own origins, and are
# never made readable cross-origin: CORS is decided by CORSMiddleware from the allowed-origin list, not here.
_DOCUMENT_PREFIXES = ("/api/kyc/",)
# Public static assets (branding, CMS media, generated PDFs). The KYC tree is refused by the mount itself.
_PUBLIC_UPLOAD_PREFIXES = ("/uploads/", "/api/uploads/")


def _frame_ancestors() -> str:
    origins = [o for o in settings.get_allowed_origins() if o.startswith(("http://", "https://"))]
    sources = ["'self'"] + origins + list(settings.FRAME_ANCESTOR_SOURCES)
    return "frame-ancestors " + " ".join(dict.fromkeys(sources))


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)

        path = request.url.path
        is_document = any(path.startswith(p) for p in _DOCUMENT_PREFIXES) or (
            path.startswith("/api/shipments/") and "/documents" in path
        )
        is_public_upload = any(path.startswith(p) for p in _PUBLIC_UPLOAD_PREFIXES)
        is_preview = is_document or is_public_upload

        # ── Anti-MIME-sniffing ────────────────────────────────────────────────
        response.headers["X-Content-Type-Options"] = "nosniff"

        # ── Clickjacking / framing ────────────────────────────────────────────
        if is_preview:
            # X-Frame-Options cannot name several origins, so framing is governed by CSP frame-ancestors
            # (the app's own origins only). A blanket "*" is never emitted.
            if "X-Frame-Options" in response.headers:
                del response.headers["X-Frame-Options"]
            response.headers["Content-Security-Policy"] = _frame_ancestors()
            # Private documents may be embedded by same-site pages only; public assets (logos, CMS images)
            # stay embeddable. No Access-Control-Allow-Origin here: CORSMiddleware answers allowed origins.
            response.headers["Cross-Origin-Resource-Policy"] = "cross-origin" if is_public_upload else "same-site"
            if "Access-Control-Allow-Origin" in response.headers and response.headers["Access-Control-Allow-Origin"] == "*":
                del response.headers["Access-Control-Allow-Origin"]
        else:
            response.headers["X-Frame-Options"] = "DENY"
            # CSP: API returns JSON; no scripts/images needed from our origin.
            # Relax only if you serve HTML from this service.
            if path.startswith("/api/"):
                response.headers["Content-Security-Policy"] = (
                    "default-src 'none'; frame-ancestors 'none'"
                )

        # ── HSTS — tell browsers to always use HTTPS (1 year) ────────────────
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains; preload"
        )

        # ── Legacy XSS filter (IE/old Chrome) ────────────────────────────────
        response.headers["X-XSS-Protection"] = "1; mode=block"

        # ── Referrer ──────────────────────────────────────────────────────────
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        # ── Permissions / Feature Policy ─────────────────────────────────────
        response.headers["Permissions-Policy"] = (
            "geolocation=(), microphone=(), camera=(), payment=*, "
            "interest-cohort=()"
        )

        # ── Cache control for sensitive API responses ─────────────────────────
        if path.startswith("/api/") and (not is_preview or is_document):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"

        # ── Cross-Origin opener/embedder policies (isolate browsing context) ──
        if not is_preview:
            response.headers["Cross-Origin-Opener-Policy"] = "same-origin"

        return response
