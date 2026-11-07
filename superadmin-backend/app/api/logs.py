"""Live container log monitoring for the super-admin panel.

REST endpoint lists which of this stack's containers are loggable right now;
the WebSocket tails+follows one container's stdout/stderr. Both go through
`app/services/log_service.py`, which never touches the raw docker.sock --
only a restricted `docker-socket-proxy` sidecar (see docker-compose.yml).

Auth mirrors app/api/live_support.py's websocket pattern: the JWT arrives as
a `?token=` query param (browsers can't set arbitrary headers on a WS
handshake) and is verified by signature only, same as every other route in
this service. Superadmin role required -- this is platform-operator
tooling, not something a tenant admin should ever reach.
"""
import asyncio
import queue
import threading
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status

from app.core.deps import get_current_superadmin_claims
from app.core import auth_cookies
from app.core.security import decode_access_token
from app.services import log_service

router = APIRouter(prefix="/superadmin/logs", tags=["Platform Log Monitoring"])


@router.get("/containers")
def list_containers(claims: dict = Depends(get_current_superadmin_claims)):
    try:
        return log_service.list_loggable_containers()
    except log_service.LogStreamingUnavailable:
        raise HTTPException(
            status_code=503,
            detail="Live log streaming isn't configured on this deployment (DOCKER_LOG_PROXY_URL unset).",
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not reach the log proxy: {e}")


@router.websocket("/stream/{container_name}")
async def stream_logs(
    websocket: WebSocket,
    container_name: str,
    token: Optional[str] = Query(default=None),
    tail: int = Query(default=200, ge=0, le=2000),
):
    token = auth_cookies.websocket_token(websocket, token)
    if not token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    claims = decode_access_token(token)
    if claims is None or claims.get("role") != "superadmin":
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    if claims.get("mfa_pending"):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    from app.core.revocation import is_revoked
    if is_revoked(claims.get("jti")):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    if container_name not in log_service.ALLOWED_CONTAINERS:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()

    stop_event = threading.Event()
    out_queue: "queue.Queue" = queue.Queue()
    loop = asyncio.get_event_loop()

    try:
        log_service.run_log_stream_in_thread(container_name, tail, out_queue, stop_event)
    except log_service.LogStreamingUnavailable:
        await websocket.send_json({"type": "error", "message": "Live log streaming isn't configured on this deployment."})
        await websocket.close()
        return
    except ValueError as e:
        await websocket.send_json({"type": "error", "message": str(e)})
        await websocket.close()
        return

    try:
        while True:
            line = await loop.run_in_executor(None, out_queue.get)
            if line is None:
                await websocket.send_json({"type": "closed"})
                break
            await websocket.send_json({"type": "line", "text": line})
    except WebSocketDisconnect:
        pass
    finally:
        stop_event.set()
