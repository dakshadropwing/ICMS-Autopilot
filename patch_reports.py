with open("backend/app/api/admin.py", "r") as f:
    c = f.read()

# patch reports_shipments
old = """    base_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)

    if from_date and to_date:"""

new = """    base_q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        base_q = base_q.filter(Shipment.hub_id == current_user.hub_id)

    if from_date and to_date:"""
c = c.replace(old, new)

# patch day_end_report
old2 = """    q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= day_start,
        Shipment.created_at <= day_end
    )"""

new2 = """    q = db.query(Shipment).filter(
        Shipment.tenant_id == tenant_id,
        Shipment.created_at >= day_start,
        Shipment.created_at <= day_end
    )
    if current_user.role == "hub_manager" and getattr(current_user, "hub_id", None):
        q = q.filter(Shipment.hub_id == current_user.hub_id)"""

c = c.replace(old2, new2)

with open("backend/app/api/admin.py", "w") as f:
    f.write(c)

