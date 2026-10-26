"""Hub ownership for dispatch manifests: selection, scoping, uniqueness, consistency."""
import io
import os
import uuid

import pypdf

from app.models.manifest import Manifest, ManifestItem
from app.models.shipment import Shipment
from app.models.tenant import Tenant
from app.models.tracking import TrackingEvent
from app.models.user import User


def _shipment(db, customer_id, hub_id, tenant_id=1, status="booked"):
    s = Shipment(
        tenant_id=tenant_id, booking_number=f"HUB-{uuid.uuid4().hex[:8]}", customer_id=customer_id,
        sender_name="S", receiver_name="R", receiver_country="X", actual_weight=1.0,
        status=status, hub_id=hub_id, payment_status="paid",
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


def _hub_manager(make_user, db, hub):
    auth = make_user(role="hub_manager")
    user = db.query(User).filter(User.id == auth["user_id"]).first()
    user.hub_id = hub.id
    db.commit()
    return auth


def _gen(client, headers, hub_id, ids, no="HM-1", path="generate"):
    body = {"manifest_no": no, "carrier_code": "DHL", "shipment_ids": ids}
    if hub_id is not None:
        body["hub_id"] = hub_id
    return client.post(f"/api/manifest/{path}", json=body, headers=headers)


def test_multi_hub_user_must_choose_a_hub(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    hub = make_hub()
    s = _shipment(db, ops["user_id"], hub.id)
    assert client.get("/api/manifest/shipments", headers=ops["headers"]).status_code == 400
    assert _gen(client, ops["headers"], None, [s.id]).status_code == 400
    resp = client.post("/api/manifest/dispatch", json={"shipment_ids": [s.id]}, headers=ops["headers"])
    assert resp.status_code == 400
    db.refresh(s)
    assert s.status == "booked"


def test_candidate_list_is_scoped_to_selected_hub(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    a, b = make_hub(), make_hub()
    sa, sb = _shipment(db, ops["user_id"], a.id), _shipment(db, ops["user_id"], b.id)
    resp = client.get(f"/api/manifest/shipments?hub_id={a.id}", headers=ops["headers"])
    assert resp.status_code == 200
    ids = [x["id"] for x in resp.json()["shipments"]]
    assert sa.id in ids and sb.id not in ids
    assert resp.json()["hub_id"] == a.id and resp.json()["hub_name"] == a.name


def test_hub_from_another_tenant_is_rejected(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    with_tenant = db.query(User).filter(User.id == ops["user_id"]).first().tenant_id or 1
    other_tenant_id = with_tenant + 999
    db.add(Tenant(id=other_tenant_id, company_name="Other Org", slug=f"other-{uuid.uuid4().hex[:6]}"))
    db.commit()
    foreign = make_hub(tenant_id=other_tenant_id)
    assert client.get(f"/api/manifest/shipments?hub_id={foreign.id}", headers=ops["headers"]).status_code == 404
    s = _shipment(db, ops["user_id"], foreign.id, tenant_id=other_tenant_id)
    assert _gen(client, ops["headers"], foreign.id, [s.id]).status_code == 404


def test_mixed_hub_and_unknown_shipments_are_rejected_not_omitted(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    a, b = make_hub(), make_hub()
    sa, sb = _shipment(db, ops["user_id"], a.id), _shipment(db, ops["user_id"], b.id)
    unhubbed = _shipment(db, ops["user_id"], None)

    for path in ("generate", "pdf"):
        r = _gen(client, ops["headers"], a.id, [sa.id, sb.id], path=path)
        assert r.status_code == 400, r.text
        assert str(sb.id) in r.json()["detail"]
    assert _gen(client, ops["headers"], a.id, [sa.id, unhubbed.id]).status_code == 400
    assert _gen(client, ops["headers"], a.id, [sa.id, 99999999]).status_code == 404

    r = client.post("/api/manifest/dispatch", headers=ops["headers"],
                    json={"shipment_ids": [sa.id, sb.id], "hub_id": a.id})
    assert r.status_code == 400
    db.refresh(sa)
    assert sa.status == "booked"
    assert db.query(Manifest).count() == 0 or not db.query(Manifest).filter(Manifest.hub_id == a.id).count()
    assert db.query(TrackingEvent).filter(TrackingEvent.shipment_id.in_([sa.id, sb.id])).count() == 0


def test_hub_manager_hub_is_authoritative(client, make_user, db, make_hub):
    a, b = make_hub(), make_hub()
    hm = _hub_manager(make_user, db, a)
    sa = _shipment(db, hm["user_id"], a.id)
    sb = _shipment(db, hm["user_id"], b.id)

    # Own hub works without naming it, and names it explicitly.
    assert client.get("/api/manifest/shipments", headers=hm["headers"]).status_code == 200
    ok = _gen(client, hm["headers"], None, [sa.id], no="HM-OWN")
    assert ok.status_code == 200, ok.text
    assert ok.json()["hub_id"] == a.id
    # Naming another hub is refused rather than overridden.
    assert client.get(f"/api/manifest/shipments?hub_id={b.id}", headers=hm["headers"]).status_code == 403
    assert _gen(client, hm["headers"], b.id, [sb.id]).status_code == 403
    assert client.get(f"/api/manifest/history?hub_id={b.id}", headers=hm["headers"]).status_code == 403
    # Other hub's shipments are out of scope even under their own hub.
    assert _gen(client, hm["headers"], a.id, [sa.id, sb.id], no="HM-X").status_code == 404


def test_hub_manager_without_assigned_hub_sees_nothing(client, make_user, db, make_hub):
    hm = make_user(role="hub_manager")
    hub = make_hub()
    unassigned = _shipment(db, hm["user_id"], None)
    assert client.get("/api/manifest/shipments", headers=hm["headers"]).status_code == 403
    assert client.get("/api/manifest/history", headers=hm["headers"]).status_code == 403
    assert _gen(client, hm["headers"], hub.id, [unassigned.id]).status_code == 403


def test_same_manifest_number_in_two_hubs_does_not_collide(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    a, b = make_hub(), make_hub()
    sa, sb = _shipment(db, ops["user_id"], a.id), _shipment(db, ops["user_id"], b.id)
    ra = _gen(client, ops["headers"], a.id, [sa.id], no="SAME-1")
    rb = _gen(client, ops["headers"], b.id, [sb.id], no="SAME-1")
    assert ra.status_code == 200 and rb.status_code == 200, (ra.text, rb.text)
    assert ra.json()["manifest_id"] != rb.json()["manifest_id"]

    ma = db.query(Manifest).filter(Manifest.id == ra.json()["manifest_id"]).first()
    mb = db.query(Manifest).filter(Manifest.id == rb.json()["manifest_id"]).first()
    assert (ma.hub_id, mb.hub_id) == (a.id, b.id)
    assert [i.shipment_id for i in ma.items] == [sa.id]
    assert [i.shipment_id for i in mb.items] == [sb.id]
    assert ma.pdf_path != mb.pdf_path and os.path.isfile(ma.pdf_path) and os.path.isfile(mb.pdf_path)

    # Regenerating hub A's manifest leaves hub B's untouched.
    again = _gen(client, ops["headers"], a.id, [sa.id], no="SAME-1")
    assert again.json()["manifest_id"] == ra.json()["manifest_id"]
    db.expire_all()
    assert [i.shipment_id for i in db.query(Manifest).filter(Manifest.id == mb.id).first().items] == [sb.id]


def test_history_details_download_are_hub_scoped(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    a, b = make_hub(), make_hub()
    sa, sb = _shipment(db, ops["user_id"], a.id), _shipment(db, ops["user_id"], b.id)
    ma = _gen(client, ops["headers"], a.id, [sa.id], no="H-A").json()["manifest_id"]
    mb = _gen(client, ops["headers"], b.id, [sb.id], no="H-B").json()["manifest_id"]

    hist = client.get(f"/api/manifest/history?hub_id={a.id}", headers=ops["headers"]).json()
    assert [m["id"] for m in hist["manifests"]] == [ma]
    assert hist["manifests"][0]["hub_id"] == a.id and hist["manifests"][0]["hub_name"] == a.name

    detail = client.get(f"/api/manifest/{ma}?hub_id={a.id}", headers=ops["headers"])
    assert detail.status_code == 200
    assert detail.json()["hub_id"] == a.id and detail.json()["hub_name"] == a.name
    assert client.get(f"/api/manifest/{mb}?hub_id={a.id}", headers=ops["headers"]).status_code == 404
    assert client.get(f"/api/manifest/{mb}/download?hub_id={a.id}", headers=ops["headers"]).status_code == 404
    assert client.get(f"/api/manifest/{ma}/download?hub_id={a.id}", headers=ops["headers"]).status_code == 200

    hm = _hub_manager(make_user, db, a)
    assert client.get(f"/api/manifest/{mb}", headers=hm["headers"]).status_code == 404
    assert client.get(f"/api/manifest/{mb}/download", headers=hm["headers"]).status_code == 404
    assert client.get(f"/api/manifest/{ma}", headers=hm["headers"]).status_code == 200
    assert [m["id"] for m in client.get("/api/manifest/history", headers=hm["headers"]).json()["manifests"]] == [ma]


def test_rider_sees_only_manifests_they_created(client, make_user, db, make_hub):
    hub = make_hub()
    rider = make_user(role="pickup_executive")
    other = make_user(role="pickup_executive")
    mine = _shipment(db, rider["user_id"], hub.id)
    mine.assigned_rider_id = rider["user_id"]
    theirs = _shipment(db, other["user_id"], hub.id)
    theirs.assigned_rider_id = other["user_id"]
    db.commit()
    m1 = _gen(client, rider["headers"], hub.id, [mine.id], no="R-1").json()["manifest_id"]
    m2 = _gen(client, other["headers"], hub.id, [theirs.id], no="R-2").json()["manifest_id"]
    ids = [m["id"] for m in client.get("/api/manifest/history", headers=rider["headers"]).json()["manifests"]]
    assert ids == [m1]
    assert client.get(f"/api/manifest/{m2}", headers=rider["headers"]).status_code == 404
    assert client.get(f"/api/manifest/{m2}/download", headers=rider["headers"]).status_code == 404


def test_generated_pdf_shows_hub_name_and_id(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    hub = make_hub(name="Chennai Central Hub")
    s = _shipment(db, ops["user_id"], hub.id)
    pdf = _gen(client, ops["headers"], hub.id, [s.id], no="PDF-1", path="pdf")
    assert pdf.status_code == 200
    text_ = "\n".join(p.extract_text() for p in pypdf.PdfReader(io.BytesIO(pdf.content)).pages)
    assert "Chennai Central Hub" in text_ and f"ID {hub.id}" in text_

    mid = db.query(Manifest).filter(Manifest.manifest_no == "PDF-1", Manifest.hub_id == hub.id).first().id
    m = db.query(Manifest).filter(Manifest.id == mid).first()
    os.remove(m.pdf_path)  # force regeneration from stored items
    dl = client.get(f"/api/manifest/{mid}/download?hub_id={hub.id}", headers=ops["headers"])
    regen = "\n".join(p.extract_text() for p in pypdf.PdfReader(io.BytesIO(dl.content)).pages)
    assert "Chennai Central Hub" in regen and f"ID {hub.id}" in regen


def test_dispatch_keeps_manifest_shipments_and_events_consistent(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    hub = make_hub()
    live = _shipment(db, ops["user_id"], hub.id)
    delivered = _shipment(db, ops["user_id"], hub.id, status="delivered")
    r = client.post("/api/manifest/dispatch", headers=ops["headers"],
                    json={"shipment_ids": [live.id, delivered.id], "carrier_code": "DHL",
                          "manifest_no": "D-1", "hub_id": hub.id})
    assert r.status_code == 200, r.text
    assert r.json()["dispatched_count"] == 1 and r.json()["skipped_terminal_ids"] == [delivered.id]

    db.expire_all()
    m = db.query(Manifest).filter(Manifest.id == r.json()["manifest_id"]).first()
    assert m.status == "dispatched" and m.hub_id == hub.id
    assert [i.shipment_id for i in m.items] == [live.id]
    assert m.total_shipments == 1
    assert db.query(Shipment).get(live.id).status == "dispatched"
    assert db.query(Shipment).get(delivered.id).status == "delivered"
    assert db.query(TrackingEvent).filter(TrackingEvent.shipment_id == live.id,
                                          TrackingEvent.status == "dispatched").count() == 1
    assert db.query(TrackingEvent).filter(TrackingEvent.shipment_id == delivered.id).count() == 0
    stored = "\n".join(p.extract_text() for p in pypdf.PdfReader(m.pdf_path).pages)
    assert hub.name in stored

    # A dispatched manifest cannot be regenerated or re-dispatched, and nothing changes.
    assert _gen(client, ops["headers"], hub.id, [live.id], no="D-1").status_code == 409
    again = client.post("/api/manifest/dispatch", headers=ops["headers"],
                        json={"shipment_ids": [live.id], "manifest_no": "D-1", "hub_id": hub.id})
    assert again.status_code == 409
    db.expire_all()
    assert db.query(ManifestItem).filter(ManifestItem.manifest_id == m.id).count() == 1


def test_dispatch_with_nothing_dispatchable_creates_no_manifest(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    hub = make_hub()
    delivered = _shipment(db, ops["user_id"], hub.id, status="delivered")
    r = client.post("/api/manifest/dispatch", headers=ops["headers"],
                    json={"shipment_ids": [delivered.id], "manifest_no": "NONE-1", "hub_id": hub.id})
    assert r.status_code == 200 and r.json()["manifest_id"] is None
    assert db.query(Manifest).filter(Manifest.manifest_no == "NONE-1").count() == 0


def test_inactive_hub_cannot_create_manifests_but_history_remains(client, make_user, db, make_hub):
    ops = make_user(role="operations")
    hub = make_hub(active=False)
    s = _shipment(db, ops["user_id"], hub.id)
    assert _gen(client, ops["headers"], hub.id, [s.id]).status_code == 400
    assert client.get(f"/api/manifest/history?hub_id={hub.id}", headers=ops["headers"]).status_code == 200
