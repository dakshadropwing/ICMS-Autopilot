"""Persisted Settings sections: organisation, operations, IP allow-list, webhook, profile, notifications.

Each section is a validated pydantic model stored as JSON. Reads fill in defaults,
so the stored row never needs to contain every field.
"""
import datetime
import ipaddress
import json
import re
import secrets
import socket
import time
from typing import List, Literal, Optional
from urllib.parse import urlparse
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.tenant_settings import TenantSetting, UserSetting

GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
CURRENCIES = ("INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD")


class OrganizationSettings(BaseModel):
    orgName: str = Field(default="", max_length=200)
    orgGstin: str = Field(default="", max_length=15)
    orgEmail: str = Field(default="", max_length=200)
    orgPhone: str = Field(default="", max_length=40)
    orgHub: str = Field(default="", max_length=200)
    orgAddress: str = Field(default="", max_length=1000)

    @field_validator("orgName", "orgPhone", "orgHub", "orgAddress", mode="before")
    @classmethod
    def _strip(cls, value):
        return value.strip() if isinstance(value, str) else value

    @field_validator("orgGstin")
    @classmethod
    def _gstin(cls, value: str) -> str:
        value = (value or "").strip().upper()
        if value and not GSTIN_RE.match(value):
            raise ValueError("GSTIN must be 15 characters in the standard format, e.g. 22AAAAA0000A1Z5.")
        return value

    @field_validator("orgEmail")
    @classmethod
    def _email(cls, value: str) -> str:
        value = (value or "").strip()
        if value and not EMAIL_RE.match(value):
            raise ValueError("Enter a valid organisation email address.")
        return value


class OperationsDefaults(BaseModel):
    cutoffTime: str = "18:00"
    volumetricDivisor: int = Field(default=5000, ge=1, le=100000)
    dispatchStrategy: Literal["proximity", "round_robin", "manual"] = "proximity"
    minDriverPayout: float = Field(default=0.0, ge=0)
    autoAllocationEnabled: bool = True
    podOtpMandatory: bool = False
    podSignatureMandatory: bool = False
    podGeofenceEnforced: bool = False
    maxCodLimit: float = Field(default=0.0, ge=0)
    sameDayHandoverEnforced: bool = False

    @field_validator("cutoffTime")
    @classmethod
    def _cutoff(cls, value: str) -> str:
        if not TIME_RE.match(value or ""):
            raise ValueError("Cut-off time must be HH:MM in 24-hour format.")
        return value


class IpAllowList(BaseModel):
    ips: List[str] = Field(default_factory=list, max_length=100)

    @field_validator("ips")
    @classmethod
    def _entries(cls, values: List[str]) -> List[str]:
        cleaned: list[str] = []
        for raw in values:
            entry = (raw or "").strip()
            if not entry:
                continue
            try:
                ipaddress.ip_network(entry, strict=False)
            except ValueError:
                raise ValueError(f"'{entry}' is not an IP address or CIDR range.")
            if entry not in cleaned:
                cleaned.append(entry)
        return cleaned


class WebhookSettings(BaseModel):
    url: str = Field(default="", max_length=500)
    secret: str = ""

    @field_validator("url")
    @classmethod
    def _https_only(cls, value: str) -> str:
        value = (value or "").strip()
        if value and not value.lower().startswith("https://"):
            raise ValueError("Webhook URL must start with https://.")
        return value


class ProfilePrefs(BaseModel):
    timezone: str = "Asia/Kolkata"
    currency: Literal["INR", "USD", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"] = "INR"

    @field_validator("timezone")
    @classmethod
    def _tz(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("Timezone must be a valid IANA name, e.g. Asia/Kolkata.")
        return value


class NotificationChannels(BaseModel):
    emailAlerts: bool = True
    smsAlerts: bool = True
    inAppAlerts: bool = True
    subShipmentCreated: bool = True
    subExceptions: bool = True
    subKycQueue: bool = True
    subFinanceRecon: bool = True
    subSecurityAlerts: bool = True


TENANT_KEYS = {
    "organization": OrganizationSettings,
    "ops_defaults": OperationsDefaults,
    "ip_allowlist": IpAllowList,
    "webhook": WebhookSettings,
}
USER_KEYS = {
    "profile_prefs": ProfilePrefs,
    "notification_channels": NotificationChannels,
}


def _model_for(table: str, key: str):
    registry = TENANT_KEYS if table == "tenant" else USER_KEYS
    if key not in registry:
        raise HTTPException(status_code=404, detail=f"Unknown setting '{key}'.")
    return registry[key]


def _load(raw: Optional[str], model):
    try:
        return model.model_validate(json.loads(raw) if raw else {})
    except (ValueError, TypeError):
        return model()


def read_tenant(db: Session, tenant_id: int, key: str):
    model = _model_for("tenant", key)
    row = db.query(TenantSetting).filter(TenantSetting.tenant_id == tenant_id, TenantSetting.key == key).first()
    return _load(row.value if row else None, model)


def read_user(db: Session, user_id: int, key: str):
    model = _model_for("user", key)
    row = db.query(UserSetting).filter(UserSetting.user_id == user_id, UserSetting.key == key).first()
    return _load(row.value if row else None, model)


def _write(db: Session, model_cls, filters: dict, key: str, data: dict, now, table_cls, **extra):
    row = db.query(table_cls).filter_by(**filters, key=key).first()
    if row is None:
        row = table_cls(**filters, key=key, value=json.dumps(data), updated_at=now, **extra)
        db.add(row)
    else:
        row.value = json.dumps(data)
        row.updated_at = now
        for name, value in extra.items():
            setattr(row, name, value)


def write_tenant(db: Session, actor, key: str, payload: dict) -> dict:
    model = _model_for("tenant", key)
    current = read_tenant(db, actor.tenant_id, key)
    if key == "webhook":
        incoming = model.model_validate({**current.model_dump(), **payload})
        if incoming.url and not incoming.secret:
            incoming.secret = secrets.token_urlsafe(32)
        stored = incoming.model_dump()
    else:
        stored = model.model_validate(payload).model_dump()
    now = datetime.datetime.utcnow()
    before = current.model_dump() if key != "webhook" else {"url": current.url}
    _write(db, model, {"tenant_id": actor.tenant_id}, key, stored, now, TenantSetting,
           updated_by_email=actor.email)
    db.add(AuditLog(
        tenant_id=actor.tenant_id, actor_id=actor.id, actor_email=actor.email, actor_role=actor.role,
        action="tenant_setting_updated", entity_type="tenant_setting", entity_id=key,
        old_value=json.dumps(before, default=str),
        new_value=json.dumps({k: v for k, v in stored.items() if k != "secret"}, default=str),
        created_at=now,
    ))
    db.commit()
    return public_view(key, read_tenant(db, actor.tenant_id, key))


def write_user(db: Session, user, key: str, payload: dict) -> dict:
    model = _model_for("user", key)
    stored = model.model_validate(payload).model_dump()
    _write(db, model, {"user_id": user.id}, key, stored, datetime.datetime.utcnow(), UserSetting)
    db.commit()
    return stored


def public_view(key: str, value) -> dict:
    if key == "webhook":
        return {"url": value.url, "has_secret": bool(value.secret)}
    return value.model_dump()


# ---- IP allow-list -------------------------------------------------------

def _allowlist_entries(db: Session, tenant_id: Optional[int]) -> list[str]:
    if not tenant_id:
        return []
    return read_tenant(db, tenant_id, "ip_allowlist").ips


def ip_in_entries(address: str, entries: list[str]) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    return any(ip in ipaddress.ip_network(entry, strict=False) for entry in entries)


def enforce_ip_allowlist(db: Session, user) -> None:
    from app.services import session_service
    if user.role in ("customer", "superadmin"):
        return
    entries = _allowlist_entries(db, user.tenant_id)
    if not entries:
        return
    current = session_service.request_ip.get()
    if not current or not ip_in_entries(current, entries):
        raise HTTPException(
            status_code=403,
            detail="Access from this network address is not permitted by your organisation's IP allow-list.",
        )


def check_allowlist_update(db: Session, actor, entries: list[str]) -> None:
    from app.services import session_service
    if not entries:
        return
    current = session_service.request_ip.get()
    if not current or not ip_in_entries(current, entries):
        raise HTTPException(
            status_code=422,
            detail="Your current network address is not inside this list, so saving it would lock you out. Add the address you are connected from first.",
        )


# ---- Webhook test (SSRF-guarded) ----------------------------------------

_BLOCKED_NETS_CHECKS = ("is_loopback", "is_private", "is_link_local", "is_multicast", "is_reserved", "is_unspecified")


def resolve_public_host(url: str) -> str:
    parsed = urlparse(url or "")
    if parsed.scheme != "https":
        raise ValueError("Only https:// webhook URLs can be tested.")
    host = parsed.hostname
    if not host:
        raise ValueError("The webhook URL has no host name.")
    try:
        infos = socket.getaddrinfo(host, parsed.port or 443, proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ValueError("The webhook host name could not be resolved.")
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if any(getattr(address, check) for check in _BLOCKED_NETS_CHECKS):
            raise ValueError("The webhook host resolves to a private or reserved address and cannot be used.")
    return host


def send_test_event(db: Session, actor, url: Optional[str]) -> dict:
    from app.services.webhook_service import sign_payload
    stored = read_tenant(db, actor.tenant_id, "webhook")
    target = (url or stored.url or "").strip()
    started = time.monotonic()
    if not target:
        return {"ok": False, "status_code": None, "latency_ms": 0, "error": "No webhook URL is configured.", "url_host": None}
    try:
        host = resolve_public_host(target)
    except ValueError as exc:
        return {"ok": False, "status_code": None, "latency_ms": 0, "error": str(exc), "url_host": None}
    secret = stored.secret if (stored.url == target and stored.secret) else secrets.token_urlsafe(32)
    body = json.dumps({
        "type": "settings.webhook_test",
        "timestamp": datetime.datetime.utcnow().isoformat() + "Z",
        "tenant_id": actor.tenant_id,
    }).encode("utf-8")
    timestamp = int(time.time())
    headers = {
        "Content-Type": "application/json",
        "User-Agent": "UniEx-Webhook/1.0",
        "X-UniEx-Event": "settings.webhook_test",
        "X-UniEx-Signature": sign_payload(secret, body, timestamp),
    }
    try:
        with httpx.Client(timeout=5.0, follow_redirects=False) as client:
            response = client.post(target, content=body, headers=headers)
        status_code = response.status_code
        ok = 200 <= status_code < 300
        error = None if ok else f"Endpoint answered HTTP {status_code}."
    except httpx.TimeoutException:
        status_code, ok, error = None, False, "The endpoint did not answer within 5 seconds."
    except httpx.HTTPError as exc:
        status_code, ok, error = None, False, f"Request failed: {type(exc).__name__}."
    return {
        "ok": ok,
        "status_code": status_code,
        "latency_ms": int((time.monotonic() - started) * 1000),
        "error": error,
        "url_host": host,
    }
