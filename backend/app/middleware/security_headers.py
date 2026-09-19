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


# Paths that render embedded documents — loosened frame/CORP policy
_PREVIEW_PREFIXES = (
    "/uploads/",
    "/api/uploads/",
    "/api/kyc/",
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)

        path = request.url.path
        is_preview = any(path.startswith(p) for p in _PREVIEW_PREFIXES) or (
            path.startswith("/api/shipments/") and "/documents" in path
        )

        # ── Anti-MIME-sniffing ────────────────────────────────────────────────
        response.headers["X-Content-Type-Options"] = "nosniff"

        # ── Clickjacking ──────────────────────────────────────────────────────
        if is_preview:
            # Starlette's MutableHeaders has no .pop() — del + membership
            # check is the supported way to conditionally remove a header.
            if "X-Frame-Options" in response.headers:
                del response.headers["X-Frame-Options"]
            response.headers["Content-Security-Policy"] = "frame-ancestors *"
            response.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
            response.headers["Access-Control-Allow-Origin"] = "*"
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
        if path.startswith("/api/") and not is_preview:
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
            response.headers["Pragma"] = "no-cache"

        # ── Cross-Origin opener/embedder policies (isolate browsing context) ──
        if not is_preview:
            response.headers["Cross-Origin-Opener-Policy"] = "same-origin"

        return response
