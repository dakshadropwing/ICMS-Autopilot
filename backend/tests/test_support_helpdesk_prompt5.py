"""Prompt 5 tests: Support Helpdesk Overview, Ticket Creation & SLA Policies,
Internal Notes Isolation & Attachments, Lifecycle/Reopen & Escalation,
Analytics, AI Support Helpdesk Agent Safeguards, Permissions, and Tenant Isolation.
"""
import datetime
import uuid

from app.models.shipment import Shipment
from app.models.support import SupportTicket
from app.models.tenant import Tenant
from app.models.user import User


def _minimal_png_bytes() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\x0bIDATx\x9cc`\x00\x02"
        b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def test_helpdesk_creation_sla_notes_attachment_escalation_reopen_and_analytics(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = make_user(role="customer")

    ops_u = db.query(User).filter(User.id == ops["user_id"]).first()
    ops_u.employee_code = "EMP-0102"
    ops_u.full_name = "Sonia Mehta"
    db.commit()

    # Customer cannot access admin helpdesk endpoints
    assert client.get("/api/support/admin/overview", headers=cust["headers"]).status_code == 403
    assert client.get("/api/support/admin/tickets", headers=cust["headers"]).status_code == 403

    # Configure custom SLA policy
    pol = client.post(
        "/api/support/admin/sla-policies",
        headers=admin["headers"],
        json={
            "category": "shipment",
            "priority": "high",
            "first_response_hours": 1.5,
            "resolution_hours": 8.0,
            "default_department": "Priority Ops",
            "is_active": True,
        },
    )
    assert pol.status_code == 200, pol.text
    assert pol.json()["resolution_hours"] == 8.0

    # Create linked shipment & helpdesk ticket
    ship = Shipment(
        tenant_id=1,
        booking_number=f"BK-SUP-{uuid.uuid4().hex[:6].upper()}",
        customer_id=cust["user_id"],
        sender_name="Sender",
        receiver_name="Receiver",
        receiver_country="India",
        actual_weight=2.0,
        status="in_transit",
    )
    db.add(ship)
    db.commit()
    db.refresh(ship)

    c_res = client.post(
        "/api/support/admin/tickets",
        headers=admin["headers"],
        json={
            "customer_id": cust["user_id"],
            "subject": "Delayed shipment needs urgent update",
            "message": "Customer reports parcel delayed at transit hub.",
            "category": "shipment",
            "subcategory": "linehaul_delay",
            "priority": "high",
            "shipment_id": ship.id,
            "preferred_contact_method": "phone",
            "assigned_to_id": ops["user_id"],
        },
    )
    assert c_res.status_code == 201, c_res.text
    detail = c_res.json()
    tid = detail["ticket"]["id"]
    tnum = detail["ticket"]["ticket_number"]
    assert detail["ticket"]["status"] == "assigned"
    assert detail["ticket"]["assigned_department"] == "Priority Ops"

    # Add internal note -> must NOT leak to customer GET /api/support/tickets/{id}
    note_res = client.post(
        f"/api/support/admin/tickets/{tid}/reply",
        headers=ops["headers"],
        json={"message": "Internal note: check hub CCTV before replying.", "is_internal_note": True},
    )
    assert note_res.status_code == 201
    cust_view = client.get(f"/api/support/tickets/{tid}", headers=cust["headers"]).json()
    assert not any("Internal note:" in r["message"] for r in cust_view["replies"])

    # Send public reply + upload attachment -> sets first_response_at
    pub_res = client.post(
        f"/api/support/admin/tickets/{tid}/reply",
        headers=ops["headers"],
        json={"message": "We traced your parcel at Mumbai hub.", "is_internal_note": False, "set_status": "waiting_customer"},
    )
    assert pub_res.status_code == 201
    assert pub_res.json()["ticket"]["first_response_at"] is not None
    assert pub_res.json()["ticket"]["status"] == "waiting_customer"

    att_res = client.post(
        f"/api/support/admin/tickets/{tid}/attachment",
        headers=ops["headers"],
        data={"message": "Hub scan proof attached", "is_internal_note": "false"},
        files={"file": ("proof.png", _minimal_png_bytes(), "image/png")},
    )
    assert att_res.status_code == 201
    assert any(r["attachment_name"] == "proof.png" for r in att_res.json()["replies"])

    # Escalate, Resolve, Close, and Reopen -> tracks reopened_count
    esc_res = client.post(
        f"/api/support/admin/tickets/{tid}/escalate",
        headers=admin["headers"],
        json={"reason": "Customer requested urgent executive intervention"},
    )
    assert esc_res.status_code == 200
    assert esc_res.json()["ticket"]["is_escalated"] is True
    assert esc_res.json()["ticket"]["escalation_level"] == 1

    res_tr = client.post(
        f"/api/support/admin/tickets/{tid}/transition",
        headers=ops["headers"],
        json={"status": "resolved", "resolution_summary": "Delivered cleanly"},
    )
    assert res_tr.status_code == 200
    assert res_tr.json()["ticket"]["resolved_at"] is not None

    cls_tr = client.post(
        f"/api/support/admin/tickets/{tid}/transition",
        headers=ops["headers"],
        json={"status": "closed"},
    )
    assert cls_tr.status_code == 200
    assert cls_tr.json()["ticket"]["closed_at"] is not None

    reopen_tr = client.post(
        f"/api/support/admin/tickets/{tid}/transition",
        headers=admin["headers"],
        json={"status": "open", "reason": "Follow-up damage claim"},
    )
    assert reopen_tr.status_code == 200
    assert reopen_tr.json()["ticket"]["reopened_count"] == 1

    # SLA monitoring scan & Analytics
    # Backdate sla_deadline to test overdue detection & notification
    t_row = db.query(SupportTicket).filter(SupportTicket.id == tid).first()
    t_row.sla_deadline = datetime.datetime.utcnow() - datetime.timedelta(hours=2)
    db.commit()

    scan = client.post("/api/support/admin/automation/sla-scan", headers=admin["headers"])
    assert scan.status_code == 200
    assert scan.json()["breached"] >= 1
    assert scan.json()["alerts_sent"] >= 1

    ov = client.get("/api/support/admin/overview", headers=admin["headers"]).json()
    assert ov["total_tickets"] >= 1
    assert ov["overdue_tickets"] >= 1

    an = client.get("/api/support/admin/analytics", headers=admin["headers"]).json()
    assert an["total_tickets"] >= 1
    assert "shipment" in an["by_category"]
    assert an["reopened_pct"] > 0


def test_helpdesk_agent_queries_drafting_confirmation_and_tenant_isolation(client, db, make_user):
    admin = make_user(role="admin")
    ops = make_user(role="operations")
    cust = make_user(role="customer")

    ops_u = db.query(User).filter(User.id == ops["user_id"]).first()
    ops_u.employee_code = "EMP-0102"
    db.commit()

    # Create a payment dispute ticket with no verified payment linked
    c_res = client.post(
        "/api/support/admin/tickets",
        headers=admin["headers"],
        json={
            "customer_id": cust["user_id"],
            "subject": "Payment dispute on duplicate charge",
            "message": "Urgent payment charge issue — refund needed",
            "category": "payment",
            "priority": "high",
            "assigned_to_id": ops["user_id"],
        },
    ).json()
    tid = c_res["ticket"]["id"]
    tnum = c_res["ticket"]["ticket_number"]

    # Agent queries
    q1 = client.post(
        "/api/support/admin/agent/message",
        headers=admin["headers"],
        json={"message": "Show all high-priority unresolved tickets."},
    )
    assert q1.status_code == 200
    assert q1.json()["intent"] == "high_priority_unresolved"
    assert q1.json()["data"]["total"] >= 1

    q2 = client.post(
        "/api/support/admin/agent/message",
        headers=admin["headers"],
        json={"message": "Show tickets assigned to employee E-102."},
    )
    assert q2.json()["intent"] == "list_by_assignee"
    assert q2.json()["data"]["total"] >= 1

    # Draft response never fabricates refund confirmation when no payment linked
    q_draft = client.post(
        "/api/support/admin/agent/message",
        headers=admin["headers"],
        json={"message": f"Draft a response for this payment dispute on {tnum}", "ticket_id": tid},
    )
    assert q_draft.status_code == 200
    assert q_draft.json()["intent"] == "draft_response"
    assert "Finance verification required" in q_draft.json()["data"]["draft_message"]

    # Escalate via Helpdesk Agent requires confirmation preview + atomic confirm token
    q_esc = client.post(
        "/api/support/admin/agent/message",
        headers=admin["headers"],
        json={"message": f"Escalate {tnum} to urgent supervisor", "ticket_id": tid},
    )
    assert q_esc.json()["requires_confirmation"] is True
    tok = q_esc.json()["confirmation_token"]

    conf = client.post(
        "/api/support/admin/agent/confirm",
        headers=admin["headers"],
        json={"confirmation_token": tok},
    )
    assert conf.status_code == 200
    assert conf.json()["result"]["ticket"]["is_escalated"] is True

    # Cross-tenant isolation (404)
    t2 = Tenant(company_name="Tenant Two Helpdesk", slug=f"t2-supp-{uuid.uuid4().hex[:6]}", is_active=True)
    db.add(t2)
    db.flush()
    t2_tk = SupportTicket(
        tenant_id=t2.id,
        ticket_number=f"TKT-T2{uuid.uuid4().hex[:4].upper()}",
        subject="Other Tenant Ticket",
        message="Secret",
        status="open",
        priority="normal",
    )
    db.add(t2_tk)
    db.commit()
    db.refresh(t2_tk)

    assert (
        client.get(f"/api/support/admin/tickets/{t2_tk.id}", headers=admin["headers"]).status_code
        == 404
    )
