import re

# 1. Update Shipment Model
with open("backend/app/models/shipment.py", "r") as f:
    c = f.read()
if "pickup_notes =" not in c:
    c = c.replace(
        "payment_mode = Column(String",
        "pickup_notes = Column(Text, nullable=True)\n    payment_mode = Column(String"
    )
    with open("backend/app/models/shipment.py", "w") as f:
        f.write(c)

# 2. Update ShipmentOut Schema
with open("backend/app/schemas/shipment.py", "r") as f:
    c = f.read()
if "pickup_notes:" not in c:
    c = c.replace(
        "scale_photo_url: Optional[str] = None",
        "scale_photo_url: Optional[str] = None\n    pickup_notes: Optional[str] = None"
    )
    with open("backend/app/schemas/shipment.py", "w") as f:
        f.write(c)

# 3. Update API endpoints
with open("backend/app/api/fulfilment.py", "r") as f:
    c = f.read()
c = c.replace("shipment.notes = body.notes", "shipment.pickup_notes = body.notes")
with open("backend/app/api/fulfilment.py", "w") as f:
    f.write(c)

with open("backend/app/api/field.py", "r") as f:
    c = f.read()
c = c.replace("shipment.notes = req.hub_notes", "shipment.pickup_notes = req.hub_notes")
with open("backend/app/api/field.py", "w") as f:
    f.write(c)

# 4. Update Frontend
with open("apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx", "r") as f:
    c = f.read()
c = c.replace("{shipment.notes ||", "{shipment.pickup_notes ||")
with open("apps/admin/src/app/(portal)/components/ShipmentDetailModal.tsx", "w") as f:
    f.write(c)

