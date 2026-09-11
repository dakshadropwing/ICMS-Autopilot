"""
SecurityHeadersMiddleware
Adds HTTP security headers to every response to protect against common
web vulnerabilities (clickjacking, MIME-sniffing, XSS, etc.).
"""
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response: Response = await call_next(request)

        # Prevent MIME-type sniffing
        response.headers["X-Content-Type-Options"] = "nosniff"

        # Allow uploaded documents/files to be viewed inside iframes in admin/customer modals
        if request.url.path.startswith("/uploads/") or request.url.path.startswith("/api/kyc/"):
            response.headers["X-Frame-Options"] = "SAMEORIGIN"
            response.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
        else:
            response.headers["X-Frame-Options"] = "DENY"

        # Legacy XSS filter — modern browsers ignore it but it's harmless
        response.headers["X-XSS-Protection"] = "1; mode=block"

        # Control how much referrer info is sent
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"

        # Disable browser features we don't use, but allow payment for checkout
        response.headers["Permissions-Policy"] = (
            'geolocation=(), microphone=(), camera=(), payment=*'
        )

        # API responses should never be cached by default
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        return response
