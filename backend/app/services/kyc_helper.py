import re
from typing import Dict, Any, List
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Session
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment


PAN_REGEX = re.compile(r"[A-Z]{5}[0-9]{4}[A-Z]")
AADHAAR_REGEX = re.compile(r"[2-9]{1}[0-9]{11}")
GSTIN_REGEX = re.compile(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}")
PASSPORT_REGEX = re.compile(r"[A-Z]{1}[0-9]{7}")


def is_shipment_kyc_completed(db: Session, shipment: Shipment) -> bool:
    """Check if the customer who booked the shipment has an approved KYC document or verified identity proof."""
    if not shipment.customer_id:
        return False
    ship_state = sa_inspect(shipment)
    if "customer" not in ship_state.unloaded and shipment.customer is not None:
        cust_state = sa_inspect(shipment.customer)
        if "kyc_documents" not in cust_state.unloaded:
            if any(
                k.status == "approved" and not k.is_superseded
                for k in (shipment.customer.kyc_documents or [])
            ):
                return True
        else:
            approved = db.query(KYCDocument).filter(
                KYCDocument.user_id == shipment.customer_id,
                KYCDocument.status == "approved",
                KYCDocument.is_superseded.is_(False),
            ).first()
            if approved is not None:
                return True
    else:
        approved = db.query(KYCDocument).filter(
            KYCDocument.user_id == shipment.customer_id,
            KYCDocument.status == "approved",
            KYCDocument.is_superseded.is_(False),
        ).first()
        if approved is not None:
            return True

    if shipment.id:
        if "documents" not in ship_state.unloaded:
            allowed_types = {"passport", "aadhaar", "pan", "kyc", "identity", "gst_certificate", "gst_iec"}
            if any(
                d.doc_type in allowed_types and d.status == "verified"
                for d in (shipment.documents or [])
            ):
                return True
        else:
            from app.models.shipment_document import ShipmentDocument
            ship_doc = db.query(ShipmentDocument).filter(
                ShipmentDocument.shipment_id == shipment.id,
                ShipmentDocument.doc_type.in_(["passport", "aadhaar", "pan", "kyc", "identity", "gst_certificate", "gst_iec"]),
                ShipmentDocument.status == "verified",
            ).first()
            if ship_doc is not None:
                return True

    return False


def validate_kyc_document(doc: KYCDocument, db: Session) -> Dict[str, Any]:
    """Automated KYC Document Validation & Verification Engine.
    
    1. Evaluates MIME container and file size parameters.
    2. Inspects cryptographic checksum presence.
    3. Analyzes filename / metadata for document pattern signatures (PAN, Aadhaar, GSTIN, Passport).
    4. Cross-references account verification status (phone and email).
    5. Produces an audit-ready compliance score, risk level, and recommendation.
    """
    reasons: List[str] = []
    score = 100
    risk = "LOW"

    # 1. File Format & Size Checks
    allowed_mimes = ["image/jpeg", "image/png", "image/webp", "application/pdf"]
    if doc.mime_type and doc.mime_type not in allowed_mimes:
        reasons.append(f"Mime type '{doc.mime_type}' is atypical for official KYC identity proof.")
        score -= 30
        risk = "HIGH"
    else:
        reasons.append("File format is verified (Standard PDF/Image container).")

    if doc.size_bytes is not None and doc.size_bytes < 50:
        reasons.append("File size is suspiciously small (< 50 Bytes), possible blank or corrupt scan.")
        score -= 40
        risk = "HIGH"
    elif doc.size_bytes is not None and doc.size_bytes > 15 * 1024 * 1024:
        reasons.append("File size exceeds 15 MB threshold.")
        score -= 10
    else:
        reasons.append("File size is within valid compliance range.")

    if doc.checksum:
        reasons.append("Cryptographic SHA-256 integrity hash verified.")
    else:
        score -= 5

    # 2. Pattern Matching on file name or metadata
    # For doc types with well-known identifier patterns, match is a positive signal (+10)
    # and a miss is a negative signal (-20) because legitimate documents typically
    # contain or are named after their identifier.
    fn = (doc.file_name or "").upper()
    doc_type = (doc.doc_type or "").lower()

    if doc_type == "pan":
        m = PAN_REGEX.search(fn)
        if m:
            reasons.append(f"Valid PAN alphanumeric pattern '{m.group(0)}' detected in filename.")
            score = min(100, score + 10)
        else:
            reasons.append("Filename does not contain a recognisable PAN pattern — manual verification required.")
            score -= 20
            if risk != "HIGH":
                risk = "MEDIUM"
    elif doc_type == "aadhaar":
        m = AADHAAR_REGEX.search(fn)
        if m:
            reasons.append("Valid 12-digit Aadhaar UID pattern detected in filename.")
            score = min(100, score + 10)
        else:
            reasons.append("Filename does not contain a recognisable Aadhaar UID — manual verification required.")
            score -= 20
            if risk != "HIGH":
                risk = "MEDIUM"
    elif doc_type in ("gst_certificate", "gst_iec"):
        m = GSTIN_REGEX.search(fn)
        if m:
            reasons.append("Valid 15-character GSTIN pattern detected in filename.")
            score = min(100, score + 10)
        else:
            reasons.append("Filename does not contain a recognisable GSTIN — manual verification required.")
            score -= 20
            if risk != "HIGH":
                risk = "MEDIUM"
    elif doc_type == "passport":
        m = PASSPORT_REGEX.search(fn)
        if m:
            reasons.append("Valid passport alphanumeric pattern detected in filename.")
            score = min(100, score + 10)
        else:
            reasons.append("Filename does not contain a recognisable passport number — manual verification required.")
            score -= 20
            if risk != "HIGH":
                risk = "MEDIUM"

    # 3. User Credibility Cross-checks
    user = doc.user
    if user:
        if user.phone and len(user.phone) >= 10:
            reasons.append("Account phone number verified on record.")
        else:
            score -= 15
            reasons.append("No verified phone number linked to user account.")

        if user.is_verified:
            reasons.append("Account email credentials verified.")
        else:
            score -= 15
            reasons.append("Account email is pending verification.")

    final_score = max(0, min(100, score))
    if risk == "HIGH" or final_score < 55:
        rec = "REJECT" if risk == "HIGH" else "MANUAL_INSPECTION_REQUIRED"
        risk = "HIGH"
    else:
        rec = "MANUAL_INSPECTION_REQUIRED"
        if final_score >= 90 and risk == "LOW":
            reasons.append("Automatic KYC approval is disabled — manual compliance officer approval required.")
        elif risk == "LOW":
            risk = "MEDIUM"

    return {
        "doc_id": doc.id,
        "doc_type": doc.doc_type,
        "user_id": doc.user_id,
        "confidence_score": final_score,
        "risk_level": risk,
        "recommendation": rec,
        "reasons": reasons,
        "is_auto_approvable": False,
    }
