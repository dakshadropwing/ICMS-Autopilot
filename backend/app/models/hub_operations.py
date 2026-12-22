"""Normalized operational models for complete Hub Management:
- HubMergeLog (immutable hub consolidation snapshots)
- HubBag (persisted Master AWB sortation bags)
- HubInventoryRecord & HubInventoryScan (physical custody, bin location, aging & damage tracking)
- HubHandover & HubHandoverItem (inter-hub and linehaul handover queue + acknowledgements)
- HubDispatchHall & HubDispatchLane (sorting lanes, dock staging & carrier/vehicle allocation)
- HubStaffShift (shift scheduling & attendance check-in/out)
"""
import datetime
from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.base_class import Base


class HubMergeLog(Base):
    __tablename__ = "hub_merge_logs"
    __table_args__ = (
        Index("ix_hub_merge_logs_tenant_source", "tenant_id", "source_hub_id"),
        Index("ix_hub_merge_logs_tenant_target", "tenant_id", "target_hub_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    source_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False)
    target_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False)
    merged_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    reason = Column(Text, nullable=True)
    transfer_open_shipments = Column(Boolean, default=True, nullable=False)
    transfer_staff = Column(Boolean, default=True, nullable=False)
    merge_pincodes = Column(Boolean, default=True, nullable=False)
    summary_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class HubBag(Base):
    __tablename__ = "hub_bags"
    __table_args__ = (
        UniqueConstraint("tenant_id", "bag_tag", name="uq_hub_bags_tenant_tag"),
        Index("ix_hub_bags_hub_status", "hub_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    bag_tag = Column(String(80), nullable=False)
    destination_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True)
    destination_hub_code = Column(String(40), nullable=False)
    cage_id = Column(String(60), nullable=True)
    seal_number = Column(String(80), nullable=True)
    status = Column(String(30), default="sealed", nullable=False)  # open | sealed | dispatched | received
    total_shipments = Column(Integer, default=0, nullable=False)
    expected_weight_kg = Column(Float, default=0.0, nullable=False)
    scale_weight_kg = Column(Float, default=0.0, nullable=False)
    discrepancy_pct = Column(Float, default=0.0, nullable=False)
    weight_discrepancy_flag = Column(Boolean, default=False, nullable=False)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    sealed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class HubInventoryRecord(Base):
    __tablename__ = "hub_inventory_records"
    __table_args__ = (
        UniqueConstraint("shipment_id", name="uq_hub_inventory_shipment"),
        Index("ix_hub_inv_tenant_hub_state", "tenant_id", "hub_id", "custody_state"),
        Index("ix_hub_inv_hub_arrived", "tenant_id", "hub_id", "custody_state", "arrived_at"),
        Index("ix_hub_inv_hub_cond", "tenant_id", "hub_id", "condition_status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False)
    custody_state = Column(String(40), default="in_hub", nullable=False)
    # in_hub | bagged | staged_dispatch | in_transit_inter_hub | discrepancy | missing | damaged | released
    bin_location = Column(String(60), nullable=True)
    bay_code = Column(String(60), nullable=True)
    bag_id = Column(Integer, ForeignKey("hub_bags.id", ondelete="SET NULL"), nullable=True)
    condition_status = Column(String(30), default="good", nullable=False)  # good | damaged | tampered | missing
    condition_notes = Column(Text, nullable=True)
    arrived_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    last_scanned_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    last_scanned_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)


class HubInventoryScan(Base):
    __tablename__ = "hub_inventory_scans"
    __table_args__ = (
        Index("ix_hub_inv_scans_hub_time", "hub_id", "scanned_at"),
        Index("ix_hub_inv_scans_tenant_hub_time", "tenant_id", "hub_id", "scanned_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False, index=True)
    scan_type = Column(String(40), nullable=False)  # inward | putaway | cycle_count | bag_seal | dispatch | damage | missing
    bin_location = Column(String(60), nullable=True)
    scanner_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    notes = Column(Text, nullable=True)
    scanned_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class HubHandover(Base):
    __tablename__ = "hub_handovers"
    __table_args__ = (
        UniqueConstraint("tenant_id", "handover_no", name="uq_hub_handovers_tenant_no"),
        Index("ix_hub_handovers_from_status", "from_hub_id", "status"),
        Index("ix_hub_handovers_to_status", "to_hub_id", "status"),
        Index("ix_hub_ho_tenant_to_status", "tenant_id", "to_hub_id", "status"),
        Index("ix_hub_ho_tenant_from_status", "tenant_id", "from_hub_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    handover_no = Column(String(80), nullable=False)
    handover_type = Column(String(30), default="inter_hub", nullable=False)  # inter_hub | carrier_linehaul
    from_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    to_hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=True, index=True)
    manifest_id = Column(Integer, ForeignKey("manifests.id", ondelete="SET NULL"), nullable=True)
    vehicle_no = Column(String(60), nullable=True)
    driver_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    seal_number = Column(String(80), nullable=True)
    status = Column(String(30), default="in_transit", nullable=False)
    # pending | in_transit | arrived | acknowledged | discrepancy | rejected | cancelled
    total_shipments = Column(Integer, default=0, nullable=False)
    received_shipments = Column(Integer, default=0, nullable=False)
    notes = Column(Text, nullable=True)
    discrepancy_notes = Column(Text, nullable=True)
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    acknowledged_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    dispatched_at = Column(DateTime, nullable=True)
    arrived_at = Column(DateTime, nullable=True)
    acknowledged_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    items = relationship("HubHandoverItem", back_populates="handover", cascade="all, delete-orphan")


class HubHandoverItem(Base):
    __tablename__ = "hub_handover_items"
    __table_args__ = (
        Index("ix_hub_handover_items_handover", "handover_id"),
        Index("ix_hub_handover_items_shipment", "shipment_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    handover_id = Column(Integer, ForeignKey("hub_handovers.id", ondelete="CASCADE"), nullable=False)
    shipment_id = Column(Integer, ForeignKey("shipments.id", ondelete="CASCADE"), nullable=False)
    awb_number = Column(String(100), nullable=False)
    bag_id = Column(Integer, ForeignKey("hub_bags.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(30), default="pending", nullable=False)  # pending | received | missing | damaged | rejected
    expected_weight_kg = Column(Float, nullable=True)
    received_weight_kg = Column(Float, nullable=True)
    notes = Column(Text, nullable=True)
    scanned_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    scanned_at = Column(DateTime, nullable=True)

    handover = relationship("HubHandover", back_populates="items")


class HubDispatchHall(Base):
    __tablename__ = "hub_dispatch_halls"
    __table_args__ = (
        UniqueConstraint("hub_id", "code", name="uq_hub_dispatch_halls_code"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(40), nullable=False)
    carrier_focus = Column(String(80), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class HubDispatchLane(Base):
    __tablename__ = "hub_dispatch_lanes"
    __table_args__ = (
        UniqueConstraint("hub_id", "lane_code", name="uq_hub_dispatch_lanes_code"),
        Index("ix_hub_lanes_tenant_hub_status", "tenant_id", "hub_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    hall_id = Column(Integer, ForeignKey("hub_dispatch_halls.id", ondelete="SET NULL"), nullable=True)
    lane_code = Column(String(40), nullable=False)
    name = Column(String(120), nullable=False)
    carrier_code = Column(String(60), nullable=True)
    destination_zone = Column(String(120), nullable=True)
    vehicle_no = Column(String(60), nullable=True)
    driver_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    dock_door = Column(String(40), nullable=True)
    status = Column(String(30), default="open", nullable=False)  # open | loading | dispatched | closed
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)


class HubStaffShift(Base):
    __tablename__ = "hub_staff_shifts"
    __table_args__ = (
        Index("ix_hub_staff_shifts_hub_date", "hub_id", "shift_date"),
        Index("ix_hub_shifts_hub_status_created", "hub_id", "status", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    tenant_id = Column(Integer, ForeignKey("tenants.id"), nullable=False, index=True)
    hub_id = Column(Integer, ForeignKey("hubs.id"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    shift_date = Column(Date, nullable=False)
    shift_name = Column(String(60), nullable=False)  # Morning | Evening | Night
    start_time = Column(String(20), nullable=False)
    end_time = Column(String(20), nullable=False)
    work_role = Column(String(40), nullable=True)
    status = Column(String(30), default="scheduled", nullable=False)  # scheduled | active | completed | absent
    checked_in_at = Column(DateTime, nullable=True)
    checked_out_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow, nullable=False)
