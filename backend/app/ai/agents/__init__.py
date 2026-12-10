"""
UniEx AI Domain and Conversational Agents Suite.
"""

from app.ai.agents.website_assistant import website_assistant_agent, WebsiteAssistantAgent
from app.ai.agents.lead_agent import lead_qualification_agent, LeadQualificationAgent
from app.ai.agents.quotation_agent import sales_quotation_agent, SalesQuotationAgent
from app.ai.agents.customer_support_agent import customer_support_agent, CustomerSupportAgent
from app.ai.agents.operations_agent import operations_agent, OperationsAgent
from app.ai.agents.pickup_agent import PickupAgent, PickupAgentInput, PickupAgentOutput
from app.ai.agents.accounts_agent import AccountsAgent, AccountsAnalysisInput, AccountsAnalysisOutput
from app.ai.agents.vendor_agent import VendorAgent, VendorAuditInput, VendorAuditOutput
from app.ai.agents.qa_exception_agent import QAExceptionAgent, QAIncidentInput, QAIncidentOutput, QAIncident
from app.ai.agents.marketing_agent import MarketingAgent, MarketingLeadInput, MarketingAgentOutput
from app.ai.agents.retention_agent import RetentionAgent, RetentionAnalysisInput, RetentionAnalysisOutput

__all__ = [
    "website_assistant_agent",
    "WebsiteAssistantAgent",
    "lead_qualification_agent",
    "LeadQualificationAgent",
    "sales_quotation_agent",
    "SalesQuotationAgent",
    "customer_support_agent",
    "CustomerSupportAgent",
    "operations_agent",
    "OperationsAgent",
    "PickupAgent",
    "PickupAgentInput",
    "PickupAgentOutput",
    "AccountsAgent",
    "AccountsAnalysisInput",
    "AccountsAnalysisOutput",
    "VendorAgent",
    "VendorAuditInput",
    "VendorAuditOutput",
    "QAExceptionAgent",
    "QAIncidentInput",
    "QAIncidentOutput",
    "QAIncident",
    "MarketingAgent",
    "MarketingLeadInput",
    "MarketingAgentOutput",
    "RetentionAgent",
    "RetentionAnalysisInput",
    "RetentionAnalysisOutput",
]
