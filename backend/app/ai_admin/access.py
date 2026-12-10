"""Shared RBAC, department scoping, and tenant timezone helpers for Admin AI."""
import datetime
from typing import FrozenSet, Set, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.orm import Session

from app.models.user import User
from app.services import settings_store

# Matches app/api/admin.py::ADMIN_ROLES — genuine Admin Portal operators.
ADMIN_AI_ROLES: Tuple[str, ...] = (
    "superadmin",
    "admin",
    "operations",
    "finance",
    "hub_manager",
    "crm",
    "marketing",
)

# Maps each department/source_module across BI reports and Pending Work
# to the exact authorized roles from the existing Admin Portal & Staff Tools RBAC.
DEPARTMENT_ALLOWED_ROLES: dict[str, FrozenSet[str]] = {
    "shipments": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "pickup": frozenset({"superadmin", "admin", "operations", "hub_manager"}),
    "operations": frozenset({"superadmin", "admin", "operations", "hub_manager"}),
    "exceptions": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "manifest": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "hub": frozenset({"superadmin", "admin", "operations", "hub_manager"}),
    "claims": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "finance": frozenset({"superadmin", "admin", "finance", "hub_manager"}),
    "payments": frozenset({"superadmin", "admin", "finance", "operations"}),
    "invoices": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "vendor_bills": frozenset({"superadmin", "admin", "finance", "operations", "hub_manager"}),
    "cash": frozenset({"superadmin", "admin", "operations", "finance", "hub_manager"}),
    "kyc": frozenset({"superadmin", "admin", "operations"}),
    "business_kyc": frozenset({"superadmin", "admin"}),
    "crm": frozenset({"superadmin", "admin", "operations", "crm", "marketing"}),
    "support": frozenset({"superadmin", "admin", "operations", "crm", "marketing"}),
    "marketing": frozenset({"superadmin", "admin", "crm", "marketing"}),
    "retention": frozenset({"superadmin", "admin", "crm", "marketing"}),
    "pricing": frozenset({"superadmin", "admin", "finance", "operations", "crm"}),
    "coupons": frozenset({"superadmin", "admin", "finance", "marketing"}),
}


def allowed_departments_for_user(user: User) -> Set[str]:
    role = getattr(user, "role", None) or ""
    if role in ("superadmin", "admin"):
        return set(DEPARTMENT_ALLOWED_ROLES.keys())
    return {dept for dept, roles in DEPARTMENT_ALLOWED_ROLES.items() if role in roles}


def can_access_department(user: User, department: str) -> bool:
    return department in allowed_departments_for_user(user)


def resolve_user_timezone(db: Session, user: User) -> str:
    """Resolve user/tenant configured IANA timezone; default cleanly to Asia/Kolkata."""
    try:
        prefs = settings_store.read_user(db, user.id, "profile_prefs")
        tz = getattr(prefs, "timezone", None) or "Asia/Kolkata"
        ZoneInfo(tz)
        return tz
    except (ZoneInfoNotFoundError, Exception):
        return "Asia/Kolkata"


def period_bounds_utc(
    period: str,
    tz_name: str,
    now_utc: datetime.datetime | None = None,
) -> tuple[datetime.datetime, datetime.datetime, str]:
    """Return half-open [start_utc, end_utc) naive UTC bounds aligned to the caller's IANA timezone."""
    try:
        tz = ZoneInfo(tz_name)
    except (ZoneInfoNotFoundError, Exception):
        tz = ZoneInfo("Asia/Kolkata")

    ref_utc = now_utc or datetime.datetime.utcnow()
    aware_utc = ref_utc.replace(tzinfo=datetime.timezone.utc)
    local_now = aware_utc.astimezone(tz)
    local_today_start = datetime.datetime.combine(local_now.date(), datetime.time.min, tzinfo=tz)

    norm = (period or "today").strip().lower()
    if norm == "yesterday":
        local_start = local_today_start - datetime.timedelta(days=1)
        local_end = local_today_start
        label = f"Yesterday ({local_start.date().isoformat()})"
    elif norm == "week":
        # 7 local days ending tonight (or rolling calendar week from Monday)
        weekday = local_now.date().weekday()
        local_start = local_today_start - datetime.timedelta(days=weekday)
        local_end = local_today_start + datetime.timedelta(days=1)
        label = f"This Week ({local_start.date().isoformat()} to {local_now.date().isoformat()})"
    elif norm == "month":
        first_of_month = local_now.date().replace(day=1)
        local_start = datetime.datetime.combine(first_of_month, datetime.time.min, tzinfo=tz)
        local_end = local_today_start + datetime.timedelta(days=1)
        label = f"This Month ({first_of_month.isoformat()} to {local_now.date().isoformat()})"
    else:
        local_start = local_today_start
        local_end = local_today_start + datetime.timedelta(days=1)
        label = f"Today ({local_now.date().isoformat()})"

    start_utc = local_start.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    end_utc = local_end.astimezone(datetime.timezone.utc).replace(tzinfo=None)
    return start_utc, end_utc, label
