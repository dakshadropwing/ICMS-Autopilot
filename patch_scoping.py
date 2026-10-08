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

# Patch admin.py
patch_file("backend/app/api/admin.py", [
    (
        "    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)",
        "    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)\n    if current_user.role == 'hub_manager' and current_user.hub_id:\n        q = q.filter(Shipment.hub_id == current_user.hub_id)"
    ),
    (
        "    shipments = (\n        db.query(Shipment)",
        "    q = db.query(Shipment)\n    if current_user.role == 'hub_manager' and current_user.hub_id:\n        q = q.filter(Shipment.hub_id == current_user.hub_id)\n    \n    shipments = (\n        q"
    ),
    (
        "    if hub_id is not None:\n        q = q.filter(User.hub_id == hub_id)",
        "    if current_user.role == 'hub_manager' and current_user.hub_id:\n        q = q.filter(User.hub_id == current_user.hub_id)\n    elif hub_id is not None:\n        q = q.filter(User.hub_id == hub_id)"
    )
])

# Patch operations.py
patch_file("backend/app/api/operations.py", [
    (
        "    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)",
        "    q = db.query(Shipment).filter(Shipment.tenant_id == tenant_id)\n    if current_user.role == 'hub_manager' and current_user.hub_id:\n        q = q.filter(Shipment.hub_id == current_user.hub_id)"
    )
])
