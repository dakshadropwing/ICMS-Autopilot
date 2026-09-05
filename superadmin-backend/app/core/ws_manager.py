"""In-process WebSocket connection manager for platform live-support chat.

Single-process, in-memory room registry (see the monolith's twin for the same
pattern). Transport only — callers persist to the DB first, then broadcast.
"""
from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any, Dict, Set

from fastapi import WebSocket

logger = logging.getLogger("superadmin.ws")


class ConnectionManager:
    def __init__(self) -> None:
        self._rooms: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, room: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._rooms[room].add(websocket)
        logger.info("ws connect room=%s size=%d", room, len(self._rooms[room]))

    async def disconnect(self, room: str, websocket: WebSocket) -> None:
        async with self._lock:
            conns = self._rooms.get(room)
            if conns and websocket in conns:
                conns.discard(websocket)
                if not conns:
                    self._rooms.pop(room, None)
        logger.info("ws disconnect room=%s", room)

    async def broadcast(self, room: str, payload: Dict[str, Any]) -> None:
        async with self._lock:
            conns = list(self._rooms.get(room, set()))
        dead = []
        for ws in conns:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                room_conns = self._rooms.get(room)
                if room_conns:
                    for ws in dead:
                        room_conns.discard(ws)

    def room_size(self, room: str) -> int:
        return len(self._rooms.get(room, set()))


support_manager = ConnectionManager()
