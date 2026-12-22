"""
Coupon & Promo Code management endpoints.

POST   /api/coupons/validate    — Public/Customer endpoint to validate promo code
GET    /api/coupons/admin       — Admin: list all coupons
POST   /api/coupons/admin       — Admin: create a new promo code
PATCH  /api/coupons/admin/{id}  — Admin: update coupon status / details
DELETE /api/coupons/admin/{id}  — Admin: delete coupon
"""
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, require_role, get_tenant_id, resolve_tenant_from_request
from app.models.coupon import Coupon
from app.models.user import User
from app.models.email_otp import EmailOTP
from app.services import audit_service, coupon_service, coupon_management_service
from app.services.coupon_management_service import CouponMgmtError
from app.ai.agents import promo_code_agent
from app.schemas.coupon_management import (
    PromoAgentConfirmRequest,
    PromoAgentMessageRequest,
    PromoCampaignCreateRequest,
    PromoCampaignUpdateRequest,
    PromoLifecycleRequest,
    PromoRedemptionValidateRequest,
)

router = APIRouter(prefix="/coupons", tags=["coupons"])


# --- Schemas ---

class CouponValidateRequest(BaseModel):
    code: str
    order_amount: float = Field(..., gt=0)
    customer_category: Optional[str] = None
    email: Optional[str] = None
    student_otp: Optional[str] = None


class CouponValidateResponse(BaseModel):
    valid: bool
    code: str
    discount_type: str
    discount_value: float
    discount_amount: float
    final_amount: float
    message: str
    eligible_for: Optional[str] = None
    # Student verification fields
    is_student_code: bool = False
    requires_student_email: bool = False
    requires_student_verification: bool = False
    student_email: Optional[str] = None
    is_student_email_valid: Optional[bool] = None


class StudentOtpSendRequest(BaseModel):
    code: str
    email: str


class StudentOtpSendResponse(BaseModel):
    message: str
    email: str
    dev_otp: Optional[str] = None


class StudentOtpVerifyRequest(BaseModel):
    code: str
    email: str
    otp: str


class StudentOtpVerifyResponse(BaseModel):
    verified: bool
    message: str
    email: str


class CouponCreate(BaseModel):
    code: str
    description: Optional[str] = None
    discount_type: str = "percentage"  # percentage | fixed
    discount_value: float
    min_order_amount: float = Field(0.0, ge=0)
    max_discount_amount: Optional[float] = Field(None, ge=0)
    is_active: bool = True
    max_uses: Optional[int] = Field(None, ge=1)
    max_uses_per_user: Optional[int] = Field(None, ge=1)
    valid_days: int = 30
    valid_from: Optional[datetime.datetime] = None
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None
    approval_code: Optional[str] = None


class CouponApprovalCreate(BaseModel):
    requested_by_user_id: int
    code: str
    discount_type: str = "percentage"
    discount_value: float
    min_order_amount: float = 0.0
    max_uses: Optional[int] = None
    valid_days: int = 30
    ttl_hours: int = 24
    reason: Optional[str] = None


class CouponApprovalOut(BaseModel):
    id: int
    approval_code: str
    coupon_code: str
    requested_by_user_id: int
    approved_by_user_id: int
    discount_type: str
    discount_value: float
    max_uses: Optional[int] = None
    status: str
    expires_at: datetime.datetime

    class Config:
        from_attributes = True


class CouponUpdate(BaseModel):
    description: Optional[str] = None
    discount_type: Optional[str] = None
    discount_value: Optional[float] = Field(None, gt=0)
    min_order_amount: Optional[float] = Field(None, ge=0)
    max_discount_amount: Optional[float] = Field(None, ge=0)
    is_active: Optional[bool] = None
    max_uses: Optional[int] = Field(None, ge=1)
    max_uses_per_user: Optional[int] = Field(None, ge=1)
    valid_from: Optional[datetime.datetime] = None
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None


class CouponOut(BaseModel):
    id: int
    code: str
    description: Optional[str] = None
    discount_type: str
    discount_value: float
    min_order_amount: float
    max_discount_amount: Optional[float] = None
    is_active: bool
    usage_count: int
    max_uses: Optional[int] = None
    max_uses_per_user: Optional[int] = None
    valid_from: Optional[datetime.datetime] = None
    valid_until: Optional[datetime.datetime] = None
    eligible_for: Optional[str] = None
    created_at: datetime.datetime
    model_config = {"from_attributes": True}


# --- Student Promo Helpers ---

EDU_SUFFIXES = (
    ".edu", ".ac.in", ".edu.in", ".ac.uk", ".edu.au", ".ac.nz",
    ".edu.sg", ".edu.my", ".edu.ca", ".ac.za", ".ac.jp", ".ac.kr",
    ".res.in", ".edu.cn", ".ac.at", ".edu.pk", ".ac.be", ".ac.th",
    ".edu.ph", ".edu.ng", ".edu.tr", ".edu.sa", ".edu.eg",
)

EDU_KEYWORDS = ("university", "college", "campus", "alumni", "school", "vidyalaya", "inst", "iit", "nit", "bits", "iiit")


def is_student_email(email: Optional[str]) -> bool:
    if not email or "@" not in email:
        return False
    email_clean = email.strip().lower()
    parts = email_clean.split("@")
    if len(parts) != 2:
        return False
    domain = parts[1]
    if any(domain.endswith(sfx) for sfx in EDU_SUFFIXES):
        return True
    if ".edu." in domain or ".ac." in domain:
        return True
    name_part = domain.split(".")[0]
    if any(kw in name_part for kw in EDU_KEYWORDS):
        return True
    return False


def is_student_coupon(coupon: Coupon) -> bool:
    eligible = (getattr(coupon, "eligible_for", None) or "").strip().lower()
    code = (coupon.code or "").strip().upper()
    desc = (coupon.description or "").strip().lower()
    return (
        "student" in eligible
        or "student" in code.lower()
        or "student" in desc
    )


def is_student_email_verified(email: str, db: Session) -> bool:
    clean_email = email.strip().lower()
    key = f"student_promo:{clean_email}"
    user = db.query(User).filter(User.email == clean_email, User.is_verified.is_(True)).first()
    if user:
        return True
    cutoff = datetime.datetime.utcnow() - datetime.timedelta(hours=24)
    otp_record = (
        db.query(EmailOTP)
        .filter(
            EmailOTP.email == key,
            EmailOTP.consumed_at.isnot(None),
            EmailOTP.consumed_at >= cutoff,
        )
        .first()
    )
    return otp_record is not None


def send_student_promo_otp(email: str, code: str, db: Session) -> Optional[str]:
    from app.services.otp_service import _generate_code, _hash_code, _deliver, OTP_EXPIRY_SECONDS
    clean_email = email.strip().lower()
    key = f"student_promo:{clean_email}"
    now = datetime.datetime.utcnow()
    db.query(EmailOTP).filter(
        EmailOTP.email == key,
        EmailOTP.consumed_at.is_(None),
    ).update({EmailOTP.consumed_at: now}, synchronize_session=False)

    otp_code = _generate_code()
    db.add(EmailOTP(
        email=key,
        code_hash=_hash_code(otp_code),
        expires_at=now + datetime.timedelta(seconds=OTP_EXPIRY_SECONDS),
        attempts=0,
    ))
    db.commit()
    _deliver(clean_email, otp_code)
    if not settings.is_production:
        return otp_code
    return None


def verify_student_promo_otp(email: str, otp: str, db: Session) -> bool:
    from app.services.otp_service import _hash_code, MAX_VERIFY_ATTEMPTS
    import hmac
    clean_email = email.strip().lower()
    key = f"student_promo:{clean_email}"
    now = datetime.datetime.utcnow()

    challenge = (
        db.query(EmailOTP)
        .filter(EmailOTP.email == key, EmailOTP.consumed_at.is_(None))
        .order_by(EmailOTP.id.desc())
        .first()
    )
    if challenge is None or challenge.expires_at < now:
        return False
    if challenge.attempts >= MAX_VERIFY_ATTEMPTS:
        challenge.consumed_at = now
        db.commit()
        return False

    challenge.attempts += 1
    db.commit()

    if not hmac.compare_digest(challenge.code_hash, _hash_code(otp.strip())):
        return False

    challenge.consumed_at = now
    db.commit()
    return True


# --- Endpoints ---

@router.post("/student/send-otp", response_model=StudentOtpSendResponse)
def send_student_otp(req: StudentOtpSendRequest, request: Request, db: Session = Depends(get_db)):
    """Send a verification OTP to the student email to unlock student promo codes."""
    email_clean = req.email.strip().lower()
    if not is_student_email(email_clean):
        raise HTTPException(
            status_code=400,
            detail="Student promo codes require an official student/academic email address (e.g., ending in .edu, .ac.in, .edu.in)."
        )
    dev_otp = send_student_promo_otp(email_clean, req.code, db)
    return StudentOtpSendResponse(
        message=f"Verification code sent to {email_clean}. Valid for 5 minutes.",
        email=email_clean,
        dev_otp=dev_otp,
    )


@router.post("/student/verify-otp", response_model=StudentOtpVerifyResponse)
def verify_student_otp(req: StudentOtpVerifyRequest, request: Request, db: Session = Depends(get_db)):
    """Verify the student email OTP challenge."""
    email_clean = req.email.strip().lower()
    if not is_student_email(email_clean):
        raise HTTPException(status_code=400, detail="Invalid student email address.")
    ok = verify_student_promo_otp(email_clean, req.otp, db)
    if not ok:
        raise HTTPException(status_code=400, detail="Invalid or expired verification code. Please request a new one.")
    return StudentOtpVerifyResponse(
        verified=True,
        message="Student email verified successfully! You can now apply the student discount.",
        email=email_clean,
    )


@router.post("/validate", response_model=CouponValidateResponse)
def validate_coupon(req: CouponValidateRequest, request: Request, db: Session = Depends(get_db)):
    """Validate a coupon code and calculate discount amount.

    Public endpoint (the customer app calls it unauthenticated), so the tenant
    is resolved from the request domain, falling back to the default tenant for
    the mobile app / direct-API where no tenant domain is present.
    """
    code_clean = req.code.strip().upper()
    tenant_id = resolve_tenant_from_request(request, db) or settings.DEFAULT_TENANT_ID
    coupon = db.query(Coupon).filter(
        Coupon.code == code_clean,
        Coupon.is_active == True,  # noqa: E712
        # Only this tenant's own coupons or global (null-tenant) coupons — the
        # previous `| tenant_id == 1` fallback leaked tenant-1's coupons to every
        # tenant, and must match the redemption scope in _redeem_coupon.
        (Coupon.tenant_id == tenant_id) | (Coupon.tenant_id == None),  # noqa: E711
    ).first()

    if not coupon or (coupon.lifecycle_status or "active").lower() in ("draft", "pending_approval", "disabled", "archived"):
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type="none",
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="Invalid or expired promo code."
        )
    if coupon.campaign_budget is not None and (coupon.budget_spent or 0.0) >= coupon.campaign_budget:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo campaign budget has been exhausted."
        )

    now = datetime.datetime.utcnow()
    if coupon.valid_from and coupon.valid_from > now:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code is not active yet."
        )

    if coupon.valid_until and coupon.valid_until < now:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code has expired."
        )

    if coupon.max_uses and coupon.usage_count >= coupon.max_uses:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code usage limit has been reached."
        )

    if req.order_amount < coupon.min_order_amount:
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message=f"Minimum order amount of ₹{coupon.min_order_amount:,.2f} required for this code."
        )

    # Check student promo eligibility and student email verification
    is_student = is_student_coupon(coupon) or (req.customer_category or '').strip().lower() in ('student', 'students')
    if is_student:
        candidate_email = (req.email or '').strip()
        if not candidate_email:
            return CouponValidateResponse(
                valid=False, code=code_clean, discount_type=coupon.discount_type,
                discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                eligible_for=getattr(coupon, 'eligible_for', None) or 'student',
                is_student_code=True,
                requires_student_email=True,
                message="Student promo code requires your student/university email address (e.g. ending in .edu, .ac.in)."
            )

        if not is_student_email(candidate_email):
            return CouponValidateResponse(
                valid=False, code=code_clean, discount_type=coupon.discount_type,
                discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                eligible_for=getattr(coupon, 'eligible_for', None) or 'student',
                is_student_code=True,
                student_email=candidate_email,
                is_student_email_valid=False,
                message=f"'{candidate_email}' is not a recognized student/academic email. Please provide an email ending in .edu, .ac.in, or university domain."
            )

        # Check if student OTP was supplied in this request
        if req.student_otp:
            otp_valid = verify_student_promo_otp(candidate_email, req.student_otp, db)
            if not otp_valid:
                return CouponValidateResponse(
                    valid=False, code=code_clean, discount_type=coupon.discount_type,
                    discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                    eligible_for=getattr(coupon, 'eligible_for', None) or 'student',
                    is_student_code=True,
                    requires_student_verification=True,
                    student_email=candidate_email,
                    is_student_email_valid=True,
                    message="Invalid or expired student verification code. Please try again."
                )
        elif not is_student_email_verified(candidate_email, db):
            # Send an OTP and prompt verification
            send_student_promo_otp(candidate_email, coupon.code, db)
            return CouponValidateResponse(
                valid=False, code=code_clean, discount_type=coupon.discount_type,
                discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                eligible_for=getattr(coupon, 'eligible_for', None) or 'student',
                is_student_code=True,
                requires_student_verification=True,
                student_email=candidate_email,
                is_student_email_valid=True,
                message=f"A 6-digit verification code has been sent to {candidate_email}. Please verify to unlock your student discount."
            )

    # General eligibility check: if the coupon restricts to other customer categories,
    # verify the customer has declared they belong to one of those categories.
    eligible_for = getattr(coupon, 'eligible_for', None) or ''
    if eligible_for and not is_student:
        allowed = [c.strip().lower() for c in eligible_for.split(',') if c.strip()]
        declared = (req.customer_category or '').strip().lower()
        if declared not in allowed:
            readable = ' or '.join(c.replace('_', ' ').title() for c in allowed)
            return CouponValidateResponse(
                valid=False, code=code_clean, discount_type=coupon.discount_type,
                discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
                eligible_for=eligible_for,
                message=f"This promo code is available only for {readable} customers. Please confirm your eligibility."
            )

    if coupon.discount_value is None or coupon.discount_value <= 0 or (
        coupon.discount_type == "percentage" and coupon.discount_value > 100.0
    ):
        return CouponValidateResponse(
            valid=False, code=code_clean, discount_type=coupon.discount_type,
            discount_value=0.0, discount_amount=0.0, final_amount=req.order_amount,
            message="This promo code configuration is invalid."
        )

    # Calculate discount
    if coupon.discount_type == "percentage":
        discount = (req.order_amount * coupon.discount_value) / 100.0
        if coupon.max_discount_amount and discount > coupon.max_discount_amount:
            discount = coupon.max_discount_amount
    else:  # fixed
        discount = coupon.discount_value

    discount = min(discount, req.order_amount)
    final_amt = max(0.0, req.order_amount - discount)

    return CouponValidateResponse(
        valid=True,
        code=coupon.code,
        discount_type=coupon.discount_type,
        discount_value=coupon.discount_value,
        discount_amount=round(discount, 2),
        final_amount=round(final_amt, 2),
        eligible_for=getattr(coupon, 'eligible_for', None) or None,
        is_student_code=is_student,
        student_email=(req.email or '').strip() if is_student else None,
        is_student_email_valid=True if is_student else None,
        message=f"Promo code {coupon.code} applied! Saved ₹{discount:,.2f}."
    )


_COUPON_ADMIN_ROLES = ("superadmin", "admin", "operations", "crm", "marketing", "finance")

@router.get("/admin", response_model=List[CouponOut])
def list_coupons_admin(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: list all promo codes for the current tenant."""
    return (
        db.query(Coupon)
        .filter(Coupon.tenant_id == tenant_id)
        .order_by(Coupon.created_at.desc())
        .all()
    )


# 210 is not a real HTTP status code; created resources return 201.
@router.post("/admin/approvals", response_model=CouponApprovalOut, status_code=201)
def issue_coupon_approval_admin(
    req: CouponApprovalCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*tuple(coupon_service.COUPON_APPROVER_ROLES))),
    tenant_id: int = Depends(get_tenant_id),
):
    """Manager: issue a single-use, payload-bound approval code for high-discount or uncapped coupons."""
    ip_address = request.client.host if request.client else None
    try:
        return coupon_service.issue_coupon_approval(
            db,
            tenant_id=tenant_id,
            approver=current_user,
            requested_by_user_id=req.requested_by_user_id,
            code=req.code,
            discount_type=req.discount_type,
            discount_value=req.discount_value,
            min_order_amount=req.min_order_amount,
            max_uses=req.max_uses,
            valid_days=req.valid_days,
            ttl_hours=req.ttl_hours,
            reason=req.reason,
            ip_address=ip_address,
        )
    except coupon_service.CouponValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/admin", response_model=CouponOut, status_code=201)
def create_coupon_admin(
    req: CouponCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: create a new promo code (tenant-scoped, bounds-validated, approval-checked)."""
    ip_address = request.client.host if request.client else None
    # High percentage discounts (> 15%) always require a valid approval_code.
    # Uncapped low-percentage coupons require approval_code for non-superadmin staff.
    is_high_pct = (req.discount_type or "").strip().lower() == "percentage" and req.discount_value > coupon_service.APPROVAL_THRESHOLD_PCT
    enforce_gate = bool(is_high_pct or (req.approval_code is not None and req.approval_code.strip() != "") or current_user.role != "superadmin")
    try:
        return coupon_service.create_coupon_checked(
            db,
            tenant_id=tenant_id,
            actor_user_id=current_user.id,
            code=req.code,
            discount_type=req.discount_type,
            discount_value=req.discount_value,
            min_order_amount=req.min_order_amount,
            max_discount_amount=req.max_discount_amount,
            max_uses=req.max_uses,
            max_uses_per_user=req.max_uses_per_user,
            valid_days=req.valid_days,
            valid_from=req.valid_from,
            valid_until=req.valid_until,
            eligible_for=req.eligible_for,
            is_active=req.is_active,
            description=req.description,
            approval_code=req.approval_code,
            enforce_approval_gate=enforce_gate,
            audit_actor=current_user,
            ip_address=ip_address,
        )
    except coupon_service.CouponValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/admin/overview")
def get_promo_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.get_coupon_overview(db, tenant_id=tenant_id, actor=current_user)
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/directory")
def list_promo_directory(
    q: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    discount_type: Optional[str] = Query(default=None),
    applicable_service: Optional[str] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_order: str = Query(default="desc"),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.list_coupons_directory(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            q=q,
            status=status,
            discount_type=discount_type,
            applicable_service=applicable_service,
            sort_by=sort_by,
            sort_order=sort_order,
            skip=skip,
            limit=limit,
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/export")
def export_promo_coupons_csv(
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        csv_text = coupon_management_service.export_coupons_csv(
            db, tenant_id=tenant_id, actor=current_user, status=status
        )
        return Response(
            content=csv_text,
            media_type="text/csv",
            headers={"Content-Disposition": 'attachment; filename="promo_coupons.csv"'},
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/analytics")
def get_promo_analytics(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.get_coupon_analytics(
            db, tenant_id=tenant_id, actor=current_user
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/campaigns", status_code=201)
def create_promo_campaign_endpoint(
    body: PromoCampaignCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.create_promo_campaign(
            db, tenant_id=tenant_id, actor=current_user, payload=body.model_dump()
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/validate-redemption")
def validate_redemption_admin(
    body: PromoRedemptionValidateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.validate_and_optionally_redeem(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            code=body.code,
            order_amount=body.order_amount,
            customer_id=body.customer_id,
            shipment_id=body.shipment_id,
            customer_category=body.customer_category,
            service_type=body.service_type,
            shipment_type=body.shipment_type,
            origin=body.origin,
            destination=body.destination,
            commit_redemption=body.commit_redemption,
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/agent/message")
def promo_agent_chat(
    body: PromoAgentMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return promo_code_agent.process_promo_agent_message(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            message=body.message,
            session_id=body.session_id,
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/agent/confirm")
def promo_agent_confirm(
    body: PromoAgentConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return promo_code_agent.confirm_promo_agent_action(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            confirmation_token=body.confirmation_token,
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.get("/admin/campaigns/{coupon_id}")
def get_promo_campaign_detail(
    coupon_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.get_coupon_detail(
            db, tenant_id=tenant_id, actor=current_user, coupon_id=coupon_id
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.post("/admin/campaigns/{coupon_id}/lifecycle")
def transition_promo_campaign(
    coupon_id: int,
    body: PromoLifecycleRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    try:
        return coupon_management_service.transition_coupon_lifecycle(
            db,
            tenant_id=tenant_id,
            actor=current_user,
            coupon_id=coupon_id,
            action=body.action,
            valid_until=body.valid_until,
            max_uses=body.max_uses,
            max_uses_per_user=body.max_uses_per_user,
            campaign_budget=body.campaign_budget,
            reason=body.reason,
        )
    except CouponMgmtError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.patch("/admin/{coupon_id}", response_model=CouponOut)
def update_coupon_admin(
    coupon_id: int,
    req: CouponUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: update coupon details or active status (tenant-scoped)."""
    coupon = db.query(Coupon).filter(
        Coupon.id == coupon_id,
        Coupon.tenant_id == tenant_id,
    ).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")

    for field, val in req.model_dump(exclude_unset=True).items():
        setattr(coupon, field, val)

    db.commit()
    db.refresh(coupon)
    return coupon


@router.delete("/admin/{coupon_id}", status_code=204)
def delete_coupon_admin(
    coupon_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role(*_COUPON_ADMIN_ROLES)),
    tenant_id: int = Depends(get_tenant_id),
):
    """Admin: delete coupon (tenant-scoped)."""
    coupon = db.query(Coupon).filter(
        Coupon.id == coupon_id,
        Coupon.tenant_id == tenant_id,
    ).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found.")

    db.delete(coupon)
    db.commit()
