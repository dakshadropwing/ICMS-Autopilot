from fastapi import APIRouter
from app.api import superadmin, rbac, live_support, tenant, logs, public, usage, announcements

api_router = APIRouter()
api_router.include_router(superadmin.router)
api_router.include_router(rbac.router)
api_router.include_router(live_support.router)
api_router.include_router(tenant.router)
api_router.include_router(logs.router)
api_router.include_router(public.router)
api_router.include_router(usage.router)
api_router.include_router(announcements.router)

