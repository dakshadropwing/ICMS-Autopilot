import re

with open("backend/app/api/fulfilment.py", "r") as f:
    c = f.read()

model_addition = """
class CompletePickupIn(BaseModel):
    actual_weight: Optional[float] = None
    package_photo_url: Optional[str] = None
    scale_photo_url: Optional[str] = None
    notes: Optional[str] = None

"""

c = c.replace(
    "class CompletePickupOut(BaseModel):",
    model_addition + "class CompletePickupOut(BaseModel):"
)

sig_old = """def complete_pickup(
    shipment_id: int,
    db: Session = Depends(get_db),"""
sig_new = """def complete_pickup(
    shipment_id: int,
    body: Optional[CompletePickupIn] = None,
    db: Session = Depends(get_db),"""

c = c.replace(sig_old, sig_new)

logic_old = """    # Atomic state transition
    shipment.status = "picked_up"
    shipment.updated_at = now"""

logic_new = """    # Apply submitted details
    if body:
        if body.actual_weight:
            shipment.actual_weight = body.actual_weight
        if body.package_photo_url:
            shipment.package_photo_url = body.package_photo_url
        if body.scale_photo_url:
            shipment.scale_photo_url = body.scale_photo_url
        if body.notes:
            shipment.notes = body.notes

    # Atomic state transition
    shipment.status = "picked_up"
    shipment.updated_at = now"""

c = c.replace(logic_old, logic_new)

with open("backend/app/api/fulfilment.py", "w") as f:
    f.write(c)
