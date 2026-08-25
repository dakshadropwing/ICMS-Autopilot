from fastapi import APIRouter
from app.api import admin, auth, pricing, shipments, tracking, users, operations

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(pricing.router)
api_router.include_router(shipments.router)
api_router.include_router(tracking.router)
api_router.include_router(users.router)
api_router.include_router(admin.router)
api_router.include_router(operations.router)
