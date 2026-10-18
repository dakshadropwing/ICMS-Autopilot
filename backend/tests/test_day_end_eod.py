import datetime
import uuid
import pytest
from app.models.shipment import Shipment
from app.models.cash import CashTransaction
from app.models.audit_log import AuditLog


def test_day_end_eod_closure_and_snapshot(client, make_user, db):
    admin = make_user(role="admin")
    today = datetime.date.today().isoformat()
    now = datetime.datetime.utcnow()

    b_no = f"BK-EOD-{uuid.uuid4().hex[:8]}"
    # Create a shipment booked today with cash payment
    shipment = Shipment(
        tenant_id=1,
        booking_number=b_no,
        customer_id=admin["user_id"],
        sender_name="Suresh Kumar",
        receiver_name="John Smith",
        receiver_country="United States",
        actual_weight=3.0,
        total_price=3540.0,  # 3000 + 18% GST (540)
        base_price=2000.0,
        payment_mode="cash_on_pickup",
        payment_status="paid",
        status="booked",
        created_at=now,
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # Add a cash transaction that is unreconciled
    cash_txn = CashTransaction(
        transaction_ref=f"CTX-{uuid.uuid4().hex[:8]}",
        shipment_id=shipment.id,
        booking_number=shipment.booking_number,
        amount=3540.0,
        collected_at=now,
        is_reconciled=False,
    )
    db.add(cash_txn)
    db.commit()

    # 1. Fetch live report - should show open status
    get_res = client.get(
        f"/api/admin/reports/day-end?date={today}",
        headers=admin["headers"],
    )
    assert get_res.status_code == 200
    report_data = get_res.json()
    assert report_data["total_bookings"] >= 1
    assert report_data["total_revenue"] >= 3540.0
    assert report_data["cash_unreconciled"] >= 3540.0
    assert report_data["is_closed"] is False

    # 2. Trigger automated EOD closure
    close_res = client.post(
        f"/api/admin/reports/day-end/close?date={today}",
        headers=admin["headers"],
    )
    assert close_res.status_code == 200
    close_data = close_res.json()
    assert close_data["success"] is True
    assert close_data["is_closed"] is True
    assert close_data["health_score"] < 100  # penalized for unreconciled cash & pending pickup
    assert any("unreconciled" in f.lower() for f in close_data["flags"])

    # 3. Verify persistent AuditLog
    audit = db.query(AuditLog).filter(
        AuditLog.action == "EOD_DAY_END_CLOSED",
        AuditLog.entity_id == today,
    ).first()
    assert audit is not None
    assert audit.actor_id == admin["user_id"]

    # 4. Verify day report now reflects closed state
    get_res_after = client.get(
        f"/api/admin/reports/day-end?date={today}",
        headers=admin["headers"],
    )
    assert get_res_after.status_code == 200
    assert get_res_after.json()["is_closed"] is True
