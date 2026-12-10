"""
FastAPI REST Endpoints for UniEx AI Subsystems.
Exposes endpoints for Conversational AI (Website Assistant, Customer Support, Central Orchestrator),
RAG Knowledge Base & Tools, Domain Automation Ingestion, Domain Agents
(Pickup, Accounts, Vendor, QA, Marketing, Retention), Document AI,
Governance, Telemetry, Prometheus Metrics, and Executive Reporting.
"""

import logging
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks, status, Response, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import (
    get_db,
    get_current_user,
    get_current_user_optional,
    require_role,
    get_tenant_id,
    resolve_tenant_from_request,
)
from app.core.tenant import require_tenant_feature
from app.models.user import User
from app.services import audit_service

require_admin = require_role("admin", "superadmin")
require_governance_reviewer = require_role("admin", "superadmin", "finance", "operations", "hub_manager")

from app.schemas.ai import (
    AutomationEvent,
    DocumentValidationResult,
    GovernanceApprovalRequest,
)
from app.ai.orchestrator.orchestrator import orchestrator, CentralAIOrchestrator
from app.ai.orchestrator.base import AgentExecutionContext, AgentExecutionResult
from app.ai.agents.website_assistant import website_assistant_agent
from app.ai.rag.retriever import retriever
from app.ai.rag.ingestion import ingestion_pipeline
from app.ai.rag.vector_store import vector_store
from app.ai.tools.registry import tool_registry
from app.ai.governance.escalation import escalation_manager
from app.ai.config import ai_settings

from app.ai.automation.engine import automation_engine
from app.ai.automation.workflows import register_all_standard_workflows
from app.ai.agents.pickup_agent import PickupAgent, PickupAgentInput, PickupAgentOutput
from app.ai.agents.accounts_agent import AccountsAgent, AccountsAnalysisInput, AccountsAnalysisOutput
from app.ai.agents.vendor_agent import VendorAgent, VendorAuditInput, VendorAuditOutput
from app.ai.agents.qa_exception_agent import QAExceptionAgent, QAIncidentInput, QAIncidentOutput
from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput, MarketingAgentOutput
from app.ai.agents.retention_agent import RetentionAgent, RetentionAnalysisInput, RetentionAnalysisOutput
from app.ai.document_ai.pipeline import DocumentAIPipeline
from app.ai.governance.approvals import ApprovalManager
from app.ai.monitoring.telemetry import AITelemetryManager
from app.ai.monitoring.cost_tracker import CostTracker
from app.ai.monitoring.circuit_breaker import AICircuitBreaker
from app.ai.monitoring.metrics import metrics_collector
from app.ai.monitoring.cost_monitor import cost_monitor
from app.ai.reporting.daily_brief import DailyCEOReportGenerator, DailyBriefReport

# Register standard automation workflows
register_all_standard_workflows(automation_engine)

logger = logging.getLogger("icms.api.ai")
router = APIRouter(
    prefix="/ai",
    tags=["AI & Automation"],
    dependencies=[Depends(require_tenant_feature("ai_agent"))],
)


# ==========================================
# Conversational AI & Central Orchestrator
# ==========================================

class AIChatRequest(BaseModel):
    message: str = Field(..., description="User query or message.")
    session_id: Optional[str] = Field(default="default_session", description="Unique conversation session ID.")
    metadata: Optional[Dict[str, Any]] = Field(default=None, description="Optional customer or session metadata.")


class AIChatResponse(BaseModel):
    response: str
    session_id: str
    agent_name: Optional[str] = "assistant"
    escalated: bool = False
    escalation_ticket: Optional[Dict[str, Any]] = None
    tool_results: List[Dict[str, Any]] = []
    sources: List[Dict[str, Any]] = []
    latency_ms: Optional[float] = 0.0
    cost_inr: Optional[float] = 0.0


class RAGQueryRequest(BaseModel):
    query: str = Field(..., description="Search query string.")
    top_k: int = Field(default=4, ge=1, le=10)
    category_filter: Optional[str] = None
    include_shared: bool = Field(default=True, description="Include unscoped platform defaults alongside tenant docs.")


class RAGIngestDocument(BaseModel):
    id: str = Field(..., min_length=1, max_length=120)
    title: str = Field(..., min_length=1, max_length=255)
    category: str = Field(default="general", max_length=100)
    content: str = Field(..., min_length=1)
    tags: List[str] = Field(default_factory=list)


class RAGIngestRequest(BaseModel):
    documents: Optional[List[RAGIngestDocument]] = None


class TicketUpdateRequest(BaseModel):
    status: str = Field(..., description="OPEN, ASSIGNED, RESOLVED, or CLOSED")


@router.post("/chat", response_model=AIChatResponse, summary="Central Orchestrated AI Chat")
async def chat_orchestrated(
    req: AIChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Unified chat gateway: routes query to the optimal domain agent (website assistant, support, accounts, etc.)
    with context assembly, model tiering, output validation, and telemetry tracking.
    """
    correlation_id = request.headers.get("X-Correlation-ID", "")
    resolved_tenant_id = current_user.tenant_id or resolve_tenant_from_request(request, db)
    meta = dict(req.metadata or {})
    if resolved_tenant_id is not None:
        meta["tenant_id"] = resolved_tenant_id
    context = AgentExecutionContext(
        session_id=req.session_id or "default_session",
        correlation_id=correlation_id,
        metadata=meta,
    )
    result = await orchestrator.process_turn(message=req.message, context=context, db=db)
    return AIChatResponse(
        response=result.response_text,
        session_id=result.session_id,
        agent_name=result.agent_name,
        escalated=result.escalated,
        escalation_ticket=result.escalation_ticket,
        tool_results=result.tool_results,
        sources=result.sources,
        latency_ms=result.latency_ms,
        cost_inr=result.cost_inr,
    )


@router.get("/orchestrator/agents", summary="List registered orchestrator agents")
def list_orchestrator_agents(current_user: User = Depends(require_admin)):
    """Lists all domain agents registered with the Central AI Orchestrator."""
    return {
        "total_registered_agents": len(orchestrator.list_agents()),
        "agents": orchestrator.list_agents(),
    }


@router.post(
    "/website-assistant/chat",
    response_model=AIChatResponse,
    summary="Chat with Website Assistant",
    dependencies=[Depends(require_tenant_feature("ai_customer_concierge"))],
)
async def chat_with_website_assistant(
    req: AIChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Public Website Customer Assistant: answers rate queries, volumetric weights, customs rules, and tenant branches."""
    try:
        resolved_tenant_id = (
            current_user.tenant_id if (current_user and current_user.tenant_id is not None)
            else resolve_tenant_from_request(request, db)
        )
        safe_meta = dict(req.metadata or {})
        safe_meta.pop("tenant_id", None)
        if resolved_tenant_id is not None:
            safe_meta["tenant_id"] = resolved_tenant_id
        res = await website_assistant_agent.chat(
            message=req.message,
            session_id=req.session_id or "web_session",
            user_metadata=safe_meta,
            tenant_id=resolved_tenant_id,
        )
        return AIChatResponse(**res)
    except Exception as e:
        logger.error(f"Website assistant error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))



@router.post(
    "/rag/query",
    summary="Query RAG knowledge base",
    dependencies=[Depends(require_tenant_feature("ai_document_rag"))],
)
async def query_knowledge_base(
    req: RAGQueryRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user_optional),
):
    """Tenant-scoped semantic & hybrid search over knowledge base documents."""
    if current_user is not None:
        if current_user.role == "superadmin":
            raw_hdr = request.headers.get("X-Tenant-ID")
            resolved_tenant_id = int(raw_hdr) if (raw_hdr and raw_hdr.isdigit()) else current_user.tenant_id
        else:
            resolved_tenant_id = current_user.tenant_id
    else:
        resolved_tenant_id = resolve_tenant_from_request(request, db)

    results = await retriever.retrieve(
        query=req.query,
        top_k=req.top_k,
        category_filter=req.category_filter,
        tenant_id=resolved_tenant_id,
        include_shared=req.include_shared,
    )
    return {
        "query": req.query,
        "tenant_id": resolved_tenant_id,
        "results_count": len(results),
        "results": [r.to_dict() for r in results],
    }


@router.post(
    "/rag/ingest",
    summary="Trigger RAG knowledge base ingestion",
    dependencies=[Depends(require_tenant_feature("ai_document_rag"))],
)
async def trigger_rag_ingestion(
    background_tasks: BackgroundTasks,
    req: Optional[RAGIngestRequest] = None,
    current_user: User = Depends(require_admin),
    tenant_id: int = Depends(get_tenant_id),
):
    """Trigger tenant-scoped indexing of knowledge base documents into the vector store."""
    docs = [d.model_dump() for d in req.documents] if (req and req.documents) else None
    num_chunks = await ingestion_pipeline.ingest_documents(documents=docs, tenant_id=tenant_id)
    return {
        "status": "success",
        "tenant_id": tenant_id,
        "message": f"Successfully indexed {num_chunks} document chunks into the vector store for tenant {tenant_id}.",
        "total_chunks_in_store": len(vector_store.chunks),
    }


# Tool catalog and execution live in app/api/ai_tools.py (/api/ai/tools).


@router.get("/escalation/tickets", summary="List escalation tickets")
def list_escalation_tickets(
    status: Optional[str] = None,
    current_user: User = Depends(require_admin),
):
    """List active escalation tickets scoped to the caller's tenant."""
    scope_tid = None if current_user.role == "superadmin" else current_user.tenant_id
    tickets = escalation_manager.list_tickets(status_filter=status, tenant_id=scope_tid)
    return {
        "total_tickets": len(tickets),
        "tickets": [t.model_dump() for t in tickets],
    }


@router.patch("/escalation/tickets/{ticket_id}", summary="Update escalation ticket status")
def update_escalation_ticket(
    ticket_id: str,
    req: TicketUpdateRequest,
    current_user: User = Depends(require_admin),
):
    """Update escalation ticket status (OPEN -> ASSIGNED -> RESOLVED)."""
    scope_tid = None if current_user.role == "superadmin" else current_user.tenant_id
    updated = escalation_manager.update_ticket_status(ticket_id, req.status.upper(), tenant_id=scope_tid)
    if not updated:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    return {"status": "success", "ticket_id": ticket_id, "new_status": req.status.upper()}


@router.get("/health", summary="AI Sub-System Health Check")
def ai_system_health():
    """Public liveness for the AI sub-system. Cost and queue detail is admin-only (/monitoring/cost)."""
    return {
        "status": "healthy",
        "registered_tools": len(tool_registry.list_tools()),
        "registered_agents": len(orchestrator.list_agents()),
    }


# ==========================================
# Domain Agents & Automation Routes
# ==========================================

def _enforce_legacy_tenant(payload_tenant_id: Optional[int], current_user: User) -> None:
    if current_user.role == "superadmin":
        return
    if payload_tenant_id is not None and current_user.tenant_id is not None and int(payload_tenant_id) != int(current_user.tenant_id):
        raise HTTPException(status_code=403, detail="Cross-tenant AI payload is not allowed.")


@router.post(
    "/events",
    summary="Ingest domain automation event",
    dependencies=[Depends(require_tenant_feature("automation_workflows"))],
)
async def ingest_automation_event(
    event: AutomationEvent,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ingests a domain event into the automation engine and executes matched workflows."""
    payload = dict(event.payload or {})
    if current_user.role != "superadmin":
        _enforce_legacy_tenant(payload.get("tenant_id"), current_user)
        booking_number = payload.get("booking_number")
        if booking_number and current_user.tenant_id is not None:
            from app.models.shipment import Shipment
            owner_tid = db.query(Shipment.tenant_id).filter(Shipment.booking_number == str(booking_number)).scalar()
            if owner_tid is not None and int(owner_tid) != int(current_user.tenant_id):
                raise HTTPException(status_code=403, detail="Booking belongs to another tenant.")
        if current_user.tenant_id is not None and "tenant_id" not in payload:
            payload["tenant_id"] = current_user.tenant_id
            event.payload = payload
    return await automation_engine.process_event_async(event, db=db)


@router.post(
    "/pickup/analyze",
    response_model=PickupAgentOutput,
    summary="Analyze pickup exception",
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)
def analyze_pickup_failure(
    payload: PickupAgentInput,
    current_user: User = Depends(get_current_user),
):
    """Classifies pickup failure remarks and determines reschedule/escalation actions."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    return PickupAgent.analyze_pickup_failure(payload)


@router.post(
    "/accounts/audit",
    response_model=AccountsAnalysisOutput,
    summary="Audit payment ledger",
    dependencies=[Depends(require_tenant_feature("ai_finance_copilot"))],
)
def audit_customer_ledger(
    payload: AccountsAnalysisInput,
    current_user: User = Depends(require_admin),
):
    """Reconciles payment ledgers, calculates aging buckets, and generates dunning notices."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    return AccountsAgent.audit_customer_ledger(payload)


@router.post(
    "/vendor/audit",
    response_model=VendorAuditOutput,
    summary="Audit courier vendor performance",
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)
def audit_vendor_performance(
    payload: VendorAuditInput,
    current_user: User = Depends(get_current_user),
):
    """Calculates courier SLA compliance and reconciles tariff billing."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    payload.requester_role = current_user.role
    return VendorAgent.audit_vendor_performance(payload)


@router.post(
    "/qa/exceptions",
    response_model=QAIncidentOutput,
    summary="Triage operational anomalies",
    dependencies=[Depends(require_tenant_feature("ai_ops_copilot"))],
)
def triage_exceptions(
    payload: QAIncidentInput,
    current_user: User = Depends(require_admin),
):
    """Triages stuck shipments, API error spikes, and automation failures into prioritized incidents."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    return QAExceptionAgent.analyze_operational_exceptions(payload)


@router.post(
    "/marketing/qualify",
    response_model=MarketingAgentOutput,
    summary="Qualify marketing lead",
    dependencies=[Depends(require_tenant_feature("ai_growth_crm"))],
)
def qualify_lead(
    payload: MarketingLeadInput,
    current_user: User = Depends(get_current_user),
):
    """Computes predictive lead score and generates consent-verified marketing copy."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    return MarketingAgent.qualify_and_segment_lead(payload)


@router.post(
    "/retention/evaluate",
    response_model=RetentionAnalysisOutput,
    summary="Evaluate churn risk",
    dependencies=[Depends(require_tenant_feature("ai_growth_crm"))],
)
def evaluate_retention(
    payload: RetentionAnalysisInput,
    current_user: User = Depends(get_current_user),
):
    """Predicts customer churn probability and recommends win-back campaigns."""
    _enforce_legacy_tenant(getattr(payload, "tenant_id", None), current_user)
    return RetentionAgent.evaluate_customer_retention(payload)


@router.post(
    "/document/validate",
    response_model=DocumentValidationResult,
    summary="Validate shipping document",
    dependencies=[Depends(require_tenant_feature("ai_document_rag"))],
)
async def validate_document(
    file: UploadFile = File(...),
    sender_name: Optional[str] = Form(None),
    receiver_country: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """Performs OCR, classification, structured extraction, and shipment cross-validation."""
    from app.core.config import settings
    content = await file.read()
    max_bytes = int(float(getattr(settings, "MAX_UPLOAD_MB", 10.0)) * 1024 * 1024)
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail="Uploaded document exceeds maximum size limit.")
    shipment_ctx: Dict[str, Any] = {}
    if sender_name:
        shipment_ctx["sender_name"] = sender_name
    if receiver_country:
        shipment_ctx["receiver_country"] = receiver_country

    return DocumentAIPipeline.process_document(
        file_bytes=content,
        filename=file.filename or "document.pdf",
        shipment_context=shipment_ctx,
        tenant_id=current_user.tenant_id,
    )


@router.get(
    "/reporting/daily-brief",
    response_model=DailyBriefReport,
    summary="Get CEO Daily Brief",
    dependencies=[Depends(require_tenant_feature("ai_command_center"))],
)
def get_daily_ceo_brief(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Generates the executive 24h operational performance intelligence briefing.

    Scoped to the caller's own tenant — superadmin sees platform-wide (no
    tenant filter) since they aren't bound to one tenant's data.
    """
    tenant_id = current_user.tenant_id if current_user.role != "superadmin" else None
    return DailyCEOReportGenerator.generate_report(db=db, tenant_id=tenant_id)


# ==========================================
# Observability, Prometheus Metrics & Cost
# ==========================================

@router.get("/monitoring/telemetry", summary="Get AI telemetry & cost metrics")
def get_ai_telemetry(
    current_user: User = Depends(require_admin),
):
    """Returns real-time invocation latency, success rates, token usage, and daily budget status."""
    return {
        "aggregate_stats": AITelemetryManager.get_aggregate_stats(),
        "recent_events": AITelemetryManager.get_recent_events(limit=20),
        "daily_spend_inr": CostTracker.get_daily_spend_inr(),
        "circuit_breaker_open": AICircuitBreaker.is_open(),
        "cost_governance": cost_monitor.get_status(),
    }


@router.get("/monitoring/metrics", summary="Prometheus AI metrics scrape endpoint")
def get_prometheus_metrics(current_user: User = Depends(require_admin)):
    """Returns Prometheus text scrape metrics (server errors, scheduler, LLM spend, queue depth, AI stats)."""
    from app.core.metrics import generate_prometheus_metrics
    content = generate_prometheus_metrics()
    return Response(content=content, media_type="text/plain; version=0.0.4; charset=utf-8")


@router.get("/monitoring/cost", summary="Get real-time AI cost & budget status")
def get_cost_status(
    current_user: User = Depends(require_admin),
    tenant_id: int = Depends(get_tenant_id),
):
    """Returns per-tenant INR budget utilization and circuit breaker status."""
    effective_tid = None if current_user.role == "superadmin" else tenant_id
    status_data = cost_monitor.get_status(tenant_id=effective_tid)
    if current_user.role == "superadmin":
        status_data["global_status"] = cost_monitor.get_status(tenant_id=None)
    return status_data


@router.post("/monitoring/cost/reset", summary="Reset daily AI cost accumulator")
def reset_cost_accumulator(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
    tenant_id: int = Depends(get_tenant_id),
):
    """Resets daily cost counter and untrips the circuit breaker."""
    effective_tid = None if current_user.role == "superadmin" else tenant_id
    cost_monitor.reset_daily_spend(tenant_id=effective_tid)
    audit_service.record(
        db,
        action="ai.cost_budget_reset",
        actor=current_user,
        entity_type="ai_cost_monitor",
        entity_id=str(effective_tid or "global"),
        tenant_id=tenant_id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"status": "success", "message": "Cost accumulator reset."}


# ==========================================
# Governance Approvals Routes
# ==========================================

@router.get("/governance/pending", response_model=List[GovernanceApprovalRequest], summary="List pending human approvals")
def list_pending_approvals(
    current_user: User = Depends(require_governance_reviewer),
    tenant_id: int = Depends(get_tenant_id),
):
    """Lists sensitive AI action requests requiring supervisor review and sign-off."""
    scope_tid = None if current_user.role == "superadmin" else tenant_id
    return ApprovalManager.list_pending_requests(tenant_id=scope_tid)


@router.post("/governance/{request_id}/approve", response_model=GovernanceApprovalRequest, summary="Approve action")
def approve_governance_request(
    request_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_governance_reviewer),
):
    """Approves a pending AI governance request with role, non-self-approval, tenant isolation, and audit logging."""
    try:
        res = ApprovalManager.approve_request(
            request_id=request_id,
            approver_id=current_user.id,
            approver_role=current_user.role,
            db=db,
            actor=current_user,
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
        return res
    except KeyError:
        raise HTTPException(status_code=404, detail="Approval request not found")
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/governance/{request_id}/reject", response_model=GovernanceApprovalRequest, summary="Reject action")
def reject_governance_request(
    request_id: str,
    request: Request,
    reason: str = Form("Rejected by supervisor"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_governance_reviewer),
):
    """Rejects a pending AI governance request with role verification and audit logging."""
    try:
        res = ApprovalManager.reject_request(
            request_id=request_id,
            approver_id=current_user.id,
            approver_role=current_user.role,
            rejection_reason=reason,
            db=db,
            actor=current_user,
            ip_address=request.client.host if request.client else None,
        )
        db.commit()
        return res
    except KeyError:
        raise HTTPException(status_code=404, detail="Approval request not found")
    except PermissionError as e:
        raise HTTPException(status_code=403, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
