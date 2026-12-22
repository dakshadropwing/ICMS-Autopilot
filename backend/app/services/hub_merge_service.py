"""Transactional Hub consolidation & dependency-safe merge service."""

from __future__ import annotations

import datetime
import json
import uuid
from typing import Any, Dict, List, Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.ai.governance.ops_confirmation_store import (
    OpsConfirmationError,
    issue_ops_confirmation,
    validate_and_consume_ops_confirmation,
)
from app.core.hub_observability import (
    incr_hub_counter,
    log_hub_event,
    new_operation_id,
)
from app.models.cash import CashTransaction
from app.models.hub import Hub
from app.models.hub_operations import (
    HubDispatchHall,
    HubDispatchLane,
    HubHandover,
    HubInventoryRecord,
    HubMergeLog,
)
from app.models.manifest import Manifest
from app.models.notification import Notification
from app.models.rider_application import RiderApplication
from app.models.shipment import Shipment
from app.models.user import User
from app.schemas.hub import HubMergePreviewOut, HubMergeRequest
from app.services import audit_service

TERMINAL_SHIPMENT_STATUSES = ("delivered", "cancelled", "return_to_origin")
PENDING_PICKUP_STATUSES = ("booked", "pending", "confirmed", "pickup_assigned")


def _parse_pincodes(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    seen = set()
    ordered: List[str] = []
    for part in raw.split(","):
        p = part.strip()
        if p and p not in seen:
            seen.add(p)
            ordered.append(p)
    return ordered


def _collect_merge_assessment(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    target_hub: Hub,
    transfer_open_shipments: bool = True,
    preserve_closed_history: bool = True,
    transfer_staff: bool = True,
    merge_pincodes: bool = True,
) -> Dict[str, Any]:
    blockers: List[str] = []
    warnings: List[str] = []

    if (
        source_hub.tenant_id != tenant_id
        or target_hub.tenant_id != tenant_id
        or source_hub.tenant_id != target_hub.tenant_id
    ):
        blockers.append("Cross-tenant hub merge is prohibited.")
    if source_hub.id == target_hub.id:
        blockers.append("Cannot merge a hub into itself.")
    if getattr(source_hub, "merged_into_hub_id", None) is not None:
        blockers.append(
            f"Source hub '{source_hub.name}' was already merged into Hub #{source_hub.merged_into_hub_id}."
        )
    if not target_hub.is_active:
        blockers.append(
            f"Target hub '{target_hub.name}' is inactive. Activate it before merging."
        )

    pending_handovers = (
        db.query(HubHandover)
        .filter(
            HubHandover.tenant_id == tenant_id,
            (
                (HubHandover.from_hub_id == source_hub.id)
                | (HubHandover.to_hub_id == source_hub.id)
            ),
            HubHandover.status.in_(
                ("draft", "pending", "in_transit", "arrived", "discrepancy")
            ),
        )
        .count()
    )
    if pending_handovers > 0:
        blockers.append(
            f"{pending_handovers} unresolved inter-hub handover(s) involve '{source_hub.name}'. Reconcile or close them before merging."
        )

    pending_dispatches = (
        db.query(HubDispatchLane)
        .filter(
            HubDispatchLane.tenant_id == tenant_id,
            HubDispatchLane.hub_id == source_hub.id,
            HubDispatchLane.status == "loading",
        )
        .count()
    )
    if pending_dispatches > 0:
        blockers.append(
            f"{pending_dispatches} dispatch lane(s) at '{source_hub.name}' are currently loading staged parcels."
        )

    unresolved_discrepancies = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == source_hub.id,
            HubInventoryRecord.custody_state.in_(("damaged", "missing")),
        )
        .count()
    )
    if unresolved_discrepancies > 0:
        blockers.append(
            f"{unresolved_discrepancies} unresolved custody discrepancy record(s) (damaged/missing) remain at '{source_hub.name}'."
        )

    current_inventory_count = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == source_hub.id,
            HubInventoryRecord.custody_state.in_(
                ("in_hub", "bagged", "staged_dispatch", "damaged")
            ),
        )
        .count()
    )

    open_manifests = (
        db.query(Manifest)
        .filter(
            Manifest.tenant_id == tenant_id,
            Manifest.hub_id == source_hub.id,
            Manifest.status == "generated",
        )
        .count()
    )
    if open_manifests > 0:
        blockers.append(
            f"{open_manifests} open draft manifest(s) ('generated') exist at '{source_hub.name}'. Dispatch or cancel them first."
        )

    staff_count = (
        db.query(User)
        .filter(User.hub_id == source_hub.id, User.tenant_id == tenant_id)
        .count()
    )

    open_shipments_count = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            ~Shipment.status.in_(TERMINAL_SHIPMENT_STATUSES),
        )
        .count()
    )
    closed_shipments_count = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            Shipment.status.in_(TERMINAL_SHIPMENT_STATUSES),
        )
        .count()
    )
    pending_pickups = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            Shipment.status.in_(PENDING_PICKUP_STATUSES),
        )
        .count()
    )
    unreconciled_cash = (
        db.query(CashTransaction)
        .join(Shipment, CashTransaction.shipment_id == Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            CashTransaction.is_reconciled.is_(False),
        )
        .count()
    )
    if unreconciled_cash > 0:
        warnings.append(
            f"{unreconciled_cash} unreconciled cash collection(s) belong to shipments attributed to '{source_hub.name}'."
        )
    if pending_pickups > 0:
        warnings.append(
            f"{pending_pickups} pending pickup(s) will shift dispatch ownership to '{target_hub.name}'."
        )

    target_open_shipments = (
        db.query(Shipment)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == target_hub.id,
            ~Shipment.status.in_(TERMINAL_SHIPMENT_STATUSES),
        )
        .count()
    )
    projected_target_load = target_open_shipments + (
        open_shipments_count if transfer_open_shipments else 0
    )
    target_cap = int(target_hub.daily_capacity or 0)
    if target_cap > 0 and projected_target_load > target_cap:
        blockers.append(
            f"Destination hub '{target_hub.name}' capacity exceeded: projected load {projected_target_load} > daily_capacity {target_cap}."
        )

    pending_rider_apps = (
        db.query(RiderApplication)
        .filter(
            RiderApplication.hub_id == source_hub.id,
            RiderApplication.status == "pending",
        )
        .count()
    )

    merged_pins = _parse_pincodes(target_hub.serviceable_pincodes)
    if merge_pincodes:
        existing_set = set(merged_pins)
        for p in _parse_pincodes(source_hub.serviceable_pincodes):
            if p not in existing_set:
                existing_set.add(p)
                merged_pins.append(p)

    return {
        "can_merge": len(blockers) == 0,
        "blockers": blockers,
        "warnings": warnings,
        "staff_to_transfer": staff_count if transfer_staff else 0,
        "open_shipments_to_transfer": open_shipments_count
        if transfer_open_shipments
        else 0,
        "closed_shipments_preserved": closed_shipments_count
        if preserve_closed_history
        else 0,
        "current_inventory_count": current_inventory_count,
        "pending_dispatches_count": pending_dispatches,
        "unresolved_discrepancies_count": unresolved_discrepancies,
        "projected_target_load": projected_target_load,
        "target_daily_capacity": target_cap,
        "pending_pickups_count": pending_pickups,
        "open_manifests_count": open_manifests,
        "pending_handovers_count": pending_handovers,
        "unreconciled_cash_count": unreconciled_cash,
        "pending_rider_apps_count": pending_rider_apps,
        "merged_pincodes": merged_pins,
        "merged_pincodes_count": len(merged_pins),
    }


def preview_hub_merge(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    target_hub: Hub,
    actor: User,
    req: HubMergeRequest,
    issue_confirmation: bool = True,
) -> HubMergePreviewOut:
    assessment = _collect_merge_assessment(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        transfer_open_shipments=req.transfer_open_shipments,
        preserve_closed_history=req.preserve_closed_history,
        transfer_staff=req.transfer_staff,
        merge_pincodes=req.merge_pincodes,
    )

    conf_token: Optional[str] = None
    conf_expires: Optional[str] = None
    if issue_confirmation and assessment["can_merge"]:
        norm_params = {
            "source_hub_id": source_hub.id,
            "target_hub_id": target_hub.id,
            "transfer_open_shipments": bool(req.transfer_open_shipments),
            "preserve_closed_history": bool(req.preserve_closed_history),
            "transfer_staff": bool(req.transfer_staff),
            "merge_pincodes": bool(req.merge_pincodes),
        }
        tok_info = issue_ops_confirmation(
            db,
            tenant_id=tenant_id,
            user_id=actor.id,
            session_id=f"hub-merge-{uuid.uuid4().hex[:8]}",
            operation="hub_merge",
            normalized_params=norm_params,
            execution_payload=norm_params,
            confirmation_record={
                "source_hub_id": source_hub.id,
                "target_hub_id": target_hub.id,
            },
            ttl_seconds=300,
        )
        conf_token = tok_info["confirmation_token"]
        conf_expires = tok_info["expires_at"]

    log_hub_event(
        "hub.merge.preview",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        result="success" if assessment["can_merge"] else "conflict",
        details={
            "target_hub_id": target_hub.id,
            "can_merge": assessment["can_merge"],
            "open_shipments_to_transfer": assessment["open_shipments_to_transfer"],
            "blockers_count": len(assessment["blockers"]),
        },
    )
    return HubMergePreviewOut(
        source_hub_id=source_hub.id,
        source_hub_name=source_hub.name,
        source_hub_code=source_hub.code,
        target_hub_id=target_hub.id,
        target_hub_name=target_hub.name,
        target_hub_code=target_hub.code,
        can_merge=assessment["can_merge"],
        blockers=assessment["blockers"],
        warnings=assessment["warnings"],
        staff_to_transfer=assessment["staff_to_transfer"],
        open_shipments_to_transfer=assessment["open_shipments_to_transfer"],
        closed_shipments_preserved=assessment["closed_shipments_preserved"],
        pending_pickups_count=assessment["pending_pickups_count"],
        open_manifests_count=assessment["open_manifests_count"],
        pending_handovers_count=assessment["pending_handovers_count"],
        unreconciled_cash_count=assessment["unreconciled_cash_count"],
        pending_rider_apps_count=assessment["pending_rider_apps_count"],
        merged_pincodes_count=assessment["merged_pincodes_count"],
        confirmation_token=conf_token,
        confirmation_expires_at=conf_expires,
    )


def execute_hub_merge(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    target_hub: Hub,
    actor: User,
    req: HubMergeRequest,
    require_confirmation: bool = True,
) -> Dict[str, Any]:
    if source_hub.merged_into_hub_id is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Source hub '{source_hub.name}' was already merged into Hub #{source_hub.merged_into_hub_id}.",
        )

    assessment = _collect_merge_assessment(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        transfer_open_shipments=req.transfer_open_shipments,
        preserve_closed_history=req.preserve_closed_history,
        transfer_staff=req.transfer_staff,
        merge_pincodes=req.merge_pincodes,
    )
    if not assessment["can_merge"]:
        code = 400 if source_hub.id == target_hub.id else 409
        raise HTTPException(status_code=code, detail="; ".join(assessment["blockers"]))

    if require_confirmation:
        if not (req.confirmation_token and req.confirmation_token.strip()):
            raise HTTPException(
                status_code=400,
                detail="Confirmation token is required for hub merge. Preview the merge first.",
            )
        try:
            validate_and_consume_ops_confirmation(
                db,
                raw_token=req.confirmation_token.strip(),
                tenant_id=tenant_id,
                user_id=actor.id,
                expected_operation="hub_merge",
                expected_params={
                    "source_hub_id": source_hub.id,
                    "target_hub_id": target_hub.id,
                    "transfer_open_shipments": bool(req.transfer_open_shipments),
                    "preserve_closed_history": bool(req.preserve_closed_history),
                    "transfer_staff": bool(req.transfer_staff),
                    "merge_pincodes": bool(req.merge_pincodes),
                },
            )
        except OpsConfirmationError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    now = datetime.datetime.utcnow()
    op_id = new_operation_id("mrg")

    # Atomic one-shot claim prevents concurrent merges from double-running
    claimed = (
        db.query(Hub)
        .filter(
            Hub.id == source_hub.id,
            Hub.tenant_id == tenant_id,
            Hub.merged_into_hub_id.is_(None),
        )
        .update(
            {
                Hub.is_active: False,
                Hub.manager_id: None,
                Hub.merged_into_hub_id: target_hub.id,
                Hub.merged_at: now,
                Hub.updated_at: now,
            },
            synchronize_session=False,
        )
    )
    if claimed == 0:
        db.rollback()
        incr_hub_counter(tenant_id, "merge_failures", 1)
        log_hub_event(
            "hub.merge.failed",
            tenant_id=tenant_id,
            hub_id=source_hub.id,
            actor_id=getattr(actor, "id", None),
            operation_id=op_id,
            result="conflict",
            level="warning",
            details={"target_hub_id": target_hub.id, "reason": "already_merged_or_claimed"},
        )
        raise HTTPException(
            status_code=409,
            detail="Source hub has already been merged or claimed concurrently.",
        )

    try:
        staff_transferred = 0
        if req.transfer_staff:
            staff_members = (
                db.query(User)
                .filter(User.hub_id == source_hub.id, User.tenant_id == tenant_id)
                .all()
            )
            for u in staff_members:
                u.hub_id = target_hub.id
                db.add(
                    Notification(
                        user_id=u.id,
                        title="Hub Reassignment",
                        message=f"You have been reassigned to {target_hub.name} ({target_hub.code or 'Hub'}) as part of a hub consolidation.",
                        type="system",
                    )
                )
            staff_transferred = len(staff_members)

        shipments_q = db.query(Shipment.id).filter(
            Shipment.hub_id == source_hub.id, Shipment.tenant_id == tenant_id
        )
        if req.preserve_closed_history:
            shipments_q = shipments_q.filter(
                ~Shipment.status.in_(TERMINAL_SHIPMENT_STATUSES)
            )

        shipments_transferred = 0
        if req.transfer_open_shipments:
            open_ids = [sid for (sid,) in shipments_q.all()]
            shipments_transferred = len(open_ids)
            batch_size = 500
            for idx in range(0, shipments_transferred, batch_size):
                chunk_ids = open_ids[idx : idx + batch_size]
                db.query(Shipment).filter(
                    Shipment.tenant_id == tenant_id,
                    Shipment.hub_id == source_hub.id,
                    Shipment.id.in_(chunk_ids),
                ).update(
                    {"hub_id": target_hub.id, "updated_at": now},
                    synchronize_session=False,
                )
                db.query(HubInventoryRecord).filter(
                    HubInventoryRecord.tenant_id == tenant_id,
                    HubInventoryRecord.hub_id == source_hub.id,
                    HubInventoryRecord.shipment_id.in_(chunk_ids),
                ).update(
                    {"hub_id": target_hub.id, "updated_at": now},
                    synchronize_session=False,
                )

        pending_apps = (
            db.query(RiderApplication)
            .filter(
                RiderApplication.hub_id == source_hub.id,
                RiderApplication.status == "pending",
            )
            .all()
        )
        for app_row in pending_apps:
            app_row.hub_id = target_hub.id

        if req.merge_pincodes and assessment["merged_pincodes"]:
            target_hub.serviceable_pincodes = ", ".join(assessment["merged_pincodes"])

        db.query(HubDispatchHall).filter(
            HubDispatchHall.tenant_id == tenant_id,
            HubDispatchHall.hub_id == source_hub.id,
        ).update({"is_active": False}, synchronize_session=False)
        db.query(HubDispatchLane).filter(
            HubDispatchLane.tenant_id == tenant_id,
            HubDispatchLane.hub_id == source_hub.id,
        ).update({"is_active": False, "status": "closed"}, synchronize_session=False)

        source_hub.is_active = False
        source_hub.manager_id = None
        source_hub.merged_into_hub_id = target_hub.id
        source_hub.merged_at = now
        source_hub.updated_at = now
        target_hub.updated_at = now

        summary = {
            "merge_operation_id": op_id,
            "source_hub_id": source_hub.id,
            "source_hub_name": source_hub.name,
            "target_hub_id": target_hub.id,
            "target_hub_name": target_hub.name,
            "actor_id": getattr(actor, "id", None),
            "staff_transferred": staff_transferred,
            "shipments_transferred": shipments_transferred,
            "closed_shipments_preserved": assessment["closed_shipments_preserved"],
            "rider_apps_transferred": len(pending_apps),
            "merged_pincodes_count": assessment["merged_pincodes_count"],
            "transfer_counts": {
                "shipments": shipments_transferred,
                "staff": staff_transferred,
                "rider_applications": len(pending_apps),
                "pincodes": assessment["merged_pincodes_count"],
            },
            "skipped_records": {
                "closed_shipments_preserved": assessment["closed_shipments_preserved"],
            },
            "exceptions": list(assessment["warnings"]),
            "warnings": assessment["warnings"],
            "final_state": "completed",
        }
        merge_log = HubMergeLog(
            tenant_id=tenant_id,
            source_hub_id=source_hub.id,
            target_hub_id=target_hub.id,
            merged_by_id=actor.id,
            reason=req.reason,
            transfer_open_shipments=bool(req.transfer_open_shipments),
            transfer_staff=bool(req.transfer_staff),
            merge_pincodes=bool(req.merge_pincodes),
            summary_json=json.dumps(summary),
            created_at=now,
        )
        db.add(merge_log)
        db.flush()

        audit_service.record(
            db,
            action="hub.merge",
            actor=actor,
            entity_type="hub",
            entity_id=source_hub.id,
            old_value={
                "source_hub_id": source_hub.id,
                "target_hub_id": target_hub.id,
                "is_active": True,
                "merged_into_hub_id": None,
            },
            new_value=summary,
            reason=req.reason or f"Consolidated into Hub #{target_hub.id}",
            tenant_id=tenant_id,
        )
        db.commit()
        db.refresh(target_hub)
    except Exception as exc:
        db.rollback()
        incr_hub_counter(tenant_id, "merge_failures", 1)
        log_hub_event(
            "hub.merge.failed",
            tenant_id=tenant_id,
            hub_id=source_hub.id,
            actor_id=getattr(actor, "id", None),
            operation_id=op_id,
            result="failure",
            level="error",
            details={
                "target_hub_id": target_hub.id,
                "error_type": type(exc).__name__,
                "reason": str(exc),
            },
        )
        try:
            audit_service.record(
                db,
                action="hub.merge.failed",
                actor=actor,
                entity_type="hub",
                entity_id=source_hub.id,
                new_value={
                    "merge_operation_id": op_id,
                    "source_hub_id": source_hub.id,
                    "target_hub_id": target_hub.id,
                    "actor_id": getattr(actor, "id", None),
                    "final_state": "failed_rolled_back",
                    "error_type": type(exc).__name__,
                },
                reason=f"Merge rolled back cleanly: {type(exc).__name__}",
                commit=True,
                tenant_id=tenant_id,
            )
        except Exception:
            db.rollback()
        raise

    log_hub_event(
        "hub.merge.execute",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        operation_id=op_id,
        details={
            "target_hub_id": target_hub.id,
            "merge_log_id": merge_log.id,
            "shipments_transferred": shipments_transferred,
            "staff_transferred": staff_transferred,
            "closed_shipments_preserved": assessment["closed_shipments_preserved"],
        },
    )
    return {
        "target_hub": target_hub,
        "merge_log_id": merge_log.id,
        **summary,
    }


def resume_failed_hub_merge(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    actor: User,
) -> Dict[str, Any]:
    """Idempotently recover/complete a partially merged or claimed source hub without duplicating history."""
    if source_hub.merged_into_hub_id is None:
        raise HTTPException(
            status_code=400,
            detail=f"Hub '{source_hub.name}' has no partial/completed merge target to resume.",
        )
    target_hub = (
        db.query(Hub)
        .filter(
            Hub.id == source_hub.merged_into_hub_id,
            Hub.tenant_id == tenant_id,
        )
        .first()
    )
    if not target_hub:
        raise HTTPException(
            status_code=404,
            detail="Recorded target hub for resume no longer exists in tenant.",
        )

    now = datetime.datetime.utcnow()
    op_id = new_operation_id("mrgr")
    open_ids = [
        sid
        for (sid,) in db.query(Shipment.id)
        .filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            ~Shipment.status.in_(TERMINAL_SHIPMENT_STATUSES),
        )
        .all()
    ]
    batch_size = 500
    for idx in range(0, len(open_ids), batch_size):
        chunk_ids = open_ids[idx : idx + batch_size]
        db.query(Shipment).filter(
            Shipment.tenant_id == tenant_id,
            Shipment.hub_id == source_hub.id,
            Shipment.id.in_(chunk_ids),
        ).update({"hub_id": target_hub.id, "updated_at": now}, synchronize_session=False)
        db.query(HubInventoryRecord).filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == source_hub.id,
            HubInventoryRecord.shipment_id.in_(chunk_ids),
        ).update({"hub_id": target_hub.id, "updated_at": now}, synchronize_session=False)

    lingering_inv = (
        db.query(HubInventoryRecord)
        .filter(
            HubInventoryRecord.tenant_id == tenant_id,
            HubInventoryRecord.hub_id == source_hub.id,
            HubInventoryRecord.custody_state != "released",
        )
        .update({"hub_id": target_hub.id, "updated_at": now}, synchronize_session=False)
    )
    lingering_staff = (
        db.query(User)
        .filter(User.tenant_id == tenant_id, User.hub_id == source_hub.id)
        .update({"hub_id": target_hub.id}, synchronize_session=False)
    )
    source_hub.is_active = False
    source_hub.manager_id = None
    source_hub.updated_at = now

    summary = {
        "merge_operation_id": op_id,
        "resumed": True,
        "source_hub_id": source_hub.id,
        "target_hub_id": target_hub.id,
        "shipments_transferred": len(open_ids),
        "inventory_reconciled": int(lingering_inv or 0),
        "staff_transferred": int(lingering_staff or 0),
        "final_state": "completed",
    }
    audit_service.record(
        db,
        action="hub.merge.resume",
        actor=actor,
        entity_type="hub",
        entity_id=source_hub.id,
        new_value=summary,
        reason=f"Resumed/verified merge consolidation into Hub #{target_hub.id}",
        tenant_id=tenant_id,
    )
    db.commit()
    log_hub_event(
        "hub.merge.execute",
        tenant_id=tenant_id,
        hub_id=source_hub.id,
        actor_id=getattr(actor, "id", None),
        operation_id=op_id,
        details=summary,
    )
    return summary


def validate_hub_merge(
    db: Session,
    *,
    tenant_id: int,
    source_hub: Hub,
    target_hub: Hub,
    req: Optional[HubMergeRequest] = None,
) -> Dict[str, Any]:
    """Validate whether `source_hub` can safely consolidate into `target_hub`."""
    r = req or HubMergeRequest(target_hub_id=target_hub.id)
    assessment = _collect_merge_assessment(
        db,
        tenant_id=tenant_id,
        source_hub=source_hub,
        target_hub=target_hub,
        transfer_open_shipments=r.transfer_open_shipments,
        preserve_closed_history=r.preserve_closed_history,
        transfer_staff=r.transfer_staff,
        merge_pincodes=r.merge_pincodes,
    )
    return {
        "valid": assessment["can_merge"],
        "blockers": assessment["blockers"],
        "warnings": assessment["warnings"],
        "assessment": assessment,
    }


def get_hub_merge_history(
    db: Session,
    *,
    tenant_id: int,
    hub_id: Optional[int] = None,
    skip: int = 0,
    limit: int = 50,
) -> List[HubMergeLog]:
    """Return immutable tenant-scoped hub consolidation history rows."""
    q = db.query(HubMergeLog).filter(HubMergeLog.tenant_id == tenant_id)
    if hub_id is not None:
        q = q.filter(
            (HubMergeLog.source_hub_id == hub_id)
            | (HubMergeLog.target_hub_id == hub_id)
        )
    return (
        q.order_by(HubMergeLog.created_at.desc())
        .offset(max(0, skip))
        .limit(max(1, min(limit, 200)))
        .all()
    )
