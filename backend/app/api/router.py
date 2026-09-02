from fastapi import APIRouter
from app.api import admin, auth, pricing, shipments, tracking, users, operations
from app.api import payments, documents, support, kyc, coupons, notifications, search
from app.api import fulfilment
from app.api import field
from app.api import crm
from app.api import superadmin
from app.api import carriers
from app.api import wallet
from app.api import incentives
from app.api import tenant
from app.api import cms
from app.api import media

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(tenant.router)
api_router.include_router(cms.router)
api_router.include_router(media.router)
api_router.include_router(pricing.router)
api_router.include_router(shipments.router)
api_router.include_router(tracking.router)
api_router.include_router(users.router)
api_router.include_router(admin.router)
api_router.include_router(operations.router)
api_router.include_router(payments.router)
api_router.include_router(documents.router)   # /api/shipments/{id}/awb, /invoice, & /documents
api_router.include_router(support.router)
api_router.include_router(kyc.router)
api_router.include_router(coupons.router)
api_router.include_router(notifications.router)
# Release gate, POD, NDR and cash-on-pickup.
api_router.include_router(fulfilment.router)
api_router.include_router(fulfilment.cash_router)
# Field executive run sheet (delivery executive portal).
api_router.include_router(field.router)
# CRM & Multi-Tenant Superadmin platform modules
api_router.include_router(crm.router)
api_router.include_router(superadmin.router)
# Universal Carrier Layer
api_router.include_router(carriers.router)
# Customer Wallet & Staff Incentives
api_router.include_router(wallet.router)
api_router.include_router(incentives.router)
# Global search
api_router.include_router(search.router)
