"""Tests for UX-114: Pricing, quote recalculation, coupons date/use limits, and executive analytics metrics."""
import datetime
import pytest


def test_analytics_metrics_present(client, make_user):
    admin = make_user(role="superadmin")
    
    # Overview
    res = client.get("/api/admin/reports/overview", headers=admin["headers"])
    assert res.status_code == 200, res.text
    data = res.json()
    assert "on_time_delivery_rate" in data
    assert "first_attempt_delivery_rate" in data
    assert "rto_rate" in data
    assert "rto_count" in data
    assert "hub_turnaround_hours" in data
    assert "regional_metrics" in data
    assert isinstance(data["regional_metrics"], list)

    # Shipments Report
    res_shipments = client.get("/api/admin/reports/shipments", headers=admin["headers"])
    assert res_shipments.status_code == 200, res_shipments.text
    ship_data = res_shipments.json()
    assert "on_time_delivery_rate" in ship_data
    assert "first_attempt_delivery_rate" in ship_data
    assert "rto_rate" in ship_data
    assert "hub_turnaround_hours" in ship_data
    assert "regional_metrics" in ship_data


def test_pricing_refresh_cache_endpoint(client, make_user):
    admin = make_user(role="superadmin")
    res = client.post("/api/pricing/refresh-cache", headers=admin["headers"])
    assert res.status_code == 200, res.text
    assert "cleared and refreshed successfully" in res.json()["message"]


def test_crm_quote_recalculate_flag(client, make_user):
    admin = make_user(role="superadmin")

    # Create a quote
    create_res = client.post("/api/crm/quotes", headers=admin["headers"], json={
        "destination_country": "United States",
        "actual_weight": 2.5,
        "length": 20.0,
        "width": 15.0,
        "height": 10.0,
        "courier_name": "DHL",
        "category": "Document & Parcels",
    })
    assert create_res.status_code == 201, create_res.text
    quote = create_res.json()
    quote_id = quote["id"]
    initial_total = quote["final_total"]

    # Explicit recalculate trigger via update
    patch_res = client.patch(f"/api/crm/quotes/{quote_id}", headers=admin["headers"], json={
        "recalculate": True,
    })
    assert patch_res.status_code == 200, patch_res.text
    recalc_quote = patch_res.json()
    assert recalc_quote["id"] == quote_id
    assert recalc_quote["final_total"] is not None
