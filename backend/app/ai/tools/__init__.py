"""
UniEx AI Tools Suite Exports.
Includes conversational agent tools, domain tools, carrier calculation, and communication interfaces.
"""

from app.ai.tools.registry import tool_registry, ToolDefinition
from app.ai.tools.pricing_tools import calculate_shipping_rates, calculate_shipping_quote, calculate_instant_rate
from app.ai.tools.serviceability_tools import check_pincode_serviceability
from app.ai.tools.transit_tools import estimate_transit_time
from app.ai.tools.customs_tools import check_item_customs_compliance
from app.ai.tools.volumetric_tools import calculate_volumetric_weight
from app.ai.tools.branch_tools import find_nearest_branch
from app.ai.tools.tracking_tools import (
    track_shipment,
    get_tracking_timeline,
    add_tracking_milestone,
    get_shipment_tracking_timeline,
    record_tracking_milestone,
)
from app.ai.tools.pickup_tools import (
    manage_pickup,
    manage_scheduled_pickup,
    get_pickup_details,
    get_available_pickup_slots,
    reschedule_pickup,
    get_pickup_failure_history,
    assign_pickup_executive,
    VALID_PICKUP_SLOTS,
)
from app.ai.tools.payment_tools import (
    get_payment_and_invoice_details,
    calculate_aging_bucket,
    get_payment_ledger_summary,
    audit_payment_reconciliation,
    generate_payment_link,
    create_payment_order,
    get_invoice_status,
    get_customer_account_summary,
)
from app.ai.tools.claim_tools import file_shipment_claim, get_claim_status
from app.ai.tools.kyc_tools import get_kyc_verification_status, get_shipment_hold_reason
from app.ai.tools.communication_tools import (
    send_whatsapp_message,
    send_email_notification,
    trigger_voice_call,
    verify_communication_consent,
    opt_out_customer,
    opt_in_customer,
)
from app.ai.tools.customer_tools import (
    get_customer_profile,
    get_customer_order_history,
    calculate_rfm_metrics,
    check_dnd_status,
    get_customer_addresses,
    customer_profile_tenant_lookup,
)
from app.ai.tools.shipment_tools import (
    get_shipment_details,
    update_shipment_status,
    assign_carrier_awb,
)
from app.ai.tools.document_tools import validate_shipment_document
from app.ai.tools.lead_tools import find_crm_lead_by_contact, create_or_update_crm_lead
from app.ai.tools.quotation_tools import find_crm_quotation_by_number, create_shipment_quotation
from app.ai.tools.support_tools import (
    get_shipment_tracking,
    get_payment_status,
    get_ticket_status,
    file_support_ticket,
    escalate_ticket_for_session,
)
from app.ai.tools.operations_tools import (
    get_shipment_operations_summary,
    classify_ndr_and_recommend_action,
    trigger_pickup_auto_assignment,
    create_operational_flag,
)
from app.ai.tools.ops_logistics_tools import (
    resolve_customer_for_ops_booking,
    quote_and_validate_ops_booking,
    create_ops_booking_with_pickup,
    list_pickup_executives_status,
    toggle_pickup_executive_status,
    get_day_end_report_summary,
    close_day_end_snapshot,
)
from app.ai.tools.booking_tools import create_shipment_booking
from app.ai.tools.vendor_tools import get_carrier_performance_scorecard
from app.ai.tools.exception_tools import (
    list_open_exceptions,
    get_exception_detail,
    run_exception_triage,
    assign_exception,
    escalate_exception,
    resolve_exception,
)
from app.ai.tools.marketing_tools import (
    score_marketing_lead,
    draft_marketing_campaign,
    list_marketing_campaigns,
    preview_marketing_audience,
)
from app.ai.tools.retention_tools import (
    score_customer_retention,
    list_retention_assessments,
)
from app.ai.tools.hub_tools import get_hub_summary
from app.ai.tools.cash_tools import get_cash_reconciliation_discrepancies
from app.ai.tools.crm_tools import list_due_followups, move_pipeline_stage
from app.ai.tools.coupon_tools import list_active_coupons, create_coupon
from app.ai.tools.cms_tools import draft_blog_post, draft_cms_section
from app.ai.tools.vendor_tools import get_vendor_bill_summary
from app.ai.tools.kyc_tools import list_pending_kyc_reviews

__all__ = [
    "tool_registry",
    "ToolDefinition",
    "calculate_shipping_rates",
    "calculate_shipping_quote",
    "calculate_instant_rate",
    "check_pincode_serviceability",
    "estimate_transit_time",
    "check_item_customs_compliance",
    "calculate_volumetric_weight",
    "find_nearest_branch",
    "track_shipment",
    "get_tracking_timeline",
    "add_tracking_milestone",
    "get_shipment_tracking_timeline",
    "record_tracking_milestone",
    "manage_pickup",
    "manage_scheduled_pickup",
    "get_pickup_details",
    "get_available_pickup_slots",
    "reschedule_pickup",
    "get_pickup_failure_history",
    "assign_pickup_executive",
    "VALID_PICKUP_SLOTS",
    "get_payment_and_invoice_details",
    "calculate_aging_bucket",
    "get_payment_ledger_summary",
    "audit_payment_reconciliation",
    "generate_payment_link",
    "create_payment_order",
    "get_invoice_status",
    "get_customer_account_summary",
    "file_shipment_claim",
    "get_claim_status",
    "get_kyc_verification_status",
    "get_shipment_hold_reason",
    "send_whatsapp_message",
    "send_email_notification",
    "trigger_voice_call",
    "verify_communication_consent",
    "opt_out_customer",
    "opt_in_customer",
    "get_customer_profile",
    "get_customer_order_history",
    "calculate_rfm_metrics",
    "check_dnd_status",
    "get_customer_addresses",
    "customer_profile_tenant_lookup",
    "get_shipment_details",
    "update_shipment_status",
    "assign_carrier_awb",
    "validate_shipment_document",
    "find_crm_lead_by_contact",
    "create_or_update_crm_lead",
    "find_crm_quotation_by_number",
    "create_shipment_quotation",
    "get_shipment_tracking",
    "get_payment_status",
    "get_ticket_status",
    "file_support_ticket",
    "escalate_ticket_for_session",
    "get_shipment_operations_summary",
    "classify_ndr_and_recommend_action",
    "trigger_pickup_auto_assignment",
    "create_operational_flag",
    "create_shipment_booking",
    "get_carrier_performance_scorecard",
    "list_open_exceptions",
    "get_exception_detail",
    "run_exception_triage",
    "assign_exception",
    "escalate_exception",
    "resolve_exception",
    "score_marketing_lead",
    "draft_marketing_campaign",
    "list_marketing_campaigns",
    "preview_marketing_audience",
    "score_customer_retention",
    "list_retention_assessments",
    "get_hub_summary",
    "get_cash_reconciliation_discrepancies",
    "list_due_followups",
    "move_pipeline_stage",
    "list_active_coupons",
    "create_coupon",
    "draft_blog_post",
    "draft_cms_section",
    "get_vendor_bill_summary",
    "list_pending_kyc_reviews",
    "resolve_customer_for_ops_booking",
    "quote_and_validate_ops_booking",
    "create_ops_booking_with_pickup",
    "list_pickup_executives_status",
    "toggle_pickup_executive_status",
    "get_day_end_report_summary",
    "close_day_end_snapshot",
]
