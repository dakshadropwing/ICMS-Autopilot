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

        # Allow uploaded documents/files and KYC preview to be viewed inside iframes in admin/customer modals
        is_preview_path = (
            request.url.path.startswith("/uploads/")
            or request.url.path.startswith("/api/uploads/")
            or request.url.path.startswith("/api/kyc/")
            or (request.url.path.startswith("/api/shipments/") and "/documents" in request.url.path)
        )
        if is_preview_path:
            # Drop X-Frame-Options to allow cross-origin iframe embedding in admin/customer portal
            if "X-Frame-Options" in response.headers:
                del response.headers["X-Frame-Options"]
            response.headers["Content-Security-Policy"] = "frame-ancestors *"
            response.headers["Cross-Origin-Resource-Policy"] = "cross-origin"
            response.headers["Access-Control-Allow-Origin"] = "*"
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

        # API responses should never be cached by default (unless static/uploads)
        if request.url.path.startswith("/api/") and not is_preview_path:
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
            response.headers["Pragma"] = "no-cache"

        return response
