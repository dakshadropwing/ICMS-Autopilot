import re

with open('/home/ashwin/Beyawned/Uniex/superadmin-backend/app/api/superadmin.py', 'r') as f:
    content = f.read()

# Fix the first conflict (imports)
conflict1 = r"<<<<<<< HEAD:superadmin-backend/app/api/superadmin.py.*?=======\n(.*?)>>>>>>> f27787e398631124435488d41acd20f9eda064cc:backend/app/api/superadmin.py"
replacement1 = """\"\"\"Superadmin routes -- moved from the monolith (backend/app/api/superadmin.py).

Same paths, same request/response shapes as the monolith's version, so the
existing apps/super-admin frontend's API client
(packages/api-client/src/superadmin.ts) keeps working unchanged against the
new base URL.

The only structural difference: every route depends on
`get_current_superadmin_claims` (JWT signature + role check, no DB query)
instead of the monolith's `get_current_user` + `require_superadmin`
(DB-loaded User row).
\"\"\"
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, get_current_superadmin_claims
from app.middleware import limiter
from app.core.security import decode_access_token"""

content = re.sub(conflict1, replacement1, content, flags=re.DOTALL)

# Fix the second conflict (system health + maintenance)
# Since there is a second conflict marker block, I will replace the block and the rest manually by regex.
# Actually, the second conflict only wraps the parameters for `get_system_health`:
# <<<<<<< HEAD:superadmin-backend/app/api/superadmin.py
#     claims: dict = Depends(get_current_superadmin_claims),
# =======
#     request: Request,
# >>>>>>> f27787e398631124435488d41acd20f9eda064cc:backend/app/api/superadmin.py

conflict2 = r"<<<<<<< HEAD:superadmin-backend/app/api/superadmin.py\n    claims: dict = Depends\(get_current_superadmin_claims\),\n=======\n    request: Request,\n>>>>>>> f27787e398631124435488d41acd20f9eda064cc:backend/app/api/superadmin.py"
replacement2 = "    request: Request,"

content = re.sub(conflict2, replacement2, content)

# Fix the get_current_user in get_system_health
old_health = """    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        user = get_current_user(db=db, token=token)
        if user.role == "superadmin":
            return superadmin_service.get_system_health(db=db)
        raise HTTPException(status_code=403, detail="Superadmin access required")"""

new_health = """    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        payload = decode_access_token(token)
        if payload and payload.get("role") == "superadmin":
            return superadmin_service.get_system_health(db=db)
        raise HTTPException(status_code=403, detail="Superadmin access required")"""

content = content.replace(old_health, new_health)


# Fix the maintenance mode dependencies
maintenance_code = """# --- Operational Maintenance Mode ---
@router.get("/maintenance")
def get_maintenance_mode(
    superadmin: User = Depends(require_superadmin),
):
    return get_maintenance_state()


@router.post("/maintenance/toggle")
def toggle_maintenance_mode(
    payload: Dict[str, Any],
    superadmin: User = Depends(require_superadmin),
):
    enabled = payload.get("enabled", False)
    message = payload.get("message")
    return set_maintenance_state(enabled=enabled, message=message, updated_by=superadmin.email)"""

new_maintenance_code = """# --- Operational Maintenance Mode ---
@router.get("/maintenance")
def get_maintenance_mode(
    claims: dict = Depends(get_current_superadmin_claims),
):
    # TODO: This needs to fetch from the monolith via monolith_client
    return {"enabled": False, "message": ""}


@router.post("/maintenance/toggle")
def toggle_maintenance_mode(
    payload: Dict[str, Any],
    claims: dict = Depends(get_current_superadmin_claims),
):
    # TODO: This needs to send to the monolith via monolith_client
    enabled = payload.get("enabled", False)
    message = payload.get("message")
    return {"enabled": enabled, "message": message, "updated_by": claims.get("email")}"""

content = content.replace(maintenance_code, new_maintenance_code)

with open('/home/ashwin/Beyawned/Uniex/superadmin-backend/app/api/superadmin.py', 'w') as f:
    f.write(content)
