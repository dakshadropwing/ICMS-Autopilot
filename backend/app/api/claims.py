import datetime
import random
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc, func

from app.core.deps import get_db, get_current_user, require_role, get_tenant_id
from app.models.claim import Claim
from app.models.shipment import Shipment
from app.models.user import User
from app.models.notification import Notification
from app.services import wallet_service
from app.schemas.claim import ClaimCreate, ClaimAdjudicate, ClaimOut, ClaimListSummaryOut

logger = logging.getLogger("icms.claims")

router = APIRouter(prefix="/claims", tags=["claims"])
admin_claims_router = APIRouter(prefix="/admin/claims", tags=["admin-claims"])

ADMIN_OR_FINANCE_ROLES = ("superadmin", "admin", "finance", "operations", "hub_manager")


def _generate_claim_number(db: Session) -> str:
    today_str = datetime.datetime.utcnow().strftime("%Y%m%d")
    for _ in range(10):
        rand_suffix = f"{random.randint(1000, 9999)}"
        num = f"CLM-{today_str}-{rand_suffix}"
        if not db.query(Claim).filter(Claim.claim_number == num).first():
            return num
    return f"CLM-{today_str}-{int(datetime.datetime.utcnow().timestamp())}"


def _format_claim_out(claim: Claim) -> ClaimOut:
    booking_no = claim.shipment.booking_number if claim.shipment else None
    cust_name = claim.customer.full_name if claim.customer else None
    cust_email = claim.customer.email if claim.customer else None
    cust_phone = claim.customer.phone if claim.customer else None
    adj_name = claim.adjudicator.full_name if claim.adjudicator else None

    return ClaimOut(
        id=claim.id,
        tenant_id=claim.tenant_id,
        claim_number=claim.claim_number,
        shipment_id=claim.shipment_id,
        customer_id=claim.customer_id,
        claim_type=claim.claim_type,
        status=claim.status,
        amount_claimed=claim.amount_claimed,
        amount_approved=claim.amount_approved,
        currency=claim.currency or "INR",
        description=claim.description,
        evidence_urls=claim.evidence_urls or [],
        insurer_reference=claim.insurer_reference,
        resolution_notes=claim.resolution_notes,
        settlement_type=claim.settlement_type,
        refund_wallet_tx_id=claim.refund_wallet_tx_id,
        adjudicated_by_id=claim.adjudicated_by_id,
        adjudicated_at=claim.adjudicated_at,
        created_at=claim.created_at,
        updated_at=claim.updated_at,
        booking_number=booking_no,
        customer_name=cust_name,
        customer_email=cust_email,
        customer_phone=cust_phone,
        adjudicator_name=adj_name,
    )


# ---------------------------------------------------------------------------
# Customer Endpoints
# ---------------------------------------------------------------------------

@router.post("", response_model=ClaimOut, status_code=status.HTTP_201_CREATED)
def file_claim(
    payload: ClaimCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """File a damage, loss, or transit dispute claim for a shipment."""
    shipment = db.query(Shipment).filter(
        Shipment.id == payload.shipment_id,
        Shipment.tenant_id == tenant_id,
    ).first()

    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")

    # Ownership check: Customer must own the shipment unless staff
    if current_user.role == "customer" and shipment.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only file claims for your own shipments.")

    # Prevent duplicate active claims on the same shipment
    existing = db.query(Claim).filter(
        Claim.shipment_id == payload.shipment_id,
        Claim.status.in_(["SUBMITTED", "UNDER_REVIEW", "APPROVED"]),
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"An active claim ({existing.claim_number}) is already pending for this shipment.",
        )

    # Valid claim types
    valid_types = {"DAMAGED", "LOST", "DELAYED", "PILFERED", "WRONG_DELIVERY"}
    norm_type = payload.claim_type.strip().upper()
    if norm_type not in valid_types:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid claim_type '{payload.claim_type}'. Allowed: {', '.join(valid_types)}",
        )

    claim_num = _generate_claim_number(db)
    new_claim = Claim(
        tenant_id=tenant_id,
        claim_number=claim_num,
        shipment_id=shipment.id,
        customer_id=shipment.customer_id or current_user.id,
        claim_type=norm_type,
        status="SUBMITTED",
        amount_claimed=round(payload.amount_claimed, 2),
        currency=payload.currency or "INR",
        description=payload.description.strip(),
        evidence_urls=payload.evidence_urls or [],
    )
    db.add(new_claim)
    db.flush()

    # Create in-app notification for the customer
    notif = Notification(
        user_id=new_claim.customer_id,
        title="Claim Filed Successfully",
        message=f"Claim {claim_num} filed for shipment {shipment.booking_number}. Our claims team will review your case.",
        type="shipment",
        reference_id=claim_num,
    )
    db.add(notif)
    db.commit()
    db.refresh(new_claim)

    logger.info("Claim filed: %s for shipment %s by user %s", claim_num, shipment.booking_number, current_user.id)
    return _format_claim_out(new_claim)


@router.get("/my-claims", response_model=List[ClaimOut])
def get_my_claims(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """Retrieve all claims submitted by the current authenticated customer."""
    claims = db.query(Claim).filter(
        Claim.tenant_id == tenant_id,
        Claim.customer_id == current_user.id,
    ).order_by(desc(Claim.created_at)).all()

    return [_format_claim_out(c) for c in claims]


@router.get("/{id}", response_model=ClaimOut)
def get_claim_by_id(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    tenant_id: int = Depends(get_tenant_id),
):
    """View details of a specific claim."""
    claim = db.query(Claim).filter(
        Claim.id == id,
        Claim.tenant_id == tenant_id,
    ).first()

    if not claim:
        raise HTTPException(status_code=404, detail="Claim record not found.")

    # If customer, ensure it's their claim
    if current_user.role == "customer" and claim.customer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied.")

    return _format_claim_out(claim)


# ---------------------------------------------------------------------------
# Admin / Operations Endpoints
# ---------------------------------------------------------------------------

@admin_claims_router.get("", response_model=ClaimListSummaryOut)
def list_admin_claims(
    status: Optional[str] = Query(None, description="Filter by status (SUBMITTED, UNDER_REVIEW, APPROVED, REJECTED, SETTLED)"),
    claim_type: Optional[str] = Query(None, description="Filter by claim type"),
    search: Optional[str] = Query(None, description="Search by claim number, booking number, or customer name/phone"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OR_FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """List tenant claims with aggregated metrics, filtering, and search."""
    base_query = db.query(Claim).join(Claim.shipment).outerjoin(Claim.customer).filter(Claim.tenant_id == tenant_id)

    # Calculate summary metrics for tenant
    total_claims = db.query(func.count(Claim.id)).filter(Claim.tenant_id == tenant_id).scalar() or 0
    open_pending = db.query(func.count(Claim.id)).filter(
        Claim.tenant_id == tenant_id,
        Claim.status.in_(["SUBMITTED", "UNDER_REVIEW"]),
    ).scalar() or 0
    approved_count = db.query(func.count(Claim.id)).filter(
        Claim.tenant_id == tenant_id,
        Claim.status.in_(["APPROVED", "SETTLED"]),
    ).scalar() or 0
    rejected_count = db.query(func.count(Claim.id)).filter(
        Claim.tenant_id == tenant_id,
        Claim.status == "REJECTED",
    ).scalar() or 0
    settled_amount = db.query(func.sum(Claim.amount_approved)).filter(
        Claim.tenant_id == tenant_id,
        Claim.status.in_(["APPROVED", "SETTLED"]),
    ).scalar() or 0.0

    # Filters
    if status and status.strip() != "ALL":
        base_query = base_query.filter(Claim.status == status.strip().upper())
    if claim_type:
        base_query = base_query.filter(Claim.claim_type == claim_type.strip().upper())
    if search:
        s = f"%{search.strip()}%"
        base_query = base_query.filter(
            or_(
                Claim.claim_number.ilike(s),
                Shipment.booking_number.ilike(s),
                User.full_name.ilike(s),
                User.email.ilike(s),
                User.phone.ilike(s),
            )
        )

    claims = base_query.order_by(desc(Claim.created_at)).offset(skip).limit(limit).all()

    return ClaimListSummaryOut(
        total_claims=total_claims,
        open_pending=open_pending,
        approved_count=approved_count,
        rejected_count=rejected_count,
        settled_amount=round(float(settled_amount), 2),
        claims=[_format_claim_out(c) for c in claims],
    )


@admin_claims_router.get("/{id}", response_model=ClaimOut)
def get_admin_claim_detail(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OR_FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """View detailed claim record with full context for adjudication."""
    claim = db.query(Claim).filter(
        Claim.id == id,
        Claim.tenant_id == tenant_id,
    ).first()

    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found.")

    return _format_claim_out(claim)


@admin_claims_router.post("/{id}/adjudicate", response_model=ClaimOut)
def adjudicate_claim(
    id: int,
    payload: ClaimAdjudicate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*ADMIN_OR_FINANCE_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Adjudicate a claim: approve, reject, or mark under review.
    If settlement_type == 'WALLET_REFUND' and status is APPROVED or SETTLED,
    automatically credits the approved amount to customer's wallet.
    """
    claim = db.query(Claim).filter(
        Claim.id == id,
        Claim.tenant_id == tenant_id,
    ).with_for_update().first()

    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found.")

    if claim.status in ("SETTLED", "REJECTED"):
        raise HTTPException(
            status_code=409,
            detail=f"Claim {claim.claim_number} is already {claim.status} and can no longer be changed.",
        )

    norm_status = payload.status.strip().upper()
    valid_statuses = {"UNDER_REVIEW", "APPROVED", "REJECTED", "SETTLED"}
    if norm_status not in valid_statuses:
        raise HTTPException(
            status_code=422,
            detail=f"Invalid adjudication status '{payload.status}'. Allowed: {', '.join(valid_statuses)}",
        )

    claim.status = norm_status
    claim.resolution_notes = payload.resolution_notes
    claim.insurer_reference = payload.insurer_reference
    claim.adjudicated_by_id = current_user.id
    claim.adjudicated_at = datetime.datetime.utcnow()

    if payload.settlement_type and norm_status in ("APPROVED", "SETTLED"):
        norm_settlement = payload.settlement_type.strip().upper()
        if norm_settlement not in ("WALLET_REFUND", "DIRECT_BANK", "CREDIT_NOTE"):
            raise HTTPException(status_code=422, detail=f"Invalid settlement_type '{payload.settlement_type}'.")
        claim.settlement_type = norm_settlement

    approved_amt = payload.amount_approved if payload.amount_approved is not None else claim.amount_approved

    if norm_status in ("APPROVED", "SETTLED"):
        if approved_amt is None or approved_amt <= 0:
            approved_amt = claim.amount_claimed
        claim.amount_approved = round(float(approved_amt), 2)

        # Automatic Wallet Credit if WALLET_REFUND and not already refunded
        if claim.settlement_type == "WALLET_REFUND" and not claim.refund_wallet_tx_id:
            # Go through the wallet service so the credit gets the same tenant
            # scoping, row locking, suspended-wallet check and idempotency as
            # every other ledger entry.
            wallet_tx = wallet_service.credit_wallet(
                db,
                user_id=claim.customer_id,
                amount=claim.amount_approved,
                transaction_type="refund",
                reference_id=claim.claim_number,
                description=f"Claim settlement payout for {claim.shipment.booking_number} ({claim.claim_type})",
                tenant_id=claim.tenant_id,
                commit=False,
            )
            claim.refund_wallet_tx_id = wallet_tx.id
            claim.status = "SETTLED"

    db.flush()

    # Notify customer of claim decision
    status_msg = (
        f"Claim {claim.claim_number} was approved for ₹{claim.amount_approved:.2f}."
        if claim.status in ("APPROVED", "SETTLED")
        else f"Claim {claim.claim_number} has been updated to {claim.status}."
    )
    if claim.refund_wallet_tx_id:
        status_msg += " The refund has been credited directly to your UniEx Wallet."

    notif = Notification(
        user_id=claim.customer_id,
        title=f"Claim {claim.status.replace('_', ' ').title()}",
        message=status_msg,
        type="shipment",
        reference_id=claim.claim_number,
    )
    db.add(notif)
    db.commit()
    db.refresh(claim)

    logger.info(
        "Claim %s adjudicated to %s by user %s (approved_amount=%s)",
        claim.claim_number,
        claim.status,
        current_user.id,
        claim.amount_approved,
    )
    return _format_claim_out(claim)
