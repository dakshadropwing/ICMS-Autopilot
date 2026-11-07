"""Public (unauthenticated) endpoints for white-label SaaS features.

Routes here must be safe to call without a JWT — they are designed for:
  - Tenant frontend apps fetching their branding/theme at boot time
  - Self-service trial signup from a landing page
  - Domain-based tenant lookup (returns safe public data only)
  - DNS domain verification challenge check
  - Razorpay payment webhook callbacks
"""
import datetime
import hashlib
import hmac
import json
import logging
import re
import secrets
import string
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_superadmin_claims
from app.middleware import limiter
from app.models.tenant import Tenant, TenantBranding, TenantDomain, TenantSubscription, Plan
from app.models.audit_log import AuditLog

_log = logging.getLogger(__name__)

router = APIRouter(prefix="/public", tags=["Public (White-Label)"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _slug_from_name(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug[:50]


def _get_active_tenant(slug_or_domain: str, db: Session) -> Optional[Tenant]:
    """Resolve a tenant by slug or custom domain; returns None if not found/active."""
    tenant = db.query(Tenant).filter(Tenant.slug == slug_or_domain).first()
    if not tenant:
        domain_row = (
            db.query(TenantDomain)
            .filter(TenantDomain.domain == slug_or_domain, TenantDomain.is_verified == True)
            .first()
        )
        if domain_row:
            tenant = db.query(Tenant).filter(Tenant.id == domain_row.tenant_id).first()
    return tenant


# ---------------------------------------------------------------------------
# Branding / Theme (white-label core)
# ---------------------------------------------------------------------------

class BrandingPublicOut(BaseModel):
    slug: str
    portal_name: str
    logo_url: Optional[str] = None
    favicon_url: Optional[str] = None
    primary_color: str = "#1a56db"
    secondary_color: str = "#ffffff"
    theme_css: Optional[str] = None

    class Config:
        from_attributes = True


@router.get("/branding/{slug}", response_model=BrandingPublicOut)
def get_public_branding(slug: str, db: Session = Depends(get_db)):
    """Return a tenant's branding by slug or verified custom domain.

    Called by tenant frontend apps at boot time to load white-label theme.
    No authentication required — only public, non-sensitive data is returned.
    """
    tenant = _get_active_tenant(slug, db)
    if not tenant or tenant.status not in ("active", "trial"):
        raise HTTPException(status_code=404, detail="Tenant not found or inactive")

    branding = (
        db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant.id).first()
    )
    portal_name = (
        (branding.white_label_portal_name if branding else None)
        or tenant.company_name
    )
    return {
        "slug": tenant.slug,
        "portal_name": portal_name,
        "logo_url": branding.logo_url if branding else tenant.logo_url,
        "favicon_url": branding.favicon_url if branding else None,
        "primary_color": (branding.primary_color if branding else None) or "#1a56db",
        "secondary_color": (branding.secondary_color if branding else None) or "#ffffff",
        "theme_css": branding.theme_css if branding else None,
    }


@router.get("/branding/{slug}/css")
def get_public_branding_css(slug: str, db: Session = Depends(get_db)):
    """Return a CSS stylesheet of CSS custom-properties for the tenant theme.

    Tenant apps can include this via:
      <link rel="stylesheet" href="/api/public/branding/{slug}/css">
    """
    from fastapi.responses import Response

    tenant = _get_active_tenant(slug, db)
    if not tenant or tenant.status not in ("active", "trial"):
        raise HTTPException(status_code=404, detail="Tenant not found or inactive")

    branding = db.query(TenantBranding).filter(TenantBranding.tenant_id == tenant.id).first()
    primary = (branding.primary_color if branding else None) or "#1a56db"
    secondary = (branding.secondary_color if branding else None) or "#ffffff"
    custom = branding.theme_css if branding else ""

    css = f""":root {{
  --brand-primary: {primary};
  --brand-secondary: {secondary};
  --brand-primary-hover: color-mix(in srgb, {primary} 85%, black);
  --brand-primary-light: color-mix(in srgb, {primary} 15%, white);
}}
{custom or ""}"""

    return Response(content=css, media_type="text/css",
                    headers={"Cache-Control": "public, max-age=300"})


# ---------------------------------------------------------------------------
# Domain lookup (for tenant apps to find their own context)
# ---------------------------------------------------------------------------

@router.get("/tenant-by-domain")
def tenant_by_domain(
    domain: str,
    db: Session = Depends(get_db),
):
    """Given a custom domain hostname, return the matching tenant's public info.

    Used by tenant Next.js apps in middleware to determine which tenant they
    are serving when hosted at a custom domain.
    """
    domain = domain.lower().strip()
    domain_row = (
        db.query(TenantDomain)
        .filter(TenantDomain.domain == domain, TenantDomain.is_verified == True)
        .first()
    )
    if not domain_row:
        raise HTTPException(status_code=404, detail="No verified tenant for this domain")

    tenant = db.query(Tenant).filter(Tenant.id == domain_row.tenant_id).first()
    if not tenant or tenant.status not in ("active", "trial"):
        raise HTTPException(status_code=404, detail="Tenant not found or inactive")

    return {
        "tenant_id": tenant.id,
        "slug": tenant.slug,
        "company_name": tenant.company_name,
        "status": tenant.status,
    }


# ---------------------------------------------------------------------------
# DNS domain verification
# ---------------------------------------------------------------------------

_DNS_PREFIX = "uniex-verify"


def _domain_challenge_token(tenant_id: int, domain: str) -> str:
    """Deterministic DNS TXT challenge value for a tenant + domain pair."""
    raw = f"{tenant_id}:{domain}:{settings.INTERNAL_SERVICE_SECRET}"
    return f"{_DNS_PREFIX}={hashlib.sha256(raw.encode()).hexdigest()[:32]}"


@router.get("/domain-verification-token")
def get_domain_verification_token(
    tenant_id: int,
    domain: str,
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    """Return the DNS TXT record value the tenant must add to verify ownership.

    The superadmin calls this to show the tenant what TXT record to add, then
    calls POST /domain-verification to check it.
    """
    token = _domain_challenge_token(tenant_id, domain)
    return {
        "domain": domain,
        "record_type": "TXT",
        "record_name": f"_uniex-verify.{domain}",
        "record_value": token,
        "instructions": (
            f"Add a TXT record to your DNS:\n"
            f"  Name:  _uniex-verify.{domain}\n"
            f"  Value: {token}\n"
            f"Then click Verify Domain."
        ),
    }


@router.post("/domain-verification")
def verify_domain(
    tenant_id: int,
    domain: str,
    claims: dict = Depends(get_current_superadmin_claims),
    db: Session = Depends(get_db),
):
    """Perform DNS TXT lookup to verify domain ownership.

    On success, marks TenantDomain.is_verified = True and sets ssl_status to
    'provisioning' (actual SSL cert issuance is handled by the reverse proxy).
    """
    import socket

    domain_row = (
        db.query(TenantDomain)
        .filter(TenantDomain.tenant_id == tenant_id, TenantDomain.domain == domain)
        .first()
    )
    if not domain_row:
        raise HTTPException(status_code=404, detail="Domain not registered for this tenant")

    expected = _domain_challenge_token(tenant_id, domain)
    txt_name = f"_uniex-verify.{domain}"

    try:
        import dns.resolver  # dnspython
        answers = dns.resolver.resolve(txt_name, "TXT")
        found_values = [
            (r.decode("utf-8", errors="ignore") if isinstance(r, (bytes, bytearray)) else str(r)).strip('"')
            for ans in answers for r in getattr(ans, "strings", [ans])
        ]
    except Exception:
        found_values = []  # no TXT record (or no resolver): treated as "not verified yet"

    if expected not in found_values:
        return {
            "verified": False,
            "message": f"DNS TXT record not found. Expected: {expected}",
            "expected_record": expected,
            "found_records": found_values,
        }

    domain_row.is_verified = True
    domain_row.ssl_status = "provisioning"
    db.add(AuditLog(
        tenant_id=tenant_id,
        actor_role="system",
        action="domain_verified",
        entity_type="tenant_domain",
        entity_id=str(domain_row.id),
        new_value=json.dumps({"domain": domain}),
        created_at=datetime.datetime.utcnow(),
    ))
    db.commit()
    try:
        from app.services import monolith_client
        monolith_client.sync_tenant_domain(tenant_id, {"domain": domain, "is_primary": domain_row.is_primary, "is_verified": True})
    except Exception:
        pass  # verified here; the core service is re-synced on the next domain change
    return {"verified": True, "message": "Domain verified. SSL provisioning started.", "ssl_status": "provisioning"}


# ---------------------------------------------------------------------------
# Self-service trial signup
# ---------------------------------------------------------------------------

class TrialSignupIn(BaseModel):
    company_name: str
    admin_name: str
    admin_email: EmailStr
    admin_phone: Optional[str] = None
    country: str = "India"

    @field_validator("company_name")
    @classmethod
    def company_name_not_empty(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("company_name cannot be empty")
        return v


@router.post("/signup/trial", status_code=status.HTTP_201_CREATED)
@limiter.limit("3/minute")
def self_service_trial_signup(
    body: TrialSignupIn,
    request: Request,
    db: Session = Depends(get_db),
):
    """Public self-service trial signup.

    Creates a tenant in 'trial' status on the starter plan and queues
    provisioning. No JWT required. Disabled via PUBLIC_SIGNUP_ENABLED=false.
    """
    if not settings.PUBLIC_SIGNUP_ENABLED:
        raise HTTPException(status_code=403, detail="Self-service signup is currently disabled")

    # Dedup by email
    existing = db.query(Tenant).filter(Tenant.email == body.admin_email).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists. Please contact support.",
        )

    # Find the trial plan
    plan = db.query(Plan).filter(
        Plan.code == settings.TRIAL_PLAN_CODE, Plan.is_active == True
    ).first()

    # Build a unique slug
    base_slug = _slug_from_name(body.company_name)
    slug = base_slug
    suffix = 1
    while db.query(Tenant).filter(Tenant.slug == slug).first():
        slug = f"{base_slug}-{suffix}"
        suffix += 1

    now = datetime.datetime.utcnow()
    trial_end = now + datetime.timedelta(days=settings.TRIAL_DURATION_MONTHS * 30)

    tenant = Tenant(
        company_name=body.company_name,
        slug=slug,
        email=body.admin_email,
        phone=body.admin_phone,
        country=body.country,
        status="trial",
        plan_id=plan.id if plan else None,
        subscription_ends_at=trial_end,
        is_active=True,
        provisioning_status="created",
        pending_admin_name=body.admin_name,
        pending_admin_email=body.admin_email,
        pending_admin_phone=body.admin_phone,
        created_at=now,
    )
    db.add(tenant)
    db.flush()

    if plan:
        sub = TenantSubscription(
            tenant_id=tenant.id,
            plan_id=plan.id,
            status="trialing",
            billing_cycle="monthly",
            duration_months=settings.TRIAL_DURATION_MONTHS,
            amount=0.0,
            currency="INR",
            start_date=now,
            renewal_date=trial_end,
        )
        db.add(sub)

    db.add(AuditLog(
        tenant_id=tenant.id,
        actor_email=body.admin_email,
        actor_role="self_signup",
        action="trial_signup",
        entity_type="tenant",
        entity_id=str(tenant.id),
        new_value=json.dumps({"company_name": body.company_name, "email": body.admin_email}),
        created_at=now,
    ))
    db.commit()

    # Fire-and-forget provisioning (best-effort; superadmin can retry)
    try:
        from app.services import superadmin_service as svc
        # The call used to pass keyword arguments the function does not accept; the TypeError
        # was swallowed below, so provisioning silently never ran. Idempotent: the
        # subscription created above is detected and skipped.
        svc._advance_tenant_provisioning(
            db=db,
            tenant=tenant,
            duration_months=settings.TRIAL_DURATION_MONTHS,
            sub_amount=0.0,
            plan_id_for_sub=plan.id if plan else 0,
            now=now,
            ends_at=trial_end,
            features_to_enable=svc._DEFAULT_ENABLED_FEATURES,
            target_status="trial",
            admin_password=None,
        )
    except Exception:
        _log.exception("Self-signup provisioning failed for tenant %s; will need retry", tenant.id)

    # Send welcome email (best-effort)
    try:
        from app.services.email_service import send_welcome_email
        send_welcome_email(
            to_email=body.admin_email,
            to_name=body.admin_name,
            company_name=body.company_name,
            trial_end=trial_end,
        )
    except Exception:
        _log.exception("Welcome email failed for %s", body.admin_email)

    return {
        "success": True,
        "tenant_id": tenant.id,
        "slug": slug,
        "status": "trial",
        "trial_ends_at": trial_end.isoformat(),
        "message": f"Welcome! Your {settings.TRIAL_DURATION_MONTHS}-month trial has started. Check your email for login instructions.",
    }


# ---------------------------------------------------------------------------
# Razorpay payment webhook
# ---------------------------------------------------------------------------

@router.post("/webhooks/razorpay")
async def razorpay_webhook(request: Request, db: Session = Depends(get_db)):
    """Handle Razorpay payment lifecycle events.

    Signature verification uses RAZORPAY_WEBHOOK_SECRET. On payment.captured,
    extends the tenant's subscription and logs the payment.
    """
    body_bytes = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")

    if not settings.RAZORPAY_WEBHOOK_SECRET:
        # The production boot guard (_guard_production) refuses to start
        # with Razorpay keys configured but no webhook secret. This is a
        # second line of defense for non-production environments where that
        # guard doesn't run — never silently accept an unverifiable webhook.
        _log.error("Razorpay webhook received but RAZORPAY_WEBHOOK_SECRET is not configured — rejecting.")
        raise HTTPException(status_code=503, detail="Webhook verification is not configured.")

    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode(),
        body_bytes,
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=400, detail="Invalid Razorpay signature")

    try:
        payload = json.loads(body_bytes)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON body")

    event = payload.get("event", "")
    _log.info("Razorpay webhook: %s", event)

    if event == "payment.captured":
        entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
        notes = entity.get("notes", {})
        tenant_id = notes.get("tenant_id")
        plan_code = notes.get("plan_code")
        razorpay_payment_id = entity.get("id")

        if tenant_id and razorpay_payment_id:
            # Replay protection: Razorpay retries webhooks on any non-2xx or
            # timeout, and the same payment id must never be applied twice.
            already_processed = (
                db.query(AuditLog)
                .filter(
                    AuditLog.action == "payment_captured",
                    AuditLog.new_value.like(f'%"razorpay_payment_id": "{razorpay_payment_id}"%'),
                )
                .first()
            )
            if already_processed:
                _log.info("Razorpay payment %s already processed — skipping duplicate webhook.", razorpay_payment_id)
                return {"success": True, "duplicate": True}

            tenant = db.query(Tenant).filter(Tenant.id == int(tenant_id)).first()
            plan = db.query(Plan).filter(Plan.code == plan_code).first() if plan_code else None

            if tenant and plan and plan.price_monthly and plan.price_monthly > 0:
                # Authoritative: derive how many months were actually paid for
                # from the real amount captured and the plan's real price.
                # Never trust notes.duration_months — the payer controls it.
                amount_paid = round(int(entity.get("amount") or 0) / 100.0, 2)
                duration_months = int(amount_paid // plan.price_monthly)
                duration_months = max(0, min(duration_months, 36))
            else:
                # No matching plan to validate against — this payment cannot
                # be trusted to extend a subscription. Log and stop here
                # rather than trusting client-supplied notes.
                _log.warning(
                    "Razorpay payment %s for tenant %s references unknown/missing plan_code=%r — "
                    "not extending subscription.",
                    razorpay_payment_id, tenant_id, plan_code,
                )
                duration_months = 0

            if tenant and duration_months > 0:
                now = datetime.datetime.utcnow()
                new_end = (tenant.subscription_ends_at or now) + datetime.timedelta(
                    days=duration_months * 30
                )
                tenant.subscription_ends_at = new_end
                tenant.last_payment_date = now
                if tenant.status in ("suspended", "expired", "trial"):
                    tenant.status = "active"

                subscription = (
                    db.query(TenantSubscription)
                    .filter(TenantSubscription.tenant_id == tenant.id)
                    .order_by(TenantSubscription.id.desc())
                    .first()
                )
                if subscription is None:
                    subscription = TenantSubscription(tenant_id=tenant.id, plan_id=plan.id)
                    db.add(subscription)
                subscription.plan_id = plan.id
                subscription.status = "active"
                subscription.billing_cycle = "monthly"
                subscription.duration_months = duration_months
                subscription.amount = amount_paid
                subscription.currency = entity.get("currency") or "INR"
                subscription.start_date = now
                subscription.renewal_date = new_end
                subscription.cancelled_at = None

                db.add(AuditLog(
                    tenant_id=tenant.id,
                    actor_role="razorpay_webhook",
                    action="payment_captured",
                    entity_type="tenant_subscription",
                    new_value=json.dumps({
                        "razorpay_payment_id": razorpay_payment_id,
                        "amount": entity.get("amount"),
                        "currency": entity.get("currency"),
                        "plan_code": plan_code,
                        "duration_months": duration_months,
                        "new_subscription_end": new_end.isoformat(),
                    }),
                    created_at=now,
                ))
                db.commit()
                _log.info("Subscription extended for tenant %s to %s", tenant_id, new_end)
            elif tenant:
                # Record the payment even when it doesn't extend anything, so
                # the replay check above still recognizes this payment id.
                db.add(AuditLog(
                    tenant_id=tenant.id,
                    actor_role="razorpay_webhook",
                    action="payment_captured",
                    entity_type="tenant_subscription",
                    new_value=json.dumps({
                        "razorpay_payment_id": razorpay_payment_id,
                        "amount": entity.get("amount"),
                        "currency": entity.get("currency"),
                        "plan_code": plan_code,
                        "duration_months": 0,
                        "note": "amount did not cover any full month at the plan's price, or plan_code was invalid",
                    }),
                    created_at=datetime.datetime.utcnow(),
                ))
                db.commit()

    elif event in ("subscription.halted", "payment.failed"):
        entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
        notes = entity.get("notes", {}) if entity else {}
        tenant_id = notes.get("tenant_id")
        if tenant_id:
            tenant = db.query(Tenant).filter(Tenant.id == int(tenant_id)).first()
            if tenant and tenant.status == "active":
                tenant.status = "suspended"
                db.add(AuditLog(
                    tenant_id=tenant.id,
                    actor_role="razorpay_webhook",
                    action="payment_failed_suspension",
                    entity_type="tenant",
                    new_value=json.dumps({"event": event}),
                    created_at=datetime.datetime.utcnow(),
                ))
                db.commit()

    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Usage quota (read-only, for tenant apps to self-check)
# ---------------------------------------------------------------------------

@router.get("/quota/{slug}")
def get_tenant_quota(slug: str, db: Session = Depends(get_db)):
    """Return the plan quotas for a tenant (no usage counts — those live in the monolith)."""
    tenant = _get_active_tenant(slug, db)
    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant not found")

    plan = db.query(Plan).filter(Plan.id == tenant.plan_id).first() if tenant.plan_id else None
    return {
        "tenant_id": tenant.id,
        "slug": tenant.slug,
        "plan_name": plan.name if plan else "unknown",
        "max_users": plan.max_users if plan else 0,
        "max_shipments_per_month": plan.max_shipments_per_month if plan else 0,
        "max_customers": plan.max_customers if plan else 0,
        "subscription_ends_at": tenant.subscription_ends_at.isoformat() if tenant.subscription_ends_at else None,
        "status": tenant.status,
    }
