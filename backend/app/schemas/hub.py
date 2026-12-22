from pydantic import BaseModel, Field, field_validator
from typing import List, Optional
import datetime

from app.schemas.user import UserOut
from app.schemas.shipment import ShipmentAdminOut


class HubStatsOut(BaseModel):
    total_shipments: int = 0
    pickups_today: int = 0
    inwarded_today: int = 0
    delivered_today: int = 0
    in_hub_count: int = 0
    pending_pickups: int = 0
    staff_count: int = 0
    active_staff_count: int = 0
    cash_collected_today: float = 0.0
    cash_pending: float = 0.0


VALID_HUB_TYPES = ("mother_hub", "spoke", "micro_hub", "gateway")


class HubOut(BaseModel):
    id: int
    tenant_id: int
    name: str
    code: Optional[str] = None
    hub_type: str = "spoke"
    manager_id: Optional[int] = None
    manager_name: Optional[str] = None
    merged_into_hub_id: Optional[int] = None
    merged_at: Optional[datetime.datetime] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = None
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    dispatch_mode: str = "automated"
    is_active: bool
    created_at: Optional[datetime.datetime] = None
    updated_at: Optional[datetime.datetime] = None
    staff_count: Optional[int] = None

    model_config = {"from_attributes": True}


class HubDetailOut(HubOut):
    staff: List[UserOut] = []
    shipments: List[ShipmentAdminOut] = []
    stats: Optional[HubStatsOut] = None


class HubCreate(BaseModel):
    name: str
    code: Optional[str] = None
    hub_type: Optional[str] = "spoke"
    manager_id: Optional[int] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = Field(None, ge=0)
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    dispatch_mode: Optional[str] = "automated"

    @field_validator("hub_type")
    @classmethod
    def _validate_hub_type(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return "spoke"
        norm = v.strip().lower()
        if norm not in VALID_HUB_TYPES:
            raise ValueError(
                f"Invalid hub_type '{v}'. Allowed: {', '.join(VALID_HUB_TYPES)}."
            )
        return norm


class HubUpdate(BaseModel):
    name: Optional[str] = None
    code: Optional[str] = None
    hub_type: Optional[str] = None
    manager_id: Optional[int] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    phone: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    daily_capacity: Optional[int] = Field(None, ge=0)
    operating_hours: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    dispatch_mode: Optional[str] = None
    is_active: Optional[bool] = None

    @field_validator("hub_type")
    @classmethod
    def _validate_hub_type_opt(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        norm = v.strip().lower()
        if norm not in VALID_HUB_TYPES:
            raise ValueError(
                f"Invalid hub_type '{v}'. Allowed: {', '.join(VALID_HUB_TYPES)}."
            )
        return norm


class HubRiderAssignIn(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    rider_id: Optional[int] = None
    user_id: Optional[int] = None


class HubAutoDispatchOut(BaseModel):
    hub_id: int
    hub_name: str
    total_evaluated: int = 0
    assigned_count: int = 0
    pending_count: int = 0
    assigned_shipments: List[ShipmentAdminOut] = []


class HubStaffAssign(BaseModel):
    user_id: int


class HubBulkStaffAssign(BaseModel):
    user_ids: List[int]


class HubBulkStaffUnassign(BaseModel):
    user_ids: List[int]


class HubStaffCreate(BaseModel):
    email: str
    password: str
    full_name: str
    phone: Optional[str] = None
    role: str

    @field_validator("full_name")
    @classmethod
    def _full_name_required(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("Full name is required")
        return v


class HubShipmentAssign(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None


class HubBulkShipmentAssign(BaseModel):
    shipment_ids: Optional[List[int]] = None
    booking_numbers: Optional[List[str]] = None


class HubMergeRequest(BaseModel):
    target_hub_id: int
    transfer_open_shipments: bool = True
    preserve_closed_history: bool = True
    transfer_staff: bool = True
    merge_pincodes: bool = True
    reason: Optional[str] = None
    confirmation_token: Optional[str] = None


class HubMergePreviewOut(BaseModel):
    source_hub_id: int
    source_hub_name: str
    source_hub_code: Optional[str] = None
    target_hub_id: int
    target_hub_name: str
    target_hub_code: Optional[str] = None
    can_merge: bool
    blockers: List[str] = []
    warnings: List[str] = []
    staff_to_transfer: int = 0
    open_shipments_to_transfer: int = 0
    closed_shipments_preserved: int = 0
    pending_pickups_count: int = 0
    open_manifests_count: int = 0
    pending_handovers_count: int = 0
    unreconciled_cash_count: int = 0
    pending_rider_apps_count: int = 0
    merged_pincodes_count: int = 0
    confirmation_token: Optional[str] = None
    confirmation_expires_at: Optional[str] = None


class HubMergeOut(HubOut):
    merge_log_id: Optional[int] = None
    staff_transferred: int = 0
    shipments_transferred: int = 0
    closed_shipments_preserved: int = 0
    rider_apps_transferred: int = 0


class HubMergeLogOut(BaseModel):
    id: int
    source_hub_id: int
    target_hub_id: int
    merged_by_id: Optional[int] = None
    reason: Optional[str] = None
    summary_json: str
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class HubInventoryScanIn(BaseModel):
    code: str
    scan_type: str = "putaway"  # inward | putaway | cycle_count | damage | missing
    bin_location: Optional[str] = None
    bay_code: Optional[str] = None
    condition_status: Optional[str] = None  # good | damaged | tampered | missing
    condition_notes: Optional[str] = None


class HubInventoryItemOut(BaseModel):
    id: int
    hub_id: int
    shipment_id: int
    booking_number: str
    awb_number: Optional[str] = None
    shipment_status: str
    receiver_country: Optional[str] = None
    courier_name: Optional[str] = None
    chargeable_weight: float = 0.0
    custody_state: str
    bin_location: Optional[str] = None
    bay_code: Optional[str] = None
    bag_id: Optional[int] = None
    condition_status: str
    condition_notes: Optional[str] = None
    arrived_at: datetime.datetime
    last_scanned_at: datetime.datetime
    age_hours: float = 0.0
    age_bucket: str


class HubInventoryListOut(BaseModel):
    hub_id: int
    total_items: int
    damaged_count: int
    missing_count: int
    unscanned_attributed_count: int
    aging_summary: dict
    items: List[HubInventoryItemOut] = []


class HubInventoryReconcileIn(BaseModel):
    scanned_codes: List[str]
    bin_location: Optional[str] = None
    mark_unseen_missing: bool = False


class HubInventoryReconcileOut(BaseModel):
    hub_id: int
    expected_count: int
    matched_count: int
    matched_bookings: List[str] = []
    unexpected_codes: List[str] = []
    missing_count: int
    missing_bookings: List[str] = []
    marked_missing: bool = False


class HubBagRecordOut(BaseModel):
    id: int
    hub_id: int
    bag_tag: str
    destination_hub_id: Optional[int] = None
    destination_hub_code: str
    cage_id: Optional[str] = None
    seal_number: Optional[str] = None
    status: str
    total_shipments: int
    expected_weight_kg: float
    scale_weight_kg: float
    discrepancy_pct: float
    weight_discrepancy_flag: bool
    sealed_at: Optional[datetime.datetime] = None

    model_config = {"from_attributes": True}


class HubStatusUpdateIn(BaseModel):
    is_active: bool
    reason: Optional[str] = None


class HubCapacityOut(BaseModel):
    hub_id: int
    daily_capacity: int = 0
    active_inventory_count: int = 0
    open_shipments_count: int = 0
    current_load: int = 0
    utilization_pct: float = 0.0
    remaining_headroom: Optional[int] = None


class HubOperationalSummaryOut(HubCapacityOut):
    hub_name: str
    hub_code: Optional[str] = None
    hub_type: str = "spoke"
    is_active: bool
    open_handovers: int = 0
    open_manifests: int = 0
    active_inventory: int = 0
    loading_lanes: int = 0
    staff_count: int = 0


class HubMergeValidationOut(BaseModel):
    valid: bool
    blockers: List[str] = []
    warnings: List[str] = []
    assessment: dict


class HubInventoryExceptionIn(BaseModel):
    shipment_id: int
    condition_status: str  # damaged | tampered | missing
    notes: Optional[str] = None


class HubInventoryScanEventOut(BaseModel):
    id: int
    scan_type: str
    bin_location: Optional[str] = None
    scanner_id: Optional[int] = None
    notes: Optional[str] = None
    scanned_at: datetime.datetime


class HubInventoryDetailOut(HubInventoryItemOut):
    scan_history: List[HubInventoryScanEventOut] = []


class HubInventoryAgingReportOut(BaseModel):
    hub_id: int
    total_items: int = 0
    aging_summary: dict
    over_48h_items: List[HubInventoryItemOut] = []


class HubDispatchHallUpdateIn(BaseModel):
    name: Optional[str] = None
    carrier_focus: Optional[str] = None
    is_active: Optional[bool] = None


class HubStaffAssignmentUpdateIn(BaseModel):
    is_on_duty: Optional[bool] = None
    role: Optional[str] = None


class HubHandoverDispatchIn(BaseModel):
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    seal_number: Optional[str] = None


class HubHandoverCreateIn(BaseModel):
    destination_hub_id: int
    shipment_ids: List[int]
    initial_status: str = "in_transit"  # draft | in_transit
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    seal_number: Optional[str] = None
    notes: Optional[str] = None


class HubHandoverItemDecisionIn(BaseModel):
    shipment_id: int
    status: str = "received"  # received | missing | damaged | rejected
    received_weight_kg: Optional[float] = None
    notes: Optional[str] = None


class HubHandoverAcknowledgeIn(BaseModel):
    scanned_codes: Optional[List[str]] = None
    item_decisions: Optional[List[HubHandoverItemDecisionIn]] = None
    discrepancy_notes: Optional[str] = None


class HubHandoverRejectIn(BaseModel):
    reason: str = Field(..., min_length=3)


class HubHandoverItemOut(BaseModel):
    id: int
    handover_id: int
    shipment_id: int
    awb_number: str
    bag_id: Optional[int] = None
    status: str
    expected_weight_kg: Optional[float] = None
    received_weight_kg: Optional[float] = None
    notes: Optional[str] = None
    scanned_at: Optional[datetime.datetime] = None


class HubHandoverOut(BaseModel):
    id: int
    handover_no: str
    handover_type: str
    from_hub_id: int
    from_hub_name: Optional[str] = None
    from_hub_code: Optional[str] = None
    to_hub_id: Optional[int] = None
    to_hub_name: Optional[str] = None
    to_hub_code: Optional[str] = None
    manifest_id: Optional[int] = None
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    seal_number: Optional[str] = None
    status: str
    total_shipments: int
    received_shipments: int
    notes: Optional[str] = None
    discrepancy_notes: Optional[str] = None
    dispatched_at: Optional[datetime.datetime] = None
    arrived_at: Optional[datetime.datetime] = None
    acknowledged_at: Optional[datetime.datetime] = None
    created_at: Optional[datetime.datetime] = None
    items: List[HubHandoverItemOut] = []


class HubDispatchHallCreateIn(BaseModel):
    name: str
    code: str
    carrier_focus: Optional[str] = None


class HubDispatchHallOut(BaseModel):
    id: int
    hub_id: int
    name: str
    code: str
    carrier_focus: Optional[str] = None
    is_active: bool
    created_at: datetime.datetime

    model_config = {"from_attributes": True}


class HubDispatchLaneCreateIn(BaseModel):
    lane_code: str
    name: str
    hall_id: Optional[int] = None
    carrier_code: Optional[str] = None
    destination_zone: Optional[str] = None
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    dock_door: Optional[str] = None


class HubDispatchLaneUpdateIn(BaseModel):
    name: Optional[str] = None
    hall_id: Optional[int] = None
    carrier_code: Optional[str] = None
    destination_zone: Optional[str] = None
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    dock_door: Optional[str] = None
    status: Optional[str] = None
    is_active: Optional[bool] = None


class HubDispatchLaneOut(BaseModel):
    id: int
    hub_id: int
    hall_id: Optional[int] = None
    lane_code: str
    name: str
    carrier_code: Optional[str] = None
    destination_zone: Optional[str] = None
    vehicle_no: Optional[str] = None
    driver_id: Optional[int] = None
    driver_name: Optional[str] = None
    dock_door: Optional[str] = None
    status: str
    is_active: bool
    staged_count: int = 0
    created_at: datetime.datetime


class HubDispatchFloorOut(BaseModel):
    hub_id: int
    halls: List[HubDispatchHallOut] = []
    lanes: List[HubDispatchLaneOut] = []


class HubLaneStageIn(BaseModel):
    shipment_ids: List[int]


class HubLaneStageOut(BaseModel):
    lane_id: int
    lane_code: str
    staged_count: int
    staged_bookings: List[str] = []


class HubLaneConfirmDispatchIn(BaseModel):
    carrier_awb: Optional[str] = None
    manifest_no: Optional[str] = None
    dispatch_notes: Optional[str] = None


class HubStaffShiftCreateIn(BaseModel):
    user_id: int
    shift_date: datetime.date
    shift_name: str
    start_time: str
    end_time: str
    work_role: Optional[str] = None


class HubStaffShiftActionIn(BaseModel):
    action: str  # check_in | check_out | absent


class HubStaffShiftOut(BaseModel):
    id: int
    hub_id: int
    user_id: int
    staff_name: Optional[str] = None
    staff_role: Optional[str] = None
    shift_date: datetime.date
    shift_name: str
    start_time: str
    end_time: str
    work_role: Optional[str] = None
    status: str
    checked_in_at: Optional[datetime.datetime] = None
    checked_out_at: Optional[datetime.datetime] = None
    created_at: datetime.datetime


class HubStaffTransferIn(BaseModel):
    target_hub_id: int
    reason: Optional[str] = None


class HubStaffProductivityOut(BaseModel):
    user_id: int
    name: str
    role: str
    scans_count: int


class HubReportMetricsOut(BaseModel):
    hub_id: int
    hub_name: str
    hub_code: Optional[str] = None
    hub_type: str = "spoke"
    city: Optional[str] = None
    state: Optional[str] = None
    is_active: bool
    daily_capacity: int = 0
    window_days: int = 7
    inbound_shipments: int = 0
    inward_scans: int = 0
    outbound_shipments: int = 0
    manifests_dispatched: int = 0
    inventory_count: int = 0
    unscanned_attributed_count: int = 0
    damaged_count: int = 0
    missing_count: int = 0
    aging_under_24h: int = 0
    aging_24_to_48h: int = 0
    aging_over_48h: int = 0
    pending_incoming_handovers: int = 0
    pending_outgoing_handovers: int = 0
    discrepancy_handovers: int = 0
    acknowledged_handovers: int = 0
    total_lanes: int = 0
    active_lanes: int = 0
    dispatched_lanes: int = 0
    capacity_utilization_pct: float = 0.0
    staff_count: int = 0
    active_staff_count: int = 0
    on_duty_staff_count: int = 0
    total_scans: int = 0
    shifts_active: int = 0
    shifts_completed: int = 0
    open_exceptions_count: int = 0
    exceptions_breakdown: dict = {}
    staff_productivity: List[HubStaffProductivityOut] = []


class HubNetworkReportsOut(BaseModel):
    window_days: int
    total_hubs: int
    active_hubs: int
    total_inventory: int
    total_inbound: int
    total_outbound: int
    total_pending_handovers: int
    total_over_48h: int
    total_open_exceptions: int
    total_staff: int
    total_on_duty_staff: int
    total_daily_capacity: int
    hubs: List[HubReportMetricsOut] = []


class HubHandoverIn(BaseModel):
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    verified_scale_weight: float
    handover_photo_url: Optional[str] = None
    package_photo_url: Optional[str] = None
    seal_number: Optional[str] = None
    hub_notes: Optional[str] = None
    verify_pickup_photos: Optional[bool] = True
    discrepancy_action: Optional[str] = None
    discrepancy_reason: Optional[str] = None


class HubDispatchIn(BaseModel):
    shipment_ids: List[int]
    dispatch_type: str = "3pl_carrier"  # "3pl_carrier" | "inter_hub" | "last_mile"
    carrier_name: Optional[str] = None
    carrier_awb: Optional[str] = None
    destination_hub_id: Optional[int] = None
    driver_id: Optional[int] = None
    manifest_no: Optional[str] = None
    vehicle_no: Optional[str] = None
    dispatch_notes: Optional[str] = None


class HubDispatchOut(BaseModel):
    success: bool
    dispatched_count: int
    message: str
    manifest_no: Optional[str] = None
    shipments: List[ShipmentAdminOut] = []
