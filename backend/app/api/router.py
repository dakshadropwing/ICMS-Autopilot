from fastapi import APIRouter
from app.api import admin, auth, pricing, shipments, tracking, users, operations
from app.api import payments, documents, support, kyc, coupons, notifications

api_router = APIRouter()
api_router.include_router(auth.router)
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
