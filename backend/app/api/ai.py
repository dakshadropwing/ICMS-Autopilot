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

from app.core.deps import get_db, get_current_user, require_role
from app.models.user import User

require_admin = require_role("admin", "superadmin")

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
router = APIRouter(prefix="/ai", tags=["AI & Automation"])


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
    context = AgentExecutionContext(
        session_id=req.session_id or "default_session",
        correlation_id=correlation_id,
        metadata=req.metadata or {},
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


@router.post("/website-assistant/chat", response_model=AIChatResponse, summary="Chat with Website Assistant")
async def chat_with_website_assistant(req: AIChatRequest):
    """Public Website Customer Assistant: answers rate queries, volumetric weights, customs rules, and branches."""
    try:
        res = await website_assistant_agent.chat(
            message=req.message,
            session_id=req.session_id or "web_session",
            user_metadata=req.metadata,
        )
        return AIChatResponse(**res)
    except Exception as e:
        logger.error(f"Website assistant error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))



@router.post("/rag/query", summary="Query RAG knowledge base")
async def query_knowledge_base(req: RAGQueryRequest):
    """Semantic & Hybrid search over UniEx knowledge base documents."""
    results = await retriever.retrieve(
        query=req.query,
        top_k=req.top_k,
        category_filter=req.category_filter,
    )
    return {
        "query": req.query,
        "results_count": len(results),
        "results": [r.to_dict() for r in results],
    }


@router.post("/rag/ingest", summary="Trigger RAG knowledge base ingestion")
async def trigger_rag_ingestion(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_admin),
):
    """Trigger re-indexing of all knowledge base documents into the vector store."""
    num_chunks = await ingestion_pipeline.ingest_documents()
    return {
        "status": "success",
        "message": f"Successfully indexed {num_chunks} document chunks into the vector store.",
        "total_chunks_in_store": len(vector_store.chunks),
    }


# Tool catalog and execution live in app/api/ai_tools.py (/api/ai/tools).


@router.get("/escalation/tickets", summary="List escalation tickets")
def list_escalation_tickets(
    status: Optional[str] = None,
    current_user: User = Depends(require_admin),
):
    """List active escalation tickets for human support supervisors."""
    tickets = escalation_manager.list_tickets(status_filter=status)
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
    updated = escalation_manager.update_ticket_status(ticket_id, req.status.upper())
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

@router.post("/events", summary="Ingest domain automation event")
async def ingest_automation_event(
    event: AutomationEvent,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Ingests a domain event into the automation engine and executes matched workflows."""
    return await automation_engine.process_event_async(event, db=db)


@router.post("/pickup/analyze", response_model=PickupAgentOutput, summary="Analyze pickup exception")
def analyze_pickup_failure(
    payload: PickupAgentInput,
    current_user: User = Depends(get_current_user),
):
    """Classifies pickup failure remarks and determines reschedule/escalation actions."""
    return PickupAgent.analyze_pickup_failure(payload)


@router.post("/accounts/audit", response_model=AccountsAnalysisOutput, summary="Audit payment ledger")
def audit_customer_ledger(
    payload: AccountsAnalysisInput,
    current_user: User = Depends(require_admin),
):
    """Reconciles payment ledgers, calculates aging buckets, and generates dunning notices."""
    return AccountsAgent.audit_customer_ledger(payload)


@router.post("/vendor/audit", response_model=VendorAuditOutput, summary="Audit courier vendor performance")
def audit_vendor_performance(
    payload: VendorAuditInput,
    current_user: User = Depends(get_current_user),
):
    """Calculates courier SLA compliance and reconciles tariff billing."""
    payload.requester_role = current_user.role
    return VendorAgent.audit_vendor_performance(payload)


@router.post("/qa/exceptions", response_model=QAIncidentOutput, summary="Triage operational anomalies")
def triage_exceptions(
    payload: QAIncidentInput,
    current_user: User = Depends(require_admin),
):
    """Triages stuck shipments, API error spikes, and automation failures into prioritized incidents."""
    return QAExceptionAgent.analyze_operational_exceptions(payload)


@router.post("/marketing/qualify", response_model=MarketingAgentOutput, summary="Qualify marketing lead")
def qualify_lead(
    payload: MarketingLeadInput,
    current_user: User = Depends(get_current_user),
):
    """Computes predictive lead score and generates consent-verified marketing copy."""
    return MarketingAgent.qualify_and_segment_lead(payload)


@router.post("/retention/evaluate", response_model=RetentionAnalysisOutput, summary="Evaluate churn risk")
def evaluate_retention(
    payload: RetentionAnalysisInput,
    current_user: User = Depends(get_current_user),
):
    """Predicts customer churn probability and recommends win-back campaigns."""
    return RetentionAgent.evaluate_customer_retention(payload)


@router.post("/document/validate", response_model=DocumentValidationResult, summary="Validate shipping document")
async def validate_document(
    file: UploadFile = File(...),
    sender_name: Optional[str] = Form(None),
    receiver_country: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """Performs OCR, classification, structured extraction, and shipment cross-validation."""
    content = await file.read()
    shipment_ctx = {}
    if sender_name:
        shipment_ctx["sender_name"] = sender_name
    if receiver_country:
        shipment_ctx["receiver_country"] = receiver_country

    return DocumentAIPipeline.process_document(
        file_bytes=content,
        filename=file.filename or "document.pdf",
        shipment_context=shipment_ctx,
    )


@router.get("/reporting/daily-brief", response_model=DailyBriefReport, summary="Get CEO Daily Brief")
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
    """Returns Prometheus text scrape metrics."""
    content = metrics_collector.generate_prometheus_output()
    return Response(content=content, media_type="text/plain")


@router.get("/monitoring/cost", summary="Get real-time AI cost & budget status")
def get_cost_status(current_user: User = Depends(require_admin)):
    """Returns INR budget utilization and circuit breaker status."""
    return cost_monitor.get_status()


@router.post("/monitoring/cost/reset", summary="Reset daily AI cost accumulator")
def reset_cost_accumulator(
    current_user: User = Depends(require_admin),
):
    """Resets daily cost counter and untrips the circuit breaker."""
    cost_monitor.reset_daily_spend()
    return {"status": "success", "message": "Cost accumulator reset."}


# ==========================================
# Governance Approvals Routes
# ==========================================

@router.get("/governance/pending", response_model=List[GovernanceApprovalRequest], summary="List pending human approvals")
def list_pending_approvals(
    current_user: User = Depends(require_admin),
):
    """Lists sensitive AI action requests requiring supervisor review and sign-off."""
    return ApprovalManager.list_pending_requests()


@router.post("/governance/{request_id}/approve", response_model=GovernanceApprovalRequest, summary="Approve action")
def approve_governance_request(
    request_id: str,
    current_user: User = Depends(require_admin),
):
    """Approves a pending AI governance request."""
    try:
        return ApprovalManager.approve_request(
            request_id=request_id,
            approver_id=current_user.id,
            approver_role=current_user.role,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Approval request not found")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("/governance/{request_id}/reject", response_model=GovernanceApprovalRequest, summary="Reject action")
def reject_governance_request(
    request_id: str,
    reason: str = Form("Rejected by supervisor"),
    current_user: User = Depends(require_admin),
):
    """Rejects a pending AI governance request."""
    try:
        return ApprovalManager.reject_request(
            request_id=request_id,
            approver_id=current_user.id,
            approver_role=current_user.role,
            rejection_reason=reason,
        )
    except KeyError:
        raise HTTPException(status_code=404, detail="Approval request not found")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
