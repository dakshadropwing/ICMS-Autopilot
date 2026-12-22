"""Strict Pydantic schemas for the Hub Management AI Agent (Prompt 2)."""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

HubAgentIntentType = Literal[
    "hub_create",
    "hub_update",
    "hub_status",
    "hub_merge",
    "hub_list",
    "handover_queue",
    "handover_dispatch",
    "handover_accept",
    "handover_reject",
    "inventory_status",
    "inventory_reconcile",
    "dispatch_hall_management",
    "dispatch_lane_management",
    "hub_staff_management",
    "hub_staff_transfer",
    "hub_report",
    "hub_performance",
    "unknown",
]


def _clean_opt_str(v: Any) -> Any:
    if isinstance(v, str):
        s = v.strip()
        return s if s else None
    return v


def _norm_hub_type(v: Any) -> Any:
    if v is None:
        return None
    s = str(v).strip().lower().replace("-", "_").replace(" ", "_")
    aliases = {
        "mother": "mother_hub",
        "motherhub": "mother_hub",
        "micro": "micro_hub",
        "microhub": "micro_hub",
    }
    return aliases.get(s, s)


class HubCreateIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=150)
    code: str = Field(..., min_length=2, max_length=20)
    hub_type: Literal["mother_hub", "spoke", "micro_hub", "gateway"] = "spoke"
    city: str = Field(..., min_length=2, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    pincode: Optional[str] = Field(default=None, min_length=6, max_length=10)
    address: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, max_length=20)
    daily_capacity: int = Field(default=500, ge=0, le=500000)
    operating_hours: str = Field(default="08:00 AM - 08:00 PM", max_length=100)
    serviceable_pincodes: Optional[str] = Field(default=None, max_length=2000)
    manager_id: Optional[int] = Field(default=None, gt=0)
    manager_query: Optional[str] = Field(default=None, max_length=150)

    @field_validator("hub_type", mode="before")
    @classmethod
    def _val_type(cls, v: Any) -> Any:
        return _norm_hub_type(v) or "spoke"


class HubUpdateIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    code: Optional[str] = Field(default=None, min_length=2, max_length=20)
    hub_type: Optional[Literal["mother_hub", "spoke", "micro_hub", "gateway"]] = None
    city: Optional[str] = Field(default=None, min_length=2, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    pincode: Optional[str] = Field(default=None, min_length=6, max_length=10)
    address: Optional[str] = Field(default=None, max_length=300)
    phone: Optional[str] = Field(default=None, max_length=20)
    daily_capacity: Optional[int] = Field(default=None, ge=0, le=500000)
    operating_hours: Optional[str] = Field(default=None, max_length=100)
    serviceable_pincodes: Optional[str] = Field(default=None, max_length=2000)
    manager_id: Optional[int] = Field(default=None, gt=0)

    @field_validator("hub_type", mode="before")
    @classmethod
    def _val_type(cls, v: Any) -> Any:
        return _norm_hub_type(v)


class HubStatusIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    is_active: bool
    reason: Optional[str] = Field(default=None, max_length=500)


class HubMergeIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_hub_id: int = Field(..., gt=0)
    target_hub_id: int = Field(..., gt=0)
    transfer_open_shipments: bool = True
    preserve_closed_history: bool = True
    transfer_staff: bool = True
    merge_pincodes: bool = True
    reason: Optional[str] = Field(default=None, max_length=500)


class HandoverOperationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    handover_id: Optional[int] = Field(default=None, gt=0)
    action: Literal["queue", "dispatch", "accept", "reject"] = "queue"
    direction: Literal["all", "incoming", "outgoing", "history"] = "all"
    status_filter: Optional[str] = None
    destination_hub_id: Optional[int] = Field(default=None, gt=0)
    shipment_ids: Optional[List[int]] = None
    scanned_codes: Optional[List[str]] = None
    vehicle_no: Optional[str] = Field(default=None, max_length=60)
    seal_number: Optional[str] = Field(default=None, max_length=60)
    reason: Optional[str] = Field(default=None, max_length=500)


class InventoryScanIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    code: str = Field(..., min_length=2, max_length=80)
    scan_type: Literal[
        "inward", "putaway", "cycle_count", "dispatch", "damage", "missing"
    ] = "putaway"
    bin_location: Optional[str] = Field(default=None, max_length=50)
    condition_status: Optional[Literal["good", "damaged", "tampered", "missing"]] = None
    condition_notes: Optional[str] = Field(default=None, max_length=500)


class InventoryReconcileIntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    scanned_codes: List[str] = Field(default_factory=list)
    bin_location: Optional[str] = Field(default=None, max_length=50)
    mark_unseen_missing: bool = False


class DispatchHallConfigPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    action: Literal["list", "create", "update"] = "list"
    hall_id: Optional[int] = Field(default=None, gt=0)
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    code: Optional[str] = Field(default=None, min_length=2, max_length=30)
    carrier_focus: Optional[str] = Field(default=None, max_length=50)
    is_active: Optional[bool] = None


class DispatchLaneConfigPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    action: Literal[
        "list",
        "create",
        "update",
        "assign_shipments",
        "prepare_manifest",
        "confirm_dispatch",
    ] = "list"
    lane_id: Optional[int] = Field(default=None, gt=0)
    lane_code: Optional[str] = Field(default=None, max_length=30)
    name: Optional[str] = Field(default=None, max_length=100)
    hall_id: Optional[int] = Field(default=None, gt=0)
    carrier_code: Optional[str] = Field(default=None, max_length=50)
    destination_zone: Optional[str] = Field(default=None, max_length=100)
    vehicle_no: Optional[str] = Field(default=None, max_length=60)
    driver_id: Optional[int] = Field(default=None, gt=0)
    dock_door: Optional[str] = Field(default=None, max_length=40)
    shipment_ids: Optional[List[int]] = None
    is_active: Optional[bool] = None
    dispatch_notes: Optional[str] = Field(default=None, max_length=500)


class HubStaffAssignPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: int = Field(..., gt=0)
    action: Literal["list", "roster", "assign", "update"] = "list"
    user_id: Optional[int] = Field(default=None, gt=0)
    role: Optional[
        Literal[
            "hub_manager",
            "operations",
            "pickup_executive",
            "driver",
            "sorting_staff",
            "dispatch_staff",
        ]
    ] = None
    is_on_duty: Optional[bool] = None


class HubStaffTransferPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_hub_id: int = Field(..., gt=0)
    target_hub_id: int = Field(..., gt=0)
    user_id: int = Field(..., gt=0)
    reason: Optional[str] = Field(default=None, max_length=500)


class HubReportRequestPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    hub_id: Optional[int] = Field(default=None, gt=0)
    compare_hub_id: Optional[int] = Field(default=None, gt=0)
    report_type: Literal[
        "dashboard",
        "operational",
        "inventory",
        "handover",
        "dispatch",
        "staff",
        "performance",
        "network",
    ] = "operational"
    days: int = Field(default=7, ge=1, le=90)


class HubAgentExtraction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: HubAgentIntentType = "unknown"
    confirmation_intent: Optional[Literal["confirm", "cancel"]] = None

    hub_query: Optional[str] = None
    target_hub_query: Optional[str] = None
    name: Optional[str] = None
    code: Optional[str] = None
    hub_type: Optional[Literal["mother_hub", "spoke", "micro_hub", "gateway"]] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    daily_capacity: Optional[int] = Field(default=None, ge=0, le=500000)
    operating_hours: Optional[str] = None
    serviceable_pincodes: Optional[str] = None
    manager_query: Optional[str] = None
    is_active: Optional[bool] = None
    reason: Optional[str] = None

    # Merge options
    transfer_open_shipments: Optional[bool] = None
    transfer_staff: Optional[bool] = None
    merge_pincodes: Optional[bool] = None

    # Handover fields
    handover_id: Optional[int] = Field(default=None, gt=0)
    handover_ref: Optional[str] = None
    direction: Optional[Literal["all", "incoming", "outgoing", "history"]] = None
    status_filter: Optional[str] = None
    vehicle_no: Optional[str] = None
    seal_number: Optional[str] = None

    # Inventory fields
    min_age_hours: Optional[float] = Field(default=None, ge=0)
    bin_location: Optional[str] = None
    scanned_codes: Optional[List[str]] = None
    mark_unseen_missing: Optional[bool] = None
    condition_filter: Optional[str] = None

    # Dispatch hall / lane fields
    sub_action: Optional[str] = None
    hall_code: Optional[str] = None
    hall_name: Optional[str] = None
    lane_code: Optional[str] = None
    lane_name: Optional[str] = None
    carrier_code: Optional[str] = None
    destination_zone: Optional[str] = None
    dock_door: Optional[str] = None
    shipment_ids: Optional[List[int]] = None

    # Staff fields
    staff_query: Optional[str] = None
    staff_role: Optional[str] = None
    is_on_duty: Optional[bool] = None

    # Reporting fields
    days: Optional[int] = Field(default=None, ge=1, le=90)
    report_section: Optional[str] = None
    follow_up_question: Optional[str] = None

    @field_validator("hub_type", mode="before")
    @classmethod
    def _val_hub_type(cls, v: Any) -> Any:
        cleaned = _clean_opt_str(v)
        return _norm_hub_type(cleaned) if cleaned else None

    @field_validator(
        "hub_query",
        "target_hub_query",
        "name",
        "code",
        "city",
        "state",
        "pincode",
        "address",
        "phone",
        "operating_hours",
        "serviceable_pincodes",
        "manager_query",
        "reason",
        "handover_ref",
        "status_filter",
        "vehicle_no",
        "seal_number",
        "bin_location",
        "condition_filter",
        "sub_action",
        "hall_code",
        "hall_name",
        "lane_code",
        "lane_name",
        "carrier_code",
        "destination_zone",
        "dock_door",
        "staff_query",
        "staff_role",
        "report_section",
        "follow_up_question",
        mode="before",
    )
    @classmethod
    def _strip_strings(cls, v: Any) -> Any:
        return _clean_opt_str(v)


class HubAgentMessageIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(..., min_length=1, max_length=4000)
    session_id: Optional[str] = Field(default=None, max_length=128)
    hub_id: Optional[int] = Field(default=None, gt=0)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class HubAgentConfirmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirmation_token: str = Field(..., min_length=16, max_length=256)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class HubAgentMessageOut(BaseModel):
    session_id: str
    status: str  # ok | needs_more_info | needs_confirmation | action_taken | cancelled | invalid_input | unavailable | forbidden
    intent: str
    reply: str
    pending_confirmation: bool = False
    confirmation_token: Optional[str] = None
    confirmation_expires_at: Optional[str] = None
    preview: Optional[Dict[str, Any]] = None
    action_result: Optional[Dict[str, Any]] = None
    missing_fields: List[str] = Field(default_factory=list)


class HubAgentCapabilitiesOut(BaseModel):
    role: str
    tenant_id: int
    allowed_intents: List[str] = []
    can_manage_hubs: bool = False
    can_operate_floor: bool = False
    can_manage_staff: bool = False


class HubAgentOverviewOut(BaseModel):
    total_hubs: int
    active_hubs: int
    total_inventory: int
    total_over_48h: int
    total_pending_handovers: int
    total_open_exceptions: int
    total_staff: int
    total_on_duty_staff: int
    total_daily_capacity: int
    hubs: List[Dict[str, Any]] = []


class HubAgentContextOut(BaseModel):
    hub_id: int
    hub_name: str
    hub_code: Optional[str] = None
    hub_type: str
    is_active: bool
    capacity: Dict[str, Any]
    operational_summary: Dict[str, Any]
    aging_summary: Dict[str, Any]
    report_snapshot: Dict[str, Any]
    timestamp: datetime.datetime
