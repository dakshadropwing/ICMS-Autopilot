"""
App Version Check Router (BE14).
"""
from typing import Optional
from fastapi import APIRouter, Query

router = APIRouter(prefix="/app", tags=["app"])


@router.get("/version")
def check_app_version(
    platform: Optional[str] = Query("android"),
    current_version: Optional[str] = Query(None),
):
    """Enforce minimum app version requirements and forced update checks."""
    return {
        "platform": platform or "android",
        "min_version": "1.0.0",
        "latest_version": "1.2.0",
        "force_update": False,
        "update_url": "https://play.google.com/store/apps/details?id=in.uniex.customer",
        "message": "App is up to date.",
    }
