"""Short-lived signed links to KYC files.

KYC list responses used to hand out the stored `/uploads/kyc/...` path, which the public static mount
served to anyone who had it. They now carry a signed link instead: valid for a few minutes, bound to the
user it was issued to and that user's tenant, and re-checked on use by `GET /api/kyc/signed/...`.
"""
import logging
import re
from types import SimpleNamespace
from typing import Optional

from app.core.file_access import sign_file_token
from app.services import audit_service

access_logger = logging.getLogger("icms.kyc.access")

KYC_STAFF_ROLES = ("superadmin", "admin", "operations")
# Documents a tenant submits about its own business are for its administrators and the platform only.
BUSINESS_DOC_PREFIX = "biz_"


def decide_kyc_access(owner, actor, doc_type=None):
    """(allowed, reason) for reading a KYC file: its owner; a superadmin; or admin/operations of the owner's
    own tenant (business documents: admin only). Anyone else, including staff of another tenant, is refused."""
    if actor is None:
        return False, "unauthenticated"
    if owner is not None and actor.id == owner.id:
        return True, "owner"
    if actor.role == "superadmin":
        return True, "superadmin"
    if actor.role in KYC_STAFF_ROLES:
        if owner is not None and actor.tenant_id is not None and actor.tenant_id == owner.tenant_id:
            if (doc_type or "").startswith(BUSINESS_DOC_PREFIX) and actor.role != "admin":
                return False, "business_document_admin_only"
            return True, "staff_same_tenant"
        return False, "cross_tenant"
    return False, "not_owner_or_staff"


_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")
_EXT_BY_MIME = {
    "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png",
    "image/webp": ".webp", "image/heic": ".heic",
}


def _cosmetic_name(file_name: Optional[str], mime_type: Optional[str]) -> str:
    """Trailing URL segment. Ignored by the server; it only lets clients that sniff the extension
    ('.pdf', '.jpg') tell what they are about to show without exposing the real storage path."""
    ext = _EXT_BY_MIME.get((mime_type or "").lower(), "")
    base = _SAFE_NAME.sub("_", (file_name or "document").rsplit(".", 1)[0]).strip("._") or "document"
    return f"{base[:60]}{ext}"


def signed_kyc_url(
    kind: str, row_id: int, viewer, file_url: str,
    file_name: Optional[str] = None, mime_type: Optional[str] = None, owner=None,
    doc_type: Optional[str] = None,
) -> str:
    """Link for a KYC document (`kind="doc"`) or update-request file (`kind="upd"`) for `viewer`.

    Legacy `data:` values live in the database itself and are returned as they are; with no viewer there
    is no link at all.
    """
    if not file_url:
        return ""
    if file_url.startswith("data:"):
        return file_url
    if viewer is None or getattr(viewer, "id", None) is None:
        return ""
    if owner is not None and not decide_kyc_access(owner, viewer, doc_type)[0]:
        return ""  # the link would be refused on use, so do not hand one out
    token = sign_file_token({
        "k": kind, "id": int(row_id), "uid": int(viewer.id), "tid": getattr(viewer, "tenant_id", None),
    })
    return f"/api/kyc/signed/{token}/{_cosmetic_name(file_name, mime_type)}"


def client_ip(request) -> Optional[str]:
    forwarded = request.headers.get("cf-connecting-ip") or request.headers.get("x-forwarded-for") or ""
    first = forwarded.split(",")[0].strip()
    return first or (request.client.host if request.client else None)


def log_kyc_access(
    db, request, *, actor, outcome: str, reason: str, via: str,
    doc_id: Optional[int] = None, owner_user_id: Optional[int] = None, owner_tenant_id: Optional[int] = None,
    target_ref: Optional[str] = None,
) -> None:
    """Audit trail of KYC file access, allowed or denied.

    Records who (id and role only: no name or email), what (document id, or a hash of a requested path)
    and the decision. Never the file, its name or storage path, a token, or the requested URL.
    """
    who = SimpleNamespace(id=getattr(actor, "id", None), role=getattr(actor, "role", None), email=None)
    detail = {
        "outcome": outcome, "reason": reason, "via": via,
        "actor_tenant_id": getattr(actor, "tenant_id", None),
        "owner_user_id": owner_user_id, "owner_tenant_id": owner_tenant_id,
        "target_ref": target_ref, "request_id": getattr(request.state, "request_id", None),
    }
    audit_service.record(
        db, action="KYC_FILE_ACCESS_" + outcome.upper(), actor=who,
        entity_type="kyc_document", entity_id=doc_id, new_value=detail,
        ip_address=client_ip(request), commit=True,
    )
    access_logger.info(
        "kyc_file_access outcome=%s reason=%s via=%s doc=%s actor=%s role=%s request_id=%s",
        outcome, reason, via, doc_id, who.id, who.role, detail["request_id"],
    )
