"""Per-tenant operations: feature matrix, outbound webhook, domain verification, usage history."""
import datetime
import json
import re
import socket
import ssl
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.rbac import require_permission
from app.models.tenant import Tenant, TenantDomain, TenantFeature, Plan
from app.models.webhook import WebhookDelivery
from app.services import feature_taxonomy, monolith_client, webhook_service
from app.services.superadmin_service import _log_audit

router = APIRouter(prefix="/superadmin/tenants/{tenant_id}", tags=["Tenant operations"])


def _tenant(db: Session, tenant_id: int) -> Tenant:
    t = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tenant not found")
    return t


# ── Features ─────────────────────────────────────────────────────────────────

@router.get("/features-matrix")
def features_matrix(tenant_id: int, claims: dict = Depends(require_permission("features.manage")), db: Session = Depends(get_db)):
    """Modules with their sub-features, as the tenant's admin panel is organised, with what the tenant effectively gets."""
    _tenant(db, tenant_id)
    feature_taxonomy.ensure_feature_catalog(db)
    return feature_taxonomy.tenant_matrix(db, tenant_id)


@router.delete("/features/{feature_key}")
def remove_legacy_feature(tenant_id: int, feature_key: str, claims: dict = Depends(require_permission("features.manage")), db: Session = Depends(get_db)):
    """Remove a flag that no longer maps to anything in the catalog (it has no effect on the tenant)."""
    _tenant(db, tenant_id)
    if feature_key in feature_taxonomy.PARENTS:
        raise HTTPException(status_code=422, detail="That is a built-in feature — turn it off instead of removing it.")
    row = db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == feature_key).first()
    if not row:
        raise HTTPException(status_code=404, detail="Flag not found")
    db.delete(row)
    _log_audit(db, action="TENANT_FEATURE_REMOVED", actor=claims, tenant_id=tenant_id, entity_type="tenant_feature", entity_id=feature_key)
    db.commit()
    try:
        monolith_client.delete_tenant_feature(tenant_id, feature_key)
    except Exception:
        pass  # the core service ignores flags it does not know, so this is cosmetic
    return {"success": True, "removed": feature_key}


# ── Webhook ──────────────────────────────────────────────────────────────────

class WebhookIn(BaseModel):
    url: Optional[str] = Field(None, description="HTTPS endpoint; empty or null turns the webhook off")
    events: Optional[List[str]] = Field(None, description="Subscribed events; null means all events")


def _webhook_view(db: Session, t: Tenant, new_secret: Optional[str] = None) -> dict:
    last = db.query(WebhookDelivery).filter(WebhookDelivery.tenant_id == t.id).order_by(WebhookDelivery.id.desc()).limit(50).all()
    try:
        selected = json.loads(t.webhook_events) if t.webhook_events else None
    except ValueError:
        selected = None
    ok = sum(1 for d in last if d.status == "success")
    view = {
        "url": t.webhook_url,
        "enabled": bool(t.webhook_url),
        "events": selected,
        "all_events": webhook_service.list_events(),
        "secret_masked": webhook_service.mask_secret(t.webhook_secret),
        "has_secret": bool(t.webhook_secret),
        "stats": {"recent": len(last), "succeeded": ok, "failed": len(last) - ok,
                  "last_delivery_at": last[0].created_at.isoformat() if last else None,
                  "last_status": last[0].status if last else None},
    }
    if new_secret:
        view["secret"] = new_secret  # shown exactly once
    return view


@router.get("/webhook")
def get_webhook(tenant_id: int, claims: dict = Depends(require_permission("tenants.view")), db: Session = Depends(get_db)):
    return _webhook_view(db, _tenant(db, tenant_id))


@router.put("/webhook")
def put_webhook(tenant_id: int, body: WebhookIn, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    t = _tenant(db, tenant_id)
    new_secret = None
    url = (body.url or "").strip()
    if body.events is not None:
        unknown = [e for e in body.events if e not in webhook_service.WEBHOOK_EVENTS or e == "webhook.test"]
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown event(s): {', '.join(unknown)}")
        if not body.events and url:
            raise HTTPException(status_code=422, detail="Select at least one event, or leave all events on.")
    if url:
        try:
            url = webhook_service.validate_url(url)
        except webhook_service.WebhookConfigError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
        if not t.webhook_secret:
            new_secret = webhook_service.generate_secret()
            t.webhook_secret = new_secret
        t.webhook_url = url
    else:
        t.webhook_url = None
    t.webhook_events = json.dumps(body.events) if body.events is not None else None
    _log_audit(db, action="TENANT_WEBHOOK_UPDATED", actor=claims, tenant_id=t.id, entity_type="tenant",
               entity_id=t.id, new_val=json.dumps({"url": t.webhook_url, "events": body.events}))
    db.commit()
    db.refresh(t)
    return _webhook_view(db, t, new_secret)


@router.post("/webhook/rotate-secret")
def rotate_secret(tenant_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    t = _tenant(db, tenant_id)
    new_secret = webhook_service.generate_secret()
    t.webhook_secret = new_secret
    _log_audit(db, action="TENANT_WEBHOOK_SECRET_ROTATED", actor=claims, tenant_id=t.id, entity_type="tenant", entity_id=t.id)
    db.commit()
    db.refresh(t)
    return _webhook_view(db, t, new_secret)


@router.post("/webhook/test")
def test_webhook(tenant_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    """Send a signed `webhook.test` event now (one attempt) and report exactly what the endpoint answered."""
    t = _tenant(db, tenant_id)
    if not t.webhook_url:
        raise HTTPException(status_code=422, detail="Save a webhook URL first.")
    try:
        webhook_service.validate_url(t.webhook_url)
    except webhook_service.WebhookConfigError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    result = webhook_service.deliver(
        t.webhook_url, t.webhook_secret, "webhook.test", t.id,
        {"message": "This is a test event from the Super Admin console.", "tenant": t.company_name}, attempts=1,
    )
    return result


@router.get("/webhook/deliveries")
def webhook_deliveries(tenant_id: int, status: Optional[str] = Query(None, pattern="^(success|failed)$"),
                       limit: int = Query(50, ge=1, le=200), claims: dict = Depends(require_permission("tenants.view")),
                       db: Session = Depends(get_db)):
    _tenant(db, tenant_id)
    q = db.query(WebhookDelivery).filter(WebhookDelivery.tenant_id == tenant_id)
    if status:
        q = q.filter(WebhookDelivery.status == status)
    rows = q.order_by(WebhookDelivery.id.desc()).limit(limit).all()
    return [
        {"id": d.id, "event": d.event, "url": d.url, "status": d.status, "http_status": d.http_status, "attempts": d.attempts,
         "duration_ms": d.duration_ms, "error": d.error, "request_body": d.request_body,
         "response_snippet": d.response_snippet, "created_at": d.created_at.isoformat()}
        for d in rows
    ]


@router.post("/webhook/deliveries/{delivery_id}/retry")
def retry_delivery(tenant_id: int, delivery_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    t = _tenant(db, tenant_id)
    d = db.query(WebhookDelivery).filter(WebhookDelivery.id == delivery_id, WebhookDelivery.tenant_id == tenant_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Delivery not found")
    if not t.webhook_url:
        raise HTTPException(status_code=422, detail="This tenant has no webhook URL any more.")
    try:
        payload = json.loads(d.request_body or "{}")
    except ValueError:
        payload = {}
    return webhook_service.deliver(t.webhook_url, t.webhook_secret, d.event, t.id, payload.get("data") or {}, attempts=1)


# ── Domains ──────────────────────────────────────────────────────────────────

def _domain(db: Session, tenant_id: int, domain_id: int) -> TenantDomain:
    d = db.query(TenantDomain).filter(TenantDomain.id == domain_id, TenantDomain.tenant_id == tenant_id).first()
    if not d:
        raise HTTPException(status_code=404, detail="Domain not found for this tenant")
    return d


def _txt_values(name: str) -> List[str]:
    try:
        import dns.resolver  # dnspython
    except ImportError:
        return []
    try:
        answers = dns.resolver.resolve(name, "TXT", lifetime=6.0)
    except Exception:
        return []
    out: List[str] = []
    for ans in answers:
        for s in getattr(ans, "strings", []) or []:
            out.append((s.decode("utf-8", "ignore") if isinstance(s, (bytes, bytearray)) else str(s)).strip('"'))
    return out


@router.get("/domains/{domain_id}/dns")
def domain_dns(tenant_id: int, domain_id: int, claims: dict = Depends(require_permission("tenants.view")), db: Session = Depends(get_db)):
    from app.api.public import _domain_challenge_token
    d = _domain(db, tenant_id, domain_id)
    value = _domain_challenge_token(tenant_id, d.domain)
    return {
        "domain": d.domain, "record_type": "TXT", "record_name": f"_uniex-verify.{d.domain}", "record_value": value,
        "steps": [
            f"Open the DNS settings for {d.domain}.",
            f"Add a TXT record named _uniex-verify.{d.domain} with the value shown.",
            "Wait for DNS to update (a few minutes, sometimes up to an hour), then press Verify.",
        ],
    }


@router.post("/domains/{domain_id}/verify")
def verify_domain_authed(tenant_id: int, domain_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    from app.api.public import _domain_challenge_token
    t = _tenant(db, tenant_id)
    d = _domain(db, tenant_id, domain_id)
    expected = _domain_challenge_token(tenant_id, d.domain)
    found = _txt_values(f"_uniex-verify.{d.domain}")
    if expected not in found:
        return {
            "verified": False, "domain": d.domain, "expected_record": expected, "found_records": found,
            "message": ("No TXT record was found yet at _uniex-verify." + d.domain + ". DNS changes can take a while — try again shortly.")
            if not found else "A TXT record exists but its value does not match. Copy the value exactly as shown.",
        }
    d.is_verified = True
    if d.ssl_status in (None, "pending"):
        d.ssl_status = "provisioning"
    _log_audit(db, action="TENANT_DOMAIN_VERIFIED", actor=claims, tenant_id=tenant_id, entity_type="tenant_domain", entity_id=d.id,
               new_val=json.dumps({"domain": d.domain}))
    db.commit()
    try:
        monolith_client.sync_tenant_domain(tenant_id, {"domain": d.domain, "is_primary": d.is_primary, "is_verified": True})
    except Exception:
        pass  # the domain is verified here; a later sync repairs the core service
    webhook_service.fire_tenant_event("domain.verified", tenant_id, {"domain": d.domain}, t.webhook_url)
    return {"verified": True, "domain": d.domain, "message": "Domain verified. The tenant can now be reached at this address once it points to the platform.", "ssl_status": d.ssl_status}


@router.post("/domains/{domain_id}/primary")
def make_primary(tenant_id: int, domain_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    d = _domain(db, tenant_id, domain_id)
    if not d.is_verified:
        raise HTTPException(status_code=422, detail="Verify the domain before making it the primary address.")
    db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).update({"is_primary": False})
    d.is_primary = True
    _log_audit(db, action="TENANT_DOMAIN_PRIMARY", actor=claims, tenant_id=tenant_id, entity_type="tenant_domain", entity_id=d.id,
               new_val=json.dumps({"domain": d.domain}))
    db.commit()
    for other in db.query(TenantDomain).filter(TenantDomain.tenant_id == tenant_id).all():
        try:
            monolith_client.sync_tenant_domain(tenant_id, {"domain": other.domain, "is_primary": other.is_primary, "is_verified": other.is_verified})
        except Exception:
            pass
    return {"success": True, "domain": d.domain}


@router.post("/domains/{domain_id}/check-ssl")
def check_ssl(tenant_id: int, domain_id: int, claims: dict = Depends(require_permission("tenants.update")), db: Session = Depends(get_db)):
    """Open a TLS connection to the domain and read its certificate — a real check, not a flag flip."""
    d = _domain(db, tenant_id, domain_id)
    if not d.is_verified:
        raise HTTPException(status_code=422, detail="Verify the domain first.")
    result = {"domain": d.domain, "ok": False, "message": "", "expires_at": None, "issuer": None}
    try:
        ctx = ssl.create_default_context()
        with socket.create_connection((d.domain, 443), timeout=6) as sock:
            with ctx.wrap_socket(sock, server_hostname=d.domain) as tls:
                cert = tls.getpeercert()
        not_after = datetime.datetime.strptime(cert["notAfter"], "%b %d %H:%M:%S %Y %Z")
        issuer = dict(x[0] for x in cert.get("issuer", ()))
        result.update(ok=True, expires_at=not_after.isoformat() + "Z", issuer=issuer.get("organizationName") or issuer.get("commonName"),
                      message=f"A valid certificate is installed (expires {not_after:%d %b %Y}).")
        d.ssl_status = "active"
    except ssl.SSLCertVerificationError as exc:
        result["message"] = f"The domain answers on HTTPS but its certificate is not valid: {exc.verify_message}."
        d.ssl_status = "provisioning"
    except (socket.timeout, socket.gaierror, ConnectionRefusedError, OSError) as exc:
        result["message"] = ("The domain could not be reached on HTTPS (port 443). Check that its DNS points to the platform "
                             f"and that the certificate has been issued. ({exc.__class__.__name__})")
        d.ssl_status = "provisioning"
    db.commit()
    result["ssl_status"] = d.ssl_status
    return result


# ── Usage ────────────────────────────────────────────────────────────────────

@router.get("/usage")
def tenant_usage(tenant_id: int, months: int = Query(6, ge=1, le=12), claims: dict = Depends(require_permission("billing.view")),
                 db: Session = Depends(get_db)):
    """This month against the plan, plus the last N months."""
    t = _tenant(db, tenant_id)
    plan = db.query(Plan).filter(Plan.id == t.plan_id).first() if t.plan_id else None
    today = datetime.date.today().replace(day=1)
    keys = []
    for i in range(months):
        y, m = today.year, today.month - i
        while m <= 0:
            m += 12
            y -= 1
        keys.append(f"{y:04d}-{m:02d}")
    history = []
    errors = 0
    for key in keys:
        try:
            data = (monolith_client.get_monthly_usage(key, [tenant_id]) or {}).get(str(tenant_id), {})
        except Exception:
            data, errors = {}, errors + 1
        history.append({"month": key, "shipments": int(data.get("shipments", 0) or 0),
                        "customers": int(data.get("customers", 0) or 0), "users": int(data.get("users", 0) or 0)})
    if errors == len(keys):
        raise HTTPException(status_code=502, detail="Usage could not be read from the core platform. Try again shortly.")
    current = history[0]
    total = {}
    try:
        total = (monolith_client.get_monthly_usage(keys[0], [tenant_id]) or {}).get(str(tenant_id), {})
    except Exception:
        pass
    return {
        "tenant_id": tenant_id, "plan_name": plan.name if plan else None, "month": keys[0],
        "limits": {"shipments": plan.max_shipments_per_month if plan else 0, "customers": plan.max_customers if plan else 0,
                   "users": plan.max_users if plan else 0},
        "current": current, "shipments_total": int(total.get("shipments_total", 0) or 0),
        "history": list(reversed(history)),
    }
