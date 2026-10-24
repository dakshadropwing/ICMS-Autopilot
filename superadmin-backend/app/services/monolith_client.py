"""Thin HTTP client for the monolith's internal API.

This service does NOT own `User` accounts or KYC documents -- those stay in
the monolith's database. For the handful of superadmin operations that need
that data (tenant user management, operator/admin accounts, KYC review,
impersonation), we call the monolith's `/internal/*` endpoints instead of
querying a local table.

Auth: every call carries `X-Internal-Secret: <settings.INTERNAL_SERVICE_SECRET>`.
The monolith side (built concurrently) is expected to check that header and
reject calls without it -- this is a service-to-service trust boundary, not a
user-facing auth mechanism.

Internal endpoint contract (see README.md for the full list with payloads):
    GET    /internal/tenants/{tenant_id}/users
    POST   /internal/tenants/{tenant_id}/users
    PATCH  /internal/tenants/{tenant_id}/users/{user_id}
    DELETE /internal/tenants/{tenant_id}/users/{user_id}
    GET    /internal/operators
    POST   /internal/operators/invite
    PATCH  /internal/operators/{operator_id}
    GET    /internal/tenants/{tenant_id}/kyc
    POST   /internal/kyc/{doc_id}/review
    POST   /internal/impersonate
    POST   /internal/tenant-sync
    GET    /internal/sessions
    DELETE /internal/sessions/{session_id}
    GET    /internal/stats/global
    GET    /internal/tenants/stats
"""
import logging
from typing import Any, Dict, List, Optional

import httpx
from fastapi import HTTPException

from app.core.config import settings

logger = logging.getLogger("superadmin.monolith_client")


def _headers() -> Dict[str, str]:
    return {"X-Internal-Secret": settings.INTERNAL_SERVICE_SECRET}


def _client() -> httpx.Client:
    return httpx.Client(
        base_url=settings.MONOLITH_INTERNAL_URL,
        timeout=settings.MONOLITH_HTTP_TIMEOUT_SECONDS,
        headers=_headers(),
    )


def _raise_for_monolith_error(exc: Exception, action: str) -> None:
    """Turn any httpx failure into a clean 502 (or relay the monolith's own
    status/detail if it responded with an error body)."""
    if isinstance(exc, httpx.HTTPStatusError):
        resp = exc.response
        detail = resp.text
        try:
            body = resp.json()
            detail = body.get("detail", detail)
        except Exception:
            pass
        raise HTTPException(status_code=resp.status_code, detail=detail) from exc
    logger.warning("Monolith internal call failed (%s): %s", action, exc)
    raise HTTPException(
        status_code=502,
        detail=f"Could not reach the monolith service while {action} (upstream error).",
    ) from exc


def _request(method: str, path: str, action: str, **kwargs) -> Any:
    try:
        with _client() as client:
            resp = client.request(method, path, **kwargs)
            resp.raise_for_status()
            if resp.status_code == 204 or not resp.content:
                return None
            return resp.json()
    except Exception as exc:  # noqa: BLE001 -- deliberately broad, normalized above
        _raise_for_monolith_error(exc, action)


# ─── Tenant users ────────────────────────────────────────────────────────────

def list_tenant_users(tenant_id: int) -> List[dict]:
    return _request("GET", f"/internal/tenants/{tenant_id}/users", "listing tenant users")


def invite_tenant_user(tenant_id: int, payload: Dict[str, Any]) -> dict:
    return _request("POST", f"/internal/tenants/{tenant_id}/users", "inviting tenant user", json=payload)


def update_tenant_user(tenant_id: int, user_id: int, payload: Dict[str, Any]) -> dict:
    return _request(
        "PATCH", f"/internal/tenants/{tenant_id}/users/{user_id}",
        "updating tenant user", json=payload,
    )


def deactivate_tenant_user(tenant_id: int, user_id: int) -> dict:
    return _request(
        "DELETE", f"/internal/tenants/{tenant_id}/users/{user_id}",
        "deactivating tenant user",
    )


# ─── Operators ───────────────────────────────────────────────────────────────

def list_operators() -> List[dict]:
    return _request("GET", "/internal/operators", "listing operators")


def invite_operator(payload: Dict[str, Any]) -> dict:
    return _request("POST", "/internal/operators/invite", "inviting operator", json=payload)


def update_operator(operator_id: int, payload: Dict[str, Any]) -> dict:
    return _request("PATCH", f"/internal/operators/{operator_id}", "updating operator", json=payload)


def delete_operator(operator_id: int, actor_user_id: Optional[int] = None) -> dict:
    path = f"/internal/operators/{operator_id}"
    if actor_user_id is not None:
        path += f"?actor_user_id={actor_user_id}"
    return _request("DELETE", path, "deleting operator")


# ─── KYC ─────────────────────────────────────────────────────────────────────

def list_business_kyc() -> List[dict]:
    return _request("GET", "/internal/business-kyc", "listing business verifications")


def get_tenant_business_kyc(tenant_id: int) -> dict:
    return _request("GET", f"/internal/tenants/{tenant_id}/business-kyc", "reading the business verification")


def list_tenant_kyc(tenant_id: int) -> List[dict]:
    return _request("GET", f"/internal/tenants/{tenant_id}/kyc", "listing tenant KYC documents")


def review_kyc_document(doc_id: int, payload: Dict[str, Any]) -> dict:
    return _request("POST", f"/internal/kyc/{doc_id}/review", "reviewing KYC document", json=payload)


def stream_kyc_document(doc_id: int) -> httpx.Response:
    """Return the raw httpx response for the KYC document binary so the caller
    can stream it directly to the browser without buffering the whole file."""
    try:
        client = _client()
        resp = client.get(f"/internal/kyc/{doc_id}/view")
        resp.raise_for_status()
        return resp
    except Exception as exc:  # noqa: BLE001
        _raise_for_monolith_error(exc, "fetching KYC document")


# ─── Impersonation ───────────────────────────────────────────────────────────

def impersonate(payload: Dict[str, Any]) -> dict:
    """Ask the monolith to mint an impersonation JWT and hand back an
    exchange code. The monolith owns `ImpersonationCode` and `User`, so it's
    the only side that can mint the token."""
    return _request("POST", "/internal/impersonate", "initiating impersonation", json=payload)


# ─── Sessions ─────────────────────────────────────────────────────────────────

def list_sessions(current_sid: Optional[str] = None) -> List[dict]:
    return _request("GET", "/internal/sessions", "listing sessions", params={"current_sid": current_sid} if current_sid else None)


def revoke_sessions(session_ids: List[str], actor_user_id: Optional[int]) -> dict:
    return _request("POST", "/internal/sessions/revoke", "ending sessions",
                    json={"session_ids": session_ids, "actor_user_id": actor_user_id})


def revoke_session(session_id, actor_user_id: Optional[int]) -> dict:
    return revoke_sessions([str(session_id)], actor_user_id)


def revoke_session_by_jti(token_jti: str, actor_user_id: Optional[int]) -> dict:
    params = {}
    if actor_user_id is not None:
        params["actor_user_id"] = actor_user_id
    return _request(
        "POST", f"/internal/sessions/{token_jti}/revoke",
        "revoking session by jti", params=params,
    )


# ─── Global / tenant stats ────────────────────────────────────────────────────

def get_global_stats() -> dict:
    return _request("GET", "/internal/stats/global", "fetching global stats")


def get_tenant_stats_batch(tenant_ids: List[int]) -> Dict[str, dict]:
    """One batched call for all tenant ids on the current page -- never loop
    and call this per tenant."""
    ids_param = ",".join(str(i) for i in tenant_ids)
    return _request(
        "GET", "/internal/tenants/stats",
        "fetching batched tenant stats", params={"tenant_ids": ids_param},
    )


def get_monthly_usage(month_key: str, tenant_ids: List[int]) -> Dict[str, dict]:
    """Shipments / customers / staff seats per tenant for one ``YYYY-MM`` month, from the
    monolith's own data (one batched call)."""
    ids_param = ",".join(str(i) for i in tenant_ids)
    return _request(
        "GET", "/internal/usage/monthly",
        "fetching monthly usage", params={"month": month_key, "tenant_ids": ids_param},
    )


# ─── Maintenance mode ────────────────────────────────────────────────────────

def get_maintenance_mode() -> dict:
    return _request("GET", "/internal/maintenance", "fetching maintenance state")


def set_maintenance_schedule(start: Optional[str], end: Optional[str], note: Optional[str],
                             updated_by: Optional[str]) -> dict:
    return _request(
        "POST", "/internal/maintenance/schedule", "saving the maintenance window",
        json={"start": start, "end": end, "note": note, "updated_by": updated_by},
    )


def set_maintenance_bypass(ips: List[str], updated_by: Optional[str]) -> dict:
    return _request(
        "POST", "/internal/maintenance/bypass", "saving the maintenance bypass list",
        json={"ips": ips, "updated_by": updated_by},
    )


def set_maintenance_mode(enabled: bool, message: Optional[str], updated_by: Optional[str]) -> dict:
    return _request(
        "POST", "/internal/maintenance/toggle",
        "toggling maintenance mode",
        json={"enabled": enabled, "message": message, "updated_by": updated_by},
    )


# ─── Tenant status sync (best-effort, fire-and-forget from the caller) ──────

def sync_tenant_status(payload: Dict[str, Any]) -> Optional[dict]:
    """Push the tenant's current lifecycle fields to the monolith so its
    hot-path gating (login/request checks) doesn't rely on stale data.

    Callers MUST wrap this in a try/except -- see superadmin_service.py's
    `_notify_monolith_tenant_sync` helper. This function itself does not
    swallow errors so the caller can decide whether to log/ignore.
    """
    return _request("POST", "/internal/tenant-sync", "syncing tenant status", json=payload)


def sync_tenant_features(tenant_id: int, features: List[dict]) -> Optional[dict]:
    """Push tenant feature flags to the monolith."""
    return _request(
        "POST",
        f"/internal/tenants/{tenant_id}/features",
        "syncing tenant features",
        json={"features": features},
    )


def sync_tenant_branding(tenant_id: int, branding: Dict[str, Any]) -> Optional[dict]:
    """Push tenant branding customisations to the monolith."""
    return _request(
        "POST",
        f"/internal/tenants/{tenant_id}/branding",
        "syncing tenant branding",
        json=branding,
    )


def sync_tenant_domain(tenant_id: int, payload: Dict[str, Any]) -> Optional[dict]:
    """Push custom domain mapping to the monolith."""
    return _request(
        "POST",
        f"/internal/tenants/{tenant_id}/domains",
        "syncing tenant domain",
        json=payload,
    )


def delete_tenant_domain_sync(tenant_id: int, domain: str) -> Optional[dict]:
    """Remove custom domain mapping from the monolith."""
    return _request(
        "DELETE",
        f"/internal/tenants/{tenant_id}/domains/{domain}",
        f"deleting domain mapping {domain}",
    )


def delete_tenant_integration(tenant_id: int, provider_code: str) -> Optional[dict]:
    return _request("DELETE", f"/internal/tenants/{tenant_id}/integrations/{provider_code}",
                    f"removing integration override {provider_code}")


def delete_tenant_feature(tenant_id: int, feature_key: str) -> Optional[dict]:
    return _request("DELETE", f"/internal/tenants/{tenant_id}/features/{feature_key}", f"removing feature flag {feature_key}")


def sync_tenant_integration(tenant_id: int, provider_code: str, payload: Dict[str, Any]) -> Optional[dict]:
    """Push tenant integration override (Razorpay, SMTP, FedEx, etc.) to monolith."""
    return _request(
        "POST",
        f"/internal/tenants/{tenant_id}/integrations/{provider_code}",
        f"syncing integration override {provider_code}",
        json=payload,
    )


def delete_tenant_integration_sync(tenant_id: int, provider_code: str) -> Optional[dict]:
    """Remove tenant integration override from the monolith."""
    return _request(
        "DELETE",
        f"/internal/tenants/{tenant_id}/integrations/{provider_code}",
        f"deleting integration override {provider_code}",
    )


def check_monolith_health() -> dict:
    """Probe the monolith's health endpoint to check service connectivity."""
    try:
        with _client() as client:
            resp = client.get("/api/health")
            if resp.status_code == 200:
                return {"status": "Online", "reachable": True, "detail": resp.json() if resp.content else {}}
            return {"status": f"HTTP {resp.status_code}", "reachable": False}
    except Exception as exc:
        return {"status": "Unreachable", "reachable": False, "error": str(exc)}


def delete_tenant(tenant_id: int) -> Optional[dict]:
    """Ask the monolith to delete this tenant and its associated users/data."""
    return _request("DELETE", f"/internal/tenants/{tenant_id}", f"deleting tenant {tenant_id}")


def sync_announcement(payload: Dict[str, Any]) -> Optional[dict]:
    """Push a system announcement to the monolith."""
    return _request("POST", "/internal/announcements/sync", "syncing announcement", json=payload)


def delete_announcement_sync(announcement_id: int) -> Optional[dict]:
    """Delete a system announcement from the monolith."""
    return _request("DELETE", f"/internal/announcements/{announcement_id}", f"deleting announcement {announcement_id}")


def revoke_tenant_sessions(tenant_id: int, actor_user_id: Optional[int] = None) -> dict:
    """Ask monolith to terminate all active sessions/refresh tokens for a tenant."""
    params = {}
    if actor_user_id is not None:
        params["actor_user_id"] = actor_user_id
    return _request(
        "POST",
        f"/internal/tenants/{tenant_id}/revoke-sessions",
        f"revoking sessions for tenant {tenant_id}",
        params=params,
    )


def export_tenant_data(tenant_id: int) -> dict:
    """Request complete GDPR / portability data takeout bundle from monolith."""
    return _request(
        "GET",
        f"/internal/tenants/{tenant_id}/export",
        f"exporting data for tenant {tenant_id}",
    )


