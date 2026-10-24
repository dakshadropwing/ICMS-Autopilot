"""Signed-in sessions, idle timeout, single-device enforcement and sign-in history.

Client IP and user agent come from request context set by middleware, so the
token-issuing code paths do not each need the Request object. Forwarded headers
(CF-Connecting-IP, X-Real-IP, X-Forwarded-For) are trusted only when the peer
address is listed in TRUSTED_PROXY_IPS. Otherwise the TCP peer is the client.
"""
import contextvars
import datetime
import ipaddress
import re
import uuid
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.auth_event import AuthEvent
from app.models.refresh_token import RefreshToken
from app.models.user_security_preferences import UserSecurityPreferences
from app.models.user_session import UserSession

request_ip: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("request_ip", default=None)
request_ua: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("request_ua", default=None)
request_path: contextvars.ContextVar[Optional[str]] = contextvars.ContextVar("request_path", default=None)

ALLOWED_TIMEOUT_MINUTES = (15, 30, 60, 120, 480, 1440)
STAFF_DEFAULT_TIMEOUT_MINUTES = 30
CUSTOMER_DEFAULT_TIMEOUT_MINUTES = 1440
TOUCH_INTERVAL = datetime.timedelta(seconds=60)
NEW_DEVICE_LOOKBACK = datetime.timedelta(days=90)
CUSTOMER_ROLES = {"customer"}


def _now() -> datetime.datetime:
    return datetime.datetime.utcnow()


def _trusted_networks():
    networks = []
    for raw in (settings.TRUSTED_PROXY_IPS or "").split(","):
        raw = raw.strip()
        if not raw:
            continue
        try:
            networks.append(ipaddress.ip_network(raw, strict=False))
        except ValueError:
            continue
    return networks


def _is_trusted(address: str, networks) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    return any(ip in net for net in networks)


def resolve_client_ip(headers, peer: Optional[str]) -> Optional[str]:
    if not peer:
        return None
    networks = _trusted_networks()
    if not _is_trusted(peer, networks):
        return peer
    for header in ("cf-connecting-ip", "x-real-ip"):
        value = (headers.get(header) or "").strip()
        if value:
            return value
    forwarded = [h.strip() for h in (headers.get("x-forwarded-for") or "").split(",") if h.strip()]
    for hop in reversed(forwarded):
        if not _is_trusted(hop, networks):
            return hop
    return None


_BROWSER_PATTERNS = [
    ("Edge", re.compile(r"Edg(e|A|iOS)?/")),
    ("Opera", re.compile(r"OPR/|Opera")),
    ("Chrome", re.compile(r"Chrome/")),
    ("Firefox", re.compile(r"Firefox/")),
    ("Safari", re.compile(r"Safari/")),
]


def parse_user_agent(ua: Optional[str]) -> tuple[str, str, str]:
    if not ua:
        return "Unknown browser", "Unknown OS", "unknown"
    browser = next((name for name, pattern in _BROWSER_PATTERNS if pattern.search(ua)), "Unknown browser")
    if "Windows NT 10" in ua:
        os_name = "Windows 10/11"
    elif "Windows" in ua:
        os_name = "Windows"
    elif "iPhone" in ua or "iPad" in ua:
        os_name = "iOS"
    elif "Android" in ua:
        os_name = "Android"
    elif "Mac OS X" in ua:
        os_name = "macOS"
    elif "Linux" in ua:
        os_name = "Linux"
    else:
        os_name = "Unknown OS"
    if re.search(r"Mobile|iPhone|Android", ua):
        device = "mobile"
    elif "iPad" in ua or "Tablet" in ua:
        device = "tablet"
    else:
        device = "desktop"
    return browser, os_name, device


def get_preferences(db: Session, user_id: int) -> UserSecurityPreferences:
    prefs = db.get(UserSecurityPreferences, user_id)
    if prefs is None:
        prefs = UserSecurityPreferences(
            user_id=user_id, updated_at=_now(), suspicious_login_alerts=True,
            single_device_enforcement=False, strict_ip_check=False,
        )
    return prefs


def effective_timeout_minutes(prefs: UserSecurityPreferences, role: Optional[str]) -> int:
    if prefs.session_timeout_minutes:
        return prefs.session_timeout_minutes
    return CUSTOMER_DEFAULT_TIMEOUT_MINUTES if (role or "") in CUSTOMER_ROLES else STAFF_DEFAULT_TIMEOUT_MINUTES


def log_event(db: Session, *, user_id: Optional[int], tenant_id: Optional[int], email: Optional[str],
              event_type: str, outcome: str, detail: Optional[str] = None) -> None:
    db.add(AuthEvent(
        user_id=user_id, tenant_id=tenant_id, email=email, event_type=event_type, outcome=outcome,
        ip_address=request_ip.get(), user_agent=request_ua.get(), detail=detail, created_at=_now(),
    ))


def end_sessions(db: Session, user_id: int, reason: str, *, only_sid: Optional[str] = None,
                 except_sid: Optional[str] = None) -> int:
    now = _now()
    query = db.query(UserSession).filter(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
    if only_sid:
        query = query.filter(UserSession.id == only_sid)
    if except_sid:
        query = query.filter(UserSession.id != except_sid)
    sessions = query.all()
    ids = [s.id for s in sessions]
    for s in sessions:
        s.revoked_at = now
        s.revoke_reason = reason
    if ids:
        db.query(RefreshToken).filter(
            RefreshToken.session_id.in_(ids), RefreshToken.revoked_at.is_(None),
        ).update({"revoked_at": now}, synchronize_session=False)
    return len(ids)


def _is_new_device(db: Session, user_id: int, browser: str, os_name: str) -> bool:
    since = _now() - NEW_DEVICE_LOOKBACK
    return db.query(UserSession.id).filter(
        UserSession.user_id == user_id,
        UserSession.browser == browser,
        UserSession.operating_system == os_name,
        UserSession.created_at >= since,
    ).first() is None


def open_session(db: Session, user) -> str:
    """Create the session for a successful sign-in and return its id (the token's `sid`)."""
    from app.services import email_service

    ua = request_ua.get()
    ip = request_ip.get()
    browser, os_name, device = parse_user_agent(ua)
    prefs = get_preferences(db, user.id)
    had_sessions = db.query(UserSession.id).filter(UserSession.user_id == user.id).first() is not None
    new_device = _is_new_device(db, user.id, browser, os_name)

    if prefs.single_device_enforcement:
        ended = end_sessions(db, user.id, "single_device_enforcement")
        if ended:
            log_event(db, user_id=user.id, tenant_id=user.tenant_id, email=user.email,
                      event_type="sessions_ended", outcome="warning",
                      detail=f"{ended} earlier session(s) ended by single-device enforcement")

    now = _now()
    sid = str(uuid.uuid4())
    session = UserSession(
        id=sid, user_id=user.id, tenant_id=user.tenant_id, ip_address=ip, user_agent=(ua or "")[:1000] or None,
        browser=browser, operating_system=os_name, device_type=device,
        created_at=now, last_seen_at=now,
        expires_at=now + datetime.timedelta(days=settings.REFRESH_TOKEN_DAYS),
    )
    db.add(session)
    log_event(db, user_id=user.id, tenant_id=user.tenant_id, email=user.email,
              event_type="login_success", outcome="success", detail=f"{browser} on {os_name}")

    if new_device and had_sessions and prefs.suspicious_login_alerts:
        sent = email_service.send_suspicious_login_alert(
            user.email, user.full_name or "", f"{browser} on {os_name}", ip or "unknown", now,
        )
        session.is_suspicious_alert_sent = True
        log_event(db, user_id=user.id, tenant_id=user.tenant_id, email=user.email,
                  event_type="suspicious_login_alert", outcome="warning" if sent else "failed",
                  detail="Alert emailed" if sent else "Alert not sent: email is not enabled or delivery failed")
    db.commit()
    return sid


def touch_or_reject(db: Session, sid: str, user) -> None:
    session = db.get(UserSession, sid)
    if session is None or session.user_id != user.id or session.revoked_at is not None:
        raise HTTPException(status_code=401, detail="Session has ended. Please sign in again.")
    now = _now()
    if now >= session.expires_at:
        end_sessions(db, user.id, "absolute_expiry", only_sid=sid)
        db.commit()
        raise HTTPException(status_code=401, detail="Session has expired. Please sign in again.")
    prefs = get_preferences(db, user.id)
    timeout = datetime.timedelta(minutes=effective_timeout_minutes(prefs, user.role))
    if now - session.last_seen_at > timeout:
        end_sessions(db, user.id, "idle_timeout", only_sid=sid)
        log_event(db, user_id=user.id, tenant_id=user.tenant_id, email=user.email,
                  event_type="session_timeout", outcome="warning", detail="Ended after inactivity")
        db.commit()
        raise HTTPException(status_code=401, detail="Session timed out due to inactivity. Please sign in again.")
    current_ip = request_ip.get()
    if prefs.strict_ip_check and session.ip_address and current_ip and current_ip != session.ip_address:
        end_sessions(db, user.id, "ip_changed", only_sid=sid)
        log_event(db, user_id=user.id, tenant_id=user.tenant_id, email=user.email,
                  event_type="session_ip_changed", outcome="failed",
                  detail=f"Session from {session.ip_address} used from {current_ip}")
        db.commit()
        raise HTTPException(status_code=401, detail="Session ended because the network address changed.")
    if now - session.last_seen_at >= TOUCH_INTERVAL:
        session.last_seen_at = now
        db.commit()


def list_sessions(db: Session, user_id: int, current_sid: Optional[str]) -> list[dict]:
    """Devices that are signed in right now, one entry per device.

    The session rows themselves are never altered here. Two things keep the list honest:
    * a session already idle past the user's timeout is dead (its next request would be
      rejected) so it is not listed as active — it used to stay listed until used again;
    * sessions from the same device (same user agent and network address) are shown as
      one entry that carries all of their ids, so signing in several times does not
      multiply the device.
    """
    from app.models.user import User

    now = _now()
    user = db.get(User, user_id)
    prefs = get_preferences(db, user_id)
    timeout = datetime.timedelta(minutes=effective_timeout_minutes(prefs, getattr(user, "role", None)))
    rows = (
        db.query(UserSession)
        .filter(UserSession.user_id == user_id, UserSession.revoked_at.is_(None), UserSession.expires_at > now)
        .order_by(UserSession.last_seen_at.desc())
        .all()
    )
    live = [s for s in rows if s.id == current_sid or now - s.last_seen_at <= timeout]

    groups: dict[tuple, list[UserSession]] = {}
    for s in live:  # already newest-first, so the first entry of a group is its latest session
        key = (s.user_agent or f"{s.browser}|{s.operating_system}|{s.device_type}", s.ip_address)
        groups.setdefault(key, []).append(s)

    devices = []
    for members in groups.values():
        rep = next((m for m in members if m.id == current_sid), members[0])
        devices.append({
            "id": rep.id,
            "is_current": any(m.id == current_sid for m in members),
            "browser": rep.browser,
            "operating_system": rep.operating_system,
            "device_type": rep.device_type,
            "ip_address": rep.ip_address,
            "created_at": min(m.created_at for m in members).isoformat(),
            "last_seen_at": max(m.last_seen_at for m in members).isoformat(),
            "session_count": len(members),
            "session_ids": [m.id for m in members],
        })
    return devices


def list_events(db: Session, user_id: int, limit: int = 50) -> list[dict]:
    rows = (
        db.query(AuthEvent)
        .filter(AuthEvent.user_id == user_id)
        .order_by(AuthEvent.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": e.id, "event_type": e.event_type, "outcome": e.outcome, "ip_address": e.ip_address,
            "browser_detail": e.detail, "created_at": e.created_at.isoformat(),
        }
        for e in rows
    ]


def preferences_view(db: Session, user) -> dict:
    prefs = get_preferences(db, user.id)
    return {
        "session_timeout_minutes": effective_timeout_minutes(prefs, user.role),
        "session_timeout_is_default": not prefs.session_timeout_minutes,
        "suspicious_login_alerts": bool(prefs.suspicious_login_alerts),
        "single_device_enforcement": bool(prefs.single_device_enforcement),
        "strict_ip_check": bool(prefs.strict_ip_check),
        "allowed_timeouts": list(ALLOWED_TIMEOUT_MINUTES),
    }
