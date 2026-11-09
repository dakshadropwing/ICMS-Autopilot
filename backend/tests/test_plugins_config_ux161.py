"""UX-161: plugin config saves must not change enablement, must replace the
stored config, and must be audited."""
from app.models.audit_log import AuditLog
from app.models.tenant import TenantFeature


def _plugin(client, headers, key):
    res = client.get("/api/tenant/plugins", headers=headers)
    assert res.status_code == 200, res.text
    return next(p for p in res.json() if p["key"] == key)


def _reset(db, tenant_id, key):
    db.query(TenantFeature).filter(TenantFeature.tenant_id == tenant_id, TenantFeature.feature_key == key).delete()
    db.commit()


def test_saving_config_does_not_enable_a_disabled_addon(client, make_user, db):
    admin = make_user(role="admin")
    h = admin["headers"]
    tenant_id = 1
    _reset(db, tenant_id, "direct_thermal")
    assert _plugin(client, h, "direct_thermal")["is_enabled"] is False

    res = client.patch("/api/tenant/plugins/direct_thermal/config", json={"config": {"dpi": 300}}, headers=h)
    assert res.status_code == 200, res.text
    assert res.json()["is_enabled"] is False
    assert res.json()["config"]["dpi"] == 300

    after = _plugin(client, h, "direct_thermal")
    assert after["is_enabled"] is False
    assert after["config"]["dpi"] == 300
    _reset(db, tenant_id, "direct_thermal")


def test_saving_config_keeps_an_enabled_plugin_enabled(client, make_user, db):
    h = make_user(role="admin")["headers"]
    _reset(db, 1, "developer_webhooks")
    client.post("/api/tenant/plugins/developer_webhooks/toggle", json={"enabled": True}, headers=h)

    res = client.patch("/api/tenant/plugins/developer_webhooks/config", json={"config": {"webhook_retries": 2}}, headers=h)
    assert res.status_code == 200
    assert _plugin(client, h, "developer_webhooks")["is_enabled"] is True
    _reset(db, 1, "developer_webhooks")


def test_keys_removed_in_the_editor_are_removed(client, make_user, db):
    h = make_user(role="admin")["headers"]
    _reset(db, 1, "developer_webhooks")
    client.patch("/api/tenant/plugins/developer_webhooks/config", json={"config": {"webhook_retries": 3, "temp_flag": True}}, headers=h)
    res = client.patch("/api/tenant/plugins/developer_webhooks/config", json={"config": {"webhook_retries": 3}}, headers=h)

    assert "temp_flag" not in res.json()["config"]
    assert "temp_flag" not in _plugin(client, h, "developer_webhooks")["config"]
    _reset(db, 1, "developer_webhooks")


def test_config_save_is_audited(client, make_user, db):
    h = make_user(role="admin")["headers"]
    _reset(db, 1, "hub_sortation")
    before = db.query(AuditLog).filter(AuditLog.action == "PLUGIN_CONFIG_UPDATED").count()
    client.patch("/api/tenant/plugins/hub_sortation/config", json={"config": {"max_bag_weight_kg": 25}}, headers=h)
    db.expire_all()
    assert db.query(AuditLog).filter(AuditLog.action == "PLUGIN_CONFIG_UPDATED").count() == before + 1
    _reset(db, 1, "hub_sortation")


def test_non_object_config_is_rejected(client, make_user):
    h = make_user(role="admin")["headers"]
    for body in ([1, 2], 42, None, "x"):
        res = client.patch("/api/tenant/plugins/crm/config", json={"config": body}, headers=h)
        assert res.status_code == 422
