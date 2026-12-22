"""Dedicated AI Staff Management Agent embedded inside the Staff Management (/staff) workspace.

Capabilities:
- Natural-language staff creation & onboarding workflow with duplicate detection,
  missing-field extraction, role recommendation, branch lookup, and explicit confirmation preview.
- Updating staff hub/role/details with two-phase confirmation token validation.
- Querying inactive staff, missing-profile staff, summaries, and role/permission explanations.
- Strict safety guards: never deletes staff accounts, never escalates privileges beyond the
  caller's own rank, never creates superadmins, and never reveals or stores plaintext passwords.
"""
import datetime
import json
import re
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.core.rbac import can_grant_role, can_manage_user, get_role_permissions, role_rank
from app.models.hub import Hub
from app.models.idempotency import IdempotencyRecord
from app.models.user import User
from app.services import staff_management_service
from app.services.staff_management_service import STAFF_ROLES, StaffServiceError

ALLOWED_AGENT_MUTATIONS = (
    "staff_create",
    "staff_update",
    "staff_lifecycle",
)

ROLE_KEYWORDS = (
    ("pickup_executive", ("pickup executive", "pickup_executive", "pickup staff")),
    ("hub_manager", ("hub manager", "hub_manager", "branch manager")),
    ("sorting_staff", ("sorting staff", "sorting_staff", "sorter")),
    ("dispatch_staff", ("dispatch staff", "dispatch_staff", "dispatcher")),
    ("operations", ("operations staff", "operations", "ops staff")),
    ("finance", ("finance", "accountant", "billing")),
    ("driver", ("driver", "rider", "delivery boy")),
    ("marketing", ("marketing",)),
    ("crm", ("crm", "sales")),
    ("admin", ("tenant admin", "administrator", "admin")),
)


def _draft_key(tenant_id: int, user_id: int, session_id: str) -> str:
    return f"staff_agent_draft:{tenant_id}:{user_id}:{session_id}"


def _load_draft(db: Session, tenant_id: int, user_id: int, session_id: str) -> Optional[Dict[str, Any]]:
    rec = (
        db.query(IdempotencyRecord)
        .filter(
            IdempotencyRecord.key == _draft_key(tenant_id, user_id, session_id),
            IdempotencyRecord.response_status == 0,
        )
        .first()
    )
    if not rec or not rec.response_body:
        return None
    try:
        return json.loads(rec.response_body)
    except Exception:
        return None


def _save_draft(
    db: Session, tenant_id: int, user_id: int, session_id: str, draft: Optional[Dict[str, Any]]
) -> None:
    key = _draft_key(tenant_id, user_id, session_id)
    rec = db.query(IdempotencyRecord).filter(IdempotencyRecord.key == key).first()
    if draft is None:
        if rec:
            rec.response_status = 200
            db.commit()
        return
    body = json.dumps(draft, default=str)
    if rec:
        rec.response_body = body
        rec.response_status = 0
    else:
        rec = IdempotencyRecord(
            key=key,
            user_id=user_id,
            endpoint="staff_agent_draft",
            request_hash="draft",
            response_status=0,
            response_body=body,
        )
        db.add(rec)
    db.commit()


def _extract_email(text: str) -> Optional[str]:
    m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text or "")
    return m.group(0).lower() if m else None


def _extract_phone(text: str) -> Optional[str]:
    m = re.search(r"(?:\+?91[-\s]?)?\b([6-9]\d{9})\b|\b(\+?\d{10,13})\b", text or "")
    if not m:
        return None
    return (m.group(1) or m.group(2) or "").strip() or None


def _extract_role(text: str) -> Optional[str]:
    low = (text or "").lower()
    if "superadmin" in low or "super admin" in low or "platform admin" in low:
        return "superadmin"
    for canonical, phrases in ROLE_KEYWORDS:
        if any(p in low for p in phrases):
            return canonical
    return None


def _extract_name(text: str) -> Optional[str]:
    patterns = (
        r"(?:named|name is|for|employee|staff)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})",
        r"(?:add|create|onboard)\s+(?:a\s+)?(?:new\s+)?(?:[a-z_]+\s+){0,3}?(?:named\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})",
    )
    for pat in patterns:
        m = re.search(pat, text or "")
        if m:
            candidate = m.group(1).strip()
            if candidate.lower() not in ("goa", "mumbai", "delhi", "bangalore", "chennai", "branch", "hub"):
                return candidate
    return None


def _match_hub(db: Session, tenant_id: int, text: str) -> Optional[Hub]:
    low = (text or "").lower()
    hubs = db.query(Hub).filter(Hub.tenant_id == tenant_id, Hub.is_active.is_(True)).all()
    for h in hubs:
        if h.code and h.code.lower() in low:
            return h
    for h in hubs:
        if h.name and h.name.lower() in low:
            return h
    for h in hubs:
        if h.city and h.city.lower() in low:
            return h
    m = re.search(r"(?:branch|hub)\s+(?:in\s+|at\s+)?([A-Za-z0-9_-]{2,40})", low)
    if m:
        token = m.group(1).lower()
        for h in hubs:
            if (
                (h.name and token in h.name.lower())
                or (h.city and token in h.city.lower())
                or (h.code and token in h.code.lower())
            ):
                return h
    return None


def _recommend_role_and_department(text: str, role: Optional[str]) -> Dict[str, str]:
    low = (text or "").lower()
    resolved_role = role
    if not resolved_role:
        if "pickup" in low:
            resolved_role = "pickup_executive"
        elif "dispatch" in low:
            resolved_role = "dispatch_staff"
        elif "sort" in low:
            resolved_role = "sorting_staff"
        elif "finance" in low or "invoice" in low:
            resolved_role = "finance"
        elif "crm" in low or "sales" in low:
            resolved_role = "crm"
        else:
            resolved_role = "operations"

    dept_map = {
        "operations": "Operations",
        "hub_manager": "Hub Operations",
        "pickup_executive": "Field Pickup",
        "driver": "Fleet & Delivery",
        "sorting_staff": "Sorting & Manifest",
        "dispatch_staff": "Linehaul Dispatch",
        "finance": "Finance & Billing",
        "crm": "Sales & CRM",
        "marketing": "Marketing",
        "admin": "Administration",
    }
    return {
        "recommended_role": resolved_role,
        "recommended_department": dept_map.get(resolved_role, "Operations"),
    }


def _find_target_staff(db: Session, tenant_id: int, actor: User, text: str) -> Optional[User]:
    q = staff_management_service._scoped_staff_query(db, tenant_id=tenant_id, actor=actor)
    email = _extract_email(text)
    if email:
        found = q.filter(User.email == email).first()
        if found:
            return found

    m_code = re.search(r"\b(EMP-\d+)\b", text or "", flags=re.IGNORECASE)
    if m_code:
        found = q.filter(User.employee_code == m_code.group(1).upper()).first()
        if found:
            return found

    low = (text or "").lower()
    for candidate in q.all():
        if candidate.full_name and candidate.full_name.lower() in low:
            return candidate
    return None


def _build_create_preview_or_prompt(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    session_id: str,
    draft: Dict[str, Any],
) -> Dict[str, Any]:
    role = draft.get("role")
    if role == "superadmin" or (role and not can_grant_role(actor, role)):
        _save_draft(db, tenant_id, actor.id, session_id, None)
        return {
            "intent": "privilege_guard",
            "reply": f"Blocked: your role ('{actor.role}') cannot assign or elevate accounts to '{role}'. Choose a permitted operational role.",
            "requires_confirmation": False,
            "data": {"blocked_role": role},
            "session_id": session_id,
        }

    # Duplicate checks
    duplicates = []
    if draft.get("email"):
        existing_email = (
            db.query(User)
            .filter(User.tenant_id == tenant_id, User.email == draft["email"].lower().strip())
            .first()
        )
        if existing_email:
            duplicates.append(
                f"Email '{existing_email.email}' already belongs to {existing_email.full_name or existing_email.email} ({existing_email.employee_code or f'EMP-{existing_email.id:04d}'})."
            )
    if draft.get("full_name"):
        similar_names = (
            db.query(User)
            .filter(
                User.tenant_id == tenant_id,
                User.role != "customer",
                User.full_name.ilike(f"%{draft['full_name'].strip()}%"),
            )
            .all()
        )
        for s in similar_names:
            duplicates.append(
                f"Possible duplicate name match: {s.full_name} ({s.email}, {s.role})."
            )

    missing = []
    if not draft.get("full_name"):
        missing.append("full_name")
    if not draft.get("email"):
        missing.append("email")
    if not draft.get("role"):
        missing.append("role")
    if draft.get("role") in ("pickup_executive", "driver") and not draft.get("phone"):
        missing.append("phone (required for pickup executive / driver)")
    if draft.get("role") == "hub_manager" and not draft.get("hub_id"):
        missing.append("hub / branch assignment")

    if missing:
        _save_draft(db, tenant_id, actor.id, session_id, draft)
        parts = [f"Drafted staff onboarding for {draft.get('full_name') or 'new staff'}"]
        if draft.get("role"):
            parts.append(f"role '{draft['role']}'")
        if draft.get("hub_name"):
            parts.append(f"branch '{draft['hub_name']}'")
        summary_line = ", ".join(parts) + "."
        dup_note = f" Duplicate check alert: {' '.join(duplicates)}" if duplicates else ""
        return {
            "intent": "create_staff_collect",
            "reply": (
                f"{summary_line}{dup_note} Please provide: {', '.join(missing)} "
                f"(and optional phone/designation) so I can generate the confirmation preview."
            ),
            "requires_confirmation": False,
            "data": {"draft": draft, "missing_fields": missing, "duplicates": duplicates},
            "session_id": session_id,
        }

    # Exact email duplicate blocks confirmation generation
    if draft.get("email"):
        dup_exact = (
            db.query(User)
            .filter(User.tenant_id == tenant_id, User.email == draft["email"].lower().strip())
            .first()
        )
        if dup_exact:
            _save_draft(db, tenant_id, actor.id, session_id, draft)
            return {
                "intent": "duplicate_detected",
                "reply": (
                    f"Cannot prepare creation: '{dup_exact.email}' is already registered as "
                    f"{dup_exact.full_name} ({dup_exact.role}). Provide a different email or ask to update the existing profile."
                ),
                "requires_confirmation": False,
                "data": {"duplicates": duplicates, "existing_user_id": dup_exact.id},
                "session_id": session_id,
            }

    norm_params = {
        "full_name": draft["full_name"],
        "email": draft["email"].lower().strip(),
        "phone": draft.get("phone"),
        "role": draft["role"],
        "department": draft.get("department"),
        "designation": draft.get("designation"),
        "hub_id": draft.get("hub_id"),
        "employment_type": draft.get("employment_type", "full_time"),
        "send_invite": True,
    }
    confirmation = issue_ops_confirmation(
        db,
        tenant_id=tenant_id,
        user_id=actor.id,
        session_id=session_id,
        operation="staff_create",
        normalized_params=norm_params,
        execution_payload=norm_params,
        confirmation_record={
            "summary": f"Create staff '{norm_params['full_name']}' ({norm_params['email']}) as {norm_params['role']}",
            "hub_name": draft.get("hub_name"),
            "duplicates": duplicates,
        },
    )
    _save_draft(db, tenant_id, actor.id, session_id, None)

    return {
        "intent": "create_staff_preview",
        "reply": (
            f"Prepared onboarding preview for {norm_params['full_name']} ({norm_params['email']}) "
            f"with role '{norm_params['role']}'"
            + (f" at {draft['hub_name']}" if draft.get("hub_name") else "")
            + ". Confirm below to create the staff account (invitation onboarding — no plaintext password exposed)."
        ),
        "requires_confirmation": True,
        "confirmation_token": confirmation["confirmation_token"],
        "expires_at": confirmation["expires_at"],
        "preview": {
            "operation": "staff_create",
            "title": "Confirm Staff Creation & Onboarding",
            "payload": norm_params,
            "hub_name": draft.get("hub_name"),
            "duplicates": duplicates,
        },
        "data": {"preview": norm_params, "duplicates": duplicates},
        "session_id": session_id,
    }


def process_staff_agent_message(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    message: str,
    session_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Process natural-language Staff Management queries & confirmation previews."""
    sid = (session_id or "").strip() or f"staff-{uuid.uuid4().hex[:12]}"
    text = (message or "").strip()
    low = text.lower()

    # 1. Hard safety blocks (no deletes, no password leaks, no superadmin escalation)
    if any(k in low for k in ("delete ", "hard delete", "remove permanently", "purge user", "drop user")):
        return {
            "intent": "security_guard_delete_blocked",
            "reply": (
                "Blocked: the AI Staff Agent cannot delete staff accounts. Use the Staff Profile Lifecycle controls to review linked history and archive the staff record instead."
            ),
            "requires_confirmation": False,
            "data": {},
            "session_id": sid,
        }

    if any(k in low for k in ("password", "secret", "credential", "hash", "token")):
        return {
            "intent": "security_guard_secret_blocked",
            "reply": (
                "Blocked: plaintext passwords, hashes, and authentication tokens are never revealed or returned by Staff Management."
            ),
            "requires_confirmation": False,
            "data": {},
            "session_id": sid,
        }

    if "superadmin" in low or "super admin" in low or "make admin" in low and not can_grant_role(actor, "admin"):
        return {
            "intent": "security_guard_privilege_blocked",
            "reply": (
                f"Blocked: role elevation to superadmin or above your caller rank ('{actor.role}') is prohibited."
            ),
            "requires_confirmation": False,
            "data": {},
            "session_id": sid,
        }

    # 2. Explain profile / permissions / role access
    matched_staff = _find_target_staff(db, tenant_id, actor, text)
    if matched_staff and any(k in low for k in ("explain", "permission", "access", "profile", "what can")):
        perms = sorted(get_role_permissions(db, matched_staff.role or "customer"))
        status_val = staff_management_service.derive_employment_status(matched_staff)
        missing = staff_management_service.compute_missing_profile_fields(matched_staff)
        return {
            "intent": "explain_staff_access",
            "reply": (
                f"{matched_staff.full_name or matched_staff.email} ({matched_staff.employee_code or f'EMP-{matched_staff.id:04d}'}) "
                f"holds role '{matched_staff.role}' (status: {status_val}) with {len(perms)} effective permissions. "
                + (f"Missing profile fields: {', '.join(missing)}." if missing else "Profile is complete.")
            ),
            "requires_confirmation": False,
            "data": {
                "staff_id": matched_staff.id,
                "role": matched_staff.role,
                "employment_status": status_val,
                "permissions": perms,
                "missing_fields": missing,
            },
            "session_id": sid,
        }

    # 3. Check pending multi-turn create draft if caller supplies follow-up details (email/phone)
    pending_draft = _load_draft(db, tenant_id, actor.id, sid)
    if pending_draft and pending_draft.get("intent") == "staff_create":
        email = _extract_email(text)
        phone = _extract_phone(text)
        hub = _match_hub(db, tenant_id, text)
        role = _extract_role(text)
        name = _extract_name(text)
        if email or phone or hub or role or name:
            if email:
                pending_draft["email"] = email
            if phone:
                pending_draft["phone"] = phone
            if hub:
                pending_draft["hub_id"] = hub.id
                pending_draft["hub_name"] = hub.name
            if role:
                pending_draft["role"] = role
            if name:
                pending_draft["full_name"] = name
            return _build_create_preview_or_prompt(
                db, tenant_id=tenant_id, actor=actor, session_id=sid, draft=pending_draft
            )

    # 4. Mutating intents require write permission
    is_create_intent = any(k in low for k in ("add ", "create ", "onboard ", "hire ", "new employee", "new staff"))
    is_lifecycle_intent = matched_staff is not None and any(
        k in low for k in ("deactivate", "suspend", "activate", "reinstate", "archive")
    )
    is_update_intent = matched_staff is not None and any(
        k in low for k in ("update", "assign", "transfer", "move", "change role", "set role", "branch", "hub")
    )

    if is_create_intent or is_lifecycle_intent or is_update_intent:
        staff_management_service._assert_staff_write_access(db, actor, tenant_id)

    # 5. Lifecycle preview (activate / deactivate / suspend / reinstate / archive)
    if is_lifecycle_intent and matched_staff is not None:
        if not can_manage_user(actor, matched_staff):
            return {
                "intent": "privilege_guard",
                "reply": f"Blocked: your role ('{actor.role}') cannot manage {matched_staff.full_name or matched_staff.email}.",
                "requires_confirmation": False,
                "data": {},
                "session_id": sid,
            }
        action = "deactivate"
        for cand in ("archive", "suspend", "reinstate", "activate", "deactivate"):
            if cand in low:
                action = cand
                break
        norm_params = {"user_id": matched_staff.id, "action": action}
        confirmation = issue_ops_confirmation(
            db,
            tenant_id=tenant_id,
            user_id=actor.id,
            session_id=sid,
            operation="staff_lifecycle",
            normalized_params=norm_params,
            execution_payload=norm_params,
            confirmation_record={
                "summary": f"{action.title()} staff {matched_staff.full_name or matched_staff.email}",
                "target_role": matched_staff.role,
            },
        )
        return {
            "intent": "lifecycle_preview",
            "reply": f"Prepared lifecycle preview to {action} {matched_staff.full_name or matched_staff.email} ({matched_staff.role}). Confirm to apply.",
            "requires_confirmation": True,
            "confirmation_token": confirmation["confirmation_token"],
            "expires_at": confirmation["expires_at"],
            "preview": {
                "operation": "staff_lifecycle",
                "title": f"Confirm Staff {action.title()}",
                "payload": norm_params,
                "target_name": matched_staff.full_name or matched_staff.email,
                "target_email": matched_staff.email,
                "target_role": matched_staff.role,
            },
            "data": norm_params,
            "session_id": sid,
        }

    # 6. Update existing staff (hub or role)
    if is_update_intent and matched_staff is not None:
        if not can_manage_user(actor, matched_staff):
            return {
                "intent": "privilege_guard",
                "reply": f"Blocked: your role ('{actor.role}') cannot modify {matched_staff.full_name or matched_staff.email}.",
                "requires_confirmation": False,
                "data": {},
                "session_id": sid,
            }
        updates: Dict[str, Any] = {"user_id": matched_staff.id}
        new_role = _extract_role(text)
        if new_role:
            if new_role not in STAFF_ROLES or not can_grant_role(actor, new_role):
                return {
                    "intent": "privilege_guard",
                    "reply": f"Blocked: cannot grant role '{new_role}'.",
                    "requires_confirmation": False,
                    "data": {},
                    "session_id": sid,
                }
            updates["role"] = new_role
        hub = _match_hub(db, tenant_id, text)
        if hub:
            updates["hub_id"] = hub.id
            updates["hub_name"] = hub.name
        phone = _extract_phone(text)
        if phone:
            updates["phone"] = phone

        if len(updates) <= 1:
            return {
                "intent": "update_staff_clarify",
                "reply": f"Found {matched_staff.full_name or matched_staff.email}. Specify what to update (role, hub/branch, department, or phone).",
                "requires_confirmation": False,
                "data": {"user_id": matched_staff.id},
                "session_id": sid,
            }

        confirmation = issue_ops_confirmation(
            db,
            tenant_id=tenant_id,
            user_id=actor.id,
            session_id=sid,
            operation="staff_update",
            normalized_params=updates,
            execution_payload=updates,
            confirmation_record={
                "summary": f"Update staff {matched_staff.full_name or matched_staff.email}",
                "updates": updates,
            },
        )
        return {
            "intent": "update_staff_preview",
            "reply": f"Prepared update preview for {matched_staff.full_name or matched_staff.email}. Confirm below to apply.",
            "requires_confirmation": True,
            "confirmation_token": confirmation["confirmation_token"],
            "expires_at": confirmation["expires_at"],
            "preview": {
                "operation": "staff_update",
                "title": "Confirm Staff Update",
                "payload": updates,
                "target_name": matched_staff.full_name or matched_staff.email,
            },
            "data": updates,
            "session_id": sid,
        }

    # 7. Create staff flow
    if is_create_intent:
        extracted_role = _extract_role(text)
        rec = _recommend_role_and_department(text, extracted_role)
        hub = _match_hub(db, tenant_id, text)
        draft = {
            "intent": "staff_create",
            "full_name": _extract_name(text),
            "email": _extract_email(text),
            "phone": _extract_phone(text),
            "role": extracted_role or rec["recommended_role"],
            "department": rec["recommended_department"],
            "designation": rec["recommended_role"].replace("_", " ").title(),
            "hub_id": hub.id if hub else None,
            "hub_name": hub.name if hub else None,
            "employment_type": "full_time",
        }
        return _build_create_preview_or_prompt(
            db, tenant_id=tenant_id, actor=actor, session_id=sid, draft=draft
        )

    # 8. Role recommendation query
    if "recommend" in low and "role" in low:
        rec = _recommend_role_and_department(text, _extract_role(text))
        perms = sorted(get_role_permissions(db, rec["recommended_role"]))
        return {
            "intent": "role_recommendation",
            "reply": (
                f"Recommended role: '{rec['recommended_role']}' (department: {rec['recommended_department']}), "
                f"granting {len(perms)} permissions: {', '.join(perms[:8])}{'...' if len(perms) > 8 else ''}."
            ),
            "requires_confirmation": False,
            "data": {**rec, "permissions": perms},
            "session_id": sid,
        }

    # 9. Query overview summary / inactive / incomplete
    if not any(k in low for k in ("summarize", "summary", "overview")) and any(k in low for k in ("inactive", "suspended", "archived")):
        status_target = "suspended" if "suspend" in low else ("archived" if "archive" in low else "inactive")
        res = staff_management_service.list_staff(
            db, tenant_id=tenant_id, actor=actor, employment_status=status_target, limit=25
        )
        names = ", ".join(f"{it['full_name'] or it['email']} ({it['role']})" for it in res["items"][:8])
        return {
            "intent": "list_by_status",
            "reply": (
                f"Found {res['total']} {status_target} staff account(s)"
                + (f": {names}" if names else ".")
            ),
            "requires_confirmation": False,
            "data": {"items": res["items"], "total": res["total"]},
            "session_id": sid,
        }

    if not any(k in low for k in ("summarize", "summary", "overview")) and any(k in low for k in ("missing", "incomplete", "onboarding", "profile update")):
        res = staff_management_service.list_staff(
            db, tenant_id=tenant_id, actor=actor, incomplete_only=True, limit=25
        )
        return {
            "intent": "list_incomplete_profiles",
            "reply": f"{res['total']} staff profile(s) currently require profile or onboarding updates.",
            "requires_confirmation": False,
            "data": {"items": res["items"], "total": res["total"]},
            "session_id": sid,
        }

    overview = staff_management_service.get_staff_overview(db, tenant_id=tenant_id, actor=actor)
    return {
        "intent": "staff_overview_summary",
        "reply": (
            f"Staff Summary: {overview['total_staff']} total ({overview['active_staff']} active, "
            f"{overview['inactive_staff']} inactive, {overview['pending_onboarding']} pending onboarding, "
            f"{overview['suspended_staff']} suspended). {overview['requiring_profile_updates']} require profile updates."
        ),
        "requires_confirmation": False,
        "data": overview,
        "session_id": sid,
    }


def confirm_staff_agent_action(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    confirmation_token: str,
    deactivation_resolution: Optional[str] = None,
    reassign_to_executive_id: Optional[int] = None,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    """Validate & atomically consume single-use token, then execute mutation authoritatively."""
    staff_management_service._assert_staff_write_access(db, actor, tenant_id)
    try:
        _, ctx = validate_and_consume_ops_confirmation(
            db,
            raw_token=confirmation_token,
            tenant_id=tenant_id,
            user_id=actor.id,
            allowed_operations=ALLOWED_AGENT_MUTATIONS,
        )
    except OpsConfirmationError as exc:
        raise StaffServiceError(exc.status_code, exc.detail)

    op = ctx["operation"]
    payload = dict(ctx["execution_payload"] or {})

    if op == "staff_create":
        result = staff_management_service.create_staff_member(
            db, tenant_id=tenant_id, actor=actor, payload=payload
        )
        return {
            "executed": True,
            "operation": op,
            "message": f"Created staff member {result['staff']['full_name']} ({result['staff']['employee_code']}).",
            "result": result,
        }

    if op == "staff_update":
        uid = int(payload.pop("user_id"))
        payload.pop("hub_name", None)
        if reason:
            payload["reason"] = reason
        staff = staff_management_service.update_staff_member(
            db, tenant_id=tenant_id, actor=actor, user_id=uid, payload=payload
        )
        return {
            "executed": True,
            "operation": op,
            "message": f"Updated staff member {staff['full_name'] or staff['email']}.",
            "result": {"staff": staff},
        }

    if op == "staff_lifecycle":
        uid = int(payload["user_id"])
        act = str(payload["action"])
        result = staff_management_service.apply_staff_lifecycle(
            db,
            tenant_id=tenant_id,
            actor=actor,
            user_id=uid,
            action=act,
            reason=reason or "Confirmed via Staff Management Agent",
            deactivation_resolution=deactivation_resolution,
            reassign_to_executive_id=reassign_to_executive_id,
        )
        return {
            "executed": True,
            "operation": op,
            "message": f"Executed lifecycle action '{act}'.",
            "result": result,
        }

    raise StaffServiceError(400, f"Unsupported confirmed operation '{op}'.")
