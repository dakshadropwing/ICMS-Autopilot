"""
UniEx ICMS - AI Tools API Router

Tool catalog, multi-model function-calling schemas (OpenAI, Claude, Gemini) and
direct tool execution, for staff only. Tools run against real tenant data, so:
  - listing/schemas are filtered to the caller's role-permitted categories;
  - execution requires an admin/superadmin role;
  - `tenant_id` is forced onto the caller's own tenant (only superadmin may target another);
  - acting user identity parameters (`actor_user_id`, `requester_user_id`, `user_id`,
    `created_by_user_id`, `assigned_user_id`) are strictly bound to `current_user.id`
    (conflicting values are rejected with 403);
  - every tool execution (success, error, or denial) writes a durable AuditLog entry.
"""
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

import app.ai.tools  # noqa: F401 - registers all tools
from app.ai.governance.confirmation import (
    DEFAULT_CONFIRMATION_TTL_SECONDS,
    compute_payload_hash,
    issue_pending_confirmation,
    mark_confirmation_consumed,
    validate_pending_confirmation,
)
from app.ai.governance.policy import GovernancePolicy
from app.core import redis_state
from app.ai.tools.registry import tool_registry
from app.core.deps import get_db, get_tenant_id, require_role
from app.core.tenant import assert_tenant_feature_enabled, has_tenant_feature, require_tenant_feature
from app.models.shipment import Shipment
from app.models.user import User
from app.services import audit_service

router = APIRouter(
    prefix="/ai/tools",
    tags=["AI Tools & Function Calling"],
    dependencies=[Depends(require_tenant_feature("ai_agent"))],
)

_require_staff = require_role("superadmin", "admin", "operations")
_require_admin = require_role("superadmin", "admin")

_OPERATIONS_TOOL_CATEGORIES = frozenset({
    "website_assistant",
    "pricing_agent",
    "pickup_agent",
    "operations_agent",
    "vendor_agent",
    "qa_exception_agent",
    "hub_agent",
    "cash_agent",
    "kyc_agent",
    "crm_agent",
    "accounts_agent",
    "customer_support",
    "customer_support_agent",
    "lead_agent",
    "quotation_agent",
    "booking_agent",
    "payment_agent",
})

_ACTING_IDENTITY_KEYS = (
    "actor_user_id",
    "requester_user_id",
    "user_id",
    "created_by_user_id",
    "assigned_user_id",
)


class ToolExecuteRequest(BaseModel):
    tool_name: str = Field(..., description="Name of the registered AI tool to execute")
    arguments: Dict[str, Any] = Field(default_factory=dict, description="Arguments matching the tool schema")
    confirmation_token: Optional[str] = Field(
        default=None,
        description="Single-use preview confirmation token required to execute mutating tools.",
    )


class ToolExecuteResponse(BaseModel):
    success: bool
    status: str = "executed"  # "executed" | "needs_confirmation" | "error"
    requires_confirmation: bool = False
    confirmation_token: Optional[str] = None
    preview: Optional[Dict[str, Any]] = None
    data: Optional[Any] = None
    error: Optional[str] = None
    execution_time_ms: Optional[float] = None
    tool_name: str


_MUTATING_TOOLS = frozenset({
    "add_tracking_milestone",
    "record_tracking_milestone",
    "manage_pickup",
    "manage_scheduled_pickup",
    "reschedule_pickup",
    "assign_pickup_executive",
    "generate_payment_link",
    "create_payment_order",
    "file_shipment_claim",
    "send_whatsapp_message",
    "send_email_notification",
    "trigger_voice_call",
    "opt_out_customer",
    "opt_in_customer",
    "update_shipment_status",
    "assign_carrier_awb",
    "create_or_update_crm_lead",
    "create_shipment_quotation",
    "apply_quotation_discount",
    "file_support_ticket",
    "escalate_ticket_for_session",
    "trigger_pickup_auto_assignment",
    "create_operational_flag",
    "create_shipment_booking",
    "run_exception_triage",
    "assign_exception",
    "escalate_exception",
    "resolve_exception",
    "score_marketing_lead",
    "draft_marketing_campaign",
    "score_customer_retention",
    "move_pipeline_stage",
    "create_coupon",
    "draft_blog_post",
    "draft_cms_section",
})

# Kept as an empty module symbol for legacy test cleanup hooks; runtime confirmations use Redis.
_PENDING_TOOL_CONFIRMATIONS: Dict[str, Dict[str, Any]] = {}


def _is_mutating_tool(tool_name: str) -> bool:
    if tool_name in _MUTATING_TOOLS:
        return True
    write_prefixes = ("create_", "update_", "assign_", "delete_", "send_", "trigger_", "reschedule_", "move_", "draft_", "file_", "escalate_", "resolve_", "opt_", "apply_", "record_", "add_", "manage_")
    return tool_name.startswith(write_prefixes)


def _schema(tool, fmt: str) -> Dict[str, Any]:
    if fmt == "openai":
        return tool.to_openai_schema()
    if fmt == "anthropic":
        return {"name": tool.name, "description": tool.description, "input_schema": tool.parameters}
    return {"name": tool.name, "description": tool.description, "parameters": tool.parameters}


_CATEGORY_FEATURE_MAP: Dict[str, str] = {
    "pricing_agent": "ai_ops_copilot",
    "pickup_agent": "ai_ops_copilot",
    "operations_agent": "ai_ops_copilot",
    "vendor_agent": "ai_ops_copilot",
    "qa_exception_agent": "ai_ops_copilot",
    "hub_agent": "ai_ops_copilot",
    "kyc_agent": "ai_ops_copilot",
    "payment_agent": "ai_finance_copilot",
    "accounts_agent": "ai_finance_copilot",
    "cash_agent": "ai_finance_copilot",
    "marketing_agent": "ai_growth_crm",
    "retention_agent": "ai_growth_crm",
    "crm_agent": "ai_growth_crm",
    "coupon_agent": "ai_growth_crm",
    "cms_agent": "ai_growth_crm",
    "website_assistant": "ai_customer_concierge",
    "lead_agent": "ai_customer_concierge",
    "quotation_agent": "ai_customer_concierge",
    "booking_agent": "ai_customer_concierge",
    "customer_support": "ai_customer_concierge",
    "customer_support_agent": "ai_customer_concierge",
}

_TOOL_EXTRA_FEATURE_MAP: Dict[str, str] = {
    "send_whatsapp_message": "whatsapp_api",
    "get_cash_reconciliation_discrepancies": "branch_cod_reconciliation",
    "create_or_update_crm_lead": "crm",
    "move_pipeline_stage": "crm",
    "list_due_followups": "crm",
}


def _required_features_for_tool(tool) -> List[str]:
    feats: List[str] = []
    cat_feat = _CATEGORY_FEATURE_MAP.get(getattr(tool, "category", ""))
    if cat_feat:
        feats.append(cat_feat)
    extra_feat = _TOOL_EXTRA_FEATURE_MAP.get(getattr(tool, "name", ""))
    if extra_feat and extra_feat not in feats:
        feats.append(extra_feat)
    return feats


def _tools_for_user(user: User, category: Optional[str] = None, db: Optional[Session] = None, tenant_id: Optional[int] = None):
    tools = tool_registry.list_tools(category=category.strip().lower() if category else None)
    if user.role not in ("superadmin", "admin"):
        tools = [t for t in tools if t.category in _OPERATIONS_TOOL_CATEGORIES]
    if db is not None and tenant_id is not None:
        tools = [
            t for t in tools
            if all(has_tenant_feature(db, tenant_id, fk) for fk in _required_features_for_tool(t))
        ]
    return tools


def _safe_target_ref(arguments: Dict[str, Any]) -> Optional[str]:
    for k in ("reference", "booking_number", "code", "lead_id", "campaign_reference", "vendor_reference", "page_slug"):
        val = arguments.get(k)
        if val is not None:
            return str(val)[:100]
    return None


@router.get("", summary="List registered AI tools permitted for caller's role")
def list_ai_tools(
    category: Optional[str] = None,
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(_require_staff),
):
    tools = _tools_for_user(current_user, category=category, db=db, tenant_id=tenant_id)
    return {
        "total_tools": len(tools),
        "tools": [
            {"name": t.name, "description": t.description, "category": t.category, "parameters": t.parameters}
            for t in tools
        ],
    }


@router.get("/schemas", summary="Get LLM function calling schemas permitted for caller's role")
def get_tool_schemas(
    format: str = Query("openai", enum=["openai", "anthropic", "gemini", "raw"]),
    db: Session = Depends(get_db),
    tenant_id: int = Depends(get_tenant_id),
    current_user: User = Depends(_require_staff),
):
    tools = _tools_for_user(current_user, db=db, tenant_id=tenant_id)
    schemas = [_schema(t, format) for t in tools]
    return {"format": format, "total_schemas": len(schemas), "schemas": schemas}


@router.post("/execute", response_model=ToolExecuteResponse, summary="Execute an AI tool")
async def execute_ai_tool(
    req: ToolExecuteRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(_require_admin),
    tenant_id: int = Depends(get_tenant_id),
):
    tool = tool_registry.get_tool(req.tool_name)
    if tool is None:
        raise HTTPException(status_code=404, detail=f"Tool '{req.tool_name}' is not registered.")

    for req_feat in _required_features_for_tool(tool):
        assert_tenant_feature_enabled(db, tenant_id, req_feat)

    ip_address = request.client.host if request.client else None
    request_id = getattr(request.state, "request_id", None)
    props = (tool.parameters or {}).get("properties", {})
    arguments = dict(req.arguments)

    # 1. Enforce tenant isolation
    if "tenant_id" in props:
        supplied_tenant = arguments.get("tenant_id")
        if supplied_tenant is not None and supplied_tenant != tenant_id and current_user.role != "superadmin":
            audit_service.record(
                db,
                action="ai.tool_execute_denied",
                actor=current_user,
                entity_type="ai_tool",
                new_value={"tool_name": req.tool_name, "reason": "tenant_mismatch"},
                reason=f"request_id={request_id} cross-tenant denial",
                tenant_id=tenant_id,
                ip_address=ip_address,
            )
            db.commit()
            raise HTTPException(status_code=403, detail="Cannot run a tool against another tenant.")
        arguments["tenant_id"] = supplied_tenant if (supplied_tenant is not None and current_user.role == "superadmin") else tenant_id

    target_tenant_id = arguments.get("tenant_id", tenant_id)

    # 2. Enforce authenticated actor identity (reject spoofing of another staff/user id)
    for id_key in _ACTING_IDENTITY_KEYS:
        if id_key in props:
            supplied_actor = arguments.get(id_key)
            if supplied_actor is not None:
                try:
                    supplied_int = int(supplied_actor)
                except (TypeError, ValueError):
                    raise HTTPException(status_code=400, detail=f"Invalid '{id_key}'.")
                if supplied_int != current_user.id:
                    audit_service.record(
                        db,
                        action="ai.tool_execute_denied",
                        actor=current_user,
                        entity_type="ai_tool",
                        new_value={"tool_name": req.tool_name, "spoofed_field": id_key},
                        reason=f"request_id={request_id} conflicting {id_key}",
                        tenant_id=tenant_id,
                        ip_address=ip_address,
                    )
                    db.commit()
                    raise HTTPException(status_code=403, detail=f"Conflicting '{id_key}' is not permitted.")
            arguments[id_key] = current_user.id

    # 3. Validate target customer_id belongs to target tenant (do not overwrite target customer_id)
    if "customer_id" in props and arguments.get("customer_id") is not None:
        try:
            cust_id = int(arguments["customer_id"])
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Invalid 'customer_id'.")
        cust = db.query(User).filter(User.id == cust_id).first()
        if not cust or (target_tenant_id is not None and cust.tenant_id != target_tenant_id):
            raise HTTPException(status_code=404, detail="Target customer not found in this tenant.")

    # 3b. Validate target booking_number / shipment reference belongs to target tenant
    booking_ref = arguments.get("booking_number") or arguments.get("reference")
    if booking_ref:
        owner_tid = (
            db.query(Shipment.tenant_id)
            .filter(
                (Shipment.booking_number == str(booking_ref))
                | (Shipment.awb_number == str(booking_ref))
            )
            .scalar()
        )
        if owner_tid is not None and target_tenant_id is not None and int(owner_tid) != int(target_tenant_id) and current_user.role != "superadmin":
            audit_service.record(
                db,
                action="ai.tool_execute_denied",
                actor=current_user,
                entity_type="ai_tool",
                new_value={"tool_name": req.tool_name, "reason": "booking_tenant_mismatch"},
                reason=f"request_id={request_id} cross-tenant booking denial",
                tenant_id=tenant_id,
                ip_address=ip_address,
            )
            db.commit()
            raise HTTPException(status_code=403, detail="Target shipment belongs to another tenant.")

    # 3c. Enforce financial / high-impact supervisor role boundary via GovernancePolicy
    requires_gov, gov_reason, _ = GovernancePolicy.requires_approval(req.tool_name, arguments)
    if requires_gov and current_user.role not in GovernancePolicy.allowed_approver_roles(req.tool_name):
        audit_service.record(
            db,
            action="ai.tool_execute_denied",
            actor=current_user,
            entity_type="ai_tool",
            new_value={"tool_name": req.tool_name, "reason": "governance_role_required"},
            reason=f"request_id={request_id} {gov_reason}",
            tenant_id=target_tenant_id,
            ip_address=ip_address,
        )
        db.commit()
        raise HTTPException(status_code=403, detail=gov_reason)

    if "is_staff" in props:
        arguments["is_staff"] = current_user.role in ("superadmin", "admin", "finance", "operations")

    # 4. Require preview + explicit single-use confirmation for every mutating tool (D-5)
    if _is_mutating_tool(req.tool_name):
        if not req.confirmation_token:
            record = issue_pending_confirmation(
                user_id=current_user.id,
                tenant_id=target_tenant_id,
                session_id="direct_tool_execute",
                agent_type="ai_tools_api",
                action=req.tool_name,
                payload=arguments,
            )
            token_id = record["confirmation_id"]
            redis_state.set_json(f"ai:tool_confirm:{token_id}", record, ttl_seconds=DEFAULT_CONFIRMATION_TTL_SECONDS)
            preview_payload = {
                "tool_name": req.tool_name,
                "category": tool.category,
                "target_ref": _safe_target_ref(arguments),
                "arguments": arguments,
                "payload_hash": record["payload_hash"],
                "message": f"Preview generated for mutating tool '{req.tool_name}'. Confirm by resubmitting with confirmation_token.",
            }
            audit_service.record(
                db,
                action="ai.tool_preview_issued",
                actor=current_user,
                entity_type="ai_tool",
                new_value={"tool_name": req.tool_name, "target_ref": _safe_target_ref(arguments)},
                reason=f"request_id={request_id} confirmation preview",
                tenant_id=target_tenant_id,
                ip_address=ip_address,
            )
            db.commit()
            return ToolExecuteResponse(
                success=False,
                status="needs_confirmation",
                requires_confirmation=True,
                confirmation_token=token_id,
                preview=preview_payload,
                data=None,
                error=None,
                execution_time_ms=0.0,
                tool_name=req.tool_name,
            )

        record = redis_state.get_json(f"ai:tool_confirm:{req.confirmation_token}")
        ok, err_reason = validate_pending_confirmation(
            record,
            user_id=current_user.id,
            tenant_id=target_tenant_id,
            session_id="direct_tool_execute",
            agent_type="ai_tools_api",
            action=req.tool_name,
            payload=arguments,
        )
        if not ok:
            audit_service.record(
                db,
                action="ai.tool_execute_denied",
                actor=current_user,
                entity_type="ai_tool",
                new_value={"tool_name": req.tool_name, "reason": err_reason or "invalid_confirmation"},
                reason=f"request_id={request_id} invalid tool confirmation",
                tenant_id=target_tenant_id,
                ip_address=ip_address,
            )
            db.commit()
            raise HTTPException(status_code=403, detail=err_reason or "Invalid or expired tool confirmation token.")
        consumed_rec = mark_confirmation_consumed(record)
        redis_state.set_json(f"ai:tool_confirm:{req.confirmation_token}", consumed_rec, ttl_seconds=DEFAULT_CONFIRMATION_TTL_SECONDS)

    started = time.perf_counter()
    result = await tool_registry.execute_tool(req.tool_name, arguments)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    tool_data = result.get("result")
    inner_ok = True
    if isinstance(tool_data, dict):
        if tool_data.get("success") is False or tool_data.get("valid") is False:
            inner_ok = False
    overall_ok = bool(result.get("success")) and inner_ok

    audit_service.record(
        db,
        action="ai.tool_executed",
        actor=current_user,
        entity_type="ai_tool",
        new_value={
            "tool_name": req.tool_name,
            "category": tool.category,
            "success": overall_ok,
            "target_ref": _safe_target_ref(arguments),
            "arg_keys": sorted(arguments.keys()),
            "execution_time_ms": elapsed_ms,
        },
        reason=f"request_id={request_id} status={'ok' if overall_ok else 'failed'}",
        tenant_id=target_tenant_id,
        ip_address=ip_address,
    )
    db.commit()

    return ToolExecuteResponse(
        success=bool(result.get("success")),
        data=tool_data,
        error=result.get("error"),
        execution_time_ms=elapsed_ms,
        tool_name=req.tool_name,
    )
