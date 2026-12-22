"""Comprehensive unit & integration tests for DayEndService and day-end AI tools."""
import datetime
import uuid

from app.ai.tools.ops_logistics_tools import (
    close_day_end_snapshot,
    get_day_end_report_summary,
)
from app.core.security import get_password_hash
from app.models.audit_log import AuditLog
from app.models.cash import CashTransaction
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.tracking import TrackingEvent
from app.models.user import User
from app.services import day_end_service


def _user(db, *, role: str, tenant_id: int = 1) -> User:
    u = User(
        tenant_id=tenant_id,
        email=f"eod-{role}-{uuid.uuid4().hex[:8]}@example.com",
        hashed_password=get_password_hash("StrongPass!123"),
        full_name=f"EOD {role}",
        phone="+919840000111",
        role=role,
        is_active=True,
        is_verified=True,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    return u


def test_day_end_calculations_for_ist_today_and_specific_date(db):
    admin = _user(db, role="admin")
    ist_today = day_end_service.get_ist_today()
    past_day = ist_today - datetime.timedelta(days=5)
    past_start, _ = day_end_service.ist_day_bounds(past_day)
    past_ts = past_start + datetime.timedelta(hours=4)

    cust = _user(db, role="customer")
    s1 = Shipment(
        tenant_id=1,
        booking_number=f"BK-EOD1-{uuid.uuid4().hex[:6]}",
        customer_id=cust.id,
        sender_name="Sender 1",
        receiver_name="Receiver 1",
        receiver_country="United States",
        actual_weight=2.0,
        base_price=1000.0,
        total_price=2360.0,  # net=2000, gst=360, profit=1000
        payment_mode="prepaid_online",
        payment_status="paid",
        status="booked",
        created_at=past_ts,
    )
    s2 = Shipment(
        tenant_id=1,
        booking_number=f"BK-EOD2-{uuid.uuid4().hex[:6]}",
        customer_id=cust.id,
        sender_name="Sender 2",
        receiver_name="Receiver 2",
        receiver_country="United Kingdom",
        actual_weight=3.0,
        base_price=800.0,
        total_price=1180.0,
        payment_mode="cash_on_pickup",
        payment_status="pending",
        status="undelivered_attempted",
        created_at=past_ts + datetime.timedelta(minutes=30),
    )
    db.add_all([s1, s2])
    db.commit()
    db.refresh(s1)
    db.refresh(s2)

    db.add(TrackingEvent(
        shipment_id=s2.id,
        status="ndr",
        title="NDR Logged",
        timestamp=past_ts + datetime.timedelta(hours=1),
    ))
    db.add(CashTransaction(
        transaction_ref=f"CTX-{uuid.uuid4().hex[:8]}",
        shipment_id=s2.id,
        booking_number=s2.booking_number,
        amount=1180.0,
        collected_at=past_ts + datetime.timedelta(minutes=45),
        is_reconciled=False,
    ))
    db.commit()

    # 1. Today's IST report tool
    today_res = get_day_end_report_summary(tenant_id=1, actor_user_id=admin.id)
    assert today_res["success"] is True
    assert today_res["report"]["date"] == ist_today.isoformat()

    # 2. Specific date tool matches compute_day_end_summary verbatim
    authoritative = day_end_service.compute_day_end_summary(db, date=past_day, tenant_id=1)
    tool_res = get_day_end_report_summary(
        tenant_id=1,
        actor_user_id=admin.id,
        date=past_day.isoformat(),
    )
    assert tool_res["success"] is True
    r = tool_res["report"]
    assert r == authoritative
    assert r["total_bookings"] == 2
    assert r["pending"] == 1
    assert r["ndr"] == 1
    assert r["total_revenue"] == 3540.0
    assert r["net_revenue"] == 3000.0
    assert r["gst_collected"] == 540.0
    assert r["carrier_costs"] == 1800.0
    assert r["gross_profit"] == 1200.0
    assert r["cash_collected"] == 1180.0
    assert r["cash_unreconciled"] == 1180.0
    assert r["bank_collected"] == 2360.0
    assert r["pending_amount"] == 1180.0
    assert tool_res["health_score"] == 50  # 100 - 15(unreconciled) - 10(pending amt) - 15(ndr) - 10(pending pickup)
    assert any("unreconciled" in f.lower() for f in tool_res["flags"])


def test_day_end_closure_authorization_blockers_immutability_and_idempotency(db):
    admin = _user(db, role="admin")
    cust = _user(db, role="customer")
    driver = _user(db, role="driver")

    t2 = Tenant(company_name="T2 EOD", slug=f"t2eod-{uuid.uuid4().hex[:6]}", status="active", is_active=True)
    db.add(t2)
    db.commit()
    db.refresh(t2)
    other_admin = _user(db, role="admin", tenant_id=t2.id)

    target_day = day_end_service.get_ist_today() - datetime.timedelta(days=4)
    start, _ = day_end_service.ist_day_bounds(target_day)
    s = Shipment(
        tenant_id=1,
        booking_number=f"BK-CL-{uuid.uuid4().hex[:6]}",
        customer_id=cust.id,
        sender_name="Sender Clean",
        receiver_name="Receiver Clean",
        receiver_country="Australia",
        actual_weight=1.0,
        base_price=500.0,
        total_price=1180.0,
        payment_mode="prepaid_online",
        payment_status="paid",
        status="delivered",
        created_at=start + datetime.timedelta(hours=2),
    )
    db.add(s)
    db.commit()

    # Unauthorized callers rejected
    for unauth in (cust, driver, other_admin):
        denied = close_day_end_snapshot(
            tenant_id=1,
            actor_user_id=unauth.id,
            date=target_day.isoformat(),
            confirm=False,
        )
        assert denied["success"] is False

    # Future IST date rejected
    future_day = (day_end_service.get_ist_today() + datetime.timedelta(days=2)).isoformat()
    future_res = close_day_end_snapshot(
        tenant_id=1,
        actor_user_id=admin.id,
        date=future_day,
        confirm=False,
    )
    assert future_res["success"] is False
    assert "future" in future_res["error"].lower()

    # Blocker rejection mode rejects when warnings exist
    warn_day = day_end_service.get_ist_today() - datetime.timedelta(days=3)
    w_start, _ = day_end_service.ist_day_bounds(warn_day)
    db.add(Shipment(
        tenant_id=1,
        booking_number=f"BK-WRN-{uuid.uuid4().hex[:6]}",
        customer_id=cust.id,
        sender_name="Sender W",
        receiver_name="Receiver W",
        receiver_country="Canada",
        actual_weight=1.0,
        base_price=400.0,
        total_price=1000.0,
        payment_mode="cash_on_pickup",
        payment_status="pending",
        status="booked",
        created_at=w_start + datetime.timedelta(hours=1),
    ))
    db.commit()

    warn_prev = close_day_end_snapshot(
        tenant_id=1,
        actor_user_id=admin.id,
        date=warn_day.isoformat(),
        reject_on_warnings=True,
        confirm=False,
        session_id="eod-warn",
    )
    assert warn_prev["success"] is True
    warn_exec = close_day_end_snapshot(
        tenant_id=1,
        actor_user_id=admin.id,
        date=warn_day.isoformat(),
        reject_on_warnings=True,
        confirm=True,
        confirmation_record=warn_prev["confirmation_record"],
        session_id="eod-warn",
    )
    assert warn_exec["success"] is False
    assert "blocked" in warn_exec["error"].lower()

    # Clean day preview + closure succeeds
    prev = close_day_end_snapshot(
        tenant_id=1,
        actor_user_id=admin.id,
        date=target_day.isoformat(),
        confirm=False,
        session_id="eod-clean",
    )
    assert prev["success"] is True
    assert prev["mode"] == "preview"
    assert prev["health_score"] == 100

    closed = close_day_end_snapshot(
        tenant_id=1,
        actor_user_id=admin.id,
        date=target_day.isoformat(),
        notes="Clean close",
        confirm=True,
        confirmation_record=prev["confirmation_record"],
        session_id="eod-clean",
    )
    assert closed["success"] is True
    assert closed["is_closed"] is True
    assert closed["health_score"] == 100

    # Verify AuditLog entry
    audits = db.query(AuditLog).filter(
        AuditLog.tenant_id == 1,
        AuditLog.action == "EOD_DAY_END_CLOSED",
        AuditLog.entity_id == target_day.isoformat(),
    ).all()
    assert len(audits) == 1

    # Repeated closure follows idempotency & immutability rules (does not create second AuditLog)
    repeat = day_end_service.execute_day_end_closure(
        db,
        date=target_day,
        tenant_id=1,
        actor=admin,
        notes="Repeated attempt",
    )
    assert repeat["success"] is True
    assert repeat["already_closed"] is True
    audits_after = db.query(AuditLog).filter(
        AuditLog.tenant_id == 1,
        AuditLog.action == "EOD_DAY_END_CLOSED",
        AuditLog.entity_id == target_day.isoformat(),
    ).all()
    assert len(audits_after) == 1
    assert audits_after[0].reason == "Clean close"

    # History contains immutable snapshot
    hist = day_end_service.get_day_end_history(db, tenant_id=1, limit=10)
    assert any(h["date"] == target_day.isoformat() and h["health_score"] == 100 for h in hist)
