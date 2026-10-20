"""In-process store for maintenance schedule and IP bypass list.

These are operational controls that don't require persistence across restarts
(the super admin can re-configure after a deploy). A DB-backed alternative
would replace this module when multi-replica deployments are needed.
"""

import threading
from typing import Dict, List, Optional

_lock = threading.Lock()

_scheduled: Dict[str, Optional[str]] = {
    "start": None,   # ISO-8601 datetime string
    "end": None,     # ISO-8601 datetime string
    "note": "",
}

_ip_bypass: List[str] = []


def get_scheduled() -> Dict:
    with _lock:
        return dict(_scheduled)


def set_scheduled(
    start: Optional[str] = None,
    end: Optional[str] = None,
    note: Optional[str] = None,
) -> Dict:
    with _lock:
        if start is not None:
            _scheduled["start"] = start or None
        if end is not None:
            _scheduled["end"] = end or None
        if note is not None:
            _scheduled["note"] = note
    return get_scheduled()


def get_ip_bypass() -> List[str]:
    with _lock:
        return list(_ip_bypass)


def set_ip_bypass(ips: List[str]) -> List[str]:
    normalized = [ip.strip() for ip in ips if ip.strip()]
    with _lock:
        _ip_bypass.clear()
        _ip_bypass.extend(normalized)
    return get_ip_bypass()
