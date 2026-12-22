"""Shared types for the AI subsystem (app/ai/).

This module did not exist before this change, which meant the entire
`app.ai` package failed to import — 24 files under `app/ai/` reference it
(see UNIEX_AI_INTEGRATION_AUDIT.md §2.1 for the traceback that proved it).

Scope: this defines every symbol actually reachable from
`app.ai.agents.website_assistant` (Agent 1) once `app/ai/__init__.py` no
longer eagerly imports the automation engine (see that file's updated
docstring) — i.e. tool results, document-AI extraction/validation types, and
the governance/approval types `app/ai/governance/__init__.py` eagerly
imports.

The automation/event schemas this originally deferred (`ConditionRule`,
`ActionDefinition`, `AutomationEvent`, etc.) are now defined below too —
`app/api/automations.py`, `app/api/quotations.py` and `app/api/webhooks.py`
are real, mounted routes that already import them transitively through
`app/ai/automation/*` and `app/ai/events/*`, so the app could not start
without them regardless of whether any agent actively drives automation
yet. Their shape is derived directly from how `app/ai/automation/conditions.py`,
`engine.py`, `executor.py`, `actions.py`, `workflows.py` and
`app/ai/events/{bus,normalizer}.py` already call them — nothing here is new
behavior, just the missing type definitions those already-written modules
were calling for.

`ApprovalStatus` is a naming-drift artifact: `app/ai/governance/escalation.py`
imports it under that name while `app/ai/governance/approvals.py` imports the
same concept as `GovernanceApprovalStatus`. Rather than edit both call sites,
both names are kept and point at the same enum.
"""
import datetime
import enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field, field_validator


# ---------------------------------------------------------------------------
# Tool execution result (app/ai/tools/*.py)
# ---------------------------------------------------------------------------
class ToolCallResult(BaseModel):
    tool_name: str
    success: bool
    data: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


# ---------------------------------------------------------------------------
# Document AI (app/ai/document_ai/*.py)
# ---------------------------------------------------------------------------
class DocumentType(str, enum.Enum):
    COMMERCIAL_INVOICE = "commercial_invoice"
    PACKING_LIST = "packing_list"
    KYC_AADHAAR = "kyc_aadhaar"
    KYC_PASSPORT = "kyc_passport"
    KYC_GSTIN = "kyc_gstin"
    CUSTOMS_DECLARATION = "customs_declaration"
    CARRIER_AWB = "carrier_awb"
    UNKNOWN = "unknown"


class DocumentValidationResult(BaseModel):
    document_type: DocumentType
    is_valid: bool
    confidence_score: float
    requires_human_review: bool
    needs_review: bool = False
    missing_fields: List[str] = Field(default_factory=list)
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    extracted_data: Dict[str, Any] = Field(default_factory=dict)


class InvoiceLineItem(BaseModel):
    description: str
    quantity: float
    unit_price: float
    total_value: float


class ExtractedCommercialInvoice(BaseModel):
    invoice_number: str = ""
    invoice_date: Optional[str] = None
    exporter_name: str = ""
    exporter_address: str = ""
    importer_name: str = ""
    importer_address: str = ""
    importer_country: str = ""
    items: List[InvoiceLineItem] = Field(default_factory=list)
    total_invoice_value: float = 0.0
    currency: str = "INR"
    incoterms: str = ""
    confidence_score: float = 0.0


class ExtractedKYCDocument(BaseModel):
    document_type: str
    identification_number: str = ""
    holder_name: str = ""
    pincode: Optional[str] = None
    confidence_score: float = 0.0


# ---------------------------------------------------------------------------
# Governance — action taxonomy, severity, risk, and human-approval workflow
# (app/ai/governance/{policy,permissions,approvals,escalation}.py)
# ---------------------------------------------------------------------------
class ActionType(str, enum.Enum):
    TOOL_EXECUTION = "tool_execution"
    PROCESS_REFUND = "process_refund"
    CREDIT_ADJUSTMENT = "credit_adjustment"
    CANCEL_SHIPMENT = "cancel_shipment"
    PRICE_OVERRIDE = "price_override"
    ESCALATE_INCIDENT = "escalate_incident"
    SEND_COMMUNICATION = "send_communication"
    UPDATE_RECORD = "update_record"
    SCHEDULE_PICKUP = "schedule_pickup"
    GENERATE_DOCUMENT = "generate_document"
    # Automation-engine action kinds (app/ai/automation/actions.py)
    SEND_WHATSAPP = "send_whatsapp"
    SEND_EMAIL = "send_email"
    TRIGGER_VOICE_CALL = "trigger_voice_call"
    AUTO_RESCHEDULE_PICKUP = "auto_reschedule_pickup"
    CREATE_OPS_TASK = "create_ops_task"
    FLAG_DISCREPANCY = "flag_discrepancy"


class AISeverityLevel(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ActionRiskLevel(str, enum.Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class GovernanceApprovalStatus(str, enum.Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"


# Naming-drift alias — see module docstring.
ApprovalStatus = GovernanceApprovalStatus


class GovernanceApprovalRequest(BaseModel):
    request_id: str
    agent_name: str
    action_type: str
    entity_id: str
    proposed_payload: Dict[str, Any]
    reasoning: str
    priority: AISeverityLevel
    status: GovernanceApprovalStatus
    created_at: datetime.datetime
    requester_user_id: Optional[int] = None
    tenant_id: Optional[int] = None
    consumed: bool = False
    consumed_at: Optional[datetime.datetime] = None
    resolved_by_user_id: Optional[int] = None
    resolved_by: Optional[str] = None
    resolved_at: Optional[datetime.datetime] = None
    resolved_by: Optional[str] = None
    resolved_at: Optional[datetime.datetime] = None


# ---------------------------------------------------------------------------
# Automation engine (app/ai/automation/*.py) and event bus (app/ai/events/*.py)
# ---------------------------------------------------------------------------

class ConditionOperator(str, enum.Enum):
    EQUALS = "equals"
    NOT_EQUALS = "not_equals"
    GREATER_THAN = "greater_than"
    GREATER_THAN_OR_EQUAL = "greater_than_or_equal"
    LESS_THAN = "less_than"
    LESS_THAN_OR_EQUAL = "less_than_or_equal"
    CONTAINS = "contains"
    IN_LIST = "in_list"
    REGEX = "regex"
    # Logical combinators — evaluated over `ConditionRule.rules` rather than
    # `field`/`value` (see app/ai/automation/conditions.py::evaluate_condition_tree).
    AND = "and"
    OR = "or"
    NOT = "not"


class ConditionRule(BaseModel):
    """A leaf comparison, or a logical combinator over nested `rules`."""
    field: Optional[str] = None
    operator: ConditionOperator
    value: Optional[Any] = None
    rules: Optional[List["ConditionRule"]] = None


ConditionRule.model_rebuild()


class ActionDefinition(BaseModel):
    action_type: ActionType
    parameters: Dict[str, Any] = Field(default_factory=dict)
    delay_seconds: float = 0
    target_recipient: Optional[str] = None
    template_id: Optional[str] = None


class ActionResult(BaseModel):
    action_type: ActionType
    success: bool
    message_id: Optional[str] = None
    output_data: Dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None


class AutomationEventType(str, enum.Enum):
    LEAD_CREATED = "lead_created"
    QUOTE_CALCULATED = "quote_calculated"
    SHIPMENT_CREATED = "shipment_created"
    PAYMENT_PENDING = "payment_pending"
    PAYMENT_COMPLETED = "payment_completed"
    PICKUP_ASSIGNED = "pickup_assigned"
    PICKUP_FAILED = "pickup_failed"
    TRACKING_EVENT_ADDED = "tracking_event_added"
    DELIVERY_FAILED = "delivery_failed"
    SHIPMENT_DELIVERED = "shipment_delivered"
    TRACKING_SLA_BREACHED = "tracking_sla_breached"
    QA_ANOMALY_DETECTED = "qa_anomaly_detected"
    CRON_DAILY_RETENTION = "cron_daily_retention"
    CRON_DAILY_ACCOUNTS = "cron_daily_accounts"
    CRON_DAILY_CEO_BRIEF = "cron_daily_ceo_brief"


class AutomationEvent(BaseModel):
    event_id: str
    event_type: str
    entity_id: str
    timestamp: datetime.datetime
    payload: Dict[str, Any] = Field(default_factory=dict)
    state_version: str = "v1"


# ---------------------------------------------------------------------------
# Website Customer Assistant API (app/api/ai_assistant.py)
# ---------------------------------------------------------------------------
class AIAssistantChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = Field(
        default=None,
        description="Client-generated conversation id to continue an existing session. "
                    "Omit to start a new conversation.",
    )


class AIAssistantToolResultOut(BaseModel):
    tool_name: str
    success: bool
    data: Optional[Dict[str, Any]] = None


class AIAssistantSourceOut(BaseModel):
    title: str
    category: str


class AIAssistantChatResponse(BaseModel):
    session_id: str
    response: str
    # "ok" | "escalated" | "unavailable" | "pending_human" (escalated,
    # queued, unclaimed) | "human_assigned" (a staff member has claimed this
    # conversation) — the last two let the public widget and backend agree
    # on who is currently responding; see app/services/ai_assistant_service.py.
    status: str
    escalation_ticket_id: Optional[str] = None
    tool_results: List[AIAssistantToolResultOut] = Field(default_factory=list)
    sources: List[AIAssistantSourceOut] = Field(default_factory=list)


class AIAssistantHistoryMessageOut(BaseModel):
    role: str  # "user" | "assistant" | "staff" (a real human responder's own reply)
    content: str
    # Set only for role=="staff" — which real staff member wrote it.
    author_user_id: Optional[int] = None
    author_name: Optional[str] = None
    created_at: datetime.datetime

    class Config:
        from_attributes = True


# ---------------------------------------------------------------------------
# Admin Agent 1 — Customer Assistant Console (app/api/ai_conversations_admin.py)
# Read-only staff view over the real AIConversation/AIMessage tables, plus
# (as of the human takeover feature) the real responder_status/assigned_to_id
# fields — see app/services/ai_conversation_takeover_service.py for the only
# code that mutates them.
# ---------------------------------------------------------------------------
class AIConversationListItemOut(BaseModel):
    id: int
    session_id: str
    agent_type: str
    tenant_id: Optional[int] = None
    user_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    is_escalated: bool
    escalation_ticket_id: Optional[str] = None
    # "ai" | "pending_human" | "human" — straight from AIConversation.
    responder_status: str = "ai"
    assigned_to_id: Optional[int] = None
    assigned_to_name: Optional[str] = None
    # The real business record this conversation produced, if any (e.g.
    # linked_entity_type="crm_lead" for the Lead Qualification agent) —
    # straight from AIConversation.linked_entity_*, never fabricated.
    # None for agent types (like website_assistant) that never link one.
    linked_entity_type: Optional[str] = None
    linked_entity_id: Optional[int] = None
    message_count: int
    created_at: datetime.datetime
    last_message_at: datetime.datetime


class AIConversationDetailOut(BaseModel):
    id: int
    session_id: str
    agent_type: str
    tenant_id: Optional[int] = None
    user_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    is_escalated: bool
    escalation_ticket_id: Optional[str] = None
    # Recovered from the real, durable AuditLog row (action="ai.escalation")
    # written alongside the conversation at escalation time — the
    # EscalationTicket object itself is in-memory-only and does not survive
    # a process restart (see app/ai/governance/escalation.py), so this is
    # the only durable source of the full ticket detail. None if no
    # escalation audit row exists (e.g. the process restarted since).
    escalation_detail: Optional[Dict[str, Any]] = None
    responder_status: str = "ai"
    assigned_to_id: Optional[int] = None
    assigned_to_name: Optional[str] = None
    linked_entity_type: Optional[str] = None
    linked_entity_id: Optional[int] = None
    # AIConversation.agent_state verbatim — the Lead Qualification agent's
    # accumulated name/phone/email/etc. before/after it became a real CRM
    # lead. Never a score or anything staff-only-sensitive: those live only
    # on the real CRMLead row, fetched separately through the existing,
    # independently-authorized CRM API (see app/api/crm.py's get_lead) —
    # this console never recomputes or re-exposes them itself.
    collected_fields: Optional[Dict[str, Any]] = None
    # Derived from the same REQUIRED_FIELDS constant the Lead Qualification
    # agent itself enforces (app/ai/agents/lead_agent.py) — never a second,
    # drifted copy of that rule. Always [] for agent types with no required
    # fields (e.g. website_assistant).
    missing_fields: List[str] = Field(default_factory=list)
    created_at: datetime.datetime
    last_message_at: datetime.datetime
    messages: List[AIAssistantHistoryMessageOut]


# --- Human takeover (app/services/ai_conversation_takeover_service.py) -----

class ConversationTransferIn(BaseModel):
    to_user_id: int
    reason: Optional[str] = Field(default=None, max_length=500)


class ConversationReleaseIn(BaseModel):
    target: str = Field(description="'ai' or 'queue'")
    reason: Optional[str] = Field(default=None, max_length=500)


class ConversationStaffReplyIn(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class ConversationAssignmentEventOut(BaseModel):
    id: int
    event_type: str
    actor_id: Optional[int] = None
    actor_name: Optional[str] = None
    from_user_id: Optional[int] = None
    to_user_id: Optional[int] = None
    reason: Optional[str] = None
    created_at: datetime.datetime


# ---------------------------------------------------------------------------
# Lead Qualification Agent (app/ai/agents/lead_agent.py, app/api/ai_leads.py)
# ---------------------------------------------------------------------------
class LeadExtraction(BaseModel):
    """The only shape a model's output may take before it can influence a CRM
    write. Parsing the model's raw text into this (and rejecting it on
    failure) IS the server-side validation step — the model never writes to
    the database; it only ever produces text that either does or doesn't
    successfully become one of these. Fields mirror the subset of
    `app.schemas.crm.LeadBase` meaningful to extract from a free-text enquiry;
    per-shipment specifics (exact weight/dimensions/a single quoted lane) stay
    out of scope for a *lead* record — see `app/models/crm.py::CRMQuotation`
    and the (separate, not-yet-built) Sales & Quotation agent.
    """
    is_shipping_enquiry: bool = Field(
        description="False if the message is not a shipping/business enquiry at all (e.g. small talk, an unrelated question)."
    )
    full_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    company_name: Optional[str] = None
    customer_type: Optional[str] = None  # individual | corporate | sme | ecommerce
    business_type: Optional[str] = None  # exporter | importer | retail | manufacturer
    shipment_category: Optional[str] = None
    expected_shipment_volume: Optional[float] = None
    expected_monthly_shipments: Optional[int] = None
    preferred_destination_countries: Optional[str] = None
    preferred_service: Optional[str] = None
    estimated_monthly_value: Optional[float] = None
    notes: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="A single question to ask next if required fields are still missing.",
    )


class LeadQualifyRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class LeadQualifyResponse(BaseModel):
    session_id: str
    status: str  # "needs_more_info" | "recorded" | "invalid_input" | "unavailable"
    reply: str
    lead_id: Optional[int] = None
    created: bool = False
    # Real values straight from app.services.crm_service.create_lead's existing,
    # already-approved scoring formula — never recomputed or re-interpreted here.
    lead_score: Optional[int] = None
    score_category: Optional[str] = None
    pipeline_stage: Optional[str] = None
    missing_fields: List[str] = Field(default_factory=list)


class ExtractedBoxDim(BaseModel):
    actual_weight: Optional[float] = 0.0
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    quantity: int = 1


# ---------------------------------------------------------------------------
# Sales & Quotation Agent (app/ai/agents/quotation_agent.py, app/api/ai_quotations.py)
# ---------------------------------------------------------------------------
class QuotationExtraction(BaseModel):
    """Same contract as LeadExtraction (see above) for the quotation flow:
    parsing the model's text into this — and rejecting it on failure — is the
    server-side validation gate. Fields mirror
    `app.schemas.crm.QuotationRequestCreate` exactly, the schema the real,
    existing `crm_service.create_customer_quote_request` already accepts —
    nothing here is a new pricing input the backend doesn't already know
    about, and no field here can carry a price: the model only ever describes
    *what to quote*, never *what it costs*.
    """
    is_shipping_quote_request: bool = Field(
        description="False if the message is not a request for a shipping quote (e.g. small talk, a tracking question, a general enquiry)."
    )
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    customer_email: Optional[str] = None
    origin_country: Optional[str] = None
    origin_pincode: Optional[str] = None
    destination_country: Optional[str] = None
    actual_weight: Optional[float] = None
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    boxes: Optional[List[ExtractedBoxDim]] = None
    category: Optional[str] = None
    courier_name: Optional[str] = None
    notes: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="A single question to ask next if a required field is still missing.",
    )


class QuotationRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class QuotationRequestResponse(BaseModel):
    session_id: str
    status: str  # "needs_more_info" | "recorded" | "invalid_input" | "unavailable"
    reply: str
    quote_id: Optional[int] = None
    quote_number: Optional[str] = None
    # The real, backend-computed final customer price for this quote — never
    # a number composed in this layer. Internal cost/margin fields
    # (base_rate, fuel_surcharge, gross_margin_*, requires_ceo_approval) are
    # deliberately absent here, matching the existing public-vs-admin
    # pricing-view split in app/services/pricing_service.py.
    final_total: Optional[float] = None
    currency: Optional[str] = None
    courier_name: Optional[str] = None
    service_name: Optional[str] = None
    estimated_days: Optional[str] = None
    valid_until: Optional[datetime.datetime] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Customer Support Agent (app/ai/agents/customer_support_agent.py, app/api/ai_support.py)
# ---------------------------------------------------------------------------
class SupportExtraction(BaseModel):
    """Same contract as LeadExtraction/QuotationExtraction: parsing the
    model's text into this — and rejecting it on failure — is the
    server-side validation gate. Unlike those two, this schema carries no
    price, status, or ticket outcome of any kind — the model only ever
    classifies intent and extracts what the customer said; every actual
    answer (tracking status, payment status, ticket number) comes from a
    real tool call in app/ai/tools/support_tools.py, never from here.
    """
    intent: str = Field(
        description="One of: track_shipment, payment_status, file_ticket, ticket_status, cancel_request, address_change_request, file_claim, claim_status, kyc_status, escalate, general_question, unclear"
    )
    reference: Optional[str] = Field(
        default=None,
        description="A booking number, AWB, invoice number, ticket number, or claim number (CLM-...) mentioned in the message — whichever this intent needs.",
    )
    subject: Optional[str] = None
    issue_description: Optional[str] = None
    category: Optional[str] = None
    # file_claim only — never invented; left null and asked for when missing.
    claim_type: Optional[str] = Field(
        default=None,
        description="One of: DAMAGED, LOST, DELAYED, PILFERED, WRONG_DELIVERY — only for a file_claim intent.",
    )
    claimed_amount: Optional[float] = Field(
        default=None,
        description="The amount in INR the customer wants to claim — only for a file_claim intent, never estimated by you.",
    )
    customer_name: Optional[str] = None
    customer_email: Optional[str] = None
    customer_phone: Optional[str] = None
    wants_human: bool = Field(
        default=False,
        description="True if the customer's own words ask for a human/agent/representative/supervisor/manager.",
    )
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class SupportRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class SupportRequestResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "needs_more_info" | "auth_required" | "escalated" | "invalid_input" | "unavailable"
    reply: str
    ticket_id: Optional[int] = None
    ticket_number: Optional[str] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Pricing Agent (app/ai/agents/pricing_agent.py, app/api/ai_pricing.py)
#
# Unlike Lead/Quotation/Support, this agent never creates or mutates a
# business record — it is a read-only conversational wrapper around the
# existing, authoritative `app.services.pricing_service` functions
# (calculate_pricing / calculate_pricing_for_customer / build_admin_breakdown).
# It reuses the exact same staff-vs-public split `app/api/pricing.py` already
# enforces at the HTTP layer: a public/customer caller only ever sees the
# sanitized `calculate_pricing_for_customer` fields (courier/service/days/
# weight/gst/total); an authenticated staff caller additionally gets
# `staff_breakdown` (build_admin_breakdown's own dicts, verbatim) and the real
# `requires_ceo_approval`/margin figures. Nothing here computes a price,
# surcharge, margin, or approval decision itself — and nothing here can
# "approve" a flagged quote: there is no persisted approval workflow in this
# codebase today (`app/ai/governance/approvals.py::ApprovalManager` is an
# in-memory-only dict with no DB table and no route calling it), so a
# RED_MARGIN_RISK/requires_ceo_approval result is always surfaced honestly,
# with the reply explicitly stating the AI cannot approve it itself.
# ---------------------------------------------------------------------------


class PricingExtraction(BaseModel):
    """Same contract as QuotationExtraction (see above): parsing the model's
    text into this — and rejecting it on failure — is the server-side
    validation gate. The model only ever describes *what to price*, never
    *what it costs*: no field here can carry a computed price, surcharge, or
    margin, and `discount_percentage`/`customer_id` are only ever forwarded
    to the pricing engine for an authenticated staff caller running a
    what-if scenario — app/ai/agents/pricing_agent.py strips both from a
    public/customer caller's extracted fields before they reach the tool,
    so a visitor can never talk their way into a self-granted discount or
    into viewing another customer's negotiated rate.
    """
    is_pricing_request: bool = Field(
        description="False if the message is not a request for a shipping price/quote (e.g. small talk, a tracking question, a general enquiry)."
    )
    destination_country: Optional[str] = None
    actual_weight: Optional[float] = None
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    boxes: Optional[List[ExtractedBoxDim]] = None
    category: Optional[str] = None
    is_commercial: Optional[bool] = None
    is_food_herbal: Optional[bool] = None
    is_medicine: Optional[bool] = None
    is_electronics: Optional[bool] = None
    declared_value: Optional[float] = None
    discount_percentage: Optional[float] = None
    coupon_code: Optional[str] = None
    customer_id: Optional[int] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="A single question to ask next if a required field is still missing.",
    )


class PricingAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class PricingAgentResponse(BaseModel):
    session_id: str
    status: str  # "needs_more_info" | "quoted" | "invalid_input" | "unavailable"
    reply: str
    destination_country: Optional[str] = None
    chargeable_weight: Optional[float] = None
    # Customer-safe fields only (courier_name/service_name/estimated_days/
    # chargeable_weight/gst/total/currency) for every caller, staff included
    # — see _public_option in app/ai/tools/pricing_tools.py, the single
    # place that decides what belongs in this list.
    options: List[Dict[str, Any]] = Field(default_factory=list)
    # The real, unredacted per-courier admin breakdown (vendor cost, fuel,
    # margin amount/percentage, pickup payout, requires_ceo_approval,
    # margin_health_badge) straight from build_admin_breakdown — populated
    # ONLY when the authenticated caller is staff (app/api/pricing.py's own
    # _STAFF_ROLES tuple); always [] for a public/customer caller.
    staff_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    # True if ANY priced option tripped the real margin floor — read from the
    # engine's own CourierOption.requires_ceo_approval, never recomputed.
    # Always False for a public/customer caller (calculate_pricing_for_customer
    # itself forces this, matching the existing public pricing-view contract).
    requires_ceo_approval: bool = False
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Operations & Shipment Agent (app/ai/agents/operations_agent.py, app/api/ai_operations.py)
# ---------------------------------------------------------------------------
class OperationsExtraction(BaseModel):
    """Same contract as the other agents' extraction schemas: the model only
    classifies intent and extracts a shipment reference — it never computes a
    status, a release decision, or an assignment outcome. This agent is
    staff-only (see app/api/ai_operations.py's hard `require_role` gate) and
    is never reachable from the public customer-facing assistant.
    """
    intent: str = Field(
        description="One of: shipment_status, release_readiness, ndr_classification, assign_pickup, flag_for_review, unclear"
    )
    reference: Optional[str] = Field(
        default=None,
        description="A booking number, AWB, or shipment id mentioned in the message.",
    )
    note: Optional[str] = Field(
        default=None,
        description="The staff member's own note/reason, when flagging a shipment for review.",
    )
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if the shipment reference is still missing.",
    )
    confirmation_intent: Optional[str] = Field(
        default=None,
        description="When awaiting confirmation: 'confirm' if clearly approving, 'cancel' if declining, else null.",
    )


class OperationsRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None
    # Optional default reference (e.g. the shipment currently open in the
    # admin UI) — lets the embedded panel skip asking "which shipment?" when
    # it's unambiguous from context, without ever letting the model itself
    # supply or override it (this field is caller/server-supplied, not
    # extracted from `message`).
    shipment_reference: Optional[str] = None


class OperationsRequestResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "needs_more_info" | "needs_confirmation" | "action_taken" | "cancelled" | "invalid_input" | "unavailable"
    reply: str
    shipment_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Booking Agent (app/ai/agents/booking_agent.py, app/api/ai_booking.py)
#
# The only agent in this subsystem that mutates a real, billable business
# record through a genuine two-phase propose-then-confirm flow — no other
# agent here waits for a separate, explicit "yes" turn before acting (Lead/
# Quotation/Support all mutate the instant their required fields are
# complete). `BookingExtraction` mirrors QuotationExtraction/PricingExtraction's
# contract (the model only classifies/extracts, never computes a price or
# decides anything): it adds `confirmation_intent` so the model can classify
# the customer's own words as an affirmative/negative, but the AGENT's own
# Python code (app/ai/agents/booking_agent.py) is what decides whether to
# actually call the booking tool — an ambiguous or missing confirmation_intent
# always re-asks rather than booking, and a changed field after a summary was
# shown always invalidates the pending confirmation and reprices from scratch.
# ---------------------------------------------------------------------------
class BookingExtraction(BaseModel):
    """Same contract as QuotationExtraction/PricingExtraction: parsing the
    model's text into this — and rejecting it on failure — is the
    server-side validation gate. No field here can carry a price, a
    shipment status, an AWB/booking number, or a booking decision — those
    are the authoritative pricing engine's, `shipment_service.create_shipment`'s,
    and the agent's own code's responsibility respectively, never the model's.
    """
    is_booking_request: bool = Field(
        description="False if the message is not about booking a shipment (e.g. small talk, a tracking question, a pure price enquiry)."
    )
    sender_name: Optional[str] = None
    sender_phone: Optional[str] = None
    sender_address: Optional[str] = None
    sender_city: Optional[str] = None
    sender_state: Optional[str] = None
    sender_pincode: Optional[str] = None
    receiver_name: Optional[str] = None
    receiver_phone: Optional[str] = None
    receiver_address: Optional[str] = None
    receiver_city: Optional[str] = None
    receiver_state: Optional[str] = None
    receiver_pincode: Optional[str] = None
    receiver_country: Optional[str] = None
    actual_weight: Optional[float] = None
    length: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    boxes: Optional[List[ExtractedBoxDim]] = None
    category: Optional[str] = None
    declared_value: Optional[float] = None
    special_instructions: Optional[str] = None
    payment_mode: Optional[str] = None  # "cash_on_pickup" | "prepaid_online"
    pickup_date: Optional[str] = None
    pickup_slot: Optional[str] = None
    coupon_code: Optional[str] = None
    # Set ONLY when the customer asks to use a previously saved address
    # instead of stating a new one (e.g. "use my office address", "ship to
    # my usual home address", "use my saved address for pickup"). Value is
    # the label they mentioned ("office", "home"), or the literal string
    # "any" if they didn't name one — never a fabricated label. The agent
    # resolves this against their real saved addresses; the model never
    # invents address details itself.
    use_saved_sender_address: Optional[str] = None
    use_saved_receiver_address: Optional[str] = None
    # Classifies ONLY the customer's own words in this message — "yes/go
    # ahead/book it" -> "confirm"; "no/cancel/wait/stop" -> "cancel"; anything
    # else (including silence on the question, or a message that just states
    # a correction/new detail) -> null. The agent treats null as ambiguous
    # and never books on it.
    confirmation_intent: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="A single question to ask next if a required field is still missing.",
    )


class BookingAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None
    approval_token: Optional[str] = None


class BookingAgentResponse(BaseModel):
    session_id: str
    # "needs_more_info" | "needs_confirmation" | "booked" | "already_booked" |
    # "cancelled" | "invalid_input" | "unavailable"
    status: str
    reply: str
    # A human-readable preview (addresses, weight, courier, real priced
    # total) shown before booking — populated only for "needs_confirmation".
    summary: Optional[str] = None
    # One-time HMAC-signed approval token bound to the quoted snapshot (D-4).
    approval_token: Optional[str] = None
    # Populated only once a real Shipment row exists (status "booked" or
    # "already_booked") — straight from shipment_service.create_shipment's
    # own ShipmentOut, never fabricated by the agent.
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    courier_name: Optional[str] = None
    total_price: Optional[float] = None
    currency: Optional[str] = None
    estimated_days: Optional[str] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Pickup Agent (app/ai/agents/pickup_conversation_agent.py, app/api/ai_pickup.py)
#
# Staff-only, like Operations & Shipment — never exposed to the public
# customer-facing assistant. Distinct from the existing, untouched
# `app.ai.agents.pickup_agent.PickupAgent` (a stateless NDR-failure
# classifier with no DB access, used only by the evaluation benchmark
# harness) — this is the new, conversational, tool-calling agent that acts
# on real pickups. The model only ever classifies intent and extracts
# fields; it never decides whether a reschedule/assignment is eligible —
# every real check (state transition, KYC, sender address, rider
# eligibility, tenant match) happens inside the registered tools in
# app/ai/tools/pickup_tools.py, which the agent's own Python code calls only
# after the staff member has explicitly confirmed.
# ---------------------------------------------------------------------------
class PickupExtraction(BaseModel):
    """Same contract as OperationsExtraction: the model only classifies
    intent and extracts a shipment reference / proposed reschedule details —
    it never decides eligibility, never fabricates an outcome, and never
    itself authorizes a mutation. Staff-only, like OperationsExtraction;
    never reachable from the public customer-facing assistant.
    """
    intent: str = Field(
        description="One of: pickup_status, reschedule_pickup, assign_pickup_executive, auto_assign, unclear"
    )
    reference: Optional[str] = Field(
        default=None,
        description="A booking number, AWB, or shipment id mentioned in the message.",
    )
    new_date: Optional[str] = Field(default=None, description="Proposed new pickup date, YYYY-MM-DD.")
    new_slot: Optional[str] = Field(default=None, description="Proposed new pickup time slot.")
    reason: Optional[str] = Field(
        default=None,
        description="The staff member's own stated reason for the reschedule — required before a reschedule can proceed.",
    )
    executive_reference: Optional[str] = Field(
        default=None,
        description="The pickup executive to manually assign — their id, phone, or full name, as the staff member wrote it.",
    )
    # Classifies ONLY the staff member's own words in THIS message, and only
    # meaningful once a reschedule/assignment summary has been shown —
    # "yes/go ahead/confirm" -> "confirm"; "no/cancel/wait" -> "cancel";
    # anything else -> null. The agent treats null as ambiguous and never
    # proceeds on it.
    confirmation_intent: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class PickupAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None
    shipment_reference: Optional[str] = None


class PickupAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "needs_confirmation" | "action_taken" |
    # "cancelled" | "invalid_input" | "unavailable"
    status: str
    reply: str
    shipment_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Payment Agent (app/ai/agents/payment_agent.py, app/api/ai_payment.py)
#
# Reachable by both authenticated customers (their own shipments' payment
# status/invoice/ledger, and creating a real payment order for a shipment
# they own) and staff (any shipment in their tenant's status/invoice/ledger)
# — the same dual-audience split `app/api/payments.py`'s own routes already
# have, never a broader or narrower one invented here. The model only ever
# classifies intent and extracts a reference; it NEVER computes a payment
# status, NEVER decides a payment succeeded, NEVER marks a shipment paid,
# and NEVER bypasses signature verification — all of that is the real
# `payment_service`/webhook code's job, completely outside this agent's
# reach. `mark_paid_request` exists as an intent purely so the agent can
# recognize and honestly refuse it (see app/ai/agents/payment_agent.py) —
# there is deliberately no tool this agent can call to actually mark a
# shipment paid.
# ---------------------------------------------------------------------------
class PaymentExtraction(BaseModel):
    """Same contract as PickupExtraction/BookingExtraction: the model only
    classifies intent and extracts a shipment reference — it never computes
    or states a payment outcome itself.
    """
    intent: str = Field(
        description="One of: payment_status, invoice_detail, ledger_summary, wallet_balance, create_payment_order, mark_paid_request, unclear"
    )
    reference: Optional[str] = Field(
        default=None,
        description="A booking number, AWB, or shipment id mentioned in the message.",
    )
    # Classifies ONLY the caller's own words in THIS message, and only
    # meaningful once a create_payment_order summary has been shown —
    # "yes/go ahead/confirm" -> "confirm"; "no/cancel/wait" -> "cancel";
    # anything else -> null. The agent treats null as ambiguous and never
    # creates a payment order on it.
    confirmation_intent: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class PaymentAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class PaymentAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "needs_confirmation" | "action_taken" |
    # "cancelled" | "invalid_input" | "unavailable"
    status: str
    reply: str
    shipment_id: Optional[int] = None
    booking_number: Optional[str] = None
    # Real, persisted fields only — straight from the backend's own query,
    # never computed or guessed by this layer. Kept separate from `reply`
    # (the AI-composed explanation) so the two can never silently drift:
    # anything stated in `reply` about status/price must trace back to one
    # of these.
    payment_status: Optional[str] = None
    total_price: Optional[float] = None
    order_id: Optional[str] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Accounts Agent (app/ai/agents/accounts_conversation_agent.py, app/api/ai_accounts.py)
#
# Staff-only, read-only — unlike every mutating agent in this subsystem,
# there is no tool here that writes anything at all. The existing
# `app.ai.agents.accounts_agent.AccountsAgent` (a pure, stateless billing
# analysis engine) is reused exactly as written; the only thing added is a
# real, tenant-scoped data path into it
# (app/ai/tools/payment_tools.py::get_customer_account_summary), replacing
# what used to be caller-supplied `ledger_entries`. The model only ever
# classifies intent and extracts a customer/shipment reference — it never
# computes a balance, an aging bucket, or a dunning stage itself, and it
# must always honestly refuse anything framed as "general ledger" or
# "double-entry reconciliation", since no such system exists in this
# codebase (see `is_general_ledger` below, always False).
# ---------------------------------------------------------------------------
class AccountsExtraction(BaseModel):
    """Same contract as PickupExtraction/PaymentExtraction: the model only
    classifies intent and extracts a reference — it never computes or states
    a financial figure itself.
    """
    intent: str = Field(
        description="One of: account_summary, invoice_status, ledger_reconciliation_request, unclear"
    )
    customer_reference: Optional[str] = Field(
        default=None, description="A customer id, email, or phone mentioned in the message.",
    )
    reference: Optional[str] = Field(
        default=None, description="A booking number, AWB, or shipment id mentioned in the message.",
    )
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class AccountsAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class AccountsAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    status: str
    reply: str
    # Real fields only, straight from get_customer_account_summary /
    # get_invoice_status — never computed by this layer.
    total_billed: Optional[float] = None
    total_outstanding: Optional[float] = None
    invoice_status: Optional[str] = None
    # Always False — there is no general ledger or double-entry accounting
    # model in this codebase. Present explicitly (rather than omitted) so a
    # client can never mistake its absence for "true".
    is_general_ledger: bool = False
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Vendor / Carrier Performance Agent
# (app/ai/agents/vendor_conversation_agent.py, app/api/ai_vendor.py)
#
# Staff-only, read-only. The model only ever classifies intent and extracts
# a carrier reference — it never computes an on-time rate, a grade, or a
# discrepancy amount itself. Every real number comes from
# `app.services.carrier_performance_service.compute_carrier_performance`,
# which persists a `CarrierPerformanceSnapshot` built entirely from real
# `Shipment`/`ProofOfDelivery`/`VendorBill` records and the existing,
# untouched `VendorAgent.audit_vendor_performance` scorecard logic. This
# agent has no tool that could change carrier allocation or settle a
# disputed bill — recommendations stay advisory only.
# ---------------------------------------------------------------------------
class VendorExtraction(BaseModel):
    """Same contract as AccountsExtraction: the model only classifies intent
    and extracts a carrier reference — it never states a performance figure
    itself.
    """
    intent: str = Field(description="One of: performance_scorecard, unclear")
    vendor_reference: Optional[str] = Field(
        default=None, description="A carrier code or name mentioned in the message, e.g. 'DHL'.",
    )
    period_days: Optional[int] = Field(
        default=None, description="Reporting window size in days, if the staff member specified one.",
    )
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class VendorAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class VendorAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    status: str
    reply: str
    # Real fields only, straight from the persisted snapshot — never
    # computed by this layer. Nullable fields mean "insufficient evidence
    # in this window," never a guessed rate.
    vendor_code: Optional[str] = None
    sla_on_time_rate: Optional[float] = None
    sample_count: Optional[int] = None
    scorecard_grade: Optional[str] = None


# ---------------------------------------------------------------------------
# QA / Operational Exception Agent
# (app/ai/agents/qa_exception_conversation_agent.py, app/api/ai_exception.py)
#
# Staff-only (operations/finance/hub_manager/admin/superadmin). The model
# only ever classifies intent and extracts a reference/target staff
# member/reason/resolution note — it never decides an exception's severity,
# never states that an assignment/escalation/resolution happened, and never
# itself authorizes a mutation. Every real check (current status, assignee
# eligibility, approval-role gating for high/critical resolutions) lives in
# `app.services.exception_service`, called only after an explicit staff
# confirmation for the three mutating intents (assign/escalate/resolve).
# `triage_summary` is read-only AI-assisted prioritization — it recommends,
# it never mutates.
# ---------------------------------------------------------------------------
class QAExceptionExtraction(BaseModel):
    """Same contract as PickupExtraction: the model only classifies intent
    and extracts fields — it never decides eligibility and never itself
    authorizes a mutation.
    """
    intent: str = Field(
        description=(
            "One of: list_exceptions, exception_detail, triage_summary, assign_exception, "
            "escalate_exception, resolve_exception, unclear"
        )
    )
    reference: Optional[str] = Field(
        default=None,
        description="An exception id, or a shipment booking number/AWB/id mentioned in the message.",
    )
    severity_filter: Optional[str] = Field(
        default=None, description="low | medium | high | critical — to filter a list request.",
    )
    target_staff_reference: Optional[str] = Field(
        default=None, description="A staff member's id, email, or full name to assign or escalate to.",
    )
    reason: Optional[str] = Field(
        default=None, description="The staff member's own stated reason for an escalation.",
    )
    resolution_note: Optional[str] = Field(
        default=None, description="The staff member's own stated description of how the exception was resolved.",
    )
    confirmation_intent: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class QAExceptionAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class QAExceptionAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "needs_confirmation" | "action_taken" |
    # "cancelled" | "invalid_input" | "unavailable"
    status: str
    reply: str
    exception_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Marketing Agent
# (app/ai/agents/marketing_conversation_agent.py, app/api/ai_marketing.py)
#
# Staff-only. The model only ever classifies intent and extracts fields —
# it never decides audience eligibility, never states that a campaign was
# sent, and has no tool that can approve or send one (see
# app.ai.tools.marketing_tools's module docstring). "draft_campaign" is the
# only mutating intent, confirm-gated like every other agent's mutations,
# and it only ever creates an inert "draft" row — real approval/sending
# stays a REST-only, staff-review action in app/api/marketing.py.
# ---------------------------------------------------------------------------
class MarketingExtraction(BaseModel):
    intent: str = Field(description="One of: score_lead, list_campaigns, preview_audience, draft_campaign, unclear")
    lead_reference: Optional[str] = Field(default=None, description="A CRM lead id, phone, or email.")
    campaign_reference: Optional[str] = Field(default=None, description="A campaign id or exact name.")
    campaign_name: Optional[str] = Field(default=None, description="A new campaign's name.")
    channel: Optional[str] = Field(default=None, description="email | whatsapp")
    audience_type: Optional[str] = Field(default=None, description="customers | leads")
    body_template: Optional[str] = Field(default=None, description="The staff member's own draft campaign copy.")
    subject: Optional[str] = Field(default=None, description="Email subject line.")
    discount_code: Optional[str] = None
    confirmation_intent: Optional[str] = None
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class MarketingAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class MarketingAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "needs_confirmation" | "action_taken" |
    # "cancelled" | "invalid_input" | "unavailable"
    status: str
    reply: str
    campaign_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Customer Retention Agent
# (app/ai/agents/retention_conversation_agent.py, app/api/ai_retention.py)
#
# Staff-only, entirely READ-ONLY — no tool it can call creates a campaign,
# changes a setting, or notifies anyone. "score_customer" is the one place
# the existing, untouched `RetentionAgent.evaluate_customer_retention`
# classifier is reachable, built from a real customer's persisted shipment
# history via app.services.retention_service. Any actual follow-up always
# happens separately, by a human, through the Retention admin workspace's
# handoff action — never through this agent.
# ---------------------------------------------------------------------------
class RetentionExtraction(BaseModel):
    intent: str = Field(description="One of: score_customer, list_assessments, unclear")
    customer_reference: Optional[str] = Field(default=None, description="A customer id, phone, or email.")
    risk_level: Optional[str] = Field(default=None, description="low | medium | high | critical")
    follow_up_question: Optional[str] = Field(
        default=None,
        description="The single most useful next question if something essential is still missing.",
    )


class RetentionAgentRequestIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class RetentionAgentResponse(BaseModel):
    session_id: str
    # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    status: str
    reply: str
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Concierge (app/ai/orchestrator/, app/services/ai_concierge_service.py,
# app/api/ai_concierge.py)
#
# The single customer-facing entry point the unified-portal widget now talks
# to instead of picking one of seven separate tabs/agents itself. This is
# deliberately NOT a new agent with its own tools or business logic — it
# classifies which existing, untouched specialist agent (website_assistant,
# lead_agent, quotation_agent, pricing_agent, customer_support_agent,
# payment_agent, booking_agent) should handle each turn, then calls that
# agent's own existing handle_*_request service function exactly as its own
# dedicated route would. See app/ai/orchestrator/router.py's module
# docstring for the classification rules and the "sticky routing" behavior
# that keeps a mid-flow confirmation (or human takeover) from being
# reclassified away from the agent that asked for it.
# ---------------------------------------------------------------------------
class ConciergeIntentExtraction(BaseModel):
    intent: str = Field(
        description="One of: general, lead, quotation, pricing, support, payment, booking"
    )


class ConciergeMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None

    @field_validator("message")
    @classmethod
    def _reject_blank_message(cls, value: str) -> str:
        if not value or not value.strip():
            raise ValueError("Message cannot be empty or whitespace-only.")
        return value.strip()


class ConciergeMessageResponse(BaseModel):
    session_id: str
    # Which specialist actually handled this turn — drives which optional
    # fields below are populated and how the widget renders the reply (e.g.
    # pricing option cards, a booking/payment confirm banner).
    intent: str  # "general" | "lead" | "quotation" | "pricing" | "support" | "payment" | "booking"
    # Passthrough of that specialist's own `status` value verbatim — never
    # reinterpreted or recomputed here. See each agent's own response schema
    # above for the exact set of values per intent.
    status: str
    reply: str
    # Pricing Agent only — customer-safe option cards, straight from
    # PricingAgentResponse.options.
    options: List[Dict[str, Any]] = Field(default_factory=list)
    # Booking Agent only — the priced preview shown before a
    # "needs_confirmation" booking is acted on.
    summary: Optional[str] = None
    approval_token: Optional[str] = None
    booking_number: Optional[str] = None
    awb_number: Optional[str] = None
    courier_name: Optional[str] = None
    total_price: Optional[float] = None
    currency: Optional[str] = None
    estimated_days: Optional[str] = None
    shipment_id: Optional[int] = None
    # Payment Agent only.
    payment_status: Optional[str] = None
    order_id: Optional[str] = None
    # Support Agent only.
    ticket_number: Optional[str] = None
    # Quotation Agent only.
    quote_number: Optional[str] = None
    final_total: Optional[float] = None
    missing_fields: List[str] = Field(default_factory=list)


class ConciergeStaffMessageOut(BaseModel):
    id: int
    content: str
    created_at: Optional[str] = None


class ConciergeStatusResponse(BaseModel):
    status: str  # "ai" | "pending_human" | "human_assigned" | "not_found"
    staff_messages: List[ConciergeStaffMessageOut] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Ops Concierge (app/ai/orchestrator/ops_orchestrator.py,
# app/services/ai_ops_concierge_service.py, app/api/ai_ops_concierge.py)
#
# The admin console's single staff-facing entry point for the eight simple,
# standalone staff tools (Pricing, Pickup, Payment, Accounts, Vendor
# Performance, QA & Exception, Marketing, Retention) — same "classify, then
# dispatch to the existing, untouched agent" shape as the customer-facing
# Concierge above, but for a different audience with a materially different
# auth model: each of these eight is hard-gated to its OWN staff role tuple
# (e.g. a hub_manager can use Pickup but not Marketing), not a simple
# signed-in/anonymous split. See ops_orchestrator.py's own docstring for the
# per-intent role check this does before ever dispatching.
#
# Deliberately does NOT include Customer Assistant, Lead Qualification,
# Sales & Quotation, Customer Support, Operations & Shipment, or Booking —
# those keep their own dedicated console views (conversation list, linked
# CRM lead/quote/ticket detail) that these eight simple tools never had.
# ---------------------------------------------------------------------------
class OpsConciergeIntentExtraction(BaseModel):
    intent: str = Field(
        description=(
            "One of: pricing, pickup, payment, accounts, vendor, qa_exception, marketing, retention, "
            "hub, cash, kyc_review, crm, coupon, cms, ops_logistics, general"
        )
    )


class OpsConciergeMessageIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: Optional[str] = None


class OpsConciergeMessageResponse(BaseModel):
    session_id: str
    intent: str  # "pricing" | "pickup" | "payment" | "accounts" | "vendor" | "qa_exception" | "marketing" | "retention"
    # Passthrough of that specialist's own `status` value verbatim, OR
    # "forbidden" — a value none of the eight agents themselves return —
    # when the classified intent needs a role this staff member doesn't
    # have; see ops_orchestrator.py's ROLE_REQUIREMENTS.
    status: str
    reply: str
    # Pricing Agent only.
    options: List[Dict[str, Any]] = Field(default_factory=list)
    staff_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    requires_ceo_approval: bool = False
    destination_country: Optional[str] = None
    chargeable_weight: Optional[float] = None
    # Pickup / QA Exception / Payment.
    shipment_id: Optional[int] = None
    # Payment Agent only.
    booking_number: Optional[str] = None
    payment_status: Optional[str] = None
    total_price: Optional[float] = None
    order_id: Optional[str] = None
    # Accounts Agent only.
    total_billed: Optional[float] = None
    total_outstanding: Optional[float] = None
    invoice_status: Optional[str] = None
    is_general_ledger: bool = False
    # Vendor Performance Agent only.
    vendor_code: Optional[str] = None
    sla_on_time_rate: Optional[float] = None
    sample_count: Optional[int] = None
    scorecard_grade: Optional[str] = None
    # QA Exception Agent only.
    exception_id: Optional[int] = None
    # Marketing Agent only.
    campaign_id: Optional[int] = None
    # CRM Pipeline Agent only.
    lead_id: Optional[int] = None
    # Coupon Agent only.
    coupon_id: Optional[int] = None
    # CMS/Blog Agent only.
    post_id: Optional[int] = None
    section_id: Optional[int] = None
    # Operations & Logistics Agent passthrough.
    ops_logistics_intent: Optional[str] = None
    pending_confirmation: bool = False
    confirmation_token: Optional[str] = None
    confirmation_expires_at: Optional[str] = None
    preview: Optional[Dict[str, Any]] = None
    action_result: Optional[Dict[str, Any]] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Hub Agent (app/services/ai_hub_service.py)
#
# Zero-slot: "show me my hub" / "how's my hub doing" all resolve to the same
# one real action (get_hub_summary), scoped by the caller's own role/hub_id
# — there is nothing for the model to extract, so this agent has no
# Extraction schema and never calls the LLM at all.
# ---------------------------------------------------------------------------
class HubAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "unavailable"
    reply: str


# ---------------------------------------------------------------------------
# Cash Reconciliation Agent (app/services/ai_cash_service.py)
# Zero-slot, same reasoning as Hub Agent above.
# ---------------------------------------------------------------------------
class CashAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "unavailable"
    reply: str


# ---------------------------------------------------------------------------
# KYC Review Agent (app/services/ai_kyc_review_service.py)
# Zero-slot, same reasoning as Hub Agent above. Distinct from the
# customer-facing `kyc_status` intent on customer_support_agent.py — this is
# the STAFF reviewer's own pending-queue view, backed by
# kyc_tools.py::list_pending_kyc_reviews.
# ---------------------------------------------------------------------------
class KycReviewAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "unavailable"
    reply: str


# ---------------------------------------------------------------------------
# CRM Pipeline Agent (app/ai/agents/crm_conversation_agent.py)
#
# Staff-only pipeline management — distinct from LeadExtraction/lead_agent
# (customer-facing, creates NEW leads). "list_due_followups" needs no slots;
# "move_pipeline_stage" needs a lead reference and a target stage, so this
# agent does extract, same shape as every slot-filling agent above.
# ---------------------------------------------------------------------------
class CrmExtraction(BaseModel):
    intent: str = Field(description="One of: create_lead, list_followups, move_stage, unclear")
    lead_reference: Optional[str] = Field(
        default=None, description="A CRM lead id or name mentioned in the message.",
    )
    new_stage: Optional[str] = Field(
        default=None,
        description="One of: New, Contacted, Qualified, Requirement Identified, Quotation Sent, Negotiation, Won, Lost.",
    )
    full_name: Optional[str] = Field(default=None, description="New lead contact full name.")
    phone: Optional[str] = Field(default=None, description="New lead phone number.")
    email: Optional[str] = Field(default=None, description="New lead email.")
    company_name: Optional[str] = Field(default=None, description="New lead company name.")
    preferred_destination_countries: Optional[str] = Field(default=None, description="Preferred destination country.")
    notes: Optional[str] = Field(default=None, description="Lead enquiry notes.")
    confirmation_intent: Optional[str] = Field(default=None, description="'confirm', 'cancel', or null")
    follow_up_question: Optional[str] = Field(default=None)


class CrmAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    reply: str
    lead_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Coupon Agent (app/ai/agents/coupon_conversation_agent.py)
# "list_coupons" needs no slots; "create_coupon" needs a code and discount —
# see app/ai/tools/coupon_tools.py::create_coupon for the approval-gate rule
# above a discount threshold, re-applied honestly here (never bypassed by
# the model claiming approval).
# ---------------------------------------------------------------------------
class CouponExtraction(BaseModel):
    intent: str = Field(description="One of: list_coupons, create_coupon, unclear")
    code: Optional[str] = None
    discount_type: Optional[str] = Field(default=None, description="'percentage' or 'fixed'.")
    discount_value: Optional[float] = None
    min_order_amount: Optional[float] = None
    max_uses: Optional[int] = None
    valid_days: Optional[int] = None
    approval_code: Optional[str] = None
    confirmation_intent: Optional[str] = Field(default=None, description="'confirm', 'cancel', or null")
    follow_up_question: Optional[str] = Field(default=None)


class CouponAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    reply: str
    coupon_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# CMS/Blog Drafting Agent (app/ai/agents/cms_conversation_agent.py)
# Always drafts (is_published/is_active=False) — see app/ai/tools/cms_tools.py
# module docstring. The model only ever supplies the content to draft, never
# a publish/activate decision.
# ---------------------------------------------------------------------------
class CmsExtraction(BaseModel):
    intent: str = Field(description="One of: draft_blog_post, draft_cms_section, unclear")
    title: Optional[str] = Field(default=None, description="Blog post title.")
    content_text: Optional[str] = Field(default=None, description="Blog post body, or a one-line summary of the CMS section's content.")
    category: Optional[str] = None
    page_slug: Optional[str] = Field(default=None, description="CMS page slug, e.g. 'home', 'about'.")
    section_type: Optional[str] = Field(default=None, description="One of: hero, features, testimonials, cta.")
    confirmation_intent: Optional[str] = Field(default=None, description="'confirm', 'cancel', or null")
    follow_up_question: Optional[str] = Field(default=None)


class CmsAgentResponse(BaseModel):
    session_id: str
    status: str  # "ok" | "needs_more_info" | "invalid_input" | "unavailable"
    reply: str
    post_id: Optional[int] = None
    section_id: Optional[int] = None
    missing_fields: List[str] = Field(default_factory=list)
