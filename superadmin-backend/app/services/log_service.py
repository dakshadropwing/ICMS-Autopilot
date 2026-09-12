"""Live container log access for the super-admin "Monitor Logs" page.

Talks to a `tecnativa/docker-socket-proxy` sidecar over plain HTTP (see
docker-compose.yml's `docker-log-proxy` service) -- this process is NEVER
handed the raw host docker.sock. The proxy is configured to allow only
listing containers and reading their logs; every other Docker API verb
(create, exec, kill, build, network, volume, ...) is denied at the proxy,
so even a full compromise of this service can't escalate to host/container
control through this path.

On top of that proxy-level restriction, we ALSO enforce an explicit
allow-list of container names -- this stack's own compose container_names --
so a shared/multi-tenant Pi running unrelated containers never has those
names or logs exposed here either.
"""
from __future__ import annotations

import logging
import queue
import threading
from typing import Iterator, List, Optional

from app.core.config import settings

logger = logging.getLogger("superadmin.logs")

# Exact `container_name:` values from the repo's docker-compose.yml. Kept as
# a hardcoded allow-list (not "whatever the proxy happens to list") so this
# never accidentally exposes a container outside this application's stack.
ALLOWED_CONTAINERS = [
    "uniex_backend",
    "uniex_superadmin_backend",
    "uniex_portal",
    "uniex_admin",
    "uniex_superadmin",
    "uniex_postgres",
    "uniex_postgres_superadmin",
    "uniex_redis",
]

_client = None
_client_lock = threading.Lock()


class LogStreamingUnavailable(Exception):
    """Raised when DOCKER_LOG_PROXY_URL isn't configured -- feature is off."""


def _get_client():
    """Lazily create the docker-py client pointed at the socket-proxy sidecar.

    Imported lazily (not at module load) so a deployment that never
    configures DOCKER_LOG_PROXY_URL doesn't need the `docker` package's
    transitive deps to even import cleanly.
    """
    global _client
    if not settings.DOCKER_LOG_PROXY_URL:
        raise LogStreamingUnavailable("DOCKER_LOG_PROXY_URL is not configured")
    if _client is None:
        with _client_lock:
            if _client is None:
                import docker
                _client = docker.DockerClient(base_url=settings.DOCKER_LOG_PROXY_URL, timeout=10)
    return _client


def list_loggable_containers() -> List[dict]:
    """Return {name, status, image, container_id} for every allow-listed
    container that's actually running on this host right now."""
    client = _get_client()
    seen = {}
    for c in client.containers.list(all=True):
        name = (c.name or "").lstrip("/")
        if name not in ALLOWED_CONTAINERS:
            continue
        # Deliberately NOT touching `c.image` -- that docker-py property makes
        # its own extra call to the `/images/{id}/json` endpoint, which the
        # log-proxy sidecar doesn't allow (it's scoped to CONTAINERS+LOGS
        # only). The image reference used at `docker run` time is already
        # present on the container's own inspect payload.
        seen[name] = {
            "name": name,
            "status": c.status,
            "image": c.attrs.get("Config", {}).get("Image", "unknown"),
            "container_id": c.short_id,
        }
    # Preserve a stable, logical order rather than whatever Docker returns.
    return [seen[n] for n in ALLOWED_CONTAINERS if n in seen]


def stream_container_logs(container_name: str, tail: int = 200, stop_event: Optional[threading.Event] = None) -> Iterator[str]:
    """Yield decoded log lines for `container_name`, tailing then following.

    Runs the blocking docker-py log iterator on the calling thread -- callers
    driving a WebSocket must invoke this inside a worker thread (see
    app/api/logs.py) and pass a `stop_event` they set on disconnect so the
    loop exits promptly instead of leaking a thread until the next log line.
    """
    if container_name not in ALLOWED_CONTAINERS:
        raise ValueError(f"Container '{container_name}' is not in the allow-list")
    client = _get_client()
    try:
        container = client.containers.get(container_name)
    except Exception as e:
        raise ValueError(f"Container '{container_name}' not found: {e}")

    for raw_line in container.logs(stream=True, follow=True, tail=tail, timestamps=True):
        if stop_event is not None and stop_event.is_set():
            return
        try:
            yield raw_line.decode("utf-8", errors="replace").rstrip("\n")
        except Exception:
            continue


def run_log_stream_in_thread(container_name: str, tail: int, out_queue: "queue.Queue", stop_event: threading.Event) -> threading.Thread:
    """Start a daemon thread pushing log lines onto `out_queue`, and return it.

    Sentinel `None` is pushed once the stream ends (container stopped,
    error, or `stop_event` observed) so the async consumer knows to stop
    reading.
    """
    def _worker():
        try:
            for line in stream_container_logs(container_name, tail=tail, stop_event=stop_event):
                out_queue.put(line)
                if stop_event.is_set():
                    break
        except Exception as e:
            logger.warning("log stream for %s ended: %s", container_name, e)
            out_queue.put(f"[log stream error: {e}]")
        finally:
            out_queue.put(None)

    t = threading.Thread(target=_worker, daemon=True, name=f"logstream-{container_name}")
    t.start()
    return t
