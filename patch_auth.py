import os

def patch_file(filepath, replacements):
    with open(filepath, "r") as f:
        content = f.read()
    for old, new in replacements:
        if old in content:
            content = content.replace(old, new)
        else:
            print(f"Warning: Could not find '{old}' in {filepath}")
    with open(filepath, "w") as f:
        f.write(content)

# Patch shipment_service.py
patch_file("backend/app/services/shipment_service.py", [
    (
        '        if current_user_or_id.role != "superadmin":\n            q = q.filter(Shipment.tenant_id == current_user_or_id.tenant_id)',
        '        if current_user_or_id.role != "superadmin":\n            q = q.filter(Shipment.tenant_id == current_user_or_id.tenant_id)\n        if current_user_or_id.role == "hub_manager" and getattr(current_user_or_id, "hub_id", None):\n            q = q.filter(Shipment.hub_id == current_user_or_id.hub_id)'
    )
])

# Patch get_shipment_ops in operations.py
patch_file("backend/app/api/operations.py", [
    (
        '    shipment = db.query(Shipment).filter(\n        Shipment.id == shipment_id,\n        Shipment.tenant_id == tenant_id,\n    ).first()',
        '    q = db.query(Shipment).filter(\n        Shipment.id == shipment_id,\n        Shipment.tenant_id == tenant_id,\n    )\n    if current_user.role == "hub_manager" and current_user.hub_id:\n        q = q.filter(Shipment.hub_id == current_user.hub_id)\n    shipment = q.first()'
    )
])

# Let's also check get_shipment_lookup in operations.py
patch_file("backend/app/api/operations.py", [
    (
        '    shipment = db.query(Shipment).filter(\n        Shipment.booking_number == q,\n        Shipment.tenant_id == tenant_id\n    ).first()',
        '    query = db.query(Shipment).filter(\n        Shipment.booking_number == q,\n        Shipment.tenant_id == tenant_id\n    )\n    if current_user.role == "hub_manager" and current_user.hub_id:\n        query = query.filter(Shipment.hub_id == current_user.hub_id)\n    shipment = query.first()'
    )
])

