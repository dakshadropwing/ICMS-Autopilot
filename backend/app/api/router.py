from fastapi import APIRouter
from app.api import (
    admin,
    auth,
    pricing,
    pricing_console,
    shipments,
    tracking,
    users,
    operations,
    package_categories,
)
from app.api import (
    payments,
    documents,
    support,
    kyc,
    business_kyc,
    coupons,
    notifications,
    search,
    settings as settings_api,
)
from app.api import fulfilment
from app.api import field
from app.api import hubs
from app.api import crm
from app.api import carriers
from app.api import wallet
from app.api import incentives
from app.api import tenant
from app.api import cms
from app.api import blog
from app.api import media
from app.api import rbac
from app.api import live_support
from app.api import delivery_partners
from app.api import finance
from app.api import riders
from app.api import devices
from app.api import legal
from app.api import version
from app.api import auth_google
from app.api import client_errors
from app.api import vendor_bills
from app.api import manifest
from app.api import address_validation
from app.api import admin_invoices
from app.api import claims
from app.api import developer
from app.api import exceptions
from app.api import marketing
from app.api import retention
from app.api import ai_assistant
from app.api import ai_control
from app.api import ai_leads
from app.api import ai_quotations
from app.api import ai_support
from app.api import ai_operations
from app.api import ai_ops_logistics, ai_hub, ai_sales_crm
from app.api import ai_pricing
from app.api import ai_booking
from app.api import ai_pickup
from app.api import ai_payment
from app.api import ai_accounts
from app.api import ai_vendor
from app.api import ai_exception
from app.api import ai_marketing
from app.api import ai_retention
from app.api import ai_conversations_admin
from app.api import ai_concierge
from app.api import ai_ops_concierge
from app.api import ai_profit_decision
from app.api import customer_booking_ai
from app.api import ai as ai_admin
from app.api import admin_ai
from app.api import ai_tools
from app.api import automations
from app.api import quotations
from app.api import webhooks

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(tenant.router)
api_router.include_router(tenant.public_router)
api_router.include_router(cms.router)
api_router.include_router(blog.router)
api_router.include_router(media.router)
api_router.include_router(pricing.router)
api_router.include_router(pricing_console.router)
api_router.include_router(shipments.router)
api_router.include_router(tracking.router)
api_router.include_router(users.router)
api_router.include_router(admin.router)
api_router.include_router(operations.router)
api_router.include_router(package_categories.router)
api_router.include_router(payments.router)
api_router.include_router(
    documents.router
)  # /api/shipments/{id}/awb, /invoice, & /documents
api_router.include_router(support.router)
api_router.include_router(kyc.router)
api_router.include_router(business_kyc.router)
api_router.include_router(coupons.router)
api_router.include_router(notifications.router)
# Release gate, POD, NDR and cash-on-pickup.
api_router.include_router(fulfilment.router)
api_router.include_router(fulfilment.cash_router)
# Field executive run sheet (delivery executive portal).
api_router.include_router(field.router)
# Hub management — hub CRUD (admin) + scoped staff roster (hub_manager)
api_router.include_router(hubs.router)
# CRM (multi-tenant relationship management)
# NOTE: tenant/plan/billing CRUD and the super-admin console's API moved out
# to the separate superadmin-backend service + database — see
# app/api/internal.py for the narrow seam this app still exposes to it, and
# superadmin-backend/README.md for the split.
api_router.include_router(crm.router)
# Universal Carrier Layer
api_router.include_router(carriers.router)
# Customer Wallet & Staff Incentives
api_router.include_router(wallet.router)
api_router.include_router(incentives.router)
# Global search
api_router.include_router(search.router)
# RBAC — roles & permissions management
api_router.include_router(rbac.router)
# Live support — real-time customer/agent chat (REST + WebSocket)
api_router.include_router(live_support.router)
api_router.include_router(delivery_partners.router)
api_router.include_router(finance.router)
api_router.include_router(riders.router)
api_router.include_router(devices.router)
api_router.include_router(legal.router)
api_router.include_router(version.router)
# Google OAuth2 — customer portal social login
api_router.include_router(auth_google.router)

# Browser error intake (sanitized, rate-limited) - see app/api/client_errors.py
api_router.include_router(client_errors.router)
# Vendor Bill Management — Third-party dealer billings & payment tracking
api_router.include_router(vendor_bills.router)
# Dispatch Manifest — Carrier handover document & PDF generation
api_router.include_router(manifest.router)
# Address Validation — Google Address Validation with a free Nominatim backup
api_router.include_router(address_validation.router)
# Admin Invoices — Review, In-Place Edit, Confirm, and Gated PDF Downloads
api_router.include_router(admin_invoices.router, prefix="/admin")
# Claims & Transit Damage Disputes Module
api_router.include_router(claims.router)
api_router.include_router(claims.admin_claims_router)
# Developer Ecosystem — Scoped API Keys & Outbound Webhooks
api_router.include_router(developer.router)
api_router.include_router(settings_api.router)
# System Announcements & Emergency Broadcasts
from app.api import announcements

api_router.include_router(announcements.router)
# SaaS Recurring Billing & Invoices
from app.api import billing

api_router.include_router(billing.router)

# AI & Operations Extensions (Exceptions, Marketing, Retention, Concierges, Agents & Tools)
api_router.include_router(exceptions.router)
api_router.include_router(marketing.router)
api_router.include_router(retention.router)
api_router.include_router(ai_assistant.router)
api_router.include_router(ai_leads.router)
api_router.include_router(ai_quotations.router)
api_router.include_router(ai_support.router)
api_router.include_router(ai_operations.router)
api_router.include_router(ai_ops_logistics.router)
api_router.include_router(ai_hub.router)
api_router.include_router(ai_sales_crm.router)
api_router.include_router(ai_pricing.router)
api_router.include_router(ai_booking.router)
api_router.include_router(ai_pickup.router)
api_router.include_router(ai_payment.router)
api_router.include_router(ai_accounts.router)
api_router.include_router(ai_vendor.router)
api_router.include_router(ai_exception.router)
api_router.include_router(ai_marketing.router)
api_router.include_router(ai_retention.router)
api_router.include_router(ai_conversations_admin.router)
api_router.include_router(ai_concierge.router)
api_router.include_router(ai_ops_concierge.router)
api_router.include_router(ai_profit_decision.router)
api_router.include_router(customer_booking_ai.router)
api_router.include_router(ai_admin.router)
api_router.include_router(admin_ai.router)
api_router.include_router(ai_tools.router)
api_router.include_router(ai_control.router)
api_router.include_router(automations.router)
api_router.include_router(quotations.router)
api_router.include_router(webhooks.router)
