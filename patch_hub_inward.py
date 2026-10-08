with open("backend/app/api/field.py", "r") as f:
    c = f.read()

logic_old = """    if req.actual_weight is not None and req.actual_weight > 0:
        shipment.actual_weight = req.actual_weight
    shipment.updated_at = datetime.datetime.utcnow()"""

logic_new = """    if req.actual_weight is not None and req.actual_weight > 0:
        shipment.actual_weight = req.actual_weight
    if req.photo_data:
        # Assuming photo_data is a URL or base64. In a real app we'd upload base64 to S3.
        # Here we just save it so it's viewable.
        shipment.package_photo_url = req.photo_data
    if req.hub_notes:
        shipment.notes = req.hub_notes
        
    shipment.updated_at = datetime.datetime.utcnow()"""

c = c.replace(logic_old, logic_new)

with open("backend/app/api/field.py", "w") as f:
    f.write(c)
