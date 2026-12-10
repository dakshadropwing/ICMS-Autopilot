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
from app.ai.tools.registry import tool_registry
from app.core.deps import get_db, get_tenant_id, require_role
from app.models.user import User
from app.services import audit_service

router = APIRouter(prefix="/ai/tools", tags=["AI Tools & Function Calling"])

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


class ToolExecuteResponse(BaseModel):
    success: bool
    data: Optional[Any] = None
    error: Optional[str] = None
    execution_time_ms: Optional[float] = None
    tool_name: str


def _schema(tool, fmt: str) -> Dict[str, Any]:
    if fmt == "openai":
        return tool.to_openai_schema()
    if fmt == "anthropic":
        return {"name": tool.name, "description": tool.description, "input_schema": tool.parameters}
    return {"name": tool.name, "description": tool.description, "parameters": tool.parameters}


def _tools_for_user(user: User, category: Optional[str] = None):
    tools = tool_registry.list_tools(category=category.strip().lower() if category else None)
    if user.role in ("superadmin", "admin"):
        return tools
    return [t for t in tools if t.category in _OPERATIONS_TOOL_CATEGORIES]


def _safe_target_ref(arguments: Dict[str, Any]) -> Optional[str]:
    for k in ("reference", "booking_number", "code", "lead_id", "campaign_reference", "vendor_reference", "page_slug"):
        val = arguments.get(k)
        if val is not None:
            return str(val)[:100]
    return None


@router.get("", summary="List registered AI tools permitted for caller's role")
def list_ai_tools(
    category: Optional[str] = None,
    current_user: User = Depends(_require_staff),
):
    tools = _tools_for_user(current_user, category=category)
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
    current_user: User = Depends(_require_staff),
):
    tools = _tools_for_user(current_user)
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

    if "is_staff" in props:
        arguments["is_staff"] = current_user.role in ("superadmin", "admin", "finance", "operations")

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
