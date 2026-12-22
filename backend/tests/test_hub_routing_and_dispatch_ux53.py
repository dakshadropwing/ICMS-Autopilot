"""
Test Suite for UX-53:
[M14-OPS] Hub Routing by Pincode, Fallback Proximity Rider Assignment & Hub Manager Dispatch Workflow.

Acceptance Criteria (Gherkin):
1. Scenario: Shipment successfully mapped to hub by serviceable pincode
   Given a customer books a shipment with pickup pincode "600001"
   And Hub "Chennai North" has serviceable pincodes including "600001"
   When the routing engine evaluates the shipment
   Then the shipment's hub_id is set to "Chennai North"
   And a tracking event "HUB_ALLOCATED" is recorded

2. Scenario: Fallback proximity rider assignment when no hub covers pincode
   Given a customer books a shipment with pickup pincode "641001"
   And no active hub has "641001" in its serviceable pincodes
   When the routing engine evaluates the shipment
   Then the system bypasses hub allocation
   And locates the nearest on-duty pickup executive by geographic coordinates
   And assigns the shipment directly to that rider with status "pickup_assigned"

3. Scenario: Hub Manager manual assignment workflow
   Given a shipment assigned to Hub "Chennai Central" with dispatch_mode "manual"
   When the Hub Manager views the hub queue and assigns rider "Rider-A"
   Then the shipment's assigned_rider_id is updated to "Rider-A"
   And status advances to "pickup_assigned" with SMS notification dispatched

4. Scenario: Hub bulk auto-dispatch trigger
   Given multiple unassigned shipments routed to an automated hub
   When the Hub Manager triggers bulk auto-dispatch
   Then shipments are distributed across on-duty riders based on workload and proximity
"""
import pytest
import datetime
from app.models.hub import Hub
from app.models.user import User
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.models.kyc import KYCDocument
from app.services.shipment_service import (
    route_shipment_to_hub,
    assign_rider_proximity_fallback,
    assign_rider_for_hub,
    auto_assign_pickup,
)


@pytest.fixture(autouse=True)
def clean_hubs_and_users(db):
    """Ensure clean slate for hubs and users across tests."""
    def _cleanup():
        try:
            from app.models.hub_operations import (
                HubDispatchHall,
                HubDispatchLane,
                HubHandover,
                HubHandoverItem,
                HubInventoryRecord,
                HubInventoryScan,
                HubMergeLog,
                HubStaffShift,
            )
            from app.models.manifest import Manifest, ManifestItem

            db.query(ManifestItem).delete()
            db.query(Manifest).delete()
            db.query(HubHandoverItem).delete()
            db.query(HubHandover).delete()
            db.query(HubInventoryScan).delete()
            db.query(HubInventoryRecord).delete()
            db.query(HubDispatchLane).delete()
            db.query(HubDispatchHall).delete()
            db.query(HubStaffShift).delete()
            db.query(HubMergeLog).delete()
            db.query(TrackingEvent).delete()
            db.query(Shipment).delete()
            db.query(User).filter(User.hub_id.isnot(None)).update({"hub_id": None})
            db.query(User).filter(User.email.like("%@uniex.test")).delete()
            db.query(Hub).delete()
            db.commit()
        except Exception:
            db.rollback()

    _cleanup()
    yield
    _cleanup()


def _approve_kyc(db, user_id: int):
    kyc = db.query(KYCDocument).filter(KYCDocument.user_id == user_id).first()
    if not kyc:
        kyc = KYCDocument(
            user_id=user_id,
            doc_type="aadhaar",
            file_url="https://storage.uniex.test/kyc/test.pdf",
            status="approved",
            is_superseded=False,
        )
        db.add(kyc)
    else:
        kyc.status = "approved"
    db.commit()


def test_scenario_1_pincode_to_hub_routing(db, make_user):
    """Scenario 1: Shipment successfully mapped to hub by serviceable pincode."""
    # Seed Hub "Chennai North"
    hub_north = Hub(
        tenant_id=1,
        code="HUB-CHN-NORTH",
        name="Chennai North",
        city="Chennai",
        state="Tamil Nadu",
        pincode="600001",
        serviceable_pincodes="600001, 600002, 600003, 600012",
        latitude=13.1000,
        longitude=80.2800,
        dispatch_mode="automated",
        is_active=True,
    )
    db.add(hub_north)
    db.commit()
    db.refresh(hub_north)

    customer = make_user(role="customer")
    _approve_kyc(db, customer["user_id"])

    # Create shipment with sender pincode "600001"
    shipment = Shipment(
        tenant_id=1,
        customer_id=customer["user_id"],
        booking_number="BK-TEST-UX53-01",
        sender_name="Sender Chennai",
        sender_phone="+919876543210",
        sender_address="12 Rajaji Salai",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        sender_address_pending=False,
        receiver_name="Receiver UK",
        receiver_phone="+447123456789",
        receiver_address="10 Downing St",
        receiver_city="London",
        receiver_country="United Kingdom",
        receiver_pincode="SW1A 2AA",
        receiver_address_pending=False,
        actual_weight=2.0,
        chargeable_weight=2.0,
        payment_mode="pay_on_pickup",
        payment_status="pending",
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # When routing engine evaluates the shipment
    matched_hub = route_shipment_to_hub(db, shipment)
    db.commit()
    db.refresh(shipment)

    # Then shipment's hub_id is set to "Chennai North"
    assert matched_hub is not None
    assert matched_hub.id == hub_north.id
    assert shipment.hub_id == hub_north.id

    # And a tracking event "HUB_ALLOCATED" is recorded
    event = (
        db.query(TrackingEvent)
        .filter(
            TrackingEvent.shipment_id == shipment.id,
            TrackingEvent.title == "HUB_ALLOCATED",
        )
        .first()
    )
    assert event is not None
    assert "Chennai North" in event.description
    assert "600001" in event.description


def test_scenario_2_fallback_proximity_rider_assignment(db, make_user):
    """Scenario 2: Fallback proximity rider assignment when no hub covers pincode."""
    # Hub exists in Chennai, but only covers 600001-600005
    hub_chennai = Hub(
        tenant_id=1,
        code="HUB-CHN-CENTRAL",
        name="Chennai Central",
        city="Chennai",
        state="Tamil Nadu",
        pincode="600001",
        serviceable_pincodes="600001, 600002, 600003, 600004, 600005",
        latitude=13.0827,
        longitude=80.2707,
        dispatch_mode="automated",
        is_active=True,
    )
    db.add(hub_chennai)

    # Seed on-duty pickup executive near Coimbatore coordinates (11.0168, 76.9558)
    coimbatore_rider = User(
        tenant_id=1,
        email="cbe.rider@uniex.test",
        full_name="Coimbatore Proximity Rider",
        phone="+919876543999",
        hashed_password="dummy_hash_pass",
        role="pickup_executive",
        hub_id=None,  # Roaming/floating rider
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        current_lat=11.0200,
        current_lng=76.9600,
    )
    # Seed distant rider in Chennai
    chennai_rider = User(
        tenant_id=1,
        email="chn.rider.distant@uniex.test",
        full_name="Chennai Distant Rider",
        phone="+919876543888",
        hashed_password="dummy_hash_pass",
        role="pickup_executive",
        hub_id=hub_chennai.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        current_lat=13.0850,
        current_lng=80.2720,
    )
    db.add(coimbatore_rider)
    db.add(chennai_rider)
    db.commit()

    customer = make_user(role="customer")
    _approve_kyc(db, customer["user_id"])

    # Shipment with pickup pincode "641001" (Coimbatore)
    shipment = Shipment(
        tenant_id=1,
        customer_id=customer["user_id"],
        booking_number="BK-TEST-UX53-02",
        sender_name="Coimbatore Cotton Mills",
        sender_phone="+919876543210",
        sender_address="Avanashi Road",
        sender_city="Coimbatore",
        sender_state="Tamil Nadu",
        sender_pincode="641001",
        sender_lat=11.0168,
        sender_lng=76.9558,
        sender_address_pending=False,
        receiver_name="Receiver US",
        receiver_phone="+14155552671",
        receiver_address="500 Howard St",
        receiver_city="San Francisco",
        receiver_country="United States",
        receiver_pincode="94105",
        receiver_address_pending=False,
        actual_weight=3.5,
        chargeable_weight=3.5,
        payment_mode="pay_on_pickup",
        payment_status="pending",
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # When the routing engine evaluates the shipment
    assigned_rider = auto_assign_pickup(db, shipment)
    db.commit()
    db.refresh(shipment)

    # Then system bypasses hub allocation (hub_id is None)
    assert shipment.hub_id is None

    # And locates nearest on-duty pickup executive by geographic coordinates
    assert assigned_rider is not None
    assert assigned_rider.id == coimbatore_rider.id
    assert shipment.assigned_rider_id == coimbatore_rider.id

    # And assigns shipment directly to that rider with status "pickup_assigned"
    assert shipment.status == "pickup_assigned"
    assert shipment.assignment_pending_reason is None

    # Verify tracking event
    events = db.query(TrackingEvent).filter(TrackingEvent.shipment_id == shipment.id).all()
    titles = [e.title for e in events]
    assert "Pickup Executive Assigned" in titles


def test_scenario_3_hub_manager_manual_assignment_workflow(db, client, make_user):
    """Scenario 3: Hub Manager manual assignment workflow."""
    # Seed Hub "Chennai Central" with dispatch_mode = "manual"
    hub_central = Hub(
        tenant_id=1,
        code="HUB-CHN-MANUAL",
        name="Chennai Central",
        city="Chennai",
        state="Tamil Nadu",
        pincode="600001",
        serviceable_pincodes="600001, 600002",
        latitude=13.0827,
        longitude=80.2707,
        dispatch_mode="manual",
        is_active=True,
    )
    db.add(hub_central)
    db.commit()
    db.refresh(hub_central)

    # Create Hub Manager and Rider A
    hub_manager = make_user(role="hub_manager")
    mgr_user = db.query(User).filter(User.id == hub_manager["user_id"]).first()
    mgr_user.hub_id = hub_central.id
    db.commit()

    rider_a = User(
        tenant_id=1,
        email="rider.a@uniex.test",
        full_name="Rider-A",
        phone="+919876543111",
        hashed_password="dummy_hash_pass",
        role="pickup_executive",
        hub_id=hub_central.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        current_lat=13.0830,
        current_lng=80.2710,
    )
    db.add(rider_a)
    db.commit()
    db.refresh(rider_a)

    customer = make_user(role="customer")
    _approve_kyc(db, customer["user_id"])

    # Shipment booked under 600001
    shipment = Shipment(
        tenant_id=1,
        customer_id=customer["user_id"],
        booking_number="BK-TEST-UX53-03",
        sender_name="Sender Manual Mode",
        sender_phone="+919876543210",
        sender_address="Poonamallee High Rd",
        sender_city="Chennai",
        sender_state="Tamil Nadu",
        sender_pincode="600001",
        sender_address_pending=False,
        receiver_name="Receiver UAE",
        receiver_phone="+971501234567",
        receiver_address="Al Barsha 1",
        receiver_city="Dubai",
        receiver_country="United Arab Emirates",
        receiver_pincode="00000",
        receiver_address_pending=False,
        actual_weight=1.0,
        chargeable_weight=1.0,
        payment_mode="cash_on_pickup",
        payment_status="pending",
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # When auto_assign_pickup runs on manual hub:
    result = auto_assign_pickup(db, shipment)
    db.commit()
    db.refresh(shipment)

    # Shipment is allocated to hub, but sits in unassigned queue (no rider assigned)
    assert result is None
    assert shipment.hub_id == hub_central.id
    assert shipment.assigned_rider_id is None
    assert shipment.status == "booked"
    assert "Awaiting Hub Manager manual rider assignment" in (shipment.assignment_pending_reason or "")

    # When Hub Manager views unassigned queue
    queue_resp = client.get(
        f"/api/hubs/{hub_central.id}/queue/unassigned",
        headers=hub_manager["headers"],
    )
    assert queue_resp.status_code == 200, queue_resp.text
    queue_data = queue_resp.json()
    assert any(s["id"] == shipment.id for s in queue_data)

    # When Hub Manager assigns rider "Rider-A"
    assign_resp = client.post(
        f"/api/hubs/{hub_central.id}/shipments/assign",
        headers=hub_manager["headers"],
        json={
            "shipment_id": shipment.id,
            "rider_id": rider_a.id,
        },
    )
    assert assign_resp.status_code == 200, assign_resp.text
    assigned_data = assign_resp.json()

    # Then shipment's assigned_rider_id is updated to "Rider-A"
    assert assigned_data["assigned_rider_id"] == rider_a.id
    # And status advances to "pickup_assigned"
    assert assigned_data["status"] == "pickup_assigned"

    # Verify database state and tracking event
    db.refresh(shipment)
    assert shipment.assigned_rider_id == rider_a.id
    assert shipment.status == "pickup_assigned"

    event = (
        db.query(TrackingEvent)
        .filter(
            TrackingEvent.shipment_id == shipment.id,
            TrackingEvent.title == "Pickup Executive Assigned",
        )
        .order_by(TrackingEvent.id.desc())
        .first()
    )
    assert event is not None
    assert "Rider-A" in event.description


def test_scenario_4_bulk_auto_dispatch(db, client, make_user):
    """Scenario 4: Bulk auto-dispatch across multiple unassigned shipments in an automated hub."""
    hub = Hub(
        tenant_id=1,
        code="HUB-CHN-AUTO",
        name="Chennai Automated Hub",
        city="Chennai",
        state="Tamil Nadu",
        pincode="600001",
        serviceable_pincodes="600001, 600002",
        latitude=13.0827,
        longitude=80.2707,
        dispatch_mode="automated",
        is_active=True,
    )
    db.add(hub)
    db.commit()
    db.refresh(hub)

    hub_manager = make_user(role="hub_manager")
    mgr_user = db.query(User).filter(User.id == hub_manager["user_id"]).first()
    mgr_user.hub_id = hub.id
    db.commit()

    rider_1 = User(
        tenant_id=1,
        email="bulk.rider1@uniex.test",
        full_name="Bulk Rider 1",
        phone="+919876543121",
        hashed_password="dummy_hash_pass",
        role="pickup_executive",
        hub_id=hub.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        current_lat=13.0830,
        current_lng=80.2710,
    )
    rider_2 = User(
        tenant_id=1,
        email="bulk.rider2@uniex.test",
        full_name="Bulk Rider 2",
        phone="+919876543122",
        hashed_password="dummy_hash_pass",
        role="pickup_executive",
        hub_id=hub.id,
        is_active=True,
        is_on_duty=True,
        is_verified=True,
        current_lat=13.0840,
        current_lng=80.2720,
    )
    db.add(rider_1)
    db.add(rider_2)
    db.commit()

    customer = make_user(role="customer")
    _approve_kyc(db, customer["user_id"])

    # Create 3 unassigned shipments routed to this hub
    shipments = []
    for i in range(3):
        s = Shipment(
            tenant_id=1,
            customer_id=customer["user_id"],
            booking_number=f"BK-BULK-AUTO-{i}",
            sender_name=f"Sender Bulk {i}",
            sender_phone="+919876543210",
            sender_address=f"Street {i}",
            sender_city="Chennai",
            sender_state="Tamil Nadu",
            sender_pincode="600001",
            sender_address_pending=False,
            receiver_name="Receiver UK",
            receiver_phone="+447123456789",
            receiver_address="10 Downing St",
            receiver_city="London",
            receiver_country="United Kingdom",
            receiver_pincode="SW1A 2AA",
            receiver_address_pending=False,
            actual_weight=1.5,
            chargeable_weight=1.5,
            payment_mode="cash_on_pickup",
            payment_status="pending",
            hub_id=hub.id,
            status="booked",
        )
        db.add(s)
        shipments.append(s)
    db.commit()

    # Trigger bulk auto-dispatch via API
    resp = client.post(
        f"/api/hubs/{hub.id}/auto-dispatch",
        headers=hub_manager["headers"],
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()

    assert data["hub_id"] == hub.id
    assert data["total_evaluated"] == 3
    assert data["assigned_count"] == 3
    assert data["pending_count"] == 0

    # Verify all 3 shipments are now pickup_assigned and have riders
    for s in shipments:
        db.refresh(s)
        assert s.status == "pickup_assigned"
        assert s.assigned_rider_id in (rider_1.id, rider_2.id)


def test_scenario_5_no_hub_and_no_riders_graceful_pending(db, make_user):
    """Scenario 5: No hub covers pincode and no on-duty riders available anywhere."""
    # Ensure all pickup executives are off-duty for this test scenario
    db.query(User).filter(User.role == "pickup_executive").update({"is_on_duty": False})
    db.commit()

    customer = make_user(role="customer")
    _approve_kyc(db, customer["user_id"])

    # Off-grid shipment with no hubs configured for that pincode
    shipment = Shipment(
        tenant_id=1,
        customer_id=customer["user_id"],
        booking_number="BK-OFFGRID-01",
        sender_name="Offgrid Sender",
        sender_phone="+919876543210",
        sender_address="Remote Valley",
        sender_city="Leh",
        sender_state="Ladakh",
        sender_pincode="194101",
        sender_address_pending=False,
        receiver_name="Receiver US",
        receiver_phone="+14155552671",
        receiver_address="1 Market St",
        receiver_city="San Francisco",
        receiver_country="United States",
        receiver_pincode="94105",
        receiver_address_pending=False,
        actual_weight=2.0,
        chargeable_weight=2.0,
        payment_mode="pay_on_pickup",
        payment_status="pending",
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    # Auto assign when no riders are on duty
    result = auto_assign_pickup(db, shipment)
    db.commit()
    db.refresh(shipment)

    assert result is None
    assert shipment.hub_id is None
    assert shipment.assigned_rider_id is None
    assert shipment.status == "booked"
    assert "No hub covers pincode and no nearby riders available" in (shipment.assignment_pending_reason or "")
