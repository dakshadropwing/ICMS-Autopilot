"""Side-by-side vendor comparison + explicit confirmation (builds on UX-119 manual assignment and
UX-115 exact vendor/service selection from dynamic rate cards)."""
import datetime
import json
import uuid
from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.models.audit_log import AuditLog
from app.models.delivery_partner import DeliveryPartner, PartnerRateSlab, PartnerZone
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.schemas.pricing import CourierOption
from app.services import vendor_comparison_service as vcs
from app.services.vendor_assignment_service import PENDING_COURIER_NAME

CALC = "app.services.vendor_comparison_service.calculate_pricing"


def _opt(code, service, cost, days, *, zone="5", fuel=0.0, approval=False, name=None):
    return CourierOption(
        courier_name=name or code.title(), carrier_code=code, courier_code=code, service_name=service,
        estimated_days=days, zone=zone, zone_country="united kingdom" if zone else None,
        actual_weight=1.0, volumetric_weight=1.0, chargeable_weight=1.0,
        base_rate=cost, fuel_surcharge=fuel, total_before_gst=cost * 1.5, gst=10.0, total=cost * 1.8,
        service_tier="EXPRESS", requires_ceo_approval=approval,
    )


def _quote(*options):
    return SimpleNamespace(options=list(options), chargeable_weight=1.0)


def _partner(db, code, name=None, active=True, slab_updated=None):
    p = db.query(DeliveryPartner).filter(DeliveryPartner.code == code).first()
    if p is None:
        p = DeliveryPartner(code=code, name=name or code.title(), is_active=active, pricing_mode="RATE_CARD")
        db.add(p)
    else:
        p.is_active = active
    db.commit()
    if slab_updated is not None:
        db.query(PartnerRateSlab).filter(PartnerRateSlab.partner_code == code).delete()
        db.add(PartnerRateSlab(partner_code=code, zone="5", category="PARCEL", service="", from_weight_kg=0.0,
                               upto_weight_kg=10.0, rate=1000.0, rate_basis="FLAT", is_active=True,
                               updated_at=slab_updated))
        db.commit()
    return p


def _shipment(db, customer_id, status="weight_verified", **kw):
    awb = f"CMP-{uuid.uuid4().hex[:8].upper()}"
    s = Shipment(
        tenant_id=1, booking_number=awb, awb_number=awb, customer_id=customer_id,
        sender_name="S", sender_phone="+919840011223", sender_address="10 Guindy Industrial Estate",
        sender_city="Chennai", sender_pincode="600032",
        receiver_name="R", receiver_phone="+447700900123", receiver_address="10 Downing Street",
        receiver_city="London", receiver_pincode="SW1A 2AA", receiver_country="United Kingdom",
        actual_weight=1.0, chargeable_weight=1.0, status=status, payment_status="paid",
        payment_mode="prepaid_online", balance_due=0.0, courier_name=PENDING_COURIER_NAME,
        carrier_assignment_status="pending_admin_approval", **kw,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _by_code(data, code, service=None):
    return next(o for o in data["options"] if o["carrier_code"] == code and (service is None or o["service_name"] == service))


def _audit(db, s):
    db.expire_all()
    return db.query(AuditLog).filter(AuditLog.entity_id == str(s.id), AuditLog.action == "CARRIER_ASSIGNMENT").all()


# ── comparison fields and labels ─────────────────────────────────────────────

def test_multiple_vendors_are_compared_side_by_side_with_their_sources(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB", "CMPC"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express Worldwide", 1000, "3-5 Business Days", fuel=100),
        _opt("CMPB", "Economy Select", 800, "6-8 Business Days"),
        _opt("CMPC", "Priority", 1200, "2-3 Business Days"),
    )):
        r = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    assert r.status_code == 200, r.text
    data = r.json()
    assert [o["carrier_code"] for o in data["options"]] == ["CMPB", "CMPA", "CMPC"]  # cheapest first
    a = _by_code(data, "CMPA")
    assert a["vendor_cost"] == 1100.0 and a["fuel_surcharge"] == 100.0           # base + vendor fuel
    assert a["transit"] == "3-5 Business Days" and a["transit_max_days"] == 5
    assert a["coverage"] == "Zone 5 (united kingdom)"
    assert a["service_name"] == "Express Worldwide" and a["service_tier"] == "EXPRESS"
    assert a["customer_total"] == pytest.approx(1800.0)
    assert data["assignable"] is True and data["current"]["carrier_code"] is None
    # Read-only: nothing was assigned by looking.
    db.refresh(s)
    assert s.carrier_code is None and s.courier_name == PENDING_COURIER_NAME


def test_lowest_cost_and_fastest_labels_follow_the_data(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB", "CMPC"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express", 1000, "3-5 Business Days"),
        _opt("CMPB", "Economy", 800, "6-8 Business Days"),
        _opt("CMPC", "Priority", 1200, "2-3 Business Days"),
    )):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    assert _by_code(data, "CMPB")["labels"] == ["lowest_cost"]
    assert _by_code(data, "CMPC")["labels"] == ["fastest"]
    assert _by_code(data, "CMPA")["labels"] == []


def test_recommendation_is_lowest_cost_among_complete_options_and_explains_why(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB", "CMPC", "CMPD"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express", 1000, "3-5 Business Days"),
        _opt("CMPB", "Saver", 700, ""),                                     # cheapest but no transit data
        _opt("CMPC", "Cheap", 600, "5-7 Business Days", approval=True),     # cheapest but needs approval
        _opt("CMPD", "Priority", 1200, "2-3 Business Days"),
    )):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    rec = [o for o in data["options"] if o["recommended"]]
    assert [o["carrier_code"] for o in rec] == ["CMPA"]
    assert data["recommended_key"] == {"carrier_code": "CMPA", "service_name": "Express"}
    basis = rec[0]["recommendation_basis"]
    assert "lowest vendor cost" in basis and "2 options" in basis and "2 option(s)" in basis
    assert "nothing is assigned until you confirm" in basis
    # The genuinely cheapest costed options still get the factual label, just not the recommendation.
    assert "lowest_cost" in _by_code(data, "CMPC")["labels"]
    assert not _by_code(data, "CMPB")["recommended"] and not _by_code(data, "CMPC")["recommended"]


def test_no_labels_or_recommendation_when_data_cannot_support_them(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    # Identical cost and speed: nothing stands out, so nothing is labelled or recommended.
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express", 900, "3-5 Business Days"), _opt("CMPB", "Express", 900, "3-5 Business Days"),
    )):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    assert all(o["labels"] == [] and not o["recommended"] for o in data["options"])
    assert data["recommended_key"] is None
    # A single option is never "the lowest" or "recommended" — there is nothing to compare it with.
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    assert data["options"][0]["labels"] == [] and data["recommended_key"] is None


def test_missing_comparison_data_is_unavailable_not_estimated(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 0.0, "", zone=None))):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    o = data["options"][0]
    assert o["vendor_cost"] is None and o["transit"] is None and o["coverage"] is None
    assert o["transit_min_days"] is None and o["rate_as_of"] is None and o["rate_age_days"] is None
    assert set(o["missing"]) == {"price", "transit", "coverage", "rate date"}
    assert o["labels"] == [] and o["recommended"] is False


def test_restrictions_come_from_vendor_and_margin_data_only(client, make_user, db):
    admin = make_user(role="admin")
    p = _partner(db, "CMPA")
    p.min_chargeable_weight_kg = 2.0
    db.commit()
    _partner(db, "CMPB")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express", 900, "3-5 Business Days", approval=True), _opt("CMPB", "Express", 950, "3-5 Business Days"),
    )):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    restr = _by_code(data, "CMPA")["restrictions"]
    assert any("CEO approval" in r for r in restr) and any("Minimum chargeable weight 2 kg" in r for r in restr)
    assert _by_code(data, "CMPB")["restrictions"] == []


def test_stale_rate_cards_are_flagged_with_their_real_age(client, make_user, db):
    admin = make_user(role="admin")
    old = datetime.datetime.utcnow() - datetime.timedelta(days=vcs.RATE_STALE_DAYS + 40)
    _partner(db, "CMPOLD", slab_updated=old)
    _partner(db, "CMPNEW", slab_updated=datetime.datetime.utcnow() - datetime.timedelta(days=3))
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(
        _opt("CMPOLD", "Express", 700, "3-5 Business Days"), _opt("CMPNEW", "Express", 900, "3-5 Business Days"),
    )):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    old_o, new_o = _by_code(data, "CMPOLD"), _by_code(data, "CMPNEW")
    assert old_o["rate_stale"] is True and old_o["rate_age_days"] >= vcs.RATE_STALE_DAYS + 40
    assert new_o["rate_stale"] is False and new_o["rate_age_days"] == 3
    # A stale card is never recommended even if it is cheapest; here that leaves no eligible pair.
    assert data["recommended_key"] is None


def test_vendors_without_a_rate_are_listed_as_unavailable(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    _partner(db, "CMPNORATE", "No Rate Vendor")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        data = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
    gone = {v["carrier_code"]: v for v in data["unavailable_vendors"]}
    assert "CMPNORATE" in gone and "No rate" in gone["CMPNORATE"]["reason"]
    assert "CMPA" not in gone


def test_empty_result_and_engine_error_are_distinct_and_graceful(client, make_user, db):
    admin = make_user(role="admin")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote()):
        r = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    assert r.status_code == 200 and r.json()["options"] == [] and r.json()["recommended_key"] is None
    with patch(CALC, side_effect=RuntimeError("rate store down")):
        r = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    assert r.status_code == 503 and "Try again" in r.json()["detail"]
    db.refresh(s)
    assert s.carrier_code is None


def test_comparison_uses_real_rate_cards_end_to_end(client, make_user, db):
    admin = make_user(role="admin")
    hub_unused = None  # noqa: F841 - comparison does not depend on hub routing
    for code, rate, days in (("CMPRCA", 900.0, "3-5 Business Days"), ("CMPRCB", 1500.0, "2-3 Business Days")):
        p = _partner(db, code, active=True)
        p.estimated_days, p.default_service = days, "Express"
        db.add(PartnerZone(partner_code=code, match_type="COUNTRY", match_value="united kingdom", zone="5", is_active=True))
        db.add(PartnerRateSlab(partner_code=code, zone="5", category="PARCEL", service="", from_weight_kg=0.0,
                               upto_weight_kg=10.0, rate=rate, rate_basis="FLAT", is_active=True))
    db.commit()
    s = _shipment(db, admin["user_id"])
    r = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    assert r.status_code == 200, r.text
    data = r.json()
    a, b = _by_code(data, "CMPRCA"), _by_code(data, "CMPRCB")
    assert a["vendor_cost"] == 900.0 and b["vendor_cost"] == 1500.0
    assert a["transit"] == "3-5 Business Days" and "lowest_cost" in a["labels"] and "fastest" in b["labels"]
    assert a["rate_as_of"] is not None and a["coverage"].startswith("Zone 5")


# ── manual confirmation, persistence, downstream ─────────────────────────────

def _confirm(client, headers, s, code, service, **extra):
    return client.post(f"/api/shipments/{s.id}/confirm-vendor", headers=headers,
                       json={"carrier_code": code, "service_name": service, **extra})


def test_confirming_persists_exact_vendor_and_service_with_status_and_audit(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"], status="weight_verified")
    with patch(CALC, return_value=_quote(
        _opt("CMPA", "Express Worldwide", 1000, "3-5 Business Days"), _opt("CMPB", "Economy Select", 800, "6-8 Business Days"),
    )):
        r = _confirm(client, admin["headers"], s, "cmpa", "Express Worldwide", reviewed_vendor_cost=1000.0)
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["carrier_code"], body["courier_name"], body["service_name"], body["service_tier"]) == \
        ("CMPA", "Cmpa", "Express Worldwide", "EXPRESS")
    assert body["carrier_assignment_status"] == "admin_assigned" and body["status"] == "vendor_allocated"
    db.refresh(s)
    assert s.carrier_code == "CMPA" and s.service_name == "Express Worldwide"
    (entry,) = _audit(db, s)
    new = json.loads(entry.new_value)
    assert entry.actor_id == admin["user_id"]
    assert new["carrier_code"] == "CMPA" and new["service_name"] == "Express Worldwide"
    assert new["source"] == "vendor-comparison" and new["selected_vendor_cost"] == 1000.0
    assert new["options_compared"] == 2 and new["was_recommended"] is False
    assert json.loads(entry.old_value)["service_name"] is None


def test_operations_confirm_but_other_roles_cannot_compare_or_confirm(client, make_user, db):
    ops = make_user(role="operations")
    _partner(db, "CMPA")
    s = _shipment(db, ops["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        assert _confirm(client, ops["headers"], s, "CMPA", "Express").status_code == 200
        for role in ("finance", "customer", "pickup_executive", "crm"):
            actor = make_user(role=role)
            assert client.get(f"/api/shipments/{s.id}/vendor-options", headers=actor["headers"]).status_code in (401, 403)
            assert _confirm(client, actor["headers"], s, "CMPA", "Express").status_code in (401, 403)


def test_confirm_rejects_vendor_or_service_not_in_current_rate_cards(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        wrong_service = _confirm(client, admin["headers"], s, "CMPA", "Some Other Service")
        no_offer = _confirm(client, admin["headers"], s, "CMPB", "Express")
        unknown = _confirm(client, admin["headers"], s, "NOPE", "Express")
    assert wrong_service.status_code == 409 and no_offer.status_code == 409 and unknown.status_code == 422
    db.refresh(s)
    assert s.carrier_code is None and s.service_name is None and _audit(db, s) == []


def test_changed_rate_since_review_is_reported_and_nothing_changes(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 1300, "3-5 Business Days"))):
        r = _confirm(client, admin["headers"], s, "CMPA", "Express", reviewed_vendor_cost=900.0)
    assert r.status_code == 409 and "900.00 to 1300.00" in r.json()["detail"]
    db.refresh(s)
    assert s.carrier_code is None and _audit(db, s) == []


def test_stale_rate_requires_explicit_acknowledgement(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPOLD", slab_updated=datetime.datetime.utcnow() - datetime.timedelta(days=vcs.RATE_STALE_DAYS + 5))
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPOLD", "Express", 900, "3-5 Business Days"))):
        blocked = _confirm(client, admin["headers"], s, "CMPOLD", "Express")
        ok = _confirm(client, admin["headers"], s, "CMPOLD", "Express", acknowledge_stale=True)
    assert blocked.status_code == 409 and "days ago" in blocked.json()["detail"]
    assert ok.status_code == 200
    (entry,) = _audit(db, s)
    assert json.loads(entry.new_value)["rate_stale_acknowledged"] is True


def test_failed_recheck_keeps_the_existing_selection(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        assert _confirm(client, admin["headers"], s, "CMPA", "Express").status_code == 200
    with patch(CALC, side_effect=RuntimeError("vendor API timeout")):
        r = _confirm(client, admin["headers"], s, "CMPB", "Economy")
        view = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    assert r.status_code == 503 and "Nothing was changed" in r.json()["detail"]
    assert view.status_code == 503
    db.refresh(s)
    assert (s.carrier_code, s.service_name) == ("CMPA", "Express")
    assert len(_audit(db, s)) == 1


def test_reassigning_replaces_vendor_and_service_together(client, make_user, db):
    admin = make_user(role="admin")
    for code in ("CMPA", "CMPB"):
        _partner(db, code)
    s = _shipment(db, admin["user_id"])
    options = _quote(_opt("CMPA", "Express", 900, "3-5 Business Days"), _opt("CMPB", "Economy", 800, "6-8 Business Days"))
    with patch(CALC, return_value=options):
        assert _confirm(client, admin["headers"], s, "CMPA", "Express").status_code == 200
        view = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
        assert view["current"] == {"carrier_code": "CMPA", "courier_name": "Cmpa", "service_name": "Express"}
        assert _confirm(client, admin["headers"], s, "CMPB", "Economy").status_code == 200
    db.refresh(s)
    assert (s.carrier_code, s.service_name, s.service_tier) == ("CMPB", "Economy", "EXPRESS")
    assert len(_audit(db, s)) == 2


def test_handed_over_shipment_cannot_be_reassigned_and_is_not_assignable(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    s = _shipment(db, admin["user_id"], status="dispatched")
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        view = client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"]).json()
        r = _confirm(client, admin["headers"], s, "CMPA", "Express")
    assert view["assignable"] is False and r.status_code == 409


def test_dispatch_and_booking_use_the_confirmed_vendor_and_service(client, make_user, db):
    admin = make_user(role="admin")
    hub = Hub(tenant_id=1, name="CMPH", code=uuid.uuid4().hex[:5], is_active=True)
    db.add(hub)
    db.commit()
    for code, name in (("DHL", "DHL Express"), ("FEDEX", "FedEx")):
        _partner(db, code, name)
    s = _shipment(db, admin["user_id"], status="received_hub", hub_id=hub.id)
    with patch(CALC, return_value=_quote(
        _opt("DHL", "Express Worldwide", 1000, "3-5 Business Days", name="DHL Express"),
        _opt("FEDEX", "International Economy", 800, "6-8 Business Days", name="FedEx"),
    )):
        assert _confirm(client, admin["headers"], s, "DHL", "Express Worldwide").status_code == 200
    with patch("app.carriers.registry.carrier_registry.create_shipment_with_fallback") as booking:
        resp = booking.return_value
        resp.success, resp.carrier_awb, resp.carrier_code = True, "DHL123", "dhl"
        resp.service_name, resp.carrier_shipment_id, resp.status = "Express Worldwide", "c1", "allocated"
        resp.label_format, resp.label_url, resp.raw_response = "pdf", None, None
        client.post("/api/manifest/dispatch", headers=admin["headers"], json={
            "shipment_ids": [s.id], "carrier_code": "FEDEX", "manifest_no": f"M-{uuid.uuid4().hex[:6]}", "hub_id": hub.id})
    assert booking.call_count == 1
    kwargs = booking.call_args.kwargs
    assert kwargs["carrier_code"] == "dhl" and kwargs["fallback_to_shiprocket"] is False
    assert kwargs["request"].service_code == "Express Worldwide"   # the exact service that was confirmed


# ── compatibility with UX-119 / UX-115 ───────────────────────────────────────

def test_ux119_booking_still_leaves_vendor_unassigned_and_comparison_does_not_assign(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    s = _shipment(db, admin["user_id"])
    with patch(CALC, return_value=_quote(_opt("CMPA", "Express", 900, "3-5 Business Days"))):
        for _ in range(3):
            client.get(f"/api/shipments/{s.id}/vendor-options", headers=admin["headers"])
    db.refresh(s)
    assert s.carrier_code is None and s.carrier_assignment_status == "pending_admin_approval"
    assert _audit(db, s) == []


def test_ux115_comparison_options_are_the_same_vendor_service_pairs_select_courier_option_honours(db):
    from app.services.pricing_service import select_courier_option
    options = [_opt("CMPA", "Express", 900, "3-5 Business Days"), _opt("CMPA", "Economy", 700, "6-8 Business Days"),
               _opt("CMPB", "Express", 600, "3-5 Business Days")]
    for o in options:
        chosen, matched = select_courier_option(options, carrier_code=o.carrier_code, service_name=o.service_name)
        assert matched and chosen is o
    # An unoffered pair is not substituted by another vendor.
    assert select_courier_option(options, carrier_code="CMPB", service_name="Economy") == (None, False)


def test_legacy_assign_carrier_endpoint_still_works(client, make_user, db):
    admin = make_user(role="admin")
    _partner(db, "CMPA")
    s = _shipment(db, admin["user_id"])
    r = client.post(f"/api/shipments/{s.id}/assign-carrier", json={"carrier_code": "CMPA"}, headers=admin["headers"])
    assert r.status_code == 200 and r.json()["carrier_code"] == "CMPA"
