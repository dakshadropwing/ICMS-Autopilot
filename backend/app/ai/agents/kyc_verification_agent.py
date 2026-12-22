"""Assistive AI KYC Verification Agent embedded inside the KYC Verification (/kyc) workspace.

Strict safeguards:
- Acts ONLY as an inspection and summarisation assistant for reviewers.
- NEVER approves or rejects submissions autonomously.
- NEVER fabricates document numbers, dates, or OCR text.
- Explicitly protects sensitive document numbers (masked output only).
"""
import datetime
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.kyc import KYCDocument, KYCSubmission
from app.models.user import User
from app.services import kyc_management_service
from app.services.kyc_management_service import (
    _assert_kyc_view_access,
    _required_docs_for_submission,
    extract_pdf_text_snippet,
)


def _find_matching_submission(
    db: Session,
    *,
    tenant_id: int,
    query: str,
    submission_id: Optional[int] = None,
) -> Optional[KYCSubmission]:
    if submission_id:
        return (
            db.query(KYCSubmission)
            .filter(KYCSubmission.id == submission_id, KYCSubmission.tenant_id == tenant_id)
            .first()
        )

    subs = db.query(KYCSubmission).filter(KYCSubmission.tenant_id == tenant_id).all()
    q_low = (query or "").lower()

    # Exact KYC code match
    for s in subs:
        if s.kyc_code and s.kyc_code.lower() in q_low:
            return s

    # Staff / applicant code match e.g. E-102 -> EMP-0102 or EMP-102 or E-102
    m_emp = re.search(r"\b(?:emp|e)[-\s]?(\d+)\b", q_low)
    if m_emp:
        num = m_emp.group(1)
        variants = {f"e-{num}", f"emp-{num}", f"emp-{int(num):04d}"}
        for s in subs:
            if s.applicant_code and s.applicant_code.lower() in variants:
                return s
            if s.entity_id and str(s.entity_id) == num and s.entity_type == "staff":
                return s

    for s in subs:
        if s.applicant_email and s.applicant_email.lower() in q_low:
            return s
        if s.applicant_name and s.applicant_name.lower() in q_low:
            return s
    return None


def analyze_submission_for_reviewer(
    db: Session, *, tenant_id: int, sub: KYCSubmission
) -> Dict[str, Any]:
    """Produce non-mutating AI verification summary with completeness, OCR, expiry, and duplicate checks."""
    now = datetime.datetime.utcnow()
    soon_cutoff = now + datetime.timedelta(days=30)
    active_docs = [d for d in sub.documents if not d.is_superseded]

    user_obj = (
        db.query(User).filter(User.id == sub.entity_id, User.tenant_id == tenant_id).first()
        if sub.entity_id and sub.entity_type in ("staff", "customer")
        else None
    )
    required = _required_docs_for_submission(sub, user_obj)
    present_types = {(d.doc_type or "").lower() for d in active_docs}
    missing_docs = [r for r in required if r not in present_types]

    flags: List[str] = []
    if missing_docs:
        flags.append(f"Missing required document type(s): {', '.join(missing_docs)}")

    inspected_docs: List[Dict[str, Any]] = []
    for doc in active_docs:
        doc_flags: List[str] = []
        if not doc.checksum or (doc.size_bytes is not None and doc.size_bytes < 50):
            doc_flags.append("Suspiciously small or unhashed file upload")
        if doc.expires_at and doc.expires_at < now:
            doc_flags.append(f"Expired on {doc.expires_at.date().isoformat()}")
        elif doc.expires_at and doc.expires_at <= soon_cutoff:
            doc_flags.append(f"Expiring soon on {doc.expires_at.date().isoformat()}")
        if doc.doc_number_masked is None:
            doc_flags.append("Missing document reference number metadata")
        if not doc.issuing_authority:
            doc_flags.append("Missing issuing authority metadata")

        # Cross-submission duplicate checks
        if doc.doc_number_hash:
            dup_num = (
                db.query(KYCDocument.id)
                .filter(
                    KYCDocument.id != doc.id,
                    KYCDocument.doc_number_hash == doc.doc_number_hash,
                    KYCDocument.submission_id != sub.id,
                )
                .count()
            )
            if dup_num > 0:
                doc_flags.append("Duplicate masked document hash matches another submission")
        if doc.checksum:
            dup_file = (
                db.query(KYCDocument.id)
                .filter(
                    KYCDocument.id != doc.id,
                    KYCDocument.checksum == doc.checksum,
                    KYCDocument.submission_id != sub.id,
                )
                .count()
            )
            if dup_file > 0:
                doc_flags.append("Identical file checksum already exists on another submission")

        ocr = extract_pdf_text_snippet(doc.storage_path, doc.mime_type)
        profile_name_matched: Optional[bool] = None
        if ocr["ocr_available"] and ocr["text"] and sub.applicant_name:
            name_tokens = [tok.lower() for tok in sub.applicant_name.split() if len(tok) > 2]
            text_low = ocr["text"].lower()
            profile_name_matched = any(tok in text_low for tok in name_tokens) if name_tokens else None
            if profile_name_matched is False:
                doc_flags.append("Applicant profile name not found in extracted PDF text — check identity consistency")

        flags.extend([f"[{doc.doc_type}] {f}" for f in doc_flags])
        inspected_docs.append({
            "doc_id": doc.id,
            "doc_type": doc.doc_type,
            "doc_category": doc.doc_category,
            "doc_number_masked": doc.doc_number_masked,
            "status": doc.status,
            "ocr_method": ocr["method"],
            "ocr_available": ocr["ocr_available"],
            "detected_patterns": ocr["detected_patterns"],
            "profile_name_matched": profile_name_matched,
            "flags": doc_flags,
        })

    if any("Expired" in f or "Duplicate" in f or "inconsistency" in f.lower() or "not found in extracted" in f for f in flags):
        recommendation = "MANUAL_REVIEW_REQUIRED"
    elif missing_docs or not active_docs:
        recommendation = "RESUBMISSION_RECOMMENDED"
    elif flags:
        recommendation = "MANUAL_REVIEW_REQUIRED"
    else:
        recommendation = "READY_FOR_HUMAN_REVIEW"

    return {
        "kyc_code": sub.kyc_code,
        "entity_type": sub.entity_type,
        "applicant_name": sub.applicant_name,
        "status": sub.status,
        "required_docs": required,
        "missing_docs": missing_docs,
        "flags": flags,
        "inspected_docs": inspected_docs,
        "recommendation": recommendation,
        "safeguard_notice": (
            "AI verification assistance only — OCR or file validation never guarantees authenticity, "
            "and final approval or rejection requires an authorized human reviewer."
        ),
    }


def answer_kyc_agent_query(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    message: str,
    submission_id: Optional[int] = None,
) -> Dict[str, Any]:
    _assert_kyc_view_access(db, actor, tenant_id)
    kyc_management_service.sync_legacy_kyc_submissions(db, tenant_id)

    text = (message or "").strip()
    low = text.lower()

    # 1. Safeguard guard: AI agent must NEVER autonomously approve/reject or leak raw doc numbers
    if any(k in low for k in ("auto approve", "approve kyc", "approve submission", "reject kyc", "reject submission", "mark approved")):
        return {
            "intent": "human_review_required_guard",
            "reply": (
                "Blocked: the KYC Verification Agent is strictly an assistive inspection tool. "
                "Final KYC approval or rejection requires an authorized human reviewer in the Review modal."
            ),
            "requires_human_review": True,
            "data": {},
        }

    if any(k in low for k in ("unmask", "full aadhaar", "full pan", "raw document number", "reveal number")):
        return {
            "intent": "pii_protection_guard",
            "reply": "Blocked: raw sensitive identity numbers are masked and redacted to protect applicant privacy.",
            "requires_human_review": True,
            "data": {},
        }

    # 2. Specific submission / applicant inspection
    sub = _find_matching_submission(db, tenant_id=tenant_id, query=text, submission_id=submission_id)
    if sub:
        analysis = analyze_submission_for_reviewer(db, tenant_id=tenant_id, sub=sub)
        summary_lines = [
            f"KYC Review Summary for {analysis['applicant_name']} ({analysis['kyc_code']} · {analysis['entity_type']} · current status: {analysis['status']}):",
            f"• Active documents: {len(analysis['inspected_docs'])} | Missing required: {', '.join(analysis['missing_docs']) or 'None'}",
            f"• Recommendation: {analysis['recommendation']}",
        ]
        if analysis["flags"]:
            summary_lines.append("• Flags for human reviewer: " + "; ".join(analysis["flags"][:6]))
        else:
            summary_lines.append("• No automated metadata/expiry/duplicate flags detected.")
        summary_lines.append(f"• Safeguard: {analysis['safeguard_notice']}")
        return {
            "intent": "inspect_submission",
            "reply": "\n".join(summary_lines),
            "requires_human_review": True,
            "data": analysis,
        }

    # If user explicitly asked about an unknown staff/entity reference
    if re.search(r"\b(?:emp|e)[-\s]?\d+\b", low):
        return {
            "intent": "submission_not_found",
            "reply": "No matching KYC submission was found in this tenant for that staff/entity reference.",
            "requires_human_review": True,
            "data": {},
        }

    # 3. Queue-level queries (manual review / expired / expiring / incomplete)
    if any(k in low for k in ("manual review", "flag", "duplicate", "inconsistent")):
        res = kyc_management_service.list_kyc_submissions(
            db, tenant_id=tenant_id, actor=actor, manual_review_only=True, limit=20
        )
        codes = ", ".join(f"{it['kyc_code']} ({it['applicant_name']})" for it in res["items"][:6])
        return {
            "intent": "list_manual_review",
            "reply": (
                f"{res['total']} KYC submission(s) flagged for manual review"
                + (f": {codes}." if codes else ".")
            ),
            "requires_human_review": True,
            "data": res,
        }

    if any(k in low for k in ("expir", "renew")):
        res = kyc_management_service.list_kyc_submissions(
            db, tenant_id=tenant_id, actor=actor, expiring_only=True, limit=20
        )
        codes = ", ".join(f"{it['kyc_code']} ({it['applicant_name']})" for it in res["items"][:6])
        return {
            "intent": "list_expiring",
            "reply": (
                f"{res['total']} KYC submission(s) have expired or expiring-soon documents"
                + (f": {codes}." if codes else ".")
            ),
            "requires_human_review": True,
            "data": res,
        }

    if any(k in low for k in ("incomplete", "missing")):
        res = kyc_management_service.list_kyc_submissions(
            db, tenant_id=tenant_id, actor=actor, incomplete_only=True, limit=20
        )
        return {
            "intent": "list_incomplete",
            "reply": f"{res['total']} KYC submission(s) are incomplete or missing required documents.",
            "requires_human_review": True,
            "data": res,
        }

    # 4. Default overview summary
    ov = kyc_management_service.get_kyc_overview(db, tenant_id=tenant_id, actor=actor)
    return {
        "intent": "kyc_overview_summary",
        "reply": (
            f"KYC Queue Overview: {ov['total_submissions']} total submissions — "
            f"{ov['pending_verification']} pending verification, {ov['under_review']} under review, "
            f"{ov['additional_info_required']} awaiting additional info, {ov['approved']} approved, "
            f"{ov['rejected']} rejected, {ov['expired_documents']} expired doc(s), "
            f"and {ov['requiring_manual_review']} flagged for manual review."
        ),
        "requires_human_review": True,
        "data": ov,
    }
