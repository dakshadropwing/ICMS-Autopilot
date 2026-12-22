"""Comprehensive unit & integration tests for Operations & Logistics staff booking tools."""
import datetime
import uuid
import pytest

from app.ai.tools.ops_logistics_tools import (
    create_ops_booking_with_pickup,
    quote_and_validate_ops_booking,
    resolve_customer_for_ops_booking,
)
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.hub import Hub
from app.models.kyc import KYCDocument
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.user import User
from app.schemas.pricing import PricingRequest
from app.services.pricing_service import calculate_pricing


@pytest.fixture(autouse=True)
def _cleanup_booking_test_entities(db):
    user_max = db.query(User.id).order_by(User.id.desc()).first()
    hub_max = db.query(Hub.id).order_by(Hub.id.desc()).first()
    yield
    max_uid = user_max[0] if user_max else 0
    max_hid = hub_max[0] if hub_max else 0
    db.query(User).filter(
        User.id > max_uid, User.role.in_(("pickup_executive", "driver"))
    ).update({"is_active": False, "is_on_duty": False}, synchronize_session=False)
    db.query(Hub).filter(Hub.id > max_hid).update({"is_active": False}, synchronize_session=False)
    db.commit()


def _staff(db, *, role: str = "operations", tenant_id: int = 1) -> User:
    u = User(
        tenant_id=tenant_id,
        email=f"staff-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Ops Lead",
        phone="+919800001122",
        role=role,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def _customer(
    db,
    *,
    tenant_id: int = 1,
    full_name: str = "Ravi Exports",
    email: str = None,
    phone: str = None,
    is_credit_approved: bool = False,
    credit_limit: float = 0.0,
    credit_used: float = 0.0,
    credit_expiry: datetime.datetime = None,
    with_kyc: bool = False,
) -> User:
    u = User(
        tenant_id=tenant_id,
        email=email or f"cust-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name=full_name,
        phone=phone or f"+9197{uuid.uuid4().int % 100000000:08d}",
        role="customer",
        is_active=True,
        is_verified=True,
        is_credit_approved=is_credit_approved,
        credit_limit=credit_limit,
        credit_used=credit_used,
        credit_expiry=credit_expiry,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    if with_kyc:
        doc = KYCDocument(
            user_id=u.id,
            doc_type="pan",
            file_url="/uploads/kyc/pan.png",
            status="approved",
            is_superseded=False,
        )
        db.add(doc)
        db.commit()
    return u


def _sender():
    return {
        "name": "Ravi Exports",
        "phone": "+919840012345",
        "email": "sender@example.com",
        "address": "12 Anna Salai, Guindy",
        "city": "Chennai",
        "state": "Tamil Nadu",
        "pincode": "600032",
    }


def _receiver():
    return {
        "name": "John Smith",
        "phone": "+12025550143",
        "email": "john@example.com",
        "address": "350 Fifth Avenue",
        "city": "New York",
        "state": "NY",
        "pincode": "10118",
        "country": "United States",
    }


def test_resolve_customer_by_id_phone_email_ambiguous_and_cross_tenant(db):
    staff = _staff(db, tenant_id=1)
    unique_phone = "+919811223344"
    c1 = _customer(db, tenant_id=1, full_name="Priya Textiles", email="priya.tex@example.com", phone=unique_phone)
    _customer(db, tenant_id=1, full_name="Vikram Traders", email="vikram.a@example.com", phone="+919822001100")
    _customer(db, tenant_id=1, full_name="Vikram Exports", email="vikram.b@example.com", phone="+919822001199")

    t2 = Tenant(company_name="T2", slug=f"t2-{uuid.uuid4().hex[:6]}", status="active", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    c_t2 = _customer(db, tenant_id=t2.id, full_name="Tenant Two Customer", email="t2@example.com", phone="+919900112233")

    # By ID
    by_id = resolve_customer_for_ops_booking(query=str(c1.id), tenant_id=1, actor_user_id=staff.id)
    assert by_id["found"] is True
    assert by_id["customer"]["id"] == c1.id
    assert "hashed_password" not in by_id["customer"]

    # By phone
    by_phone = resolve_customer_for_ops_booking(query="9811223344", tenant_id=1, actor_user_id=staff.id)
    assert by_phone["found"] is True
    assert by_phone["customer"]["id"] == c1.id

    # By email
    by_email = resolve_customer_for_ops_booking(query="priya.tex@example.com", tenant_id=1, actor_user_id=staff.id)
    assert by_email["found"] is True
    assert by_email["customer"]["id"] == c1.id

    # Ambiguous matches do not silently pick one
    ambig = resolve_customer_for_ops_booking(query="Vikram", tenant_id=1, actor_user_id=staff.id)
    assert ambig["found"] is False
    assert ambig["ambiguous"] is True
    assert len(ambig["candidates"]) >= 2

    # Cross-tenant customer rejected
    cross = resolve_customer_for_ops_booking(query=str(c_t2.id), tenant_id=1, actor_user_id=staff.id)
    assert cross["found"] is False


def test_quote_validation_credit_cash_postal_weight_and_real_pricing(db):
    staff = _staff(db)
    unapproved = _customer(db, is_credit_approved=False)
    low_limit = _customer(db, is_credit_approved=True, credit_limit=500.0, credit_used=450.0)
    good_credit = _customer(db, is_credit_approved=True, credit_limit=50000.0, credit_used=0.0)

    # Reject unapproved credit
    res_unapp = quote_and_validate_ops_booking(
        customer_id=unapproved.id,
        sender_details=_sender(),
        receiver_details=_receiver(),
        weight_kg=2.0,
        package_description="Garments",
        payment_mode="approved_credit",
        tenant_id=1,
        actor_user_id=staff.id,
    )
    assert res_unapp["success"] is False
    assert "credit" in res_unapp["error"].lower()

    # Reject exceeding credit limit
    res_over = quote_and_validate_ops_booking(
        customer_id=low_limit.id,
        sender_details=_sender(),
        receiver_details=_receiver(),
        weight_kg=2.0,
        package_description="Garments",
        payment_mode="approved_credit",
        tenant_id=1,
        actor_user_id=staff.id,
    )
    assert res_over["success"] is False
    assert "limit exceeded" in res_over["error"].lower()

    # Validate cash_on_pickup requires valid 6-digit Indian pickup PIN
    bad_sender_pin = {**_sender(), "pincode": "ABCDE"}
    res_bad_cash_pin = quote_and_validate_ops_booking(
        customer_id=unapproved.id,
        sender_details=bad_sender_pin,
        receiver_details=_receiver(),
        weight_kg=2.0,
        package_description="Books",
        payment_mode="cash_on_pickup",
        tenant_id=1,
        actor_user_id=staff.id,
    )
    assert res_bad_cash_pin["success"] is False
    assert "pin" in res_bad_cash_pin["error"].lower()

    # Reject invalid destination postal code
    bad_recv_zip = {**_receiver(), "pincode": "NOTAZIP"}
    res_bad_zip = quote_and_validate_ops_booking(
        customer_id=good_credit.id,
        sender_details=_sender(),
        receiver_details=bad_recv_zip,
        weight_kg=2.0,
        package_description="Documents",
        payment_mode="prepaid_online",
        tenant_id=1,
        actor_user_id=staff.id,
    )
    assert res_bad_zip["success"] is False

    # Reject invalid weight (<= 0 and > 30)
    for bad_w in (0, -2.5, 45.0):
        res_bad_w = quote_and_validate_ops_booking(
            customer_id=good_credit.id,
            sender_details=_sender(),
            receiver_details=_receiver(),
            weight_kg=bad_w,
            package_description="Sample",
            payment_mode="cash_on_pickup",
            tenant_id=1,
            actor_user_id=staff.id,
        )
        assert res_bad_w["success"] is False
        assert "weight" in res_bad_w["error"].lower()

    # Valid quote matches pricing_service verbatim
    expected_pricing = calculate_pricing(
        PricingRequest(
            destination_country="United States",
            destination_postal_code="10118",
            actual_weight=2.5,
            category="parcel",
            customer_id=good_credit.id,
        ),
        db,
        tenant_id=1,
    )
    quote_res = quote_and_validate_ops_booking(
        customer_id=good_credit.id,
        sender_details=_sender(),
        receiver_details=_receiver(),
        weight_kg=2.5,
        package_description="Garments",
        payment_mode="approved_credit",
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="q-sess-1",
    )
    assert quote_res["success"] is True, quote_res
    assert quote_res["selected_quote"]["total_price"] == expected_pricing.options[0].total


def test_reject_fabricated_quote_create_booking_auto_assign_idempotency_and_audit(db, make_hub):
    hub = make_hub(name=f"Hub OPS {uuid.uuid4().hex[:4]}")
    hub.pincode = "600032"
    db.commit()
    rider = User(
        tenant_id=1,
        email=f"rider-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name="Karthik Rider",
        phone="+919840099887",
        role="pickup_executive",
        hub_id=hub.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
    )
    db.add(rider)
    db.commit()
    db.refresh(rider)

    staff = _staff(db)
    cust = _customer(
        db,
        is_credit_approved=True,
        credit_limit=100000.0,
        credit_used=0.0,
        with_kyc=True,
    )

    q1 = quote_and_validate_ops_booking(
        customer_id=cust.id,
        sender_details=_sender(),
        receiver_details=_receiver(),
        weight_kg=2.0,
        package_description="Cotton Samples",
        payment_mode="cash_on_pickup",
        auto_assign_pickup=True,
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
    )
    assert q1["success"] is True

    # 1. Reject fabricated / client-overridden price fields
    tampered_payload = {
        **q1["booking_payload"],
        "fields": {**q1["booking_payload"]["fields"], "total_price": 1.0},
    }
    res_tampered_key = create_ops_booking_with_pickup(
        booking_payload=tampered_payload,
        confirmation_record=q1["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
    )
    assert res_tampered_key["success"] is False
    assert "tampering" in res_tampered_key["error"].lower()

    # Reject mismatched quoted_total
    modified_total_payload = {
        **q1["booking_payload"],
        "expected_quoted_total": 1.0,
    }
    res_bad_total = create_ops_booking_with_pickup(
        booking_payload=modified_total_payload,
        confirmation_record=q1["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
    )
    assert res_bad_total["success"] is False

    # 2. Successful booking WITH auto_assign_pickup=True
    created = create_ops_booking_with_pickup(
        booking_payload=q1["booking_payload"],
        confirmation_record=q1["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
        idempotency_key="idem-ops-booking-1",
    )
    assert created["success"] is True, created
    assert created["booking_number"]
    assert created["assigned_rider_id"] == rider.id

    # 3. Duplicate confirmation replay & idempotent retry do NOT create a second shipment
    count_before = db.query(Shipment).filter(Shipment.customer_id == cust.id).count()
    assert count_before == 1

    replay = create_ops_booking_with_pickup(
        booking_payload=q1["booking_payload"],
        confirmation_record=q1["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
    )
    assert replay["success"] is False
    assert "already been executed" in replay["error"].lower()

    idem_retry = create_ops_booking_with_pickup(
        booking_payload=q1["booking_payload"],
        confirmation_record=q1["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-1",
        idempotency_key="idem-ops-booking-1",
    )
    assert idem_retry["success"] is True
    assert idem_retry["idempotent_replay"] is True
    assert idem_retry["shipment_id"] == created["shipment_id"]

    count_after = db.query(Shipment).filter(Shipment.customer_id == cust.id).count()
    assert count_after == 1

    # AuditLog created
    audit = (
        db.query(AuditLog)
        .filter(
            AuditLog.action == "ops_booking.ai_create",
            AuditLog.entity_id == str(created["shipment_id"]),
        )
        .first()
    )
    assert audit is not None
    assert audit.actor_id == staff.id

    # 4. Booking WITHOUT auto-assignment
    q2 = quote_and_validate_ops_booking(
        customer_id=cust.id,
        sender_details=_sender(),
        receiver_details=_receiver(),
        weight_kg=1.5,
        package_description="Documents",
        payment_mode="approved_credit",
        auto_assign_pickup=False,
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-2",
    )
    assert q2["success"] is True
    created_no_assign = create_ops_booking_with_pickup(
        booking_payload=q2["booking_payload"],
        confirmation_record=q2["confirmation_record"],
        tenant_id=1,
        actor_user_id=staff.id,
        session_id="ops-sess-2",
    )
    assert created_no_assign["success"] is True
    assert created_no_assign["assigned_rider_id"] is None
