"""Carrier Addition, Profile, Automated Onboarding Pipeline & Vendor/Carrier Automation Service."""
from __future__ import annotations

import datetime
import json
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy import desc, func, or_
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog
from app.models.carrier_onboarding import Carrier, CarrierAutomationAlert
from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab, PartnerZone
from app.models.user import User
from app.models.vendor_bill import VendorBill, VendorBillPayment
from app.services import audit_service, notification_service


SENSITIVE_BANK_ROLES = ("superadmin", "admin", "finance")
ONBOARDING_STEPS = [
    "registered",
    "info_validated",
    "duplicate_checked",
    "docs_collected",
    "docs_reviewed",
    "approved",
    "active",
]


def _mask_secret(val: Optional[str], keep_tail: int = 4) -> Optional[str]:
    if not val:
        return None
    clean = str(val).strip()
    if len(clean) <= keep_tail:
        return "*" * len(clean)
    return ("*" * max(4, len(clean) - keep_tail)) + clean[-keep_tail:]


def _parse_json_list(raw: Optional[str]) -> List[Any]:
    if not raw:
        return []
    try:
        v = json.loads(raw)
        return v if isinstance(v, list) else []
    except Exception:
        return [s.strip() for s in str(raw).split(",") if s.strip()]


def _parse_checklist(raw: Optional[str]) -> Dict[str, bool]:
    default = {s: False for s in ONBOARDING_STEPS}
    default["registered"] = True
    if not raw:
        return default
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            default.update({k: bool(v) for k, v in data.items()})
    except Exception:
        pass
    return default


def serialize_carrier(c: Carrier, *, include_sensitive: bool) -> Dict[str, Any]:
    docs = _parse_json_list(c.documents_json)
    checklist = _parse_checklist(c.checklist_json)
    regions = _parse_json_list(c.operating_regions)
    services = _parse_json_list(c.services_provided)
    modes = _parse_json_list(c.transport_modes)
    pending_reqs = [step for step in ONBOARDING_STEPS if not checklist.get(step, False)]

    return {
        "id": c.id,
        "tenant_id": c.tenant_id,
        "partner_id": c.partner_id,
        "code": c.code,
        "name": c.name,
        "carrier_type": c.carrier_type,
        "contact_person": c.contact_person,
        "phone": c.phone,
        "email": c.email,
        "registered_address": c.registered_address,
        "operating_regions": regions,
        "services_provided": services,
        "transport_modes": modes,
        "tax_id": c.tax_id if include_sensitive else _mask_secret(c.tax_id, 4),
        "registration_number": c.registration_number if include_sensitive else _mask_secret(c.registration_number, 4),
        "bank_account_name": c.bank_account_name if include_sensitive else _mask_secret(c.bank_account_name, 3),
        "bank_account_number": c.bank_account_number if include_sensitive else _mask_secret(c.bank_account_number, 4),
        "bank_ifsc_swift": c.bank_ifsc_swift if include_sensitive else _mask_secret(c.bank_ifsc_swift, 3),
        "bank_name": c.bank_name,
        "sensitive_masked": not include_sensitive,
        "contract_ref": c.contract_ref,
        "contract_start_date": c.contract_start_date.isoformat() if c.contract_start_date else None,
        "contract_end_date": c.contract_end_date.isoformat() if c.contract_end_date else None,
        "default_payment_terms": c.default_payment_terms,
        "documents": docs,
        "checklist": checklist,
        "pending_requirements": pending_reqs,
        "onboarding_status": c.onboarding_status,
        "status": c.status,
        "is_active": c.is_active,
        "rejection_reason": c.rejection_reason,
        "notes": c.notes,
        "approved_at": c.approved_at.isoformat() if c.approved_at else None,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "updated_at": c.updated_at.isoformat() if c.updated_at else None,
    }


def _find_duplicate_carrier(
    db: Session,
    *,
    tenant_id: int,
    code: str,
    name: str,
    email: str,
    tax_id: Optional[str],
    exclude_id: Optional[int] = None,
) -> Optional[str]:
    q = db.query(Carrier).filter(Carrier.tenant_id == tenant_id)
    if exclude_id:
        q = q.filter(Carrier.id != exclude_id)
    rows = q.all()
    code_u = code.strip().upper()
    name_l = name.strip().lower()
    email_l = email.strip().lower()
    tax_u = (tax_id or "").strip().upper()
    for r in rows:
        if (r.code or "").strip().upper() == code_u:
            return f"Duplicate carrier code '{code_u}' already exists (#{r.id}: {r.name})."
        if (r.name or "").strip().lower() == name_l:
            return f"Duplicate carrier name '{r.name}' already registered."
        if (r.email or "").strip().lower() == email_l:
            return f"Duplicate carrier email '{r.email}' already registered."
        if tax_u and (r.tax_id or "").strip().upper() == tax_u:
            return f"Duplicate carrier Tax/GST ID '{tax_u}' already registered."
    return None


def list_carriers(
    db: Session,
    *,
    tenant_id: int,
    search: Optional[str] = None,
    status_filter: Optional[str] = None,
    onboarding_filter: Optional[str] = None,
    include_sensitive: bool = False,
) -> List[Dict[str, Any]]:
    q = db.query(Carrier).filter(Carrier.tenant_id == tenant_id)
    if status_filter and status_filter != "all":
        q = q.filter(Carrier.status == status_filter)
    if onboarding_filter and onboarding_filter != "all":
        q = q.filter(Carrier.onboarding_status == onboarding_filter)
    rows = q.order_by(desc(Carrier.created_at)).all()
    s_clean = (search or "").strip().lower()
    result = []
    for c in rows:
        if s_clean:
            hay = f"{c.code} {c.name} {c.carrier_type} {c.email} {c.contact_person} {c.operating_regions or ''}".lower()
            if s_clean not in hay:
                continue
        result.append(serialize_carrier(c, include_sensitive=include_sensitive))
    return result


def create_carrier(
    db: Session,
    *,
    tenant_id: int,
    actor: User,
    code: str,
    name: str,
    carrier_type: str,
    contact_person: str,
    phone: str,
    email: str,
    registered_address: str,
    operating_regions: List[str] | str = (),
    services_provided: List[str] | str = (),
    transport_modes: List[str] | str = (),
    tax_id: Optional[str] = None,
    registration_number: Optional[str] = None,
    bank_account_name: Optional[str] = None,
    bank_account_number: Optional[str] = None,
    bank_ifsc_swift: Optional[str] = None,
    bank_name: Optional[str] = None,
    contract_ref: Optional[str] = None,
    contract_start_date: Optional[datetime.date] = None,
    contract_end_date: Optional[datetime.date] = None,
    default_payment_terms: str = "Net 15 Days",
    documents: Optional[List[Dict[str, Any]]] = None,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    if actor.role not in SENSITIVE_BANK_ROLES and any([bank_account_number, bank_ifsc_swift, bank_account_name]):
        raise HTTPException(
            status_code=403,
            detail="Only finance, admin, or superadmin roles may enter confidential carrier banking details.",
        )

    code_u = code.strip().upper().replace(" ", "_")
    dup_msg = _find_duplicate_carrier(db, tenant_id=tenant_id, code=code_u, name=name, email=email, tax_id=tax_id)
    if dup_msg:
        raise HTTPException(status_code=409, detail=dup_msg)

    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == code_u).first()
    checklist = {s: False for s in ONBOARDING_STEPS}
    checklist["registered"] = True

    c = Carrier(
        tenant_id=tenant_id,
        partner_id=partner.id if partner else None,
        code=code_u,
        name=name.strip(),
        carrier_type=carrier_type.strip() or "international_express",
        contact_person=contact_person.strip(),
        phone=phone.strip(),
        email=email.strip().lower(),
        registered_address=registered_address.strip(),
        operating_regions=json.dumps(list(operating_regions) if not isinstance(operating_regions, str) else [x.strip() for x in operating_regions.split(",") if x.strip()]),
        services_provided=json.dumps(list(services_provided) if not isinstance(services_provided, str) else [x.strip() for x in services_provided.split(",") if x.strip()]),
        transport_modes=json.dumps(list(transport_modes) if not isinstance(transport_modes, str) else [x.strip() for x in transport_modes.split(",") if x.strip()]),
        tax_id=tax_id.strip().upper() if tax_id else None,
        registration_number=registration_number.strip() if registration_number else None,
        bank_account_name=bank_account_name.strip() if bank_account_name else None,
        bank_account_number=bank_account_number.strip() if bank_account_number else None,
        bank_ifsc_swift=bank_ifsc_swift.strip().upper() if bank_ifsc_swift else None,
        bank_name=bank_name.strip() if bank_name else None,
        contract_ref=contract_ref,
        contract_start_date=contract_start_date,
        contract_end_date=contract_end_date,
        default_payment_terms=default_payment_terms or "Net 15 Days",
        documents_json=json.dumps(documents or []),
        checklist_json=json.dumps(checklist),
        onboarding_status="registered",
        status="pending",
        is_active=False,
        notes=notes,
        created_by_user_id=actor.id,
    )
    db.add(c)
    db.flush()
    audit_service.record(
        db,
        action="carrier.registered",
        actor=actor,
        entity_type="Carrier",
        entity_id=c.id,
        new_value={"code": c.code, "name": c.name, "onboarding_status": c.onboarding_status},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(c)
    return serialize_carrier(c, include_sensitive=actor.role in SENSITIVE_BANK_ROLES)


def _get_carrier(db: Session, *, tenant_id: int, carrier_id: int) -> Carrier:
    c = db.query(Carrier).filter(Carrier.id == carrier_id, Carrier.tenant_id == tenant_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Carrier not found in this tenant.")
    return c


def update_carrier(
    db: Session,
    *,
    tenant_id: int,
    carrier_id: int,
    actor: User,
    updates: Dict[str, Any],
) -> Dict[str, Any]:
    c = _get_carrier(db, tenant_id=tenant_id, carrier_id=carrier_id)
    sensitive_keys = {"bank_account_name", "bank_account_number", "bank_ifsc_swift", "bank_name", "tax_id", "registration_number"}
    if actor.role not in SENSITIVE_BANK_ROLES and any(k in updates and updates[k] is not None for k in sensitive_keys):
        raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin roles can modify carrier tax or bank details.")

    dup_msg = _find_duplicate_carrier(
        db,
        tenant_id=tenant_id,
        code=updates.get("code") or c.code,
        name=updates.get("name") or c.name,
        email=updates.get("email") or c.email,
        tax_id=updates.get("tax_id") if "tax_id" in updates else c.tax_id,
        exclude_id=c.id,
    )
    if dup_msg:
        raise HTTPException(status_code=409, detail=dup_msg)

    for field in (
        "name", "carrier_type", "contact_person", "phone", "email", "registered_address",
        "tax_id", "registration_number", "bank_account_name", "bank_account_number",
        "bank_ifsc_swift", "bank_name", "contract_ref", "contract_start_date",
        "contract_end_date", "default_payment_terms", "notes",
    ):
        if field in updates and updates[field] is not None:
            setattr(c, field, updates[field])

    for list_field in ("operating_regions", "services_provided", "transport_modes"):
        if list_field in updates and updates[list_field] is not None:
            v = updates[list_field]
            setattr(c, list_field, json.dumps(v if isinstance(v, list) else [x.strip() for x in str(v).split(",") if x.strip()]))

    audit_service.record(
        db,
        action="carrier.updated",
        actor=actor,
        entity_type="Carrier",
        entity_id=c.id,
        new_value={"updated_fields": sorted(updates.keys())},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(c)
    return serialize_carrier(c, include_sensitive=actor.role in SENSITIVE_BANK_ROLES)


def add_carrier_document(
    db: Session,
    *,
    tenant_id: int,
    carrier_id: int,
    actor: User,
    doc_type: str,
    file_name: str,
    file_url: str,
    expiry_date: Optional[str] = None,
) -> Dict[str, Any]:
    c = _get_carrier(db, tenant_id=tenant_id, carrier_id=carrier_id)
    docs = _parse_json_list(c.documents_json)
    docs.append({
        "doc_type": doc_type,
        "file_name": file_name,
        "file_url": file_url,
        "expiry_date": expiry_date,
        "verified": False,
        "uploaded_at": datetime.datetime.utcnow().isoformat(),
    })
    c.documents_json = json.dumps(docs)
    checklist = _parse_checklist(c.checklist_json)
    checklist["docs_collected"] = True
    c.checklist_json = json.dumps(checklist)
    if c.onboarding_status in ("registered", "info_validated", "duplicate_checked"):
        c.onboarding_status = "docs_collected"

    audit_service.record(
        db,
        action="carrier.document_added",
        actor=actor,
        entity_type="Carrier",
        entity_id=c.id,
        new_value={"doc_type": doc_type, "file_name": file_name, "expiry_date": expiry_date},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(c)
    return serialize_carrier(c, include_sensitive=actor.role in SENSITIVE_BANK_ROLES)


def advance_carrier_onboarding(
    db: Session,
    *,
    tenant_id: int,
    carrier_id: int,
    actor: User,
    step: str,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    c = _get_carrier(db, tenant_id=tenant_id, carrier_id=carrier_id)
    checklist = _parse_checklist(c.checklist_json)
    docs = _parse_json_list(c.documents_json)
    today = datetime.date.today()

    if step == "info_validated":
        missing = [
            lbl for val, lbl in [
                (c.name, "carrier name"),
                (c.contact_person, "contact person"),
                (c.phone, "phone"),
                (c.email, "email"),
                (c.registered_address, "registered address"),
                (c.tax_id, "tax/GST ID"),
                (_parse_json_list(c.services_provided), "services provided"),
            ] if not val
        ]
        if missing:
            raise HTTPException(status_code=400, detail="Carrier validation failed — missing: " + ", ".join(missing))
        checklist["info_validated"] = True
        c.onboarding_status = "info_validated"

    elif step == "duplicate_checked":
        dup_msg = _find_duplicate_carrier(
            db, tenant_id=tenant_id, code=c.code, name=c.name, email=c.email, tax_id=c.tax_id, exclude_id=c.id
        )
        if dup_msg:
            raise HTTPException(status_code=409, detail=dup_msg)
        checklist["duplicate_checked"] = True
        c.onboarding_status = "duplicate_checked"

    elif step == "docs_collected":
        if not docs:
            raise HTTPException(status_code=400, detail="At least one compliance or contract document must be uploaded first.")
        checklist["docs_collected"] = True
        c.onboarding_status = "docs_collected"

    elif step == "docs_reviewed":
        if not docs:
            raise HTTPException(status_code=400, detail="Cannot review documents: zero documents uploaded.")
        expired = [d["doc_type"] for d in docs if d.get("expiry_date") and d["expiry_date"][:10] < today.isoformat()]
        if expired:
            raise HTTPException(status_code=400, detail=f"Cannot approve expired document(s): {', '.join(expired)}.")
        for d in docs:
            d["verified"] = True
        c.documents_json = json.dumps(docs)
        checklist["docs_collected"] = True
        checklist["docs_reviewed"] = True
        c.onboarding_status = "docs_reviewed"

    elif step == "approved":
        if actor.role not in SENSITIVE_BANK_ROLES:
            raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin can approve carrier onboarding.")
        if not (checklist.get("info_validated") and checklist.get("duplicate_checked") and checklist.get("docs_reviewed")):
            raise HTTPException(
                status_code=400,
                detail="Cannot approve carrier: required info validation, duplicate check, and document review must complete first.",
            )
        checklist["approved"] = True
        c.onboarding_status = "approved"
        c.approved_by_user_id = actor.id
        c.approved_at = datetime.datetime.utcnow()

    elif step == "active":
        if actor.role not in SENSITIVE_BANK_ROLES:
            raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin can activate a carrier.")
        if not checklist.get("approved"):
            raise HTTPException(
                status_code=400,
                detail="Carrier cannot be activated until all checks and approval have completed.",
            )
        checklist["active"] = True
        c.onboarding_status = "active"
        c.status = "active"
        c.is_active = True

        # Integrate with existing DeliveryPartner rate card master if missing
        dp = db.query(DeliveryPartner).filter(DeliveryPartner.code == c.code).first()
        if not dp:
            dp = DeliveryPartner(code=c.code, name=c.name, is_active=True, pricing_mode="RATE_CARD")
            db.add(dp)
            db.flush()
        c.partner_id = dp.id

    elif step == "rejected":
        if actor.role not in SENSITIVE_BANK_ROLES:
            raise HTTPException(status_code=403, detail="Only finance, admin, or superadmin can reject carrier onboarding.")
        if not (reason or "").strip():
            raise HTTPException(status_code=400, detail="Rejection reason is required.")
        c.onboarding_status = "rejected"
        c.status = "rejected"
        c.is_active = False
        c.rejection_reason = reason.strip()

    else:
        raise HTTPException(status_code=400, detail=f"Unsupported onboarding step '{step}'.")

    c.checklist_json = json.dumps(checklist)
    audit_service.record(
        db,
        action=f"carrier.onboarding_{step}",
        actor=actor,
        entity_type="Carrier",
        entity_id=c.id,
        new_value={"onboarding_status": c.onboarding_status, "status": c.status, "is_active": c.is_active, "reason": reason},
        tenant_id=tenant_id,
    )
    db.commit()
    db.refresh(c)

    if step in ("approved", "active", "rejected"):
        try:
            notification_service.send_whatsapp(
                c.phone,
                f"Carrier {c.name} ({c.code}) onboarding updated to {c.onboarding_status.upper()}.",
            )
        except Exception:
            pass

    return serialize_carrier(c, include_sensitive=actor.role in SENSITIVE_BANK_ROLES)


def get_carrier_profile(
    db: Session,
    *,
    tenant_id: int,
    carrier_id: int,
    include_sensitive: bool,
) -> Dict[str, Any]:
    c = _get_carrier(db, tenant_id=tenant_id, carrier_id=carrier_id)
    bills = (
        db.query(VendorBill)
        .filter(
            VendorBill.tenant_id == tenant_id,
            or_(VendorBill.carrier_id == c.id, VendorBill.vendor_code == c.code),
        )
        .order_by(desc(VendorBill.bill_date))
        .all()
    )
    bill_ids = [b.id for b in bills]
    payments = (
        db.query(VendorBillPayment)
        .filter(VendorBillPayment.vendor_bill_id.in_(bill_ids))
        .order_by(desc(VendorBillPayment.payment_date))
        .all()
    ) if bill_ids else []

    zone_cnt = db.query(func.count(PartnerZone.id)).filter(PartnerZone.partner_code == c.code).scalar() or 0
    slab_cnt = db.query(func.count(PartnerRateSlab.id)).filter(PartnerRateSlab.partner_code == c.code).scalar() or 0
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.tenant_id == tenant_id, AuditLog.entity_type == "Carrier", AuditLog.entity_id == str(c.id))
        .order_by(desc(AuditLog.created_at))
        .limit(20)
        .all()
    )

    return {
        "carrier": serialize_carrier(c, include_sensitive=include_sensitive),
        "rate_sheet": {"partner_code": c.code, "zone_count": int(zone_cnt), "slab_count": int(slab_cnt)},
        "financial_summary": {
            "total_bills": len(bills),
            "total_billed_inr": round(sum(float(b.total_amount or 0) for b in bills), 2),
            "total_paid_inr": round(sum(float(b.paid_amount or 0) for b in bills), 2),
            "total_outstanding_inr": round(sum(float(b.balance_amount or 0) for b in bills), 2),
        },
        "vendor_bills": [
            {
                "id": b.id,
                "bill_number": b.bill_number,
                "bill_date": b.bill_date.isoformat() if b.bill_date else None,
                "due_date": b.due_date.isoformat() if b.due_date else None,
                "total_amount": b.total_amount,
                "paid_amount": b.paid_amount,
                "balance_amount": b.balance_amount,
                "payment_status": b.payment_status,
                "workflow_status": b.workflow_status,
            }
            for b in bills
        ],
        "payment_history": [
            {
                "id": p.id,
                "vendor_bill_id": p.vendor_bill_id,
                "amount_paid": p.amount_paid,
                "payment_method": p.payment_method,
                "transaction_reference": p.transaction_reference,
                "payment_date": p.payment_date.isoformat() if p.payment_date else None,
            }
            for p in payments
        ],
        "audit_logs": [
            {
                "timestamp": a.created_at.isoformat() if a.created_at else None,
                "action": a.action,
                "actor": a.actor_email or "System",
                "details": a.new_value or a.reason,
            }
            for a in logs
        ],
    }


def run_vendor_carrier_automation(db: Session, *, tenant_id: int, actor: Optional[User] = None) -> Dict[str, Any]:
    """Scan bills & carriers and emit actionable reminders without duplicate spam."""
    today = datetime.date.today()
    due_soon_limit = today + datetime.timedelta(days=3)
    expiry_limit = today + datetime.timedelta(days=30)
    generated: List[Dict[str, Any]] = []

    def _upsert_alert(alert_type: str, severity: str, entity_type: str, entity_id: int, title: str, message: str):
        existing = (
            db.query(CarrierAutomationAlert)
            .filter(
                CarrierAutomationAlert.tenant_id == tenant_id,
                CarrierAutomationAlert.alert_type == alert_type,
                CarrierAutomationAlert.entity_type == entity_type,
                CarrierAutomationAlert.entity_id == entity_id,
                CarrierAutomationAlert.is_resolved.is_(False),
            )
            .first()
        )
        if not existing:
            al = CarrierAutomationAlert(
                tenant_id=tenant_id,
                alert_type=alert_type,
                severity=severity,
                entity_type=entity_type,
                entity_id=entity_id,
                title=title,
                message=message,
                notified_at=datetime.datetime.utcnow(),
            )
            db.add(al)
        else:
            existing.title = title
            existing.message = message
        generated.append({"alert_type": alert_type, "severity": severity, "entity_type": entity_type, "entity_id": entity_id, "title": title, "message": message})

    bills = db.query(VendorBill).filter(VendorBill.tenant_id == tenant_id).all()
    seen_pairs: Dict[tuple, int] = {}
    for b in bills:
        bal = float(b.balance_amount or 0.0)
        if bal > 0.01 and b.due_date:
            if b.due_date < today:
                _upsert_alert("overdue_bill", "high", "VendorBill", b.id, f"Overdue Bill {b.bill_number}", f"{b.vendor_name} INR {bal:,.2f} overdue since {b.due_date}.")
            elif b.due_date <= due_soon_limit:
                _upsert_alert("upcoming_payment", "medium", "VendorBill", b.id, f"Upcoming Payment {b.bill_number}", f"{b.vendor_name} INR {bal:,.2f} due on {b.due_date}.")
        if not b.attachment_url and not _parse_json_list(b.supporting_docs_json):
            _upsert_alert("missing_document", "low", "VendorBill", b.id, f"Missing Supporting Doc ({b.bill_number})", f"Attach vendor PDF/invoice slip for {b.vendor_name}.")
        if b.workflow_status in ("pending_review", "pending_approval"):
            _upsert_alert("pending_approval", "medium", "VendorBill", b.id, f"Pending Approval: {b.bill_number}", f"Bill INR {b.total_amount:,.2f} awaiting {b.workflow_status.replace('_', ' ')}.")
        pair = (b.vendor_code.upper(), b.bill_number.strip().upper())
        if pair in seen_pairs:
            _upsert_alert("duplicate_bill", "high", "VendorBill", b.id, f"Duplicate Vendor Bill {b.bill_number}", f"Matches VendorBill #{seen_pairs[pair]} for {b.vendor_code}.")
        else:
            seen_pairs[pair] = b.id

    carriers = db.query(Carrier).filter(Carrier.tenant_id == tenant_id).all()
    for c in carriers:
        if c.onboarding_status not in ("active", "rejected"):
            _upsert_alert("carrier_onboarding", "medium", "Carrier", c.id, f"Onboarding Incomplete: {c.name}", f"Current stage: {c.onboarding_status}. Complete checks before activation.")
        if c.contract_end_date and c.contract_end_date <= expiry_limit:
            _upsert_alert("document_expiry", "high" if c.contract_end_date < today else "medium", "Carrier", c.id, f"Contract Expiry: {c.name}", f"Contract {c.contract_ref or ''} expires on {c.contract_end_date}.")
        for d in _parse_json_list(c.documents_json):
            exp = d.get("expiry_date")
            if exp and exp[:10] <= expiry_limit.isoformat():
                _upsert_alert("document_expiry", "high" if exp[:10] < today.isoformat() else "medium", "Carrier", c.id, f"Document Expiring: {c.name} ({d.get('doc_type')})", f"Expires {exp[:10]} — renewal required.")

    if actor:
        audit_service.record(
            db,
            action="vendor_carrier.automation_run",
            actor=actor,
            entity_type="Tenant",
            entity_id=tenant_id,
            new_value={"alert_count": len(generated)},
            tenant_id=tenant_id,
        )
    db.commit()
    return {"alerts_count": len(generated), "alerts": generated}
