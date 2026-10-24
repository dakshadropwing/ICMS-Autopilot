"""Tenant apps read ONE flat map of effective flags; a sub-feature needs its module."""
from app.core.feature_flags import effective_flags, PARENTS, DEFAULT_OFF


def test_defaults_match_the_old_behaviour():
    flags = effective_flags({})
    assert flags["crm"] and flags["operations"] and flags["wallet"] and flags["invoices"]
    assert not flags["ai_agent"] and not flags["whatsapp_api"] and not flags["developer_webhooks"]
    assert set(DEFAULT_OFF) == {k for k, v in flags.items() if not v and PARENTS.get(k) is None}


def test_sub_features_follow_their_module():
    flags = effective_flags({"crm": False})
    assert flags["crm"] is False
    assert all(flags[k] is False for k, p in PARENTS.items() if p == "crm")
    on = effective_flags({"crm": True, "crm_quotes": False})
    assert on["crm_leads"] is True and on["crm_quotes"] is False


def test_unknown_stored_keys_are_passed_through():
    assert effective_flags({"my_custom": True})["my_custom"] is True


def test_public_endpoint_returns_every_key(client):
    r = client.get("/api/public/tenant/features")
    assert r.status_code == 200
    body = r.json()
    assert {"crm", "crm_leads", "ops_claims", "fin_payments", "mkt_blog", "wallet"} <= set(body)
    assert all(isinstance(v, bool) for v in body.values())
