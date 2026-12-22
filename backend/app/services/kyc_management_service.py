"""Authoritative KYC Compliance & Verification Management Service (Administration Prompt 3).

Supports multi-entity KYC dossiers (staff, customer, vendor, carrier, business),
multi-document submissions, expiry/resubmission tracking, file validation,
duplicate hashing, document-level verification, audit history, and notifications.
Never stores or exposes raw sensitive document numbers in plaintext.
"""
import csv
import datetime
import hashlib
import io
import os
import re
import threading
from typing import Any, Dict, List, Optional, Tuple

from fastapi import UploadFile
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

_SYNC_LOCK = threading.Lock()

from app.core.config import settings
from app.core.rbac import ensure_rbac_seeded, get_role_permissions
from app.core.storage import get_storage
from app.models.audit_log import AuditLog
from app.models.carrier_onboarding import Carrier
from app.models.kyc import KYCDocument, KYCSubmission
from app.models.notification import Notification
from app.models.user import User
from app.services import audit_service
from app.services.kyc_helper import AADHAAR_REGEX, GSTIN_REGEX, PAN_REGEX, PASSPORT_REGEX
from app.services.kyc_links import signed_kyc_url

KYC_VIEW_ROLES = ("superadmin", "admin", "operations", "hub_manager")
KYC_REVIEW_ROLES = ("superadmin", "admin", "operations")

ALLOWED_ENTITY_TYPES = ("staff", "customer", "vendor", "carrier", "business")
ALLOWED_DOC_CATEGORIES = (
    "identity",
    "tax_registration",
    "address_proof",
    "transport_compliance",
    "banking_kyc",
    "employment_kyc",
)
ALLOWED_DOC_TYPES = {
    "passport",
    "aadhaar",
    "pan",
    "driving_license",
    "voter_id",
    "gst_certificate",
    "gst_iec",
    "address_proof",
    "biz_pan",
    "biz_gst",
    "biz_iec",
    "biz_registration",
    "biz_bank",
    "carrier_agreement",
    "other",
}
ALLOWED_MIME_TYPES = {"application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"}
MAX_KYC_FILE_BYTES = 10 * 1024 * 1024
MIN_KYC_FILE_BYTES = 16

ENTITY_REQUIRED_DOCS: Dict[str, List[str]] = {
    "staff": ["aadhaar", "pan"],
    "customer": ["aadhaar", "pan"],
    "vendor": ["gst_certificate", "pan"],
    "carrier": ["gst_certificate", "pan"],
    "business": ["biz_registration", "biz_pan", "biz_gst"],
}


class KycServiceError(Exception):
    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def _strip_tz(dt: Optional[datetime.datetime]) -> Optional[datetime.datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=None) if dt.tzinfo is not None else dt


def _parse_optional_dt(val: Optional[str]) -> Optional[datetime.datetime]:
    if not val or not val.strip():
        return None
    try:
        return _strip_tz(datetime.datetime.fromisoformat(val.strip().replace("Z", "+00:00")))
    except ValueError:
        try:
            return datetime.datetime.strptime(val.strip()[:10], "%Y-%m-%d")
        except ValueError:
            raise KycServiceError(422, f"Invalid date format '{val}'. Use ISO format YYYY-MM-DD.")


def mask_doc_number(raw: Optional[str]) -> Optional[str]:
    cleaned = re.sub(r"\s+", "", (raw or "").strip()).upper()
    if not cleaned:
        return None
    if len(cleaned) <= 4:
        return "X" * len(cleaned)
    return ("X" * (len(cleaned) - 4)) + cleaned[-4:]


def hash_doc_number(tenant_id: int, raw: Optional[str]) -> Optional[str]:
    cleaned = re.sub(r"\s+", "", (raw or "").strip()).upper()
    if not cleaned:
        return None
    return hashlib.sha256(f"{tenant_id}:{cleaned}".encode("utf-8")).hexdigest()


def _infer_entity_type_for_user(user: User, doc_type: str) -> str:
    if (doc_type or "").lower().startswith("biz_"):
        return "business"
    if (user.role or "").lower() != "customer":
        return "staff"
    return "customer"


def _infer_doc_category(doc_type: str) -> str:
    dt = (doc_type or "").lower()
    if dt in ("aadhaar", "pan", "passport", "voter_id", "biz_pan"):
        return "identity"
    if dt in ("gst_certificate", "gst_iec", "biz_gst", "biz_iec", "biz_registration"):
        return "tax_registration"
    if dt in ("driving_license", "carrier_agreement"):
        return "transport_compliance"
    if dt in ("biz_bank",):
        return "banking_kyc"
    if dt in ("address_proof",):
        return "address_proof"
    return "identity"


def _generate_kyc_code(db: Session, tenant_id: int) -> str:
    cnt = db.query(func.count(KYCSubmission.id)).filter(KYCSubmission.tenant_id == tenant_id).scalar() or 0
    for offset in range(1, 100):
        code = f"KYC-{tenant_id}-{cnt + offset:04d}"
        if not db.query(KYCSubmission.id).filter(KYCSubmission.kyc_code == code).first():
            return code
    return f"KYC-{tenant_id}-{int(datetime.datetime.utcnow().timestamp())}"


def _assert_kyc_view_access(db: Session, actor: Optional[User], tenant_id: int) -> None:
    if not actor or not actor.is_active:
        raise KycServiceError(403, "Inactive or missing caller cannot access KYC records.")
    if actor.role != "superadmin" and actor.tenant_id != tenant_id:
        raise KycServiceError(403, "Cross-tenant KYC access is forbidden.")
    ensure_rbac_seeded(db)
    perms = get_role_permissions(db, actor.role or "customer")
    if actor.role != "superadmin" and "kyc.view" not in perms and "kyc.review" not in perms:
        raise KycServiceError(403, "Caller lacks KYC view permission.")


def _assert_kyc_review_access(db: Session, actor: Optional[User], tenant_id: int) -> None:
    _assert_kyc_view_access(db, actor, tenant_id)
    perms = get_role_permissions(db, actor.role or "customer")
    if actor.role != "superadmin" and "kyc.review" not in perms:
        raise KycServiceError(403, "Caller lacks KYC review/approval permission.")


def _recompute_submission_rollup(db: Session, sub: KYCSubmission) -> None:
    now = datetime.datetime.utcnow()
    active_docs = [d for d in sub.documents if not d.is_superseded]
    expiries = [d.expires_at for d in active_docs if d.expires_at is not None]
    sub.earliest_expiry_at = min(expiries) if expiries else None

    if not active_docs and sub.status not in ("rejected", "additional_info_required"):
        sub.status = "not_submitted"
        return

    # Flag manual review if any doc has expired, expires within 30 days, or matches duplicate hash/checksum
    soon_cutoff = now + datetime.timedelta(days=30)
    manual_reasons: List[str] = []
    for d in active_docs:
        if d.expires_at and d.expires_at < now:
            manual_reasons.append(f"Document {d.doc_type} expired on {d.expires_at.date().isoformat()}")
        elif d.expires_at and d.expires_at <= soon_cutoff:
            manual_reasons.append(f"Document {d.doc_type} expiring soon on {d.expires_at.date().isoformat()}")
        if d.is_valid is False:
            manual_reasons.append(f"Document {d.doc_type} marked invalid by reviewer")

        if d.doc_number_hash:
            dup_doc = (
                db.query(KYCDocument.id)
                .filter(
                    KYCDocument.id != d.id,
                    KYCDocument.doc_number_hash == d.doc_number_hash,
                    KYCDocument.submission_id != sub.id,
                )
                .first()
            )
            if dup_doc:
                manual_reasons.append(f"Duplicate document number hash detected for {d.doc_type}")
        if d.checksum:
            dup_file = (
                db.query(KYCDocument.id)
                .filter(
                    KYCDocument.id != d.id,
                    KYCDocument.checksum == d.checksum,
                    KYCDocument.submission_id != sub.id,
                )
                .first()
            )
            if dup_file:
                manual_reasons.append(f"Duplicate uploaded file checksum detected for {d.doc_type}")

    if manual_reasons:
        sub.requires_manual_review = True
        sub.manual_review_reason = "; ".join(dict.fromkeys(manual_reasons))
    else:
        sub.requires_manual_review = False
        sub.manual_review_reason = None

    if sub.status == "approved" and any(d.expires_at and d.expires_at < now for d in active_docs):
        sub.status = "expired"


def sync_legacy_kyc_submissions(db: Session, tenant_id: int) -> None:
    """Ensure every pre-existing KYCDocument in this tenant belongs to a KYCSubmission dossier."""
    with _SYNC_LOCK:
        orphan_docs = (
            db.query(KYCDocument, User)
            .join(User, KYCDocument.user_id == User.id)
            .filter(User.tenant_id == tenant_id, KYCDocument.submission_id.is_(None))
            .order_by(KYCDocument.created_at.asc())
            .all()
        )
        if not orphan_docs:
            return

        grouped: Dict[Tuple[str, int], List[Tuple[KYCDocument, User]]] = {}
        for doc, usr in orphan_docs:
            etype = (
                doc.entity_type
                if doc.entity_type in ALLOWED_ENTITY_TYPES
                else _infer_entity_type_for_user(usr, doc.doc_type)
            )
            eid = doc.entity_id or usr.id
            grouped.setdefault((etype, eid), []).append((doc, usr))

        touched_subs: List[KYCSubmission] = []
        try:
            for (etype, eid), pairs in grouped.items():
                sub = (
                    db.query(KYCSubmission)
                    .filter(
                        KYCSubmission.tenant_id == tenant_id,
                        KYCSubmission.entity_type == etype,
                        KYCSubmission.entity_id == eid,
                    )
                    .first()
                )
                usr = pairs[0][1]
                if not sub:
                    statuses = {d.status for d, _ in pairs if not d.is_superseded}
                    initial_status = "submitted"
                    if statuses == {"approved"}:
                        initial_status = "approved"
                    elif "rejected" in statuses and "pending" not in statuses:
                        initial_status = "rejected"
                    sub = KYCSubmission(
                        tenant_id=tenant_id,
                        kyc_code=_generate_kyc_code(db, tenant_id),
                        entity_type=etype,
                        entity_id=eid,
                        applicant_name=usr.full_name or usr.company_name or usr.email,
                        applicant_email=usr.email,
                        applicant_phone=usr.phone,
                        applicant_code=usr.employee_code or f"USR-{usr.id:04d}",
                        status=initial_status,
                        submitted_at=pairs[0][0].created_at or datetime.datetime.utcnow(),
                        approved_at=usr.created_at if initial_status == "approved" else None,
                    )
                    db.add(sub)
                    db.flush()

                for doc, _ in pairs:
                    doc.submission_id = sub.id
                    doc.tenant_id = tenant_id
                    doc.entity_type = etype
                    doc.entity_id = eid
                    if not doc.doc_category:
                        doc.doc_category = _infer_doc_category(doc.doc_type)
                touched_subs.append(sub)

            db.flush()
            for sub in touched_subs:
                db.refresh(sub)
                _recompute_submission_rollup(db, sub)
            db.commit()
        except IntegrityError:
            db.rollback()


def _serialize_doc(doc: KYCDocument, viewer: Optional[User]) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    is_expired = bool(doc.expires_at and doc.expires_at < now)
    days_to_expiry = (
        int((doc.expires_at - now).days) if doc.expires_at is not None else None
    )
    return {
        "id": doc.id,
        "submission_id": doc.submission_id,
        "user_id": doc.user_id,
        "entity_type": doc.entity_type or "individual",
        "entity_id": doc.entity_id or doc.user_id,
        "doc_category": doc.doc_category or _infer_doc_category(doc.doc_type),
        "doc_type": doc.doc_type,
        "doc_number_masked": doc.doc_number_masked,
        "issuing_authority": doc.issuing_authority,
        "issue_date": doc.issue_date.isoformat() if doc.issue_date else None,
        "expires_at": doc.expires_at.isoformat() if doc.expires_at else None,
        "is_expired": is_expired,
        "days_to_expiry": days_to_expiry,
        "file_url": signed_kyc_url("doc", doc.id, viewer, doc.file_url, doc.file_name, doc.mime_type),
        "file_name": doc.file_name,
        "mime_type": doc.mime_type,
        "size_bytes": doc.size_bytes,
        "status": "expired" if is_expired and not doc.is_superseded else doc.status,
        "is_valid": doc.is_valid,
        "is_superseded": bool(doc.is_superseded),
        "rejection_reason": doc.rejection_reason,
        "reviewer_notes": doc.reviewer_notes,
        "reviewed_by_id": doc.reviewed_by_id,
        "reviewed_at": doc.reviewed_at.isoformat() if doc.reviewed_at else None,
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
    }


def _required_docs_for_submission(sub: KYCSubmission, user: Optional[User]) -> List[str]:
    if sub.entity_type == "staff" and user and user.role in ("pickup_executive", "driver"):
        return ["aadhaar", "pan", "driving_license"]
    return ENTITY_REQUIRED_DOCS.get(sub.entity_type, ["aadhaar", "pan"])


def _serialize_submission_summary(
    sub: KYCSubmission,
    *,
    reviewer_map: Dict[int, User],
    user_map: Dict[int, User],
) -> Dict[str, Any]:
    now = datetime.datetime.utcnow()
    soon_cutoff = now + datetime.timedelta(days=30)
    active_docs = [d for d in sub.documents if not d.is_superseded]
    linked_user = user_map.get(sub.entity_id) if sub.entity_id and sub.entity_type in ("staff", "customer", "vendor") else None
    required_docs = _required_docs_for_submission(sub, linked_user)
    present_types = {(d.doc_type or "").lower() for d in active_docs}
    missing_docs = [req for req in required_docs if req not in present_types]

    has_expired = any(d.expires_at and d.expires_at < now for d in active_docs)
    has_expiring_soon = any(
        d.expires_at and now <= d.expires_at <= soon_cutoff for d in active_docs
    )
    reviewer = reviewer_map.get(sub.assigned_reviewer_id) if sub.assigned_reviewer_id else None
    categories = sorted({(d.doc_category or _infer_doc_category(d.doc_type)) for d in active_docs})

    return {
        "id": sub.id,
        "tenant_id": sub.tenant_id,
        "kyc_code": sub.kyc_code,
        "entity_type": sub.entity_type,
        "entity_id": sub.entity_id,
        "applicant_name": sub.applicant_name,
        "applicant_email": sub.applicant_email,
        "applicant_phone": sub.applicant_phone,
        "applicant_code": sub.applicant_code,
        "status": sub.status,
        "document_categories": categories,
        "document_count": len(active_docs),
        "total_history_count": len(sub.documents),
        "missing_required_docs": missing_docs,
        "is_incomplete": len(missing_docs) > 0 or sub.status == "not_submitted",
        "assigned_reviewer_id": sub.assigned_reviewer_id,
        "assigned_reviewer_name": (reviewer.full_name or reviewer.email) if reviewer else None,
        "submitted_at": sub.submitted_at.isoformat() if sub.submitted_at else None,
        "reviewed_at": sub.reviewed_at.isoformat() if sub.reviewed_at else None,
        "approved_at": sub.approved_at.isoformat() if sub.approved_at else None,
        "rejected_at": sub.rejected_at.isoformat() if sub.rejected_at else None,
        "earliest_expiry_at": sub.earliest_expiry_at.isoformat() if sub.earliest_expiry_at else None,
        "has_expired_doc": has_expired,
        "has_expiring_soon_doc": has_expiring_soon,
        "requires_manual_review": bool(sub.requires_manual_review),
        "manual_review_reason": sub.manual_review_reason,
        "rejection_reason": sub.rejection_reason,
        "resubmission_count": sub.resubmission_count,
        "created_at": sub.created_at.isoformat() if sub.created_at else None,
        "updated_at": sub.updated_at.isoformat() if sub.updated_at else None,
    }


def _load_maps_for_submissions(db: Session, tenant_id: int, subs: List[KYCSubmission]):
    rev_ids = {s.assigned_reviewer_id for s in subs if s.assigned_reviewer_id}
    ent_user_ids = {s.entity_id for s in subs if s.entity_id}
    reviewer_map: Dict[int, User] = {}
    if rev_ids:
        for u in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(rev_ids)).all():
            reviewer_map[u.id] = u
    user_map: Dict[int, User] = {}
    if ent_user_ids:
        for u in db.query(User).filter(User.tenant_id == tenant_id, User.id.in_(ent_user_ids)).all():
            user_map[u.id] = u
    return reviewer_map, user_map


def get_kyc_overview(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_kyc_view_access(db, actor, tenant_id)
    sync_legacy_kyc_submissions(db, tenant_id)

    subs = db.query(KYCSubmission).filter(KYCSubmission.tenant_id == tenant_id).all()
    reviewer_map, user_map = _load_maps_for_submissions(db, tenant_id, subs)
    items = [_serialize_submission_summary(s, reviewer_map=reviewer_map, user_map=user_map) for s in subs]

    now = datetime.datetime.utcnow()
    soon_cutoff = now + datetime.timedelta(days=30)
    active_docs = (
        db.query(KYCDocument)
        .filter(KYCDocument.tenant_id == tenant_id, KYCDocument.is_superseded.is_(False))
        .all()
    )
    expired_docs_count = sum(1 for d in active_docs if d.expires_at and d.expires_at < now)
    expiring_soon_count = sum(1 for d in active_docs if d.expires_at and now <= d.expires_at <= soon_cutoff)

    return {
        "total_submissions": len(items),
        "pending_verification": sum(1 for i in items if i["status"] == "submitted"),
        "under_review": sum(1 for i in items if i["status"] == "under_review"),
        "additional_info_required": sum(1 for i in items if i["status"] == "additional_info_required"),
        "approved": sum(1 for i in items if i["status"] == "approved"),
        "rejected": sum(1 for i in items if i["status"] == "rejected"),
        "incomplete_submissions": sum(1 for i in items if i["is_incomplete"]),
        "expired_documents": expired_docs_count,
        "expiring_soon_documents": expiring_soon_count,
        "requiring_manual_review": sum(1 for i in items if i["requires_manual_review"]),
    }


def list_kyc_submissions(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    q: Optional[str] = None,
    entity_type: Optional[str] = None,
    doc_category: Optional[str] = None,
    status: Optional[str] = None,
    assigned_reviewer_id: Optional[int] = None,
    manual_review_only: bool = False,
    incomplete_only: bool = False,
    expiring_only: bool = False,
    sort_by: str = "submitted_at",
    sort_order: str = "desc",
    skip: int = 0,
    limit: int = 50,
) -> Dict[str, Any]:
    _assert_kyc_view_access(db, actor, tenant_id)
    sync_legacy_kyc_submissions(db, tenant_id)

    query = db.query(KYCSubmission).filter(KYCSubmission.tenant_id == tenant_id)
    if entity_type and entity_type != "all":
        query = query.filter(KYCSubmission.entity_type == entity_type)
    if status and status != "all":
        query = query.filter(KYCSubmission.status == status)
    if assigned_reviewer_id:
        query = query.filter(KYCSubmission.assigned_reviewer_id == assigned_reviewer_id)
    if manual_review_only:
        query = query.filter(KYCSubmission.requires_manual_review.is_(True))
    if q and q.strip():
        pat = f"%{q.strip()}%"
        query = query.filter(
            or_(
                KYCSubmission.kyc_code.ilike(pat),
                KYCSubmission.applicant_name.ilike(pat),
                KYCSubmission.applicant_email.ilike(pat),
                KYCSubmission.applicant_code.ilike(pat),
            )
        )

    subs = query.all()
    reviewer_map, user_map = _load_maps_for_submissions(db, tenant_id, subs)
    items = [_serialize_submission_summary(s, reviewer_map=reviewer_map, user_map=user_map) for s in subs]

    if doc_category and doc_category != "all":
        items = [it for it in items if doc_category in it["document_categories"]]
    if incomplete_only:
        items = [it for it in items if it["is_incomplete"]]
    if expiring_only:
        items = [it for it in items if it["has_expired_doc"] or it["has_expiring_soon_doc"]]

    reverse = (sort_order or "desc").lower() == "desc"
    sort_keys = {
        "submitted_at": lambda x: x.get("submitted_at") or x.get("created_at") or "",
        "applicant_name": lambda x: (x.get("applicant_name") or "").lower(),
        "status": lambda x: (x.get("status") or "").lower(),
        "entity_type": lambda x: (x.get("entity_type") or "").lower(),
        "earliest_expiry_at": lambda x: x.get("earliest_expiry_at") or "9999",
        "kyc_code": lambda x: (x.get("kyc_code") or "").lower(),
    }
    items.sort(key=sort_keys.get(sort_by, sort_keys["submitted_at"]), reverse=reverse)
    total = len(items)
    return {"items": items[skip : skip + limit], "total": total, "skip": skip, "limit": limit}


def _csv_safe(val: Any) -> str:
    s = "" if val is None else str(val)
    return "'" + s if s and s[0] in ("=", "+", "-", "@") else s


def export_kyc_csv(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    entity_type: Optional[str] = None,
    status: Optional[str] = None,
) -> str:
    res = list_kyc_submissions(
        db, tenant_id=tenant_id, actor=actor, entity_type=entity_type, status=status, skip=0, limit=1000
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "KYC ID",
        "Applicant Name",
        "Entity Type",
        "Entity Code",
        "Categories",
        "Submitted Date",
        "Status",
        "Assigned Reviewer",
        "Reviewed Date",
        "Earliest Expiry",
        "Rejection Reason",
    ])
    for it in res["items"]:
        w.writerow([
            _csv_safe(it["kyc_code"]),
            _csv_safe(it["applicant_name"]),
            _csv_safe(it["entity_type"]),
            _csv_safe(it["applicant_code"]),
            _csv_safe(", ".join(it["document_categories"])),
            _csv_safe((it["submitted_at"] or "")[:10]),
            _csv_safe(it["status"]),
            _csv_safe(it["assigned_reviewer_name"]),
            _csv_safe((it["reviewed_at"] or "")[:10]),
            _csv_safe((it["earliest_expiry_at"] or "")[:10]),
            _csv_safe(it["rejection_reason"]),
        ])
    return buf.getvalue()


def _resolve_entity_info(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    entity_type: str,
    entity_id: Optional[int],
    applicant_name: Optional[str],
    applicant_email: Optional[str],
    applicant_phone: Optional[str],
) -> Dict[str, Any]:
    etype = (entity_type or "").strip().lower()
    if etype not in ALLOWED_ENTITY_TYPES:
        raise KycServiceError(422, f"Unsupported entity_type '{entity_type}'. Allowed: {', '.join(ALLOWED_ENTITY_TYPES)}.")

    if etype in ("staff", "customer"):
        uid = entity_id or actor.id
        usr = db.query(User).filter(User.id == uid, User.tenant_id == tenant_id).first()
        if not usr:
            raise KycServiceError(404, f"{etype.title()} record #{uid} not found in this tenant.")
        return {
            "entity_type": etype,
            "entity_id": usr.id,
            "owner_user_id": usr.id,
            "applicant_name": usr.full_name or applicant_name or usr.email,
            "applicant_email": usr.email,
            "applicant_phone": usr.phone or applicant_phone,
            "applicant_code": usr.employee_code or f"USR-{usr.id:04d}",
        }

    if etype == "carrier":
        if not entity_id:
            raise KycServiceError(422, "entity_id (Carrier ID) is required for carrier KYC.")
        car = db.query(Carrier).filter(Carrier.id == entity_id, Carrier.tenant_id == tenant_id).first()
        if not car:
            raise KycServiceError(404, f"Carrier #{entity_id} not found in this tenant.")
        return {
            "entity_type": "carrier",
            "entity_id": car.id,
            "owner_user_id": actor.id,
            "applicant_name": car.name,
            "applicant_email": car.email,
            "applicant_phone": car.phone,
            "applicant_code": car.code,
        }

    # vendor / business
    return {
        "entity_type": etype,
        "entity_id": entity_id or actor.id,
        "owner_user_id": actor.id,
        "applicant_name": (applicant_name or actor.company_name or actor.full_name or f"{etype.title()} Entity").strip(),
        "applicant_email": (applicant_email or actor.email),
        "applicant_phone": applicant_phone or actor.phone,
        "applicant_code": f"{etype[:3].upper()}-{entity_id or actor.id:04d}",
    }


def extract_pdf_text_snippet(stored_path: Optional[str], mime_type: Optional[str]) -> Dict[str, Any]:
    """Read real embedded text from uploaded PDFs cleanly without fabricating missing OCR."""
    if not stored_path or not os.path.isfile(stored_path):
        return {"ocr_available": False, "method": "unavailable", "text": "", "detected_patterns": []}
    if (mime_type or "").lower() != "application/pdf":
        return {
            "ocr_available": False,
            "method": "image_manual_inspection_required",
            "text": "",
            "detected_patterns": [],
        }
    try:
        from pypdf import PdfReader

        reader = PdfReader(stored_path)
        text = "\n".join((p.extract_text() or "") for p in reader.pages[:4]).strip()
        patterns: List[str] = []
        if PAN_REGEX.search(text.upper()):
            patterns.append("PAN_PATTERN_DETECTED")
        if AADHAAR_REGEX.search(re.sub(r"\s+", "", text)):
            patterns.append("AADHAAR_PATTERN_DETECTED")
        if GSTIN_REGEX.search(text.upper()):
            patterns.append("GSTIN_PATTERN_DETECTED")
        if PASSPORT_REGEX.search(text.upper()):
            patterns.append("PASSPORT_PATTERN_DETECTED")
        return {
            "ocr_available": bool(text),
            "method": "pypdf_text_extract" if text else "scanned_pdf_no_text_layer",
            "text": text[:1500],
            "detected_patterns": patterns,
        }
    except Exception:
        return {"ocr_available": False, "method": "pdf_parse_error", "text": "", "detected_patterns": []}


def submit_kyc_document(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    entity_type: str,
    entity_id: Optional[int],
    doc_category: str,
    doc_type: str,
    file: UploadFile,
    doc_number: Optional[str] = None,
    issuing_authority: Optional[str] = None,
    issue_date: Optional[str] = None,
    expires_at: Optional[str] = None,
    applicant_name: Optional[str] = None,
    applicant_email: Optional[str] = None,
    applicant_phone: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_kyc_view_access(db, actor, tenant_id)
    dtype = (doc_type or "").strip().lower()
    if dtype not in ALLOWED_DOC_TYPES:
        raise KycServiceError(422, f"Unsupported doc_type '{doc_type}'.")

    dcat = (doc_category or _infer_doc_category(dtype)).strip().lower()
    if dcat not in ALLOWED_DOC_CATEGORIES:
        raise KycServiceError(422, f"Unsupported doc_category '{doc_category}'.")

    ctype = (file.content_type or "").lower()
    if ctype and ctype not in ALLOWED_MIME_TYPES:
        raise KycServiceError(422, f"Unsupported file MIME '{ctype}'. Allowed: PDF, JPG, PNG, WebP, HEIC.")

    parsed_issue = _parse_optional_dt(issue_date)
    parsed_expiry = _parse_optional_dt(expires_at)
    if parsed_issue and parsed_expiry and parsed_expiry < parsed_issue:
        raise KycServiceError(422, "Expiry date cannot be earlier than issue date.")

    ent = _resolve_entity_info(
        db,
        tenant_id=tenant_id,
        actor=actor,
        entity_type=entity_type,
        entity_id=entity_id,
        applicant_name=applicant_name,
        applicant_email=applicant_email,
        applicant_phone=applicant_phone,
    )

    stored = get_storage().save(file, f"kyc/{tenant_id}/{ent['entity_type']}_{ent['entity_id']}")
    if stored.size_bytes < MIN_KYC_FILE_BYTES:
        raise KycServiceError(422, "Uploaded file is empty or corrupt (< 16 bytes).")
    if stored.size_bytes > MAX_KYC_FILE_BYTES:
        raise KycServiceError(422, "Uploaded file exceeds 10 MB limit.")

    sub = (
        db.query(KYCSubmission)
        .filter(
            KYCSubmission.tenant_id == tenant_id,
            KYCSubmission.entity_type == ent["entity_type"],
            KYCSubmission.entity_id == ent["entity_id"],
        )
        .first()
    )
    now = datetime.datetime.utcnow()
    if not sub:
        sub = KYCSubmission(
            tenant_id=tenant_id,
            kyc_code=_generate_kyc_code(db, tenant_id),
            entity_type=ent["entity_type"],
            entity_id=ent["entity_id"],
            applicant_name=ent["applicant_name"],
            applicant_email=ent["applicant_email"],
            applicant_phone=ent["applicant_phone"],
            applicant_code=ent["applicant_code"],
            status="submitted",
            submitted_at=now,
        )
        db.add(sub)
        db.flush()
    else:
        # Preserve history: supersede prior rejected/expired/resubmission-target doc of same type cleanly
        prev_docs = (
            db.query(KYCDocument)
            .filter(
                KYCDocument.submission_id == sub.id,
                KYCDocument.doc_type == dtype,
                KYCDocument.is_superseded.is_(False),
            )
            .all()
        )
        for prev in prev_docs:
            prev.is_superseded = True
        if sub.status in ("rejected", "additional_info_required", "expired"):
            sub.resubmission_count += 1
        sub.status = "submitted"
        sub.submitted_at = sub.submitted_at or now
        sub.rejection_reason = None

    doc = KYCDocument(
        user_id=ent["owner_user_id"],
        submission_id=sub.id,
        tenant_id=tenant_id,
        entity_type=ent["entity_type"],
        entity_id=ent["entity_id"],
        doc_category=dcat,
        doc_type=dtype,
        doc_number_masked=mask_doc_number(doc_number),
        doc_number_hash=hash_doc_number(tenant_id, doc_number),
        issuing_authority=(issuing_authority or "").strip() or None,
        issue_date=parsed_issue,
        expires_at=parsed_expiry,
        file_url=stored.url,
        file_name=stored.file_name,
        storage_path=stored.storage_path,
        mime_type=stored.content_type,
        size_bytes=stored.size_bytes,
        checksum=stored.checksum,
        is_superseded=False,
        status="pending",
    )
    db.add(doc)
    db.flush()

    db.refresh(sub)
    _recompute_submission_rollup(db, sub)

    reviewers = (
        db.query(User)
        .filter(
            User.tenant_id == tenant_id,
            User.is_active.is_(True),
            User.role.in_(("admin", "operations")),
        )
        .limit(10)
        .all()
    )
    for rev in reviewers:
        db.add(
            Notification(
                user_id=rev.id,
                title=f"KYC Document Submitted ({sub.kyc_code})",
                message=f"{sub.applicant_name} ({sub.entity_type}) uploaded {dtype.replace('_', ' ')} for verification.",
                type="compliance",
                reference_id=sub.kyc_code,
                link="/kyc",
            )
        )

    audit_service.record(
        db,
        action="kyc_submission.document_uploaded",
        actor=actor,
        entity_type="kyc_submission",
        entity_id=sub.id,
        new_value={
            "kyc_code": sub.kyc_code,
            "doc_type": dtype,
            "doc_category": dcat,
            "doc_number_masked": doc.doc_number_masked,
            "expires_at": parsed_expiry.isoformat() if parsed_expiry else None,
        },
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(sub)
    return get_submission_detail(db, tenant_id=tenant_id, actor=actor, submission_id=sub.id)


def get_submission_detail(
    db: Session, *, tenant_id: int, actor: User, submission_id: int
) -> Dict[str, Any]:
    _assert_kyc_view_access(db, actor, tenant_id)
    sub = (
        db.query(KYCSubmission)
        .filter(KYCSubmission.id == submission_id, KYCSubmission.tenant_id == tenant_id)
        .first()
    )
    if not sub:
        raise KycServiceError(404, "KYC submission not found.")

    reviewer_map, user_map = _load_maps_for_submissions(db, tenant_id, [sub])
    summary = _serialize_submission_summary(sub, reviewer_map=reviewer_map, user_map=user_map)

    active_docs = [_serialize_doc(d, actor) for d in sub.documents if not d.is_superseded]
    history_docs = [_serialize_doc(d, actor) for d in sub.documents if d.is_superseded]

    audit_rows = (
        db.query(AuditLog)
        .filter(
            AuditLog.tenant_id == tenant_id,
            or_(
                (AuditLog.entity_type == "kyc_submission") & (AuditLog.entity_id == str(sub.id)),
                (AuditLog.entity_type == "kyc_document") & (AuditLog.entity_id.in_([str(d.id) for d in sub.documents] or ["-1"])),
            ),
        )
        .order_by(AuditLog.created_at.desc())
        .limit(40)
        .all()
    )

    return {
        "submission": summary,
        "reviewer_notes": sub.reviewer_notes,
        "documents": active_docs,
        "historical_documents": history_docs,
        "audit_history": [
            {
                "id": a.id,
                "action": a.action,
                "actor_email": a.actor_email,
                "actor_role": a.actor_role,
                "reason": a.reason,
                "old_value": a.old_value,
                "new_value": a.new_value,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in audit_rows
        ],
    }


def assign_reviewer(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    submission_id: int,
    reviewer_id: int,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_kyc_review_access(db, actor, tenant_id)
    sub = (
        db.query(KYCSubmission)
        .filter(KYCSubmission.id == submission_id, KYCSubmission.tenant_id == tenant_id)
        .first()
    )
    if not sub:
        raise KycServiceError(404, "KYC submission not found.")

    reviewer = (
        db.query(User)
        .filter(User.id == reviewer_id, User.tenant_id == tenant_id, User.is_active.is_(True))
        .first()
    )
    if not reviewer or (reviewer.role or "").lower() not in ("superadmin", "admin", "operations"):
        raise KycServiceError(400, "Assigned reviewer must be an active admin or operations staff user.")

    old_rev = sub.assigned_reviewer_id
    sub.assigned_reviewer_id = reviewer.id
    sub.assigned_at = datetime.datetime.utcnow()
    if sub.status == "submitted":
        sub.status = "under_review"
    if notes:
        sub.reviewer_notes = notes

    db.add(
        Notification(
            user_id=reviewer.id,
            title=f"Assigned KYC Review: {sub.kyc_code}",
            message=f"You were assigned to review KYC submission {sub.kyc_code} for {sub.applicant_name}.",
            type="compliance",
            reference_id=sub.kyc_code,
            link="/kyc",
        )
    )
    audit_service.record(
        db,
        action="kyc_submission.reviewer_assigned",
        actor=actor,
        entity_type="kyc_submission",
        entity_id=sub.id,
        old_value={"assigned_reviewer_id": old_rev},
        new_value={"assigned_reviewer_id": reviewer.id},
        reason=notes,
        tenant_id=tenant_id,
    )
    db.commit()
    return get_submission_detail(db, tenant_id=tenant_id, actor=actor, submission_id=sub.id)


def verify_individual_document(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    doc_id: int,
    is_valid: bool,
    reviewer_notes: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_kyc_review_access(db, actor, tenant_id)
    doc = (
        db.query(KYCDocument)
        .join(User, KYCDocument.user_id == User.id)
        .filter(KYCDocument.id == doc_id, User.tenant_id == tenant_id)
        .first()
    )
    if not doc:
        raise KycServiceError(404, "KYC document not found.")

    now = datetime.datetime.utcnow()
    doc.is_valid = bool(is_valid)
    doc.reviewed_by_id = actor.id
    doc.reviewed_at = now
    doc.reviewer_notes = reviewer_notes
    doc.status = "approved" if is_valid else "rejected"
    if not is_valid and reviewer_notes:
        doc.rejection_reason = reviewer_notes

    if doc.submission:
        if doc.submission.status == "submitted":
            doc.submission.status = "under_review"
        doc.submission.reviewed_at = now
        _recompute_submission_rollup(db, doc.submission)

    audit_service.record(
        db,
        action="kyc_document.verified" if is_valid else "kyc_document.flagged_invalid",
        actor=actor,
        entity_type="kyc_document",
        entity_id=doc.id,
        new_value={"is_valid": bool(is_valid), "doc_type": doc.doc_type},
        reason=reviewer_notes,
        tenant_id=tenant_id,
    )
    db.commit()
    return _serialize_doc(doc, actor)


def transition_submission_lifecycle(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    submission_id: int,
    status: str,
    reason: Optional[str] = None,
    reviewer_notes: Optional[str] = None,
) -> Dict[str, Any]:
    _assert_kyc_review_access(db, actor, tenant_id)
    sub = (
        db.query(KYCSubmission)
        .filter(KYCSubmission.id == submission_id, KYCSubmission.tenant_id == tenant_id)
        .first()
    )
    if not sub:
        raise KycServiceError(404, "KYC submission not found.")

    target = status.strip().lower()
    if target not in ("under_review", "additional_info_required", "approved", "rejected", "expired"):
        raise KycServiceError(422, f"Invalid lifecycle status '{status}'.")

    clean_reason = (reason or "").strip()
    if target in ("rejected", "additional_info_required") and not clean_reason:
        raise KycServiceError(422, f"A mandatory reason is required when transitioning to '{target}'.")

    now = datetime.datetime.utcnow()
    active_docs = [d for d in sub.documents if not d.is_superseded]
    if target == "approved":
        if not active_docs:
            raise KycServiceError(400, "Cannot approve an empty submission with zero active documents.")
        if any(d.expires_at and d.expires_at < now for d in active_docs):
            raise KycServiceError(409, "Cannot approve submission containing expired documents; request resubmission first.")
        if any(d.is_valid is False for d in active_docs):
            raise KycServiceError(409, "Cannot approve submission while a document is marked invalid.")

    old_status = sub.status
    sub.status = target
    sub.reviewed_at = now
    if reviewer_notes is not None:
        sub.reviewer_notes = reviewer_notes

    if target == "approved":
        sub.approved_at = now
        sub.rejection_reason = None
        for d in active_docs:
            d.status = "approved"
            d.is_valid = True
            d.reviewed_by_id = actor.id
            d.reviewed_at = now
        if sub.entity_type in ("customer", "staff") and sub.entity_id:
            usr = db.query(User).filter(User.id == sub.entity_id, User.tenant_id == tenant_id).first()
            if usr:
                usr.is_verified = True
    elif target == "rejected":
        sub.rejected_at = now
        sub.rejection_reason = clean_reason
        for d in active_docs:
            if d.status in ("pending", "under_review"):
                d.status = "rejected"
                d.rejection_reason = clean_reason
                d.reviewed_by_id = actor.id
                d.reviewed_at = now
        if sub.entity_type in ("customer", "staff") and sub.entity_id:
            usr = db.query(User).filter(User.id == sub.entity_id, User.tenant_id == tenant_id).first()
            if usr:
                usr.is_verified = False
    elif target == "additional_info_required":
        sub.rejection_reason = clean_reason
    elif target == "expired":
        for d in active_docs:
            if d.expires_at and d.expires_at < now:
                d.status = "expired"

    if sub.entity_type in ("customer", "staff") and sub.entity_id:
        db.add(
            Notification(
                user_id=sub.entity_id,
                title=f"KYC Status Updated: {target.replace('_', ' ').title()}",
                message=f"Submission {sub.kyc_code} is now {target.replace('_', ' ')}"
                + (f". Note: {clean_reason}" if clean_reason else "."),
                type="compliance",
                reference_id=sub.kyc_code,
                link="/kyc",
            )
        )

    audit_service.record(
        db,
        action=f"kyc_submission.{target}",
        actor=actor,
        entity_type="kyc_submission",
        entity_id=sub.id,
        old_value={"status": old_status},
        new_value={"status": target, "reviewer_notes": sub.reviewer_notes},
        reason=clean_reason or None,
        tenant_id=tenant_id,
    )
    db.commit()
    return get_submission_detail(db, tenant_id=tenant_id, actor=actor, submission_id=sub.id)


def run_kyc_automation_scan(db: Session, *, tenant_id: int, actor: User) -> Dict[str, Any]:
    _assert_kyc_review_access(db, actor, tenant_id)
    sync_legacy_kyc_submissions(db, tenant_id)

    now = datetime.datetime.utcnow()
    soon_cutoff = now + datetime.timedelta(days=30)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    subs = db.query(KYCSubmission).filter(KYCSubmission.tenant_id == tenant_id).all()
    marked_expired = 0
    notifications_sent = 0
    expiring_soon_list: List[str] = []

    for sub in subs:
        active_docs = [d for d in sub.documents if not d.is_superseded]
        has_expired = any(d.expires_at and d.expires_at < now for d in active_docs)
        has_soon = any(d.expires_at and now <= d.expires_at <= soon_cutoff for d in active_docs)
        _recompute_submission_rollup(db, sub)

        if has_expired and sub.status != "expired":
            sub.status = "expired"
            marked_expired += 1

        if sub.entity_type in ("customer", "staff") and sub.entity_id:
            if has_expired or has_soon or sub.status == "additional_info_required":
                title = (
                    f"KYC Expiry Alert ({sub.kyc_code})"
                    if (has_expired or has_soon)
                    else f"KYC Resubmission Reminder ({sub.kyc_code})"
                )
                exists_today = (
                    db.query(Notification.id)
                    .filter(
                        Notification.user_id == sub.entity_id,
                        Notification.title == title,
                        Notification.created_at >= today_start,
                    )
                    .first()
                )
                if not exists_today:
                    msg = (
                        f"Your KYC dossier {sub.kyc_code} has expired or expiring documents. Please upload renewed compliance files."
                        if (has_expired or has_soon)
                        else f"Additional information / resubmission requested for {sub.kyc_code}: {sub.rejection_reason or 'Check KYC portal'}."
                    )
                    db.add(
                        Notification(
                            user_id=sub.entity_id,
                            title=title,
                            message=msg,
                            type="compliance",
                            reference_id=sub.kyc_code,
                            link="/kyc",
                        )
                    )
                    notifications_sent += 1
        if has_soon:
            expiring_soon_list.append(sub.kyc_code)

    audit_service.record(
        db,
        action="kyc_automation.scan",
        actor=actor,
        entity_type="kyc_submission",
        entity_id="tenant",
        new_value={"marked_expired": marked_expired, "notifications_sent": notifications_sent},
        tenant_id=tenant_id,
    )
    db.commit()
    return {
        "scanned_submissions": len(subs),
        "marked_expired": marked_expired,
        "expiring_soon_count": len(expiring_soon_list),
        "notifications_sent": notifications_sent,
    }
