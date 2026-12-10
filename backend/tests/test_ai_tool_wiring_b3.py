"""Verification tests for Priority 2 B-3: AI tool wiring to Standard services and tenant scoping."""
import asyncio
import os
import uuid
from unittest.mock import AsyncMock, patch

from app.ai.agents.pickup_conversation_agent import PickupConversationAgent
from app.ai.tools.payment_tools import create_payment_order, get_wallet_balance
from app.ai.tools.pricing_tools import (
    calculate_shipping_quote,
    calculate_shipping_rates,
    get_pricing_quote,
)
from app.ai.tools.quotation_tools import create_shipment_quotation
from app.ai.tools.registry import tool_registry
from app.ai.tools.serviceability_tools import check_pincode_serviceability
from app.ai.tools.shipment_tools import get_shipment_details
from app.ai.tools.transit_tools import estimate_transit_time
from app.core.security import get_password_hash
from app.models.lane_rate import DestinationLane, LaneCountry
from app.models.pricing_rule import PricingConfig
from app.models.shipment import Shipment
from app.models.user import User


def test_no_dead_registered_tools():
    """Every registered AI tool is referenced by an agent, service, or API module."""
    backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    texts = []
    for root in ("app/ai/agents", "app/services", "app/api"):
        root_path = os.path.join(backend_dir, root)
        for dirpath, _, files in os.walk(root_path):
            for fname in files:
                if fname.endswith(".py"):
                    with open(os.path.join(dirpath, fname), encoding="utf-8") as fh:
                        texts.append(fh.read())
    corpus = "\n".join(texts)

    unreferenced = [name for name in sorted(tool_registry._tools) if name not in corpus]
    assert unreferenced == [], f"Unwired registered AI tools: {unreferenced}"


def test_pricing_tools_forward_tenant_id_to_standard_service():
    """calculate_shipping_rates, calculate_shipping_quote, and get_pricing_quote pass tenant_id to pricing_service."""
    with patch("app.ai.tools.pricing_tools.calculate_pricing") as mock_calc, \
         patch("app.ai.tools.pricing_tools.build_admin_breakdown", return_value=[]) as mock_bd, \
         patch("app.ai.tools.pricing_tools.calculate_pricing_for_customer") as mock_cust:

        from app.schemas.pricing import PricingResponse

        mock_resp = PricingResponse(
            destination_country="United States",
            actual_weight=2.0,
            volumetric_weight=0.2,
            chargeable_weight=2.0,
            options=[],
        )
        mock_calc.return_value = mock_resp
        mock_cust.return_value = mock_resp

        calculate_shipping_rates("United States", 2.0, tenant_id=42)
        assert mock_calc.call_args.kwargs.get("tenant_id") == 42

        calculate_shipping_quote("United States", 2.0, tenant_id=43)
        assert mock_calc.call_args.kwargs.get("tenant_id") == 43

        fields = {"destination_country": "United States", "actual_weight": 2.0}
        get_pricing_quote(fields, is_staff=True, tenant_id=44)
        assert mock_calc.call_args.kwargs.get("tenant_id") == 44
        assert mock_bd.call_args.kwargs.get("tenant_id") == 44

        get_pricing_quote(fields, is_staff=False, tenant_id=45)
        assert mock_cust.call_args.kwargs.get("tenant_id") == 45


def test_pricing_tool_reflects_tenant_config(db):
    """calculate_shipping_rates uses tenant-specific PricingConfig from Standard pricing_service."""
    tid = 9177
    tenant_cfg = PricingConfig(
        tenant_id=tid,
        gst_percentage=18.0,
        fuel_surcharge_percentage=25.0,
    )
    db.add(tenant_cfg)
    db.commit()
    try:
        res = calculate_shipping_rates("United States", 2.0, tenant_id=tid)
        assert "error" not in res
        assert res["destination_country"] == "United States"
        assert len(res["all_carrier_options"]) > 0
    finally:
        db.delete(tenant_cfg)
        db.commit()


def test_quotation_tool_forwards_tenant_id():
    """create_shipment_quotation calls crm_service and pricing_service.calculate_pricing with tenant_id."""
    with patch("app.ai.tools.quotation_tools.crm_service.create_customer_quote_request") as mock_create, \
         patch("app.ai.tools.quotation_tools.calculate_pricing") as mock_calc:

        from types import SimpleNamespace
        from app.schemas.pricing import PricingResponse

        mock_create.return_value = SimpleNamespace(
            id=99,
            quote_number="QT-TEST-99",
            status="pending",
            destination_country="United States",
            actual_weight=2.0,
            length=10.0,
            width=10.0,
            height=10.0,
            category="Document & Parcels",
            courier_name="DHL",
            service_name="Express",
            estimated_days="3-5",
            final_total=3500.0,
            currency="INR",
            valid_until=None,
        )
        mock_calc.return_value = PricingResponse(
            destination_country="United States",
            actual_weight=2.0,
            volumetric_weight=0.2,
            chargeable_weight=2.0,
            options=[],
        )

        out = create_shipment_quotation(
            tenant_id=55,
            fields={
                "customer_name": "Priya",
                "customer_phone": "+919876543210",
                "destination_country": "United States",
                "actual_weight": 2.0,
            },
        )
        assert out["success"] is True
        assert mock_create.call_args.kwargs.get("tenant_id") == 55
        assert mock_calc.call_args.kwargs.get("tenant_id") == 55


def test_payment_and_wallet_tools_use_standard_services(db):
    """create_payment_order and get_wallet_balance call Standard payment_service and wallet_service scoped to tenant_id."""
    tag = uuid.uuid4().hex[:8]
    customer = User(
        tenant_id=1,
        email=f"b3-cust-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="B3 Customer",
        phone=f"+9198{tag[:8]}",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)

    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-B3-{tag.upper()}",
        customer_id=customer.id,
        sender_name="B3 Sender",
        sender_phone="+919876543210",
        sender_address="123 MG Road",
        sender_city="Mumbai",
        sender_pincode="400069",
        receiver_name="John Doe",
        receiver_phone="+14155552671",
        receiver_address="456 Market St",
        receiver_city="San Francisco",
        receiver_country="USA",
        actual_weight=2.0,
        chargeable_weight=2.0,
        courier_name="DHL",
        service_name="Express Worldwide",
        base_price=3000.0,
        fuel_surcharge=400.0,
        gst=612.0,
        total_price=4012.0,
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)

    try:
        order_res = create_payment_order(
            reference=shipment.booking_number,
            customer_id=customer.id,
            tenant_id=customer.tenant_id,
        )
        assert order_res["success"] is True
        assert order_res["shipment_id"] == shipment.id

        wallet_res = get_wallet_balance(
            tenant_id=customer.tenant_id,
            user_id=customer.id,
        )
        assert wallet_res["found"] is True
        assert wallet_res["currency"] == "INR"

        cross_tenant = get_wallet_balance(
            tenant_id=customer.tenant_id + 999,
            user_id=customer.id,
        )
        assert cross_tenant["found"] is False
    finally:
        from app.models.wallet import WalletAccount, WalletTransaction
        wallet = db.query(WalletAccount).filter(WalletAccount.user_id == customer.id).first()
        if wallet:
            db.query(WalletTransaction).filter(WalletTransaction.wallet_id == wallet.id).delete()
            db.delete(wallet)
        db.delete(shipment)
        db.delete(customer)
        db.commit()


def test_transit_and_serviceability_use_db_lanes(db):
    """estimate_transit_time and check_pincode_serviceability read active DestinationLane DB rows when present."""
    tag = uuid.uuid4().hex[:6].upper()
    lane_code = f"TEST-SG-{tag}"
    country = f"brunei_test_{tag.lower()}"
    lane = DestinationLane(
        code=lane_code,
        name="Test Brunei Direct",
        carrier="FedEx",
        service_name="Priority Air",
        transit_days="1-2 business days",
        default_zone="Z-BRN",
        is_active=True,
    )
    mapping = LaneCountry(country_name=country, lane_code=lane_code)
    db.add_all([lane, mapping])
    db.commit()
    try:
        transit = estimate_transit_time(country)
        assert transit["source"] == "database_lane"
        assert "1-2 business days" in transit["fastest_service"]

        svc = check_pincode_serviceability("400069", destination_country=country)
        assert svc["active_lane_code"] == lane_code
    finally:
        db.delete(mapping)
        db.delete(lane)
        db.commit()


def test_get_shipment_details_tenant_scoping(db):
    """get_shipment_details enforces tenant_id when provided."""
    tag = uuid.uuid4().hex[:8]
    customer = User(
        tenant_id=1,
        email=f"b3-det-{tag}@uniex.in",
        hashed_password=get_password_hash("Password123!"),
        full_name="Detail Customer",
        role="customer",
        is_active=True,
        is_verified=True,
    )
    db.add(customer)
    db.commit()
    db.refresh(customer)

    shipment = Shipment(
        tenant_id=1,
        booking_number=f"BK-DET-{tag.upper()}",
        customer_id=customer.id,
        sender_name="Sender",
        sender_phone="+919876543210",
        sender_address="123 Road",
        sender_city="Mumbai",
        sender_pincode="400069",
        receiver_name="Receiver",
        receiver_phone="+14155552671",
        receiver_address="456 St",
        receiver_city="NY",
        receiver_country="USA",
        actual_weight=1.0,
        chargeable_weight=1.0,
        total_price=2000.0,
        status="booked",
    )
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    try:
        ok = get_shipment_details(
            booking_number=shipment.booking_number,
            db=db,
            tenant_id=shipment.tenant_id,
        )
        assert ok.success is True

        wrong = get_shipment_details(
            booking_number=shipment.booking_number,
            db=db,
            tenant_id=shipment.tenant_id + 500,
        )
        assert wrong.success is False
    finally:
        db.delete(shipment)
        db.delete(customer)
        db.commit()


def test_pickup_agent_uses_failure_history_and_slots():
    """PickupConversationAgent surfaces pickup failure history and available slots via registered tools."""
    agent = PickupConversationAgent()

    async def _run():
        with patch("app.ai.agents.pickup_conversation_agent.llm_client.generate_response", new_callable=AsyncMock) as mock_llm, \
             patch("app.ai.agents.pickup_conversation_agent.tool_registry.execute_tool", new_callable=AsyncMock) as mock_exec:
            mock_llm.return_value = '{"intent": "reschedule_pickup", "reference": "BK-101"}'
            mock_exec.side_effect = [
                {"success": True, "result": {"found": True, "sender_pincode": "400069"}},
                {"success": True, "result": {"success": True, "available_slots": ["10:00 - 13:00", "14:00 - 17:00"]}},
            ]
            out = await agent.handle_message(
                message="Reschedule BK-101 to tomorrow",
                session_id="b3-slot-test",
                tenant_id=1,
                actor_user_id=1,
            )
            assert out["status"] == "needs_more_info"
            assert "400069" in out["reply"]
            assert "10:00 - 13:00" in out["reply"]

    asyncio.run(_run())
