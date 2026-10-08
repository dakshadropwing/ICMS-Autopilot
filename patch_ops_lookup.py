with open("backend/app/api/operations.py", "r") as f:
    c = f.read()

old = """    shipment = resolve_shipment(db, needle)
    if not shipment or shipment.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail=f"Shipment '{needle}' not found.")
    return _to_admin_out(shipment)"""

new = """    shipment = resolve_shipment(db, needle)
    if not shipment or shipment.tenant_id != tenant_id:
        raise HTTPException(status_code=404, detail=f"Shipment '{needle}' not found.")
    if current_user.role == "hub_manager" and current_user.hub_id and shipment.hub_id != current_user.hub_id:
        raise HTTPException(status_code=404, detail=f"Shipment '{needle}' not found in your hub.")
    return _to_admin_out(shipment)"""

if old in c:
    with open("backend/app/api/operations.py", "w") as f:
        f.write(c.replace(old, new))
else:
    print("Not found")
