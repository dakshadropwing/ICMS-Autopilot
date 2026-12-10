"""Carrier Performance aggregation service — real metrics from real
tracking/billing fixtures, missing/incomplete history, tenant isolation,
duplicate-aggregation prevention (upsert), unattributable-carrier exclusion,
and the honest "no per-shipment billing data" boundary.
"""
import datetime
import uuid

from app.models.carrier_performance import CarrierPerformanceSnapshot
from app.models.delivery import ProofOfDelivery
from app.models.delivery_partner import DeliveryPartner
from app.models.shipment import Shipment
from app.models.vendor_bill import VendorBill
from app.services.carrier_performance_service import compute_carrier_performance, resolve_vendor_code


def _ensure_partner(db, code="DHL", name="DHL Express"):
    p = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if p:
        return p
    p = DeliveryPartner(code=code, name=name, is_active=True)
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def _make_shipment(db, *, tenant_id=1, courier_name="DHL Express", status="delivered",
                    estimated_delivery_date=None, created_at=None, **overrides):
    uniq = uuid.uuid4().hex[:8]
    defaults = dict(
        tenant_id=tenant_id, booking_number=f"BK-VP-{uniq}", customer_id=1,
        sender_name="S", sender_phone="1", receiver_name="R", receiver_phone="1",
        receiver_address="A", receiver_country="GB", actual_weight=1.0,
        courier_name=courier_name, status=status,
        estimated_delivery_date=estimated_delivery_date,
        created_at=created_at or datetime.datetime.utcnow(),
    )
    defaults.update(overrides)
    s = Shipment(**defaults)
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _deliver(db, shipment, delivered_at):
    pod = ProofOfDelivery(
        shipment_id=shipment.id, receiver_name="R", delivered_at=delivered_at,
    )
    db.add(pod)
    db.commit()


def test_resolve_vendor_code_by_code_or_name(db):
    _ensure_partner(db, code="DHL", name="DHL Express")
    assert resolve_vendor_code(db, "DHL") == "DHL"
    assert resolve_vendor_code(db, "dhl") == "DHL"
    assert resolve_vendor_code(db, "DHL Express") == "DHL"
    assert resolve_vendor_code(db, "UniEx Special") is None


def test_real_metrics_from_fixtures(db):
    # A guaranteed-unique carrier code/name, never a well-known real carrier
    # like "DHL" — dozens of unrelated pre-existing tests across this suite
    # default to real carrier names for their own shipment fixtures, and an
    # exact-count assertion scoped to a real carrier would silently pick up
    # whatever those other tests created in the same rolling window when run
    # as part of the full suite (same tenant_id=1 default almost everywhere).
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    today = datetime.date.today()
    period_start = today - datetime.timedelta(days=10)
    period_end = today

    base_created = datetime.datetime.combine(today - datetime.timedelta(days=5), datetime.time(10, 0))
    on_time = _make_shipment(
        db, courier_name=code, status="delivered",
        estimated_delivery_date=today - datetime.timedelta(days=1), created_at=base_created,
    )
    _deliver(db, on_time, base_created + datetime.timedelta(days=3))  # delivered before estimate -> on time

    late = _make_shipment(
        db, courier_name=code, status="delivered",
        estimated_delivery_date=today - datetime.timedelta(days=4), created_at=base_created,
    )
    _deliver(db, late, base_created + datetime.timedelta(days=6))  # delivered after estimate -> late

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code=code, period_start=period_start, period_end=period_end,
    )
    assert snapshot.total_shipments == 2
    assert snapshot.delivered_count == 2
    assert snapshot.on_time_eligible_count == 2
    assert snapshot.on_time_count == 1
    assert snapshot.sla_on_time_rate == 50.0
    assert snapshot.sla_breaches_count == 1
    assert snapshot.scorecard_grade is not None


def test_missing_and_incomplete_history_reports_insufficient_evidence(db):
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    today = datetime.date.today()
    # Created in-window but never delivered, and no estimated_delivery_date.
    _make_shipment(
        db, courier_name=code, status="in_transit", estimated_delivery_date=None,
        created_at=datetime.datetime.combine(today - datetime.timedelta(days=2), datetime.time(9, 0)),
    )

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code=code,
        period_start=today - datetime.timedelta(days=10), period_end=today,
    )
    assert snapshot.total_shipments == 1
    assert snapshot.on_time_eligible_count == 0
    assert snapshot.sla_on_time_rate is None
    assert snapshot.average_transit_days is None
    assert snapshot.scorecard_grade is None


def test_unattributable_courier_name_excluded(db):
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    today = datetime.date.today()
    _make_shipment(
        db, courier_name="UniEx Special", status="delivered",
        estimated_delivery_date=today, created_at=datetime.datetime.combine(today, datetime.time(9, 0)),
    )

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code=code,
        period_start=today - datetime.timedelta(days=5), period_end=today,
    )
    assert snapshot.total_shipments == 0


def test_tenant_isolation(db):
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    today = datetime.date.today()
    _make_shipment(
        db, tenant_id=2, courier_name=code, status="delivered",
        estimated_delivery_date=today, created_at=datetime.datetime.combine(today, datetime.time(9, 0)),
    )

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code=code,
        period_start=today - datetime.timedelta(days=5), period_end=today,
    )
    assert snapshot.total_shipments == 0


def test_duplicate_aggregation_is_upserted_not_duplicated(db):
    _ensure_partner(db, code="SKYNET", name="Skynet")
    today = datetime.date.today()
    period_start = today - datetime.timedelta(days=5)

    compute_carrier_performance(db, tenant_id=1, vendor_code="SKYNET", period_start=period_start, period_end=today)
    compute_carrier_performance(db, tenant_id=1, vendor_code="SKYNET", period_start=period_start, period_end=today)

    rows = db.query(CarrierPerformanceSnapshot).filter(
        CarrierPerformanceSnapshot.tenant_id == 1, CarrierPerformanceSnapshot.vendor_code == "SKYNET",
        CarrierPerformanceSnapshot.period_start == period_start, CarrierPerformanceSnapshot.period_end == today,
    ).all()
    assert len(rows) == 1


def test_weight_and_tariff_discrepancy_data_honestly_marked_unavailable(db):
    _ensure_partner(db, code="ATLANTIC", name="Atlantic")
    today = datetime.date.today()
    base_created = datetime.datetime.combine(today - datetime.timedelta(days=3), datetime.time(9, 0))
    s = _make_shipment(
        db, courier_name="Atlantic", status="delivered",
        estimated_delivery_date=today, created_at=base_created,
    )
    _deliver(db, s, base_created + datetime.timedelta(days=1))

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code="ATLANTIC",
        period_start=today - datetime.timedelta(days=10), period_end=today,
    )
    assert snapshot.weight_discrepancy_data_available is False
    assert snapshot.tariff_discrepancy_data_available is False
    # Never a fabricated non-zero discrepancy when no real per-shipment
    # billing/weight data was ever supplied.
    assert snapshot.total_overbilled_inr == 0.0
    assert snapshot.weight_anomalies_count == 0
    assert snapshot.tariff_discrepancies_count == 0


def test_vendor_bill_billing_totals_aggregated(db):
    code = f"TC{uuid.uuid4().hex[:6].upper()}"
    _ensure_partner(db, code=code, name=code)
    today = datetime.date.today()
    db.add(VendorBill(
        tenant_id=1, vendor_code=code, vendor_name=code, bill_number=f"BILL-{uuid.uuid4().hex[:6]}",
        bill_date=today - datetime.timedelta(days=2), total_amount=10000.0, paid_amount=6000.0, balance_amount=4000.0,
    ))
    db.commit()

    snapshot = compute_carrier_performance(
        db, tenant_id=1, vendor_code=code,
        period_start=today - datetime.timedelta(days=10), period_end=today,
    )
    assert snapshot.bill_count == 1
    assert snapshot.total_billed_amount == 10000.0
    assert snapshot.total_paid_amount == 6000.0
    assert snapshot.total_outstanding_amount == 4000.0
