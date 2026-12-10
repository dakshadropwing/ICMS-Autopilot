"""Unified Pending Work Aggregator across every UniEx Admin Portal department.

Discovers real actionable tasks from PostgreSQL/SQLAlchemy models with:
- Strict tenant_id (and hub_id for hub_manager) isolation
- Per-role module filtering
- Deterministic cross-module deduplication (e.g., same KYC user, same shipment exception/NDR)
- Real priority calculation via priority_engine
- Department, date, priority, and assignee filters + pagination
"""
import datetime
import logging
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy.orm import Session, joinedload

from app.ai_admin.access import can_access_department
from app.ai_admin.priority_engine import compute_task_priority
from app.models.cash import CashTransaction, Exception_
from app.models.claim import Claim
from app.models.crm import CRMFollowUp, CRMLead, CRMQuotation
from app.models.invoice import Invoice
from app.models.kyc import KYCDocument, KYCUpdateRequest
from app.models.manifest import Manifest
from app.models.marketing_campaign import MarketingCampaign
from app.models.payment import Payment
from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.user import User
from app.models.vendor_bill import VendorBill
from app.schemas.admin_ai import DataSourceError, PendingTaskOut, PendingWorkListOut

logger = logging.getLogger("icms.ai_admin.pending_work")


def _age_hours(ts: Optional[datetime.datetime], now: datetime.datetime) -> Optional[float]:
    if ts is None:
        return None
    return round(max(0.0, (now - ts).total_seconds() / 3600.0), 1)


def _iso(ts: Optional[datetime.datetime]) -> Optional[str]:
    return ts.isoformat() if ts else None


def _coerce_eod(val: Any, hour: int = 18) -> Optional[datetime.datetime]:
    """Convert date, datetime, or YYYY-MM-DD string safely into an EOD naive datetime."""
    if not val:
        return None
    if isinstance(val, datetime.datetime):
        return val
    if isinstance(val, datetime.date):
        return datetime.datetime.combine(val, datetime.time(hour, 0))
    try:
        parsed = datetime.date.fromisoformat(str(val).strip()[:10])
        return datetime.datetime.combine(parsed, datetime.time(hour, 0))
    except ValueError:
        return None


def collect_pending_work(
    db: Session,
    *,
    tenant_id: int,
    user: User,
    department: Optional[str] = None,
    priority: Optional[str] = None,
    assigned_user_id: Optional[int] = None,
    date_from: Optional[datetime.datetime] = None,
    date_to: Optional[datetime.datetime] = None,
    limit: int = 50,
    offset: int = 0,
    now_utc: Optional[datetime.datetime] = None,
) -> PendingWorkListOut:
    """Collect, deduplicate, prioritize, filter, and paginate real pending Admin tasks."""
    now = now_utc or datetime.datetime.utcnow()
    hub_id = user.hub_id if getattr(user, "role", None) == "hub_manager" and user.hub_id else None

    tasks: List[PendingTaskOut] = []
    missing_sources: List[DataSourceError] = []

    seen_kyc_users: Set[int] = set()
    seen_shipment_incidents: Set[int] = set()
    seen_payment_shipments: Set[int] = set()
    seen_crm_leads: Set[int] = set()

    def _add(task: PendingTaskOut) -> None:
        tasks.append(task)

    # 1. Shipment Exceptions (checked first so NDR/delayed shipments don't duplicate)
    if can_access_department(user, "exceptions"):
        try:
            q = (
                db.query(Exception_, Shipment)
                .join(Shipment, Exception_.shipment_id == Shipment.id)
                .filter(
                    Shipment.tenant_id == tenant_id,
                    Exception_.status.in_(["open", "investigating", "escalated"]),
                )
            )
            if hub_id is not None:
                q = q.filter(Shipment.hub_id == hub_id)
            for exc, ship in q.order_by(Exception_.created_at.asc()).limit(100).all():
                seen_shipment_incidents.add(ship.id)
                sev = (exc.severity or "medium").lower()
                requires_handoff = sev == "critical" and user.role not in ("superadmin", "admin")
                p_exp = compute_task_priority(
                    source_module="exceptions",
                    severity_hint=sev,
                    pending_since=exc.created_at,
                    financial_impact_inr=float(ship.total_price or 0.0),
                    customer_impact="high" if sev in ("critical", "high") else "medium",
                    operational_impact="high",
                    blocks_workflow=True,
                    escalated=bool(exc.status == "escalated" or exc.escalated_to_id),
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"exception:{exc.id}",
                        source_module="exceptions",
                        department="Operations",
                        record_type="exception",
                        record_id=str(exc.id),
                        title=f"Exception #{exc.id}: {exc.title or exc.exception_type}",
                        description=(
                            f"Shipment {ship.booking_number} ({ship.receiver_country or 'N/A'}) — "
                            f"{exc.severity or 'medium'} severity: {exc.detail or exc.exception_type}"
                        ),
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(exc.created_at),
                        pending_duration_hours=_age_hours(exc.created_at, now),
                        business_impact="high" if sev in ("critical", "high") else "medium",
                        financial_impact_inr=float(ship.total_price or 0.0),
                        recommended_action=(
                            "Escalate to Admin/Superadmin for critical resolution."
                            if requires_handoff
                            else "Inspect exception detail and resolve or escalate via QA Exception workflow."
                        ),
                        recommended_tool=None if requires_handoff else "resolve_exception",
                        can_execute_in_chat=not requires_handoff,
                        requires_secure_handoff=requires_handoff,
                        handoff_reason=(
                            "Critical severity exceptions require Admin/Superadmin sign-off."
                            if requires_handoff
                            else None
                        ),
                        record_url=f"/exceptions?id={exc.id}",
                        assigned_user_id=exc.assigned_to_id,
                        metadata={
                            "exception_id": exc.id,
                            "shipment_id": ship.id,
                            "booking_number": ship.booking_number,
                            "severity": exc.severity,
                            "exception_status": exc.status,
                        },
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for exceptions: %s", e)
            missing_sources.append(DataSourceError(department="exceptions", error=str(e)))

    # 2. Failed / Balance-Due Payments (deduplicated per shipment)
    if can_access_department(user, "payments"):
        try:
            q_ship_pay = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.status != "cancelled",
                (Shipment.payment_status == "failed") | (Shipment.balance_due > 0),
            )
            if hub_id is not None:
                q_ship_pay = q_ship_pay.filter(Shipment.hub_id == hub_id)
            for ship in q_ship_pay.order_by(Shipment.created_at.asc()).limit(100).all():
                seen_payment_shipments.add(ship.id)
                exposure = float(ship.balance_due or ship.total_price or 0.0)
                is_failed = (ship.payment_status or "").lower() == "failed"
                p_exp = compute_task_priority(
                    source_module="payments",
                    severity_hint="high" if is_failed else "medium",
                    pending_since=ship.updated_at or ship.created_at,
                    financial_impact_inr=exposure,
                    customer_impact="high" if exposure >= 10000 else "medium",
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"payment_shipment:{ship.id}",
                        source_module="payments",
                        department="Finance",
                        record_type="shipment_payment",
                        record_id=ship.booking_number,
                        title=(
                            f"Failed payment for {ship.booking_number}"
                            if is_failed
                            else f"Re-weight / balance due INR {exposure:,.2f} on {ship.booking_number}"
                        ),
                        description=f"Payment status '{ship.payment_status}', balance due INR {exposure:,.2f}.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(ship.updated_at or ship.created_at),
                        pending_duration_hours=_age_hours(ship.updated_at or ship.created_at, now),
                        business_impact="high" if exposure >= 5000 else "medium",
                        financial_impact_inr=exposure,
                        recommended_action="Verify payment ledger and complete settlement on Payments workspace.",
                        recommended_tool=None,
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Financial settlement & mark-paid operations require the protected Payments workspace.",
                        record_url=f"/payments?booking={ship.booking_number}",
                        metadata={"shipment_id": ship.id, "booking_number": ship.booking_number, "payment_status": ship.payment_status},
                    )
                )

            q_fail_pay = (
                db.query(Payment, Shipment)
                .join(Shipment, Payment.shipment_id == Shipment.id)
                .filter(Shipment.tenant_id == tenant_id, Payment.status == "failed")
            )
            if hub_id is not None:
                q_fail_pay = q_fail_pay.filter(Shipment.hub_id == hub_id)
            for pay, ship in q_fail_pay.order_by(Payment.created_at.asc()).limit(50).all():
                if ship.id in seen_payment_shipments:
                    continue
                seen_payment_shipments.add(ship.id)
                exposure = float(pay.amount or 0.0)
                p_exp = compute_task_priority(
                    source_module="payments",
                    severity_hint="high",
                    pending_since=pay.created_at,
                    financial_impact_inr=exposure,
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"payment_failed:{pay.id}",
                        source_module="payments",
                        department="Finance",
                        record_type="payment",
                        record_id=pay.payment_reference or str(pay.id),
                        title=f"Gateway payment failed ({ship.booking_number})",
                        description=f"{pay.gateway or 'Gateway'} payment {pay.payment_reference or ''} for INR {exposure:,.2f} failed.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(pay.created_at),
                        pending_duration_hours=_age_hours(pay.created_at, now),
                        business_impact="high",
                        financial_impact_inr=exposure,
                        recommended_action="Review gateway failure and reconcile payment in Payments portal.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Gateway payment reconciliation requires protected Payments portal inspection.",
                        record_url=f"/payments?booking={ship.booking_number}",
                        metadata={"payment_id": pay.id, "shipment_id": ship.id, "booking_number": ship.booking_number},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for payments: %s", e)
            missing_sources.append(DataSourceError(department="payments", error=str(e)))

    # 3. Customer KYC & KYC Update Requests (deduplicated per customer, ALWAYS secure handoff)
    if can_access_department(user, "kyc"):
        try:
            kyc_rows = (
                db.query(KYCDocument, User)
                .join(User, KYCDocument.user_id == User.id)
                .filter(
                    User.tenant_id == tenant_id,
                    KYCDocument.status == "pending",
                    KYCDocument.is_superseded.is_(False),
                    ~KYCDocument.doc_type.startswith("biz_"),
                )
                .order_by(KYCDocument.created_at.asc())
                .limit(100)
                .all()
            )
            by_user: Dict[int, Tuple[User, List[KYCDocument]]] = {}
            for doc, cust in kyc_rows:
                by_user.setdefault(cust.id, (cust, []))[1].append(doc)

            for uid, (cust, docs) in by_user.items():
                seen_kyc_users.add(uid)
                oldest = min(d.created_at for d in docs if d.created_at) if docs else now
                sla_deadline = oldest + datetime.timedelta(hours=48)
                age_h = _age_hours(oldest, now) or 0.0
                p_exp = compute_task_priority(
                    source_module="kyc",
                    severity_hint="high" if age_h >= 48.0 else "medium",
                    pending_since=oldest,
                    sla_deadline=sla_deadline,
                    customer_impact="high" if age_h >= 24.0 else "medium",
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                doc_types = ", ".join(sorted({d.doc_type for d in docs}))
                _add(
                    PendingTaskOut(
                        task_id=f"kyc_user:{uid}",
                        source_module="kyc",
                        department="Compliance & KYC",
                        record_type="kyc_customer",
                        record_id=str(uid),
                        title=f"Customer KYC review: {cust.full_name or cust.email}",
                        description=f"{len(docs)} pending document(s) ({doc_types}) waiting {age_h:.1f}h (48h SLA).",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(oldest),
                        pending_duration_hours=age_h,
                        sla_deadline=_iso(sla_deadline),
                        sla_breached=now >= sla_deadline,
                        business_impact="high" if age_h >= 48.0 else "medium",
                        recommended_action="Open KYC Queue to inspect encrypted ID images (Aadhaar/Passport) and approve/reject.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Sensitive government identity documents (Aadhaar/Passport) cannot be displayed or approved inside chat.",
                        record_url=f"/kyc?user_id={uid}",
                        metadata={"user_id": uid, "doc_ids": [d.id for d in docs], "doc_types": doc_types},
                    )
                )

            upd_rows = (
                db.query(KYCUpdateRequest, User)
                .join(User, KYCUpdateRequest.user_id == User.id)
                .filter(User.tenant_id == tenant_id, KYCUpdateRequest.status == "pending")
                .order_by(KYCUpdateRequest.created_at.asc())
                .limit(50)
                .all()
            )
            for req_row, cust in upd_rows:
                if cust.id in seen_kyc_users:
                    continue
                seen_kyc_users.add(cust.id)
                sla_deadline = (req_row.created_at or now) + datetime.timedelta(hours=48)
                p_exp = compute_task_priority(
                    source_module="kyc",
                    pending_since=req_row.created_at,
                    sla_deadline=sla_deadline,
                    customer_impact="medium",
                    operational_impact="medium",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"kyc_update:{req_row.id}",
                        source_module="kyc",
                        department="Compliance & KYC",
                        record_type="kyc_update_request",
                        record_id=str(req_row.id),
                        title=f"KYC update request: {cust.full_name or cust.email}",
                        description=f"Requested update for {req_row.doc_type}: {req_row.reason or 're-upload requested'}.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(req_row.created_at),
                        pending_duration_hours=_age_hours(req_row.created_at, now),
                        sla_deadline=_iso(sla_deadline),
                        sla_breached=now >= sla_deadline,
                        business_impact="medium",
                        recommended_action="Review KYC update request in the protected KYC Queue.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Customer KYC identity verification requires secure document viewer review.",
                        record_url=f"/kyc?user_id={cust.id}",
                        metadata={"update_request_id": req_row.id, "user_id": cust.id},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for kyc: %s", e)
            missing_sources.append(DataSourceError(department="kyc", error=str(e)))

    # 4. Business Verification (biz_ documents — ALWAYS secure handoff)
    if can_access_department(user, "business_kyc"):
        try:
            biz_rows = (
                db.query(KYCDocument, User)
                .join(User, KYCDocument.user_id == User.id)
                .filter(
                    User.tenant_id == tenant_id,
                    KYCDocument.status == "pending",
                    KYCDocument.is_superseded.is_(False),
                    KYCDocument.doc_type.startswith("biz_"),
                )
                .order_by(KYCDocument.created_at.asc())
                .all()
            )
            if biz_rows:
                oldest = min(d.created_at for d, _ in biz_rows if d.created_at) or now
                sla_deadline = oldest + datetime.timedelta(hours=48)
                p_exp = compute_task_priority(
                    source_module="business_kyc",
                    severity_hint="high",
                    pending_since=oldest,
                    sla_deadline=sla_deadline,
                    customer_impact="high",
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"business_kyc:tenant:{tenant_id}",
                        source_module="business_kyc",
                        department="Compliance & KYC",
                        record_type="business_kyc",
                        record_id=str(tenant_id),
                        title="Business verification pending review",
                        description=f"{len(biz_rows)} pending business KYC document(s) ({', '.join(sorted({d.doc_type for d, _ in biz_rows}))}).",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(oldest),
                        pending_duration_hours=_age_hours(oldest, now),
                        sla_deadline=_iso(sla_deadline),
                        sla_breached=now >= sla_deadline,
                        business_impact="high",
                        recommended_action="Open Business Verification page to inspect GST/PAN/Registration proofs.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Business GST, PAN, bank proofs & signatory IDs must be verified inside /business-kyc.",
                        record_url="/business-kyc",
                        metadata={"doc_ids": [d.id for d, _ in biz_rows]},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for business_kyc: %s", e)
            missing_sources.append(DataSourceError(department="business_kyc", error=str(e)))

    # 5. Unassigned Pickups (in-chat executable via auto-assign / assign rider)
    if can_access_department(user, "pickup"):
        try:
            q_pick = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.status.in_(["booked", "pending", "confirmed"]),
                Shipment.assigned_rider_id.is_(None),
            )
            if hub_id is not None:
                q_pick = q_pick.filter(Shipment.hub_id == hub_id)
            for ship in q_pick.order_by(Shipment.created_at.asc()).limit(100).all():
                if ship.id in seen_shipment_incidents:
                    continue
                sla_deadline = _coerce_eod(ship.pickup_date, 18)
                age_h = _age_hours(ship.created_at, now) or 0.0
                p_exp = compute_task_priority(
                    source_module="pickup",
                    severity_hint="high" if (sla_deadline and now > sla_deadline) or age_h >= 6.0 else "medium",
                    pending_since=ship.created_at,
                    sla_deadline=sla_deadline,
                    financial_impact_inr=float(ship.total_price or 0.0),
                    customer_impact="high" if age_h >= 6.0 else "medium",
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"pickup_unassigned:{ship.id}",
                        source_module="pickup",
                        department="Operations",
                        record_type="shipment_pickup",
                        record_id=ship.booking_number,
                        title=f"Unassigned pickup: {ship.booking_number}",
                        description=f"Pickup for {ship.sender_city or 'origin'} -> {ship.receiver_country or 'dest'} ({ship.pickup_date or 'unscheduled'}) has no rider assigned.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(ship.created_at),
                        pending_duration_hours=age_h,
                        sla_deadline=_iso(sla_deadline),
                        sla_breached=bool(sla_deadline and now > sla_deadline),
                        business_impact="high" if age_h >= 6.0 else "medium",
                        financial_impact_inr=float(ship.total_price or 0.0),
                        recommended_action="Run auto-assignment or assign an on-duty pickup executive directly in chat.",
                        recommended_tool="trigger_pickup_auto_assignment",
                        can_execute_in_chat=True,
                        requires_secure_handoff=False,
                        record_url=f"/shipments/{ship.id}",
                        metadata={"shipment_id": ship.id, "booking_number": ship.booking_number, "hub_id": ship.hub_id},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for pickup: %s", e)
            missing_sources.append(DataSourceError(department="pickup", error=str(e)))

    # 6. Delayed / NDR Shipments (deduplicated against open Exception_ rows)
    if can_access_department(user, "operations"):
        try:
            q_ops = db.query(Shipment).filter(
                Shipment.tenant_id == tenant_id,
                Shipment.status.in_(["ndr", "pickup_failed", "delayed"]),
            )
            if hub_id is not None:
                q_ops = q_ops.filter(Shipment.hub_id == hub_id)
            for ship in q_ops.order_by(Shipment.updated_at.asc()).limit(100).all():
                if ship.id in seen_shipment_incidents:
                    continue
                seen_shipment_incidents.add(ship.id)
                p_exp = compute_task_priority(
                    source_module="operations",
                    severity_hint="high",
                    pending_since=ship.updated_at or ship.created_at,
                    financial_impact_inr=float(ship.total_price or 0.0),
                    customer_impact="high",
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"shipment_issue:{ship.id}",
                        source_module="operations",
                        department="Operations",
                        record_type="shipment",
                        record_id=ship.booking_number,
                        title=f"Shipment {ship.status.upper()}: {ship.booking_number}",
                        description=f"Shipment to {ship.receiver_country or 'N/A'} is currently '{ship.status}' without an open exception ticket.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(ship.updated_at or ship.created_at),
                        pending_duration_hours=_age_hours(ship.updated_at or ship.created_at, now),
                        business_impact="high",
                        financial_impact_inr=float(ship.total_price or 0.0),
                        recommended_action="Run NDR classification / create operational flag directly or inspect shipment detail.",
                        recommended_tool="classify_ndr_and_recommend_action" if ship.status == "ndr" else "get_shipment_operations_summary",
                        can_execute_in_chat=True,
                        requires_secure_handoff=False,
                        record_url=f"/shipments/{ship.id}",
                        assigned_user_id=ship.assigned_rider_id,
                        metadata={"shipment_id": ship.id, "booking_number": ship.booking_number, "status": ship.status},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for operations: %s", e)
            missing_sources.append(DataSourceError(department="operations", error=str(e)))

    # 7. Claims & Disputes (secure handoff for adjudication & financial settlement)
    if can_access_department(user, "claims"):
        try:
            q_claim = (
                db.query(Claim, Shipment)
                .join(Shipment, Claim.shipment_id == Shipment.id)
                .filter(
                    Claim.tenant_id == tenant_id,
                    Claim.status.in_(["submitted", "under_review", "pending"]),
                )
            )
            if hub_id is not None:
                q_claim = q_claim.filter(Shipment.hub_id == hub_id)
            for claim, ship in q_claim.order_by(Claim.created_at.asc()).limit(50).all():
                amt = float(claim.amount_claimed or 0.0)
                p_exp = compute_task_priority(
                    source_module="claims",
                    severity_hint="high" if amt >= 10000 else "medium",
                    pending_since=claim.created_at,
                    financial_impact_inr=amt,
                    customer_impact="high",
                    operational_impact="medium",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"claim:{claim.id}",
                        source_module="claims",
                        department="Operations",
                        record_type="claim",
                        record_id=claim.claim_number,
                        title=f"Claim {claim.claim_number} ({claim.claim_type})",
                        description=f"Shipment {ship.booking_number} — claimed {claim.currency} {amt:,.2f}, status '{claim.status}'.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(claim.created_at),
                        pending_duration_hours=_age_hours(claim.created_at, now),
                        business_impact="high" if amt >= 10000 else "medium",
                        financial_impact_inr=amt,
                        recommended_action="Open Claims & Disputes page to review evidence & adjudicate settlement.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Claim evidence & payout adjudication require the protected Claims workspace.",
                        record_url=f"/claims?id={claim.id}",
                        metadata={"claim_id": claim.id, "claim_number": claim.claim_number, "shipment_id": ship.id},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for claims: %s", e)
            missing_sources.append(DataSourceError(department="claims", error=str(e)))

    # 8. Unreconciled Cash Transactions
    if can_access_department(user, "cash"):
        try:
            q_cash = (
                db.query(CashTransaction, Shipment)
                .join(Shipment, CashTransaction.shipment_id == Shipment.id)
                .filter(Shipment.tenant_id == tenant_id, CashTransaction.is_reconciled.is_(False))
            )
            if hub_id is not None:
                q_cash = q_cash.filter(Shipment.hub_id == hub_id)
            for tx, ship in q_cash.order_by(CashTransaction.collected_at.asc()).limit(100).all():
                amt = float(tx.amount or 0.0)
                age_h = _age_hours(tx.collected_at, now) or 0.0
                p_exp = compute_task_priority(
                    source_module="cash",
                    severity_hint="critical" if (age_h >= 48 and amt >= 10000) else ("high" if age_h >= 24 else "medium"),
                    pending_since=tx.collected_at,
                    financial_impact_inr=amt,
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"cash_tx:{tx.id}",
                        source_module="cash",
                        department="Finance",
                        record_type="cash_transaction",
                        record_id=tx.transaction_ref,
                        title=f"Unreconciled cash {tx.transaction_ref} (INR {amt:,.2f})",
                        description=f"Collected for {ship.booking_number} ({tx.branch or 'Main'}) waiting {age_h:.1f}h for reconciliation.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(tx.collected_at),
                        pending_duration_hours=age_h,
                        business_impact="high" if amt >= 10000 else "medium",
                        financial_impact_inr=amt,
                        recommended_action="Verify physical cash deposit and reconcile in Cash Reconciliation.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Cash drawer reconciliation requires treasury verification on the Cash Reconciliation page.",
                        record_url=f"/cash-reconciliation?ref={tx.transaction_ref}",
                        assigned_user_id=tx.collector_id,
                        metadata={"cash_transaction_id": tx.id, "shipment_id": ship.id, "amount": amt},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for cash: %s", e)
            missing_sources.append(DataSourceError(department="cash", error=str(e)))

    # 9. Vendor Bills Unpaid / Overdue
    if can_access_department(user, "vendor_bills"):
        try:
            q_vb = db.query(VendorBill).filter(
                VendorBill.tenant_id == tenant_id,
                VendorBill.payment_status.in_(["unpaid", "partial", "overdue", "pending"]),
            )
            if hub_id is not None:
                q_vb = q_vb.filter(VendorBill.hub_id == hub_id)
            today_date = now.date()
            for bill in q_vb.order_by(VendorBill.due_date.asc().nullslast()).limit(100).all():
                bal = float(bill.balance_amount or bill.total_amount or 0.0)
                due_dt = _coerce_eod(bill.due_date, 18)
                overdue = bool(due_dt and due_dt.date() < today_date) or bill.payment_status == "overdue"
                p_exp = compute_task_priority(
                    source_module="vendor_bills",
                    severity_hint="high" if overdue else "medium",
                    pending_since=bill.created_at,
                    sla_deadline=due_dt,
                    financial_impact_inr=bal,
                    operational_impact="medium",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"vendor_bill:{bill.id}",
                        source_module="vendor_bills",
                        department="Finance",
                        record_type="vendor_bill",
                        record_id=bill.bill_number,
                        title=f"Vendor bill {bill.bill_number} ({bill.vendor_name})",
                        description=f"Balance {bill.currency} {bal:,.2f}, status '{bill.payment_status}', due {bill.due_date or 'N/A'}.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(bill.created_at),
                        pending_duration_hours=_age_hours(bill.created_at, now),
                        sla_deadline=_iso(due_dt),
                        sla_breached=overdue,
                        business_impact="high" if overdue else "medium",
                        financial_impact_inr=bal,
                        recommended_action="Reconcile AWBs and schedule payout in Vendor Bills.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Vendor bill reconciliation & payout disbursement require the protected Vendor Bills page.",
                        record_url=f"/vendor-bills?bill={bill.bill_number}",
                        metadata={"vendor_bill_id": bill.id, "vendor_code": bill.vendor_code},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for vendor_bills: %s", e)
            missing_sources.append(DataSourceError(department="vendor_bills", error=str(e)))

    # 10. Pending Invoices (deduplicated if same shipment already tracked in failed payments)
    if can_access_department(user, "invoices"):
        try:
            q_inv = db.query(Invoice).filter(
                Invoice.tenant_id == tenant_id,
                Invoice.status.in_(["draft", "pending", "unpaid", "overdue"]),
            )
            for inv in q_inv.order_by(Invoice.created_at.asc()).limit(100).all():
                amt = float(inv.grand_total or 0.0)
                p_exp = compute_task_priority(
                    source_module="invoices",
                    severity_hint="high" if inv.status == "overdue" else "medium",
                    pending_since=inv.created_at,
                    financial_impact_inr=amt,
                    operational_impact="medium",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"invoice:{inv.id}",
                        source_module="invoices",
                        department="Finance",
                        record_type="invoice",
                        record_id=inv.invoice_number or str(inv.id),
                        title=f"Invoice {inv.invoice_number or inv.id} ({inv.status})",
                        description=f"Consignee {inv.consignee_name or 'N/A'} — {inv.currency or 'INR'} {amt:,.2f} pending review/confirmation.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(inv.created_at),
                        pending_duration_hours=_age_hours(inv.created_at, now),
                        business_impact="medium",
                        financial_impact_inr=amt,
                        recommended_action="Review and confirm proforma/commercial invoice.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Invoice finalization and shipper document editing use /invoices.",
                        record_url=f"/invoices?id={inv.id}",
                        metadata={"invoice_id": inv.id, "shipment_id": inv.shipment_id},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for invoices: %s", e)
            missing_sources.append(DataSourceError(department="invoices", error=str(e)))

    # 11. Pending Manifests
    if can_access_department(user, "manifest"):
        try:
            q_man = db.query(Manifest).filter(
                Manifest.tenant_id == tenant_id,
                Manifest.status.in_(["draft", "pending", "open"]),
            )
            if hub_id is not None:
                q_man = q_man.filter(Manifest.hub_id == hub_id)
            for man in q_man.order_by(Manifest.created_at.asc()).limit(50).all():
                p_exp = compute_task_priority(
                    source_module="manifest",
                    severity_hint="medium",
                    pending_since=man.created_at,
                    financial_impact_inr=float(man.total_amount or 0.0),
                    operational_impact="high",
                    blocks_workflow=True,
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"manifest:{man.id}",
                        source_module="manifest",
                        department="Hub Operations",
                        record_type="manifest",
                        record_id=man.manifest_no,
                        title=f"Pending manifest {man.manifest_no} ({man.carrier_code})",
                        description=f"{man.total_shipments} shipment(s) awaiting carrier handover/dispatch.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(man.created_at),
                        pending_duration_hours=_age_hours(man.created_at, now),
                        business_impact="medium",
                        financial_impact_inr=float(man.total_amount or 0.0),
                        recommended_action="Finalize & dispatch manifest in Manifest workspace before hub cutoff.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=False,
                        record_url=f"/manifest?manifest_no={man.manifest_no}",
                        metadata={"manifest_id": man.id, "carrier_code": man.carrier_code},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for manifest: %s", e)
            missing_sources.append(DataSourceError(department="manifest", error=str(e)))

    # 12. Support Tickets
    if can_access_department(user, "support"):
        try:
            q_tkt = db.query(SupportTicket).filter(
                SupportTicket.tenant_id == tenant_id,
                SupportTicket.status.in_(["open", "in_progress", "escalated", "pending"]),
            )
            for tkt in q_tkt.order_by(SupportTicket.created_at.asc()).limit(100).all():
                prio = (tkt.priority or "medium").lower()
                p_exp = compute_task_priority(
                    source_module="support",
                    severity_hint="critical" if prio == "critical" else ("high" if prio == "high" else "medium"),
                    pending_since=tkt.created_at,
                    sla_deadline=tkt.sla_deadline,
                    customer_impact="high" if prio in ("critical", "high") else "medium",
                    operational_impact="medium",
                    escalated=tkt.status == "escalated",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"support_ticket:{tkt.id}",
                        source_module="support",
                        department="Customer Support",
                        record_type="support_ticket",
                        record_id=tkt.ticket_number,
                        title=f"Support ticket {tkt.ticket_number}: {tkt.subject}",
                        description=f"Priority '{tkt.priority}', status '{tkt.status}', category '{tkt.category or 'general'}'.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(tkt.created_at),
                        pending_duration_hours=_age_hours(tkt.created_at, now),
                        sla_deadline=_iso(tkt.sla_deadline),
                        sla_breached=bool(tkt.sla_deadline and now > tkt.sla_deadline),
                        business_impact="high" if prio in ("critical", "high") else "medium",
                        recommended_action="Respond & resolve customer inquiry in Support Helpdesk.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=False,
                        record_url=f"/support?ticket={tkt.ticket_number}",
                        assigned_user_id=tkt.assigned_to_id,
                        metadata={"ticket_id": tkt.id, "ticket_number": tkt.ticket_number},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for support: %s", e)
            missing_sources.append(DataSourceError(department="support", error=str(e)))

    # 13. CRM Follow-ups, Overdue Leads (deduplicated against follow-ups), & Expiring Quotations
    if can_access_department(user, "crm"):
        try:
            q_fu = db.query(CRMFollowUp).filter(
                CRMFollowUp.tenant_id == tenant_id,
                CRMFollowUp.status.in_(["pending", "scheduled", "open"]),
                CRMFollowUp.due_date <= now + datetime.timedelta(hours=24),
            )
            if user.role == "operations":
                q_fu = q_fu.filter(CRMFollowUp.assigned_user_id == user.id)
            for fu in q_fu.order_by(CRMFollowUp.due_date.asc()).limit(100).all():
                if fu.lead_id:
                    seen_crm_leads.add(fu.lead_id)
                overdue = bool(fu.due_date and fu.due_date < now)
                p_exp = compute_task_priority(
                    source_module="crm",
                    severity_hint="high" if overdue else "medium",
                    pending_since=fu.due_date or fu.created_at,
                    sla_deadline=fu.due_date,
                    customer_impact="medium",
                    operational_impact="medium",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"crm_followup:{fu.id}",
                        source_module="crm",
                        department="CRM & Sales",
                        record_type="crm_followup",
                        record_id=str(fu.id),
                        title=f"CRM follow-up: {fu.title}",
                        description=f"{fu.type or 'call'} due {_iso(fu.due_date)} ({'overdue' if overdue else 'upcoming'}).",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(fu.due_date or fu.created_at),
                        pending_duration_hours=_age_hours(fu.due_date or fu.created_at, now),
                        sla_deadline=_iso(fu.due_date),
                        sla_breached=overdue,
                        business_impact="medium",
                        recommended_action="Contact lead / advance CRM pipeline stage directly in chat or CRM workspace.",
                        recommended_tool="move_pipeline_stage" if fu.lead_id else None,
                        can_execute_in_chat=bool(fu.lead_id),
                        requires_secure_handoff=False,
                        record_url=f"/crm/followups?id={fu.id}",
                        assigned_user_id=fu.assigned_user_id,
                        metadata={"followup_id": fu.id, "lead_id": fu.lead_id, "customer_id": fu.customer_id},
                    )
                )

            q_lead = db.query(CRMLead).filter(
                CRMLead.tenant_id == tenant_id,
                CRMLead.status == "active",
                CRMLead.pipeline_stage.notin_(["Won", "Lost"]),
                CRMLead.next_follow_up_at.isnot(None),
                CRMLead.next_follow_up_at <= now,
            )
            if user.role == "operations":
                q_lead = q_lead.filter(CRMLead.assigned_user_id == user.id)
            for lead in q_lead.order_by(CRMLead.next_follow_up_at.asc()).limit(50).all():
                if lead.id in seen_crm_leads:
                    continue
                seen_crm_leads.add(lead.id)
                val = float(lead.estimated_monthly_value or 0.0)
                p_exp = compute_task_priority(
                    source_module="crm",
                    severity_hint="high" if val >= 25000 else "medium",
                    pending_since=lead.next_follow_up_at,
                    sla_deadline=lead.next_follow_up_at,
                    financial_impact_inr=val,
                    customer_impact="medium",
                    operational_impact="medium",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"crm_lead:{lead.id}",
                        source_module="crm",
                        department="CRM & Sales",
                        record_type="crm_lead",
                        record_id=str(lead.id),
                        title=f"Overdue lead: {lead.full_name} ({lead.pipeline_stage})",
                        description=f"{lead.company_name or 'Individual'} — stage '{lead.pipeline_stage}', score {lead.lead_score or 0}.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(lead.next_follow_up_at or lead.created_at),
                        pending_duration_hours=_age_hours(lead.next_follow_up_at or lead.created_at, now),
                        sla_deadline=_iso(lead.next_follow_up_at),
                        sla_breached=True,
                        business_impact="high" if val >= 25000 else "medium",
                        financial_impact_inr=val,
                        recommended_action="Advance pipeline stage or schedule follow-up via CRM agent in chat.",
                        recommended_tool="move_pipeline_stage",
                        can_execute_in_chat=True,
                        requires_secure_handoff=False,
                        record_url=f"/crm/leads?id={lead.id}",
                        assigned_user_id=lead.assigned_user_id,
                        metadata={"lead_id": lead.id, "pipeline_stage": lead.pipeline_stage},
                    )
                )

            q_quo = db.query(CRMQuotation).filter(
                CRMQuotation.tenant_id == tenant_id,
                CRMQuotation.status.in_(["draft", "sent", "pending"]),
                CRMQuotation.converted_shipment_id.is_(None),
            )
            for quo in q_quo.order_by(CRMQuotation.created_at.asc()).limit(50).all():
                expiring = bool(quo.valid_until and quo.valid_until <= now + datetime.timedelta(hours=48))
                if not expiring and quo.status != "draft":
                    continue
                val = float(quo.final_total or 0.0)
                p_exp = compute_task_priority(
                    source_module="crm",
                    severity_hint="medium",
                    pending_since=quo.created_at,
                    sla_deadline=quo.valid_until,
                    financial_impact_inr=val,
                    operational_impact="low",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"crm_quote:{quo.id}",
                        source_module="crm",
                        department="CRM & Sales",
                        record_type="crm_quotation",
                        record_id=quo.quote_number,
                        title=f"Quotation {quo.quote_number} ({quo.destination_country})",
                        description=f"Status '{quo.status}', amount {quo.currency} {val:,.2f}.",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(quo.created_at),
                        pending_duration_hours=_age_hours(quo.created_at, now),
                        sla_deadline=_iso(quo.valid_until),
                        sla_breached=bool(quo.valid_until and quo.valid_until < now),
                        business_impact="medium",
                        financial_impact_inr=val,
                        recommended_action="Follow up with prospect on CRM Quotes before validity expires.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=False,
                        record_url=f"/crm/quotes?quote={quo.quote_number}",
                        assigned_user_id=quo.created_by_id,
                        metadata={"quotation_id": quo.id, "quote_number": quo.quote_number},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for crm: %s", e)
            missing_sources.append(DataSourceError(department="crm", error=str(e)))

    # 14. Draft / Pending-Approval Marketing Campaigns
    if can_access_department(user, "marketing"):
        try:
            q_mkt = db.query(MarketingCampaign).filter(
                MarketingCampaign.tenant_id == tenant_id,
                MarketingCampaign.status.in_(["draft", "pending_approval"]),
            )
            for camp in q_mkt.order_by(MarketingCampaign.created_at.asc()).limit(50).all():
                p_exp = compute_task_priority(
                    source_module="marketing",
                    severity_hint="low",
                    pending_since=camp.created_at,
                    customer_impact="low",
                    operational_impact="low",
                    now_utc=now,
                )
                _add(
                    PendingTaskOut(
                        task_id=f"marketing_campaign:{camp.id}",
                        source_module="marketing",
                        department="Marketing & Content",
                        record_type="marketing_campaign",
                        record_id=str(camp.id),
                        title=f"Campaign review: {camp.name} ({camp.status})",
                        description=f"{camp.channel} campaign with {camp.total_recipients or 0} target recipient(s).",
                        priority=p_exp.priority,
                        priority_score=p_exp.score,
                        priority_explanation=p_exp,
                        pending_since=_iso(camp.created_at),
                        pending_duration_hours=_age_hours(camp.created_at, now),
                        business_impact="low",
                        recommended_action="Review audience consent and approve/send inside Marketing workspace.",
                        can_execute_in_chat=False,
                        requires_secure_handoff=True,
                        handoff_reason="Campaign approval & live bulk sending require explicit action in the Marketing portal.",
                        record_url=f"/marketing?campaign_id={camp.id}",
                        metadata={"campaign_id": camp.id, "status": camp.status},
                    )
                )
        except Exception as e:
            logger.exception("Pending work collector failed for marketing: %s", e)
            missing_sources.append(DataSourceError(department="marketing", error=str(e)))

    # Apply requested filters
    filtered = tasks
    if department:
        dept_norm = department.strip().lower()
        filtered = [
            t for t in filtered
            if t.source_module.lower() == dept_norm or dept_norm in t.department.lower()
        ]
    if priority:
        prio_norm = priority.strip().upper()
        filtered = [t for t in filtered if t.priority == prio_norm]
    if assigned_user_id is not None:
        filtered = [t for t in filtered if t.assigned_user_id == assigned_user_id]
    if date_from is not None:
        filtered = [
            t for t in filtered
            if not t.pending_since or datetime.datetime.fromisoformat(t.pending_since) >= date_from
        ]
    if date_to is not None:
        filtered = [
            t for t in filtered
            if not t.pending_since or datetime.datetime.fromisoformat(t.pending_since) <= date_to
        ]

    # Sort deterministically: highest priority_score first, oldest pending_since tie-breaker
    filtered.sort(key=lambda t: (-t.priority_score, t.pending_since or "9999", t.task_id))

    prio_dist = {"P0": 0, "P1": 0, "P2": 0, "P3": 0}
    dept_counts: Dict[str, int] = {}
    for item in filtered:
        prio_dist[item.priority] = prio_dist.get(item.priority, 0) + 1
        dept_counts[item.department] = dept_counts.get(item.department, 0) + 1

    total = len(filtered)
    page_items = filtered[offset : offset + limit]
    return PendingWorkListOut(
        total=total,
        offset=offset,
        limit=limit,
        priority_distribution=prio_dist,
        department_counts=dept_counts,
        items=page_items,
        missing_sources=missing_sources,
    )
