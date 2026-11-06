from fastapi import APIRouter
from app.api import admin, auth, pricing, shipments, tracking, users, operations, package_categories
from app.api import payments, documents, support, kyc, business_kyc, coupons, notifications, search, settings as settings_api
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

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(tenant.router)
api_router.include_router(tenant.public_router)
api_router.include_router(cms.router)
api_router.include_router(blog.router)
api_router.include_router(media.router)
api_router.include_router(pricing.router)
api_router.include_router(shipments.router)
api_router.include_router(tracking.router)
api_router.include_router(users.router)
api_router.include_router(admin.router)
api_router.include_router(operations.router)
api_router.include_router(package_categories.router)
api_router.include_router(payments.router)
api_router.include_router(documents.router)   # /api/shipments/{id}/awb, /invoice, & /documents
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

