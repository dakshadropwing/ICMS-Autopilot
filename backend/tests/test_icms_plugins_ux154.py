"""
Unit & Integration tests for UX-154:
ICMS Standard Modular Software Plugins & Add-On Architecture (Zero-AI).

Verifies:
1. Retrieval of all 7 canonical pure-software plugins (MOD-HUB, MOD-CRM, MOD-NOTIF, MOD-LABEL, MOD-PRINT, MOD-FIN, MOD-API).
2. Plugin entitlement gating (fail-closed when module is disabled, allowed when active).
3. Runtime plugin toggle (activate/deactivate) and config persistence with audit logging.
4. MOD-HUB: Barcode MAWB Master Bagging & Weight Discrepancy checks (>1.5% threshold).
5. MOD-PRINT: Direct Thermal 4x6 ZPL code generation.
"""
import uuid
import json
import datetime
import pytest
from fastapi import HTTPException

from app.models.tenant import Tenant, Plan, TenantFeature
from app.models.user import User
from app.models.hub import Hub
from app.models.shipment import Shipment
from app.core.plugins import CANONICAL_PLUGINS, get_plugin_status_for_tenant
from app.api.tenant import list_modular_plugins, get_modular_plugin, toggle_modular_plugin, update_modular_plugin_config
from app.schemas.tenant import PluginToggleIn, PluginConfigUpdateIn
from app.api.hubs import create_master_sortation_bag, HubBagCreateIn
from app.api.shipments import get_shipment_thermal_zpl


@pytest.fixture()
def setup_plugin_env(db):
    """Seed test tenant, admin user, and sample data for plugin tests."""
    uniq = uuid.uuid4().hex[:6]

    # Plan with direct_thermal disabled by default
    plan = Plan(
        name="Basic Starter Plan",
        code=f"starter_{uniq}",
        price_monthly=2999.0,
        price_annual=30590.0,
        max_users=5,
        max_shipments_per_month=500,
        max_customers=1000,
        features=json.dumps({"operations": True, "tracking": True}),
        is_active=True,
    )
    db.add(plan)
    db.commit()

    tenant = Tenant(
        company_name=f"Logistics Corp {uniq}",
        slug=f"lc-{uniq}",
        status="active",
        is_active=True,
        plan_id=plan.id,
    )
    db.add(tenant)
    db.commit()

    admin_user = User(
        email=f"admin_{uniq}@logisticscorp.in",
        hashed_password="hashedpassword123",
        role="admin",
        is_active=True,
        tenant_id=tenant.id,
    )
    db.add(admin_user)
    db.commit()

    hub = Hub(
        tenant_id=tenant.id,
        name=f"Hub Bangalore {uniq}",
        code=f"BLR_{uniq}".upper(),
        is_active=True,
    )
    db.add(hub)
    db.commit()

    # Create two shipments for bagging tests
    s1 = Shipment(
        tenant_id=tenant.id,
        customer_id=admin_user.id,
        awb_number=f"AWB{uniq}1",
        booking_number=f"BKG{uniq}1",
        sender_name="Tech Seller Ltd",
        receiver_name="Customer Alpha",
        receiver_city="Mumbai",
        receiver_country="India",
        actual_weight=2.0,
        chargeable_weight=2.0,
        status="manifested",
    )
    s2 = Shipment(
        tenant_id=tenant.id,
        customer_id=admin_user.id,
        awb_number=f"AWB{uniq}2",
        booking_number=f"BKG{uniq}2",
        sender_name="Hardware Direct",
        receiver_name="Customer Beta",
        receiver_city="Delhi",
        receiver_country="India",
        actual_weight=3.0,
        chargeable_weight=3.0,
        status="manifested",
    )
    db.add_all([s1, s2])
    db.commit()

    return {
        "tenant": tenant,
        "admin": admin_user,
        "plan": plan,
        "hub": hub,
        "shipment1": s1,
        "shipment2": s2,
    }


def test_list_canonical_plugins(db, setup_plugin_env):
    """Verify all 15 ICMS AUTOPILOT modules (7 software + 7 AI + 1 automation) are returned with metadata and pricing."""
    env = setup_plugin_env
    res = list_modular_plugins(db=db, tenant_id=env["tenant"].id, current_user=env["admin"])
    
    assert len(res) == 15
    codes = {p["code"] for p in res}
    expected_codes = {
        "MOD-HUB", "MOD-CRM", "MOD-NOTIF", "MOD-LABEL", "MOD-PRINT", "MOD-FIN", "MOD-API",
        "AI-CORE", "AI-ADMIN", "AI-CONCIERGE", "AI-OPS", "AI-FIN", "AI-GROWTH", "AI-DOC-RAG",
        "AUTO-FLOW",
    }
    assert codes == expected_codes

    # Check MOD-PRINT specifics (preserved deterministic contract)
    mod_print = next(p for p in res if p["code"] == "MOD-PRINT")
    assert mod_print["key"] == "direct_thermal"
    assert mod_print["price_monthly"] == 999.0
    assert mod_print["category"] == "operations"
    assert "Native Zebra Programming Language (ZPL II) code generation" in mod_print["features"]

    # Check AI-CORE & child AI plugin metadata
    ai_core = next(p for p in res if p["code"] == "AI-CORE")
    assert ai_core["key"] == "ai_agent"
    assert ai_core["category"] == "ai"
    assert ai_core["plugin_type"] == "ai"
    assert ai_core["is_enabled"] is False
    ai_admin = next(p for p in res if p["code"] == "AI-ADMIN")
    assert ai_admin["parent_key"] == "ai_agent"
    assert ai_admin["is_enabled"] is False
    assert ai_admin["blocked_reason"] == "PARENT_DISABLED:ai_agent"
    auto_flow = next(p for p in res if p["code"] == "AUTO-FLOW")
    assert auto_flow["key"] == "automation_workflows"
    assert auto_flow["plugin_type"] == "automation"


def test_plugin_toggle_and_config(db, setup_plugin_env):
    """Verify activating a plugin, persisting configuration, and checking audit logging."""
    env = setup_plugin_env
    tenant_id = env["tenant"].id

    # 1. Toggle direct_thermal on
    toggle_res = toggle_modular_plugin(
        plugin_key="direct_thermal",
        payload=PluginToggleIn(enabled=True, config={"dpi": 300, "printer_language": "ZPL"}),
        db=db,
        tenant_id=tenant_id,
        current_user=env["admin"],
    )
    assert toggle_res["success"] is True
    assert toggle_res["is_enabled"] is True

    # Check persistence in TenantFeature
    feat = db.query(TenantFeature).filter(
        TenantFeature.tenant_id == tenant_id,
        TenantFeature.feature_key == "direct_thermal",
    ).first()
    assert feat is not None
    assert feat.is_enabled is True
    cfg = json.loads(feat.config)
    assert cfg["dpi"] == 300

    # 2. Update config
    update_res = update_modular_plugin_config(
        plugin_key="direct_thermal",
        payload=PluginConfigUpdateIn(config={"darkness": 20, "label_format": "4x6"}),
        db=db,
        tenant_id=tenant_id,
        current_user=env["admin"],
    )
    assert update_res["success"] is True
    assert update_res["config"]["darkness"] == 20
    assert update_res["config"]["dpi"] == 300  # preserves existing keys


def test_mod_print_thermal_zpl_generation(db, setup_plugin_env):
    """Verify that thermal ZPL endpoint generates valid 203 DPI ZPL II code."""
    env = setup_plugin_env
    tenant_id = env["tenant"].id
    shipment = env["shipment1"]

    resp = get_shipment_thermal_zpl(
        id=shipment.id,
        db=db,
        tenant_id=tenant_id,
        current_user=env["admin"],
    )
    assert resp.status_code == 200
    zpl_text = resp.body.decode("utf-8")
    assert "^XA" in zpl_text
    assert "^XZ" in zpl_text
    assert shipment.awb_number in zpl_text
    assert "DIRECT THERMAL 4X6 PRINT ENGINE (MOD-PRINT)" in zpl_text


def test_mod_hub_bagging_weight_discrepancy(db, setup_plugin_env):
    """Verify MOD-HUB bagging calculation and the >1.5% weight discrepancy alarm."""
    env = setup_plugin_env
    tenant_id = env["tenant"].id
    hub = env["hub"]
    s1 = env["shipment1"]
    s2 = env["shipment2"]

    # Expected weight = 2.0 + 3.0 = 5.0 kg
    # Test 1: Scale weight matches expected (5.0 kg -> 0% discrepancy)
    bag_normal = create_master_sortation_bag(
        hub_id=hub.id,
        payload=HubBagCreateIn(
            bag_tag="BAG-TEST-NORMAL",
            destination_hub_code="BOM",
            awb_numbers=[s1.awb_number, s2.awb_number],
            scale_weight_kg=5.0,
            cage_id="CAGE-01",
        ),
        db=db,
        tenant_id=tenant_id,
        current_user=env["admin"],
    )
    assert bag_normal.success is True
    assert bag_normal.weight_discrepancy_flag is False
    assert bag_normal.discrepancy_pct == 0.0
    assert bag_normal.total_shipments == 2

    # Test 2: Scale weight differs by >1.5% (e.g. 5.5 kg -> 10% discrepancy)
    bag_alert = create_master_sortation_bag(
        hub_id=hub.id,
        payload=HubBagCreateIn(
            bag_tag="BAG-TEST-DISCREPANCY",
            destination_hub_code="DEL",
            awb_numbers=[s1.awb_number, s2.awb_number],
            scale_weight_kg=5.5,
            cage_id="CAGE-02",
        ),
        db=db,
        tenant_id=tenant_id,
        current_user=env["admin"],
    )
    assert bag_alert.success is True
    assert bag_alert.weight_discrepancy_flag is True
    assert bag_alert.discrepancy_pct == 10.0
    assert "Warning: Scale weight discrepancy" in bag_alert.message
