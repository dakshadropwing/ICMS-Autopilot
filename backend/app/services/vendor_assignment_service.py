"""Third-party (3PL) vendor assignment.

Vendor selection is an explicit, audited action by an authorised admin or operations user.
Nothing chooses a vendor on its own: booking leaves it "Pending Admin Assignment" (price
recommendations are display-only), carrier booking and manifest dispatch only act for a vendor
a person has assigned, and there is no default or fallback vendor. The tenant pricing setting
`carrier_assignment_mode = "auto"` is kept as future opt-in, but only takes effect when the
platform flag AUTO_VENDOR_ASSIGNMENT_ENABLED is also switched on (off by default).

Hub and pickup-executive assignment (UX-53) is a separate workflow and is not touched here.
"""
import datetime
from typing import Callable, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.delivery_partner import DeliveryPartner
from app.models.shipment import Shipment
from app.models.tracking import TrackingEvent
from app.services import audit_service

PENDING_COURIER_NAME = "Pending Admin Assignment"
PENDING_STATUS = "pending_admin_approval"
VENDOR_ASSIGN_ROLES = ("superadmin", "admin", "tenant_admin", "branch_admin", "operations", "manager")

# Once the consignment is handed to a carrier (or finished) the vendor can no longer change.
LOCKED_STATUSES = (
    "dispatched", "in_transit", "customs_cleared", "out_for_delivery",
    "delivered", "return_to_origin", "cancelled",
)
# Statuses that move to vendor_allocated when a vendor is assigned.
_ALLOCATABLE_STATUSES = ("received_hub", "weight_verified", "awb_generated")


def auto_assignment_opted_in(configured_mode: Optional[str]) -> bool:
    """True only when the tenant asks for "auto" AND the platform opt-in flag is on."""
    return (configured_mode or "").strip().lower() == "auto" and bool(
        getattr(settings, "AUTO_VENDOR_ASSIGNMENT_ENABLED", False)
    )


def vendor_assigned(shipment: Shipment) -> bool:
    """Whether a vendor has actually been assigned (not the pending placeholder)."""
    if getattr(shipment, "carrier_assignment_status", None) == PENDING_STATUS:
        return False
    name = (shipment.courier_name or "").strip()
    return bool(shipment.carrier_code or (name and name != PENDING_COURIER_NAME))


def assigned_vendor_code(shipment: Shipment) -> Optional[str]:
    """The registered carrier code of the assigned vendor, or None. Never guesses a default."""
    if not vendor_assigned(shipment):
        return None
    from app.carriers.registry import carrier_registry
    return carrier_registry.resolve_carrier_code(shipment.carrier_code or shipment.courier_name)


def list_available_vendors(db: Session) -> List[Dict[str, str]]:
    """Vendors an admin may assign: active delivery partners."""
    partners = db.query(DeliveryPartner).filter(DeliveryPartner.is_active.is_(True)).order_by(DeliveryPartner.name).all()
    return [{"code": p.code.upper(), "name": p.name} for p in partners]


def resolve_vendor(db: Session, code: Optional[str]) -> Dict[str, str]:
    """Validate the requested vendor; raises 422 if it is blank, unknown or inactive."""
    cleaned = (code or "").strip().upper()
    if not cleaned or cleaned == PENDING_COURIER_NAME.upper():
        raise HTTPException(status_code=422, detail="Select a vendor to assign.")
    partner = db.query(DeliveryPartner).filter(DeliveryPartner.code == cleaned).first()
    if partner is not None:
        if not partner.is_active:
            raise HTTPException(status_code=422, detail=f"Vendor '{cleaned}' is inactive and cannot be assigned.")
        return {"code": cleaned, "name": partner.name}
    from app.carriers.registry import carrier_registry
    adapter = carrier_registry.get(cleaned.lower())
    if adapter is not None:
        return {"code": cleaned, "name": adapter.display_name}
    raise HTTPException(status_code=422, detail=f"Unknown vendor '{code}'. Choose one of the available vendors.")


def assign_vendor(
    db: Session,
    shipment: Shipment,
    code: str,
    actor,
    *,
    courier_name: Optional[str] = None,
    service_name: Optional[str] = None,
    service_tier: Optional[str] = None,
    audit_extra: Optional[Dict] = None,
    source: str = "manual",
    advance_status: bool = True,
    after_assign: Optional[Callable[[Shipment], None]] = None,
) -> Shipment:
    """Validate and persist a manual vendor assignment, advance status, and audit it.

    Adds to the caller's session without committing so it lands with the caller's change.
    `advance_status=False` leaves the shipment status for the caller's own flow (carrier booking
    advances it on success); `after_assign` runs once the vendor is persisted, e.g. to book with it.
    """
    if getattr(actor, "role", None) not in VENDOR_ASSIGN_ROLES:
        raise HTTPException(status_code=403, detail="Only admin or operations users can assign a vendor.")
    if shipment.status in LOCKED_STATUSES:
        raise HTTPException(
            status_code=409,
            detail=f"Vendor cannot be changed: shipment is already '{shipment.status}'.",
        )
    vendor = resolve_vendor(db, code)

    before = {
        "carrier_code": shipment.carrier_code,
        "courier_name": shipment.courier_name,
        "service_name": shipment.service_name,
        "service_tier": shipment.service_tier,
        "carrier_assignment_status": shipment.carrier_assignment_status,
        "status": shipment.status,
    }
    shipment.carrier_code = vendor["code"]
    shipment.courier_name = courier_name or vendor["name"]
    if service_name:
        shipment.service_name = service_name
    if service_tier:
        shipment.service_tier = service_tier
    shipment.carrier_assignment_status = "admin_assigned"
    shipment.assignment_pending_reason = None
    if advance_status and shipment.status in _ALLOCATABLE_STATUSES:
        shipment.status = "vendor_allocated"
    shipment.updated_at = datetime.datetime.utcnow()
    if after_assign is not None:
        after_assign(shipment)

    actor_name = getattr(actor, "full_name", None) or getattr(actor, "email", None) or "admin"
    db.add(TrackingEvent(
        shipment_id=shipment.id,
        status=shipment.status,
        title="Carrier Assigned",
        source="Operations",
        location="Operations Hub",
        description=(
            f"Carrier assigned to {shipment.courier_name} ({shipment.carrier_code})"
            + (f", service {shipment.service_name}" if service_name and shipment.service_name else "")
            + f" by {actor_name}."
            + (f" 3PL Tracking: {shipment.carrier_awb}." if shipment.carrier_awb else "")
        ),
        timestamp=datetime.datetime.utcnow(),
    ))
    audit_service.record(
        db, action="CARRIER_ASSIGNMENT", actor=actor,
        entity_type="shipment", entity_id=shipment.id,
        old_value=before,
        new_value={
            "carrier_code": shipment.carrier_code,
            "courier_name": shipment.courier_name,
            "service_name": shipment.service_name,
            "service_tier": shipment.service_tier,
            "carrier_assignment_status": shipment.carrier_assignment_status,
            "status": shipment.status,
            "source": source,
            **(audit_extra or {}),
        },
    )
    return shipment
