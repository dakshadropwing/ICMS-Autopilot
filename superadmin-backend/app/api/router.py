from fastapi import APIRouter
from app.api import superadmin, rbac, live_support

api_router = APIRouter()
api_router.include_router(superadmin.router)
api_router.include_router(rbac.router)
api_router.include_router(live_support.router)
